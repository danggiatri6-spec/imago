import { useEffect, useRef, useState } from "react";
import type { SlWearableSkin, SlSkinTextureIds } from "./slWearableSkin";
import { classifySlSkinVisualParameters, getSlSkinVisualParamDefinitions } from "./slSkinVisualParamRegistry";
import { getCurrentAppLanguage, t } from "../../i18n";
import { downloadSlSkinUv1Template, moveSlSkinUvOverlayLayer, type SlSkinUvBlendMode, type SlSkinUvFeature, type SlSkinUvOverlayLayer } from "./slSkinUvOverlay";
import { resolveSlSkinUvOverlayUrl, storeSlSkinUvOverlayFile } from "./slSkinUvOverlayAssets";

function localizeFirestormLabel(label: string): string {
  if (getCurrentAppLanguage() === "en") {
    const idx = label.indexOf(" · ");
    if (idx > 0) return label.slice(0, idx);
  }
  return label;
}

export type ShapeTabId =
  | "body"
  | "head"
  | "eyes"
  | "ears"
  | "nose"
  | "mouth"
  | "chin"
  | "torso"
  | "legs";

export interface SlShapeParams {
  // Core mapped fields (consumed live by VrmAvatar.tsx)
  height: number;
  headSize: number;
  shoulderWidth: number;
  torsoLength: number;
  waist: number;
  hipWidth: number;
  armLength: number;
  legLength: number;
  bodyThickness: number;

  // Extended Firestorm / Second Life Editing Shape parameters (0..100)
  sex?: "female" | "male";
  bodyFat: number;
  hover: number;
  headStretch: number;
  headShape: number;
  eggHead: number;
  headLength: number;
  faceShear: number;
  foreheadAngle: number;
  browSize: number;
  upperCheeks: number;
  lowerCheeks: number;
  cheekbones: number;
  eyeSize: number;
  eyeOpening: number;
  eyeSpacing: number;
  outerEyeCorner: number;
  innerEyeCorner: number;
  eyeDepth: number;
  upperEyelidFold: number;
  eyeBags: number;
  puffyEyelids: number;
  eyelashLength: number;
  eyePop: number;
  bigEars: number;
  earsOut: number;
  attachedEarlobes: number;
  pointyEars: number;
  noseSize: number;
  noseWidth: number;
  nostrilWidth: number;
  nostrilDivision: number;
  noseThickness: number;
  upperBridge: number;
  lowerBridge: number;
  bridgeWidth: number;
  noseTipAngle: number;
  noseTipShape: number;
  crookedNose: number;
  lipWidth: number;
  lipFullness: number;
  lipThickness: number;
  lipRatio: number;
  mouthPosition: number;
  mouthCorner: number;
  shiftMouth: number;
  lipCleftDepth: number;
  lipCleft: number;
  chinAngle: number;
  jawShape: number;
  chinDepth: number;
  jawAngle: number;
  jawJut: number;
  jowls: number;
  jawline: number;
  chinNeck: number;
  doubleChin: number;
  chinCleft: number;
  upperChinCleft: number;
  torsoMuscles: number;
  neckThickness: number;
  neckLength: number;
  pectorals: number;
  breastSize: number;
  breastBuoyancy: number;
  breastCleavage: number;
  handSize: number;
  loveHandles: number;
  bellySize: number;
  legMuscles: number;
  hipLength: number;
  buttSize: number;
  malePackage: number;
  saddleBags: number;
  kneeAngle: number;
  footSize: number;
}

export const DEFAULT_SL_SHAPE: SlShapeParams = {
  height: 50,
  headSize: 50,
  shoulderWidth: 50,
  torsoLength: 50,
  waist: 50,
  hipWidth: 50,
  armLength: 50,
  legLength: 50,
  bodyThickness: 32,
  sex: "female",
  bodyFat: 0,
  hover: 50,
  headStretch: 50,
  headShape: 50,
  eggHead: 50,
  headLength: 50,
  faceShear: 50,
  foreheadAngle: 50,
  browSize: 50,
  upperCheeks: 50,
  lowerCheeks: 50,
  cheekbones: 50,
  eyeSize: 50,
  eyeOpening: 50,
  eyeSpacing: 50,
  outerEyeCorner: 50,
  innerEyeCorner: 50,
  eyeDepth: 50,
  upperEyelidFold: 50,
  eyeBags: 0,
  puffyEyelids: 0,
  eyelashLength: 50,
  eyePop: 50,
  bigEars: 30,
  earsOut: 20,
  attachedEarlobes: 50,
  pointyEars: 0,
  noseSize: 50,
  noseWidth: 50,
  nostrilWidth: 50,
  nostrilDivision: 50,
  noseThickness: 50,
  upperBridge: 50,
  lowerBridge: 50,
  bridgeWidth: 50,
  noseTipAngle: 50,
  noseTipShape: 50,
  crookedNose: 50,
  lipWidth: 50,
  lipFullness: 50,
  lipThickness: 50,
  lipRatio: 50,
  mouthPosition: 50,
  mouthCorner: 50,
  shiftMouth: 50,
  lipCleftDepth: 50,
  lipCleft: 50,
  chinAngle: 50,
  jawShape: 50,
  chinDepth: 50,
  jawAngle: 50,
  jawJut: 50,
  jowls: 0,
  jawline: 50,
  chinNeck: 50,
  doubleChin: 0,
  chinCleft: 0,
  upperChinCleft: 0,
  torsoMuscles: 45,
  neckThickness: 45,
  neckLength: 50,
  pectorals: 50,
  breastSize: 45,
  breastBuoyancy: 50,
  breastCleavage: 35,
  handSize: 50,
  loveHandles: 0,
  bellySize: 0,
  legMuscles: 45,
  hipLength: 50,
  buttSize: 45,
  malePackage: 20,
  saddleBags: 0,
  kneeAngle: 50,
  footSize: 50,
};

export interface SkinPbrZoneMaps {
  albedoUrl: string | null;
  normalUrl: string | null;
  roughnessUrl: string | null;
  metallicUrl: string | null;
  aoUrl: string | null;
}

export interface SlSkinParams {
  // Skin Color (Firestorm skin_color)
  pigment: number;
  ruddiness: number;
  rainbowColor: number;
  // Face Detail (Firestorm skin_facedetail)
  facialDefinition: number;
  freckles: number;
  wrinkles: number;
  rosyComplexion: number;
  lipPinkness: number;
  // Makeup (Firestorm skin_makeup)
  lipstick: number;
  lipstickColor: number;
  lipgloss: number;
  blush: number;
  blushColor: number;
  blushOpacity: number;
  innerShadow: number;
  innerShadowColor: number;
  innerShadowOpacity: number;
  outerShadow: number;
  outerShadowColor: number;
  outerShadowOpacity: number;
  eyeliner: number;
  eyelinerColor: number;
  nailPolish: number;
  nailPolishColor: number;
  // Body Detail (Firestorm skin_bodydetail) & PBR scalars
  bodyDefinition: number;
  bodyFreckles: number;
  bodyHair: number;
  skinRoughness: number;
  skinMetallic: number;
}

export const DEFAULT_SL_SKIN_PARAMS: SlSkinParams = {
  pigment: 50,
  ruddiness: 0,
  rainbowColor: 0,
  facialDefinition: 0,
  freckles: 0,
  wrinkles: 0,
  rosyComplexion: 0,
  lipPinkness: 100,
  lipstick: 0,
  lipstickColor: 25,
  lipgloss: 0,
  blush: 0,
  blushColor: 50,
  blushOpacity: 50,
  innerShadow: 0,
  innerShadowColor: 0,
  innerShadowOpacity: 62,
  outerShadow: 0,
  outerShadowColor: 0,
  outerShadowOpacity: 50,
  eyeliner: 0,
  eyelinerColor: 0,
  nailPolish: 0,
  nailPolishColor: 0,
  bodyDefinition: 0,
  bodyFreckles: 0,
  bodyHair: 0,
  skinRoughness: 52,
  skinMetallic: 2,
};

export interface SlSkinSlots {
  // Legacy top-level Albedo fields (kept for full backward compatibility)
  headDataUrl: string | null;
  upperDataUrl: string | null;
  lowerDataUrl: string | null;
  // Full PBR per-zone maps & Firestorm/SL Editing Skin parameters
  pbr?: {
    head: SkinPbrZoneMaps;
    upper: SkinPbrZoneMaps;
    lower: SkinPbrZoneMaps;
  };
  params?: Partial<SlSkinParams>;
  /** Stable published catalog IDs for cross-device texture rehydration. */
  textureAssetIds?: Partial<Record<SkinZoneId, string>>;
  /** Full-zone transparent UV atlas layers, composited bottom-to-top over each zone albedo. */
  uvOverlays?: Partial<Record<SkinZoneId, SlSkinUvOverlayLayer[]>>;
  nativeWearable?: { name: string; description: string; parameters: Record<number, number>; textures: SlSkinTextureIds; unsupportedParameterIds?: number[]; unmappedEditorParameterIds?: number[] };
}

const EMPTY_PBR_ZONE: SkinPbrZoneMaps = {
  albedoUrl: null,
  normalUrl: null,
  roughnessUrl: null,
  metallicUrl: null,
  aoUrl: null,
};

export const DEFAULT_SL_SKIN: SlSkinSlots = {
  headDataUrl: null,
  upperDataUrl: null,
  lowerDataUrl: null,
  pbr: {
    head: { ...EMPTY_PBR_ZONE },
    upper: { ...EMPTY_PBR_ZONE },
    lower: { ...EMPTY_PBR_ZONE },
  },
  params: { ...DEFAULT_SL_SKIN_PARAMS },
};

export const SL_SHAPE_STORAGE_KEY = "inrealm_sl_shape_v1";
export const SL_SKIN_STORAGE_KEY = "inrealm_sl_skin_v1";
export const SL_SHAPE_EVENT = "inrealm:shape-change";
export const SL_SKIN_EVENT = "inrealm:skin-change";
export const OPEN_APPEARANCE_FLOATER_EVENT = "inrealm:open-appearance-floater";

export interface ShapeSliderSpec {
  key: Exclude<keyof SlShapeParams, "sex">;
  /** Official Firestorm/Second Life avatar_lad.xml visual param ID */
  paramId: number;
  label: string;
  minLabel: string;
  maxLabel: string;
  sex?: "male" | "female";
}

/**
 * Exact Firestorm `panel_edit_shape.xml` + `avatar_lad.xml` 9-section accordion & sliders.
 */
export const SHAPE_TABS: Array<{ id: ShapeTabId; label: string; sliders: ShapeSliderSpec[] }> = [
  {
    id: "body",
    label: "Body",
    sliders: [
      { key: "height", paramId: 33, label: "Height · 身高", minLabel: "Short", maxLabel: "Tall" },
      { key: "bodyThickness", paramId: 34, label: "Body Thickness · 体型", minLabel: "Body Thin", maxLabel: "Body Thick" },
      { key: "bodyFat", paramId: 637, label: "Body Fat · 体脂", minLabel: "Less Body Fat", maxLabel: "More Body Fat" },
      { key: "hover", paramId: 11001, label: "Hover · 悬停高度", minLabel: "Lower", maxLabel: "Higher" },
    ],
  },
  {
    id: "head",
    label: "Head",
    sliders: [
      { key: "headSize", paramId: 682, label: "Head Size · 头大小", minLabel: "Small Head", maxLabel: "Big Head" },
      { key: "headStretch", paramId: 647, label: "Head Stretch · 头宽窄", minLabel: "Squash Head", maxLabel: "Stretch Head" },
      { key: "headShape", paramId: 193, label: "Head Shape · 头型", minLabel: "More Square", maxLabel: "More Round" },
      { key: "eggHead", paramId: 646, label: "Egg Head · 头顶弧度", minLabel: "Chin Heavy", maxLabel: "Forehead Heavy" },
      { key: "headLength", paramId: 773, label: "Head Length · 头长度", minLabel: "Flat Head", maxLabel: "Long Head" },
      { key: "faceShear", paramId: 662, label: "Face Shear · 面部斜度", minLabel: "Shear Right Up", maxLabel: "Shear Left Up" },
      { key: "foreheadAngle", paramId: 629, label: "Forehead Angle · 额头倾角", minLabel: "More Vertical", maxLabel: "More Sloped" },
      { key: "browSize", paramId: 1, label: "Brow Size · 眉骨", minLabel: "Small", maxLabel: "Large" },
      { key: "upperCheeks", paramId: 18, label: "Upper Cheeks · 上脸颊", minLabel: "Thin", maxLabel: "Puffy" },
      { key: "lowerCheeks", paramId: 10, label: "Lower Cheeks · 下脸颊", minLabel: "Well-Fed", maxLabel: "Sunken" },
      { key: "cheekbones", paramId: 14, label: "Cheek Bones · 颧骨", minLabel: "Low", maxLabel: "High" },
    ],
  },
  {
    id: "eyes",
    label: "Eyes",
    sliders: [
      { key: "eyeSize", paramId: 690, label: "Eye Size · 眼大小", minLabel: "Beady Eyes", maxLabel: "Anime Eyes" },
      { key: "eyeOpening", paramId: 24, label: "Eye Opening · 睁眼度", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "eyeSpacing", paramId: 196, label: "Eye Spacing · 眼距", minLabel: "Close Set Eyes", maxLabel: "Far Set Eyes" },
      { key: "outerEyeCorner", paramId: 650, label: "Outer Eye Corner · 外眼角", minLabel: "Corner Down", maxLabel: "Corner Up" },
      { key: "innerEyeCorner", paramId: 880, label: "Inner Eye Corner · 内眼角", minLabel: "Corner Down", maxLabel: "Corner Up" },
      { key: "eyeDepth", paramId: 769, label: "Eye Depth · 眼窝深度", minLabel: "Sunken Eyes", maxLabel: "Bugged Eyes" },
      { key: "upperEyelidFold", paramId: 21, label: "Upper Eyelid Fold · 双眼皮", minLabel: "Uncreased", maxLabel: "Creased" },
      { key: "eyeBags", paramId: 23, label: "Eye Bags · 眼袋", minLabel: "Smooth", maxLabel: "Baggy" },
      { key: "puffyEyelids", paramId: 765, label: "Puffy Eyelids · 浮肿眼睑", minLabel: "Flat", maxLabel: "Puffy" },
      { key: "eyelashLength", paramId: 518, label: "Eyelash Length · 睫毛长度", minLabel: "Short", maxLabel: "Long" },
      { key: "eyePop", paramId: 664, label: "Eye Pop · 眼球突出偏斜", minLabel: "Pop Right Eye", maxLabel: "Pop Left Eye" },
    ],
  },
  {
    id: "ears",
    label: "Ears",
    sliders: [
      { key: "bigEars", paramId: 35, label: "Ear Size · 耳朵大小", minLabel: "Small", maxLabel: "Large" },
      { key: "earsOut", paramId: 15, label: "Ear Angle · 耳朵外扩", minLabel: "In", maxLabel: "Out" },
      { key: "attachedEarlobes", paramId: 22, label: "Attached Earlobes · 耳垂", minLabel: "Unattached", maxLabel: "Attached" },
      { key: "pointyEars", paramId: 796, label: "Ear Tips · 精灵耳尖", minLabel: "Flat", maxLabel: "Pointy" },
    ],
  },
  {
    id: "nose",
    label: "Nose",
    sliders: [
      { key: "noseSize", paramId: 2, label: "Nose Size · 鼻子大小", minLabel: "Small", maxLabel: "Large" },
      { key: "noseWidth", paramId: 517, label: "Nose Width · 鼻宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "nostrilWidth", paramId: 4, label: "Nostril Width · 鼻翼宽", minLabel: "Narrow", maxLabel: "Broad" },
      { key: "nostrilDivision", paramId: 759, label: "Nostril Division · 鼻孔间距", minLabel: "High", maxLabel: "Low" },
      { key: "noseThickness", paramId: 20, label: "Nose Thickness · 鼻梁厚度", minLabel: "Thin Nose", maxLabel: "Bulbous Nose" },
      { key: "upperBridge", paramId: 11, label: "Upper Bridge · 上鼻梁", minLabel: "Low", maxLabel: "High" },
      { key: "lowerBridge", paramId: 758, label: "Lower Bridge · 下鼻梁", minLabel: "Low", maxLabel: "High" },
      { key: "bridgeWidth", paramId: 27, label: "Bridge Width · 鼻梁宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "noseTipAngle", paramId: 19, label: "Nose Tip Angle · 鼻尖角度", minLabel: "Downturned", maxLabel: "Upturned" },
      { key: "noseTipShape", paramId: 6, label: "Nose Tip Shape · 鼻尖形状", minLabel: "Pointy", maxLabel: "Bulbous" },
      { key: "crookedNose", paramId: 656, label: "Crooked Nose · 鼻偏移", minLabel: "Nose Left", maxLabel: "Nose Right" },
    ],
  },
  {
    id: "mouth",
    label: "Mouth",
    sliders: [
      { key: "lipWidth", paramId: 155, label: "Lip Width · 嘴宽", minLabel: "Narrow Lips", maxLabel: "Wide Lips" },
      { key: "lipFullness", paramId: 653, label: "Lip Fullness · 唇部饱满度", minLabel: "Less Full", maxLabel: "More Full" },
      { key: "lipThickness", paramId: 505, label: "Lip Thickness · 唇厚", minLabel: "Thin Lips", maxLabel: "Fat Lips" },
      { key: "lipRatio", paramId: 799, label: "Lip Ratio · 上下唇比例", minLabel: "More Upper Lip", maxLabel: "More Lower Lip" },
      { key: "mouthPosition", paramId: 506, label: "Mouth Position · 嘴部高低", minLabel: "High", maxLabel: "Low" },
      { key: "mouthCorner", paramId: 659, label: "Mouth Corner · 嘴角", minLabel: "Corner Down", maxLabel: "Corner Up" },
      { key: "lipCleftDepth", paramId: 764, label: "Lip Cleft Depth · 人中深度", minLabel: "Shallow", maxLabel: "Deep" },
      { key: "lipCleft", paramId: 25, label: "Lip Cleft · 人中宽度", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "shiftMouth", paramId: 663, label: "Shift Mouth · 嘴偏移", minLabel: "Shift Left", maxLabel: "Shift Right" },
    ],
  },
  {
    id: "chin",
    label: "Chin",
    sliders: [
      { key: "chinAngle", paramId: 7, label: "Chin Angle · 下巴角度", minLabel: "Chin Out", maxLabel: "Chin In" },
      { key: "jawShape", paramId: 17, label: "Jaw Shape · 下颌形状", minLabel: "Pointy", maxLabel: "Square" },
      { key: "chinDepth", paramId: 185, label: "Chin Depth · 下巴深度", minLabel: "Shallow", maxLabel: "Deep" },
      { key: "jawAngle", paramId: 760, label: "Jaw Angle · 下颌角", minLabel: "Low Jaw", maxLabel: "High Jaw" },
      { key: "jawJut", paramId: 665, label: "Jaw Jut · 下颌咬合", minLabel: "Overbite", maxLabel: "Underbite" },
      { key: "jowls", paramId: 12, label: "Jowls · 下颌肉", minLabel: "Less", maxLabel: "More" },
      { key: "chinCleft", paramId: 5, label: "Chin Cleft · 下巴沟", minLabel: "Round", maxLabel: "Cleft" },
      { key: "upperChinCleft", paramId: 13, label: "Upper Chin Cleft · 上下巴沟", minLabel: "Round", maxLabel: "Cleft" },
      { key: "chinNeck", paramId: 8, label: "Chin-Neck · 下巴颈部", minLabel: "Tight Chin", maxLabel: "Double Chin" },
    ],
  },
  {
    id: "torso",
    label: "Torso",
    sliders: [
      { key: "torsoMuscles", paramId: 649, label: "Torso Muscles · 躯干肌肉", minLabel: "Less Muscular", maxLabel: "More Muscular" },
      { key: "neckThickness", paramId: 683, label: "Neck Thickness · 颈粗细", minLabel: "Skinny Neck", maxLabel: "Thick Neck" },
      { key: "neckLength", paramId: 756, label: "Neck Length · 颈长度", minLabel: "Short Neck", maxLabel: "Long Neck" },
      { key: "shoulderWidth", paramId: 36, label: "Shoulders · 肩宽", minLabel: "Narrow", maxLabel: "Broad" },
      { key: "pectorals", paramId: 685, label: "Pectorals · 胸肌", minLabel: "Big Pectorals", maxLabel: "Sunken Chest", sex: "male" },
      { key: "breastSize", paramId: 105, label: "Breast Size · 胸围", minLabel: "Small", maxLabel: "Large", sex: "female" },
      { key: "breastBuoyancy", paramId: 507, label: "Breast Buoyancy · 胸挺度", minLabel: "Less Gravity", maxLabel: "More Gravity", sex: "female" },
      { key: "breastCleavage", paramId: 684, label: "Breast Cleavage · 胸距", minLabel: "Separate", maxLabel: "Join", sex: "female" },
      { key: "armLength", paramId: 693, label: "Arm Length · 臂长", minLabel: "Short Arms", maxLabel: "Long Arms" },
      { key: "handSize", paramId: 675, label: "Hand Size · 手大小", minLabel: "Small Hands", maxLabel: "Large Hands" },
      { key: "torsoLength", paramId: 38, label: "Torso Length · 躯干长", minLabel: "Short Torso", maxLabel: "Long Torso" },
      { key: "loveHandles", paramId: 676, label: "Love Handles · 腰侧赘肉", minLabel: "Less Love", maxLabel: "More Love" },
      { key: "bellySize", paramId: 157, label: "Belly Size · 腹部", minLabel: "Small", maxLabel: "Big" },
    ],
  },
  {
    id: "legs",
    label: "Legs",
    sliders: [
      { key: "legMuscles", paramId: 652, label: "Leg Muscles · 腿部肌肉", minLabel: "Less Muscular", maxLabel: "More Muscular" },
      { key: "legLength", paramId: 692, label: "Leg Length · 腿长", minLabel: "Short Legs", maxLabel: "Long Legs" },
      { key: "hipWidth", paramId: 37, label: "Hip Width · 臀宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "hipLength", paramId: 842, label: "Hip Length · 胯长", minLabel: "Short Hips", maxLabel: "Long Hips" },
      { key: "buttSize", paramId: 795, label: "Butt Size · 臀部饱满", minLabel: "Flat Butt", maxLabel: "Big Butt" },
      { key: "malePackage", paramId: 879, label: "Package · 裆部轮廓", minLabel: "Coin Purse", maxLabel: "Duffle Bag", sex: "male" },
      { key: "saddleBags", paramId: 753, label: "Saddle Bags · 大腿外侧", minLabel: "Less Saddle", maxLabel: "More Saddle" },
      { key: "kneeAngle", paramId: 841, label: "Knee Angle · 膝盖角度", minLabel: "Knock Kneed", maxLabel: "Bow Legged" },
      { key: "footSize", paramId: 515, label: "Foot Size · 脚大小", minLabel: "Small", maxLabel: "Big" },
    ],
  },
];

export function getVisibleShapeSliders(tabId: ShapeTabId, sex: "female" | "male" = "female"): ShapeSliderSpec[] {
  const tab = SHAPE_TABS.find((item) => item.id === tabId);
  if (!tab) return [];
  return tab.sliders.filter((slider) => !slider.sex || slider.sex === sex);
}

/**
 * Parses a Firestorm / Second Life exported shape XML (`<linden_genepool>` / `<param id="..." value="..."/>`)
 * into normalized 0..100 SlShapeParams overrides.
 */
export function parseFirestormShapeXml(xmlText: string): Partial<SlShapeParams> {
  const overrides: Partial<SlShapeParams> = {};
  const byParamId = new Map<number, Exclude<keyof SlShapeParams, "sex">>();
  for (const tab of SHAPE_TABS) {
    for (const s of tab.sliders) byParamId.set(s.paramId, s.key);
  }
  // Also map male Torso Muscles (id=678) to torsoMuscles
  byParamId.set(678, "torsoMuscles");

  const paramMatches = xmlText.matchAll(/<param\b[^>]*>/gi);
  for (const match of paramMatches) {
    const tag = match[0];
    const idMatch = tag.match(/\bid\s*=\s*["'](\d+)["']/i);
    const valMatch = tag.match(/\bvalue\s*=\s*["'](-?\d+(?:\.\d+)?)["']/i);
    if (!idMatch || !valMatch) continue;
    const id = Number(idMatch[1]);
    const raw = Number(valMatch[1]);
    if (!Number.isFinite(raw)) continue;
    if (id === 80) {
      overrides.sex = raw >= 0.5 ? "male" : "female";
      continue;
    }
    const key = byParamId.get(id);
    if (!key) continue;
    // Firestorm XML values are usually 0..1 or 0..100 depending on exporter; normalize gracefully.
    const scaled = raw >= 0 && raw <= 1 ? Math.round(raw * 100) : Math.round(raw);
    overrides[key] = Math.max(0, Math.min(100, scaled));
  }
  return overrides;
}

export function loadSavedSlShape(): SlShapeParams {
  if (typeof window === "undefined") return { ...DEFAULT_SL_SHAPE };
  try {
    const raw = window.localStorage.getItem(SL_SHAPE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SL_SHAPE };
    const parsed = JSON.parse(raw) as Partial<SlShapeParams>;
    return { ...DEFAULT_SL_SHAPE, ...parsed };
  } catch {
    return { ...DEFAULT_SL_SHAPE };
  }
}

export function loadSavedSlSkin(): SlSkinSlots {
  if (typeof window === "undefined") return { ...DEFAULT_SL_SKIN };
  try {
    const raw = window.localStorage.getItem(SL_SKIN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SL_SKIN };
    const parsed = JSON.parse(raw) as Partial<SlSkinSlots>;
    return { ...DEFAULT_SL_SKIN, ...parsed };
  } catch {
    return { ...DEFAULT_SL_SKIN };
  }
}

/** Normalize an uploaded catalog Shape without trusting its JSON fields or numeric ranges. */
export function normalizePlatformSlShapeAsset(raw: unknown): SlShapeParams {
  const root = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const candidate = root.params && typeof root.params === "object" ? root.params as Record<string, unknown> : root;
  const next: SlShapeParams = { ...DEFAULT_SL_SHAPE };
  for (const key of Object.keys(DEFAULT_SL_SHAPE) as Array<keyof SlShapeParams>) {
    const value = candidate[key];
    if (key === "sex") {
      if (value === "male" || value === "female") next.sex = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      next[key] = Math.max(0, Math.min(100, value)) as never;
    }
  }
  return next;
}

/** Apply a normalized platform SL Shape through the same live event path as the editor. */
export function applyPlatformSlShapeAsset(raw: unknown): SlShapeParams {
  const next = normalizePlatformSlShapeAsset(raw);
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(SL_SHAPE_STORAGE_KEY, JSON.stringify(next)); } catch { /* live session still updates */ }
    window.dispatchEvent(new CustomEvent(SL_SHAPE_EVENT, { detail: next }));
  }
  return next;
}

/** Apply the compact SL Skin visual-parameter snapshot while preserving texture maps already present on this device. */
export function applyPlatformSlSkinParams(raw: unknown, persist = true): SlSkinSlots {
  const current = loadSavedSlSkin();
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const params: SlSkinParams = { ...DEFAULT_SL_SKIN_PARAMS };
  for (const key of Object.keys(DEFAULT_SL_SKIN_PARAMS) as Array<keyof SlSkinParams>) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) params[key] = Math.max(0, Math.min(100, value));
  }
  const next: SlSkinSlots = { ...current, params };
  if (typeof window !== "undefined") {
    if (persist) {
      try { window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(next)); } catch { /* live session still updates */ }
    }
    window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  }
  return next;
}

/** Official Skin parameters that Imago preserves but does not currently expose as Skin editor sliders. */
export function getUnmappedSlSkinEditorParameterIds(parameters: Record<number, number>): number[] {
  const editorIds = new Set(SKIN_PARAM_TABS.flatMap(tab => tab.sliders.map(slider => slider.paramId)));
  const { recognized } = classifySlSkinVisualParameters(parameters);
  return Object.keys(recognized).map(Number).filter(id => !editorIds.has(id)).sort((a, b) => a - b);
}

/** Convert native wearable values to the 0..100 editor scale for IDs with an explicit editor control. */
export function mapSlSkinWearableParametersToEditorParams(
  parameters: Record<number, number>,
): Partial<SlSkinParams> {
  const mapped: Partial<SlSkinParams> = {};
  for (const tab of SKIN_PARAM_TABS) {
    for (const slider of tab.sliders) {
      const value = parameters[slider.paramId];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const definition = getSlSkinVisualParamDefinitions(slider.paramId)[0];
      if (!definition || definition.max <= definition.min) continue;
      const normalized = ((value - definition.min) / (definition.max - definition.min)) * 100;
      mapped[slider.key] = Math.max(0, Math.min(100, normalized));
    }
  }
  return mapped;
}

/** Apply a validated SL wearable after its referenced Texture UUIDs have been resolved to platform asset URLs. */
export function applyNativeSlWearableSkin(
  wearable: SlWearableSkin,
  resolvedTextures: Partial<Record<"head" | "upper" | "lower", string>>,
  assetIds: Partial<Record<"head" | "upper" | "lower", string>> = {},
): SlSkinSlots {
  const current = loadSavedSlSkin();
  const pbr = ensurePbr(current);
  for (const zone of ["head", "upper", "lower"] as const) {
    pbr[zone] = {
      albedoUrl: resolvedTextures[zone] ?? null,
      normalUrl: null,
      roughnessUrl: null,
      metallicUrl: null,
      aoUrl: null,
    };
  }
  const textureAssetIds = Object.fromEntries((["head", "upper", "lower"] as const).flatMap(zone => assetIds[zone] ? [[zone, assetIds[zone] as string]] : [])) as Partial<Record<SkinZoneId, string>>;
  const parameterClassification = classifySlSkinVisualParameters(wearable.parameters);
  const next: SlSkinSlots = {
    ...current,
    params: { ...current.params, ...mapSlSkinWearableParametersToEditorParams(wearable.parameters) },
    pbr,
    textureAssetIds,
    headDataUrl: pbr.head.albedoUrl,
    upperDataUrl: pbr.upper.albedoUrl,
    lowerDataUrl: pbr.lower.albedoUrl,
    nativeWearable: { name: wearable.name, description: wearable.description ?? "", parameters: { ...wearable.parameters }, textures: { ...wearable.textures }, unsupportedParameterIds: Object.keys(parameterClassification.unsupported).map(Number).sort((a, b) => a - b), unmappedEditorParameterIds: getUnmappedSlSkinEditorParameterIds(wearable.parameters) },
  };
  if (typeof window !== "undefined") {
    const persisted: SlSkinSlots = {
      ...next,
      headDataUrl: null,
      upperDataUrl: null,
      lowerDataUrl: null,
      pbr: {
        head: { ...pbr.head, albedoUrl: null },
        upper: { ...pbr.upper, albedoUrl: null },
        lower: { ...pbr.lower, albedoUrl: null },
      },
    };
    try { window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(persisted)); } catch { /* stable asset IDs remain available in session state */ }
    window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  }
  return next;
}

/** Rehydrate all saved native-wearable texture references in one live update without writing image bytes to localStorage. */
export function applyResolvedSlSkinTextureAssets(
  resolvedTextures: Partial<Record<"head" | "upper" | "lower", string>>,
): SlSkinSlots {
  const current = loadSavedSlSkin();
  const pbr = ensurePbr(current);
  for (const zone of ["head", "upper", "lower"] as const) {
    if (resolvedTextures[zone]) pbr[zone] = { ...pbr[zone], albedoUrl: resolvedTextures[zone] ?? null };
  }
  const next: SlSkinSlots = {
    ...current,
    pbr,
    headDataUrl: pbr.head.albedoUrl,
    upperDataUrl: pbr.upper.albedoUrl,
    lowerDataUrl: pbr.lower.albedoUrl,
  };
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  return next;
}

/** Add or replace a transparent full-zone UV atlas layer for one Skin texture zone. */
export function applySlSkinUvOverlay(
  zone: SkinZoneId,
  layer: SlSkinUvOverlayLayer,
  persist = true,
): SlSkinSlots {
  if (!layer.assetId.trim()) throw new Error("Skin UV overlay requires a stable asset ID.");
  const current = loadSavedSlSkin();
  const uvOverlays = { ...(current.uvOverlays ?? {}) };
  const layers = [...(uvOverlays[zone] ?? [])];
  const existing = layers.findIndex((item) => item.assetId === layer.assetId);
  if (existing >= 0) layers[existing] = { ...layer };
  else layers.push({ ...layer });
  uvOverlays[zone] = layers;
  const next: SlSkinSlots = { ...current, uvOverlays };
  if (typeof window !== "undefined") {
    if (persist) {
      const persistedOverlays = Object.fromEntries(Object.entries(uvOverlays).map(([key, layers]) => [key, (layers ?? []).map(({ url: _url, ...layerData }) => layerData)]));
      const persisted = { ...next, uvOverlays: persistedOverlays };
      try { window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(persisted)); } catch { /* stable asset IDs remain in session state */ }
    }
    window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  }
  return next;
}

/** Remove one overlay by its stable catalog asset ID. */
export function removeSlSkinUvOverlay(zone: SkinZoneId, assetId: string, persist = true): SlSkinSlots {
  const current = loadSavedSlSkin();
  const uvOverlays = { ...(current.uvOverlays ?? {}) };
  uvOverlays[zone] = (uvOverlays[zone] ?? []).filter((layer) => layer.assetId !== assetId);
  const next: SlSkinSlots = { ...current, uvOverlays };
  if (typeof window !== "undefined") {
    if (persist) {
      const persistedOverlays = Object.fromEntries(Object.entries(uvOverlays).map(([key, layers]) => [key, (layers ?? []).map(({ url: _url, ...layerData }) => layerData)]));
      const persisted = { ...next, uvOverlays: persistedOverlays };
      try { window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(persisted)); } catch { /* stable asset IDs remain in session state */ }
    }
    window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  }
  return next;
}

/** Apply one catalog texture to a selected SL skin zone using the native Skin editor pipeline. */
export function applyPlatformSlSkinTexture(zone: SkinZoneId, dataUrl: string, assetId?: string, persist = true): SlSkinSlots {
  const current = loadSavedSlSkin();
  const pbr = ensurePbr(current);
  pbr[zone] = { ...pbr[zone], albedoUrl: dataUrl };
  const textureAssetIds = { ...(current.textureAssetIds ?? {}) };
  if (assetId?.trim()) textureAssetIds[zone] = assetId.trim();
  else delete textureAssetIds[zone];
  const next: SlSkinSlots = {
    ...current,
    pbr,
    textureAssetIds,
    headDataUrl: pbr.head.albedoUrl,
    upperDataUrl: pbr.upper.albedoUrl,
    lowerDataUrl: pbr.lower.albedoUrl,
  };
  if (typeof window !== "undefined") {
    if (persist) {
      try { window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(next)); } catch { /* live session still updates */ }
    }
    window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
  }
  return next;
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatHeightDisplay(heightParam: number, unit: "meters" | "feet"): string {
  const meters = 1.45 + (Math.max(0, Math.min(100, heightParam)) / 100) * 0.72;
  if (unit === "meters") {
    return `${meters.toFixed(2)} m`;
  }
  const totalInches = meters * 39.3701;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches % 12);
  return `${feet}'${inches}"`;
}

export interface SlAppearanceRigMetrics {
  rootScale: [number, number, number];
  hoverOffsetY: number;
  headScale: [number, number, number];
  neckScale: [number, number, number];
  chestScale: [number, number, number];
  pelvisScale: [number, number, number];
  armScaleY: number;
  armThickness: number;
  legScaleY: number;
  legThickness: number;
  kneeAngleZ: number;
  handScale: number;
  footScale: number;
}

export interface SlSkinVisualStyle {
  bodyColorHex: string;
  headColorHex: string;
  roughness: number;
  metalness: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * Translates Firestorm Edit Skin visual params (Pigment, Ruddiness, Rainbow Color,
 * Rosy Complexion, Definition, Lipgloss, Roughness, Metallic) into live 3D PBR tint & scalars.
 */
export function computeSlSkinVisualStyle(params?: Partial<SlSkinParams>): SlSkinVisualStyle {
  const p = { ...DEFAULT_SL_SKIN_PARAMS, ...(params ?? {}) };
  const pigment = Math.max(0, Math.min(100, p.pigment)) / 100;
  const ruddiness = Math.max(0, Math.min(100, p.ruddiness)) / 100;
  const rainbow = Math.max(0, Math.min(100, p.rainbowColor)) / 100;
  const rosy = Math.max(0, Math.min(100, p.rosyComplexion)) / 100;
  const blush = (Math.max(0, Math.min(100, p.blush)) / 100) * (Math.max(0, Math.min(100, p.blushOpacity)) / 100);
  const definition = Math.max(0, Math.min(100, Math.max(p.bodyDefinition, p.facialDefinition))) / 100;
  const gloss = Math.max(0, Math.min(100, p.lipgloss)) / 100;

  // Natural skin ramp from fair (pigment=0) to deep espresso (pigment=1)
  let r = 247 - pigment * 155;
  let g = 224 - pigment * 162;
  let b = 205 - pigment * 158;

  // Ruddiness adds warm reddish tone
  r += ruddiness * 24;
  g -= ruddiness * 10;
  b -= ruddiness * 16;

  // Firestorm Rainbow Color blends towards vivid HSL spectrum when > 0
  if (rainbow > 0.01) {
    const [rr, rg, rb] = hslToRgb((rainbow * 330) % 360, 0.72, 0.62 - pigment * 0.25);
    const mix = Math.min(0.85, rainbow * 1.15);
    r = r * (1 - mix) + rr * mix;
    g = g * (1 - mix) + rg * mix;
    b = b * (1 - mix) + rb * mix;
  }

  // Head receives additional Rosy Complexion & Blush warmth
  const headWarmth = Math.min(1, rosy * 0.65 + blush * 0.45);
  const hr = r + headWarmth * 22;
  const hg = g - headWarmth * 8;
  const hb = b - headWarmth * 6;

  const baseRoughness = Math.max(0.05, Math.min(1, p.skinRoughness / 100));
  const roughness = Math.max(0.08, Math.min(0.98, baseRoughness - definition * 0.08 - gloss * 0.05));
  const metalness = Math.max(0, Math.min(1, p.skinMetallic / 100));

  return {
    bodyColorHex: rgbToHex(r, g, b),
    headColorHex: rgbToHex(hr, hg, hb),
    roughness: Number(roughness.toFixed(3)),
    metalness: Number(metalness.toFixed(3)),
  };
}

/**
 * Computes Second Life / OpenSim `avatar_lad`-style skeleton & volume multipliers
 * from normalized 0..100 Editing Shape parameters.
 */
export function computeSlAppearanceRigMetrics(shape: SlShapeParams): SlAppearanceRigMetrics {
  const norm = (v: number | undefined) => Math.max(0, Math.min(100, v ?? 50)) / 100;
  const range = (v: number | undefined, min: number, max: number) => min + norm(v) * (max - min);

  const isMale = shape.sex === "male";
  const sexHeightBias = isMale ? 1.03 : 0.98;
  const sexShoulderBias = isMale ? 1.08 : 0.95;
  const sexHipBias = isMale ? 0.93 : 1.07;

  const hScale = range(shape.height, 0.85, 1.18) * sexHeightBias;
  const fatFactor = norm(shape.bodyFat) * 0.14;
  const muscleFactor = (norm(shape.torsoMuscles) - 0.5) * 0.12;
  const legMuscleFactor = (norm(shape.legMuscles) - 0.5) * 0.12;
  const thick = range(shape.bodyThickness, 0.84, 1.22) + fatFactor;

  const headUniform = range(shape.headSize, 0.85, 1.22);
  const headStretch = range(shape.headStretch, 0.9, 1.12);
  const headLength = range(shape.headLength, 0.9, 1.12);
  const headWidthBias = 1 + (norm(shape.headShape) - 0.5) * 0.08 + (norm(shape.jawShape) - 0.5) * 0.06;

  const shoulder = range(shape.shoulderWidth, 0.85, 1.22) * sexShoulderBias + muscleFactor;
  const pecBoost = isMale ? (1 - norm(shape.pectorals)) * 0.08 : norm(shape.breastSize) * 0.16;
  const chestDepth = thick + pecBoost + norm(shape.bellySize) * 0.08;
  const torsoLen = range(shape.torsoLength, 0.88, 1.16);

  const hipWidth = range(shape.hipWidth, 0.85, 1.22) * sexHipBias + norm(shape.saddleBags) * 0.08;
  const hipDepth = range(shape.waist, 0.82, 1.22) + norm(shape.buttSize) * 0.12 + norm(shape.loveHandles) * 0.08;

  const hoverOffsetY = (norm(shape.hover) - 0.5) * 1.0; // -0.5m .. +0.5m

  const armThickness = Math.max(0.78, Math.min(1.32, 0.94 + muscleFactor * 1.1 + fatFactor * 0.8));
  const legThickness = Math.max(0.78, Math.min(1.35, 0.94 + legMuscleFactor * 1.1 + norm(shape.saddleBags) * 0.1 + fatFactor * 0.8));
  const kneeAngleZ = (norm(shape.kneeAngle) - 0.5) * 0.14; // -0.07..+0.07 rad

  return {
    rootScale: [thick, hScale, thick],
    hoverOffsetY,
    headScale: [headUniform * (2 - headStretch) * headWidthBias, headUniform * headStretch, headUniform * headLength],
    neckScale: [range(shape.neckThickness, 0.85, 1.22), range(shape.neckLength, 0.85, 1.2), range(shape.neckThickness, 0.85, 1.22)],
    chestScale: [shoulder, torsoLen, chestDepth],
    pelvisScale: [hipWidth, range(shape.hipLength, 0.88, 1.16), hipDepth],
    armScaleY: range(shape.armLength, 0.88, 1.16),
    armThickness,
    legScaleY: range(shape.legLength, 0.86, 1.18) + legMuscleFactor * 0.2,
    legThickness,
    kneeAngleZ,
    handScale: range(shape.handSize, 0.82, 1.22),
    footScale: range(shape.footSize, 0.82, 1.24),
  };
}

const FIRESTORM_PANEL_STYLE = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 10,
  borderRadius: 10,
  background: "#262624",
  color: "#f1f5f9",
  border: "1px solid #4a4a45",
  boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)",
} as const;

const FIRESTORM_BTN_BASE = {
  fontSize: 11,
  padding: "5px 8px",
  borderRadius: 4,
  border: "1px solid #52524c",
  background: "#383834",
  color: "#ffffff",
  fontWeight: 600,
  cursor: "pointer",
} as const;

export function SlShapeEditorPanel() {
  const [shape, setShape] = useState<SlShapeParams>(() => loadSavedSlShape());
  const [baselineShape, setBaselineShape] = useState<SlShapeParams>(() => loadSavedSlShape());
  const [shapeName, setShapeName] = useState("Default Shape");
  const [activeTab, setActiveTab] = useState<ShapeTabId>("body");
  const [heightUnit, setHeightUnit] = useState<"meters" | "feet">("meters");
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sex: "female" | "male" = shape.sex === "male" ? "male" : "female";
  const isDirty = JSON.stringify(shape) !== JSON.stringify(baselineShape);

  const commitShape = (next: SlShapeParams) => {
    setShape(next);
    try {
      window.localStorage.setItem(SL_SHAPE_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SL_SHAPE_EVENT, { detail: next }));
    } catch {
      // ignore quota errors
    }
  };

  const handleSaveCurrent = () => {
    commitShape(shape);
    setBaselineShape({ ...shape });
    setNotice(`已保存 Shape「${shapeName.trim() || "Default Shape"}」`);
  };

  const handleSaveAsShape = () => {
    const safeName = shapeName.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-") || "avatar-shape";
    downloadJsonFile(`${safeName}.shape.json`, {
      format: "inrealm-sl-shape",
      version: 3,
      name: shapeName.trim() || "Default Shape",
      savedAt: new Date().toISOString(),
      params: shape,
    });
    setBaselineShape({ ...shape });
    setNotice(`已另存为 ${safeName}.shape.json`);
  };

  const handleImportShape = async (file: File) => {
    try {
      const text = await file.text();
      if (text.trim().startsWith("<")) {
        const xmlParams = parseFirestormShapeXml(text);
        if (Object.keys(xmlParams).length === 0) {
          setNotice("未在 XML 中识别到 Firestorm Shape 参数");
          return;
        }
        const nextParams = { ...DEFAULT_SL_SHAPE, ...shape, ...xmlParams };
        commitShape(nextParams);
        setShapeName(file.name.replace(/\.[^.]+$/, ""));
        setNotice(`已导入 Firestorm XML Shape：${file.name}`);
        return;
      }
      const parsed = JSON.parse(text) as { name?: string; params?: Partial<SlShapeParams> };
      const nextParams = { ...DEFAULT_SL_SHAPE, ...(parsed.params ?? parsed) };
      commitShape(nextParams);
      if (parsed.name) setShapeName(parsed.name);
      setNotice(`已导入 Shape：${file.name}`);
    } catch {
      setNotice("无法解析 Shape 文件（支持 .shape.json 或 Firestorm .xml）");
    }
  };

  const totalVisibleParams = SHAPE_TABS.reduce((acc, tab) => acc + getVisibleShapeSliders(tab.id, sex).length, 0);

  return (
    <div style={FIRESTORM_PANEL_STYLE}>
      {/* Firestorm panel_edit_wearable.xml Header: Save button + Editing Shape + Sex Radio */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              style={{
                ...FIRESTORM_BTN_BASE,
                padding: "3px 10px",
                border: isDirty ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: isDirty ? "#5d69a8" : "#383834",
              }}
              onClick={handleSaveCurrent}
              title={t("保存当前 Shape 改动 (Firestorm Save)")}
            >
              Save{isDirty ? " *" : ""}
            </button>
            <strong style={{ fontSize: 13, color: "#ffffff", letterSpacing: "0.01em" }}>Editing Shape</strong>
          </div>
          <div style={{ display: "flex", gap: 4 }} role="radiogroup" aria-label="Avatar Sex">
            <button
              type="button"
              role="radio"
              aria-checked={sex === "male"}
              style={{
                fontSize: 12,
                padding: "2px 9px",
                borderRadius: 4,
                border: sex === "male" ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: sex === "male" ? "#5d69a8" : "#363632",
                color: "#ffffff",
                cursor: "pointer",
              }}
              onClick={() => commitShape({ ...shape, sex: "male" })}
              title="Male"
            >
              ♂
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={sex === "female"}
              style={{
                fontSize: 12,
                padding: "2px 9px",
                borderRadius: 4,
                border: sex === "female" ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: sex === "female" ? "#5d69a8" : "#363632",
                color: "#ffffff",
                cursor: "pointer",
              }}
              onClick={() => commitShape({ ...shape, sex: "female" })}
              title="Female"
            >
              ♀
            </button>
          </div>
        </div>

        <input
          type="text"
          value={shapeName}
          onChange={(e) => setShapeName(e.target.value)}
          placeholder={t("Shape 名称")}
          aria-label="Shape Name"
          style={{
            width: "100%",
            fontSize: 12,
            padding: "5px 8px",
            borderRadius: 4,
            border: "1px solid #5a5a54",
            background: "#dcdcd6",
            color: "#111110",
            fontWeight: 600,
          }}
        />

        {/* Firestorm panel_edit_shape.xml: Height readout with Meters / Feet toggle */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#cbd5e1" }}>
          <span>Firestorm {totalVisibleParams} 项参数 ({sex === "male" ? "Male" : "Female"})</span>
          <button
            type="button"
            onClick={() => setHeightUnit((u) => (u === "meters" ? "feet" : "meters"))}
            title={t("点击切换 Meters / Feet")}
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              color: "#ffffff",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <span style={{ color: "#94a3b8", fontWeight: 500 }}>Height: </span>
            {formatHeightDisplay(shape.height, heightUnit)}
            <span style={{ color: "#93c5fd", fontWeight: 500, marginLeft: 4 }}>
              ({heightUnit === "meters" ? "Meters" : "Feet"})
            </span>
          </button>
        </div>
      </div>

      {/* Firestorm panel_edit_shape.xml Single-Expansion Accordion (9 tabs) */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 3,
          maxHeight: 420,
          overflowY: "auto",
          padding: 4,
          borderRadius: 6,
          background: "#1c1c1a",
          border: "1px solid #3f3f3a",
        }}
      >
        {SHAPE_TABS.map((tab) => {
          const expanded = activeTab === tab.id;
          const visibleSliders = getVisibleShapeSliders(tab.id, sex);
          return (
            <div key={tab.id} style={{ borderRadius: 4, overflow: "hidden", border: "1px solid #3a3a35" }}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "5px 8px",
                  border: "none",
                  background: expanded ? "#4c568c" : "#32322e",
                  color: "#ffffff",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span>{expanded ? "▾" : "▸"} {tab.label}</span>
                <span style={{ fontSize: 10, color: expanded ? "#dbeafe" : "#94a3b8" }}>{visibleSliders.length}</span>
              </button>

              {expanded && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: 8,
                    background: "#1e1e1c",
                    maxHeight: 270,
                    overflowY: "auto",
                  }}
                >
                  {visibleSliders.map((s) => {
                    const val = Number(shape[s.key] ?? DEFAULT_SL_SHAPE[s.key] ?? 50);
                    return (
                      <label
                        key={s.key}
                        style={{ display: "flex", flexDirection: "column", gap: 3, paddingBottom: 6, borderBottom: "1px solid rgba(255,255,255,0.06)" }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#e2e8f0", fontWeight: 600 }}>
                          <span
                            title={t("双击恢复默认值")}
                            onDoubleClick={() => commitShape({ ...shape, [s.key]: DEFAULT_SL_SHAPE[s.key] })}
                          >
                            {localizeFirestormLabel(s.label)}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={val}
                            onChange={(e) => {
                              const n = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              commitShape({ ...shape, [s.key]: n });
                            }}
                            style={{
                              width: 46,
                              fontSize: 11,
                              textAlign: "right",
                              padding: "1px 5px",
                              borderRadius: 3,
                              border: "1px solid #5a5a54",
                              background: "#dcdcd6",
                              color: "#111110",
                              fontWeight: 700,
                            }}
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={val}
                          onChange={(e) => commitShape({ ...shape, [s.key]: Number(e.target.value) })}
                          style={{ width: "100%", accentColor: "#7888d1" }}
                        />
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#94a3b8" }}>
                          <span>{s.minLabel}</span>
                          <span>{s.maxLabel}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom 3 Action Buttons matching Firestorm panel_edit_wearable.xml: Save As / Undo Changes / Import */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <button type="button" style={FIRESTORM_BTN_BASE} onClick={handleSaveAsShape}>
          Save As
        </button>
        <button
          type="button"
          disabled={!isDirty}
          style={{
            ...FIRESTORM_BTN_BASE,
            opacity: isDirty ? 1 : 0.45,
            cursor: isDirty ? "pointer" : "not-allowed",
          }}
          onClick={() => {
            commitShape({ ...baselineShape });
            setNotice("已撤销本次 Shape 改动");
          }}
        >
          Undo Changes
        </button>
        <button
          type="button"
          style={{
            ...FIRESTORM_BTN_BASE,
            border: "1px solid #8ea1e1",
            background: "#5d69a8",
            fontWeight: 700,
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.shape.json,.xml"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImportShape(f);
            e.target.value = "";
          }}
        />
      </div>
      {notice && <div style={{ fontSize: 11, color: "#93c5fd", fontWeight: 600 }}>{notice}</div>}
    </div>
  );
}

export type SkinZoneId = "head" | "upper" | "lower";
export type SkinTabId = "color" | "face" | "makeup" | "body" | "pbr";
type SkinPbrChannel = keyof SkinPbrZoneMaps;

const SKIN_ZONES: Array<{ id: SkinZoneId; label: string; legacyKey: "headDataUrl" | "upperDataUrl" | "lowerDataUrl" }> = [
  { id: "head", label: "Head", legacyKey: "headDataUrl" },
  { id: "upper", label: "Upper Body", legacyKey: "upperDataUrl" },
  { id: "lower", label: "Lower Body", legacyKey: "lowerDataUrl" },
];

const SKIN_PBR_CHANNELS: Array<{ key: SkinPbrChannel; label: string; hint: string }> = [
  { key: "albedoUrl", label: "Albedo / Base Color", hint: "漫反射肤色贴图" },
  { key: "normalUrl", label: "Normal Map", hint: "毛孔 / 肌肤法线贴图" },
  { key: "roughnessUrl", label: "Roughness Map", hint: "光泽 / 哑光粗糙度" },
  { key: "metallicUrl", label: "Metallic Map", hint: "高光 / 珠光金属度" },
  { key: "aoUrl", label: "AO Map", hint: "环境遮蔽阴影贴图" },
];

export interface SkinSliderSpec {
  key: keyof SlSkinParams;
  /** Official Firestorm/Second Life avatar_lad.xml visual param ID */
  paramId: number;
  label: string;
  minLabel: string;
  maxLabel: string;
}

/**
 * Firestorm Skin editor sections; IDs are checked against the pinned official Skin wearable registry.
 */
export const SKIN_PARAM_TABS: Array<{
  id: Exclude<SkinTabId, "pbr">;
  label: string;
  sliders: SkinSliderSpec[];
}> = [
  {
    id: "color",
    label: "Skin Color",
    sliders: [
      { key: "pigment", paramId: 111, label: "Pigment · 肤色深浅", minLabel: "Light", maxLabel: "Dark" },
      { key: "ruddiness", paramId: 110, label: "Ruddiness · 红润度", minLabel: "Pale", maxLabel: "Ruddy" },
      { key: "rainbowColor", paramId: 108, label: "Rainbow Color · 异色偏", minLabel: "None", maxLabel: "Wild" },
    ],
  },
  {
    id: "face",
    label: "Face Detail",
    sliders: [
      { key: "facialDefinition", paramId: 873, label: "Facial Definition · 面部立体度", minLabel: "Less", maxLabel: "More" },
      { key: "freckles", paramId: 165, label: "Freckles · 雀斑", minLabel: "Less", maxLabel: "More" },
      { key: "wrinkles", paramId: 118, label: "Wrinkles · 皱纹", minLabel: "Less", maxLabel: "More" },
      { key: "rosyComplexion", paramId: 116, label: "Rosy Complexion · 气色红润", minLabel: "Less Rosy", maxLabel: "More Rosy" },
      { key: "lipPinkness", paramId: 117, label: "Lip Pinkness · 唇色粉润", minLabel: "Darker", maxLabel: "Pinker" },
    ],
  },
  {
    id: "makeup",
    label: "Makeup",
    sliders: [
      { key: "lipstick", paramId: 701, label: "Lipstick · 口红", minLabel: "No Lipstick", maxLabel: "More Lipstick" },
      { key: "lipstickColor", paramId: 700, label: "Lipstick Color · 口红色调", minLabel: "Pink", maxLabel: "Black" },
      { key: "lipgloss", paramId: 702, label: "Lipgloss · 唇彩光泽", minLabel: "No Lipgloss", maxLabel: "Glossy" },
      { key: "blush", paramId: 704, label: "Blush · 腮红", minLabel: "No Blush", maxLabel: "More Blush" },
      { key: "blushColor", paramId: 705, label: "Blush Color · 腮红色调", minLabel: "Pink", maxLabel: "Orange" },
      { key: "blushOpacity", paramId: 711, label: "Blush Opacity · 腮红浓度", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "innerShadow", paramId: 709, label: "Inner Shadow · 内眼影", minLabel: "No Eyeshadow", maxLabel: "More Eyeshadow" },
      { key: "innerShadowColor", paramId: 712, label: "In Shdw Color · 内眼影色调", minLabel: "Light", maxLabel: "Dark" },
      { key: "innerShadowOpacity", paramId: 713, label: "In Shdw Opacity · 内眼影浓度", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "outerShadow", paramId: 707, label: "Outer Shadow · 外眼影", minLabel: "No Eyeshadow", maxLabel: "More Eyeshadow" },
      { key: "outerShadowColor", paramId: 708, label: "Out Shdw Color · 外眼影色调", minLabel: "Light", maxLabel: "Dark" },
      { key: "outerShadowOpacity", paramId: 706, label: "Out Shdw Opacity · 外眼影浓度", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "eyeliner", paramId: 703, label: "Eyeliner · 眼线", minLabel: "No Eyeliner", maxLabel: "Full Eyeliner" },
      { key: "eyelinerColor", paramId: 714, label: "Eyeliner Color · 眼线颜色", minLabel: "Dark Green", maxLabel: "Black" },
      { key: "nailPolish", paramId: 710, label: "Nail Polish · 指甲油", minLabel: "No Polish", maxLabel: "Painted Nails" },
      { key: "nailPolishColor", paramId: 715, label: "Nail Polish Color · 指甲油色调", minLabel: "Pink", maxLabel: "Black" },
    ],
  },
  {
    id: "body",
    label: "Body Detail",
    sliders: [
      { key: "bodyDefinition", paramId: 878, label: "Body Definition · 肌肉线条", minLabel: "Less", maxLabel: "More" },
      { key: "bodyFreckles", paramId: 777, label: "Body Freckles · 身体雀斑", minLabel: "Less Freckles", maxLabel: "More Freckles" },
    ],
  },
];

function ensurePbr(skin: SlSkinSlots): NonNullable<SlSkinSlots["pbr"]> {
  return {
    head: {
      ...EMPTY_PBR_ZONE,
      ...(skin.pbr?.head ?? {}),
      albedoUrl: skin.pbr?.head?.albedoUrl ?? skin.headDataUrl ?? null,
    },
    upper: {
      ...EMPTY_PBR_ZONE,
      ...(skin.pbr?.upper ?? {}),
      albedoUrl: skin.pbr?.upper?.albedoUrl ?? skin.upperDataUrl ?? null,
    },
    lower: {
      ...EMPTY_PBR_ZONE,
      ...(skin.pbr?.lower ?? {}),
      albedoUrl: skin.pbr?.lower?.albedoUrl ?? skin.lowerDataUrl ?? null,
    },
  };
}

export function SlSkinEditorPanel() {
  const [skin, setSkin] = useState<SlSkinSlots>(() => loadSavedSlSkin());
  const [baselineSkin, setBaselineSkin] = useState<SlSkinSlots>(() => loadSavedSlSkin());

  useEffect(() => {
    let cancelled = false;
    const zones = ["head", "upper", "lower"] as const;
    const hasUnresolved = zones.some((zone) => (skin.uvOverlays?.[zone] ?? []).some((layer) => !layer.url));
    if (!hasUnresolved) return;
    void (async () => {
      const uvOverlays = { ...(skin.uvOverlays ?? {}) };
      let resolvedAny = false;
      for (const zone of zones) {
        const layers = [...(uvOverlays[zone] ?? [])];
        for (let index = 0; index < layers.length; index += 1) {
          if (layers[index].url) continue;
          const url = await resolveSlSkinUvOverlayUrl(layers[index].assetId).catch(() => null);
          if (url) { layers[index] = { ...layers[index], url }; resolvedAny = true; }
        }
        uvOverlays[zone] = layers;
      }
      if (!cancelled && resolvedAny) setSkin((current) => ({ ...current, uvOverlays }));
    })();
    return () => { cancelled = true; };
  }, [skin.uvOverlays]);
  const [skinName, setSkinName] = useState("Default Skin");
  const [activeZone, setActiveZone] = useState<SkinZoneId>("head");
  const [activeTab, setActiveTab] = useState<SkinTabId>("color");
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const overlayInputRef = useRef<HTMLInputElement | null>(null);

  const pbr = ensurePbr(skin);
  const params: SlSkinParams = { ...DEFAULT_SL_SKIN_PARAMS, ...(skin.params ?? {}) };
  const isDirty = JSON.stringify(skin) !== JSON.stringify(baselineSkin);

  const commitSkin = (next: SlSkinSlots) => {
    setSkin(next);
    const persistedOverlays = Object.fromEntries(Object.entries(next.uvOverlays ?? {}).map(([key, layers]) => [key, (layers ?? []).map(({ url: _url, ...layerData }) => layerData)]));
    const persisted = { ...next, uvOverlays: persistedOverlays };
    try {
      window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(persisted));
      window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
    } catch {
      setNotice("Skin 数据无法写入本机缓存；当前会话仍然生效。");
      window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
    }
  };

  const updateParam = (key: keyof SlSkinParams, val: number) => {
    commitSkin({ ...skin, params: { ...params, [key]: val } });
  };

  const updatePbrMap = (zone: SkinZoneId, channel: SkinPbrChannel, dataUrl: string | null) => {
    const nextPbr = ensurePbr(skin);
    nextPbr[zone] = { ...nextPbr[zone], [channel]: dataUrl };
    const next: SlSkinSlots = {
      ...skin,
      pbr: nextPbr,
      headDataUrl: nextPbr.head.albedoUrl,
      upperDataUrl: nextPbr.upper.albedoUrl,
      lowerDataUrl: nextPbr.lower.albedoUrl,
    };
    commitSkin(next);
  };

  const updateOverlayLayer = (zone: SkinZoneId, layer: SlSkinUvOverlayLayer) => {
    const uvOverlays = { ...(skin.uvOverlays ?? {}) };
    const layers = [...(uvOverlays[zone] ?? [])];
    const index = layers.findIndex((item) => item.assetId === layer.assetId);
    if (index >= 0) layers[index] = layer;
    else layers.push(layer);
    uvOverlays[zone] = layers;
    commitSkin({ ...skin, uvOverlays });
  };

  const moveOverlayLayer = (zone: SkinZoneId, assetId: string, offset: -1 | 1) => {
    const uvOverlays = { ...(skin.uvOverlays ?? {}) };
    uvOverlays[zone] = moveSlSkinUvOverlayLayer(uvOverlays[zone] ?? [], assetId, offset);
    commitSkin({ ...skin, uvOverlays });
  };

  const removeOverlayLayer = (zone: SkinZoneId, assetId: string) => {
    const uvOverlays = { ...(skin.uvOverlays ?? {}) };
    uvOverlays[zone] = (uvOverlays[zone] ?? []).filter((item) => item.assetId !== assetId);
    commitSkin({ ...skin, uvOverlays });
  };

  const handleOverlayUpload = async (file: File) => {
    if (!["image/png", "image/webp"].includes(file.type)) {
      setNotice("UV Overlay 必须使用支持透明通道的 PNG 或 WebP。");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setNotice("单个 Overlay 文件不能超过 8 MB。");
      return;
    }
    try {
      const stored = await storeSlSkinUvOverlayFile(file);
      updateOverlayLayer(activeZone, {
        assetId: stored.assetId,
        url: stored.url,
        opacity: 1,
        blendMode: "source-over",
      });
      setNotice(`已添加到本机 UV Overlay 资产库：${file.name}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "保存 UV Overlay 失败。");
    }
  };

  const handleSlotUpload = (zone: SkinZoneId, channel: SkinPbrChannel, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const dataUrl = reader.result;
        updatePbrMap(zone, channel, dataUrl);
        window.dispatchEvent(
          new CustomEvent("inrealm:texture-uploaded", {
            detail: {
              id: `fav-tex-skin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              name: file.name.replace(/\.[^.]+$/, ""),
              subtitle: `皮肤贴图 (${zone.toUpperCase()} · ${channel.replace("Url", "")})`,
              thumbUrl: dataUrl,
            },
          }),
        );
        setNotice(`已更新 ${zone.toUpperCase()} · ${channel.replace("Url", "")} 并加入贴图文件夹：${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCurrentSkin = () => {
    commitSkin(skin);
    setBaselineSkin({ ...skin });
    setNotice(`已保存 Skin「${skinName.trim() || "Default Skin"}」`);
  };

  const handleSaveAsSkin = () => {
    const safeName = skinName.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-") || "avatar-skin";
    downloadJsonFile(`${safeName}.skin.json`, {
      format: "inrealm-sl-skin-pbr",
      version: 3,
      name: skinName.trim() || "Default Skin",
      savedAt: new Date().toISOString(),
      slots: { ...skin, pbr, params },
    });
    setBaselineSkin({ ...skin });
    setNotice(`已另存为 ${safeName}.skin.json`);
  };

  const handleImportSkin = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; slots?: Partial<SlSkinSlots> };
      const nextSlots: SlSkinSlots = {
        ...DEFAULT_SL_SKIN,
        ...(parsed.slots ?? parsed),
      };
      commitSkin(nextSlots);
      if (parsed.name) setSkinName(parsed.name);
      setNotice(`已导入 Skin：${file.name}`);
    } catch {
      setNotice("无法解析 Skin 文件（请确认是 .skin.json）");
    }
  };

  return (
    <div style={FIRESTORM_PANEL_STYLE}>
      {/* Firestorm panel_edit_wearable.xml + panel_edit_skin.xml Header */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              style={{
                ...FIRESTORM_BTN_BASE,
                padding: "3px 10px",
                border: isDirty ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: isDirty ? "#5d69a8" : "#383834",
              }}
              onClick={handleSaveCurrentSkin}
              title={t("保存当前 Skin 改动 (Firestorm Save)")}
            >
              Save{isDirty ? " *" : ""}
            </button>
            <strong style={{ fontSize: 13, color: "#ffffff", letterSpacing: "0.01em" }}>Editing Skin</strong>
          </div>
          <span style={{ fontSize: 10, color: "#93c5fd", fontWeight: 600 }}>Firestorm + PBR</span>
        </div>

        <input
          type="text"
          value={skinName}
          onChange={(e) => setSkinName(e.target.value)}
          placeholder={t("Skin 名称")}
          aria-label="Skin Name"
          style={{
            width: "100%",
            fontSize: 12,
            padding: "5px 8px",
            borderRadius: 4,
            border: "1px solid #5a5a54",
            background: "#dcdcd6",
            color: "#111110",
            fontWeight: 600,
          }}
        />

        {/* Firestorm panel_edit_skin.xml 3 Texture Pickers: Head / Upper Body / Lower Body */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
          {SKIN_ZONES.map((z) => {
            const thumb = pbr[z.id].albedoUrl;
            const selected = activeZone === z.id;
            return (
              <div
                key={z.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  padding: 5,
                  borderRadius: 6,
                  border: selected ? "1px solid #8ea1e1" : "1px solid #4a4a45",
                  background: selected ? "#35394f" : "#1e1e1c",
                }}
              >
                <button
                  type="button"
                  title={`Click to choose ${z.label} texture`}
                  onClick={() => {
                    setActiveZone(z.id);
                    setActiveTab("pbr");
                  }}
                  style={{
                    width: "100%",
                    aspectRatio: "1 / 1",
                    borderRadius: 4,
                    background: thumb ? `url(${thumb}) center/cover no-repeat` : "#b8967d",
                    border: "1px solid #5a5a54",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                    padding: 2,
                  }}
                >
                  {!thumb && <span style={{ fontSize: 9, color: "#1e293b", fontWeight: 700, background: "rgba(255,255,255,0.65)", borderRadius: 3, padding: "0 4px" }}>Default</span>}
                </button>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 10, color: "#e2e8f0", fontWeight: 600 }}>{z.label}</span>
                  {thumb && (
                    <button
                      type="button"
                      onClick={() => updatePbrMap(z.id, "albedoUrl", null)}
                      title={`恢复 ${z.label} 默认贴图`}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "#fca5a5",
                        fontSize: 11,
                        cursor: "pointer",
                        padding: 0,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Firestorm panel_edit_skin.xml Single-Expansion Accordion (4 Firestorm tabs + PBR Maps) */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 3,
          maxHeight: 380,
          overflowY: "auto",
          padding: 4,
          borderRadius: 6,
          background: "#1c1c1a",
          border: "1px solid #3f3f3a",
        }}
      >
        {SKIN_PARAM_TABS.map((tab) => {
          const expanded = activeTab === tab.id;
          return (
            <div key={tab.id} style={{ borderRadius: 4, overflow: "hidden", border: "1px solid #3a3a35" }}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "5px 8px",
                  border: "none",
                  background: expanded ? "#4c568c" : "#32322e",
                  color: "#ffffff",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span>{expanded ? "▾" : "▸"} {tab.label}</span>
                <span style={{ fontSize: 10, color: expanded ? "#dbeafe" : "#94a3b8" }}>{tab.sliders.length}</span>
              </button>

              {expanded && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: 8,
                    background: "#1e1e1c",
                    maxHeight: 250,
                    overflowY: "auto",
                  }}
                >
                  {tab.sliders.map((s) => {
                    const val = Number(params[s.key] ?? DEFAULT_SL_SKIN_PARAMS[s.key] ?? 0);
                    return (
                      <label
                        key={s.key}
                        style={{ display: "flex", flexDirection: "column", gap: 3, paddingBottom: 6, borderBottom: "1px solid rgba(255,255,255,0.06)" }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#e2e8f0", fontWeight: 600 }}>
                          <span
                            title={t("双击恢复默认值")}
                            onDoubleClick={() => updateParam(s.key, DEFAULT_SL_SKIN_PARAMS[s.key])}
                          >
                            {localizeFirestormLabel(s.label)}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={val}
                            onChange={(e) => updateParam(s.key, Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                            style={{
                              width: 46,
                              fontSize: 11,
                              textAlign: "right",
                              padding: "1px 5px",
                              borderRadius: 3,
                              border: "1px solid #5a5a54",
                              background: "#dcdcd6",
                              color: "#111110",
                              fontWeight: 700,
                            }}
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) => updateParam(s.key, Number(e.target.value))}
                          style={{ width: "100%", accentColor: "#7888d1" }}
                        />
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#94a3b8" }}>
                          <span>{s.minLabel}</span>
                          <span>{s.maxLabel}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Transparent SLUV Overlay layers */}
        <div style={{ borderRadius: 4, overflow: "hidden", border: "1px solid #3a3a35" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "7px 8px", background: "#32322e" }}>
            <div>
              <strong style={{ fontSize: 11, color: "#fff" }}>UV Overlay · {activeZone.toUpperCase()}</strong>
              <div style={{ fontSize: 9, color: "#94a3b8" }}>透明 PNG / WebP · 按图层顺序合成</div>
            </div>
            <div style={{ display: "flex", gap: 5 }}>
              <button type="button" style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "4px 7px" }} onClick={downloadSlSkinUv1Template}>
                下载 UV1 模板
              </button>
              <button type="button" style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "4px 8px" }} onClick={() => overlayInputRef.current?.click()}>
                + 添加图层
              </button>
            </div>
            <input
              ref={overlayInputRef}
              type="file"
              accept="image/png,image/webp"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleOverlayUpload(file);
                e.target.value = "";
              }}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7, padding: 8, background: "#1e1e1c" }}>
            {(skin.uvOverlays?.[activeZone] ?? []).map((layer, index) => (
              <div key={layer.assetId} style={{ display: "flex", flexDirection: "column", gap: 5, padding: 7, border: "1px solid rgba(255,255,255,.1)", borderRadius: 5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: 4, border: "1px solid #52524c", background: layer.url ? `url(${layer.url}) center/contain no-repeat` : "linear-gradient(135deg, #3f3f46, #27272a)", backgroundColor: "#343430" }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 10, color: "#e2e8f0", fontWeight: 700 }}>Layer {index + 1}</div>
                    <div title={layer.assetId} style={{ fontSize: 9, color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis" }}>{layer.assetId}</div>
                  </div>
                  <button type="button" disabled={index === 0} style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "3px 6px", opacity: index === 0 ? 0.4 : 1 }} onClick={() => moveOverlayLayer(activeZone, layer.assetId, -1)} title="上移图层">↑</button>
                  <button type="button" disabled={index === (skin.uvOverlays?.[activeZone] ?? []).length - 1} style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "3px 6px", opacity: index === (skin.uvOverlays?.[activeZone] ?? []).length - 1 ? 0.4 : 1 }} onClick={() => moveOverlayLayer(activeZone, layer.assetId, 1)} title="下移图层">↓</button>
                  <button type="button" style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "3px 7px", color: "#fca5a5" }} onClick={() => removeOverlayLayer(activeZone, layer.assetId)}>删除</button>
                </div>
                <label style={{ display: "grid", gridTemplateColumns: "58px 1fr 34px", alignItems: "center", gap: 6, fontSize: 10, color: "#cbd5e1" }}>
                  <span>Opacity</span>
                  <input type="range" min={0} max={100} value={Math.round((layer.opacity ?? 1) * 100)} onChange={(e) => updateOverlayLayer(activeZone, { ...layer, opacity: Number(e.target.value) / 100 })} />
                  <span style={{ textAlign: "right" }}>{Math.round((layer.opacity ?? 1) * 100)}%</span>
                </label>
                <label style={{ display: "grid", gridTemplateColumns: "58px 1fr", alignItems: "center", gap: 6, fontSize: 10, color: "#cbd5e1" }}>
                  <span>UV1 区域</span>
                  <select value={layer.feature ?? "full"} onChange={(e) => {
                    const value = e.target.value;
                    updateOverlayLayer(activeZone, { ...layer, feature: value === "full" ? undefined : value as SlSkinUvFeature, uvRect: undefined });
                  }} style={{ fontSize: 10, padding: 4, borderRadius: 4, background: "#dcdcd6", color: "#111110" }}>
                    <option value="full">完整图集</option>
                    <option value="lips">嘴唇</option>
                    <option value="eyeliner">眼线</option>
                    <option value="eyeshadow">眼影</option>
                    <option value="blush">腮红</option>
                    <option value="freckles">雀斑</option>
                    <option value="nails">指甲</option>
                    <option value="body-detail">身体细节</option>
                    <option value="custom">自定义区域</option>
                  </select>
                </label>
                <label style={{ display: "grid", gridTemplateColumns: "58px 1fr", alignItems: "center", gap: 6, fontSize: 10, color: "#cbd5e1" }}>
                  <span>Blend</span>
                  <select value={layer.blendMode ?? "source-over"} onChange={(e) => updateOverlayLayer(activeZone, { ...layer, blendMode: e.target.value as SlSkinUvBlendMode })} style={{ fontSize: 10, padding: 4, borderRadius: 4, background: "#dcdcd6", color: "#111110" }}>
                    <option value="source-over">Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                    <option value="darken">Darken</option>
                    <option value="lighten">Lighten</option>
                  </select>
                </label>
              </div>
            ))}
            {(skin.uvOverlays?.[activeZone] ?? []).length === 0 && <span style={{ fontSize: 10, color: "#94a3b8" }}>尚无 Overlay。可上传完整 UV 图集，或上传嘴唇、眼线等局部透明 PNG / WebP，再选择对应 UV1 区域。</span>}
            <div style={{ fontSize: 9, color: "#fbbf24", lineHeight: 1.4 }}>完整图集按 UV1 全区域采样；嘴唇、眼线、眼影等局部图层会放入 4096×4096 标准 UV1 图集的独立 1024×1024 区块。要正确显示局部图层，Avatar GLB 必须提供与标准区块对应的已编辑 UV1；没有 UV1 的旧模型只允许完整图集回退复制 UV0；局部特征图层会安全跳过，避免错误画到脸部其他 UV 岛。Skin 单独保存在本机；保存云端 Outfit 时会上传这些本地 Overlay 资产。</div>
          </div>
        </div>

        {/* Extended PBR Maps Accordion Tab */}
        <div style={{ borderRadius: 4, overflow: "hidden", border: "1px solid #3a3a35" }}>
          <button
            type="button"
            aria-expanded={activeTab === "pbr"}
            onClick={() => setActiveTab("pbr")}
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 11,
              fontWeight: 700,
              padding: "5px 8px",
              border: "none",
              background: activeTab === "pbr" ? "#4c568c" : "#32322e",
              color: "#ffffff",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <span>{activeTab === "pbr" ? "▾" : "▸"} PBR Maps ({activeZone.toUpperCase()})</span>
            <span style={{ fontSize: 10, color: activeTab === "pbr" ? "#dbeafe" : "#94a3b8" }}>5</span>
          </button>

          {activeTab === "pbr" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 7, padding: 8, background: "#1e1e1c" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, paddingBottom: 6, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                <label style={{ fontSize: 10, color: "#e2e8f0", fontWeight: 600 }}>
                  Roughness：{params.skinRoughness}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={params.skinRoughness}
                    onChange={(e) => updateParam("skinRoughness", Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#7888d1" }}
                  />
                </label>
                <label style={{ fontSize: 10, color: "#e2e8f0", fontWeight: 600 }}>
                  Metallic：{params.skinMetallic}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={params.skinMetallic}
                    onChange={(e) => updateParam("skinMetallic", Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#7888d1" }}
                  />
                </label>
              </div>
              {SKIN_PBR_CHANNELS.map((ch) => {
                const url = pbr[activeZone][ch.key];
                const refKey = `${activeZone}-${ch.key}`;
                return (
                  <div key={ch.key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 5,
                        border: "1px solid #52524c",
                        background: url ? `url(${url}) center/cover no-repeat` : "#2c2c28",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 9,
                        color: "#94a3b8",
                        flexShrink: 0,
                      }}
                    >
                      {url ? "" : "—"}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#e2e8f0" }}>{ch.label}</div>
                      <div style={{ fontSize: 10, color: "#94a3b8" }}>{t(ch.hint)}</div>
                    </div>
                    <button
                      type="button"
                      style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "3px 8px" }}
                      onClick={() => slotInputRefs.current[refKey]?.click()}
                    >
                      {t("上传")}
                    </button>
                    {url && (
                      <button
                        type="button"
                        style={{ ...FIRESTORM_BTN_BASE, fontSize: 10, padding: "3px 6px" }}
                        onClick={() => updatePbrMap(activeZone, ch.key, null)}
                      >
                        ×
                      </button>
                    )}
                    <input
                      ref={(el) => {
                        slotInputRefs.current[refKey] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleSlotUpload(activeZone, ch.key, f);
                        e.target.value = "";
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 3 Action Buttons matching Firestorm panel_edit_wearable.xml: Save As / Undo Changes / Import */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <button type="button" style={FIRESTORM_BTN_BASE} onClick={handleSaveAsSkin}>
          Save As
        </button>
        <button
          type="button"
          disabled={!isDirty}
          style={{
            ...FIRESTORM_BTN_BASE,
            opacity: isDirty ? 1 : 0.45,
            cursor: isDirty ? "pointer" : "not-allowed",
          }}
          onClick={() => {
            commitSkin({ ...baselineSkin });
            setNotice("已撤销本次 Skin 改动");
          }}
        >
          Undo Changes
        </button>
        <button
          type="button"
          style={{
            ...FIRESTORM_BTN_BASE,
            border: "1px solid #8ea1e1",
            background: "#5d69a8",
            fontWeight: 700,
          }}
          onClick={() => importRef.current?.click()}
        >
          Import
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".json,.skin.json"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImportSkin(f);
            e.target.value = "";
          }}
        />
      </div>
      {notice && <div style={{ fontSize: 11, color: "#93c5fd", fontWeight: 600 }}>{notice}</div>}
    </div>
  );
}
