/**
 * Cloudflare Worker for POST /api/upload/presign.
 * Generates AWS Signature V4 Presigned PUT URLs for Cloudflare R2:
 *   - items/{item_id}/model.glb
 *   - items/{item_id}/thumb.webp
 *   - items/{item_id}/scene.json (optional)
 *
 * Security model:
 *   - Callers must present a short-lived HMAC token issued by the Imago API
 *     (POST /api/upload/presign-token, requires a valid Imago session). The
 *     same secret must be configured as PRESIGN_TOKEN_SECRET here and as
 *     IMAGO_UPLOAD_PRESIGN_SECRET on the API service.
 *   - ALLOWED_ORIGIN is mandatory (fail closed). Wildcard "*" is rejected.
 *   - glbByteLength / thumbByteLength (and sceneJsonByteLength when
 *     hasSceneJson is true) are required and validated against hard upper
 *     bounds.
 *   - Every presigned PUT URL signs `content-type` and, unless
 *     R2_SIGN_CONTENT_LENGTH="false", `content-length` in addition to `host`,
 *     so a URL cannot be replayed for another MIME type or a larger body.
 *     The uploader must send exactly the headers returned in `uploads.*.headers`.
 *   - A best-effort per-account hourly quota is enforced via the optional
 *     UPLOAD_RATE_LIMIT KV binding plus an isolate-local fallback.
 *
 * Required Worker Secrets / Env Vars:
 *   - R2_ACCOUNT_ID
 *   - R2_BUCKET_NAME
 *   - R2_ACCESS_KEY_ID
 *   - R2_SECRET_ACCESS_KEY
 *   - R2_PUBLIC_BASE_URL (e.g. https://cdn.inrealm.cc)
 *   - ALLOWED_ORIGIN (explicit origin, e.g. https://inrealm.cc)
 *   - PRESIGN_TOKEN_SECRET (shared with Imago API)
 * Optional:
 *   - UPLOAD_RATE_LIMIT (KV namespace binding for cross-isolate quotas)
 *   - R2_SIGN_CONTENT_LENGTH ("false" disables Content-Length signing)
 */

export interface WorkerEnv {
  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_PUBLIC_BASE_URL?: string;
  ALLOWED_ORIGIN?: string;
  PRESIGN_TOKEN_SECRET?: string;
  /**
   * Set to "false" only if the R2 endpoint rejects presigned URLs whose
   * signature covers Content-Length. Default (unset) signs Content-Length.
   */
  R2_SIGN_CONTENT_LENGTH?: string;
  UPLOAD_RATE_LIMIT?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  };
}

interface PresignRequestBody {
  title?: unknown;
  category?: unknown;
  slurl?: unknown;
  marketplaceUrl?: unknown;
  hasSceneJson?: unknown;
  glbByteLength?: unknown;
  thumbByteLength?: unknown;
  sceneJsonByteLength?: unknown;
}

interface PresignTokenPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

const MAX_GLB_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_THUMB_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_SCENE_JSON_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_TITLE_CHARS = 120;
const MAX_URL_LEN = 512;
const PRESIGN_EXPIRES_SEC = 600; // 10 minutes
const TOKEN_MAX_TTL_SEC = 900;
const RATE_LIMIT_PER_HOUR = 60;

const localRateBuckets = new Map<string, { hour: number; count: number }>();

function configuredOrigin(env: WorkerEnv): string | null {
  const raw = (env.ALLOWED_ORIGIN ?? "").trim().replace(/\/+$/, "");
  if (!raw || raw === "*") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    // Only scheme://host[:port] is accepted as an origin.
    if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function base64UrlDecode(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(message: string): Promise<string> {
  const data = new TextEncoder().encode(message);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toHex(hash);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const keyData: ArrayBuffer = key instanceof Uint8Array ? new Uint8Array(key).buffer : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(message));
}

async function getSigningKey(secretKey: string, dateStamp: string, region: string, service: string): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(new TextEncoder().encode(`AWS4${secretKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

/**
 * Verify the Imago API-issued upload token:
 *   base64url(JSON payload).hex(hmacSha256(payloadSegment, secret))
 */
async function verifyPresignToken(token: string, secret: string): Promise<PresignTokenPayload | null> {
  const [payloadPart, signatureHex, extra] = token.split(".");
  if (!payloadPart || !signatureHex || extra !== undefined) return null;
  const signatureBytes = fromHex(signatureHex);
  if (!signatureBytes) return null;
  const expected = await hmacSha256(new TextEncoder().encode(secret), payloadPart);
  if (!timingSafeEqualHex(signatureHex, toHex(expected))) return null;
  const payloadBytes = base64UrlDecode(payloadPart);
  if (!payloadBytes) return null;
  let payload: PresignTokenPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as PresignTokenPayload;
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.sub !== "string" || payload.sub.trim() === "") return null;
  if (typeof payload.exp !== "number" || payload.exp <= now) return null;
  if (typeof payload.iat !== "number" || payload.iat > now + 60) return null;
  if (payload.exp - payload.iat > TOKEN_MAX_TTL_SEC) return null;
  return payload;
}

async function checkUploadQuota(env: WorkerEnv, userId: string): Promise<boolean> {
  const hourBucket = Math.floor(Date.now() / 3_600_000);
  const key = `presign-quota:${userId}:${hourBucket}`;
  if (env.UPLOAD_RATE_LIMIT) {
    try {
      const raw = await env.UPLOAD_RATE_LIMIT.get(key);
      const count = raw ? Number.parseInt(raw, 10) || 0 : 0;
      if (count >= RATE_LIMIT_PER_HOUR) return false;
      await env.UPLOAD_RATE_LIMIT.put(key, String(count + 1), { expirationTtl: 7200 });
      return true;
    } catch {
      // Fall through to the isolate-local limiter if KV is temporarily unavailable.
    }
  }
  const localKey = `${userId}:${hourBucket}`;
  const bucket = localRateBuckets.get(localKey);
  if (bucket && bucket.count >= RATE_LIMIT_PER_HOUR) return false;
  if (bucket) bucket.count += 1;
  else localRateBuckets.set(localKey, { hour: hourBucket, count: 1 });
  if (localRateBuckets.size > 5000) {
    for (const [k, v] of localRateBuckets) {
      if (v.hour < hourBucket) localRateBuckets.delete(k);
    }
  }
  return true;
}

function validateSafeHttpsUrl(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length > MAX_URL_LEN) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.hostname !== "" && parsed.username === "" && parsed.password === "";
  } catch {
    return false;
  }
}

/**
 * Generate an S3/R2-compatible AWS SigV4 Presigned PUT URL using Web Crypto API.
 */
async function createR2PresignedPutUrl(params: {
  accountId: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  contentType: string;
  contentLength: number;
  signContentLength: boolean;
  expiresSec?: number;
}): Promise<string> {
  const region = "auto";
  const service = "s3";
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const expires = String(params.expiresSec ?? PRESIGN_EXPIRES_SEC);

  const canonicalUri = `/${encodeURIComponent(params.bucket)}/${params.key
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")}`;

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  // Signed headers are sorted lowercase and must be reproduced verbatim by the
  // uploader. Binding content-type (and content-length) prevents a presigned
  // URL from being reused for an arbitrary MIME type or an oversized body.
  const canonicalHeaderEntries: Array<[string, string]> = [];
  if (params.signContentLength) {
    canonicalHeaderEntries.push(["content-length", String(params.contentLength)]);
  }
  canonicalHeaderEntries.push(["content-type", params.contentType]);
  canonicalHeaderEntries.push(["host", host]);
  canonicalHeaderEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const canonicalHeaders = canonicalHeaderEntries.map(([name, value]) => `${name}:${value}\n`).join("");
  const signedHeaders = canonicalHeaderEntries.map(([name]) => name).join(";");

  const queryParams = new URLSearchParams([
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${params.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", expires],
    ["X-Amz-SignedHeaders", signedHeaders],
  ]);
  queryParams.sort();
  const canonicalQueryString = queryParams.toString();

  const payloadHash = "UNSIGNED-PAYLOAD";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = await getSigningKey(params.secretAccessKey, dateStamp, region, service);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

function generateItemId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const allowedOrigin = configuredOrigin(env);
    if (!allowedOrigin) {
      return Response.json(
        { error: "upload service origin is not configured" },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    const requestOrigin = request.headers.get("Origin");
    if (requestOrigin && requestOrigin !== allowedOrigin) {
      return Response.json(
        { error: "origin not allowed" },
        { status: 403, headers: { "Cache-Control": "no-store", Vary: "Origin" } },
      );
    }
    const headers = corsHeaders(requestOrigin === allowedOrigin ? allowedOrigin : null);

    if (request.method === "OPTIONS") {
      if (requestOrigin !== allowedOrigin) {
        return new Response(null, { status: 403, headers });
      }
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/upload/presign" && request.method === "POST") {
      const secret = (env.PRESIGN_TOKEN_SECRET ?? "").trim();
      if (!secret) {
        return Response.json({ error: "upload service is not configured" }, { status: 500, headers });
      }
      const authHeader = request.headers.get("Authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!token) {
        return Response.json({ error: "authentication required" }, { status: 401, headers });
      }
      const identity = await verifyPresignToken(token, secret);
      if (!identity) {
        return Response.json({ error: "invalid or expired upload token" }, { status: 401, headers });
      }
      if (!(await checkUploadQuota(env, identity.sub))) {
        return Response.json({ error: "upload quota exceeded; try again later" }, { status: 429, headers });
      }

      let body: PresignRequestBody;
      try {
        body = (await request.json()) as PresignRequestBody;
      } catch {
        return Response.json({ error: "invalid JSON body" }, { status: 400, headers });
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "invalid JSON body" }, { status: 400, headers });
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (title.length < 1 || title.length > MAX_TITLE_CHARS) {
        return Response.json({ error: `title must be 1-${MAX_TITLE_CHARS} characters` }, { status: 400, headers });
      }
      const category = body.category === undefined ? "other" : body.category;
      if (category !== "building" && category !== "foliage" && category !== "other") {
        return Response.json({ error: "invalid category" }, { status: 400, headers });
      }
      if (!validateSafeHttpsUrl(body.slurl) || !validateSafeHttpsUrl(body.marketplaceUrl)) {
        return Response.json(
          { error: "slurl/marketplaceUrl must be HTTPS URLs within 512 characters" },
          { status: 400, headers },
        );
      }
      const hasSceneJson = body.hasSceneJson === undefined ? false : body.hasSceneJson;
      if (typeof hasSceneJson !== "boolean") {
        return Response.json({ error: "hasSceneJson must be a boolean" }, { status: 400, headers });
      }
      if (
        typeof body.glbByteLength !== "number" ||
        !Number.isInteger(body.glbByteLength) ||
        body.glbByteLength <= 0
      ) {
        return Response.json({ error: "glbByteLength is required" }, { status: 400, headers });
      }
      if (body.glbByteLength > MAX_GLB_BYTES) {
        return Response.json(
          { error: `model.glb exceeds ${MAX_GLB_BYTES / (1024 * 1024)}MB limit` },
          { status: 413, headers },
        );
      }
      if (
        typeof body.thumbByteLength !== "number" ||
        !Number.isInteger(body.thumbByteLength) ||
        body.thumbByteLength <= 0
      ) {
        return Response.json({ error: "thumbByteLength is required" }, { status: 400, headers });
      }
      if (body.thumbByteLength > MAX_THUMB_BYTES) {
        return Response.json(
          { error: `thumb.webp exceeds ${MAX_THUMB_BYTES / (1024 * 1024)}MB limit` },
          { status: 413, headers },
        );
      }

      let sceneJsonByteLength = 0;
      if (hasSceneJson) {
        if (
          typeof body.sceneJsonByteLength !== "number" ||
          !Number.isInteger(body.sceneJsonByteLength) ||
          body.sceneJsonByteLength <= 0
        ) {
          return Response.json({ error: "sceneJsonByteLength is required when hasSceneJson is true" }, { status: 400, headers });
        }
        if (body.sceneJsonByteLength > MAX_SCENE_JSON_BYTES) {
          return Response.json(
            { error: `scene.json exceeds ${MAX_SCENE_JSON_BYTES / (1024 * 1024)}MB limit` },
            { status: 413, headers },
          );
        }
        sceneJsonByteLength = body.sceneJsonByteLength;
      }

      const signContentLength = (env.R2_SIGN_CONTENT_LENGTH ?? "").trim().toLowerCase() !== "false";

      try {
        const itemId = generateItemId();
        const modelKey = `items/${itemId}/model.glb`;
        const thumbKey = `items/${itemId}/thumb.webp`;
        const sceneKey = `items/${itemId}/scene.json`;

        const modelContentType = "model/gltf-binary";
        const thumbContentType = "image/webp";
        const sceneContentType = "application/json";

        const [modelUrl, thumbUrl, sceneUrl] = await Promise.all([
          createR2PresignedPutUrl({
            accountId: env.R2_ACCOUNT_ID,
            bucket: env.R2_BUCKET_NAME,
            key: modelKey,
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            contentType: modelContentType,
            contentLength: body.glbByteLength,
            signContentLength,
          }),
          createR2PresignedPutUrl({
            accountId: env.R2_ACCOUNT_ID,
            bucket: env.R2_BUCKET_NAME,
            key: thumbKey,
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            contentType: thumbContentType,
            contentLength: body.thumbByteLength,
            signContentLength,
          }),
          hasSceneJson
            ? createR2PresignedPutUrl({
                accountId: env.R2_ACCOUNT_ID,
                bucket: env.R2_BUCKET_NAME,
                key: sceneKey,
                accessKeyId: env.R2_ACCESS_KEY_ID,
                secretAccessKey: env.R2_SECRET_ACCESS_KEY,
                contentType: sceneContentType,
                contentLength: sceneJsonByteLength,
                signContentLength,
              })
            : Promise.resolve(undefined),
        ]);

        const requiredHeaders = (contentType: string, contentLength: number): Record<string, string> => ({
          "Content-Type": contentType,
          ...(signContentLength ? { "Content-Length": String(contentLength) } : {}),
        });

        return Response.json(
          {
            itemId,
            ownerUserId: identity.sub,
            publicBaseUrl: env.R2_PUBLIC_BASE_URL || "",
            signedContentLength: signContentLength,
            uploads: {
              model: {
                url: modelUrl,
                key: modelKey,
                contentType: modelContentType,
                contentLength: body.glbByteLength,
                headers: requiredHeaders(modelContentType, body.glbByteLength),
              },
              thumb: {
                url: thumbUrl,
                key: thumbKey,
                contentType: thumbContentType,
                contentLength: body.thumbByteLength,
                headers: requiredHeaders(thumbContentType, body.thumbByteLength),
              },
              ...(sceneUrl
                ? {
                    sceneJson: {
                      url: sceneUrl,
                      key: sceneKey,
                      contentType: sceneContentType,
                      contentLength: sceneJsonByteLength,
                      headers: requiredHeaders(sceneContentType, sceneJsonByteLength),
                    },
                  }
                : {}),
            },
          },
          { status: 200, headers },
        );
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : "Presign failed" },
          { status: 500, headers },
        );
      }
    }

    return Response.json({ error: "Not Found" }, { status: 404, headers });
  },
};
