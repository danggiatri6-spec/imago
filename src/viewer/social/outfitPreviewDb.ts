import { isSafeOutfitPreviewUrl } from "./outfitPresetsStore";

/**
 * IndexedDB store for WebP outfit thumbnails. Keeps binary thumbnails out of
 * localStorage so the JSON reference list stays tiny; callers fall back to the
 * inline data URL when IndexedDB is unavailable (e.g. private mode / tests).
 */
const DB_NAME = "inrealm_outfit_previews_v1";
const STORE_NAME = "previews";
const DB_VERSION = 1;

interface PreviewRecord {
  id: string;
  blob: Blob;
  savedAtMs: number;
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
  if (!isSafeOutfitPreviewUrl(dataUrl)) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const mime = /^data:(image\/(?:webp|jpeg|png));base64$/i.exec(header)?.[1];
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
        resolve(result && isSafeOutfitPreviewUrl(result) ? result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOutfitPreviewWebp(id: string, dataUrl: string | null): Promise<boolean> {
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
        const record: PreviewRecord = { id, blob, savedAtMs: Date.now() };
        store.put(record);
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

export async function loadOutfitPreviewWebp(id: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const record = await new Promise<PreviewRecord | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as PreviewRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    if (!record?.blob) return null;
    return await blobToDataUrl(record.blob);
  } finally {
    db.close();
  }
}

/** Remove thumbnails for outfits that no longer exist. */
export async function pruneOutfitPreviews(validIds: readonly string[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const keep = new Set(validIds);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        for (const key of req.result) {
          if (typeof key === "string" && !keep.has(key)) store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } finally {
    db.close();
  }
}
