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

export interface FreeVrmPreset {
  id: string;
  name: string;
  labelZh: string;
  vrmVersion: "1.0" | "0.x";
  license: string;
  url: string;
}

export interface OutfitThemePreset {
  id: OutfitThemeId;
  label: string;
  primaryColor: string;
  accentColor: string;
  /** Tint blended onto clothing materials of imported VRMs (null = original textures) */
  vrmTintHex: string | null;
}

export interface AvatarAccessorySpec {
  id: AvatarAccessoryId;
  label: string;
  slot: WearableSlot;
  bone: WearableBoneTarget;
}

export interface VrmNativeWearableMesh {
  id: string;
  name: string;
  category: "clothing" | "accessory";
}

export function getDefaultVrmAvatarUrl(): string {
  return "ruth-max://maxine";
}

/**
 * Default avatar presets: only Base Female Avatar and Base Male Avatar.
 */
export const FREE_VRM_AVATARS: FreeVrmPreset[] = [
  {
    id: "base-female-avatar",
    name: "Base Female Avatar",
    labelZh: "Base Female Avatar",
    vrmVersion: "1.0",
    license: "CC-BY-4.0",
    url: "ruth-max://maxine",
  },
  {
    id: "base-male-avatar",
    name: "Base Male Avatar",
    labelZh: "Base Male Avatar",
    vrmVersion: "1.0",
    license: "CC-BY-4.0",
    url: "ruth-max://maxwell",
  },
];

export const OUTFIT_THEMES: OutfitThemePreset[] = [
  {
    id: "original",
    label: "Default",
    primaryColor: "#1b2a22",
    accentColor: "#38bdf8",
    vrmTintHex: null,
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

const VRM_CLOTHING_MESH_REGEX =
  /cloth|top|tops|shirt|jacket|coat|skirt|dress|pants|bottom|shoe|boot|sock|uniform|vest|hoodie|sweater|cape|cloak|kimono|outfit|wear|costume|suit/i;
const VRM_ACCESSORY_MESH_REGEX =
  /hat|ribbon|tie|bow|scarf|glove|belt|acc|bag|wing|glasses|glass|earring|necklace|choker|hairpin|prop|weapon|wand|umbrella|headband/i;
const VRM_PROTECTED_BODY_REGEX = /face|head|body|skin|eye|iris|mouth|brow|lash|teeth|tongue|hair/i;

export function classifyVrmWearableMesh(meshName: string): "clothing" | "accessory" | null {
  if (!meshName) return null;
  if (VRM_ACCESSORY_MESH_REGEX.test(meshName)) return "accessory";
  if (VRM_CLOTHING_MESH_REGEX.test(meshName)) return "clothing";
  if (VRM_PROTECTED_BODY_REGEX.test(meshName)) return null;
  return null;
}
