import { MAKEHUMAN_SKINS } from "./makehumanSkins.generated";
import { MAKEHUMAN_WEARABLES } from "./makehumanWearables.generated";

export const MAKEHUMAN_UV_STANDARD = "makehuman-base-uv-v1";

export type MakeHumanAssetCategory = "bodies" | "skins" | "clothes" | "hair" | "eyes";

export interface MakeHumanAssetEntry {
  id: string;
  name: string;
  category: MakeHumanAssetCategory;
  objPath?: string;
  mhmatPath?: string;
  mhcloPath?: string;
  diffusePath?: string;
  thumbPath?: string;
  gender?: "female" | "male" | "other";
  uvStandard?: string;
  defaultWearables?: readonly string[];
  license: string;
}

const SKIN_ENTRIES: readonly MakeHumanAssetEntry[] = MAKEHUMAN_SKINS.map((skin) => ({
  id: skin.id,
  name: skin.name,
  category: "skins" as const,
  diffusePath: `skins/${skin.slug}/diffuse.webp`,
  uvStandard: MAKEHUMAN_UV_STANDARD,
  thumbPath: `skins/${skin.slug}/thumb.webp`,
  gender: skin.gender,
  license: "CC0-1.0",
}));

function mhBase(): string {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  const base = raw.endsWith("/") ? raw : `${raw}/`;
  return `${base}avatars/makehuman`;
}

export function getMakeHumanCategoryDir(category: MakeHumanAssetCategory): string {
  return `${mhBase()}/${category}`;
}

const CUSTOM_MAKEHUMAN_SKINS = new Map<string, MakeHumanAssetEntry>();

export function registerCustomMakeHumanSkinEntry(entry: MakeHumanAssetEntry): void {
  if (entry.category === "skins" && entry.id.startsWith("mh-custom-skin-")) CUSTOM_MAKEHUMAN_SKINS.set(entry.id, entry);
}

export function getCustomMakeHumanSkinEntry(id: string): MakeHumanAssetEntry | undefined {
  return CUSTOM_MAKEHUMAN_SKINS.get(id);
}

export const MAKEHUMAN_CATALOGUE: readonly MakeHumanAssetEntry[] = [
  // Bodies (MakeHuman base & character presets)
  {
    id: "mh-base-body",
    name: "MakeHuman Base Body",
    category: "bodies",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-viking",
    name: "MakeHuman Viking Warrior",
    category: "bodies",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: [
      "mh-skin-rehmanpolanski-skin-viking-tattoos",
      "mh-cloth-tunic-viking",
      "mh-cloth-pants-viking",
      "mh-cloth-boots-viking",
      "mh-hair-scalp-viking",
      "mh-eye-eyebrows-vkg",
    ],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-casual-male",
    name: "MakeHuman Casual Male",
    category: "bodies",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-cloth-male-crude-tshirt", "mh-cloth-crude-loose-pants"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-casual-female",
    name: "MakeHuman Casual Female",
    category: "bodies",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-cloth-crude-female-tshirt", "mh-cloth-crude-loose-pants"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-lab-scientist",
    name: "MakeHuman Lab Scientist",
    category: "bodies",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-cloth-male-crude-labcoat", "mh-cloth-crude-loose-pants"],
    license: "CC0-1.0",
  },
  // Skins (default + community skin packs skins01-03, imported to skins/<slug>/diffuse.webp)
  {
    id: "mh-skin-default",
    name: "Default MakeHuman Skin",
    category: "skins",
    mhmatPath: "skins/default.mhmat",
    uvStandard: MAKEHUMAN_UV_STANDARD,
    license: "CC0-1.0",
  },
  ...SKIN_ENTRIES,
  // Clothes, Hair & Eyes (222 MakeHuman asset-pack wearables)
  ...MAKEHUMAN_WEARABLES,
];
