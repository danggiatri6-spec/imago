import { useRef, useState } from "react";
import { createImSkinPackage, readImSkinPackage, SL_SKIN_ZONES, type SlSkinZone } from "./imSkinPackage";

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

  // Extended Second Life / OpenSim Editing Shape parameters (0..100)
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
  eyelashLength: number;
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
  jawJut: number;
  jawline: number;
  chinNeck: number;
  doubleChin: number;
  chinCleft: number;
  torsoMuscles: number;
  neckThickness: number;
  neckLength: number;
  breastSize: number;
  breastBuoyancy: number;
  breastCleavage: number;
  handSize: number;
  loveHandles: number;
  bellySize: number;
  legMuscles: number;
  hipLength: number;
  buttSize: number;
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
  eyelashLength: 50,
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
  jawJut: 50,
  jawline: 50,
  chinNeck: 50,
  doubleChin: 0,
  chinCleft: 0,
  torsoMuscles: 45,
  neckThickness: 45,
  neckLength: 50,
  breastSize: 45,
  breastBuoyancy: 50,
  breastCleavage: 35,
  handSize: 50,
  loveHandles: 0,
  bellySize: 0,
  legMuscles: 45,
  hipLength: 50,
  buttSize: 45,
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
  // Skin Color
  pigment: number;
  ruddiness: number;
  rainbowColor: number;
  // Face Detail
  facialDefinition: number;
  freckles: number;
  rosyComplexion: number;
  lipPinkness: number;
  // Makeup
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
  // Body Detail & PBR scalars
  bodyDefinition: number;
  bodyHair: number;
  skinRoughness: number;
  skinMetallic: number;
}

export const DEFAULT_SL_SKIN_PARAMS: SlSkinParams = {
  pigment: 0,
  ruddiness: 0,
  rainbowColor: 0,
  facialDefinition: 0,
  freckles: 0,
  rosyComplexion: 0,
  lipPinkness: 100,
  lipstick: 56,
  lipstickColor: 1,
  lipgloss: 26,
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
  bodyHair: 0,
  skinRoughness: 52,
  skinMetallic: 2,
};

export interface SlSkinSlots {
  // Legacy top-level Albedo fields (kept for full backward compatibility)
  headDataUrl: string | null;
  upperDataUrl: string | null;
  lowerDataUrl: string | null;
  // Full PBR per-zone maps & SL/OpenSim Editing Skin parameters
  pbr?: {
    head: SkinPbrZoneMaps;
    upper: SkinPbrZoneMaps;
    lower: SkinPbrZoneMaps;
  };
  params?: Partial<SlSkinParams>;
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

interface ShapeSliderSpec {
  key: Exclude<keyof SlShapeParams, "sex">;
  label: string;
  minLabel: string;
  maxLabel: string;
}

const SHAPE_TABS: Array<{ id: ShapeTabId; label: string; sliders: ShapeSliderSpec[] }> = [
  {
    id: "body",
    label: "Body",
    sliders: [
      { key: "height", label: "Height · 身高", minLabel: "Short", maxLabel: "Tall" },
      { key: "bodyThickness", label: "Body Thickness · 体型", minLabel: "Body Thin", maxLabel: "Body Thick" },
      { key: "bodyFat", label: "Body Fat · 体脂", minLabel: "Less Body Fat", maxLabel: "More Body Fat" },
      { key: "hover", label: "Hover · 悬停高度", minLabel: "Lower", maxLabel: "Higher" },
    ],
  },
  {
    id: "head",
    label: "Head",
    sliders: [
      { key: "headSize", label: "Head Size · 头大小", minLabel: "Small Head", maxLabel: "Big Head" },
      { key: "headStretch", label: "Head Stretch · 头宽窄", minLabel: "Squash", maxLabel: "Stretch" },
      { key: "headShape", label: "Head Shape · 头型", minLabel: "Square", maxLabel: "Round" },
      { key: "eggHead", label: "Egg Head · 头顶弧度", minLabel: "Chin Heavy", maxLabel: "Forehead Heavy" },
      { key: "headLength", label: "Head Length · 头长度", minLabel: "Short", maxLabel: "Long" },
      { key: "faceShear", label: "Face Shear · 面部斜度", minLabel: "Shear Left", maxLabel: "Shear Right" },
      { key: "foreheadAngle", label: "Forehead Angle · 额头倾角", minLabel: "Sloped", maxLabel: "Vertical" },
      { key: "browSize", label: "Brow Size · 眉骨", minLabel: "Small", maxLabel: "Large" },
      { key: "upperCheeks", label: "Upper Cheeks · 上脸颊", minLabel: "Sunken", maxLabel: "Puffy" },
      { key: "lowerCheeks", label: "Lower Cheeks · 下脸颊", minLabel: "Sunken", maxLabel: "Chubby" },
      { key: "cheekbones", label: "Cheekbones · 颧骨", minLabel: "Low", maxLabel: "High" },
    ],
  },
  {
    id: "eyes",
    label: "Eyes",
    sliders: [
      { key: "eyeSize", label: "Eye Size · 眼大小", minLabel: "Small", maxLabel: "Large" },
      { key: "eyeOpening", label: "Eye Opening · 睁眼度", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "eyeSpacing", label: "Eye Spacing · 眼距", minLabel: "Close Set", maxLabel: "Wide Set" },
      { key: "outerEyeCorner", label: "Outer Eye Corner · 外眼角", minLabel: "Down", maxLabel: "Up" },
      { key: "innerEyeCorner", label: "Inner Eye Corner · 内眼角", minLabel: "Down", maxLabel: "Up" },
      { key: "eyeDepth", label: "Eye Depth · 眼窝深度", minLabel: "Deep", maxLabel: "Bulge" },
      { key: "upperEyelidFold", label: "Upper Eyelid Fold · 双眼皮", minLabel: "Low", maxLabel: "High" },
      { key: "eyeBags", label: "Eye Bags · 眼袋", minLabel: "Smooth", maxLabel: "Baggy" },
      { key: "eyelashLength", label: "Eyelash Length · 睫毛长度", minLabel: "Short", maxLabel: "Long" },
    ],
  },
  {
    id: "ears",
    label: "Ears",
    sliders: [
      { key: "bigEars", label: "Big Ears · 耳朵大小", minLabel: "Small", maxLabel: "Large" },
      { key: "earsOut", label: "Ears Out · 耳朵外扩", minLabel: "Flat", maxLabel: "Sticking Out" },
      { key: "attachedEarlobes", label: "Attached Earlobes · 耳垂", minLabel: "Unattached", maxLabel: "Attached" },
      { key: "pointyEars", label: "Pointy Ears · 精灵耳", minLabel: "Rounded", maxLabel: "Pointy" },
    ],
  },
  {
    id: "nose",
    label: "Nose",
    sliders: [
      { key: "noseSize", label: "Nose Size · 鼻子大小", minLabel: "Small", maxLabel: "Big" },
      { key: "noseWidth", label: "Nose Width · 鼻宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "nostrilWidth", label: "Nostril Width · 鼻翼宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "nostrilDivision", label: "Nostril Division · 鼻孔间距", minLabel: "Low", maxLabel: "High" },
      { key: "noseThickness", label: "Nose Thickness · 鼻梁厚度", minLabel: "Thin", maxLabel: "Bulbous" },
      { key: "upperBridge", label: "Upper Bridge · 上鼻梁", minLabel: "Low", maxLabel: "High" },
      { key: "lowerBridge", label: "Lower Bridge · 下鼻梁", minLabel: "Low", maxLabel: "High" },
      { key: "bridgeWidth", label: "Bridge Width · 鼻梁宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "noseTipAngle", label: "Nose Tip Angle · 鼻尖角度", minLabel: "Downturned", maxLabel: "Upturned" },
      { key: "noseTipShape", label: "Nose Tip Shape · 鼻尖形状", minLabel: "Pointy", maxLabel: "Bulbous" },
      { key: "crookedNose", label: "Crooked Nose · 鼻偏移", minLabel: "Left", maxLabel: "Right" },
    ],
  },
  {
    id: "mouth",
    label: "Mouth",
    sliders: [
      { key: "lipWidth", label: "Lip Width · 嘴宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "lipFullness", label: "Lip Fullness · 唇部饱满度", minLabel: "Flat", maxLabel: "Full" },
      { key: "lipThickness", label: "Lip Thickness · 唇厚", minLabel: "Thin", maxLabel: "Thick" },
      { key: "lipRatio", label: "Lip Ratio · 上下唇比例", minLabel: "More Upper", maxLabel: "More Lower" },
      { key: "mouthPosition", label: "Mouth Position · 嘴部高低", minLabel: "Low", maxLabel: "High" },
      { key: "mouthCorner", label: "Mouth Corner · 嘴角", minLabel: "Frown", maxLabel: "Smile" },
      { key: "shiftMouth", label: "Shift Mouth · 嘴偏移", minLabel: "Left", maxLabel: "Right" },
      { key: "lipCleftDepth", label: "Lip Cleft Depth · 人中深度", minLabel: "Shallow", maxLabel: "Deep" },
      { key: "lipCleft", label: "Lip Cleft · 人中宽度", minLabel: "Narrow", maxLabel: "Wide" },
    ],
  },
  {
    id: "chin",
    label: "Chin",
    sliders: [
      { key: "chinAngle", label: "Chin Angle · 下巴角度", minLabel: "Weak", maxLabel: "Strong" },
      { key: "jawShape", label: "Jaw Shape · 下颌形状", minLabel: "Pointy", maxLabel: "Square" },
      { key: "chinDepth", label: "Chin Depth · 下巴长度", minLabel: "Shallow", maxLabel: "Deep" },
      { key: "jawJut", label: "Jaw Jut · 下颌前后", minLabel: "Receded", maxLabel: "Jutting" },
      { key: "jawline", label: "Jawline · 下颌宽度", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "chinNeck", label: "Chin-Neck · 下巴脖子", minLabel: "Tight", maxLabel: "Soft" },
      { key: "doubleChin", label: "Double Chin · 双下巴", minLabel: "None", maxLabel: "Full" },
      { key: "chinCleft", label: "Chin Cleft · 下巴沟", minLabel: "None", maxLabel: "Deep" },
    ],
  },
  {
    id: "torso",
    label: "Torso",
    sliders: [
      { key: "torsoMuscles", label: "Torso Muscles · 躯干肌肉", minLabel: "Soft", maxLabel: "Muscular" },
      { key: "neckThickness", label: "Neck Thickness · 颈粗细", minLabel: "Thin", maxLabel: "Thick" },
      { key: "neckLength", label: "Neck Length · 颈长度", minLabel: "Short", maxLabel: "Long" },
      { key: "shoulderWidth", label: "Shoulders · 肩宽", minLabel: "Narrow", maxLabel: "Broad" },
      { key: "breastSize", label: "Breast Size · 胸围", minLabel: "Small", maxLabel: "Large" },
      { key: "breastBuoyancy", label: "Breast Buoyancy · 胸挺度", minLabel: "Low", maxLabel: "High" },
      { key: "breastCleavage", label: "Breast Cleavage · 胸距", minLabel: "Wide", maxLabel: "Close" },
      { key: "armLength", label: "Arm Length · 臂长", minLabel: "Short", maxLabel: "Long" },
      { key: "handSize", label: "Hand Size · 手大小", minLabel: "Small", maxLabel: "Large" },
      { key: "torsoLength", label: "Torso Length · 躯干长", minLabel: "Short", maxLabel: "Long" },
      { key: "waist", label: "Waist · 腰围", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "loveHandles", label: "Love Handles · 腰侧赘肉", minLabel: "None", maxLabel: "Full" },
      { key: "bellySize", label: "Belly Size · 腹部", minLabel: "Flat", maxLabel: "Round" },
    ],
  },
  {
    id: "legs",
    label: "Legs",
    sliders: [
      { key: "legMuscles", label: "Leg Muscles · 腿部肌肉", minLabel: "Soft", maxLabel: "Muscular" },
      { key: "legLength", label: "Leg Length · 腿长", minLabel: "Short", maxLabel: "Long" },
      { key: "hipWidth", label: "Hip Width · 臀宽", minLabel: "Narrow", maxLabel: "Wide" },
      { key: "hipLength", label: "Hip Length · 胯长", minLabel: "Short", maxLabel: "Long" },
      { key: "buttSize", label: "Butt Size · 臀部饱满", minLabel: "Flat", maxLabel: "Curvy" },
      { key: "saddleBags", label: "Saddle Bags · 大腿外侧", minLabel: "Slim", maxLabel: "Full" },
      { key: "kneeAngle", label: "Knee Angle · 膝盖角度", minLabel: "Knock Kneed", maxLabel: "Bow Legged" },
      { key: "footSize", label: "Foot Size · 脚大小", minLabel: "Small", maxLabel: "Large" },
    ],
  },
];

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

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatHeightMeters(heightParam: number): string {
  const meters = 1.45 + (Math.max(0, Math.min(100, heightParam)) / 100) * 0.72;
  const totalInches = meters * 39.3701;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches % 12);
  return `${meters.toFixed(2)} m / ${feet}'${inches}"`;
}

export interface SlAppearanceRigMetrics {
  rootScale: [number, number, number];
  hoverOffsetY: number;
  headScale: [number, number, number];
  neckScale: [number, number, number];
  chestScale: [number, number, number];
  pelvisScale: [number, number, number];
  armScaleY: number;
  legScaleY: number;
  handScale: number;
  footScale: number;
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

  const shoulder = range(shape.shoulderWidth, 0.85, 1.22) * sexShoulderBias + muscleFactor;
  const chestDepth = thick + norm(shape.breastSize) * (isMale ? 0.04 : 0.16) + norm(shape.bellySize) * 0.08;
  const torsoLen = range(shape.torsoLength, 0.88, 1.16);

  const hipWidth = range(shape.hipWidth, 0.85, 1.22) * sexHipBias + norm(shape.saddleBags) * 0.08;
  const hipDepth = range(shape.waist, 0.82, 1.22) + norm(shape.buttSize) * 0.12 + norm(shape.loveHandles) * 0.08;

  const hoverOffsetY = (norm(shape.hover) - 0.5) * 1.0; // -0.5m .. +0.5m

  return {
    rootScale: [thick, hScale, thick],
    hoverOffsetY,
    headScale: [headUniform * (2 - headStretch), headUniform * headStretch, headUniform * headLength],
    neckScale: [range(shape.neckThickness, 0.85, 1.22), range(shape.neckLength, 0.85, 1.2), range(shape.neckThickness, 0.85, 1.22)],
    chestScale: [shoulder, torsoLen, chestDepth],
    pelvisScale: [hipWidth, range(shape.hipLength, 0.88, 1.16), hipDepth],
    armScaleY: range(shape.armLength, 0.88, 1.16),
    legScaleY: range(shape.legLength, 0.86, 1.18) + legMuscleFactor * 0.2,
    handScale: range(shape.handSize, 0.82, 1.22),
    footScale: range(shape.footSize, 0.82, 1.24),
  };
}

export function SlShapeEditorPanel() {
  const [shape, setShape] = useState<SlShapeParams>(() => loadSavedSlShape());
  const [baselineShape] = useState<SlShapeParams>(() => loadSavedSlShape());
  const [shapeName, setShapeName] = useState("Default Shape");
  const [activeTab, setActiveTab] = useState<ShapeTabId>("body");
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const commitShape = (next: SlShapeParams) => {
    setShape(next);
    try {
      window.localStorage.setItem(SL_SHAPE_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SL_SHAPE_EVENT, { detail: next }));
    } catch {
      // ignore quota errors
    }
  };

  const handleSaveShape = () => {
    const safeName = shapeName.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-") || "avatar-shape";
    downloadJsonFile(`${safeName}.shape.json`, {
      format: "inrealm-sl-shape",
      version: 2,
      name: shapeName.trim() || "Default Shape",
      savedAt: new Date().toISOString(),
      params: shape,
    });
    setNotice(`已另存为 ${safeName}.shape.json`);
  };

  const handleImportShape = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; params?: Partial<SlShapeParams> };
      const nextParams = { ...DEFAULT_SL_SHAPE, ...(parsed.params ?? parsed) };
      commitShape(nextParams);
      if (parsed.name) setShapeName(parsed.name);
      setNotice(`已导入 Shape：${file.name}`);
    } catch {
      setNotice("无法解析 Shape 文件（请确认是 .shape.json）");
    }
  };

  const currentTabSpec = SHAPE_TABS.find((t) => t.id === activeTab) ?? SHAPE_TABS[0];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: 10,
        borderRadius: 10,
        background: "#262624",
        color: "#f1f5f9",
        border: "1px solid #4a4a45",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)",
      }}
    >
      {/* Header matching OpenSim / Firestorm Editing Shape */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: 14, color: "#ffffff", letterSpacing: "0.01em" }}>Editing Shape</strong>
          <div style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              style={{
                fontSize: 12,
                padding: "2px 9px",
                borderRadius: 5,
                border: shape.sex === "male" ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: shape.sex === "male" ? "#5d69a8" : "#363632",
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
              style={{
                fontSize: 12,
                padding: "2px 9px",
                borderRadius: 5,
                border: shape.sex !== "male" ? "1px solid #8ea1e1" : "1px solid #52524c",
                background: shape.sex !== "male" ? "#5d69a8" : "#363632",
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
          placeholder="Shape 名称"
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

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#cbd5e1" }}>
          <span>共 {SHAPE_TABS.reduce((acc, t) => acc + t.sliders.length, 0)} 项 OpenSim 参数</span>
          <strong style={{ color: "#ffffff" }}>Height: {formatHeightMeters(shape.height)}</strong>
        </div>
      </div>

      {/* 9 OpenSim / Firestorm Category Tabs */}
      <div
        style={{
          display: "flex",
          gap: 3,
          overflowX: "auto",
          whiteSpace: "nowrap",
          scrollbarWidth: "none",
          paddingBottom: 2,
          borderBottom: "1px solid #4a4a45",
        }}
      >
        {SHAPE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            style={{
              fontSize: 11,
              padding: "4px 9px",
              flexShrink: 0,
              borderRadius: "5px 5px 0 0",
              border: activeTab === tab.id ? "1px solid #8ea1e1" : "1px solid #4a4a45",
              borderBottom: "none",
              background: activeTab === tab.id ? "#5d69a8" : "#3a3a35",
              color: "#ffffff",
              fontWeight: activeTab === tab.id ? 700 : 500,
              cursor: "pointer",
            }}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active Category Sliders */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          maxHeight: 360,
          overflowY: "auto",
          padding: 8,
          borderRadius: 6,
          background: "#1e1e1c",
          border: "1px solid #3f3f3a",
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#e5d5c5", background: "#3c3733", padding: "4px 8px", borderRadius: 4 }}>
          ▾ {currentTabSpec.label} ({currentTabSpec.sliders.length})
        </div>

        {currentTabSpec.sliders.map((s) => {
          const val = Number(shape[s.key] ?? 50);
          return (
            <label key={s.key} style={{ display: "flex", flexDirection: "column", gap: 4, paddingBottom: 6, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#e2e8f0", fontWeight: 600 }}>
                <span>{s.label}</span>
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
                    padding: "2px 5px",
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

      {/* Bottom 3 Action Buttons matching OpenSim / Firestorm: Save As / Undo Changes / Import */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <button
          type="button"
          style={{
            fontSize: 11,
            padding: "6px 8px",
            borderRadius: 999,
            border: "1px solid #52524c",
            background: "#383834",
            color: "#ffffff",
            fontWeight: 600,
            cursor: "pointer",
          }}
          onClick={handleSaveShape}
        >
          Save As
        </button>
        <button
          type="button"
          style={{
            fontSize: 11,
            padding: "6px 8px",
            borderRadius: 999,
            border: "1px solid #52524c",
            background: "#383834",
            color: "#ffffff",
            fontWeight: 600,
            cursor: "pointer",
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
            fontSize: 11,
            padding: "6px 8px",
            borderRadius: 999,
            border: "1px solid #8ea1e1",
            background: "#5d69a8",
            color: "#ffffff",
            fontWeight: 700,
            cursor: "pointer",
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.shape.json"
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

type SkinZoneId = "head" | "upper" | "lower";
type SkinTabId = "color" | "face" | "makeup" | "pbr";
type SkinPbrChannel = keyof SkinPbrZoneMaps;

const SKIN_ZONES: Array<{ id: SkinZoneId; label: string; legacyKey: "headDataUrl" | "upperDataUrl" | "lowerDataUrl" }> = [
  { id: "head", label: "Head Tattoo", legacyKey: "headDataUrl" },
  { id: "upper", label: "Upper Tattoo", legacyKey: "upperDataUrl" },
  { id: "lower", label: "Lower Tattoo", legacyKey: "lowerDataUrl" },
];

const SKIN_PBR_CHANNELS: Array<{ key: SkinPbrChannel; label: string; hint: string }> = [
  { key: "albedoUrl", label: "Albedo / Base Color", hint: "漫反射肤色贴图" },
  { key: "normalUrl", label: "Normal Map", hint: "毛孔 / 肌肤法线贴图" },
  { key: "roughnessUrl", label: "Roughness Map", hint: "光泽 / 哑光粗糙度" },
  { key: "metallicUrl", label: "Metallic Map", hint: "高光 / 珠光金属度" },
  { key: "aoUrl", label: "AO Map", hint: "环境遮蔽阴影贴图" },
];

const SKIN_PARAM_TABS: Array<{
  id: Exclude<SkinTabId, "pbr">;
  label: string;
  sliders: Array<{ key: keyof SlSkinParams; label: string; minLabel: string; maxLabel: string }>;
}> = [
  {
    id: "color",
    label: "Skin Color",
    sliders: [
      { key: "pigment", label: "Pigment · 肤色深浅", minLabel: "Light", maxLabel: "Dark" },
      { key: "ruddiness", label: "Ruddiness · 红润度", minLabel: "Pale", maxLabel: "Ruddy" },
      { key: "rainbowColor", label: "Rainbow Color · 异色偏", minLabel: "None", maxLabel: "Wild" },
    ],
  },
  {
    id: "face",
    label: "Face Detail",
    sliders: [
      { key: "facialDefinition", label: "Facial Definition · 面部立体度", minLabel: "Less", maxLabel: "More" },
      { key: "freckles", label: "Freckles · 雀斑", minLabel: "Less", maxLabel: "More" },
      { key: "rosyComplexion", label: "Rosy Complexion · 气色红润", minLabel: "Less Rosy", maxLabel: "More Rosy" },
      { key: "lipPinkness", label: "Lip Pinkness · 唇色粉润", minLabel: "Darker", maxLabel: "Pinker" },
    ],
  },
  {
    id: "makeup",
    label: "Makeup",
    sliders: [
      { key: "lipstick", label: "Lipstick · 口红", minLabel: "No Lipstick", maxLabel: "More Lipstick" },
      { key: "lipstickColor", label: "Lipstick Color · 口红色调", minLabel: "Pink", maxLabel: "Black" },
      { key: "lipgloss", label: "Lipgloss · 唇彩光泽", minLabel: "No Lipgloss", maxLabel: "Glossy" },
      { key: "blush", label: "Blush · 腮红", minLabel: "No Blush", maxLabel: "More Blush" },
      { key: "blushColor", label: "Blush Color · 腮红色调", minLabel: "Pink", maxLabel: "Orange" },
      { key: "blushOpacity", label: "Blush Opacity · 腮红浓度", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "innerShadow", label: "Inner Shadow · 内眼影", minLabel: "No Eyeshadow", maxLabel: "More Eyeshadow" },
      { key: "innerShadowColor", label: "Inner Shadow Color", minLabel: "Light", maxLabel: "Dark" },
      { key: "innerShadowOpacity", label: "Inner Shadow Opacity", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "outerShadow", label: "Outer Shadow · 外眼影", minLabel: "No Eyeshadow", maxLabel: "More Eyeshadow" },
      { key: "outerShadowColor", label: "Outer Shadow Color", minLabel: "Light", maxLabel: "Dark" },
      { key: "outerShadowOpacity", label: "Outer Shadow Opacity", minLabel: "Clear", maxLabel: "Opaque" },
      { key: "eyeliner", label: "Eyeliner · 眼线", minLabel: "No Eyeliner", maxLabel: "Full Eyeliner" },
      { key: "eyelinerColor", label: "Eyeliner Color · 眼线颜色", minLabel: "Dark Green", maxLabel: "Black" },
      { key: "nailPolish", label: "Nail Polish · 指甲油", minLabel: "No Polish", maxLabel: "Painted Nails" },
      { key: "nailPolishColor", label: "Nail Polish Color", minLabel: "Pink", maxLabel: "Black" },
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

async function dataUrlToSkinFile(dataUrl: string, name: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error("Skin albedo must be an image.");
  return new File([blob], name, { type: blob.type });
}

function skinFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("无法读取 Skin 贴图。"));
    reader.onerror = () => reject(reader.error ?? new Error("无法读取 Skin 贴图。"));
    reader.readAsDataURL(file);
  });
}

export function SlSkinEditorPanel() {
  const [skin, setSkin] = useState<SlSkinSlots>(() => loadSavedSlSkin());
  const [baselineSkin] = useState<SlSkinSlots>(() => loadSavedSlSkin());
  const [skinName, setSkinName] = useState("Default Skin");
  const [activeZone, setActiveZone] = useState<SkinZoneId>("head");
  const [activeTab, setActiveTab] = useState<SkinTabId>("color");
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const pbr = ensurePbr(skin);
  const params: SlSkinParams = { ...DEFAULT_SL_SKIN_PARAMS, ...(skin.params ?? {}) };

  const commitSkin = (next: SlSkinSlots) => {
    setSkin(next);
    try {
      window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
    } catch {
      setNotice("贴图较大，当前会话已生效（浏览器本地缓存已满）");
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

  const handleSaveSkin = async () => {
    try {
      const safeName = skinName.trim().replace(/[^a-z0-9\\u4e00-\\u9fa5_-]+/gi, "-") || "avatar-skin";
      const zoneFiles = {} as Record<SlSkinZone, File>;
      for (const zone of SL_SKIN_ZONES) {
        const url = pbr[zone].albedoUrl ?? skin[`${zone}DataUrl` as "headDataUrl" | "upperDataUrl" | "lowerDataUrl"];
        if (!url) throw new Error(`请先为 ${zone.toUpperCase()} 分区指定 Albedo 贴图。`);
        zoneFiles[zone] = await dataUrlToSkinFile(url, `${zone}.png`);
      }
      const packageBlob = await createImSkinPackage(zoneFiles, {
        id: `skin-${Date.now().toString(36)}`,
        name: skinName.trim() || "Default Skin",
        width: 1024,
        height: 1024,
        createdAt: Date.now(),
      });
      const url = URL.createObjectURL(packageBlob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${safeName}.imskin`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`已导出 ${safeName}.imskin（SL Head / Upper / Lower UV）`);
    } catch (error) {
      setNotice(error instanceof Error ? `Skin 导出失败：${error.message}` : "Skin 导出失败。");
    }
  };

  const handleImportSkin = async (file: File) => {
    try {
      if (file.name.toLowerCase().endsWith(".imskin")) {
        const imported = await readImSkinPackage(file);
        const [head, upper, lower] = await Promise.all([
          skinFileToDataUrl(imported.textures.head),
          skinFileToDataUrl(imported.textures.upper),
          skinFileToDataUrl(imported.textures.lower),
        ]);
        const nextPbr = ensurePbr(skin);
        nextPbr.head = { ...nextPbr.head, albedoUrl: head };
        nextPbr.upper = { ...nextPbr.upper, albedoUrl: upper };
        nextPbr.lower = { ...nextPbr.lower, albedoUrl: lower };
        commitSkin({
          ...skin,
          pbr: nextPbr,
          headDataUrl: head,
          upperDataUrl: upper,
          lowerDataUrl: lower,
        });
        setSkinName(imported.manifest.name);
        setNotice(`已导入 SL Skin：${file.name}（Head / Upper / Lower）`);
        return;
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; slots?: Partial<SlSkinSlots> };
      const nextSlots: SlSkinSlots = {
        ...DEFAULT_SL_SKIN,
        ...(parsed.slots ?? parsed),
      };
      commitSkin(nextSlots);
      if (parsed.name) setSkinName(parsed.name);
      setNotice(`已导入旧版 Skin：${file.name}`);
    } catch (error) {
      setNotice(error instanceof Error ? `Skin 导入失败：${error.message}` : "无法解析 Skin 文件。");
    }
  };

  const activeParamTab = SKIN_PARAM_TABS.find((t) => t.id === activeTab);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {/* Header matching SL / OpenSim Editing Skin */}
      <div className="avatar-panel-meta" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 13, color: "#0f172a" }}>Editing Skin (PBR)</strong>
          <span style={{ fontSize: 10, color: "#0f766e", fontWeight: 700 }}>3-Zone PBR</span>
        </div>

        <input
          type="text"
          className="avatar-url-input"
          value={skinName}
          onChange={(e) => setSkinName(e.target.value)}
          placeholder="Skin 名称"
          style={{ width: "100%", fontSize: 12 }}
        />

        {/* Classic 3 Zone Squares: Head Tattoo / Upper Tattoo / Lower Tattoo */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
          {SKIN_ZONES.map((z) => {
            const thumb = pbr[z.id].albedoUrl;
            const selected = activeZone === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setActiveZone(z.id);
                  setActiveTab("pbr");
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  padding: 6,
                  borderRadius: 8,
                  border: selected ? "2px solid #0f766e" : "1px solid rgba(15, 23, 42, 0.16)",
                  background: selected ? "rgba(15, 118, 110, 0.08)" : "#ffffff",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    width: "100%",
                    aspectRatio: "1 / 1",
                    borderRadius: 6,
                    background: thumb ? `url(${thumb}) center/cover no-repeat` : "#d8b49a",
                    border: "1px solid rgba(15,23,42,0.12)",
                  }}
                />
                <span style={{ fontSize: 10, color: "#0f172a", fontWeight: 600 }}>{z.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5 Tabs: Skin Color / Face Detail / Makeup / Body Detail / PBR Maps */}
      <div
        style={{
          display: "flex",
          gap: 4,
          overflowX: "auto",
          whiteSpace: "nowrap",
          scrollbarWidth: "none",
          paddingBottom: 2,
        }}
      >
        {[
          { id: "color" as const, label: "Skin Color" },
          { id: "face" as const, label: "Face Detail" },
          { id: "makeup" as const, label: "Makeup" },
          { id: "pbr" as const, label: "PBR Maps" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={activeTab === tab.id ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "4px 8px", flexShrink: 0 }}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "pbr" ? (
        <div className="avatar-panel-meta" style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#0f172a" }}>
            {activeZone.toUpperCase()} · PBR 5 通道贴图
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, paddingBottom: 4, borderBottom: "1px solid rgba(15,23,42,0.08)" }}>
            <label style={{ fontSize: 10, color: "#0f172a", fontWeight: 600 }}>
              Roughness：{params.skinRoughness}
              <input
                type="range"
                min={0}
                max={100}
                value={params.skinRoughness}
                onChange={(e) => updateParam("skinRoughness", Number(e.target.value))}
                style={{ width: "100%", accentColor: "#0f766e" }}
              />
            </label>
            <label style={{ fontSize: 10, color: "#0f172a", fontWeight: 600 }}>
              Metallic：{params.skinMetallic}
              <input
                type="range"
                min={0}
                max={100}
                value={params.skinMetallic}
                onChange={(e) => updateParam("skinMetallic", Number(e.target.value))}
                style={{ width: "100%", accentColor: "#0f766e" }}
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
                    width: 34,
                    height: 34,
                    borderRadius: 6,
                    border: "1px solid rgba(15, 23, 42, 0.16)",
                    background: url ? `url(${url}) center/cover no-repeat` : "#e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 9,
                    color: "#64748b",
                    flexShrink: 0,
                  }}
                >
                  {url ? "" : "—"}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: "#0f172a" }}>{ch.label}</div>
                  <div style={{ fontSize: 10, color: "#475569" }}>{ch.hint}</div>
                </div>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 10, padding: "3px 8px" }}
                  onClick={() => slotInputRefs.current[refKey]?.click()}
                >
                  上传
                </button>
                {url && (
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 10, padding: "3px 6px" }}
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
      ) : (
        activeParamTab && (
          <div
            className="avatar-panel-meta"
            style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 340, overflowY: "auto" }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: "#0f172a", borderBottom: "1px solid rgba(15,23,42,0.1)", paddingBottom: 4 }}>
              {activeParamTab.label} ({activeParamTab.sliders.length})
            </div>
            {activeParamTab.sliders.map((s) => {
              const val = Number(params[s.key] ?? 0);
              return (
                <label key={s.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#0f172a", fontWeight: 600 }}>
                    <span>{s.label}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={val}
                      onChange={(e) => updateParam(s.key, Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                      style={{
                        width: 44,
                        fontSize: 11,
                        textAlign: "right",
                        padding: "1px 4px",
                        borderRadius: 4,
                        border: "1px solid rgba(15,23,42,0.2)",
                        background: "#ffffff",
                        color: "#0f172a",
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) => updateParam(s.key, Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#0f766e" }}
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#64748b" }}>
                    <span>{s.minLabel}</span>
                    <span>{s.maxLabel}</span>
                  </div>
                </label>
              );
            })}
          </div>
        )
      )}

      {/* Bottom 3 Action Buttons matching SL / OpenSim: Save As / Undo Changes / Import */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <button type="button" className="filter active" style={{ fontSize: 11 }} onClick={() => void handleSaveSkin()}>
          Save As
        </button>
        <button
          type="button"
          className="filter"
          style={{ fontSize: 11 }}
          onClick={() => {
            commitSkin({ ...baselineSkin });
            setNotice("已撤销本次 Skin 改动");
          }}
        >
          Undo Changes
        </button>
        <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => importRef.current?.click()}>
          Import
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".imskin,.json,.skin.json"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImportSkin(f);
            e.target.value = "";
          }}
        />
      </div>
      {notice && <div style={{ fontSize: 11, color: "#0f766e", fontWeight: 600 }}>{notice}</div>}
    </div>
  );
}
