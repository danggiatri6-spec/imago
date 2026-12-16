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

function resolveVrmPublicBase(): string {
  const rawBase =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  return rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
}

export function getDefaultVrmAvatarUrl(): string {
  return `${resolveVrmPublicBase()}avatars/vrm/Seed-san.vrm`;
}

/**
 * Verified free, open-license official VRM sample avatars (bundled locally + jsDelivr fallback).
 */
export const FREE_VRM_AVATARS: FreeVrmPreset[] = [
  {
    id: "seed-san",
    name: "Seed-san",
    labelZh: "Seed-san (默认 · 官方免费 VRM 1.0)",
    vrmVersion: "1.0",
    license: "VRM Public License / CC0",
    url: `${resolveVrmPublicBase()}avatars/vrm/Seed-san.vrm`,
  },
  {
    id: "avatar-sample-c",
    name: "VRoid Sample C (Male)",
    labelZh: "VRoid Sample C (男性 · 官方经典 CC0 VRM)",
    vrmVersion: "0.x",
    license: "CC0 / VRoid Hub Sample",
    url: `${resolveVrmPublicBase()}avatars/vrm/AvatarSample_C.vrm`,
  },
  {
    id: "sendagaya-shibu",
    name: "Sendagaya Shibu (Male)",
    labelZh: "Sendagaya Shibu (男性 · 都市青年 VRM)",
    vrmVersion: "0.x",
    license: "VRoid Sample Free License",
    url: `${resolveVrmPublicBase()}avatars/vrm/Sendagaya_Shibu.vrm`,
  },
  {
    id: "darkness-shibu",
    name: "Darkness Shibu (Male)",
    labelZh: "Darkness Shibu (男性 · 暗夜风 VRM)",
    vrmVersion: "0.x",
    license: "VRoid Sample Free License",
    url: `${resolveVrmPublicBase()}avatars/vrm/Darkness_Shibu.vrm`,
  },
  {
    id: "vroid-masc-base",
    name: "VRoid Male Base (Male)",
    labelZh: "VRoid 男性基础体 (男性 · CC0 VRM)",
    vrmVersion: "0.x",
    license: "CC0 / VRoid Sample",
    url: `${resolveVrmPublicBase()}avatars/vrm/masc_vroid.vrm`,
  },
  {
    id: "orion-scifi",
    name: "Orion (Semi-Realistic Male)",
    labelZh: "Orion (男性 · 半写实科幻 CC0 VRM)",
    vrmVersion: "0.x",
    license: "CC0 1.0 (ToxSam / Open Source Avatars)",
    url: `${resolveVrmPublicBase()}avatars/vrm/Avatar_Orion.vrm`,
  },
  {
    id: "ruth-maxwell",
    name: "RuthAndRoth Maxwell (Male)",
    labelZh: "RuthAndRoth Maxwell (男性 · 半写实 SL Bento)",
    vrmVersion: "1.0",
    license: "CC-BY-4.0 (RuthAndRoth)",
    url: "ruth-max://maxwell",
  },
  {
    id: "victoria-rubin",
    name: "Victoria Rubin",
    labelZh: "Victoria Rubin (女性 · 半写实欧美 VRoid)",
    vrmVersion: "0.x",
    license: "VRoid Sample Free License",
    url: `${resolveVrmPublicBase()}avatars/vrm/Victoria_Rubin.vrm`,
  },
  {
    id: "avatar-sample-a",
    name: "VRoid Sample A",
    labelZh: "VRoid Sample A (女性 · 官方经典 CC0 VRM)",
    vrmVersion: "0.x",
    license: "CC0 / VRoid Hub Sample",
    url: `${resolveVrmPublicBase()}avatars/vrm/AvatarSample_A.vrm`,
  },
  {
    id: "avatar-sample-b",
    name: "VRoid Sample B",
    labelZh: "VRoid Sample B (女性 · 官方经典 CC0 VRM)",
    vrmVersion: "0.x",
    license: "CC0 / VRoid Hub Sample",
    url: `${resolveVrmPublicBase()}avatars/vrm/AvatarSample_B.vrm`,
  },
  {
    id: "alicia-solid",
    name: "Alicia Solid",
    labelZh: "Alicia 爱丽丝 (女性 · 二次元少女 VRM 0.x)",
    vrmVersion: "0.x",
    license: "Niconi Solid Free License",
    url: `${resolveVrmPublicBase()}avatars/vrm/AliciaSolid.vrm`,
  },
  {
    id: "ruth-max-semi",
    name: "RuthAndRoth Max",
    labelZh: "RuthAndRoth Max (半写实 SL Bento 开源素体)",
    vrmVersion: "1.0",
    license: "CC-BY-4.0 (RuthAndRoth)",
    url: "ruth-max://max",
  },
  {
    id: "vroid-fem-base",
    name: "VRoid Female Base",
    labelZh: "VRoid 女性基础体 (在线 CC0)",
    vrmVersion: "0.x",
    license: "CC0 / VRoid Sample",
    url: "https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/fem_vroid.vrm",
  },
  {
    id: "pixiv-vrm1",
    name: "Pixiv Sample",
    labelZh: "Pixiv 官方示例 (VRM 1.0)",
    vrmVersion: "1.0",
    license: "MIT / Pixiv Sample",
    url: "https://cdn.jsdelivr.net/gh/pixiv/three-vrm@dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm",
  },
];

export const OUTFIT_THEMES: OutfitThemePreset[] = [
  {
    id: "original",
    label: "原版服装",
    primaryColor: "#1b2a22",
    accentColor: "#8de0a8",
    vrmTintHex: null,
  },
  {
    id: "ocean-sailor",
    label: "海风水手蓝",
    primaryColor: "#1e4b8f",
    accentColor: "#7ce0ff",
    vrmTintHex: "#8ecbff",
  },
  {
    id: "sakura-academy",
    label: "樱花学院粉",
    primaryColor: "#d96b96",
    accentColor: "#ffd1e3",
    vrmTintHex: "#ffb8d2",
  },
  {
    id: "cyber-midnight",
    label: "暗夜赛博黑",
    primaryColor: "#171828",
    accentColor: "#a855f7",
    vrmTintHex: "#7c83b8",
  },
  {
    id: "forest-elf",
    label: "森林精灵绿",
    primaryColor: "#1f593c",
    accentColor: "#b8f36b",
    vrmTintHex: "#9be3b4",
  },
  {
    id: "sunset-kimono",
    label: "绯红和风",
    primaryColor: "#9f2a3b",
    accentColor: "#fbbf24",
    vrmTintHex: "#ffae9c",
  },
];

export const AVATAR_ACCESSORIES: AvatarAccessorySpec[] = [
  // Hair & Footwear
  { id: "hair-bob", label: "利落短发", slot: "clothing", bone: "head" },
  { id: "hair-long", label: "垂顺长发", slot: "clothing", bone: "head" },
  { id: "sneakers", label: "运动板鞋", slot: "clothing", bone: "feet" },
  { id: "boots", label: "机能短靴", slot: "clothing", bone: "feet" },
  // Modular 3D Clothing Garments
  { id: "cape-cloak", label: "星夜披风", slot: "clothing", bone: "upperChest" },
  { id: "pleated-skirt", label: "学院百褶裙", slot: "clothing", bone: "hips" },
  { id: "cyber-backpack", label: "赛博小背包", slot: "clothing", bone: "upperChest" },
  // Head & Back Accessories
  { id: "cat-ears", label: "猫耳头饰", slot: "accessory", bone: "head" },
  { id: "angel-halo", label: "天使光环", slot: "accessory", bone: "head" },
  { id: "witch-hat", label: "魔法尖帽", slot: "accessory", bone: "head" },
  { id: "academy-ribbon", label: "学院领结", slot: "accessory", bone: "upperChest" },
  { id: "fairy-wings", label: "精灵光翼", slot: "accessory", bone: "upperChest" },
  // Handheld Props
  { id: "glow-wand", label: "魔法星杖", slot: "prop", bone: "rightHand" },
  { id: "parasol", label: "和风纸伞", slot: "prop", bone: "rightHand" },
  { id: "lantern", label: "星海提灯", slot: "prop", bone: "leftHand" },
];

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
