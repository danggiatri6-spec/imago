export type OutfitThemeId =
  | "original"
  | "ocean-sailor"
  | "sakura-academy"
  | "cyber-midnight"
  | "forest-elf"
  | "sunset-kimono";

export type AvatarAccessoryId =
  | "hair-bob"
  | "hair-long"
  | "sneakers"
  | "boots"
  | "cat-ears"
  | "angel-halo"
  | "witch-hat"
  | "academy-ribbon"
  | "fairy-wings"
  | "cape-cloak"
  | "pleated-skirt"
  | "cyber-backpack"
  | "glow-wand"
  | "parasol"
  | "lantern";

export type WearableSlot = "clothing" | "accessory" | "prop";

export type WearableBoneTarget = "head" | "upperChest" | "hips" | "rightHand" | "leftHand" | "feet";

export interface BaseAvatarPreset {
  id: string;
  name: string;
  labelZh: string;
  license: string;
  url: string;
}

export interface OutfitThemePreset {
  id: OutfitThemeId;
  label: string;
  primaryColor: string;
  accentColor: string;
  /** Tint blended onto imported avatar clothing materials (null = original textures) */
  importedAvatarTintHex: string | null;
}

export interface AvatarAccessorySpec {
  id: AvatarAccessoryId;
  label: string;
  slot: WearableSlot;
  bone: WearableBoneTarget;
}

export interface AvatarNativeWearableMesh {
  id: string;
  name: string;
  category: "clothing" | "accessory";
}

export function getDefaultBaseAvatarUrl(): string {
  return "ruth-max://maxine";
}

/**
 * Default avatar presets: only Base Female Avatar and Base Male Avatar.
 */
export const BASE_AVATAR_PRESETS: BaseAvatarPreset[] = [
  {
    id: "base-female-avatar",
    name: "Base Female Avatar",
    labelZh: "基础女性身体素体",
    license: "CC-BY-4.0",
    url: "ruth-max://maxine",
  },
  {
    id: "base-male-avatar",
    name: "Base Male Avatar",
    labelZh: "基础男性身体素体",
    license: "CC-BY-4.0",
    url: "ruth-max://maxwell",
  },
];

/**
 * Compatibility alias for the newer viewer shell. These are the two SL Bento
 * base bodies, not VRM catalogue entries; no sample/NPC avatars are included.
 * @deprecated Prefer BASE_AVATAR_PRESETS in new code.
 */
export const FREE_VRM_AVATARS: Array<BaseAvatarPreset & { vrmVersion: string }> =
  BASE_AVATAR_PRESETS.map((preset) => ({ ...preset, vrmVersion: "SL Bento" }));

export const OUTFIT_THEMES: OutfitThemePreset[] = [
  {
    id: "original",
    label: "默认外观",
    primaryColor: "#1b2a22",
    accentColor: "#38bdf8",
    importedAvatarTintHex: null,
  },
];

// All non-OpenSim procedural clothing, accessories and props have been removed.
export const AVATAR_ACCESSORIES: AvatarAccessorySpec[] = [];

export function getOutfitTheme(id: OutfitThemeId): OutfitThemePreset {
  return OUTFIT_THEMES.find((t) => t.id === id) ?? OUTFIT_THEMES[0];
}

export function getWearableSpec(id: AvatarAccessoryId): AvatarAccessorySpec | undefined {
  return AVATAR_ACCESSORIES.find((item) => item.id === id);
}

const AVATAR_CLOTHING_MESH_REGEX =
  /cloth|top|tops|shirt|jacket|coat|skirt|dress|pants|bottom|shoe|boot|sock|uniform|vest|hoodie|sweater|cape|cloak|kimono|outfit|wear|costume|suit/i;
const AVATAR_ACCESSORY_MESH_REGEX =
  /hat|ribbon|tie|bow|scarf|glove|belt|acc|bag|wing|glasses|glass|earring|necklace|choker|hairpin|prop|weapon|wand|umbrella|headband/i;
const PROTECTED_BODY_MESH_REGEX = /face|head|body|skin|eye|iris|mouth|brow|lash|teeth|tongue|hair/i;

export function classifyAvatarWearableMesh(meshName: string): "clothing" | "accessory" | null {
  if (!meshName) return null;
  if (AVATAR_ACCESSORY_MESH_REGEX.test(meshName)) return "accessory";
  if (AVATAR_CLOTHING_MESH_REGEX.test(meshName)) return "clothing";
  if (PROTECTED_BODY_MESH_REGEX.test(meshName)) return null;
  return null;
}
