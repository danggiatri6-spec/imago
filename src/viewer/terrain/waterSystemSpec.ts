import type { QualityPreset } from "../runtime/quality";

export interface LakeWaterBody {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  waterLevelY: number;
  shallowColor: string;
  deepColor: string;
  opacity: number;
}

export interface StreamControlPoint {
  x: number;
  y: number;
  z: number;
}

export interface StreamSplineWater {
  id: string;
  name: string;
  points: StreamControlPoint[];
  widthMeters: number;
  flowSpeed: number;
  foamIntensity?: number;
  reverseFlow?: boolean;
  shallowColor: string;
  foamColor: string;
}

export interface WaterfallCurtain {
  id: string;
  name: string;
  sourceStreamId?: string;
  topX: number;
  topY: number;
  topZ: number;
  bottomX: number;
  bottomY: number;
  bottomZ: number;
  widthMeters: number;
  dropHeightMeters: number;
  slopeDeg: number;
  flowSpeed: number;
  mistEnabled: boolean;
  autoDetected: boolean;
}

export interface SceneWaterSystemState {
  version: 1;
  lakes: LakeWaterBody[];
  streams: StreamSplineWater[];
  waterfalls: WaterfallCurtain[];
  waterfallSlopeThresholdDeg: number;
  waterfallMinDropMeters: number;
}

export interface SceneWaterSurfaceHit {
  type: "lake" | "stream";
  id: string;
  levelY: number;
  flowSpeed: number;
}

/** Returns the highest extracted lake or stream surface covering a world XZ point. */
export function sampleSceneWaterSurface(
  x: number,
  z: number,
  state: SceneWaterSystemState,
): SceneWaterSurfaceHit | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best: SceneWaterSurfaceHit | null = null;
  for (const lake of state.lakes) {
    if (!Number.isFinite(lake.centerX) || !Number.isFinite(lake.centerZ) ||
        !Number.isFinite(lake.waterLevelY) || !Number.isFinite(lake.radiusX) ||
        !Number.isFinite(lake.radiusZ) || lake.radiusX <= 0 || lake.radiusZ <= 0) continue;
    const nx = (x - lake.centerX) / lake.radiusX;
    const nz = (z - lake.centerZ) / lake.radiusZ;
    if (nx * nx + nz * nz <= 1 && (!best || lake.waterLevelY > best.levelY)) {
      best = { type: "lake", id: lake.id, levelY: lake.waterLevelY, flowSpeed: 0 };
    }
  }
  for (const stream of state.streams) {
    if (stream.points.length < 2 || stream.widthMeters <= 0) continue;
    const points = stream.reverseFlow ? [...stream.points].reverse() : stream.points;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lengthSq = dx * dx + dz * dz;
      if (lengthSq <= 1e-8 || !Number.isFinite(lengthSq) ||
          !Number.isFinite(a.y) || !Number.isFinite(b.y) ||
          !Number.isFinite(a.x) || !Number.isFinite(a.z) ||
          !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      if (Math.hypot(x - px, z - pz) > stream.widthMeters * 0.5) continue;
      const levelY = a.y + (b.y - a.y) * t;
      if (!best || levelY > best.levelY) {
        best = { type: "stream", id: stream.id, levelY, flowSpeed: stream.flowSpeed };
      }
    }
  }
  return best;
}

export interface WaterQualityPolicy {
  enableFlowUv: boolean;
  enableTransparency: boolean;
  enableReflections: boolean;
  enableMistParticles: boolean;
  waveDetail: "low" | "medium" | "high";
}

export const WATER_SYSTEM_STORAGE_PREFIX = "inrealm_water_system_v1_";
export const WATER_SYSTEM_SAVE_EVENT = "inrealm:water-system-save";

export function createEmptyWaterSystem(): SceneWaterSystemState {
  return {
    version: 1,
    lakes: [],
    streams: [],
    waterfalls: [],
    waterfallSlopeThresholdDeg: 45,
    waterfallMinDropMeters: 1.5,
  };
}

/**
 * Mobile / Low quality automatically degrades to flow-UV + transparency only
 * (no planar reflection, no mist particles) to prevent overheating and frame drops.
 */
export function resolveWaterQualityPolicy(
  preset: QualityPreset,
  isMobile = false,
): WaterQualityPolicy {
  if (isMobile || preset === "low") {
    return {
      enableFlowUv: true,
      enableTransparency: true,
      enableReflections: false,
      enableMistParticles: false,
      waveDetail: "low",
    };
  }
  if (preset === "medium") {
    return {
      enableFlowUv: true,
      enableTransparency: true,
      enableReflections: false,
      enableMistParticles: true,
      waveDetail: "medium",
    };
  }
  return {
    enableFlowUv: true,
    enableTransparency: true,
    enableReflections: true,
    enableMistParticles: true,
    waveDetail: "high",
  };
}

/**
 * Samples a terrain heightfield at world (x, z).
 */
export function sampleHeightAtWorld(
  heights: Float32Array,
  resolution: number,
  terrainSize: number,
  worldX: number,
  worldZ: number,
): number {
  const half = terrainSize / 2;
  const fx = Math.max(0, Math.min(resolution - 1, ((worldX + half) / terrainSize) * (resolution - 1)));
  const fz = Math.max(0, Math.min(resolution - 1, ((worldZ + half) / terrainSize) * (resolution - 1)));
  const ix = Math.round(fx);
  const iz = Math.round(fz);
  return heights[iz * resolution + ix] ?? 0;
}

/**
 * Automatically detects steep cliff drops along a stream spline and creates
 * WaterfallCurtain entries wherever slope > thresholdDeg AND drop >= minDropMeters.
 */
export function detectWaterfallsFromStream(
  stream: StreamSplineWater,
  heights: Float32Array,
  resolution: number,
  terrainSize: number,
  slopeThresholdDeg = 45,
  minDropMeters = 1.5,
): WaterfallCurtain[] {
  const pts = stream.reverseFlow ? [...stream.points].reverse() : stream.points;
  if (pts.length < 2) return [];

  const detected: WaterfallCurtain[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const subSteps = Math.max(2, Math.ceil(segLen / 4));

    let prevX = a.x;
    let prevZ = a.z;
    let prevY = sampleHeightAtWorld(heights, resolution, terrainSize, prevX, prevZ);

    for (let s = 1; s <= subSteps; s++) {
      const t = s / subSteps;
      const curX = a.x + (b.x - a.x) * t;
      const curZ = a.z + (b.z - a.z) * t;
      const curY = sampleHeightAtWorld(heights, resolution, terrainSize, curX, curZ);
      const drop = prevY - curY;
      const horiz = Math.hypot(curX - prevX, curZ - prevZ);
      const slopeDeg = horiz > 0.01 ? (Math.atan2(Math.abs(drop), horiz) * 180) / Math.PI : 90;

      if (drop >= minDropMeters && slopeDeg >= slopeThresholdDeg) {
        detected.push({
          id: `wf-auto-${Date.now().toString(36)}-${i}-${s}-${Math.random().toString(36).slice(2, 5)}`,
          name: `${stream.name} · 瀑布 #${detected.length + 1}`,
          sourceStreamId: stream.id,
          topX: prevX,
          topY: prevY,
          topZ: prevZ,
          bottomX: curX,
          bottomY: curY,
          bottomZ: curZ,
          widthMeters: stream.widthMeters,
          dropHeightMeters: Number(drop.toFixed(2)),
          slopeDeg: Number(slopeDeg.toFixed(1)),
          flowSpeed: Math.max(1.2, stream.flowSpeed * 1.6),
          mistEnabled: true,
          autoDetected: true,
        });
      }

      prevX = curX;
      prevZ = curZ;
      prevY = curY;
    }
  }
  return detected;
}

export function loadSceneWaterSystem(simId: string): SceneWaterSystemState {
  if (typeof window === "undefined") return createEmptyWaterSystem();
  try {
    const raw = window.localStorage.getItem(`${WATER_SYSTEM_STORAGE_PREFIX}${simId}`);
    if (!raw) return createEmptyWaterSystem();
    const parsed = JSON.parse(raw) as Partial<SceneWaterSystemState>;
    return {
      ...createEmptyWaterSystem(),
      ...parsed,
      lakes: Array.isArray(parsed.lakes) ? parsed.lakes : [],
      streams: Array.isArray(parsed.streams) ? parsed.streams : [],
      waterfalls: Array.isArray(parsed.waterfalls) ? parsed.waterfalls : [],
    };
  } catch {
    return createEmptyWaterSystem();
  }
}

export function saveSceneWaterSystem(simId: string, state: SceneWaterSystemState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${WATER_SYSTEM_STORAGE_PREFIX}${simId}`, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(WATER_SYSTEM_SAVE_EVENT, { detail: { simId, state } }));
  } catch {
    // ignore storage quota errors
  }
}
