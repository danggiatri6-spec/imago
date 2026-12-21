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
}

export interface PresignResponsePayload {
  itemId: string;
  publicBaseUrl?: string;
  uploads: {
    model: { url: string; key: string; contentType: string };
    thumb: { url: string; key: string; contentType: string };
    sceneJson?: { url: string; key: string; contentType: string };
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

export async function requestUploadPresign(
  payload: PresignRequestPayload,
  endpoint = DEFAULT_PRESIGN_ENDPOINT,
): Promise<PresignResponsePayload> {
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`Presign request failed (${resp.status}): ${detail || resp.statusText}`);
  }
  return (await resp.json()) as PresignResponsePayload;
}

async function putBlobToPresignedUrl(url: string, blob: Blob, contentType: string): Promise<void> {
  const resp = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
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
    },
    params.presignEndpoint,
  );

  params.onProgress?.("Uploading model.glb to R2...", 40);
  await putBlobToPresignedUrl(
    presign.uploads.model.url,
    params.glbBlob,
    presign.uploads.model.contentType || "model/gltf-binary",
  );

  params.onProgress?.("Uploading thumb.webp to R2...", 75);
  await putBlobToPresignedUrl(
    presign.uploads.thumb.url,
    params.thumbBlob,
    presign.uploads.thumb.contentType || "image/webp",
  );

  if (params.sceneJsonBlob && presign.uploads.sceneJson) {
    params.onProgress?.("Uploading scene.json to R2...", 90);
    await putBlobToPresignedUrl(
      presign.uploads.sceneJson.url,
      params.sceneJsonBlob,
      presign.uploads.sceneJson.contentType || "application/json",
    );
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
