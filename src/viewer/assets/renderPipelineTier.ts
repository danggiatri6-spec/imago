import { safeLocalStorageSetItem } from "../../services/userPreferencesStore";

export type RenderTierId = "desktop-ultra" | "desktop-balanced" | "mobile-optimized";
export type RenderTierPreference = "auto" | RenderTierId;

export const RENDER_TIER_PREF_KEY = "world_render_tier_pref_v1";

export interface RenderPipelineBudget {
  tier: RenderTierId;
  label: string;
  terrainSegments: number;
  oceanSegments: number;
  grassBladeCount: number;
  bambooDensityScale: number;
  bambooFoliageTiers: number;
  reefRockCount: number;
  shadowMapSize: number;
  cloudRaySteps: number;
  maxDpr: number;
  anisotropyCap: number;
  preferCompressedTextures: boolean;
  lodLevel: 0 | 1 | 2;
}

export interface RenderPipelineProfile {
  detectedTier: RenderTierId;
  activeTier: RenderTierId;
  preference: RenderTierPreference;
  isMobileDevice: boolean;
  webGpuAvailable: boolean;
  isSoftwareRenderer: boolean;
  activeBackend: "webgpu-ready-webgl2" | "webgl2";
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
  budget: RenderPipelineBudget;
}

export const RENDER_TIER_BUDGETS: Record<RenderTierId, RenderPipelineBudget> = {
  "desktop-ultra": {
    tier: "desktop-ultra",
    label: "桌面旗舰 (LOD0 · 高密植被与 2048 实景阴影)",
    terrainSegments: 320,
    oceanSegments: 240,
    grassBladeCount: 22000,
    bambooDensityScale: 1.0,
    bambooFoliageTiers: 5,
    reefRockCount: 82,
    shadowMapSize: 2048,
    cloudRaySteps: 6,
    maxDpr: 2.0,
    anisotropyCap: 8,
    preferCompressedTextures: true,
    lodLevel: 0,
  },
  "desktop-balanced": {
    tier: "desktop-balanced",
    label: "桌面均衡 (LOD1 · 流畅高画质)",
    terrainSegments: 224,
    oceanSegments: 168,
    grassBladeCount: 12000,
    bambooDensityScale: 0.78,
    bambooFoliageTiers: 4,
    reefRockCount: 56,
    shadowMapSize: 1024,
    cloudRaySteps: 5,
    maxDpr: 1.5,
    anisotropyCap: 4,
    preferCompressedTextures: true,
    lodLevel: 1,
  },
  "mobile-optimized": {
    tier: "mobile-optimized",
    label: "移动流畅 (LOD2 · 省显存 30–60FPS)",
    terrainSegments: 144,
    oceanSegments: 112,
    grassBladeCount: 5500,
    bambooDensityScale: 0.56,
    bambooFoliageTiers: 3,
    reefRockCount: 36,
    shadowMapSize: 1024,
    cloudRaySteps: 4,
    maxDpr: 1.25,
    anisotropyCap: 2,
    preferCompressedTextures: true,
    lodLevel: 2,
  },
};

export interface DeviceProbeInput {
  userAgent?: string;
  viewportWidth?: number;
  hasCoarsePointer?: boolean;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number | null;
  webGpuAvailable?: boolean;
  isSoftwareRenderer?: boolean;
}

export function loadRenderTierPreference(): RenderTierPreference {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = window.localStorage.getItem(RENDER_TIER_PREF_KEY);
    if (
      raw === "auto" ||
      raw === "desktop-ultra" ||
      raw === "desktop-balanced" ||
      raw === "mobile-optimized"
    ) {
      return raw;
    }
  } catch {
    // Ignore storage read failure
  }
  return "auto";
}

export function saveRenderTierPreference(pref: RenderTierPreference): void {
  if (typeof window === "undefined") return;
  safeLocalStorageSetItem(RENDER_TIER_PREF_KEY, pref);
}

/**
 * Classifies current hardware into Desktop Ultra / Desktop Balanced / Mobile Optimized,
 * and reports WebGPU readiness + KTX2/Draco pipeline budget.
 */
export function detectRenderPipelineProfile(
  probe?: DeviceProbeInput,
  preferenceOverride?: RenderTierPreference,
): RenderPipelineProfile {
  const ua = probe?.userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const viewportWidth =
    probe?.viewportWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1440);
  const hasCoarsePointer =
    probe?.hasCoarsePointer ??
    (typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : false);
  const hardwareConcurrency =
    probe?.hardwareConcurrency ??
    (typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
      ? navigator.hardwareConcurrency
      : 8);
  const navMem =
    typeof navigator !== "undefined"
      ? ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null)
      : null;
  const deviceMemoryGb = probe?.deviceMemoryGb !== undefined ? probe.deviceMemoryGb : navMem;
  const webGpuAvailable =
    probe?.webGpuAvailable ??
    (typeof navigator !== "undefined" && Boolean((navigator as unknown as { gpu?: unknown }).gpu));

  const isSoftwareRenderer = probe?.isSoftwareRenderer ?? false;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua);
  const isMobileDevice = isMobileUa || (hasCoarsePointer && viewportWidth <= 1024);

  let detectedTier: RenderTierId;
  if (isMobileDevice || isSoftwareRenderer) {
    detectedTier = "mobile-optimized";
  } else if (
    hardwareConcurrency >= 8 &&
    (deviceMemoryGb === null || deviceMemoryGb >= 8) &&
    viewportWidth >= 1024
  ) {
    detectedTier = "desktop-ultra";
  } else {
    detectedTier = "desktop-balanced";
  }

  const preference = preferenceOverride ?? loadRenderTierPreference();
  const activeTier: RenderTierId = preference === "auto" ? detectedTier : preference;

  return {
    detectedTier,
    activeTier,
    preference,
    isMobileDevice,
    webGpuAvailable,
    isSoftwareRenderer,
    activeBackend: webGpuAvailable ? "webgpu-ready-webgl2" : "webgl2",
    hardwareConcurrency,
    deviceMemoryGb,
    budget: RENDER_TIER_BUDGETS[activeTier],
  };
}
