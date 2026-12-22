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
