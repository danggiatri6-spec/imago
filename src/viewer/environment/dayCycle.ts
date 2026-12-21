import type { EnvironmentSettings } from "./environmentConfig";

export type EnvironmentKeyframe = {
  id: string;
  minute: number;
  label: string;
  settings: Partial<EnvironmentSettings>;
};

export type EepEnvironmentAsset = {
  format: "imago-eep";
  version: 1;
  name: string;
  createdAt: string;
  sky: Partial<EnvironmentSettings>;
  water: Pick<EnvironmentSettings, "waterMode" | "waveHeight" | "waveSpeed" | "waterLevelY" | "waterOpacity" | "waterReflectivity">;
  dayCycle: EnvironmentKeyframe[];
};

export const DEFAULT_DAY_CYCLE: EnvironmentKeyframe[] = [
  { id: "dawn", minute: 360, label: "黎明", settings: { sunElevation: 2, sunAzimuth: 70, sunIntensity: 1.2, ambientIntensity: 0.55, sunColor: "#ffb58b", cloudDensity: 0.35, starDensity: 0.25, sunEnabled: true, moonEnabled: false, mood: "sunset" } },
  { id: "morning", minute: 540, label: "上午", settings: { sunElevation: 28, sunAzimuth: 115, sunIntensity: 1.9, ambientIntensity: 0.8, sunColor: "#fff0d8", cloudDensity: 0.4, starDensity: 0.08, sunEnabled: true, moonEnabled: false, mood: "sunny" } },
  { id: "noon", minute: 720, label: "正午", settings: { sunElevation: 68, sunAzimuth: 180, sunIntensity: 2.45, ambientIntensity: 0.95, sunColor: "#ffffff", cloudDensity: 0.3, starDensity: 0, sunEnabled: true, moonEnabled: false, mood: "sunny" } },
  { id: "golden-hour", minute: 1020, label: "黄金时刻", settings: { sunElevation: 12, sunAzimuth: 250, sunIntensity: 2.0, ambientIntensity: 0.68, sunColor: "#ffb36b", cloudDensity: 0.48, starDensity: 0.25, sunEnabled: true, moonEnabled: false, mood: "sunset" } },
  { id: "night", minute: 1200, label: "夜晚", settings: { sunElevation: -8, sunAzimuth: 290, sunIntensity: 0.8, ambientIntensity: 0.55, sunColor: "#9bbdff", cloudDensity: 0.24, starDensity: 0.98, sunEnabled: false, moonEnabled: true, moonElevation: 28, mood: "moonlit" } },
];

const NUMERIC_KEYS = [
  "sunElevation", "sunAzimuth", "sunIntensity", "ambientIntensity", "cloudDensity",
  "cloudSpeed", "starDensity", "moonElevation", "moonAzimuth", "moonPhase",
  "moonSize", "moonIntensity", "sunSize", "waveHeight", "waveSpeed", "waterLevelY",
  "waterOpacity", "waterReflectivity",
] as const;

function interpolateHexColor(a: string, b: string, t: number): string | null {
  const normalize = (value: string) => {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if (!match) return null;
    const hex = match[1].length === 3 ? match[1].split("").map((char) => char + char).join("") : match[1];
    return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  };
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return null;
  const channels = left.map((value, index) => Math.round(value + (right[index] - value) * t));
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function wrapMinute(minute: number): number {
  return ((minute % 1440) + 1440) % 1440;
}

export function validateDayCycle(input: unknown): EnvironmentKeyframe[] {
  if (!Array.isArray(input) || input.length < 2 || input.length > 96) {
    throw new Error("Day Cycle 必须包含 2–96 个关键帧");
  }
  const ids = new Set<string>();
  const frames = input.map((raw, index) => {
    if (!raw || typeof raw !== "object") throw new Error(`第 ${index + 1} 个关键帧格式无效`);
    const item = raw as Partial<EnvironmentKeyframe>;
    if (typeof item.id !== "string" || !item.id || ids.has(item.id)) throw new Error("关键帧 ID 缺失或重复");
    if (typeof item.minute !== "number" || !Number.isFinite(item.minute)) throw new Error("关键帧时间无效");
    if (!item.settings || typeof item.settings !== "object" || Array.isArray(item.settings)) throw new Error("关键帧环境参数无效");
    ids.add(item.id);
    return { id: item.id, minute: Math.round(wrapMinute(item.minute)), label: typeof item.label === "string" ? item.label.slice(0, 48) : `关键帧 ${index + 1}`, settings: item.settings };
  });
  frames.sort((a, b) => a.minute - b.minute);
  if (frames.some((frame, index) => index > 0 && frame.minute === frames[index - 1].minute)) {
    throw new Error("两个关键帧不能设置在同一时刻");
  }
  return frames;
}

export function interpolateDayCycle(framesInput: EnvironmentKeyframe[], minuteInput: number): Partial<EnvironmentSettings> {
  const frames = validateDayCycle(framesInput);
  const minute = wrapMinute(minuteInput);
  let left = frames[frames.length - 1];
  let right = frames[0];
  let leftMinute = left.minute - 1440;
  let rightMinute = right.minute;
  for (let i = 0; i < frames.length; i += 1) {
    const current = frames[i];
    if (current.minute <= minute) {
      left = current;
      leftMinute = current.minute;
      right = frames[(i + 1) % frames.length];
      rightMinute = right.minute + (i === frames.length - 1 ? 1440 : 0);
    }
  }
  const sampleMinute = minute < leftMinute ? minute + 1440 : minute;
  const span = Math.max(1, rightMinute - leftMinute);
  const t = Math.max(0, Math.min(1, (sampleMinute - leftMinute) / span));
  const result: Record<string, unknown> = {};
  const leftSettings = left.settings as Record<string, unknown>;
  const rightSettings = right.settings as Record<string, unknown>;
  for (const key of new Set([...Object.keys(leftSettings), ...Object.keys(rightSettings)])) {
    const a = leftSettings[key];
    const b = rightSettings[key];
    if (typeof a === "number" && typeof b === "number" && (NUMERIC_KEYS as readonly string[]).includes(key)) {
      let delta = b - a;
      if (key === "sunAzimuth" || key === "moonAzimuth") {
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
      }
      result[key] = key === "sunAzimuth" || key === "moonAzimuth" ? ((a + delta * t) % 360 + 360) % 360 : a + delta * t;
    } else if (typeof a === "string" && typeof b === "string") {
      result[key] = interpolateHexColor(a, b, t) ?? (t < 0.5 ? a : b);
    } else {
      result[key] = t < 0.5 ? (a ?? b) : (b ?? a);
    }
  }
  return result as Partial<EnvironmentSettings>;
}

export function createEepAsset(name: string, settings: Partial<EnvironmentSettings>, dayCycle: EnvironmentKeyframe[]): EepEnvironmentAsset {
  const sky = { ...settings };
  delete sky.waterMode;
  delete sky.waveHeight;
  delete sky.waveSpeed;
  delete sky.waterLevelY;
  delete sky.waterOpacity;
  delete sky.waterReflectivity;
  return {
    format: "imago-eep",
    version: 1,
    name: name.trim() || "未命名 EEP 环境",
    createdAt: new Date().toISOString(),
    sky,
    water: {
      waterMode: settings.waterMode ?? "ocean",
      waveHeight: settings.waveHeight ?? 0.42,
      waveSpeed: settings.waveSpeed ?? 1,
      waterLevelY: settings.waterLevelY ?? -0.22,
      waterOpacity: settings.waterOpacity ?? 0.88,
      waterReflectivity: settings.waterReflectivity ?? 0.95,
    },
    dayCycle: validateDayCycle(dayCycle),
  };
}

export function parseEepAsset(value: unknown): EepEnvironmentAsset {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("不是有效的 EEP 环境文件");
  const asset = value as Partial<EepEnvironmentAsset>;
  const isObject = (item: unknown): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item);
  if (asset.format !== "imago-eep" || asset.version !== 1 || !isObject(asset.sky) || !isObject(asset.water)) {
    throw new Error("不支持的 EEP 文件格式或版本");
  }
  return {
    format: "imago-eep",
    version: 1,
    name: typeof asset.name === "string" ? asset.name.slice(0, 80) : "导入的 EEP",
    createdAt: typeof asset.createdAt === "string" ? asset.createdAt : new Date().toISOString(),
    sky: asset.sky,
    water: asset.water,
    dayCycle: validateDayCycle(asset.dayCycle),
  };
}


/**
 * Resolve the effective shared environment for a location.
 * The backend stores an empty JSON object when a Parcel has no override;
 * that must inherit the Region environment rather than shadow it.
 */
export function resolveSharedEnvironment(
  parcelEnvironment: unknown,
  regionEnvironment: EepEnvironmentAsset | null,
): EepEnvironmentAsset | null {
  if (parcelEnvironment && typeof parcelEnvironment === "object" && !Array.isArray(parcelEnvironment)) {
    const candidate = parcelEnvironment as Partial<EepEnvironmentAsset>;
    if (candidate.format === "imago-eep" && candidate.version === 1) {
      try {
        return parseEepAsset(parcelEnvironment);
      } catch {
        // An invalid Parcel override must not hide a valid Region environment.
      }
    }
  }
  return regionEnvironment;
}
