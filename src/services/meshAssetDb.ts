import type { ImportedGlbAsset } from "../viewer/social/creatorGlbImport";
import type { PlacedWorldObject } from "../viewer/social/favoritesAndSearch";

const DB_NAME = "world_mesh_assets_v1";
const STORE_NAME = "blobs";
const DB_VERSION = 1;

const inMemoryMeshBlobCache = new Map<string, Blob>();

function openMeshDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveMeshBlobToDb(assetId: string, blob: Blob): Promise<void> {
  inMemoryMeshBlobCache.set(assetId, blob);
  const db = await openMeshDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(blob, assetId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadMeshBlobFromDb(assetId: string): Promise<Blob | null> {
  const mem = inMemoryMeshBlobCache.get(assetId);
  if (mem) return mem;
  const db = await openMeshDb();
  if (!db) return null;
  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(assetId);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        resolve(val instanceof Blob ? val : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteMeshBlobFromDb(assetId: string): Promise<void> {
  inMemoryMeshBlobCache.delete(assetId);
  const db = await openMeshDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(assetId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Strips dead cross-session blob: URLs before initial mount so Three.js
 * never attempts to fetch an invalidated blob URL before IndexedDB hydrates.
 */
export function sanitizeRestoredPlacedObjects(
  placed: readonly PlacedWorldObject[],
): PlacedWorldObject[] {
  return placed.map((obj) =>
    obj.objectKind === "custom-glb" && obj.glbUrl?.startsWith("blob:")
      ? { ...obj, glbUrl: undefined }
      : obj,
  );
}

/**
 * Re-mints fresh runtime blob: URLs from IndexedDB for all locally imported
 * GLB/Mesh assets and updates matching placed objects.
 */
export async function hydrateLocalMeshUrls(
  assets: readonly ImportedGlbAsset[],
  placed: readonly PlacedWorldObject[],
): Promise<{ assets: ImportedGlbAsset[]; placed: PlacedWorldObject[] }> {
  const freshUrlByAssetId = new Map<string, string>();
  const hydratedAssets: ImportedGlbAsset[] = [];

  for (const asset of assets) {
    if (asset.isBlobUrl) {
      const blob = await loadMeshBlobFromDb(asset.id);
      if (blob && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        const freshUrl = URL.createObjectURL(blob);
        freshUrlByAssetId.set(asset.id, freshUrl);
        hydratedAssets.push({ ...asset, url: freshUrl });
      } else {
        hydratedAssets.push({ ...asset, url: "" });
      }
    } else {
      hydratedAssets.push(asset);
    }
  }

  const hydratedPlaced = placed.map((obj) => {
    if (obj.objectKind !== "custom-glb") return obj;
    const fresh = freshUrlByAssetId.get(obj.favoriteId);
    if (fresh) {
      return { ...obj, glbUrl: fresh };
    }
    return obj;
  });

  return { assets: hydratedAssets, placed: hydratedPlaced };
}

export const IDB_TEXTURE_PREFIX = "idb-tex:";
const TEXTURE_URL_FIELDS = [
  "customBaseDataUrl",
  "customNormalDataUrl",
  "customOrmDataUrl",
  "customEmissiveDataUrl",
  "bakedLightmapDataUrl",
] as const;

const textureDataUrlCache = new Map<string, string>();
const persistedTextureIds = new Set<string>();

function computeTextureHash(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < dataUrl.length; i++) {
    const ch = dataUrl.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${dataUrl.length}`;
}

export async function saveTextureDataUrlToDb(texId: string, dataUrl: string): Promise<void> {
  const db = await openMeshDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(dataUrl, texId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadTextureDataUrlFromDb(texId: string): Promise<string | null> {
  const cached = textureDataUrlCache.get(texId);
  if (cached) return cached;
  const db = await openMeshDb();
  if (!db) return null;
  return new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(texId);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        if (typeof val === "string") {
          textureDataUrlCache.set(texId, val);
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/**
 * Replaces large `data:image/...` custom textures in placedObjects with compact
 * `idb-tex:<hash>` references for localStorage, persisting full DataURLs in IndexedDB.
 */
export function offloadPlacedObjectTexturesToIndexedDb(
  placed: readonly PlacedWorldObject[],
): { strippedPlaced: PlacedWorldObject[]; pendingWrites: Promise<void> } {
  const writes: Promise<void>[] = [];

  const stripLayer = <T extends Record<string, unknown>>(layer: T): T => {
    let next: T | null = null;
    for (const field of TEXTURE_URL_FIELDS) {
      const val = layer[field];
      if (typeof val === "string" && val.startsWith("data:image/") && val.length > 256) {
        const texId = `${IDB_TEXTURE_PREFIX}${computeTextureHash(val)}`;
        textureDataUrlCache.set(texId, val);
        if (!persistedTextureIds.has(texId)) {
          persistedTextureIds.add(texId);
          writes.push(saveTextureDataUrlToDb(texId, val));
        }
        if (!next) next = { ...layer };
        (next as Record<string, unknown>)[field] = texId;
      }
    }
    return next ?? layer;
  };

  const strippedPlaced = placed.map((obj) => {
    let changed = false;
    let nextLayers = obj.materialLayers;
    if (nextLayers) {
      const stripped = stripLayer(nextLayers as unknown as Record<string, unknown>);
      if (stripped !== (nextLayers as unknown)) {
        nextLayers = stripped as unknown as typeof obj.materialLayers;
        changed = true;
      }
    }

    let nextLinkparts = obj.linkpartMaterials;
    if (nextLinkparts) {
      let lpChanged = false;
      const clonedLp: Record<string, Partial<NonNullable<typeof obj.materialLayers>>> = {};
      for (const [partName, partCfg] of Object.entries(nextLinkparts)) {
        if (partCfg) {
          const strippedPart = stripLayer(partCfg as unknown as Record<string, unknown>);
          if (strippedPart !== (partCfg as unknown)) lpChanged = true;
          clonedLp[partName] = strippedPart as Partial<NonNullable<typeof obj.materialLayers>>;
        }
      }
      if (lpChanged) {
        nextLinkparts = clonedLp;
        changed = true;
      }
    }

    return changed ? { ...obj, materialLayers: nextLayers, linkpartMaterials: nextLinkparts } : obj;
  });

  return {
    strippedPlaced,
    pendingWrites: writes.length > 0 ? Promise.all(writes).then(() => undefined) : Promise.resolve(),
  };
}

/**
 * Restores `idb-tex:<hash>` references in placedObjects back to full DataURLs from IndexedDB.
 */
export async function hydratePlacedObjectTexturesFromIndexedDb(
  placed: readonly PlacedWorldObject[],
): Promise<PlacedWorldObject[]> {
  const neededIds = new Set<string>();
  const collectIds = (layer?: Record<string, unknown>) => {
    if (!layer) return;
    for (const field of TEXTURE_URL_FIELDS) {
      const val = layer[field];
      if (typeof val === "string" && val.startsWith(IDB_TEXTURE_PREFIX)) {
        neededIds.add(val);
      }
    }
  };
  for (const obj of placed) {
    collectIds(obj.materialLayers as unknown as Record<string, unknown> | undefined);
    if (obj.linkpartMaterials) {
      for (const partCfg of Object.values(obj.linkpartMaterials)) {
        collectIds(partCfg as unknown as Record<string, unknown> | undefined);
      }
    }
  }
  if (neededIds.size === 0) return placed as PlacedWorldObject[];

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(neededIds).map(async (texId) => {
      const dataUrl = await loadTextureDataUrlFromDb(texId);
      if (dataUrl) resolvedMap.set(texId, dataUrl);
    }),
  );
  if (resolvedMap.size === 0) return placed as PlacedWorldObject[];

  const hydrateLayer = <T extends Record<string, unknown>>(layer: T): T => {
    let next: T | null = null;
    for (const field of TEXTURE_URL_FIELDS) {
      const val = layer[field];
      if (typeof val === "string" && val.startsWith(IDB_TEXTURE_PREFIX)) {
        const resolved = resolvedMap.get(val);
        if (resolved) {
          if (!next) next = { ...layer };
          (next as Record<string, unknown>)[field] = resolved;
        }
      }
    }
    return next ?? layer;
  };

  return placed.map((obj) => {
    let changed = false;
    let nextLayers = obj.materialLayers;
    if (nextLayers) {
      const hydrated = hydrateLayer(nextLayers as unknown as Record<string, unknown>);
      if (hydrated !== (nextLayers as unknown)) {
        nextLayers = hydrated as unknown as typeof obj.materialLayers;
        changed = true;
      }
    }
    let nextLinkparts = obj.linkpartMaterials;
    if (nextLinkparts) {
      let lpChanged = false;
      const clonedLp: Record<string, Partial<NonNullable<typeof obj.materialLayers>>> = {};
      for (const [partName, partCfg] of Object.entries(nextLinkparts)) {
        if (partCfg) {
          const hydratedPart = hydrateLayer(partCfg as unknown as Record<string, unknown>);
          if (hydratedPart !== (partCfg as unknown)) lpChanged = true;
          clonedLp[partName] = hydratedPart as Partial<NonNullable<typeof obj.materialLayers>>;
        }
      }
      if (lpChanged) {
        nextLinkparts = clonedLp;
        changed = true;
      }
    }
    return changed ? { ...obj, materialLayers: nextLayers, linkpartMaterials: nextLinkparts } : obj;
  });
}
