import { DEFAULT_COASTAL_RIVER_SPLINE } from "./waterM2M3";

export type WaterBodyType = "ocean" | "lake" | "river";

export interface LocalLakeBodySpec {
  id: string;
  name: string;
  enabled: boolean;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  levelY: number;
  shallowColor: string;
  deepColor: string;
  opacity: number;
}

export interface LocalRiverBodySpec {
  id: string;
  name: string;
  enabled: boolean;
  surfaceY: number;
  flowSpeed: number;
  opacity: number;
}

export interface MultiWaterConfig {
  oceanEnabled: boolean;
  lakes: LocalLakeBodySpec[];
  rivers: LocalRiverBodySpec[];
}

export interface SampledWaterHit {
  type: WaterBodyType;
  name: string;
  levelY: number;
  flowSpeed: number;
}

export const DEFAULT_MULTI_WATER_CONFIG: MultiWaterConfig = {
  oceanEnabled: true,
  lakes: [
    {
      id: "alpine-lake",
      name: "山谷静水湖",
      enabled: true,
      centerX: -12,
      centerZ: -10,
      radiusX: 8.5,
      radiusZ: 6.5,
      levelY: 1.15,
      shallowColor: "#2dd4bf",
      deepColor: "#0f766e",
      opacity: 0.86,
    },
  ],
  rivers: [
    {
      id: "coastal-river",
      name: "入海曲流河",
      enabled: true,
      surfaceY: 0.16,
      flowSpeed: 1.0,
      opacity: 0.9,
    },
  ],
};

function isPointNearDefaultRiver(x: number, z: number): boolean {
  for (let i = 0; i < DEFAULT_COASTAL_RIVER_SPLINE.length - 1; i++) {
    const a = DEFAULT_COASTAL_RIVER_SPLINE[i];
    const b = DEFAULT_COASTAL_RIVER_SPLINE[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq <= 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const halfWidth = (a.widthMeters + (b.widthMeters - a.widthMeters) * t) * 0.5;
    const dist = Math.hypot(x - px, z - pz);
    if (dist <= halfWidth) return true;
  }
  return false;
}

/**
 * Unified spatial water query across coexisting Global Ocean, Local Lakes, and Spline Rivers.
 * Returns the highest active water layer covering (x, z) so elevated lakes/rivers seamlessly
 * coexist above sea level.
 */
export function sampleWaterAt(
  x: number,
  z: number,
  oceanLevelY: number,
  config: MultiWaterConfig,
): SampledWaterHit | null {
  let best: SampledWaterHit | null = null;

  if (config.oceanEnabled) {
    best = {
      type: "ocean",
      name: "全局海面",
      levelY: oceanLevelY,
      flowSpeed: 0,
    };
  }

  for (const river of config.rivers) {
    if (!river.enabled) continue;
    if (isPointNearDefaultRiver(x, z)) {
      if (!best || river.surfaceY >= best.levelY) {
        best = {
          type: "river",
          name: river.name,
          levelY: river.surfaceY,
          flowSpeed: river.flowSpeed,
        };
      }
    }
  }

  for (const lake of config.lakes) {
    if (!lake.enabled) continue;
    const nx = (x - lake.centerX) / Math.max(0.5, lake.radiusX);
    const nz = (z - lake.centerZ) / Math.max(0.5, lake.radiusZ);
    if (nx * nx + nz * nz <= 1.0) {
      if (!best || lake.levelY >= best.levelY) {
        best = {
          type: "lake",
          name: lake.name,
          levelY: lake.levelY,
          flowSpeed: 0,
        };
      }
    }
  }

  return best;
}
