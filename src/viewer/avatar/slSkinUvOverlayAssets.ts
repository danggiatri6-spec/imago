const DB_NAME = "imago-skin-uv-overlay-assets";
const STORE_NAME = "overlays";
const DB_VERSION = 1;
const objectUrlCache = new Map<string, string>();

function openOverlayDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("此浏览器不支持 IndexedDB，无法可靠保存 UV Overlay。"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开 UV Overlay 本地资产库。"));
  });
}

export async function storeSlSkinUvOverlayFile(file: File): Promise<{ assetId: string; url: string }> {
  const assetId = `local-uv-${crypto.randomUUID()}`;
  const db = await openOverlayDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(file.slice(0, file.size, file.type), assetId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("UV Overlay 本地保存失败。"));
      transaction.onabort = () => reject(transaction.error ?? new Error("UV Overlay 本地保存已取消。"));
    });
  } finally {
    db.close();
  }
  const url = URL.createObjectURL(file);
  objectUrlCache.set(assetId, url);
  return { assetId, url };
}

export async function resolveSlSkinUvOverlayUrl(assetId: string): Promise<string | null> {
  const cached = objectUrlCache.get(assetId);
  if (cached) return cached;
  if (assetId.startsWith("cloud-uv-")) {
    const response = await fetch(apiBase() + "/api/skin-uv-overlays/" + encodeURIComponent(assetId), { credentials: "include" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!["image/png", "image/webp"].includes(blob.type) || blob.size < 1 || blob.size > 8 * 1024 * 1024) return null;
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(assetId, url);
    return url;
  }
  const db = await openOverlayDb();
  try {
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(assetId);
      request.onsuccess = () => resolve(request.result as Blob | undefined);
      request.onerror = () => reject(request.error ?? new Error("无法读取本地 UV Overlay 资产。"));
    });
    if (!(blob instanceof Blob)) return null;
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(assetId, url);
    return url;
  } finally {
    db.close();
  }
}

export function releaseSlSkinUvOverlayUrl(assetId: string): void {
  const url = objectUrlCache.get(assetId);
  if (url) URL.revokeObjectURL(url);
  objectUrlCache.delete(assetId);
}


function apiBase(): string {
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/+$/, "");
}

async function readLocalOverlayBlob(assetId: string): Promise<Blob | null> {
  const db = await openOverlayDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(assetId);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error("无法读取本地 UV Overlay 资产。"));
    });
  } finally {
    db.close();
  }
}

/** Uploads a local IndexedDB overlay and returns its stable, owner-scoped cloud ID. */
export async function uploadSlSkinUvOverlayAsset(assetId: string): Promise<string> {
  if (assetId.startsWith("cloud-uv-")) return assetId;
  if (!assetId.startsWith("local-uv-")) {
    throw new Error("UV Overlay 资产引用格式无效。");
  }
  const blob = await readLocalOverlayBlob(assetId);
  if (!blob) throw new Error("本机 UV Overlay 图片已不存在，请重新上传该图层。");
  if (blob.size < 1 || blob.size > 8 * 1024 * 1024 || !["image/png", "image/webp"].includes(blob.type)) {
    throw new Error("UV Overlay 仅支持 8 MB 以内的 PNG/WebP 图片。");
  }
  const form = new FormData();
  form.set("file", blob, assetId + (blob.type === "image/webp" ? ".webp" : ".png"));
  const response = await fetch(apiBase() + "/api/skin-uv-overlays", {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!response.ok) {
    let message = `UV Overlay 云端上传失败（HTTP ${response.status}）。`;
    try {
      const payload = await response.json() as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Keep the status-based message when the API does not return JSON.
    }
    throw new Error(message);
  }
  const payload = await response.json() as { id?: string };
  if (!payload.id || !/^cloud-uv-[0-9a-f-]{36}$/i.test(payload.id)) {
    throw new Error("UV Overlay 云端接口返回了无效资产 ID。");
  }
  return payload.id;
}


/** Deletes an overlay created by the current cloud-save attempt. */
export async function deleteSlSkinUvOverlayAsset(assetId: string): Promise<void> {
  if (!assetId.startsWith("cloud-uv-")) return;
  const response = await fetch(apiBase() + "/api/skin-uv-overlays/" + encodeURIComponent(assetId), {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`UV Overlay 云端清理失败（HTTP ${response.status}）。`);
  }
}


/** Uploads a bounded legacy data-URL overlay and returns a stable cloud reference. */
export async function uploadSlSkinUvOverlayDataUrl(dataUrl: string): Promise<string> {
  if (!/^data:image\/(png|webp);base64,/i.test(dataUrl) || dataUrl.length > 2_800_000) {
    throw new Error("旧版内嵌 UV Overlay 仅支持受限大小的 PNG/WebP 图片。");
  }
  const blob = await (await fetch(dataUrl)).blob();
  if (blob.size < 1 || blob.size > 8 * 1024 * 1024 || !["image/png", "image/webp"].includes(blob.type)) {
    throw new Error("内嵌 UV Overlay 图片无效或超过 8 MB。");
  }
  const form = new FormData();
  form.set("file", blob, blob.type === "image/webp" ? "skin-overlay.webp" : "skin-overlay.png");
  const response = await fetch(apiBase() + "/api/skin-uv-overlays", {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!response.ok) {
    let message = `UV Overlay 云端上传失败（HTTP ${response.status}）。`;
    try {
      const payload = await response.json() as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Keep the status-based message.
    }
    throw new Error(message);
  }
  const payload = await response.json() as { id?: string };
  if (!payload.id || !/^cloud-uv-[0-9a-f-]{36}$/i.test(payload.id)) {
    throw new Error("UV Overlay 云端接口返回了无效资产 ID。");
  }
  return payload.id;
}
