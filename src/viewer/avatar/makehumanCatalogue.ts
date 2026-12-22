// MakeHuman asset-pack manifests (skins/wearables/poses) were removed together with
// the bundled public/avatars/makehuman libraries; hand-written catalogue entries remain.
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

const SKIN_ENTRIES: readonly MakeHumanAssetEntry[] = [];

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

export const MAKEHUMAN_CATALOGUE: readonly MakeHumanAssetEntry[] = [];
