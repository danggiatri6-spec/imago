export type MakeHumanAssetCategory = "bodies" | "skins" | "clothes" | "hair" | "eyes";

export interface MakeHumanAssetEntry {
  id: string;
  name: string;
  category: MakeHumanAssetCategory;
  objPath?: string;
  mhmatPath?: string;
  mhcloPath?: string;
  diffusePath?: string;
  defaultWearables?: readonly string[];
  license: "CC0-1.0";
}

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

export const MAKEHUMAN_CATALOGUE: readonly MakeHumanAssetEntry[] = [
  // Bodies (MakeHuman base & character presets)
  {
    id: "mh-base-body",
    name: "MakeHuman Base Body",
    category: "bodies",
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-viking",
    name: "MakeHuman Viking Warrior",
    category: "bodies",
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: [
      "mh-skin-viking-tattoos",
      "mh-viking-tunic",
      "mh-viking-pants",
      "mh-viking-boots",
      "mh-hair-scalp-viking",
      "mh-eyebrows-viking",
    ],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-casual-male",
    name: "MakeHuman Casual Male",
    category: "bodies",
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-male-tshirt", "mh-loose-pants"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-casual-female",
    name: "MakeHuman Casual Female",
    category: "bodies",
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-female-tshirt", "mh-loose-pants"],
    license: "CC0-1.0",
  },
  {
    id: "mh-body-lab-scientist",
    name: "MakeHuman Lab Scientist",
    category: "bodies",
    objPath: "bodies/mh_base_body.obj",
    defaultWearables: ["mh-skin-default", "mh-male-labcoat", "mh-loose-pants"],
    license: "CC0-1.0",
  },
  // Skins
  {
    id: "mh-skin-default",
    name: "Default MakeHuman Skin",
    category: "skins",
    mhmatPath: "skins/default.mhmat",
    license: "CC0-1.0",
  },
  {
    id: "mh-skin-warm-tan",
    name: "Warm Tan MakeHuman Skin",
    category: "skins",
    mhmatPath: "skins/default.mhmat",
    license: "CC0-1.0",
  },
  {
    id: "mh-skin-deep-ebony",
    name: "Deep Ebony MakeHuman Skin",
    category: "skins",
    mhmatPath: "skins/default.mhmat",
    license: "CC0-1.0",
  },
  {
    id: "mh-skin-viking-tattoos",
    name: "Viking Tattoos Skin",
    category: "skins",
    mhmatPath: "skins/skin_viking_tattoos/viking_male.mhmat",
    diffusePath: "skins/skin_viking_tattoos/viking_male_diffuse.png",
    license: "CC0-1.0",
  },
  // Clothes (Male / Female / Footwear)
  {
    id: "mh-male-tshirt",
    name: "Male T-Shirt (Crude)",
    category: "clothes",
    objPath: "clothes/male_crude_tshirt/crude_male_shirt.obj",
    mhcloPath: "clothes/male_crude_tshirt/crude_male_shirt.mhclo",
    mhmatPath: "clothes/male_crude_tshirt/crude_male_shirt.mhmat",
    diffusePath: "clothes/male_crude_tshirt/crude_male_tex.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-male-labcoat",
    name: "Male Lab Coat",
    category: "clothes",
    objPath: "clothes/male_crude_labcoat/male_crude_labcoatop.obj",
    mhcloPath: "clothes/male_crude_labcoat/male_crude_labcoatop.mhclo",
    mhmatPath: "clothes/male_crude_labcoat/male_crude_labcoatop.mhmat",
    diffusePath: "clothes/male_crude_labcoat/whiteclothtile.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-shirt-white",
    name: "White Shirt",
    category: "clothes",
    objPath: "clothes/bth_shirtwhite/Shirt_White.obj",
    mhcloPath: "clothes/bth_shirtwhite/Shirt_White.mhclo",
    mhmatPath: "clothes/bth_shirtwhite/Shirt_White.mhmat",
    license: "CC0-1.0",
  },
  {
    id: "mh-loose-pants",
    name: "Loose Pants",
    category: "clothes",
    objPath: "clothes/crude_loose_pants/crudeloosepants.obj",
    mhcloPath: "clothes/crude_loose_pants/crudeloosepants.mhclo",
    mhmatPath: "clothes/crude_loose_pants/crudeloosepants.mhmat",
    license: "CC0-1.0",
  },
  {
    id: "mh-female-tshirt",
    name: "Female T-Shirt",
    category: "clothes",
    objPath: "clothes/crude_female_tshirt/crudefemaletshirt.obj",
    mhcloPath: "clothes/crude_female_tshirt/crudefemaletshirt.mhclo",
    mhmatPath: "clothes/crude_female_tshirt/crudefemaletshirt.mhmat",
    diffusePath: "clothes/crude_female_tshirt/CrudeFemaleTshirtDiffuse.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-viking-tunic",
    name: "Viking Tunic",
    category: "clothes",
    objPath: "clothes/tunic_viking/tunicviking.obj",
    mhcloPath: "clothes/tunic_viking/tunicviking.mhclo",
    mhmatPath: "clothes/tunic_viking/tunicviking.mhmat",
    diffusePath: "clothes/tunic_viking/TUNIC_Viking.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-viking-pants",
    name: "Viking Pants",
    category: "clothes",
    objPath: "clothes/pants_viking/pantsviking.obj",
    mhcloPath: "clothes/pants_viking/pantsviking.mhclo",
    mhmatPath: "clothes/pants_viking/pantsviking.mhmat",
    diffusePath: "clothes/pants_viking/PantsViking.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-viking-boots",
    name: "Viking Boots",
    category: "clothes",
    objPath: "clothes/boots_viking/bootsviking.obj",
    mhcloPath: "clothes/boots_viking/bootsviking.mhclo",
    mhmatPath: "clothes/boots_viking/bootsviking.mhmat",
    diffusePath: "clothes/boots_viking/BootsViking.png",
    license: "CC0-1.0",
  },
  {
    id: "mh-watch",
    name: "Wrist Watch",
    category: "clothes",
    objPath: "clothes/watch/wristwatch.obj",
    mhcloPath: "clothes/watch/wristwatch.mhclo",
    mhmatPath: "clothes/watch/wristwatch.mhmat",
    diffusePath: "clothes/watch/Watch.png",
    license: "CC0-1.0",
  },
  // Hair
  {
    id: "mh-hair-scalp-viking",
    name: "Viking Hair Scalp",
    category: "hair",
    objPath: "hair/scalp_viking/scalpviking.obj",
    mhcloPath: "hair/scalp_viking/scalpviking.mhclo",
    mhmatPath: "hair/scalp_viking/scalpviking.mhmat",
    diffusePath: "hair/scalp_viking/scalpVKG.png",
    license: "CC0-1.0",
  },
  // Eyes
  {
    id: "mh-eyebrows-viking",
    name: "Viking Eyebrows",
    category: "eyes",
    objPath: "eyes/eyebrows_vkg/eyebrowvkg.obj",
    mhcloPath: "eyes/eyebrows_vkg/eyebrowvkg.mhclo",
    mhmatPath: "eyes/eyebrows_vkg/eyebrowvkg.mhmat",
    diffusePath: "eyes/eyebrows_vkg/eyebrowVKG.png",
    license: "CC0-1.0",
  },
];
