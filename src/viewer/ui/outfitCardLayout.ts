import type { OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { SavedOutfitPreset } from "../social/outfitPresetsStore";

export const OUTFIT_CUSTOM_TAGS_KEY = "inrealm.outfit.customTags.v1";

/** Parse user-defined tags separated by commas, Chinese commas or whitespace. */
export function parseCustomTags(raw: string): string[] {
  const parts = raw.split(/[,，、\s]+/).map((part) => part.trim().slice(0, 16)).filter(Boolean);
  return [...new Set(parts)].slice(0, 8);
}

/** Merge persisted custom tags with tags already used by saved outfits. */
export function collectOutfitTags(
  presets: readonly SavedOutfitPreset[],
  custom: readonly string[] = [],
): string[] {
  const tags = new Set<string>(custom.map((tag) => tag.trim().slice(0, 16)).filter(Boolean));
  for (const preset of presets) {
    for (const tag of preset.tags ?? []) {
      const clean = tag.trim().slice(0, 16);
      if (clean) tags.add(clean);
    }
  }
  return [...tags].slice(0, 24);
}

export type OutfitFilterId = "all" | "favorite" | `tag:${string}`;

export function matchesOutfitFilter(preset: SavedOutfitPreset, filter: OutfitFilterId): boolean {
  if (filter === "all") return true;
  if (filter === "favorite") return Boolean(preset.favorite);
  return (preset.tags ?? []).includes(filter.slice(4));
}

/** Build a minimal, unclothed avatar state for the Take Off action (keeps current body). */
export function buildTakeOffState(current: {
  vrmUrl: string | null;
  name?: string;
}): SavedOutfitPreset {
  return {
    id: "take-off",
    name: current.name ?? "Take Off",
    savedAtMs: Date.now(),
    vrmUrl: current.vrmUrl,
    baseOutfitEquipped: false,
    outfitTheme: "original" as OutfitThemeId,
    accessories: [],
    makehumanIds: [],
    bodyAssetId: current.vrmUrl,
    itemAssetIds: [],
    tags: [],
    favorite: false,
    previewImageUrl: null,
  };
}

export function loadCustomTags(storage?: Pick<Storage, "getItem">): string[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return [];
  try {
    const raw = store.getItem(OUTFIT_CUSTOM_TAGS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parseCustomTags(parsed.filter((item): item is string => typeof item === "string").join(","));
  } catch {
    return [];
  }
}

export function saveCustomTags(
  tags: readonly string[],
  storage?: Pick<Storage, "getItem" | "setItem">,
): string[] {
  const clean = parseCustomTags(tags.join(","));
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  try {
    store?.setItem(OUTFIT_CUSTOM_TAGS_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota / privacy mode
  }
  return clean;
}
