import * as THREE from "three";
import { TERRAIN_RESOLUTION, TERRAIN_SIZE, sampleTerrainHeight } from "../terrain/terrainEngine";
import { createDefaultOceanWaterBody, type RiverSplinePoint, type WaterBodyDefinition } from "./waterRuntime";

/**
 * Water M2 (Surface Base) + M3 (River Spline & Flowmap) Runtime Generators.
 * Aligns directly with Universal_Water_Runtime_V1.md §16 Milestones M2 & M3.
 */

export interface WaterM2ShaderUniformPack {
  uLevelY: number;
  uOpacity: number;
  uReflectivity: number;
  uFresnelPower: number;
  uShallowDepthMeters: number;
  uCoastalFoam: number;
  /** 4 Gerstner waves packed as [dirX, dirZ, wavelength, amplitude] */
  uWavesGeom: [number, number, number, number][];
  /** 4 Gerstner dynamics packed as [steepness, speed, waveHeightScale, waveSpeedScale] */
  uWavesDyn: [number, number, number, number][];
}

/**
 * M2 Surface Base: Packs a canonical M1 WaterBodyDefinition into deterministic GPU uniforms.
 */
export function buildWaterM2UniformPack(
  body: WaterBodyDefinition,
  reflectivity = 1.0,
): WaterM2ShaderUniformPack {
  const waves = body.surface.waves.slice(0, 4);
  const uWavesGeom: [number, number, number, number][] = [];
  const uWavesDyn: [number, number, number, number][] = [];

  for (let i = 0; i < 4; i++) {
    const w = waves[i];
    if (w) {
      const len = Math.hypot(w.direction.x, w.direction.z) || 1;
      uWavesGeom.push([
        w.direction.x / len,
        w.direction.z / len,
        Math.max(0.25, w.wavelengthMeters),
        Math.max(0, w.amplitudeMeters),
      ]);
      uWavesDyn.push([
        w.steepness,
        w.speed,
        body.surface.waveHeightScale,
        body.surface.waveSpeedScale,
      ]);
    } else {
      uWavesGeom.push([1, 0, 10, 0]);
      uWavesDyn.push([0, 1, 1, 1]);
    }
  }

  return {
    uLevelY: body.surface.levelY,
    uOpacity: Math.max(0.1, Math.min(1, body.optical.opacity)),
    uReflectivity: Math.max(0, Math.min(2, reflectivity)),
    uFresnelPower: body.optical.fresnelPower,
    uShallowDepthMeters: Math.max(0.2, body.surface.shallowAttenuationDepthMeters),
    uCoastalFoam: body.render.coastalFoam,
    uWavesGeom,
    uWavesDyn,
  };
}

/**
 * M2 Bathymetry Depth Field: Samples terrain heights into a normalized [0..255] depth grid
 * (0 = dry/shoreline, 255 = deep >= maxDepthMeters) for GPU shoreline foam & optical absorption.
 */
export function buildBathymetryDepthGrid(
  heights: Float32Array,
  waterLevelY: number,
  gridSize = 64,
  maxDepthMeters = 8.0,
  terrainResolution = TERRAIN_RESOLUTION,
  terrainSize = TERRAIN_SIZE,
): Uint8Array {
  const out = new Uint8Array(gridSize * gridSize);
  const half = terrainSize * 0.5;
  for (let iz = 0; iz < gridSize; iz++) {
    const wz = -half + (iz / (gridSize - 1)) * terrainSize;
    for (let ix = 0; ix < gridSize; ix++) {
      const wx = -half + (ix / (gridSize - 1)) * terrainSize;
      const groundY = sampleTerrainHeight(heights, terrainResolution, terrainSize, wx, wz);
      const depth = Math.max(0, waterLevelY - groundY);
      const norm = Math.max(0, Math.min(1, depth / Math.max(0.1, maxDepthMeters)));
      out[iz * gridSize + ix] = Math.round(norm * 255);
    }
  }
  return out;
}

export interface RiverSplineMeshData {
  positions: Float32Array;
  normals: Float32Array;
  /** Along-river coordinates: u = tNormalized in [0..1] across width, v = sMeters along length */
  uvs: Float32Array;
  indices: Uint32Array;
  totalLengthMeters: number;
  vertexCount: number;
}

/**
 * M3 River Spline Mesh Generator:
 * Builds a continuous, varying-width ribbon mesh along curved RiverSplinePoint[] with
 * continuous along-river (s, t) UV coordinates so water flow follows bends seamlessly.
 */
export function buildRiverSplineMeshData(
  points: readonly RiverSplinePoint[],
  samplesPerSegment = 8,
  widthSubdivisions = 4,
  surfaceY = 0.08,
): RiverSplineMeshData {
  if (points.length < 2) {
    throw new Error("River spline requires at least 2 control points.");
  }

  // Subdivide polyline smoothly using Catmull-Rom interpolation
  const sampled: Array<{ x: number; y: number; z: number; width: number; s: number }> = [];
  let accumS = 0;

  for (let seg = 0; seg < points.length - 1; seg++) {
    const p0 = points[Math.max(0, seg - 1)]!;
    const p1 = points[seg]!;
    const p2 = points[seg + 1]!;
    const p3 = points[Math.min(points.length - 1, seg + 2)]!;

    const steps = Math.max(2, samplesPerSegment);
    for (let k = 0; k <= steps; k++) {
      if (seg > 0 && k === 0) continue;
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;

      const catmull = (v0: number, v1: number, v2: number, v3: number) =>
        0.5 *
        (2 * v1 +
          (-v0 + v2) * t +
          (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 +
          (-v0 + 3 * v1 - 3 * v2 + v3) * t3);

      const x = catmull(p0.x, p1.x, p2.x, p3.x);
      const z = catmull(p0.z, p1.z, p2.z, p3.z);
      const y = catmull(p0.y ?? surfaceY, p1.y ?? surfaceY, p2.y ?? surfaceY, p3.y ?? surfaceY);
      const width = Math.max(0.5, p1.widthMeters + (p2.widthMeters - p1.widthMeters) * t);

      if (sampled.length > 0) {
        const prev = sampled[sampled.length - 1]!;
        accumS += Math.hypot(x - prev.x, z - prev.z);
      }
      sampled.push({ x, y, z, width, s: accumS });
    }
  }

  const rows = sampled.length;
  const cols = widthSubdivisions + 1;
  const vertexCount = rows * cols;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  for (let r = 0; r < rows; r++) {
    const curr = sampled[r]!;
    const prev = sampled[Math.max(0, r - 1)]!;
    const next = sampled[Math.min(rows - 1, r + 1)]!;
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    // Right-hand perpendicular vector across river width
    const nx = -tz;
    const nz = tx;

    for (let c = 0; c < cols; c++) {
      const frac = c / widthSubdivisions; // 0..1 across banks
      const offset = (frac - 0.5) * curr.width;
      const vi = r * cols + c;
      positions[vi * 3] = curr.x + nx * offset;
      positions[vi * 3 + 1] = curr.y;
      positions[vi * 3 + 2] = curr.z + nz * offset;

      normals[vi * 3] = 0;
      normals[vi * 3 + 1] = 1;
      normals[vi * 3 + 2] = 0;

      uvs[vi * 2] = frac;
      uvs[vi * 2 + 1] = curr.s * 0.25;
    }
  }

  const quadCount = (rows - 1) * widthSubdivisions;
  const indices = new Uint32Array(quadCount * 6);
  let ptr = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < widthSubdivisions; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = e;
    }
  }

  return {
    positions,
    normals,
    uvs,
    indices,
    totalLengthMeters: accumS,
    vertexCount,
  };
}

/**
 * M3 River Flowmap Generator (RG = normalized flow direction, B = flow speed, A = 255).
 * Encodes smooth along-channel velocity vectors into a GPU-ready RGBA Uint8Array.
 */
export function buildRiverFlowmapData(
  points: readonly RiverSplinePoint[],
  textureSize = 64,
): Uint8Array {
  const data = new Uint8Array(textureSize * textureSize * 4);
  const segCount = Math.max(1, points.length - 1);

  for (let y = 0; y < textureSize; y++) {
    const v = y / Math.max(1, textureSize - 1);
    const segF = Math.min(segCount - 1e-4, v * segCount);
    const segIdx = Math.floor(segF);
    const localT = segF - segIdx;

    const a = points[segIdx]!;
    const b = points[Math.min(points.length - 1, segIdx + 1)]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const speed = a.flowSpeedMps + (b.flowSpeedMps - a.flowSpeedMps) * localT;

    for (let x = 0; x < textureSize; x++) {
      const u = x / Math.max(1, textureSize - 1); // 0..1 across width
      const bankDist = Math.abs(u - 0.5) * 2; // 0 center, 1 bank
      const bankSlowdown = 1 - 0.38 * bankDist * bankDist;
      const speedNorm = Math.max(0, Math.min(1, (speed * bankSlowdown) / 6.0));

      const idx = (y * textureSize + x) * 4;
      data[idx] = Math.round((dirX * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dirZ * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(speedNorm * 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}

export function createRiverBufferGeometry(mesh: RiverSplineMeshData): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geom.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  geom.setAttribute("uv", new THREE.BufferAttribute(mesh.uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geom.computeBoundingSphere();
  return geom;
}

/** Default scenic coastal creek spline flowing into the ocean bay for M3 verification */
export const DEFAULT_COASTAL_RIVER_SPLINE: readonly RiverSplinePoint[] = [
  { x: -16, z: -20, widthMeters: 3.2, flowSpeedMps: 1.6 },
  { x: -12, z: -12, widthMeters: 4.0, flowSpeedMps: 1.8 },
  { x: -14, z: -3, widthMeters: 4.8, flowSpeedMps: 1.5 },
  { x: -10, z: 6, widthMeters: 5.6, flowSpeedMps: 1.2 },
  { x: -6, z: 16, widthMeters: 7.0, flowSpeedMps: 0.9 },
];

/** M2 Standard Ocean Verification Scene Preset */
export const M2_OCEAN_STANDARD_SCENE: WaterBodyDefinition = createDefaultOceanWaterBody({
  id: "m2-standard-ocean",
  name: "M2 Standard Coastal Ocean",
  type: "ocean",
  priority: 0,
});

/** M2 Standard Calm Lake Verification Scene Preset */
export const M2_LAKE_STANDARD_SCENE: WaterBodyDefinition = createDefaultOceanWaterBody({
  id: "m2-standard-lake",
  name: "M2 Standard Alpine Lake",
  type: "lake",
  priority: 10,
  boundary: { kind: "circle", center: { x: 0, z: 0 }, radiusMeters: 28 },
  surface: {
    levelY: 0.15,
    waveSeed: 2026,
    waveHeightScale: 0.35,
    waveSpeedScale: 0.65,
    shallowAttenuationDepthMeters: 1.8,
    waves: [
      { direction: { x: 0.7, z: 0.7 }, wavelengthMeters: 8.5, amplitudeMeters: 0.04, steepness: 0.18, speed: 0.8 },
      { direction: { x: -0.6, z: 0.8 }, wavelengthMeters: 4.2, amplitudeMeters: 0.02, steepness: 0.14, speed: 1.1 },
    ],
  },
});

export interface BakedRiverFlowmapArtifact {
  textureSize: number;
  totalLengthMeters: number;
  vertexCount: number;
  rgFlowBytes: Uint8Array;
}

/** M3 River Flowmap Baker producing continuous (s,t) mesh metadata + RG flowmap buffer */
export function bakeRiverFlowmapArtifact(
  points: readonly RiverSplinePoint[] = DEFAULT_COASTAL_RIVER_SPLINE,
  textureSize = 64,
): BakedRiverFlowmapArtifact {
  const mesh = buildRiverSplineMeshData(points, 8, 6, 0.08);
  const rgFlowBytes = buildRiverFlowmapData(points, textureSize);
  return {
    textureSize,
    totalLengthMeters: mesh.totalLengthMeters,
    vertexCount: mesh.vertexCount,
    rgFlowBytes,
  };
}
