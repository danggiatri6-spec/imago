import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { SlShapeParams, SlSkinParams, SkinZoneId } from "../avatar/SlShapeAndSkinEditor";
import type { SlSkinUvBlendMode, SlSkinUvOverlayLayer } from "../avatar/slSkinUvOverlay";

export interface PlatformAccessoryTransform { position: [number, number, number]; rotation: [number, number, number]; scale: number; }

export interface SavedOutfitPreset {
  id: string;
  name: string;
  savedAtMs: number;
  vrmUrl: string | null;
  baseOutfitEquipped: boolean;
  outfitTheme: OutfitThemeId;
  accessories: AvatarAccessoryId[];
  makehumanIds: string[];
  /** Stable IDs of published SL Bento rigged garments worn with this outfit. */
  riggedWearableAssetIds?: string[];
  /** Published platform Accessory IDs attached to SL Bento bones. */
  platformAccessoryAssetIds?: string[];
  platformAccessoryTransforms?: Record<string, PlatformAccessoryTransform>;
  /** Small JPEG preview captured from the live avatar viewport. */
  thumbnailDataUrl?: string;
  /** Authenticated cloud screenshot endpoint for a persisted outfit. */
  thumbnailUrl?: string;
  /** Stable platform catalog reference; never persist a temporary blob URL as the avatar identity. */
  avatarAssetId?: string | null;
  /** Versioned SL Shape v3 slider snapshot captured with this outfit. */
  shapeParams?: SlShapeParams;
  /** Compact SL Skin visual-parameter snapshot; texture maps remain external assets. */
  skinParams?: Partial<SlSkinParams>;
  /** Stable platform catalog IDs for head/upper/lower skin albedo textures. */
  skinTextureAssetIds?: Partial<Record<"head" | "upper" | "lower", string>>;
  /** Skin UV overlay layer references captured with this outfit. */
  skinUvOverlays?: Partial<Record<SkinZoneId, SlSkinUvOverlayLayer[]>>;
  /** Native LLWearable v22 Skin payload snapshot; textures remain referenced by stable catalog IDs. */
  skinWearableSnapshot?: { name: string; description?: string; parameters: Record<number, number>; textures: Partial<Record<"head" | "upper" | "lower", string>> };
}

export interface OutfitCompatibilityReport {
  compatible: boolean;
  warnings: string[];
}

const STORAGE_KEY = "imago_saved_outfits_v1";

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

function sanitizeSkinParams(raw: unknown): Partial<SlSkinParams> {
  const source = raw as Record<string, unknown>;
  const safe: Record<string, number> = {};
  const keys: Array<keyof SlSkinParams> = [
    "pigment", "ruddiness", "rainbowColor", "facialDefinition", "freckles", "wrinkles", "rosyComplexion", "lipPinkness",
    "lipstick", "lipstickColor", "lipgloss", "blush", "blushColor", "blushOpacity", "innerShadow", "innerShadowColor",
    "innerShadowOpacity", "outerShadow", "outerShadowColor", "outerShadowOpacity", "eyeliner", "eyelinerColor", "nailPolish",
    "nailPolishColor", "bodyDefinition", "bodyFreckles", "bodyHair", "skinRoughness", "skinMetallic",
  ];
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) safe[key] = Math.max(0, Math.min(100, value));
  }
  return safe;
}

function sanitizeSkinUvOverlays(raw: unknown): Partial<Record<SkinZoneId, SlSkinUvOverlayLayer[]>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const result: Partial<Record<SkinZoneId, SlSkinUvOverlayLayer[]>> = {};
  const blendModes = new Set<SlSkinUvBlendMode>(["source-over", "multiply", "screen", "overlay", "darken", "lighten"]);
  for (const zone of ["head", "upper", "lower"] as const) {
    const entries = source[zone];
    if (!Array.isArray(entries)) continue;
    const safe: SlSkinUvOverlayLayer[] = [];
    for (const entry of entries.slice(0, 16)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const layer = entry as Record<string, unknown>;
      const assetId = typeof layer.assetId === "string" ? layer.assetId.trim().slice(0, 128) : "";
      const url = typeof layer.url === "string" ? layer.url : "";
      const safeUrl = /^https:\/\//i.test(url) || (/^data:image\/(png|webp);base64,/i.test(url) && url.length <= 2_800_000);
      const localIndexedDbAsset = assetId.startsWith("local-uv-") && !url;
      const cloudOverlayAsset = assetId.startsWith("cloud-uv-") && !url;
      if (!assetId || (!safeUrl && !localIndexedDbAsset && !cloudOverlayAsset)) continue;
      const opacity = typeof layer.opacity === "number" && Number.isFinite(layer.opacity) ? Math.max(0, Math.min(1, layer.opacity)) : 1;
      const blendMode = typeof layer.blendMode === "string" && blendModes.has(layer.blendMode as SlSkinUvBlendMode)
        ? layer.blendMode as SlSkinUvBlendMode
        : "source-over";
      const features = new Set(["lips", "eyeliner", "eyeshadow", "blush", "freckles", "nails", "body-detail", "custom"]);
      const feature = typeof layer.feature === "string" && features.has(layer.feature) ? layer.feature as SlSkinUvOverlayLayer["feature"] : undefined;
      const rect = layer.uvRect && typeof layer.uvRect === "object" && !Array.isArray(layer.uvRect)
        ? layer.uvRect as Record<string, unknown>
        : null;
      const uvRect = rect
        && [rect.x, rect.y, rect.width, rect.height].every(value => typeof value === "number" && Number.isFinite(value))
        && (rect.x as number) >= 0 && (rect.y as number) >= 0
        && (rect.width as number) > 0 && (rect.height as number) > 0
        && (rect.x as number) + (rect.width as number) <= 1
        && (rect.y as number) + (rect.height as number) <= 1
        ? { x: rect.x as number, y: rect.y as number, width: rect.width as number, height: rect.height as number }
        : undefined;
      safe.push({ assetId, ...(url ? { url } : {}), opacity, blendMode, ...(feature ? { feature } : {}), ...(uvRect ? { uvRect } : {}) });
    }
    if (safe.length) result[zone] = safe;
  }
  return result;
}

function sanitizeShapeParams(raw: unknown): SlShapeParams {
  const source = raw as Record<string, unknown>;
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === "sex") { if (value === "male" || value === "female") safe[key] = value; }
    else if (typeof value === "number" && Number.isFinite(value)) safe[key] = Math.max(0, Math.min(100, value));
  }
  return safe as unknown as SlShapeParams;
}

function sanitizePlatformAccessoryTransforms(raw: unknown): Record<string, PlatformAccessoryTransform> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, PlatformAccessoryTransform> = {};
  for (const [id, item] of Object.entries(raw as Record<string, unknown>).slice(0, 32)) {
    if (!id.trim() || !item || typeof item !== "object" || Array.isArray(item)) continue;
    const value = item as Record<string, unknown>;
    const vector = (candidate: unknown): [number, number, number] =>
      Array.isArray(candidate) && candidate.length === 3 && candidate.every(n => typeof n === "number" && Number.isFinite(n))
        ? candidate.map(n => Math.max(-2, Math.min(2, n as number))) as [number, number, number]
        : [0, 0, 0];
    const scale = typeof value.scale === "number" && Number.isFinite(value.scale) ? Math.max(0.05, Math.min(5, value.scale)) : 1;
    result[id.slice(0, 128)] = { position: vector(value.position), rotation: vector(value.rotation), scale };
  }
  return result;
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
    vrmUrl: typeof obj.vrmUrl === "string" && /^https?:\/\//i.test(obj.vrmUrl.trim()) ? obj.vrmUrl.trim() : null,
    avatarAssetId: typeof obj.avatarAssetId === "string" && obj.avatarAssetId.trim() ? obj.avatarAssetId.trim() : null,
    ...(obj.shapeParams && typeof obj.shapeParams === "object" && !Array.isArray(obj.shapeParams) ? { shapeParams: sanitizeShapeParams(obj.shapeParams) } : {}),
    ...(obj.skinParams && typeof obj.skinParams === "object" && !Array.isArray(obj.skinParams) ? { skinParams: sanitizeSkinParams(obj.skinParams) } : {}),
    ...(obj.skinUvOverlays && typeof obj.skinUvOverlays === "object" && !Array.isArray(obj.skinUvOverlays) ? { skinUvOverlays: sanitizeSkinUvOverlays(obj.skinUvOverlays) } : {}),
    ...(obj.skinWearableSnapshot && typeof obj.skinWearableSnapshot === "object" && !Array.isArray(obj.skinWearableSnapshot) ? (() => {
      const wearable = obj.skinWearableSnapshot as Record<string, unknown>;
      const parameters = wearable.parameters && typeof wearable.parameters === "object" && !Array.isArray(wearable.parameters) ? wearable.parameters as Record<string, unknown> : {};
      const textures = wearable.textures && typeof wearable.textures === "object" && !Array.isArray(wearable.textures) ? wearable.textures as Record<string, unknown> : {};
      const safeParameters: Record<number, number> = {};
      for (const [id, value] of Object.entries(parameters)) if (/^\d+$/.test(id) && typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1) safeParameters[Number(id)] = value;
      const safeTextures: Record<string, string> = {};
      for (const zone of ["head", "upper", "lower"] as const) if (typeof textures[zone] === "string" && /^[0-9a-f-]{36}$/i.test(textures[zone] as string)) safeTextures[zone] = (textures[zone] as string).toLowerCase();
      return typeof wearable.name === "string" && wearable.name.trim() ? { skinWearableSnapshot: { name: wearable.name.slice(0, 128), ...(typeof wearable.description === "string" ? { description: wearable.description.slice(0, 2047) } : {}), parameters: safeParameters, textures: safeTextures } } : {};
    })() : {}),
    ...(obj.skinTextureAssetIds && typeof obj.skinTextureAssetIds === "object" && !Array.isArray(obj.skinTextureAssetIds) ? {
      skinTextureAssetIds: Object.fromEntries((["head", "upper", "lower"] as const)
        .filter((zone) => typeof (obj.skinTextureAssetIds as Record<string, unknown>)[zone] === "string" && String((obj.skinTextureAssetIds as Record<string, unknown>)[zone]).trim().length > 0)
        .map((zone) => [zone, String((obj.skinTextureAssetIds as Record<string, unknown>)[zone]).trim().slice(0, 128)])),
    } : {}),
    baseOutfitEquipped: Boolean(obj.baseOutfitEquipped),
    outfitTheme,
    accessories: isSafeStringArray(obj.accessories) ? (obj.accessories as AvatarAccessoryId[]) : [],
    makehumanIds: isSafeStringArray(obj.makehumanIds) ? obj.makehumanIds : [],
    riggedWearableAssetIds: isSafeStringArray(obj.riggedWearableAssetIds) ? [...new Set(obj.riggedWearableAssetIds)] : [],
    platformAccessoryAssetIds: Array.isArray(obj.platformAccessoryAssetIds) ? [...new Set(obj.platformAccessoryAssetIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))].slice(0, 32) : [],
    platformAccessoryTransforms: sanitizePlatformAccessoryTransforms(obj.platformAccessoryTransforms),
    ...(typeof obj.thumbnailDataUrl === "string" && /^data:image\/jpeg;base64,/.test(obj.thumbnailDataUrl) && obj.thumbnailDataUrl.length <= 60_000
      ? { thumbnailDataUrl: obj.thumbnailDataUrl }
      : {}),
  };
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
  preset: Omit<SavedOutfitPreset, "id" | "savedAtMs"> & { id?: string; savedAtMs?: number },
  storage?: Pick<Storage, "getItem" | "setItem">,
): SavedOutfitPreset[] {
  const existing = loadSavedOutfits(storage);
  const cleanName = preset.name.trim().slice(0, 64) || "Untitled Outfit";
  const nextItem: SavedOutfitPreset = {
    id: preset.id?.trim() || `outfit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    savedAtMs: preset.savedAtMs ?? Date.now(),
    vrmUrl: preset.vrmUrl,
    avatarAssetId: preset.avatarAssetId ?? null,
    ...(preset.shapeParams ? { shapeParams: sanitizeShapeParams(preset.shapeParams) } : {}),
    ...(preset.skinParams ? { skinParams: sanitizeSkinParams(preset.skinParams) } : {}),
    ...(preset.skinUvOverlays ? { skinUvOverlays: sanitizeSkinUvOverlays(preset.skinUvOverlays) } : {}),
    ...(preset.skinTextureAssetIds ? { skinTextureAssetIds: { ...preset.skinTextureAssetIds } } : {}),
    ...(preset.skinWearableSnapshot ? { skinWearableSnapshot: { ...preset.skinWearableSnapshot, parameters: { ...preset.skinWearableSnapshot.parameters }, textures: { ...preset.skinWearableSnapshot.textures } } } : {}),
    baseOutfitEquipped: preset.baseOutfitEquipped,
    outfitTheme: preset.outfitTheme,
    accessories: [...new Set(preset.accessories)],
    makehumanIds: [...new Set(preset.makehumanIds)],
    riggedWearableAssetIds: [...new Set(preset.riggedWearableAssetIds ?? [])],
    platformAccessoryAssetIds: [...new Set((preset.platformAccessoryAssetIds ?? []).filter((id) => typeof id === "string" && id.trim().length > 0).map((id) => id.trim().slice(0, 128)))].slice(0, 32),
    platformAccessoryTransforms: sanitizePlatformAccessoryTransforms(preset.platformAccessoryTransforms),
    ...(typeof preset.thumbnailDataUrl === "string" && /^data:image\/jpeg;base64,/.test(preset.thumbnailDataUrl) && preset.thumbnailDataUrl.length <= 60_000
      ? { thumbnailDataUrl: preset.thumbnailDataUrl }
      : {}),
  };
  const updated = [nextItem, ...existing.filter((item) => item.id !== nextItem.id)].slice(0, 32);
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Graceful degradation if storage quota is full
  }
  return updated;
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
