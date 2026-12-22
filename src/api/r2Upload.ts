/**
 * Direct-to-Cloudflare-R2 upload client using Presigned PUT URLs from POST /api/upload/presign.
 * Uploads only static artifacts: items/{item_id}/model.glb, thumb.webp, and optional scene.json.
 */

import type { ExhibitCategory } from "../converter/folderReader";

export interface PresignRequestPayload {
  title: string;
  category: ExhibitCategory;
  slurl?: string;
  marketplaceUrl?: string;
  hasSceneJson: boolean;
  glbByteLength: number;
  thumbByteLength: number;
  sceneJsonByteLength?: number;
}

export interface PresignedUploadTarget {
  url: string;
  key: string;
  contentType: string;
  contentLength?: number;
  /** Headers covered by the SigV4 signature; they must be sent verbatim. */
  headers?: Record<string, string>;
}

export interface PresignResponsePayload {
  itemId: string;
  publicBaseUrl?: string;
  signedContentLength?: boolean;
  uploads: {
    model: PresignedUploadTarget;
    thumb: PresignedUploadTarget;
    sceneJson?: PresignedUploadTarget;
  };
}

export interface R2UploadResult {
  itemId: string;
  shareUrl: string;
  modelUrl: string;
  thumbUrl: string;
  sceneJsonUrl?: string;
}

const DEFAULT_PRESIGN_ENDPOINT =
  (import.meta.env?.VITE_R2_PRESIGN_API as string | undefined)?.trim() || "/api/upload/presign";

const API_BASE =
  ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");

const DEFAULT_PRESIGN_TOKEN_ENDPOINT = `${API_BASE}/api/upload/presign-token`;

export const DEFAULT_R2_PUBLIC_BASE =
  ((import.meta.env?.VITE_R2_PUBLIC_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");

export function buildExhibitShareUrl(itemId: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://inrealm.cc";
  return `${origin}/?item=${encodeURIComponent(itemId)}`;
}

export function resolveExhibitAssetUrls(itemId: string, publicBaseUrl = DEFAULT_R2_PUBLIC_BASE): {
  modelUrl: string;
  thumbUrl: string;
  sceneJsonUrl: string;
} {
  const base = (publicBaseUrl || "").replace(/\/+$/, "");
  const prefix = base ? `${base}/items/${encodeURIComponent(itemId)}` : `/items/${encodeURIComponent(itemId)}`;
  return {
    modelUrl: `${prefix}/model.glb`,
    thumbUrl: `${prefix}/thumb.webp`,
    sceneJsonUrl: `${prefix}/scene.json`,
  };
}

async function requestUploadPresignToken(endpoint = DEFAULT_PRESIGN_TOKEN_ENDPOINT): Promise<string> {
  const resp = await fetch(endpoint, {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(
      `请先登录 Imago 账号后再上传（上传授权失败 ${resp.status}）${detail ? `: ${detail}` : ""}`,
    );
  }
  const data = (await resp.json()) as { token?: string };
  if (!data.token) {
    throw new Error("上传授权响应无效：缺少 token");
  }
  return data.token;
}

export async function requestUploadPresign(
  payload: PresignRequestPayload,
  endpoint = DEFAULT_PRESIGN_ENDPOINT,
  tokenEndpoint?: string,
): Promise<PresignResponsePayload> {
  const token = await requestUploadPresignToken(
    tokenEndpoint ?? (endpoint === DEFAULT_PRESIGN_ENDPOINT ? DEFAULT_PRESIGN_TOKEN_ENDPOINT : `${API_BASE}/api/upload/presign-token`),
  );
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`Presign request failed (${resp.status}): ${detail || resp.statusText}`);
  }
  return (await resp.json()) as PresignResponsePayload;
}

async function putBlobToPresignedUrl(target: PresignedUploadTarget, blob: Blob): Promise<void> {
  if (typeof target.contentLength === "number" && target.contentLength !== blob.size) {
    throw new Error(
      `上传文件大小与授权不一致（授权 ${target.contentLength} 字节，实际 ${blob.size} 字节），请重新发起上传`,
    );
  }
  // Content-Length is a forbidden header for fetch(); the browser sends the
  // real body length, which the signature already binds. Only send the
  // headers we are allowed to set explicitly.
  const headers: Record<string, string> = {};
  const signed = target.headers ?? { "Content-Type": target.contentType };
  for (const [name, value] of Object.entries(signed)) {
    if (name.toLowerCase() === "content-length") continue;
    headers[name] = value;
  }
  const resp = await fetch(target.url, {
    method: "PUT",
    headers,
    body: blob,
  });
  if (!resp.ok) {
    throw new Error(`Direct R2 PUT failed (${resp.status}): ${resp.statusText}`);
  }
}

export async function uploadExhibitToR2(params: {
  title: string;
  category: ExhibitCategory;
  glbBlob: Blob;
  thumbBlob: Blob;
  sceneJsonBlob?: Blob | null;
  slurl?: string;
  marketplaceUrl?: string;
  presignEndpoint?: string;
  onProgress?: (stage: string, percent: number) => void;
}): Promise<R2UploadResult> {
  params.onProgress?.("Requesting R2 Presigned URLs...", 15);
  const presign = await requestUploadPresign(
    {
      title: params.title,
      category: params.category,
      slurl: params.slurl?.trim() || undefined,
      marketplaceUrl: params.marketplaceUrl?.trim() || undefined,
      hasSceneJson: Boolean(params.sceneJsonBlob),
      glbByteLength: params.glbBlob.size,
      thumbByteLength: params.thumbBlob.size,
      sceneJsonByteLength: params.sceneJsonBlob ? params.sceneJsonBlob.size : undefined,
    },
    params.presignEndpoint,
  );

  params.onProgress?.("Uploading model.glb to R2...", 40);
  await putBlobToPresignedUrl(presign.uploads.model, params.glbBlob);

  params.onProgress?.("Uploading thumb.webp to R2...", 75);
  await putBlobToPresignedUrl(presign.uploads.thumb, params.thumbBlob);

  if (params.sceneJsonBlob && presign.uploads.sceneJson) {
    params.onProgress?.("Uploading scene.json to R2...", 90);
    await putBlobToPresignedUrl(presign.uploads.sceneJson, params.sceneJsonBlob);
  }

  params.onProgress?.("Upload complete", 100);
  const assets = resolveExhibitAssetUrls(presign.itemId, presign.publicBaseUrl ?? DEFAULT_R2_PUBLIC_BASE);
  return {
    itemId: presign.itemId,
    shareUrl: buildExhibitShareUrl(presign.itemId),
    modelUrl: assets.modelUrl,
    thumbUrl: assets.thumbUrl,
    sceneJsonUrl: params.sceneJsonBlob ? assets.sceneJsonUrl : undefined,
  };
}
