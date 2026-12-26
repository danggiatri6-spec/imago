export type TerrainV2Preset =
  | "coral-island"
  | "crescent-bay"
  | "alpine-lake"
  | "coastal-cliff"
  | "floating-island";

export type SplatWeights = Float32Array;

export interface TerrainV2Options {
  resolution: 256 | 512;
  sizeMeters?: number;
  seed?: number;
  preset: TerrainV2Preset;
  maxHeight?: number;
  ridgeWeight?: number;
  smoothingIterations?: number;
  waterLevel?: number;
}

export interface TerrainV2Data {
  resolution: number;
  sizeMeters: number;
  /** World-space X/Z center of this terrain patch; omitted means legacy origin (0,0). */
  centerMeters?: TerrainPoint;
  /** Actual authored rectangular X/Z source footprint; excludes square-heightfield padding. */
  footprintMeters?: { minX: number; maxX: number; minZ: number; maxZ: number };
  seed: number;
  preset: TerrainV2Preset;
  heights: Float32Array;
  /** Interleaved R/G/B float weights: beach, grass, rock. */
  splatWeights: SplatWeights;
  /** Vertical range represented by normalized height values, in metres. */
  heightRangeMeters?: number;
  minHeightMeters?: number;
}

export interface TerrainPoint { x: number; z: number }
export interface LakeCarveOptions {
  center: TerrainPoint;
  radiusMeters: number;
  depthMeters?: number;
  elevationMeters?: number;
  /** Optional freeform shoreline polygon in scene-root local X/Z meters. */
  boundaryPoints?: TerrainPoint[];
  /** Width of the inward shoreline shelf/falloff in metres. */
  bankMeters?: number;
}
export interface StreamCarveOptions {
  points: TerrainPoint[];
  widthMeters: number;
  depthMeters?: number;
  bankMeters?: number;
  /** Minimum downstream bed gradient. Defaults to 0.005 (0.5%). */
  minimumGrade?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function hash(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0, amplitude = 0.5, frequency = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * frequency, z * frequency, seed + i * 101) * amplitude;
    norm += amplitude; amplitude *= 0.5; frequency *= 2.03;
  }
  return sum / norm;
}
function ridged(x: number, z: number, seed: number): number {
  const n = fbm(x, z, seed, 4);
  return 1 - Math.abs(2 * n - 1);
}
function smoothHeightfield(source: Float32Array, resolution: number, iterations: number): Float32Array {
  let current = new Float32Array(source);
  for (let pass = 0; pass < clamp(Math.floor(iterations), 0, 3); pass++) {
    const next = new Float32Array(current);
    for (let z = 1; z < resolution - 1; z++) for (let x = 1; x < resolution - 1; x++) {
      const i = z * resolution + x;
      const avg = (current[i - 1] + current[i + 1] + current[i - resolution] + current[i + resolution]) * 0.25;
      next[i] = current[i] * 0.72 + avg * 0.28;
    }
    current = next;
  }
  return current;
}
function calculateWeights(heights: Float32Array, resolution: number, waterLevel: number): Float32Array {
  const weights = new Float32Array(heights.length * 3);
  for (let z = 0; z < resolution; z++) for (let x = 0; x < resolution; x++) {
    const i = z * resolution + x;
    const dx = heights[z * resolution + Math.min(resolution - 1, x + 1)] - heights[z * resolution + Math.max(0, x - 1)];
    const dz = heights[Math.min(resolution - 1, z + 1) * resolution + x] - heights[Math.max(0, z - 1) * resolution + x];
    const slope = Math.hypot(dx, dz);
    const beach = (1 - smoothstep(0.018, 0.11, Math.abs(heights[i] - waterLevel))) * (1 - smoothstep(0.08, 0.3, slope));
    const rock = Math.max(smoothstep(0.12, 0.42, slope), smoothstep(0.72, 0.96, heights[i]) * 0.72);
    const grass = Math.max(0, 1 - beach - rock);
    const total = beach + grass + rock || 1;
    weights[i * 3] = beach / total;
    weights[i * 3 + 1] = grass / total;
    weights[i * 3 + 2] = rock / total;
  }
  return weights;
}

/** Deterministic domain-warped ridged terrain generator; all heights are normalized to [0,1]. */
export function generateTerrainV2(options: TerrainV2Options): TerrainV2Data {
  const resolution = options.resolution;
  const sizeMeters = options.sizeMeters ?? resolution;
  const seed = options.seed ?? 42;
  const maxHeight = Math.max(1, options.maxHeight ?? 80);
  const ridgeWeight = clamp(options.ridgeWeight ?? 0.55, 0, 1);
  const waterLevel = clamp(options.waterLevel ?? 0.34, 0.02, 0.95);
  const heights = new Float32Array(resolution * resolution);
  const half = sizeMeters / 2;
  for (let z = 0; z < resolution; z++) for (let x = 0; x < resolution; x++) {
    const wx = (x / (resolution - 1)) * sizeMeters - half;
    const wz = (z / (resolution - 1)) * sizeMeters - half;
    const warpX = (fbm(wx * 0.018, wz * 0.018, seed + 17) - 0.5) * 24;
    const warpZ = (fbm(wx * 0.018 + 31, wz * 0.018 - 19, seed + 29) - 0.5) * 24;
    const px = (wx + warpX) / sizeMeters;
    const pz = (wz + warpZ) / sizeMeters;
    const radial = Math.hypot(px * 1.05, pz * 0.95);
    const broad = fbm(px * 5 + 12, pz * 5 - 7, seed);
    const detail = fbm(px * 18, pz * 18, seed + 71, 3);
    const ridge = ridged(px * 7 + 4, pz * 7 - 9, seed + 113);
    let land = 0, form = 0;
    switch (options.preset) {
      case "coral-island":
        land = 1 - smoothstep(0.28, 0.78, radial);
        form = 0.18 + broad * 0.24 + ridge * ridgeWeight * 0.12 + detail * 0.04;
        break;
      case "crescent-bay": {
        const crescent = Math.abs(radial - 0.48 + 0.12 * Math.sin(px * 5));
        land = 1 - smoothstep(0.08, 0.25, crescent);
        form = 0.16 + broad * 0.2 + ridge * ridgeWeight * 0.18;
        break;
      }
      case "alpine-lake": {
        const valley = Math.abs(px + Math.sin(pz * 8) * 0.08);
        land = 1 - smoothstep(0.55, 0.95, radial);
        form = 0.1 + smoothstep(0.08, 0.42, valley) * (0.38 + ridge * ridgeWeight * 0.32) + broad * 0.08;
        form *= 1 - (1 - smoothstep(0.03, 0.2, radial)) * 0.18;
        break;
      }
      case "coastal-cliff":
        land = 1 - smoothstep(0.45, 0.9, radial);
        form = 0.13 + smoothstep(0.12, 0.5, Math.abs(px)) * 0.42 + ridge * ridgeWeight * 0.16 + broad * 0.07;
        break;
      case "floating-island":
        land = 1 - smoothstep(0.3, 0.76, radial);
        form = 0.28 + broad * 0.22 + ridge * ridgeWeight * 0.24 + detail * 0.05;
        break;
    }
    const seaFloor = options.preset === "floating-island" ? 0.04 : 0.06;
    const value = seaFloor + land * form;
    const reliefScale = clamp(maxHeight / 80, 0.25, 2);
    heights[z * resolution + x] = clamp(waterLevel + (value - waterLevel) * reliefScale, 0, 1);
  }
  const smoothed = smoothHeightfield(heights, resolution, options.smoothingIterations ?? 2);
  return {
    resolution, sizeMeters, seed, preset: options.preset,
    heightRangeMeters: maxHeight,
    minHeightMeters: 0,
    heights: smoothed,
    splatWeights: calculateWeights(smoothed, resolution, waterLevel),
  };
}

/** Depresses a circular basin in-place. elevationMeters is used as the desired normalized basin floor when supplied. */
export function carveLakeBasin(
  terrain: TerrainV2Data,
  options: LakeCarveOptions,
): void {
  const radius = Math.max(0.5, options.radiusMeters);
  const depth = Math.max(0, options.depthMeters ?? 2.5) / Math.max(1, terrain.heightRangeMeters ?? terrain.sizeMeters);
  const target = options.elevationMeters === undefined
    ? null
    : clamp((options.elevationMeters - (terrain.minHeightMeters ?? 0)) / Math.max(1, terrain.heightRangeMeters ?? terrain.sizeMeters), 0, 1);
  const boundary = options.boundaryPoints?.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.z)) ?? [];
  if (options.boundaryPoints && (boundary.length < 3 || boundary.length > 256)) {
    throw new Error("湖泊岸线必须包含 3 到 256 个有效点");
  }
  const half = terrain.sizeMeters / 2;
  const centerX = terrain.centerMeters?.x ?? 0;
  const centerZ = terrain.centerMeters?.z ?? 0;
  const bankMeters = Math.max(0.5, options.bankMeters ?? radius * 0.22);
  const insidePolygon = (px: number, pz: number): boolean => {
    let inside = false;
    for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
      const a = boundary[i]!, b = boundary[j]!;
      const crosses = (a.z > pz) !== (b.z > pz) &&
        px < ((b.x - a.x) * (pz - a.z)) / ((b.z - a.z) || Number.EPSILON) + a.x;
      if (crosses) inside = !inside;
    }
    return inside;
  };
  const distanceToBoundary = (px: number, pz: number): number => {
    let nearest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < boundary.length; i++) {
      const a = boundary[i]!, b = boundary[(i + 1) % boundary.length]!;
      nearest = Math.min(nearest, distanceToSegment(px, pz, a, b).distance);
    }
    return nearest;
  };
  for (let z = 0; z < terrain.resolution; z++) for (let x = 0; x < terrain.resolution; x++) {
    const wx = centerX + (x / (terrain.resolution - 1)) * terrain.sizeMeters - half;
    const wz = centerZ + (z / (terrain.resolution - 1)) * terrain.sizeMeters - half;
    let falloff: number;
    if (boundary.length >= 3) {
      if (!insidePolygon(wx, wz)) continue;
      falloff = smoothstep(0, bankMeters, distanceToBoundary(wx, wz));
    } else {
      const d = Math.hypot(wx - options.center.x, wz - options.center.z) / radius;
      if (d >= 1) continue;
      falloff = 1 - smoothstep(0.55, 1, d);
    }
    const i = z * terrain.resolution + x;
    const lowered = target === null ? terrain.heights[i] - depth * falloff : Math.min(terrain.heights[i], target - depth * falloff);
    terrain.heights[i] = clamp(lowered, 0, 1);
  }
  terrain.splatWeights = calculateWeights(terrain.heights, terrain.resolution, target ?? 0.34);
}

function distanceToSegment(px: number, pz: number, a: TerrainPoint, b: TerrainPoint): { distance: number; t: number } {
  const dx = b.x - a.x, dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-8 ? clamp(((px - a.x) * dx + (pz - a.z) * dz) / lenSq, 0, 1) : 0;
  return { distance: Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t)), t };
}

/** Cuts a shallow spline-like channel and paints sandy banks along a 3–8 point stream path. */
export function carveStreamChannel(terrain: TerrainV2Data, options: StreamCarveOptions): void {
  if (options.points.length < 3 || options.points.length > 8) throw new Error("溪流路径必须包含 3 到 8 个点");
  if (!Number.isFinite(options.widthMeters) || options.widthMeters <= 0) throw new Error("溪流宽度必须大于 0");
  const half = terrain.sizeMeters / 2;
  const centerX = terrain.centerMeters?.x ?? 0;
  const centerZ = terrain.centerMeters?.z ?? 0;
  const halfWidth = Math.max(0.5, options.widthMeters) / 2;
  const heightRange = Math.max(1, terrain.heightRangeMeters ?? terrain.sizeMeters);
  const depth = Math.max(0, options.depthMeters ?? 1.2) / heightRange;
  const bank = Math.max(halfWidth, options.bankMeters ?? halfWidth * 1.8);
  const lengths: number[] = [0];
  for (let i = 1; i < options.points.length; i++) {
    const a = options.points[i - 1]!, b = options.points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const totalLength = lengths[lengths.length - 1]!;
  if (totalLength < 0.01) throw new Error("溪流路径长度不足");
  const start = options.points[0]!, end = options.points[options.points.length - 1]!;
  const sampleNorm = (point: TerrainPoint): number => {
    const gx = clamp(Math.round(((point.x - centerX + half) / terrain.sizeMeters) * (terrain.resolution - 1)), 0, terrain.resolution - 1);
    const gz = clamp(Math.round(((point.z - centerZ + half) / terrain.sizeMeters) * (terrain.resolution - 1)), 0, terrain.resolution - 1);
    return terrain.heights[gz * terrain.resolution + gx] ?? 0;
  };
  const startHeight = sampleNorm(start), endHeight = sampleNorm(end);
  const forward = startHeight >= endHeight;
  const upstream = forward ? startHeight : endHeight;
  const downstream = forward ? endHeight : startHeight;
  const minimumDrop = (Math.max(0, options.minimumGrade ?? 0.005) * totalLength) / heightRange;
  const nearestPathProgress = (px: number, pz: number): { distance: number; progress: number } => {
    let nearest = Number.POSITIVE_INFINITY, progress = 0;
    for (let p = 0; p < options.points.length - 1; p++) {
      const hit = distanceToSegment(px, pz, options.points[p]!, options.points[p + 1]!);
      if (hit.distance < nearest) {
        nearest = hit.distance;
        progress = (lengths[p]! + (lengths[p + 1]! - lengths[p]!) * hit.t) / totalLength;
      }
    }
    return { distance: nearest, progress: forward ? progress : 1 - progress };
  };
  for (let z = 0; z < terrain.resolution; z++) for (let x = 0; x < terrain.resolution; x++) {
    const wx = centerX + (x / (terrain.resolution - 1)) * terrain.sizeMeters - half;
    const wz = centerZ + (z / (terrain.resolution - 1)) * terrain.sizeMeters - half;
    const hit = nearestPathProgress(wx, wz);
    if (hit.distance > bank) continue;
    const i = z * terrain.resolution + x;
    const channel = 1 - smoothstep(halfWidth * 0.45, halfWidth, hit.distance);
    const bankWeight = 1 - smoothstep(halfWidth, bank, hit.distance);
    // Always cut the channel relative to the local ground. Endpoint heights
    // define the flow direction; only add extra grade when the natural drop is
    // insufficient, rather than lifting low sections up to an absolute target.
    const additionalGrade = Math.max(0, minimumDrop - (upstream - downstream));
    const localCut = depth + additionalGrade * hit.progress;
    terrain.heights[i] = clamp(terrain.heights[i]! - localCut * channel, 0, 1);
    const wi = i * 3;
    if (bankWeight > 0) {
      const blend = clamp(bankWeight * 0.85, 0, 0.85);
      terrain.splatWeights[wi] = terrain.splatWeights[wi]! * (1 - blend) + blend;
      terrain.splatWeights[wi + 1] = terrain.splatWeights[wi + 1]! * (1 - blend);
      terrain.splatWeights[wi + 2] = terrain.splatWeights[wi + 2]! * (1 - blend);
      const total = terrain.splatWeights[wi]! + terrain.splatWeights[wi + 1]! + terrain.splatWeights[wi + 2]! || 1;
      terrain.splatWeights[wi] /= total;
      terrain.splatWeights[wi + 1] /= total;
      terrain.splatWeights[wi + 2] /= total;
    }
  }
}

/** Rebuilds material weights after edits and guarantees per-pixel RGB weights sum to one. */
export function rebuildTerrainSplatWeights(terrain: TerrainV2Data, waterLevel = 0.34): void {
  terrain.splatWeights = calculateWeights(terrain.heights, terrain.resolution, waterLevel);
}


/** Converts the live editable heightfield (in metres) into normalized v2 height and splat channels. */
export function createTerrainV2FromHeightfield(
  source: Float32Array,
  resolution: number,
  sizeMeters: number,
  waterLevelMeters = 0,
): TerrainV2Data {
  if (source.length !== resolution * resolution) throw new Error("高度场尺寸与分辨率不匹配");
  let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
  for (const value of source) { min = Math.min(min, value); max = Math.max(max, value); }
  const span = Math.max(0.0001, max - min);
  const heights = Float32Array.from(source, (value) => clamp((value - min) / span, 0, 1));
  return {
    resolution, sizeMeters, seed: 0, preset: "coral-island", heightRangeMeters: span, minHeightMeters: min, heights,
    splatWeights: calculateWeights(heights, resolution, clamp((waterLevelMeters - min) / span, 0, 1)),
  };
}
