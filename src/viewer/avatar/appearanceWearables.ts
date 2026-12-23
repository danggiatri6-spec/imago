import type { SlShapeParams, SlSkinSlots } from "./SlShapeAndSkinEditor";

/**
 * SL / OpenSim wearable assets (Shape and Skin) saved in the user's own
 * Inventory → Body Parts. Large PBR textures live in IndexedDB so localStorage
 * is never bloated; JSON metadata is mirrored there as an offline fallback.
 */
export interface AppearanceWearable {
  id: string;
  kind: "shape" | "skin";
  name: string;
  savedAtMs: number;
  worn: boolean;
  shape?: SlShapeParams;
  skin?: SlSkinSlots;
  previewDataUrl?: string;
}

export interface SavedSkinTexture {
  id: string;
  name: string;
  zone: "head" | "upper" | "lower";
  channel: string;
  dataUrl: string;
  savedAtMs: number;
}

export const APPEARANCE_WEARABLES_CHANGED_EVENT = "inrealm:appearance-wearables-changed";
export const WEAR_APPEARANCE_EVENT = "inrealm:wear-appearance";
export const APPEARANCE_EDIT_WEARABLE_EVENT = "inrealm:appearance-edit-wearable";
export const APPEARANCE_WEARABLES_STORAGE_KEY = "inrealm_appearance_wearables_v1";
export const APPEARANCE_TEXTURES_STORAGE_KEY = "inrealm_appearance_textures_v1";

const DB_NAME = "inrealm_appearance_assets_v1";
const DB_VERSION = 1;
const WEARABLES_STORE = "wearables";
const TEXTURES_STORE = "textures";

export function sanitizeWearableName(raw: string, fallback: string): string {
  return raw.trim().slice(0, 80) || fallback;
}

export function makeWearableId(kind: "shape" | "skin"): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `aw-${kind}-${Date.now().toString(36)}-${rand}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WEARABLES_STORE)) {
          db.createObjectStore(WEARABLES_STORE, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(TEXTURES_STORE)) {
          db.createObjectStore(TEXTURES_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function emitChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(APPEARANCE_WEARABLES_CHANGED_EVENT));
}

function fallbackLoad<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function fallbackSave<T>(key: string, items: T[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function isSafeImageDataUrl(value?: string): value is string {
  return Boolean(value && /^data:image\/(?:webp|jpeg|png);base64,/i.test(value));
}

/** Downscale uploaded PNG/JPEG/WebP to a compact WebP data URL before storing. */
export async function compressSkinTextureFile(file: File, maxDim = 1024): Promise<string> {
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("贴图文件不能超过 12 MB");
  }
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("无法读取图片"));
      reader.onerror = () => reject(new Error("无法读取图片"));
      reader.readAsDataURL(file);
    });
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("图片格式无法解析（请使用 PNG / JPEG / WebP）"));
      element.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(1, img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("当前浏览器不支持图片压缩");
    ctx.drawImage(img, 0, 0, w, h);
    const webp = canvas.toDataURL("image/webp", 0.86);
    return isSafeImageDataUrl(webp) ? webp : canvas.toDataURL("image/jpeg", 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadAppearanceWearables(): Promise<AppearanceWearable[]> {
  const db = await openDb();
  if (!db) return fallbackLoad<AppearanceWearable>(APPEARANCE_WEARABLES_STORAGE_KEY);
  try {
    const rows = await new Promise<AppearanceWearable[]>((resolve) => {
      const tx = db.transaction(WEARABLES_STORE, "readonly");
      const req = tx.objectStore(WEARABLES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as AppearanceWearable[]) ?? []);
      req.onerror = () => resolve([]);
    });
    return rows.sort((a, b) => b.savedAtMs - a.savedAtMs);
  } finally {
    db.close();
  }
}

export async function saveAppearanceWearable(
  input: Omit<AppearanceWearable, "id" | "savedAtMs"> & { id?: string; savedAtMs?: number },
): Promise<AppearanceWearable> {
  const record: AppearanceWearable = {
    ...input,
    id: input.id ?? makeWearableId(input.kind),
    name: sanitizeWearableName(input.name, input.kind === "shape" ? "My Shape" : "My Skin"),
    savedAtMs: input.savedAtMs ?? Date.now(),
  };
  const all = await loadAppearanceWearables();
  const next = all.map((item) =>
    item.kind === record.kind && record.worn ? { ...item, worn: false } : item,
  );
  const idx = next.findIndex((item) => item.id === record.id);
  if (idx >= 0) next[idx] = record;
  else next.unshift(record);

  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(WEARABLES_STORE, "readwrite");
        const store = tx.objectStore(WEARABLES_STORE);
        store.put(record);
        if (record.worn) {
          for (const other of all) {
            if (other.kind === record.kind && other.id !== record.id && other.worn) {
              store.put({ ...other, worn: false });
            }
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  } else {
    // Strip heavy textures if localStorage is the only option.
    fallbackSave(
      APPEARANCE_WEARABLES_STORAGE_KEY,
      next.map((item) => ({ ...item, previewDataUrl: undefined })),
    );
  }
  emitChanged();
  return record;
}

export async function deleteAppearanceWearable(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(WEARABLES_STORE, "readwrite");
        tx.objectStore(WEARABLES_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  } else {
    fallbackSave(
      APPEARANCE_WEARABLES_STORAGE_KEY,
      fallbackLoad<AppearanceWearable>(APPEARANCE_WEARABLES_STORAGE_KEY).filter((i) => i.id !== id),
    );
  }
  emitChanged();
}

export async function wearAppearanceWearable(id: string): Promise<AppearanceWearable | null> {
  const all = await loadAppearanceWearables();
  const target = all.find((item) => item.id === id);
  if (!target) return null;
  const updated = await saveAppearanceWearable({ ...target, worn: true });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(WEAR_APPEARANCE_EVENT, { detail: { wearable: updated } }));
  }
  return updated;
}

export async function loadSavedSkinTextures(): Promise<SavedSkinTexture[]> {
  const db = await openDb();
  if (!db) return fallbackLoad<SavedSkinTexture>(APPEARANCE_TEXTURES_STORAGE_KEY);
  try {
    const rows = await new Promise<SavedSkinTexture[]>((resolve) => {
      const tx = db.transaction(TEXTURES_STORE, "readonly");
      const req = tx.objectStore(TEXTURES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as SavedSkinTexture[]) ?? []);
      req.onerror = () => resolve([]);
    });
    return rows.sort((a, b) => b.savedAtMs - a.savedAtMs);
  } finally {
    db.close();
  }
}

export async function saveSavedSkinTexture(
  input: Omit<SavedSkinTexture, "id" | "savedAtMs">,
): Promise<SavedSkinTexture> {
  const record: SavedSkinTexture = {
    ...input,
    id: `tex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    savedAtMs: Date.now(),
  };
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(TEXTURES_STORE, "readwrite");
        tx.objectStore(TEXTURES_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  } else {
    const all = fallbackLoad<SavedSkinTexture>(APPEARANCE_TEXTURES_STORAGE_KEY);
    fallbackSave(APPEARANCE_TEXTURES_STORAGE_KEY, [record, ...all].slice(0, 12));
  }
  emitChanged();
  return record;
}

export async function deleteSavedSkinTexture(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(TEXTURES_STORE, "readwrite");
        tx.objectStore(TEXTURES_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  }
  emitChanged();
}
