export type QualityPreset = "low" | "medium" | "high";
export type ReducedMotionPreference = "system" | "on" | "off";

export interface ViewerQualitySettings {
  preset: QualityPreset;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  fog: boolean;
  postProcessing: boolean;
  maxPointLights: number;
  anisotropy: number;
  lodDistanceScale: number;
  drawDistance: number;
  reducedMotion: boolean;
}

const STORAGE_KEY = "world_viewer_quality_v1";
const REDUCED_MOTION_KEY = "world_viewer_reduced_motion_v1";

export const QUALITY_PRESETS: Record<QualityPreset, Omit<ViewerQualitySettings, "reducedMotion">> = {
  low: {
    preset: "low",
    dpr: [1, 1],
    shadows: false,
    shadowMapSize: 512,
    fog: false,
    postProcessing: false,
    maxPointLights: 1,
    anisotropy: 1,
    lodDistanceScale: 0.65,
    drawDistance: 64,
  },
  medium: {
    preset: "medium",
    dpr: [1, 1.5],
    shadows: true,
    shadowMapSize: 1024,
    fog: true,
    postProcessing: true,
    maxPointLights: 2,
    anisotropy: 4,
    lodDistanceScale: 1,
    drawDistance: 128,
  },
  high: {
    preset: "high",
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 2048,
    fog: true,
    postProcessing: true,
    maxPointLights: 4,
    anisotropy: 8,
    lodDistanceScale: 1.35,
    drawDistance: 256,
  },
};

export function detectReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function resolveReducedMotion(
  preference: ReducedMotionPreference,
  systemPref = detectReducedMotion(),
): boolean {
  if (preference === "on") return true;
  if (preference === "off") return false;
  return systemPref;
}

export function loadSavedReducedMotionPref(): ReducedMotionPreference {
  try {
    const raw = localStorage.getItem(REDUCED_MOTION_KEY);
    if (raw === "system" || raw === "on" || raw === "off") {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return "system";
}

export function saveReducedMotionPref(pref: ReducedMotionPreference): void {
  try {
    localStorage.setItem(REDUCED_MOTION_KEY, pref);
  } catch {
    // Ignore storage errors
  }
}

export function detectRecommendedDeviceQuality(isMobile = false): QualityPreset {
  if (typeof navigator === "undefined") {
    return isMobile ? "low" : "medium";
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : 4;
  const mem = typeof nav.deviceMemory === "number" ? nav.deviceMemory : 4;

  if (mem <= 2 || cores <= 2) return "low";
  if (isMobile) return cores >= 6 && mem >= 4 ? "medium" : "low";
  if (cores >= 8 && mem >= 8) return "high";
  return "medium";
}

export function getQualitySettings(
  preset: QualityPreset,
  reducedMotion = detectReducedMotion(),
  isMobile = false,
): ViewerQualitySettings {
  const base = QUALITY_PRESETS[preset];
  const dpr: [number, number] = isMobile
    ? [1, Math.min(base.dpr[1], preset === "low" ? 1 : 1.25)]
    : base.dpr;

  return {
    ...base,
    dpr,
    reducedMotion,
  };
}

export function loadSavedQualityPreset(): QualityPreset {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "low" || raw === "medium" || raw === "high") {
      return raw;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return "medium";
}

export function saveQualityPreset(preset: QualityPreset): void {
  try {
    localStorage.setItem(STORAGE_KEY, preset);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}
