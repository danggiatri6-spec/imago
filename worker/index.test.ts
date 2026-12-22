import { describe, expect, it } from "vitest";
import worker, { type WorkerEnv } from "./index";

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signToken(secret: string, sub: string, ttlSeconds = 300): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = base64Url(
    new TextEncoder().encode(JSON.stringify({ sub, iat: now, exp: now + ttlSeconds, jti: "test" })),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    R2_ACCOUNT_ID: "acct",
    R2_BUCKET_NAME: "bucket",
    R2_ACCESS_KEY_ID: "access",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_PUBLIC_BASE_URL: "https://cdn.inrealm.cc",
    ALLOWED_ORIGIN: "https://inrealm.cc",
    PRESIGN_TOKEN_SECRET: "shared-secret",
    ...overrides,
  };
}

const validBody = {
  title: "Tree",
  category: "foliage",
  hasSceneJson: false,
  glbByteLength: 1024,
  thumbByteLength: 512,
};

function post(headers: Record<string, string>, body: unknown = validBody): Request {
  return new Request("https://upload.example.com/api/upload/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://inrealm.cc", ...headers },
    body: JSON.stringify(body),
  });
}

describe("upload presign worker", () => {
  it("fails closed when ALLOWED_ORIGIN is missing or wildcard", async () => {
    for (const allowed of [undefined, "*"]) {
      const res = await worker.fetch(post({}), makeEnv({ ALLOWED_ORIGIN: allowed }));
      expect(res.status).toBe(500);
    }
  });

  it("rejects missing or invalid tokens and unlisted origins", async () => {
    const env = makeEnv();
    const noToken = await worker.fetch(post({}), env);
    expect(noToken.status).toBe(401);

    const badToken = await worker.fetch(post({ Authorization: "Bearer abc.def" }), env);
    expect(badToken.status).toBe(401);

    const wrongOrigin = await worker.fetch(
      post({ Authorization: `Bearer ${await signToken("shared-secret", "user-1")}`, Origin: "https://evil.example" }),
      env,
    );
    expect(wrongOrigin.status).toBe(403);
  });

  it("validates required byte lengths and accepts a valid signed token", async () => {
    const env = makeEnv();
    const token = await signToken("shared-secret", "user-1");
    const headers = { Authorization: `Bearer ${token}` };

    const missingSize = await worker.fetch(
      post(headers, { title: "Tree", category: "foliage" }),
      env,
    );
    expect(missingSize.status).toBe(400);

    const ok = await worker.fetch(post(headers), env);
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as {
      ownerUserId: string;
      signedContentLength: boolean;
      uploads: {
        model: { url: string; contentLength: number; headers: Record<string, string> };
      };
    };
    expect(payload.ownerUserId).toBe("user-1");
    expect(payload.uploads.model.url).toContain("X-Amz-Signature=");
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://inrealm.cc");
    // The signature must cover the exact content type and body length.
    expect(payload.signedContentLength).toBe(true);
    const signedHeaders = new URL(payload.uploads.model.url).searchParams.get("X-Amz-SignedHeaders");
    expect(signedHeaders).toBe("content-length;content-type;host");
    expect(payload.uploads.model.headers["Content-Type"]).toBe("model/gltf-binary");
    expect(payload.uploads.model.headers["Content-Length"]).toBe("1024");
  });

  it("requires sceneJsonByteLength when a scene manifest is requested", async () => {
    const env = makeEnv();
    const headers = { Authorization: `Bearer ${await signToken("shared-secret", "user-1")}` };

    const missing = await worker.fetch(post(headers, { ...validBody, hasSceneJson: true }), env);
    expect(missing.status).toBe(400);

    const tooLarge = await worker.fetch(
      post(headers, { ...validBody, hasSceneJson: true, sceneJsonByteLength: 9 * 1024 * 1024 }),
      env,
    );
    expect(tooLarge.status).toBe(413);

    const ok = await worker.fetch(
      post(headers, { ...validBody, hasSceneJson: true, sceneJsonByteLength: 2048 }),
      env,
    );
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as {
      uploads: { sceneJson?: { headers: Record<string, string> } };
    };
    expect(payload.uploads.sceneJson?.headers["Content-Length"]).toBe("2048");
  });

  it("can drop Content-Length signing when the R2 endpoint rejects it", async () => {
    const env = makeEnv({ R2_SIGN_CONTENT_LENGTH: "false" });
    const headers = { Authorization: `Bearer ${await signToken("shared-secret", "user-1")}` };
    const ok = await worker.fetch(post(headers), env);
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as {
      signedContentLength: boolean;
      uploads: { model: { url: string; headers: Record<string, string> } };
    };
    expect(payload.signedContentLength).toBe(false);
    expect(new URL(payload.uploads.model.url).searchParams.get("X-Amz-SignedHeaders")).toBe(
      "content-type;host",
    );
    expect(payload.uploads.model.headers["Content-Length"]).toBeUndefined();
  });
});
