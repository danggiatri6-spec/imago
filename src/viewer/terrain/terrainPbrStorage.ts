import { DEFAULT_TERRAIN_LAYERS, type TerrainTextureLayer } from "./terrainTextures";

export const TERRAIN_PBR_STORAGE_PREFIX = "inrealm_terrain_pbr_v1_";
export const TERRAIN_PBR_SAVE_EVENT = "inrealm:terrain-pbr-save";

export function loadSavedTerrainPbrLayers(simId: string): TerrainTextureLayer[] {
  if (typeof window === "undefined") return DEFAULT_TERRAIN_LAYERS.map((layer) => ({ ...layer }));
  try {
    const raw = window.localStorage.getItem(`${TERRAIN_PBR_STORAGE_PREFIX}${simId}`);
    if (!raw) return DEFAULT_TERRAIN_LAYERS.map((layer) => ({ ...layer }));
    const parsed = JSON.parse(raw) as TerrainTextureLayer[];
    if (!Array.isArray(parsed) || parsed.length < 4 || parsed.length > 8) {
      return DEFAULT_TERRAIN_LAYERS.map((layer) => ({ ...layer }));
    }
    return DEFAULT_TERRAIN_LAYERS.map((defaults, index) => ({
      ...defaults,
      ...(parsed[index] ?? {}),
      index: index as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
    }));
  } catch {
    return DEFAULT_TERRAIN_LAYERS.map((layer) => ({ ...layer }));
  }
}

export function saveTerrainPbrLayers(simId: string, layers: TerrainTextureLayer[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(`${TERRAIN_PBR_STORAGE_PREFIX}${simId}`, JSON.stringify(layers));
    window.dispatchEvent(new CustomEvent(TERRAIN_PBR_SAVE_EVENT, { detail: { simId, layers } }));
    return true;
  } catch {
    window.dispatchEvent(new CustomEvent(TERRAIN_PBR_SAVE_EVENT, { detail: { simId, layers } }));
    return false;
  }
}
