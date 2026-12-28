export type TerrainPreset = "island" | "archipelago" | "coastal-bay" | "alpine-valley" | "flat-sandbox" | "forest-glade";

export type TerraformTool = "raise" | "lower" | "flatten" | "smooth" | "roughen" | "revert";

export interface LandParcelFlags {
  allowBuild: boolean;
  allowFly: boolean;
  allowScripts: boolean;
  safeZone: boolean;
  publicEntry: boolean;
}

export interface LandParcelAccessEntry {
  userId: string;
  displayName: string;
  accessType: "allow" | "ban";
  reason: string;
  createdAt: string;
}

export interface LandParcel {
  id: string;
  name: string;
  owner: string;
  ownerUserId?: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  forSale: boolean;
  price: number;
  flags: LandParcelFlags;
  autoReturnMinutes?: number;
  mediaUrl?: string;
  musicUrl?: string;
  environment?: Record<string, unknown>;
  accessList?: LandParcelAccessEntry[];
}

export const TERRAIN_SIZE = 96;
export const SL_REGION_TERRAIN_SIZE = 256; // Second Life 1:1 standard Sim (256m x 256m)
export const ANNA_TERRAIN_SIZE = 512;
export const ANNA_OCEAN_SIZE = 960;
export const SANDBOX_TERRAIN_SIZE = 1024;
export const SANDBOX_OCEAN_SIZE = 1600;
export const TERRAIN_RESOLUTION = 97; // 96x96 quads = 1m per vertex
export const SL_PARCEL_GRID_STEP = 4;

/** Caps the live terrain mesh vertex grid while retaining the original high-resolution heightfield for sampling and editing. */
export function getTerrainRenderResolution(sourceResolution: number, maximumResolution = 513): number {
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2) throw new Error("Terrain source resolution must be an integer >= 2");
  if (!Number.isInteger(maximumResolution) || maximumResolution < 2) throw new Error("Terrain render limit must be an integer >= 2");
  return Math.min(sourceResolution, maximumResolution);
} // Second Life standard 4m x 4m parcel subdivision grid

function hash2D(ix: number, iz: number, seed: number): number {
  let n = ix * 374761393 + iz * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, z * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates an SL-style heightmap terrain array (`resolution * resolution` floats)
 * centered at (0, 0) spanning [-size/2, +size/2] on X and Z.
 */
export function generateTerrainHeightfield(
  resolution = TERRAIN_RESOLUTION,
  size = TERRAIN_SIZE,
  preset: TerrainPreset = "island",
  seed = 42,
): Float32Array {
  if (preset === "archipelago") return generateArchipelagoHeightfield(resolution, size, seed, 8, 3);
  const heights = new Float32Array(resolution * resolution);
  const half = size * 0.5;

  for (let iz = 0; iz < resolution; iz++) {
    const wz = (iz / (resolution - 1)) * size - half;
    for (let ix = 0; ix < resolution; ix++) {
      const wx = (ix / (resolution - 1)) * size - half;
      const dist = Math.hypot(wx, wz) / half;
      const freqScale = 96 / Math.max(32, size);
      const nMain = fbm2D(wx * 0.045 * freqScale + 10, wz * 0.045 * freqScale + 10, seed, 4);
      const nDetail = fbm2D(wx * 0.14 * freqScale - 5, wz * 0.14 * freqScale + 3, seed + 101, 3);

      let h = 0;
      if (preset === "flat-sandbox") {
        // Gentle flat build plateau surrounded by coastal drop-off
        const islandMask = 1 - smoothstep(0.55, 0.92, dist);
        h = -2.2 + islandMask * 2.55 + (nDetail - 0.5) * 0.12 * islandMask;
      } else if (preset === "coastal-bay") {
        // Crescent bay with harbor cove in front and cliffs behind
        const cove = Math.exp(-((wx - 2) ** 2 + (wz - 8) ** 2) / 220);
        const ridge = smoothstep(-0.35, 0.55, -wz / half) * 6.8;
        const falloff = 1 - smoothstep(0.68, 1.0, dist);
        h = (-2.6 + ridge + nMain * 3.4 - cove * 4.5) * falloff - 1.4 * (1 - falloff);
      } else if (preset === "alpine-valley") {
        // Snow Mountain River Valley (雪山河谷): flat walkable meadow + winding river + dramatic surrounding alpine peaks
        const riverCenterX = Math.sin(wz * 0.015 + 0.15) * 32 + Math.cos(wz * 0.007 + 1.1) * 14 + 28;
        const distToRiver = Math.abs(wx - riverCenterX);
        const riverWidth = 18 + 4 * Math.sin(wz * 0.02 + 1.1);
        const channelT = 1 - smoothstep(riverWidth * 0.25, riverWidth + 5, distToRiver);
        const bankClear = smoothstep(riverWidth + 3, riverWidth + 28, distToRiver);
        const dxFlat = Math.max(0, Math.abs(wx + 24) - 34);
        const dzFlat = Math.max(0, Math.abs(wz - 10) - 34);
        const dFlat = Math.hypot(dxFlat, dzFlat);
        const slopeBlend = smoothstep(4, 38, dFlat) * bankClear;
        const peakBlend = smoothstep(26, 130, dFlat) * bankClear;
        const mountainH = (slopeBlend * (nMain * 14.0) + peakBlend * (Math.pow(nMain, 1.15) * 42.0)) + nDetail * 1.4 * slopeBlend;
        const meadowH = 2.4 + (nDetail - 0.5) * 0.35;
        const riverBedH = -3.8 * channelT;
        const edgeFade = 1 - smoothstep(0.82, 1.0, dist);
        h = ((meadowH + mountainH) * (1 - channelT) + riverBedH) * edgeFade - 1.5 * (1 - edgeFade);
      } else if (preset === "forest-glade") {
        // Open, sunny 68x68m central clearing (|x| <= 34, |z| <= 34) framed by gentle wooded foothills
        const clearDist = Math.max(Math.abs(wx), Math.abs(wz));
        const clearingBlend = smoothstep(30, 44, clearDist);
        const meadowBase = 0.92 + (nDetail - 0.5) * 0.16;
        const foothills = (nMain * 3.8 + nDetail * 0.9 + 0.65) * clearingBlend;
        h = meadowBase + foothills;
      } else {
        // Default: Tropical Island with walkable central beach plaza + scenic hills
        const islandEnvelope = 1 - smoothstep(0.28, 0.78, dist);
        const spawnPlaza = 1 - smoothstep(0.08, 0.24, Math.hypot(wx, wz - 3) / half);
        const hills = (nMain * 6.4 + nDetail * 1.1) * islandEnvelope;
        const rawH = -2.8 + islandEnvelope * 2.9 + hills * 0.65;
        // Blend a gently leveled coastal terrace near spawn so primitives & avatar sit cleanly
        h = rawH * (1 - spawnPlaza * 0.65) + 0.35 * (spawnPlaza * 0.65);
      }

      heights[iz * resolution + ix] = Number(h.toFixed(4));
    }
  }

  return heights;
}

/**
 * Seeded archipelago generator. Island placement, coastlines and three-dimensional
 * ridge chains are derived only from the seed and parameters (no Math.random).
 */
export function generateArchipelagoHeightfield(
  resolution = 512,
  size = 512,
  seed = 20261221,
  islandCount = 8,
  mountainRangeCount = 3,
): Float32Array {
  const count = Math.max(1, Math.min(32, Math.floor(islandCount)));
  const rangeCount = Math.max(0, Math.min(12, Math.floor(mountainRangeCount)));
  const rand = (() => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const phase = rand() * Math.PI * 2;
  const islands = Array.from({ length: count }, (_, i) => {
    const angle = phase + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.18;
    const orbit = size * (0.29 + (rand() - 0.5) * 0.025);
    return {
      x: Math.cos(angle) * orbit,
      z: Math.sin(angle) * orbit,
      rx: size * (0.078 + rand() * 0.025),
      rz: size * (0.073 + rand() * 0.027),
      rotation: rand() * Math.PI,
    };
  });
  const ridges = Array.from({ length: rangeCount }, (_, i) => {
    const island = islands[Math.min(count - 1, Math.floor((i * count) / Math.max(1, rangeCount)))];
    return {
      cx: island.x,
      cz: island.z,
      angle: phase + (i / Math.max(1, rangeCount)) * Math.PI + (rand() - 0.5) * 0.22,
      halfLength: Math.max(island.rx, island.rz) * 1.25,
    };
  });
  const heights = new Float32Array(resolution * resolution);
  const half = size * 0.5;
  const ridgeWidth = size * 0.026;

  for (let iz = 0; iz < resolution; iz++) {
    const z = (iz / (resolution - 1)) * size - half;
    for (let ix = 0; ix < resolution; ix++) {
      const x = (ix / (resolution - 1)) * size - half;
      const broadNoise = (fbm2D(x * 0.025 + 17, z * 0.025 - 9, seed, 4) - 0.5) * 0.10;
      let landMask = 0;
      let islandNoise = 0;
      for (const island of islands) {
        const dx = x - island.x;
        const dz = z - island.z;
        const cr = Math.cos(island.rotation);
        const sr = Math.sin(island.rotation);
        const rx = (dx * cr - dz * sr) / island.rx;
        const rz = (dx * sr + dz * cr) / island.rz;
        const edgeNoise = (fbm2D(x * 0.055 + 3, z * 0.055 + 11, seed + 37, 3) - 0.5) * 0.16;
        const radial = Math.hypot(rx, rz) + edgeNoise;
        const mask = 1 - smoothstep(0.78, 1.12, radial);
        if (mask > landMask) {
          landMask = mask;
          islandNoise = fbm2D(x * 0.075 - 4, z * 0.075 + 6, seed + 91, 3);
        }
      }

      let h = -8 + landMask * (9.2 + islandNoise * 2.2 + broadNoise * 5);
      if (landMask > 0.015 && rangeCount > 0) {
        let ridge = 0;
        for (const range of ridges) {
          const dx = x - range.cx;
          const dz = z - range.cz;
          const distance = Math.abs(-Math.sin(range.angle) * dx + Math.cos(range.angle) * dz);
          const along = Math.cos(range.angle) * dx + Math.sin(range.angle) * dz;
          if (Math.abs(along) > range.halfLength) continue;
          const ridgeNoise = 0.78 + 0.22 * fbm2D(along * 0.035 + 21, distance * 0.06, seed + 173, 3);
          ridge = Math.max(ridge, Math.exp(-Math.pow(distance / ridgeWidth, 2)) * ridgeNoise);
        }
        h += ridge * landMask * 23;
      }
      heights[iz * resolution + ix] = Math.round(h * 100) / 100;
    }
  }
  return heights;
}

/** Applies a uniform elevation offset to every terrain sample, preserving its shape. */
export function offsetTerrainHeightfield(heights: Float32Array, deltaMeters: number): Float32Array {
  if (!Number.isFinite(deltaMeters)) throw new Error("Terrain elevation offset must be finite");
  const shifted = new Float32Array(heights.length);
  for (let i = 0; i < heights.length; i++) shifted[i] = heights[i] + deltaMeters;
  return shifted;
}

/** Bilinearly resamples a square heightfield without changing its world-space bounds. */
export function resampleTerrainHeightfield(
  source: Float32Array,
  sourceResolution: number,
  targetResolution: number,
): Float32Array {
  if (sourceResolution < 2 || targetResolution < 2 || source.length !== sourceResolution * sourceResolution) {
    throw new Error("Invalid terrain heightfield dimensions");
  }
  if (sourceResolution === targetResolution) return new Float32Array(source);
  const out = new Float32Array(targetResolution * targetResolution);
  for (let z = 0; z < targetResolution; z++) {
    const fz = (z / (targetResolution - 1)) * (sourceResolution - 1);
    const z0 = Math.floor(fz);
    const z1 = Math.min(sourceResolution - 1, z0 + 1);
    const tz = fz - z0;
    for (let x = 0; x < targetResolution; x++) {
      const fx = (x / (targetResolution - 1)) * (sourceResolution - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(sourceResolution - 1, x0 + 1);
      const tx = fx - x0;
      const a = source[z0 * sourceResolution + x0] * (1 - tx) + source[z0 * sourceResolution + x1] * tx;
      const b = source[z1 * sourceResolution + x0] * (1 - tx) + source[z1 * sourceResolution + x1] * tx;
      out[z * targetResolution + x] = a * (1 - tz) + b * tz;
    }
  }
  return out;
}

/** Applies a square patch heightfield to the matching world-space XZ region of a larger terrain. */
export function applyTerrainHeightfieldPatch(
  base: Float32Array,
  baseResolution: number,
  baseSizeMeters: number,
  patch: Float32Array,
  patchResolution: number,
  patchSizeMeters: number,
  patchCenter: { x: number; z: number },
  /** Optional authored rectangle inside the square patch; padding must not overwrite base terrain. */
  patchFootprint?: { minX: number; maxX: number; minZ: number; maxZ: number },
  /** World-space center of the destination heightfield; defaults to the origin for legacy callers. */
  baseCenter: { x: number; z: number } = { x: 0, z: 0 },
): Float32Array {
  const footprintValid = patchFootprint === undefined ||
    ([patchFootprint.minX, patchFootprint.maxX, patchFootprint.minZ, patchFootprint.maxZ].every(Number.isFinite) &&
      patchFootprint.maxX > patchFootprint.minX && patchFootprint.maxZ > patchFootprint.minZ &&
      patchFootprint.minX >= patchCenter.x - patchSizeMeters * 0.5 - 1e-6 &&
      patchFootprint.maxX <= patchCenter.x + patchSizeMeters * 0.5 + 1e-6 &&
      patchFootprint.minZ >= patchCenter.z - patchSizeMeters * 0.5 - 1e-6 &&
      patchFootprint.maxZ <= patchCenter.z + patchSizeMeters * 0.5 + 1e-6);
  if (baseResolution < 2 || patchResolution < 2 ||
      base.length !== baseResolution * baseResolution ||
      patch.length !== patchResolution * patchResolution ||
      !Number.isFinite(baseSizeMeters) || baseSizeMeters <= 0 ||
      !Number.isFinite(patchSizeMeters) || patchSizeMeters <= 0 ||
      !Number.isFinite(patchCenter.x) || !Number.isFinite(patchCenter.z) ||
      !Number.isFinite(baseCenter.x) || !Number.isFinite(baseCenter.z) ||
      !footprintValid) {
    throw new Error("Invalid terrain patch dimensions or frame");
  }
  const output = new Float32Array(base);
  const halfBase = baseSizeMeters * 0.5;
  const halfPatch = patchSizeMeters * 0.5;
  for (let z = 0; z < baseResolution; z++) {
    const worldZ = baseCenter.z + (z / (baseResolution - 1)) * baseSizeMeters - halfBase;
    if (patchFootprint && (worldZ < patchFootprint.minZ || worldZ > patchFootprint.maxZ)) continue;
    const v = (worldZ - patchCenter.z + halfPatch) / patchSizeMeters;
    if (v < -1e-6 || v > 1 + 1e-6) continue;
    const pz = Math.min(1, Math.max(0, v)) * (patchResolution - 1);
    const z0 = Math.floor(pz), z1 = Math.min(patchResolution - 1, z0 + 1), tz = pz - z0;
    for (let x = 0; x < baseResolution; x++) {
      const worldX = baseCenter.x + (x / (baseResolution - 1)) * baseSizeMeters - halfBase;
      if (patchFootprint && (worldX < patchFootprint.minX || worldX > patchFootprint.maxX)) continue;
      const u = (worldX - patchCenter.x + halfPatch) / patchSizeMeters;
      if (u < -1e-6 || u > 1 + 1e-6) continue;
      const px = Math.min(1, Math.max(0, u)) * (patchResolution - 1);
      const x0 = Math.floor(px), x1 = Math.min(patchResolution - 1, x0 + 1), tx = px - x0;
      const a = patch[z0 * patchResolution + x0] * (1 - tx) + patch[z0 * patchResolution + x1] * tx;
      const b = patch[z1 * patchResolution + x0] * (1 - tx) + patch[z1 * patchResolution + x1] * tx;
      output[z * baseResolution + x] = a * (1 - tz) + b * tz;
    }
  }
  return output;
}

/**
 * Samples terrain height at any world (x, z) using bilinear interpolation.
 */
export function sampleTerrainHeight(
  heights: Float32Array,
  resolution: number,
  size: number,
  worldX: number,
  worldZ: number,
): number {
  const half = size * 0.5;
  const fx = ((worldX + half) / size) * (resolution - 1);
  const fz = ((worldZ + half) / size) * (resolution - 1);

  const x0 = Math.max(0, Math.min(resolution - 2, Math.floor(fx)));
  const z0 = Math.max(0, Math.min(resolution - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const tz = Math.max(0, Math.min(1, fz - z0));

  const h00 = heights[z0 * resolution + x0];
  const h10 = heights[z0 * resolution + x0 + 1];
  const h01 = heights[(z0 + 1) * resolution + x0];
  const h11 = heights[(z0 + 1) * resolution + x0 + 1];

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * tz;
}

/**
 * Applies a Second Life-style radial terraforming brush directly onto the heightfield in place.
 * Returns true if any vertex height changed.
 */
export function applyTerraformBrush(
  heights: Float32Array,
  baseHeights: Float32Array,
  resolution: number,
  size: number,
  worldX: number,
  worldZ: number,
  tool: TerraformTool,
  radius: number,
  strength: number,
  targetHeight = 0.5,
): boolean {
  const half = size * 0.5;
  const cellStep = size / (resolution - 1);
  const minIx = Math.max(0, Math.floor((worldX - radius + half) / cellStep));
  const maxIx = Math.min(resolution - 1, Math.ceil((worldX + radius + half) / cellStep));
  const minIz = Math.max(0, Math.floor((worldZ - radius + half) / cellStep));
  const maxIz = Math.min(resolution - 1, Math.ceil((worldZ + radius + half) / cellStep));

  const snapshot = tool === "smooth" ? new Float32Array(heights) : null;
  let modified = false;

  for (let iz = minIz; iz <= maxIz; iz++) {
    const wz = (iz / (resolution - 1)) * size - half;
    for (let ix = minIx; ix <= maxIx; ix++) {
      const wx = (ix / (resolution - 1)) * size - half;
      const dist = Math.hypot(wx - worldX, wz - worldZ);
      if (dist > radius) continue;

      const falloff = 1 - smoothstep(0, radius, dist);
      const weight = falloff * strength;
      const idx = iz * resolution + ix;
      const current = heights[idx];
      let next = current;

      if (tool === "raise") {
        next = Math.min(18, current + weight * 0.45);
      } else if (tool === "lower") {
        next = Math.max(-8, current - weight * 0.45);
      } else if (tool === "flatten") {
        next = current + (targetHeight - current) * Math.min(1, weight * 0.65);
      } else if (tool === "smooth" && snapshot) {
        let sum = 0;
        let count = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = ix + dx;
            const nz = iz + dz;
            if (nx >= 0 && nx < resolution && nz >= 0 && nz < resolution) {
              sum += snapshot[nz * resolution + nx];
              count++;
            }
          }
        }
        const avg = count > 0 ? sum / count : current;
        next = current + (avg - current) * Math.min(1, weight * 0.75);
      } else if (tool === "roughen") {
        const jitter = (hash2D(ix + Math.round(worldX * 3), iz + Math.round(worldZ * 3), 99) - 0.5) * 0.9;
        next = Math.max(-8, Math.min(18, current + jitter * weight));
      } else if (tool === "revert") {
        const base = baseHeights[idx] ?? 0;
        next = current + (base - current) * Math.min(1, weight * 0.75);
      }

      if (Math.abs(next - current) > 1e-5) {
        heights[idx] = next;
        modified = true;
      }
    }
  }

  return modified;
}

/**
 * Computes multi-biome RGB vertex colors (underwater sand, wet shoreline, warm beach,
 * meadow grass, granite rock cliff, alpine snow) from height and local slope.
 */
export function computeTerrainVertexColors(
  heights: Float32Array,
  resolution: number,
  waterLevelY = -0.22,
): Float32Array {
  const colors = new Float32Array(resolution * resolution * 3);

  for (let iz = 0; iz < resolution; iz++) {
    for (let ix = 0; ix < resolution; ix++) {
      const idx = iz * resolution + ix;
      const h = heights[idx];
      const relH = h - waterLevelY;

      // Approximate local slope from neighbors
      const hL = heights[iz * resolution + Math.max(0, ix - 1)];
      const hR = heights[iz * resolution + Math.min(resolution - 1, ix + 1)];
      const hD = heights[Math.max(0, iz - 1) * resolution + ix];
      const hU = heights[Math.min(resolution - 1, iz + 1) * resolution + ix];
      const slope = Math.hypot(hR - hL, hU - hD) * 0.5;

      let r = 0.32;
      let g = 0.54;
      let b = 0.30;

      if (relH < -0.45) {
        // Underwater sandy seabed
        r = 0.36;
        g = 0.42;
        b = 0.38;
      } else if (relH < 0.25) {
        // Wet shore sand
        const t = smoothstep(-0.45, 0.25, relH);
        r = 0.36 + (0.76 - 0.36) * t;
        g = 0.42 + (0.70 - 0.42) * t;
        b = 0.38 + (0.52 - 0.38) * t;
      } else if (relH < 0.95) {
        // Sunlit beach transitioning into coastal meadow grass
        const t = smoothstep(0.25, 0.95, relH);
        r = 0.76 + (0.34 - 0.76) * t;
        g = 0.70 + (0.60 - 0.70) * t;
        b = 0.52 + (0.28 - 0.52) * t;
      } else if (relH < 4.5) {
        // Lush stylized meadow to deeper highland green
        const t = smoothstep(0.95, 4.5, relH);
        r = 0.34 + (0.25 - 0.34) * t;
        g = 0.60 + (0.44 - 0.60) * t;
        b = 0.28 + (0.25 - 0.28) * t;
      } else {
        // Highland rock to alpine snow peak
        const t = smoothstep(4.5, 8.2, relH);
        r = 0.44 + (0.90 - 0.44) * t;
        g = 0.45 + (0.93 - 0.45) * t;
        b = 0.47 + (0.96 - 0.47) * t;
      }

      // Blend granite rock color onto steep cliff faces
      if (relH > 0.3 && slope > 0.42) {
        const rockMix = smoothstep(0.42, 1.05, slope);
        r = r + (0.43 - r) * rockMix;
        g = g + (0.44 - g) * rockMix;
        b = b + (0.46 - b) * rockMix;
      }

      colors[idx * 3] = r;
      colors[idx * 3 + 1] = g;
      colors[idx * 3 + 2] = b;
    }
  }

  return colors;
}


export function createAnnaParcel(): LandParcel {
  const half = ANNA_TERRAIN_SIZE * 0.5;
  return {
    id: "parcel-anna",
    name: "Anna (512×512㎡ 独立地块)",
    owner: "Anna Estates",
    minX: -half,
    maxX: half,
    minZ: -half,
    maxZ: half,
    forSale: false,
    price: 0,
    flags: {
      allowBuild: true,
      allowFly: true,
      allowScripts: true,
      safeZone: false,
      publicEntry: true,
    },
  };
}

export function createSandboxParcel(): LandParcel {
  const half = SANDBOX_TERRAIN_SIZE * 0.5;
  return {
    id: "parcel-sandbox",
    name: "Sandbox (1024×1024㎡ 沙盒)",
    owner: "Sandbox Creator",
    minX: -half,
    maxX: half,
    minZ: -half,
    maxZ: half,
    forSale: false,
    price: 0,
    flags: {
      allowBuild: true,
      allowFly: true,
      allowScripts: true,
      safeZone: false,
      publicEntry: true,
    },
  };
}

export function createDefaultParcels(): LandParcel[] {
  return [
    {
      id: "parcel-harbor-plaza",
      name: "Harbor Plaza (主岛海湾广场)",
      owner: "WORLD Estates",
      minX: -12,
      maxX: 12,
      minZ: -12,
      maxZ: 12,
      forSale: false,
      price: 0,
      flags: {
        allowBuild: true,
        allowFly: true,
        allowScripts: true,
        safeZone: true,
        publicEntry: true,
      },
    },
    {
      id: "parcel-east-villa",
      name: "East Cliff Villa Lot (东岸海景宅地)",
      owner: "Available",
      minX: 12,
      maxX: 28,
      minZ: -12,
      maxZ: 8,
      forSale: true,
      price: 2500,
      flags: {
        allowBuild: true,
        allowFly: true,
        allowScripts: true,
        safeZone: false,
        publicEntry: true,
      },
    },
  ];
}

export function snapToSlParcelGrid(value: number): number {
  return Math.round(value / SL_PARCEL_GRID_STEP) * SL_PARCEL_GRID_STEP;
}


/** Merge two parcels only when they share a complete edge and identical ownership/rules. */
export function mergeAdjacentParcels(a: LandParcel, b: LandParcel): LandParcel | null {
  const sameRules =
    a.owner === b.owner &&
    a.ownerUserId === b.ownerUserId &&
    a.forSale === b.forSale &&
    a.price === b.price &&
    JSON.stringify(a.environment ?? {}) === JSON.stringify(b.environment ?? {}) &&
    a.flags.allowBuild === b.flags.allowBuild &&
    a.flags.allowFly === b.flags.allowFly &&
    a.flags.allowScripts === b.flags.allowScripts &&
    a.flags.safeZone === b.flags.safeZone &&
    a.flags.publicEntry === b.flags.publicEntry;
  if (!sameRules) return null;

  const sameZSpan = a.minZ === b.minZ && a.maxZ === b.maxZ;
  const sameXSpan = a.minX === b.minX && a.maxX === b.maxX;
  const touchesX = sameZSpan && (a.maxX === b.minX || b.maxX === a.minX);
  const touchesZ = sameXSpan && (a.maxZ === b.minZ || b.maxZ === a.minZ);
  if (!touchesX && !touchesZ) return null;

  return {
    ...a,
    name: a.name === b.name ? a.name : `${a.name} + ${b.name}`,
    minX: Math.min(a.minX, b.minX),
    maxX: Math.max(a.maxX, b.maxX),
    minZ: Math.min(a.minZ, b.minZ),
    maxZ: Math.max(a.maxZ, b.maxZ),
  };
}
