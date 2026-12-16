import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
export interface VrmLiveFaceState {
  /** 0 = inactive (procedural idle), 1 = driven by preset expression clip */
  activeWeight: number;
  happy: number;
  aa: number;
  ou: number;
  blinkLeft: number;
  blinkRight: number;
  surprised: number;
  angry: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  mode: "idle" | "holding" | "frozen" | "locked" | "playing-clip";
}

export function createEmptyVrmLiveFaceState(): VrmLiveFaceState {
  return {
    activeWeight: 0,
    happy: 0,
    aa: 0,
    ou: 0,
    blinkLeft: 0,
    blinkRight: 0,
    surprised: 0,
    angry: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    mode: "idle",
  };
}

export function lerpVrmFaceState(
  current: VrmLiveFaceState,
  target: VrmLiveFaceState,
  alpha: number,
): void {
  const t = Math.max(0, Math.min(1, alpha));
  current.activeWeight += (target.activeWeight - current.activeWeight) * t;
  current.happy += (target.happy - current.happy) * t;
  current.aa += (target.aa - current.aa) * t;
  current.ou += (target.ou - current.ou) * t;
  current.blinkLeft += (target.blinkLeft - current.blinkLeft) * t;
  current.blinkRight += (target.blinkRight - current.blinkRight) * t;
  current.surprised += (target.surprised - current.surprised) * t;
  current.angry += (target.angry - current.angry) * t;
  current.headPitch += (target.headPitch - current.headPitch) * t;
  current.headYaw += (target.headYaw - current.headYaw) * t;
  current.headRoll += (target.headRoll - current.headRoll) * t;
  current.mode = target.mode;
}


export type ExpressionPackCategory = "cute" | "social" | "meme" | "stage" | "custom";

export interface ExpressionPackKeyframe {
  /** Normalized time in [0, 1] */
  t: number;
  happy: number;
  aa: number;
  ou: number;
  blinkLeft: number;
  blinkRight: number;
  surprised: number;
  angry: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
}

export interface ExpressionPackItem {
  id: string;
  name: string;
  emoji: string;
  category: ExpressionPackCategory;
  description: string;
  durationSec: number;
  loop: boolean;
  tags: string[];
  /** Synchronized VRM base expression preset */
  expressionPreset: AvatarExpressionPreset;
  /** Synchronized body animation gesture played alongside this expression pack */
  gesture: AvatarGesturePreset;
  keyframes: ExpressionPackKeyframe[];
  isCustom?: boolean;
  createdAt?: string;
}

export interface ExpressionPackMatch {
  item: ExpressionPackItem;
  confidence: number; // 0..100
}

export const EXPRESSION_PACK_CATEGORIES: Array<{ id: ExpressionPackCategory | "all"; label: string }> = [
  { id: "all", label: "全部" },
  { id: "cute", label: "萌系" },
  { id: "social", label: "社交" },
  { id: "meme", label: "搞怪" },
  { id: "stage", label: "拍照" },
  { id: "custom", label: "我的" },
];

const CUSTOM_PACKS_STORAGE_KEY = "world_expression_pack_library_v1";
const LEGACY_MIMIC_CLIPS_KEY = "world_custom_mimic_clips_v1";

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function kf(
  t: number,
  partial: Partial<Omit<ExpressionPackKeyframe, "t">>,
): ExpressionPackKeyframe {
  return {
    t,
    happy: partial.happy ?? 0,
    aa: partial.aa ?? 0,
    ou: partial.ou ?? 0,
    blinkLeft: partial.blinkLeft ?? 0,
    blinkRight: partial.blinkRight ?? 0,
    surprised: partial.surprised ?? 0,
    angry: partial.angry ?? 0,
    headPitch: partial.headPitch ?? 0,
    headYaw: partial.headYaw ?? 0,
    headRoll: partial.headRoll ?? 0,
  };
}

export const BUILTIN_EXPRESSION_PACKS: ExpressionPackItem[] = [
  {
    id: "cute-wink",
    expressionPreset: "happy",
    gesture: "wave",
    name: "元气 Wink",
    emoji: "😉",
    category: "cute",
    description: "左眼俏皮眨眼搭配甜美歪头微笑",
    durationSec: 2.2,
    loop: false,
    tags: ["wink", "可爱", "眨眼", "自拍"],
    keyframes: [
      kf(0, { happy: 0.2 }),
      kf(0.25, { happy: 0.92, blinkLeft: 0.96, blinkRight: 0.04, headRoll: -0.16, headYaw: 0.14 }),
      kf(0.75, { happy: 0.95, blinkLeft: 0.94, blinkRight: 0.04, headRoll: -0.18, headYaw: 0.16 }),
      kf(1, { happy: 0.35, blinkLeft: 0, blinkRight: 0, headRoll: 0, headYaw: 0 }),
    ],
  },
  {
    id: "cute-shy",
    expressionPreset: "relaxed",
    gesture: "shy",
    name: "害羞微笑",
    emoji: "😊",
    category: "cute",
    description: "微低头浅笑并轻眨双眼",
    durationSec: 2.6,
    loop: true,
    tags: ["害羞", "微笑", "温柔"],
    keyframes: [
      kf(0, { happy: 0.45, headPitch: 0.08 }),
      kf(0.4, { happy: 0.85, blinkLeft: 0.25, blinkRight: 0.25, headPitch: 0.16, headRoll: 0.1 }),
      kf(0.7, { happy: 0.82, blinkLeft: 0.78, blinkRight: 0.78, headPitch: 0.14, headRoll: 0.08 }),
      kf(1, { happy: 0.45, headPitch: 0.08 }),
    ],
  },
  {
    id: "cute-pout",
    expressionPreset: "angry",
    gesture: "pout",
    name: "傲娇鼓腮",
    emoji: "😤",
    category: "cute",
    description: "轻皱眉嘟嘴扭头表达小脾气",
    durationSec: 2.4,
    loop: false,
    tags: ["傲娇", "嘟嘴", "生气"],
    keyframes: [
      kf(0, { angry: 0.15, ou: 0.2 }),
      kf(0.25, { angry: 0.68, ou: 0.85, headYaw: -0.26, headRoll: -0.1, headPitch: -0.05 }),
      kf(0.8, { angry: 0.65, ou: 0.8, headYaw: -0.24, headRoll: -0.08 }),
      kf(1, { angry: 0.1, ou: 0.15, headYaw: 0, headRoll: 0 }),
    ],
  },
  {
    id: "cute-plead",
    expressionPreset: "sad",
    gesture: "shy",
    name: "委屈巴巴",
    emoji: "🥺",
    category: "cute",
    description: "微抬头睁大眼睛配轻微嘟嘴",
    durationSec: 2.6,
    loop: true,
    tags: ["委屈", "求求", "萌"],
    keyframes: [
      kf(0, { surprised: 0.45, ou: 0.42, headPitch: 0.12 }),
      kf(0.5, { surprised: 0.65, ou: 0.58, headPitch: 0.18, headRoll: 0.12 }),
      kf(0.75, { surprised: 0.6, ou: 0.55, blinkLeft: 0.85, blinkRight: 0.85, headPitch: 0.16, headRoll: 0.1 }),
      kf(1, { surprised: 0.45, ou: 0.42, headPitch: 0.12 }),
    ],
  },
  {
    id: "social-laugh",
    expressionPreset: "happy",
    gesture: "laugh",
    name: "开心大笑",
    emoji: "😆",
    category: "social",
    description: "元气大笑张嘴并开心地仰头",
    durationSec: 2.4,
    loop: true,
    tags: ["大笑", "开心", "聊天"],
    keyframes: [
      kf(0, { happy: 0.75, aa: 0.3 }),
      kf(0.3, { happy: 1.0, aa: 0.82, blinkLeft: 0.65, blinkRight: 0.65, headPitch: -0.14 }),
      kf(0.65, { happy: 0.96, aa: 0.55, blinkLeft: 0.55, blinkRight: 0.55, headPitch: -0.08, headRoll: 0.08 }),
      kf(1, { happy: 0.75, aa: 0.3 }),
    ],
  },
  {
    id: "social-nod",
    expressionPreset: "relaxed",
    gesture: "bow",
    name: "温柔点头",
    emoji: "🙂",
    category: "social",
    description: "友善微笑并自然点头回应",
    durationSec: 2.0,
    loop: true,
    tags: ["点头", "同意", "礼貌"],
    keyframes: [
      kf(0, { happy: 0.55, headPitch: -0.02 }),
      kf(0.3, { happy: 0.68, headPitch: 0.22 }),
      kf(0.6, { happy: 0.62, headPitch: -0.02 }),
      kf(0.82, { happy: 0.65, headPitch: 0.18 }),
      kf(1, { happy: 0.55, headPitch: -0.02 }),
    ],
  },
  {
    id: "social-tilt",
    expressionPreset: "surprised",
    gesture: "idle",
    name: "疑惑歪头",
    emoji: "🤨",
    category: "social",
    description: "好奇歪头加上微张口确认",
    durationSec: 2.2,
    loop: false,
    tags: ["疑惑", "歪头", "问号"],
    keyframes: [
      kf(0, { surprised: 0.1 }),
      kf(0.3, { surprised: 0.48, ou: 0.24, headRoll: 0.28, headYaw: 0.12 }),
      kf(0.8, { surprised: 0.45, ou: 0.22, headRoll: 0.28, headYaw: 0.12 }),
      kf(1, { surprised: 0.1, ou: 0, headRoll: 0, headYaw: 0 }),
    ],
  },
  {
    id: "social-yawn",
    expressionPreset: "relaxed",
    gesture: "idle",
    name: "困困打哈欠",
    emoji: "🥱",
    category: "social",
    description: "眯眼打哈欠然后慢悠悠回神",
    durationSec: 3.0,
    loop: false,
    tags: ["困", "哈欠", "晚安"],
    keyframes: [
      kf(0, { blinkLeft: 0.2, blinkRight: 0.2 }),
      kf(0.35, { aa: 0.88, ou: 0.35, blinkLeft: 0.85, blinkRight: 0.85, headPitch: -0.18 }),
      kf(0.7, { aa: 0.72, blinkLeft: 0.92, blinkRight: 0.92, headPitch: -0.14, headRoll: 0.08 }),
      kf(1, { aa: 0.05, blinkLeft: 0.1, blinkRight: 0.1, headPitch: 0, headRoll: 0 }),
    ],
  },
  {
    id: "meme-shock",
    expressionPreset: "surprised",
    gesture: "shock",
    name: "石化震惊",
    emoji: "😱",
    category: "meme",
    description: "瞪大双眼张大嘴并瞬间后仰",
    durationSec: 2.4,
    loop: false,
    tags: ["震惊", "吃瓜", "表情包"],
    keyframes: [
      kf(0, { surprised: 0.1 }),
      kf(0.18, { surprised: 1.0, aa: 0.9, ou: 0.3, headPitch: -0.22 }),
      kf(0.82, { surprised: 0.98, aa: 0.85, ou: 0.25, headPitch: -0.2 }),
      kf(1, { surprised: 0.2, aa: 0.1, headPitch: 0 }),
    ],
  },
  {
    id: "meme-smug",
    expressionPreset: "happy",
    gesture: "wave",
    name: "邪魅一笑",
    emoji: "😎",
    category: "meme",
    description: "微抬下巴歪头自信微笑",
    durationSec: 2.4,
    loop: false,
    tags: ["帅气", "自信", "酷"],
    keyframes: [
      kf(0, { happy: 0.2 }),
      kf(0.3, { happy: 0.72, blinkLeft: 0.35, blinkRight: 0.18, headPitch: -0.14, headYaw: -0.2, headRoll: 0.12 }),
      kf(0.8, { happy: 0.74, blinkLeft: 0.35, blinkRight: 0.18, headPitch: -0.14, headYaw: -0.2, headRoll: 0.12 }),
      kf(1, { happy: 0.25, headPitch: 0, headYaw: 0, headRoll: 0 }),
    ],
  },
  {
    id: "stage-star",
    expressionPreset: "happy",
    gesture: "cheer",
    name: "星星眼惊喜",
    emoji: "🤩",
    category: "stage",
    description: "灿烂笑容配惊喜睁眼，拍照打卡首选",
    durationSec: 2.5,
    loop: true,
    tags: ["拍照", "惊喜", "闪亮"],
    keyframes: [
      kf(0, { happy: 0.7, surprised: 0.55 }),
      kf(0.4, { happy: 1.0, surprised: 0.75, aa: 0.35, headRoll: -0.14, headPitch: -0.08 }),
      kf(0.75, { happy: 0.96, surprised: 0.7, aa: 0.28, headRoll: 0.1, headPitch: -0.06 }),
      kf(1, { happy: 0.7, surprised: 0.55 }),
    ],
  },
  {
    id: "stage-party",
    expressionPreset: "happy",
    gesture: "dance",
    name: "狂喜庆祝",
    emoji: "🥳",
    category: "stage",
    description: "欢呼开口笑加左右节拍摇摆",
    durationSec: 2.2,
    loop: true,
    tags: ["庆祝", "派对", "演出"],
    keyframes: [
      kf(0, { happy: 0.85, aa: 0.45, headRoll: -0.18 }),
      kf(0.25, { happy: 1.0, aa: 0.78, headRoll: 0.18, headPitch: -0.1 }),
      kf(0.5, { happy: 0.92, aa: 0.52, blinkLeft: 0.8, blinkRight: 0.8, headRoll: -0.18 }),
      kf(0.75, { happy: 1.0, aa: 0.8, headRoll: 0.18, headPitch: -0.1 }),
      kf(1, { happy: 0.85, aa: 0.45, headRoll: -0.18 }),
    ],
  },
];

/**
 * Samples an ExpressionPackItem at elapsedSec (seconds since playback started)
 * with smoothstep interpolation between keyframes.
 */
export function sampleExpressionPackFrame(
  item: ExpressionPackItem,
  elapsedSec: number,
  loopOverride?: boolean,
): VrmLiveFaceState {
  const frames = item.keyframes;
  if (frames.length === 0) {
    return {
      activeWeight: 1,
      happy: 0,
      aa: 0,
      ou: 0,
      blinkLeft: 0,
      blinkRight: 0,
      surprised: 0,
      angry: 0,
      headPitch: 0,
      headYaw: 0,
      headRoll: 0,
      mode: "playing-clip",
    };
  }
  if (frames.length === 1) {
    const f = frames[0]!;
    return {
      activeWeight: 1,
      happy: f.happy,
      aa: f.aa,
      ou: f.ou,
      blinkLeft: f.blinkLeft,
      blinkRight: f.blinkRight,
      surprised: f.surprised,
      angry: f.angry,
      headPitch: f.headPitch,
      headYaw: f.headYaw,
      headRoll: f.headRoll,
      mode: "playing-clip",
    };
  }

  const dur = Math.max(0.2, item.durationSec);
  const shouldLoop = loopOverride ?? item.loop;
  const rawProgress = elapsedSec / dur;
  const normT = shouldLoop ? ((rawProgress % 1) + 1) % 1 : clamp01(rawProgress);

  let a = frames[0]!;
  let b = frames[frames.length - 1]!;
  for (let i = 0; i < frames.length - 1; i++) {
    const cur = frames[i]!;
    const nxt = frames[i + 1]!;
    if (normT >= cur.t && normT <= nxt.t) {
      a = cur;
      b = nxt;
      break;
    }
  }

  const span = Math.max(1e-5, b.t - a.t);
  const alpha = smoothstep01((normT - a.t) / span);

  return {
    activeWeight: 1,
    happy: clamp01(lerp(a.happy, b.happy, alpha)),
    aa: clamp01(lerp(a.aa, b.aa, alpha)),
    ou: clamp01(lerp(a.ou, b.ou, alpha)),
    blinkLeft: clamp01(lerp(a.blinkLeft, b.blinkLeft, alpha)),
    blinkRight: clamp01(lerp(a.blinkRight, b.blinkRight, alpha)),
    surprised: clamp01(lerp(a.surprised, b.surprised, alpha)),
    angry: clamp01(lerp(a.angry, b.angry, alpha)),
    headPitch: lerp(a.headPitch, b.headPitch, alpha),
    headYaw: lerp(a.headYaw, b.headYaw, alpha),
    headRoll: lerp(a.headRoll, b.headRoll, alpha),
    mode: "playing-clip",
  };
}

/**
 * Computes the representative peak frame of a pack item (used for camera matching and freeze-for-photo).
 */
export function getExpressionPackPeakFrame(item: ExpressionPackItem): VrmLiveFaceState {
  if (item.keyframes.length === 0) return sampleExpressionPackFrame(item, 0);
  // Pick keyframe with highest overall expression energy
  let best = item.keyframes[0]!;
  let bestEnergy = -1;
  for (const f of item.keyframes) {
    const energy =
      f.happy +
      f.aa +
      f.ou +
      f.surprised +
      f.angry +
      Math.abs(f.blinkLeft - f.blinkRight) * 1.4 +
      (Math.abs(f.headRoll) + Math.abs(f.headYaw) + Math.abs(f.headPitch)) * 0.6;
    if (energy > bestEnergy) {
      bestEnergy = energy;
      best = f;
    }
  }
  return {
    activeWeight: 1,
    happy: best.happy,
    aa: best.aa,
    ou: best.ou,
    blinkLeft: best.blinkLeft,
    blinkRight: best.blinkRight,
    surprised: best.surprised,
    angry: best.angry,
    headPitch: best.headPitch,
    headYaw: best.headYaw,
    headRoll: best.headRoll,
    mode: "frozen",
  };
}

/**
 * Matches a live camera VrmLiveFaceState against the Expression Pack Library
 * so the camera capture UI can surface the closest matching expression sticker in real time.
 */
export function matchFaceStateToExpressionPack(
  face: VrmLiveFaceState,
  packs: ExpressionPackItem[] = BUILTIN_EXPRESSION_PACKS,
): ExpressionPackMatch | null {
  if (packs.length === 0 || face.activeWeight < 0.1) return null;

  let bestItem: ExpressionPackItem | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const item of packs) {
    const peak = getExpressionPackPeakFrame(item);
    const winkDiff = Math.abs((face.blinkLeft - face.blinkRight) - (peak.blinkLeft - peak.blinkRight));
    const dist =
      Math.abs(face.happy - peak.happy) * 1.35 +
      Math.abs(face.aa - peak.aa) * 1.15 +
      Math.abs(face.ou - peak.ou) * 1.1 +
      Math.abs(face.surprised - peak.surprised) * 1.35 +
      Math.abs(face.angry - peak.angry) * 1.25 +
      winkDiff * 1.4 +
      Math.abs(face.headRoll - peak.headRoll) * 0.65 +
      Math.abs(face.headYaw - peak.headYaw) * 0.45 +
      Math.abs(face.headPitch - peak.headPitch) * 0.45;

    if (dist < bestDist) {
      bestDist = dist;
      bestItem = item;
    }
  }

  if (!bestItem) return null;
  // Convert weighted L1 distance (typically 0..4) into a 0..100 confidence score
  const confidence = Math.round(Math.max(12, Math.min(99, 100 - bestDist * 26)));
  return { item: bestItem, confidence };
}

/**
 * Captures a single live/frozen camera face state into a reusable custom ExpressionPackItem.
 */
export function captureFaceStateAsExpressionPack(
  face: VrmLiveFaceState,
  name: string,
  emoji = "📸",
): ExpressionPackItem {
  const cleanName = name.trim() || "我的定格表情";
  const pose = {
    happy: clamp01(face.happy),
    aa: clamp01(face.aa),
    ou: clamp01(face.ou),
    blinkLeft: clamp01(face.blinkLeft),
    blinkRight: clamp01(face.blinkRight),
    surprised: clamp01(face.surprised),
    angry: clamp01(face.angry),
    headPitch: face.headPitch,
    headYaw: face.headYaw,
    headRoll: face.headRoll,
  };
  return {
    id: `custom-snap-${Date.now()}`,
    name: cleanName,
    emoji,
    category: "custom",
    description: "由摄像机面捕定格保存的专属表情",
    durationSec: 2.2,
    loop: false,
    tags: ["自定义", "摄像机定格"],
    expressionPreset: face.angry > 0.45 ? "angry" : face.surprised > 0.45 ? "surprised" : face.happy > 0.35 ? "happy" : "relaxed",
    gesture: face.surprised > 0.55 ? "shock" : face.happy > 0.5 ? "cheer" : "wave",
    isCustom: true,
    createdAt: new Date().toISOString(),
    keyframes: [
      kf(0, { ...pose, happy: pose.happy * 0.35, aa: pose.aa * 0.35 }),
      kf(0.2, pose),
      kf(0.82, pose),
      kf(1, { happy: 0, aa: 0, ou: 0, blinkLeft: 0, blinkRight: 0, surprised: 0, angry: 0 }),
    ],
  };
}

interface LegacyMimicClip {
  id: string;
  name: string;
  durationSec: number;
  frames: Array<{
    happy: number;
    aa: number;
    blinkLeft: number;
    blinkRight: number;
    surprised: number;
    headPitch: number;
    headYaw: number;
    headRoll: number;
  }>;
}

export function convertLegacyClipToExpressionPack(clip: LegacyMimicClip): ExpressionPackItem {
  const frames = clip.frames.length > 0 ? clip.frames : [{
    happy: 0.6,
    aa: 0,
    blinkLeft: 0,
    blinkRight: 0,
    surprised: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
  }];
  const maxIdx = Math.max(1, frames.length - 1);
  return {
    id: clip.id,
    name: clip.name,
    emoji: "🎬",
    category: "custom",
    description: "3 秒摄像机录制专属动态表情包",
    durationSec: Math.max(0.5, clip.durationSec || 3),
    loop: false,
    tags: ["录制", "自定义", "动态"],
    expressionPreset: "happy",
    gesture: "wave",
    isCustom: true,
    keyframes: frames.map((f, idx) =>
      kf(frames.length === 1 ? 0 : idx / maxIdx, {
        happy: f.happy,
        aa: f.aa,
        ou: 0,
        blinkLeft: f.blinkLeft,
        blinkRight: f.blinkRight,
        surprised: f.surprised,
        angry: 0,
        headPitch: f.headPitch,
        headYaw: f.headYaw,
        headRoll: f.headRoll,
      }),
    ),
  };
}

export function loadCustomExpressionPacks(): ExpressionPackItem[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_PACKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExpressionPackItem[];
      if (Array.isArray(parsed)) return parsed;
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_MIMIC_CLIPS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as LegacyMimicClip[];
      if (Array.isArray(legacy) && legacy.length > 0) {
        const migrated = legacy.map(convertLegacyClipToExpressionPack);
        window.localStorage.setItem(CUSTOM_PACKS_STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function saveCustomExpressionPacks(packs: ExpressionPackItem[]): void {
  try {
    window.localStorage.setItem(CUSTOM_PACKS_STORAGE_KEY, JSON.stringify(packs.slice(0, 16)));
  } catch {
    // ignore storage quota errors
  }
}
