import type { ScenePrimitiveSpec, WaterMode, WorldWaterSpec } from "../../types";
import type { QualityPreset } from "../runtime/quality";

export interface WaterObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

export const WATER_MODE_PRESETS: Record<WaterMode, WorldWaterSpec> = {
  ocean: {
    enabled: true,
    mode: "ocean",
    levelY: -0.22,
    size: 140,
    deepColor: "#031a30",
    shallowColor: "#0b6b7a",
    foamColor: "#f0fbff",
    waveHeight: 0.42,
    waveSpeed: 1.05,
    flowDirection: { x: 0.8, z: 0.6 },
    flowSpeed: 0.45,
    opacity: 0.96,
    fresnelPower: 3.8,
    planarReflection: true,
    rainIntensity: 0,
  },
  lake: {
    enabled: true,
    mode: "lake",
    levelY: -0.16,
    size: 110,
    deepColor: "#05222c",
    shallowColor: "#147570",
    foamColor: "#e6fff8",
    waveHeight: 0.09,
    waveSpeed: 0.68,
    flowDirection: { x: 0.25, z: 0.15 },
    flowSpeed: 0.12,
    opacity: 0.94,
    fresnelPower: 3.2,
    planarReflection: true,
    rainIntensity: 0,
  },
  river: {
    enabled: true,
    mode: "river",
    levelY: -0.14,
    size: 110,
    deepColor: "#072833",
    shallowColor: "#1a857c",
    foamColor: "#f2fffb",
    waveHeight: 0.18,
    waveSpeed: 1.35,
    flowDirection: { x: 0.86, z: 0.51 },
    flowSpeed: 1.85,
    opacity: 0.94,
    fresnelPower: 2.8,
    planarReflection: true,
    rainIntensity: 0,
  },
  "rain-ground": {
    enabled: true,
    mode: "rain-ground",
    levelY: -0.02,
    size: 90,
    deepColor: "#10161c",
    shallowColor: "#1f303a",
    foamColor: "#d9f3ff",
    waveHeight: 0.015,
    waveSpeed: 1.0,
    flowDirection: { x: 0, z: 0 },
    flowSpeed: 0,
    opacity: 0.96,
    fresnelPower: 2.4,
    planarReflection: true,
    rainIntensity: 0.9,
  },
};

export const DEFAULT_WATER_SPEC: WorldWaterSpec = WATER_MODE_PRESETS.ocean;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getWaterSegmentsForQuality(preset: QualityPreset): number {
  switch (preset) {
    case "low":
      return 48;
    case "medium":
      return 96;
    case "high":
      return 160;
  }
}

/**
 * Returns planar reflection render target resolution scaled by quality tier.
 */
export function getReflectionResolutionForQuality(preset: QualityPreset): number {
  switch (preset) {
    case "low":
      return 0;
    case "medium":
      return 512;
    case "high":
      return 1024;
  }
}

/**
 * Extracts circular footprints from scene primitives for shoreline/obstacle foam
 * and downstream river wake effects.
 */
export function extractWaterObstacles(
  primitives: ScenePrimitiveSpec[],
  maxCount = 8,
): WaterObstacleCircle[] {
  const obstacles: WaterObstacleCircle[] = [];
  for (const spec of primitives) {
    if (obstacles.length >= maxCount) break;
    if (spec.type === "plane" || spec.type === "torus") continue;
    const rx = (spec.scale?.x ?? 1) * 0.5;
    const rz = (spec.scale?.z ?? 1) * 0.5;
    const radius = clamp(Math.max(rx, rz) + 0.35, 0.5, 8);
    obstacles.push({ x: spec.position.x, z: spec.position.z, radius });
  }
  return obstacles;
}

/**
 * Normalizes and clamps untrusted scene manifest water parameters into safe ranges.
 */
export function normalizeWaterSpec(spec?: Partial<WorldWaterSpec> | null): WorldWaterSpec {
  const mode: WaterMode =
    spec?.mode === "ocean" ||
    spec?.mode === "river" ||
    spec?.mode === "rain-ground" ||
    spec?.mode === "lake"
      ? spec.mode
      : "ocean";
  const base = WATER_MODE_PRESETS[mode];
  const merged = { ...base, ...(spec ?? {}), mode };

  const rawDirX = merged.flowDirection?.x ?? base.flowDirection?.x ?? 1;
  const rawDirZ = merged.flowDirection?.z ?? base.flowDirection?.z ?? 0;
  const dirLen = Math.hypot(rawDirX, rawDirZ);
  const normDir =
    dirLen > 0.0001 ? { x: rawDirX / dirLen, z: rawDirZ / dirLen } : { x: 1, z: 0 };

  return {
    enabled: Boolean(merged.enabled),
    mode,
    levelY: clamp(Number.isFinite(merged.levelY) ? merged.levelY : base.levelY, -20, 20),
    size: clamp(Number.isFinite(merged.size) ? merged.size : base.size, 8, 1200),
    deepColor: merged.deepColor || base.deepColor,
    shallowColor: merged.shallowColor || base.shallowColor,
    foamColor: merged.foamColor || base.foamColor,
    waveHeight: clamp(
      Number.isFinite(merged.waveHeight) ? merged.waveHeight : base.waveHeight,
      0,
      1.5,
    ),
    waveSpeed: clamp(
      Number.isFinite(merged.waveSpeed) ? merged.waveSpeed : base.waveSpeed,
      0,
      4,
    ),
    flowDirection: normDir,
    flowSpeed: clamp(
      Number.isFinite(merged.flowSpeed ?? base.flowSpeed ?? 0)
        ? (merged.flowSpeed ?? base.flowSpeed ?? 0)
        : 0,
      0,
      6,
    ),
    opacity: clamp(Number.isFinite(merged.opacity) ? merged.opacity : base.opacity, 0.15, 1),
    fresnelPower: clamp(
      Number.isFinite(merged.fresnelPower ?? 3.4) ? (merged.fresnelPower ?? 3.4) : 3.4,
      1,
      8,
    ),
    planarReflection: merged.planarReflection !== false,
    rainIntensity: clamp(
      Number.isFinite(merged.rainIntensity ?? base.rainIntensity ?? 0)
        ? (merged.rainIntensity ?? base.rainIntensity ?? 0)
        : 0,
      0,
      1,
    ),
  };
}
