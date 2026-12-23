import { safeLocalStorageSetItem } from "../../services/userPreferencesStore";

export const SIM_ASSET_PACKS_STORAGE_KEY = "world_sim_asset_packs_v1";
const ASSET_BLOB_DB_NAME = "world_sim_asset_blobs_v1";
const ASSET_BLOB_STORE = "blobs";

export type SimAssetSlotKey =
  | "terrainGlb"
  | "bambooGlb"
  | "rockGlb"
  | "cliffAlbedoTex"
  | "cliffNormalTex"
  | "bambooLeafTex";

export interface SimAssetSlotRef {
  /** Remote HTTPS URL or local IndexedDB key (`idb://<key>`) */
  uri: string;
  fileName: string;
  format: "glb" | "ktx2" | "image";
  sizeBytes?: number;
  updatedAtIso: string;
}

export interface SimAssetPackConfig {
  simId: string;
  label?: string;
  /** Optional scale multiplier when importing external bamboo GLB trees */
  bambooScale?: number;
  /** Optional scale multiplier when importing external boulder GLB rocks */
  rockScale?: number;
  /** Optional Y offset when replacing the island terrain with an external Blender GLB */
  terrainYOffset?: number;
  slots: Partial<Record<SimAssetSlotKey, SimAssetSlotRef>>;
  updatedAtIso: string;
}

export type SimAssetPackMap = Record<string, SimAssetPackConfig>;

export function loadAllSimAssetPacks(): SimAssetPackMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SIM_ASSET_PACKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as SimAssetPackMap;
  } catch {
    return {};
  }
}

export function loadSimAssetPack(simId: string): SimAssetPackConfig | null {
  const all = loadAllSimAssetPacks();
  return all[simId] ?? null;
}

export function saveSimAssetPack(config: SimAssetPackConfig): void {
  if (typeof window === "undefined") return;
  const all = loadAllSimAssetPacks();
  all[config.simId] = {
    ...config,
    updatedAtIso: new Date().toISOString(),
  };
  safeLocalStorageSetItem(SIM_ASSET_PACKS_STORAGE_KEY, JSON.stringify(all));
}

export function clearSimAssetPack(simId: string): void {
  if (typeof window === "undefined") return;
  const all = loadAllSimAssetPacks();
  delete all[simId];
  safeLocalStorageSetItem(SIM_ASSET_PACKS_STORAGE_KEY, JSON.stringify(all));
}

export function clearSimAssetSlot(simId: string, slot: SimAssetSlotKey): SimAssetPackConfig | null {
  const existing = loadSimAssetPack(simId);
  if (!existing) return null;
  const nextSlots = { ...existing.slots };
  delete nextSlots[slot];
  const next: SimAssetPackConfig = {
    ...existing,
    slots: nextSlots,
    updatedAtIso: new Date().toISOString(),
  };
  saveSimAssetPack(next);
  return next;
}

export function setSimAssetSlotUrl(
  simId: string,
  slot: SimAssetSlotKey,
  url: string,
  fileName?: string,
): SimAssetPackConfig {
  const trimmed = url.trim();
  const inferredFormat: "glb" | "ktx2" | "image" =
    slot === "terrainGlb" || slot === "bambooGlb" || slot === "rockGlb"
      ? "glb"
      : /\.ktx2(\?|$)/i.test(trimmed)
        ? "ktx2"
        : "image";
  const existing = loadSimAssetPack(simId) ?? {
    simId,
    slots: {},
    updatedAtIso: new Date().toISOString(),
  };
  const next: SimAssetPackConfig = {
    ...existing,
    slots: {
      ...existing.slots,
      [slot]: {
        uri: trimmed,
        fileName: fileName || trimmed.split("/").pop()?.split("?")[0] || `${slot}.${inferredFormat}`,
        format: inferredFormat,
        updatedAtIso: new Date().toISOString(),
      },
    },
    updatedAtIso: new Date().toISOString(),
  };
  saveSimAssetPack(next);
  return next;
}

function openAssetBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(ASSET_BLOB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ASSET_BLOB_STORE)) {
        db.createObjectStore(ASSET_BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open asset blob DB"));
  });
}

/**
 * Stores an uploaded binary asset (.glb / .ktx2 / .png / .jpg / .webp) in IndexedDB
 * and binds it to the specified Sim asset slot.
 */
export async function uploadSimAssetSlotFile(
  simId: string,
  slot: SimAssetSlotKey,
  file: File,
): Promise<SimAssetPackConfig> {
  const blobKey = `${simId}:${slot}:${Date.now().toString(36)}`;
  const buffer = await file.arrayBuffer();
  const db = await openAssetBlobDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ASSET_BLOB_STORE, "readwrite");
    tx.objectStore(ASSET_BLOB_STORE).put(
      new Blob([buffer], { type: file.type || "application/octet-stream" }),
      blobKey,
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to store asset blob"));
  });
  db.close();

  const format: "glb" | "ktx2" | "image" =
    /\.glb$|\.gltf$/i.test(file.name)
      ? "glb"
      : /\.ktx2$/i.test(file.name)
        ? "ktx2"
        : "image";

  const existing = loadSimAssetPack(simId) ?? {
    simId,
    slots: {},
    updatedAtIso: new Date().toISOString(),
  };
  const next: SimAssetPackConfig = {
    ...existing,
    slots: {
      ...existing.slots,
      [slot]: {
        uri: `idb://${blobKey}`,
        fileName: file.name,
        format,
        sizeBytes: file.size,
        updatedAtIso: new Date().toISOString(),
      },
    },
    updatedAtIso: new Date().toISOString(),
  };
  saveSimAssetPack(next);
  return next;
}

/**
 * Resolves a slot URI (`https://...` or `idb://...`) to a fetchable URL (creating a Blob URL for IndexedDB).
 * Caller should revoke `revoke()` on cleanup.
 */
export async function resolveSimAssetUri(
  uri: string,
): Promise<{ url: string; revoke: () => void } | null> {
  if (!uri) return null;
  if (!uri.startsWith("idb://")) {
    return { url: uri, revoke: () => {} };
  }
  const key = uri.slice("idb://".length);
  try {
    const db = await openAssetBlobDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(ASSET_BLOB_STORE, "readonly");
      const req = tx.objectStore(ASSET_BLOB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Failed to read asset blob"));
    });
    db.close();
    if (!blob) return null;
    const objUrl = URL.createObjectURL(blob);
    return { url: objUrl, revoke: () => URL.revokeObjectURL(objUrl) };
  } catch {
    return null;
  }
}

export function exportSimAssetPackManifest(simId: string): string {
  const pack = loadSimAssetPack(simId) ?? {
    simId,
    slots: {},
    updatedAtIso: new Date().toISOString(),
  };
  return JSON.stringify(pack, null, 2);
}

export function importSimAssetPackManifest(simId: string, jsonText: string): SimAssetPackConfig {
  const parsed = JSON.parse(jsonText) as Partial<SimAssetPackConfig>;
  if (!parsed || typeof parsed !== "object" || !parsed.slots || typeof parsed.slots !== "object") {
    throw new Error("无效的资产包 JSON：缺少 slots 字段");
  }
  const next: SimAssetPackConfig = {
    simId,
    label: typeof parsed.label === "string" ? parsed.label : undefined,
    bambooScale: typeof parsed.bambooScale === "number" ? parsed.bambooScale : undefined,
    rockScale: typeof parsed.rockScale === "number" ? parsed.rockScale : undefined,
    terrainYOffset: typeof parsed.terrainYOffset === "number" ? parsed.terrainYOffset : undefined,
    slots: parsed.slots,
    updatedAtIso: new Date().toISOString(),
  };
  saveSimAssetPack(next);
  return next;
}
