import {
  generateTerrainHeightfield,
  generateArchipelagoHeightfield,
  type TerrainPreset,
} from "./terrainEngine";

export type BrushFalloff = "gaussian" | "plateau" | "sharp";
export type TerrainStampKind =
  | "mountain"
  | "hill"
  | "plateau"
  | "lake"
  | "bay"
  | "valley";

export interface DirtyRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function evaluateFalloff(t: number, falloff: BrushFalloff): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (falloff === "plateau") {
    // Flat top from 0..0.55, smooth cosine ramp down to 1.0
    if (clamped <= 0.55) return 1;
    const u = (clamped - 0.55) / 0.45;
    return 0.5 * (1 + Math.cos(u * Math.PI));
  }
  if (falloff === "sharp") {
    // Steep ridge / peak
    const inv = 1 - clamped;
    return inv * inv;
  }
  // Smooth Gaussian-like bell curve
  const u = clamped * 2.2;
  const g = Math.exp(-u * u);
  return Math.max(0, (g - Math.exp(-4.84)) / (1 - Math.exp(-4.84)));
}

/**
 * Applies a sculpting brush stroke with dirty-rect bounds to keep 1024x1024 edits smooth.
 */
export function applyStudioBrush(
  heights: Float32Array,
  baseline: Float32Array,
  resolution: number,
  terrainSize: number,
  worldX: number,
  worldZ: number,
  radiusMeters: number,
  strength: number,
  tool: "raise" | "lower" | "flatten" | "smooth" | "roughen" | "revert",
  falloff: BrushFalloff,
  targetHeight: number,
): DirtyRect {
  const half = terrainSize / 2;
  const cellSize = terrainSize / (resolution - 1);
  const cx = ((worldX + half) / terrainSize) * (resolution - 1);
  const cz = ((worldZ + half) / terrainSize) * (resolution - 1);
  const rCells = Math.max(1, radiusMeters / cellSize);

  const minIx = Math.max(0, Math.floor(cx - rCells));
  const maxIx = Math.min(resolution - 1, Math.ceil(cx + rCells));
  const minIz = Math.max(0, Math.floor(cz - rCells));
  const maxIz = Math.min(resolution - 1, Math.ceil(cz + rCells));

  const snapshot = tool === "smooth" ? new Float32Array(heights) : null;

  for (let iz = minIz; iz <= maxIz; iz++) {
    for (let ix = minIx; ix <= maxIx; ix++) {
      const dx = ix - cx;
      const dz = iz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > rCells) continue;

      const w = evaluateFalloff(dist / rCells, falloff) * Math.max(0, Math.min(1, strength));
      const idx = iz * resolution + ix;
      const cur = heights[idx];

      if (tool === "raise") {
        heights[idx] = cur + w * 2.2;
      } else if (tool === "lower") {
        heights[idx] = cur - w * 2.2;
      } else if (tool === "flatten") {
        heights[idx] = cur + (targetHeight - cur) * Math.min(1, w * 0.9);
      } else if (tool === "revert") {
        heights[idx] = cur + (baseline[idx] - cur) * Math.min(1, w * 0.9);
      } else if (tool === "roughen") {
        const noise = Math.sin(ix * 12.9898 + iz * 78.233) * 43758.5453;
        const frac = (noise - Math.floor(noise)) * 2 - 1;
        heights[idx] = cur + frac * w * 1.1;
      } else if (tool === "smooth" && snapshot) {
        let sum = 0;
        let count = 0;
        for (let oz = -1; oz <= 1; oz++) {
          const nz = iz + oz;
          if (nz < 0 || nz >= resolution) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = ix + ox;
            if (nx < 0 || nx >= resolution) continue;
            sum += snapshot[nz * resolution + nx];
            count++;
          }
        }
        const avg = count > 0 ? sum / count : cur;
        heights[idx] = cur + (avg - cur) * Math.min(1, w);
      }
    }
  }

  return { minX: minIx, maxX: maxIx, minZ: minIz, maxZ: maxIz };
}

/**
 * Stamps one of 6 procedural macro landforms onto the heightfield in a single click.
 */
export function applyTerrainStamp(
  heights: Float32Array,
  resolution: number,
  terrainSize: number,
  worldX: number,
  worldZ: number,
  stamp: TerrainStampKind,
  diameterMeters: number,
  amplitudeMeters: number,
  rotationDeg: number,
): DirtyRect {
  const half = terrainSize / 2;
  const cellSize = terrainSize / (resolution - 1);
  const radiusM = Math.max(10, diameterMeters / 2);
  const cx = ((worldX + half) / terrainSize) * (resolution - 1);
  const cz = ((worldZ + half) / terrainSize) * (resolution - 1);
  const rCells = Math.max(1, radiusM / cellSize);

  const minIx = Math.max(0, Math.floor(cx - rCells));
  const maxIx = Math.min(resolution - 1, Math.ceil(cx + rCells));
  const minIz = Math.max(0, Math.floor(cz - rCells));
  const maxIz = Math.min(resolution - 1, Math.ceil(cz + rCells));

  const rad = (rotationDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  for (let iz = minIz; iz <= maxIz; iz++) {
    for (let ix = minIx; ix <= maxIx; ix++) {
      const lx = (ix - cx) * cellSize;
      const lz = (iz - cz) * cellSize;
      const rx = lx * cosR - lz * sinR;
      const rz = lx * sinR + lz * cosR;
      const normDist = Math.hypot(rx, rz) / radiusM;
      if (normDist > 1) continue;

      const idx = iz * resolution + ix;
      const cur = heights[idx];
      const ridgeNoise = 0.85 + 0.15 * Math.sin(rx * 0.08) * Math.cos(rz * 0.08);

      if (stamp === "mountain") {
        const shape = evaluateFalloff(normDist, "sharp") * ridgeNoise;
        heights[idx] = cur + shape * amplitudeMeters;
      } else if (stamp === "hill") {
        const shape = evaluateFalloff(normDist, "gaussian");
        heights[idx] = cur + shape * amplitudeMeters * 0.6;
      } else if (stamp === "plateau") {
        const shape = evaluateFalloff(normDist, "plateau");
        const target = Math.max(cur, amplitudeMeters);
        heights[idx] = cur + (target - cur) * shape;
      } else if (stamp === "lake") {
        const shape = evaluateFalloff(normDist, "plateau");
        heights[idx] = cur - shape * Math.abs(amplitudeMeters);
      } else if (stamp === "bay") {
        const asym = Math.max(0, (rx / radiusM) * 0.4 + 0.6);
        const shape = evaluateFalloff(normDist, "gaussian") * asym;
        heights[idx] = cur - shape * Math.abs(amplitudeMeters) * 1.1;
      } else if (stamp === "valley") {
        const along = Math.exp(-Math.pow((rz / radiusM) * 2.1, 2));
        const ends = evaluateFalloff(Math.abs(rx) / radiusM, "plateau");
        heights[idx] = cur - along * ends * Math.abs(amplitudeMeters) * 0.85;
      }
    }
  }

  return { minX: minIx, maxX: maxIx, minZ: minIz, maxZ: maxIz };
}

/**
 * Batch-modifies a rectangular or circular region with soft edge feathering.
 */
export function applyRegionBatchOp(
  heights: Float32Array,
  baseline: Float32Array,
  resolution: number,
  terrainSize: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  shape: "rect" | "circle",
  op: "flatten" | "dig-lake" | "smooth" | "revert",
  targetHeight: number,
  featherMeters = 12,
): DirtyRect {
  const half = terrainSize / 2;
  const minWX = Math.min(x0, x1);
  const maxWX = Math.max(x0, x1);
  const minWZ = Math.min(z0, z1);
  const maxWZ = Math.max(z0, z1);
  const cx = (minWX + maxWX) / 2;
  const cz = (minWZ + maxWZ) / 2;
  const rx = Math.max(4, (maxWX - minWX) / 2);
  const rz = Math.max(4, (maxWZ - minWZ) / 2);

  const minIx = Math.max(0, Math.floor(((minWX - featherMeters + half) / terrainSize) * (resolution - 1)));
  const maxIx = Math.min(resolution - 1, Math.ceil(((maxWX + featherMeters + half) / terrainSize) * (resolution - 1)));
  const minIz = Math.max(0, Math.floor(((minWZ - featherMeters + half) / terrainSize) * (resolution - 1)));
  const maxIz = Math.min(resolution - 1, Math.ceil(((maxWZ + featherMeters + half) / terrainSize) * (resolution - 1)));

  const snapshot = op === "smooth" ? new Float32Array(heights) : null;

  for (let iz = minIz; iz <= maxIz; iz++) {
    const wz = (iz / (resolution - 1)) * terrainSize - half;
    for (let ix = minIx; ix <= maxIx; ix++) {
      const wx = (ix / (resolution - 1)) * terrainSize - half;
      let edgeDist = 0;
      if (shape === "circle") {
        const nd = Math.hypot((wx - cx) / rx, (wz - cz) / rz);
        if (nd <= 1) edgeDist = 1;
        else {
          const outer = (nd - 1) * Math.min(rx, rz);
          edgeDist = Math.max(0, 1 - outer / Math.max(1, featherMeters));
        }
      } else {
        const dx = Math.max(0, Math.max(minWX - wx, wx - maxWX));
        const dz = Math.max(0, Math.max(minWZ - wz, wz - maxWZ));
        const d = Math.hypot(dx, dz);
        edgeDist = d === 0 ? 1 : Math.max(0, 1 - d / Math.max(1, featherMeters));
      }

      if (edgeDist <= 0) continue;
      const w = edgeDist * edgeDist * (3 - 2 * edgeDist);
      const idx = iz * resolution + ix;
      const cur = heights[idx];

      if (op === "flatten") {
        heights[idx] = cur + (targetHeight - cur) * w;
      } else if (op === "dig-lake") {
        heights[idx] = cur + (Math.min(cur, -3.5) - cur) * w;
      } else if (op === "revert") {
        heights[idx] = cur + (baseline[idx] - cur) * w;
      } else if (op === "smooth" && snapshot) {
        let sum = 0;
        let count = 0;
        for (let oz = -1; oz <= 1; oz++) {
          const nz = iz + oz;
          if (nz < 0 || nz >= resolution) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = ix + ox;
            if (nx < 0 || nx >= resolution) continue;
            sum += snapshot[nz * resolution + nx];
            count++;
          }
        }
        const avg = count > 0 ? sum / count : cur;
        heights[idx] = cur + (avg - cur) * w;
      }
    }
  }

  return { minX: minIx, maxX: maxIx, minZ: minIz, maxZ: maxIz };
}

/**
 * Carves a smooth road (flattened grade) or river channel along polyline control points.
 */
export function applySplineStroke(
  heights: Float32Array,
  resolution: number,
  terrainSize: number,
  points: Array<{ x: number; z: number }>,
  widthMeters: number,
  mode: "road" | "river",
  elevationOffset = 0,
): void {
  if (points.length < 2) return;
  const half = terrainSize / 2;
  const halfW = Math.max(2, widthMeters / 2);
  const feather = Math.max(3, halfW * 0.75);

  const sampleHeight = (wx: number, wz: number): number => {
    const fx = Math.max(0, Math.min(resolution - 1, ((wx + half) / terrainSize) * (resolution - 1)));
    const fz = Math.max(0, Math.min(resolution - 1, ((wz + half) / terrainSize) * (resolution - 1)));
    return heights[Math.round(fz) * resolution + Math.round(fx)];
  };

  const avgH =
    points.reduce((acc, p) => acc + sampleHeight(p.x, p.z), 0) / points.length;
  const targetY = mode === "river" ? -2.2 + elevationOffset : avgH + elevationOffset;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(dist / Math.max(2, halfW * 0.45)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const wx = a.x + (b.x - a.x) * t;
      const wz = a.z + (b.z - a.z) * t;
      applyStudioBrush(
        heights,
        heights,
        resolution,
        terrainSize,
        wx,
        wz,
        halfW + feather,
        mode === "river" ? 0.92 : 0.78,
        "flatten",
        "plateau",
        targetY,
      );
    }
  }
}

/**
 * Generates a baseline heightfield from preset and seed.
 */
export function buildPresetHeightfield(
  resolution: number,
  terrainSize: number,
  preset: TerrainPreset,
  seed: number,
  islandCount = 8,
  mountainRangeCount = 3,
): Float32Array {
  if (preset === "archipelago") {
    return generateArchipelagoHeightfield(resolution, terrainSize, seed, islandCount, mountainRangeCount);
  }
  return generateTerrainHeightfield(resolution, terrainSize, preset, seed);
}

/**
 * Computes slope in degrees (0..90) at vertex (ix, iz).
 */
export function computeSlopeDeg(
  heights: Float32Array,
  resolution: number,
  terrainSize: number,
  ix: number,
  iz: number,
): number {
  const cell = terrainSize / (resolution - 1);
  const lx = Math.max(0, ix - 1);
  const rx = Math.min(resolution - 1, ix + 1);
  const dz0 = Math.max(0, iz - 1);
  const dz1 = Math.min(resolution - 1, iz + 1);
  const dhdx = (heights[iz * resolution + rx] - heights[iz * resolution + lx]) / ((rx - lx) * cell || 1);
  const dhdz = (heights[dz1 * resolution + ix] - heights[dz0 * resolution + ix]) / ((dz1 - dz0) * cell || 1);
  return (Math.atan(Math.hypot(dhdx, dhdz)) * 180) / Math.PI;
}

/**
 * Renders the heightfield as a grayscale PNG data URL for backup / SL exchange.
 */
export function exportHeightfieldToPngDataUrl(
  heights: Float32Array,
  resolution: number,
  minH = -16,
  maxH = 48,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(resolution, resolution);
  const span = Math.max(0.01, maxH - minH);
  for (let i = 0; i < resolution * resolution; i++) {
    const v = Math.round(Math.max(0, Math.min(1, (heights[i] - minH) / span)) * 255);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Imports a grayscale PNG/JPG image and bilinearly resamples it into the terrain heightfield.
 */
export async function importGrayscaleImageToHeightfield(
  file: File,
  resolution: number,
  heightScale = 48,
  seaOffset = -8,
): Promise<Float32Array> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("解码高度图失败"));
    el.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 画布");
  ctx.drawImage(img, 0, 0, resolution, resolution);
  const pixels = ctx.getImageData(0, 0, resolution, resolution).data;
  const out = new Float32Array(resolution * resolution);
  for (let i = 0; i < resolution * resolution; i++) {
    const luma = (pixels[i * 4] * 0.299 + pixels[i * 4 + 1] * 0.587 + pixels[i * 4 + 2] * 0.114) / 255;
    out[i] = luma * heightScale + seaOffset;
  }
  return out;
}
