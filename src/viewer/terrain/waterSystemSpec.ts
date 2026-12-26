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
  /** Optional freeform shoreline polygon in scene-root local X/Z meters. */
  boundaryPoints?: Array<{ x: number; z: number }>;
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
  if (!Number.isFinite(x) || !Number.isFinite(z) || !state ||
      !Array.isArray(state.lakes) || !Array.isArray(state.streams)) return null;
  let best: SceneWaterSurfaceHit | null = null;
  for (const lake of state.lakes) {
    if (!lake || !Number.isFinite(lake.centerX) || !Number.isFinite(lake.centerZ) ||
        !Number.isFinite(lake.waterLevelY) || !Number.isFinite(lake.radiusX) ||
        !Number.isFinite(lake.radiusZ) || lake.radiusX <= 0 || lake.radiusZ <= 0) continue;
    const nx = (x - lake.centerX) / lake.radiusX;
    const nz = (z - lake.centerZ) / lake.radiusZ;
    if (nx * nx + nz * nz <= 1 && (!best || lake.waterLevelY > best.levelY)) {
      best = { type: "lake", id: lake.id, levelY: lake.waterLevelY, flowSpeed: 0 };
    }
  }
  for (const stream of state.streams) {
    if (!stream || !Array.isArray(stream.points) || stream.points.length < 2 || !Number.isFinite(stream.widthMeters) ||
        stream.widthMeters <= 0) continue;
    const points = stream.reverseFlow ? [...stream.points].reverse() : stream.points;
    const isValidPoint = (point: StreamControlPoint) =>
      Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
    const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      if (!p0 || !p1 || !p2 || !p3 ||
          ![p0, p1, p2, p3].every(isValidPoint)) continue;
      const steps = 8;
      for (let step = 0; step < steps; step++) {
        const t0 = step / steps;
        const t1 = (step + 1) / steps;
        const sample = (t: number) => ({
          x: catmull(p0.x, p1.x, p2.x, p3.x, t),
          y: catmull(p0.y, p1.y, p2.y, p3.y, t),
          z: catmull(p0.z, p1.z, p2.z, p3.z, t),
        });
        const a = sample(t0);
        const b = sample(t1);
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lengthSq = dx * dx + dz * dz;
        if (lengthSq <= 1e-8 || !Number.isFinite(lengthSq)) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        if (Math.hypot(x - px, z - pz) > stream.widthMeters * 0.5) continue;
        const levelY = a.y + (b.y - a.y) * t;
        if (!best || levelY > best.levelY) {
          best = {
            type: "stream",
            id: stream.id,
            levelY,
            flowSpeed: Number.isFinite(stream.flowSpeed) ? stream.flowSpeed : 0,
          };
        }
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
