/** IndexedDB store for user-uploaded / captured landmark preview images (WebP). */
const DB_NAME = "inrealm_landmark_previews_v1";
const STORE_NAME = "previews";
const DB_VERSION = 1;

const SAFE_PREVIEW_URL = /^data:image\/(?:webp|jpeg|png);base64,[a-z0-9+/=]+$/i;

export function isSafeLandmarkPreviewUrl(url: string): boolean {
  return SAFE_PREVIEW_URL.test(url);
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!isSafeLandmarkPreviewUrl(dataUrl)) return null;
  const comma = dataUrl.indexOf(",");
  const mime = /^data:(image\/(?:webp|jpeg|png));base64$/i.exec(dataUrl.slice(0, comma))?.[1];
  if (!mime) return null;
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : null;
        resolve(result && isSafeLandmarkPreviewUrl(result) ? result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLandmarkPreview(id: string, dataUrl: string | null): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      if (dataUrl === null) store.delete(id);
      else {
        const blob = dataUrlToBlob(dataUrl);
        if (!blob) {
          resolve();
          return;
        }
        store.put({ id, blob, savedAtMs: Date.now() });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    return true;
  } finally {
    db.close();
  }
}

export async function loadLandmarkPreview(id: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const record = await new Promise<{ blob?: Blob } | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as { blob?: Blob } | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    if (!record?.blob) return null;
    return await blobToDataUrl(record.blob);
  } finally {
    db.close();
  }
}

export const LANDMARK_PREVIEW_MAX_BYTES = 5 * 1024 * 1024;
export const LANDMARK_PREVIEW_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Center-crop an uploaded image or snapshot into a compact 16:9 WebP data URL. */
export async function prepareLandmarkPreviewImage(
  source: File | string,
  width = 640,
  height = 360,
): Promise<string | null> {
  const mime =
    typeof source === "string"
      ? /^data:(image\/(?:webp|jpeg|png));base64,/i.exec(source)?.[1] ?? null
      : source.type;
  if (!mime || !(LANDMARK_PREVIEW_MIMES as readonly string[]).includes(mime)) return null;
  if (typeof source !== "string" && source.size > LANDMARK_PREVIEW_MAX_BYTES) return null;

  const url = typeof source === "string" ? source : await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(source);
  });
  if (!url) return null;

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => resolve(null);
    element.src = url;
  });
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const targetRatio = width / height;
  const srcRatio = img.naturalWidth / img.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (srcRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
  try {
    const out = canvas.toDataURL("image/webp", 0.78);
    return isSafeLandmarkPreviewUrl(out) ? out : null;
  } catch {
    return null;
  }
}
