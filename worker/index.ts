/**
 * Cloudflare Worker skeleton for POST /api/upload/presign.
 * Generates AWS Signature V4 Presigned PUT URLs for Cloudflare R2:
 *   - items/{item_id}/model.glb
 *   - items/{item_id}/thumb.webp
 *   - items/{item_id}/scene.json (optional)
 *
 * Zero server GPU/CPU model conversion — only lightweight URL signing.
 *
 * Required Worker Secrets / Env Vars:
 *   - R2_ACCOUNT_ID
 *   - R2_BUCKET_NAME
 *   - R2_ACCESS_KEY_ID
 *   - R2_SECRET_ACCESS_KEY
 *   - R2_PUBLIC_BASE_URL (e.g. https://cdn.inrealm.cc)
 *   - ALLOWED_ORIGIN (optional, defaults to "*")
 */

export interface WorkerEnv {
  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_PUBLIC_BASE_URL?: string;
  ALLOWED_ORIGIN?: string;
}

interface PresignRequestBody {
  title?: string;
  category?: "building" | "foliage" | "other";
  slurl?: string;
  marketplaceUrl?: string;
  hasSceneJson?: boolean;
  glbByteLength?: number;
  thumbByteLength?: number;
}

const MAX_GLB_BYTES = 50 * 1024 * 1024; // 50 MB
const PRESIGN_EXPIRES_SEC = 600; // 10 minutes

function corsHeaders(env: WorkerEnv): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(message: string): Promise<string> {
  const data = new TextEncoder().encode(message);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toHex(hash);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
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
 * Generate an S3/R2-compatible AWS SigV4 Presigned PUT URL using Web Crypto API.
 */
async function createR2PresignedPutUrl(params: {
  accountId: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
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
  const queryParams = new URLSearchParams([
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${params.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", expires],
    ["X-Amz-SignedHeaders", "host"],
  ]);
  queryParams.sort();
  const canonicalQueryString = queryParams.toString();

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = "host";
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
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const headers = corsHeaders(env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/upload/presign" && request.method === "POST") {
      try {
        const body = (await request.json()) as PresignRequestBody;
        if (typeof body.glbByteLength === "number" && body.glbByteLength > MAX_GLB_BYTES) {
          return Response.json(
            { error: `model.glb exceeds ${MAX_GLB_BYTES / (1024 * 1024)}MB limit` },
            { status: 413, headers },
          );
        }

        const itemId = generateItemId();
        const modelKey = `items/${itemId}/model.glb`;
        const thumbKey = `items/${itemId}/thumb.webp`;
        const sceneKey = `items/${itemId}/scene.json`;

        const [modelUrl, thumbUrl, sceneUrl] = await Promise.all([
          createR2PresignedPutUrl({
            accountId: env.R2_ACCOUNT_ID,
            bucket: env.R2_BUCKET_NAME,
            key: modelKey,
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
          }),
          createR2PresignedPutUrl({
            accountId: env.R2_ACCOUNT_ID,
            bucket: env.R2_BUCKET_NAME,
            key: thumbKey,
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
          }),
          body.hasSceneJson
            ? createR2PresignedPutUrl({
                accountId: env.R2_ACCOUNT_ID,
                bucket: env.R2_BUCKET_NAME,
                key: sceneKey,
                accessKeyId: env.R2_ACCESS_KEY_ID,
                secretAccessKey: env.R2_SECRET_ACCESS_KEY,
              })
            : Promise.resolve(undefined),
        ]);

        return Response.json(
          {
            itemId,
            publicBaseUrl: env.R2_PUBLIC_BASE_URL || "",
            uploads: {
              model: { url: modelUrl, key: modelKey, contentType: "model/gltf-binary" },
              thumb: { url: thumbUrl, key: thumbKey, contentType: "image/webp" },
              ...(sceneUrl
                ? { sceneJson: { url: sceneUrl, key: sceneKey, contentType: "application/json" } }
                : {}),
            },
          },
          { status: 200, headers },
        );
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : "Presign failed" },
          { status: 400, headers },
        );
      }
    }

    return Response.json({ error: "Not Found" }, { status: 404, headers });
  },
};
