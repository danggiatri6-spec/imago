import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";

export interface OutfitTuning {
  /** Double-layer UV make-up / body shader tweak as lightweight JSON references. */
  uvOffset?: [number, number];
  makeupId?: string | null;
  materialOverrides?: Record<string, string | number>;
}

export interface SavedOutfitPreset {
  id: string;
  name: string;
  savedAtMs: number;
  vrmUrl: string | null;
  baseOutfitEquipped: boolean;
  outfitTheme: OutfitThemeId;
  accessories: AvatarAccessoryId[];
  makehumanIds: string[];
  /** Compressed data URL thumbnail of the outfit; null when not captured yet. */
  previewImageUrl: string | null;
  /** Lightweight JSON reference list: base body asset, single-item asset IDs and tuning. */
  bodyAssetId?: string | null;
  itemAssetIds?: string[];
  tuning?: OutfitTuning;
  /** Optional user labels for tag filtering (e.g. daily / sci-fi / classic). */
  tags?: string[];
  /** Pinned to the top of My Outfits. */
  favorite?: boolean;
}

export interface OutfitCompatibilityReport {
  compatible: boolean;
  warnings: string[];
}

const STORAGE_KEY = "imago_saved_outfits_v1";
const MAX_PREVIEW_BYTES = 240_000;
const PREVIEW_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const VALID_THEMES = new Set<string>([
  "original",
  "street-ink",
  "atelier-ivory",
  "cyber-indigo",
  "garden-linen",
]);

function isSafeStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim().length > 0);
}

/** Only compact, inline raster data URLs are stored; SVG/JS/external URLs are rejected. */
export function isSafeOutfitPreviewUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PREVIEW_BYTES &&
    PREVIEW_DATA_URL.test(value)
  );
}

type PreviewSource = Pick<HTMLCanvasElement, "width" | "height" | "toDataURL">;

/** Center-crop a 3:4 portrait thumbnail from the 3D canvas and compress it for localStorage. */
export function makeOutfitPreviewDataUrl(
  source: PreviewSource | null | undefined,
  maxWidth = 180,
  maxHeight = 240,
): string | null {
  if (!source || typeof document === "undefined" || !source.width || !source.height) return null;
  try {
    const ratio = 3 / 4;
    let cropW = source.width;
    let cropH = cropW / ratio;
    if (cropH > source.height) {
      cropH = source.height;
      cropW = cropH * ratio;
    }
    const sx = (source.width - cropW) / 2;
    const sy = (source.height - cropH) / 2;
    const scale = Math.min(maxWidth / cropW, maxHeight / cropH, 1);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(cropW * scale));
    out.height = Math.max(1, Math.round(cropH * scale));
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source as CanvasImageSource, sx, sy, cropW, cropH, 0, 0, out.width, out.height);
    // WebP first (smaller, ideal for IndexedDB); JPEG fallback for older browsers.
    for (const quality of [0.72, 0.55, 0.4]) {
      const webp = out.toDataURL("image/webp", quality);
      if (isSafeOutfitPreviewUrl(webp)) return webp;
    }
    for (const quality of [0.72, 0.55, 0.4]) {
      const url = out.toDataURL("image/jpeg", quality);
      if (isSafeOutfitPreviewUrl(url)) return url;
    }
    return null;
  } catch {
    return null;
  }
}

function persistOutfits(
  updated: SavedOutfitPreset[],
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return updated;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    } catch {
      // localStorage quota exceeded: drop thumbnails rather than losing the outfit itself.
      const withoutPreviews = updated.map((preset) => ({ ...preset, previewImageUrl: null }));
      store.setItem(STORAGE_KEY, JSON.stringify(withoutPreviews));
      return withoutPreviews;
    }
  } catch {
    return updated;
  }
}

export function sanitizeOutfitPreset(raw: unknown): SavedOutfitPreset | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id.trim()) return null;
  if (typeof obj.name !== "string" || !obj.name.trim()) return null;

  const outfitTheme = (typeof obj.outfitTheme === "string" && VALID_THEMES.has(obj.outfitTheme)
    ? obj.outfitTheme
    : "original") as OutfitThemeId;

  return {
    id: obj.id.trim(),
    name: obj.name.trim().slice(0, 64),
    savedAtMs: typeof obj.savedAtMs === "number" && Number.isFinite(obj.savedAtMs) ? obj.savedAtMs : Date.now(),
    vrmUrl: typeof obj.vrmUrl === "string" && obj.vrmUrl.trim() ? obj.vrmUrl.trim() : null,
    baseOutfitEquipped: Boolean(obj.baseOutfitEquipped),
    outfitTheme,
    accessories: isSafeStringArray(obj.accessories) ? (obj.accessories as AvatarAccessoryId[]) : [],
    makehumanIds: isSafeStringArray(obj.makehumanIds) ? obj.makehumanIds : [],
    previewImageUrl: isSafeOutfitPreviewUrl(obj.previewImageUrl) ? obj.previewImageUrl : null,
    bodyAssetId: typeof obj.bodyAssetId === "string" && obj.bodyAssetId.trim() ? obj.bodyAssetId.trim().slice(0, 128) : null,
    itemAssetIds: isSafeStringArray(obj.itemAssetIds) ? obj.itemAssetIds.slice(0, 128) : [],
    tags: isSafeStringArray(obj.tags) ? obj.tags.slice(0, 12).map((tag) => tag.trim().slice(0, 24)) : [],
    favorite: Boolean(obj.favorite),
    tuning: sanitizeOutfitTuning(obj.tuning),
  };
}

function sanitizeOutfitTuning(raw: unknown): OutfitTuning | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const tuning: OutfitTuning = {};
  if (
    Array.isArray(obj.uvOffset) &&
    obj.uvOffset.length === 2 &&
    obj.uvOffset.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 10)
  ) {
    tuning.uvOffset = [obj.uvOffset[0], obj.uvOffset[1]];
  }
  if (typeof obj.makeupId === "string" && obj.makeupId.trim()) {
    tuning.makeupId = obj.makeupId.trim().slice(0, 128);
  }
  if (obj.materialOverrides && typeof obj.materialOverrides === "object" && !Array.isArray(obj.materialOverrides)) {
    const clean: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(obj.materialOverrides as Record<string, unknown>).slice(0, 32)) {
      if (typeof value === "number" && Number.isFinite(value)) clean[key.slice(0, 64)] = value;
      else if (typeof value === "string" && value.length <= 128) clean[key.slice(0, 64)] = value;
    }
    if (Object.keys(clean).length > 0) tuning.materialOverrides = clean;
  }
  return Object.keys(tuning).length > 0 ? tuning : undefined;
}

export function loadSavedOutfits(storage?: Pick<Storage, "getItem">): SavedOutfitPreset[] {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return [];
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeOutfitPreset)
      .filter((item): item is SavedOutfitPreset => item !== null);
  } catch {
    return [];
  }
}

export function saveOutfitPreset(
  preset: Omit<SavedOutfitPreset, "id" | "savedAtMs" | "previewImageUrl"> & {
    id?: string;
    savedAtMs?: number;
    previewImageUrl?: string | null;
  },
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const existing = loadSavedOutfits(storage);
  const cleanName = preset.name.trim().slice(0, 64) || "Untitled Outfit";
  const nextItem: SavedOutfitPreset = {
    id: preset.id?.trim() || `outfit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    savedAtMs: preset.savedAtMs ?? Date.now(),
    vrmUrl: preset.vrmUrl,
    baseOutfitEquipped: preset.baseOutfitEquipped,
    outfitTheme: preset.outfitTheme,
    accessories: [...new Set(preset.accessories)],
    makehumanIds: [...new Set(preset.makehumanIds)],
    previewImageUrl: isSafeOutfitPreviewUrl(preset.previewImageUrl) ? preset.previewImageUrl : null,
    bodyAssetId: preset.bodyAssetId ?? null,
    itemAssetIds: preset.itemAssetIds ? [...new Set(preset.itemAssetIds)].slice(0, 128) : [],
    tags: preset.tags ? [...new Set(preset.tags.map((tag) => tag.trim().slice(0, 24)))].slice(0, 12) : [],
    favorite: Boolean(preset.favorite),
    tuning: sanitizeOutfitTuning(preset.tuning),
  };
  const updated = [nextItem, ...existing.filter((item) => item.id !== nextItem.id)].slice(0, 32);
  return persistOutfits(updated, storage);
}

export interface OutfitPresetPatch {
  name?: string;
  tags?: string[];
  favorite?: boolean;
  vrmUrl?: string | null;
  baseOutfitEquipped?: boolean;
  outfitTheme?: OutfitThemeId;
  accessories?: AvatarAccessoryId[];
  makehumanIds?: string[];
  bodyAssetId?: string | null;
  itemAssetIds?: string[];
  tuning?: OutfitTuning;
  previewImageUrl?: string | null;
  savedAtMs?: number;
}

export function updateOutfitPreset(
  id: string,
  patch: OutfitPresetPatch,
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const updated = loadSavedOutfits(storage).map((preset) => {
    if (preset.id !== id) return preset;
    const merged = {
      ...preset,
      ...patch,
      id: preset.id,
      name: typeof patch.name === "string" ? patch.name.trim().slice(0, 64) || preset.name : preset.name,
      previewImageUrl: patch.previewImageUrl !== undefined
        ? (patch.previewImageUrl !== null && isSafeOutfitPreviewUrl(patch.previewImageUrl) ? patch.previewImageUrl : null)
        : preset.previewImageUrl,
      tuning: patch.tuning !== undefined ? sanitizeOutfitTuning(patch.tuning) : preset.tuning,
    };
    return sanitizeOutfitPreset(merged) ?? preset;
  });
  return persistOutfits(updated, storage);
}

export function toggleOutfitFavorite(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const target = loadSavedOutfits(storage).find((preset) => preset.id === id);
  if (!target) return loadSavedOutfits(storage);
  return updateOutfitPreset(id, { favorite: !target.favorite }, storage);
}

/** Export a portable JSON share code containing only reference lists (no binary assets). */
export function exportOutfitShareCode(presets: readonly SavedOutfitPreset[]): string {
  return JSON.stringify({
    format: "inrealm-outfits-v1",
    exportedAt: new Date().toISOString(),
    outfits: presets.map(({ previewImageUrl: _preview, ...refs }) => refs),
  });
}

/** Import and sanitize a JSON share code; rejects malformed or oversized payloads. */
export function importOutfitShareCode(raw: string): SavedOutfitPreset[] {
  if (raw.length > 200_000) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { outfits?: unknown }).outfits)
        ? (parsed as { outfits: unknown[] }).outfits
        : null;
    if (!list) return [];
    return list
      .slice(0, 32)
      .map(sanitizeOutfitPreset)
      .filter((item): item is SavedOutfitPreset => item !== null);
  } catch {
    return [];
  }
}

export function updateOutfitPresetPreview(
  id: string,
  previewImageUrl: string | null,
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const safeUrl = previewImageUrl !== null && isSafeOutfitPreviewUrl(previewImageUrl)
    ? previewImageUrl
    : null;
  const updated = loadSavedOutfits(storage).map((preset) =>
    preset.id === id ? { ...preset, previewImageUrl: safeUrl } : preset,
  );
  return persistOutfits(updated, storage);
}

export function deleteOutfitPreset(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const updated = loadSavedOutfits(storage).filter((item) => item.id !== id);
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage write errors
  }
  return updated;
}

export function validateOutfitCompatibility(
  preset: SavedOutfitPreset,
  currentVrmUrl: string | null,
): OutfitCompatibilityReport {
  const warnings: string[] = [];
  if (preset.vrmUrl && currentVrmUrl && preset.vrmUrl !== currentVrmUrl) {
    warnings.push("Outfit was saved for a different VRM body; proportions or accessories may shift.");
  }
  if (preset.vrmUrl && preset.makehumanIds.length > 0) {
    warnings.push("MakeHuman clothing items are only applied on the built-in MakeHuman/SL body rig.");
  }
  return {
    compatible: warnings.length === 0,
    warnings,
  };
}
