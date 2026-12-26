import { sampleTerrainHeight } from "./terrainEngine";

export interface TerrainChunkBounds {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
  skirtWest: boolean;
  skirtEast: boolean;
  skirtNorth: boolean;
  skirtSouth: boolean;
}

export interface TerrainChunkGeometryData {
  positions: Float32Array;
  indices: Uint32Array;
}

/** Splits the square terrain bounds into deterministic, gap-free chunks. */
export function createTerrainChunks(terrainSize: number, chunkSize = 32): TerrainChunkBounds[] {
  if (!Number.isFinite(terrainSize) || terrainSize <= 0 || !Number.isFinite(chunkSize) || chunkSize <= 0) {
    throw new Error("Terrain and chunk sizes must be positive finite numbers");
  }
  const half = terrainSize * 0.5;
  const chunks: TerrainChunkBounds[] = [];
  let row = 0;
  for (let minZ = -half; minZ < half - 1e-6; minZ += chunkSize, row++) {
    let column = 0;
    const maxZ = Math.min(half, minZ + chunkSize);
    for (let minX = -half; minX < half - 1e-6; minX += chunkSize, column++) {
      const maxX = Math.min(half, minX + chunkSize);
      chunks.push({
        id: `terrain-${row}-${column}`,
        minX,
        maxX,
        minZ,
        maxZ,
        width: maxX - minX,
        depth: maxZ - minZ,
        centerX: (minX + maxX) * 0.5,
        centerZ: (minZ + maxZ) * 0.5,
        skirtWest: minX > -half + 1e-6,
        skirtEast: maxX < half - 1e-6,
        skirtNorth: minZ > -half + 1e-6,
        skirtSouth: maxZ < half - 1e-6,
      });
    }
  }
  return chunks;
}

/** Returns only chunks whose XZ bounds intersect a circular sculpt brush. */
export function getTerrainChunksIntersectingBrush(chunks: TerrainChunkBounds[], centerX: number, centerZ: number, radius: number): string[] {
  if (![centerX, centerZ, radius].every(Number.isFinite) || radius < 0) throw new Error("Brush bounds must be finite and radius non-negative");
  const radiusSquared = radius * radius;
  return chunks.filter((chunk) => {
    const nearestX = Math.max(chunk.minX, Math.min(centerX, chunk.maxX));
    const nearestZ = Math.max(chunk.minZ, Math.min(centerZ, chunk.maxZ));
    const dx = centerX - nearestX;
    const dz = centerZ - nearestZ;
    return dx * dx + dz * dz <= radiusSquared;
  }).map((chunk) => chunk.id);
}
/** Chooses a power-of-two grid density from camera distance, bounded by source sample density. */
export function getTerrainChunkSegments(
  distanceMeters: number,
  sourceResolution: number,
  terrainSize: number,
  chunk: TerrainChunkBounds,
): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) throw new Error("Chunk distance must be finite and non-negative");
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2 || !Number.isFinite(terrainSize) || terrainSize <= 0) {
    throw new Error("Invalid terrain source dimensions");
  }
  const distanceTarget = distanceMeters < 24 ? 512 : distanceMeters < 48 ? 256 : distanceMeters < 96 ? 128 : distanceMeters < 256 ? 64 : distanceMeters < 512 ? 32 : distanceMeters < 768 ? 16 : 8;
  const sourceDensity = Math.max(
    1,
    Math.ceil(((sourceResolution - 1) * chunk.width) / terrainSize),
    Math.ceil(((sourceResolution - 1) * chunk.depth) / terrainSize),
  );
  const limit = Math.min(distanceTarget, sourceDensity);
  let segments = 1;
  while (segments * 2 <= limit) segments *= 2;
  return segments;
}

/** Applies a distance hysteresis band so small camera movements do not thrash chunk geometry. */
export function getTerrainChunkSegmentsWithHysteresis(
  distanceMeters: number,
  currentSegments: number,
  sourceResolution: number,
  terrainSize: number,
  chunk: TerrainChunkBounds,
  hysteresisRatio = 0.12,
): number {
  if (!Number.isFinite(hysteresisRatio) || hysteresisRatio < 0 || hysteresisRatio >= 0.5) {
    throw new Error("LOD hysteresis ratio must be in [0, 0.5)");
  }
  const nextSegments = getTerrainChunkSegments(distanceMeters, sourceResolution, terrainSize, chunk);
  const maximumAllowedSegments = getTerrainChunkSegments(0, sourceResolution, terrainSize, chunk);
  if (currentSegments > maximumAllowedSegments || nextSegments === currentSegments) return nextSegments;
  const transitionDistance: Record<number, number> = { 512: 24, 256: 48, 128: 96, 64: 256, 32: 512, 16: 768 };
  if (nextSegments > currentSegments) {
    const boundary = transitionDistance[nextSegments];
    if (boundary !== undefined && distanceMeters >= boundary * (1 - hysteresisRatio)) return currentSegments;
  } else {
    const boundary = transitionDistance[currentSegments];
    if (boundary !== undefined && distanceMeters <= boundary * (1 + hysteresisRatio)) return currentSegments;
  }
  return nextSegments;
}
/** Returns a deterministic heightfield normal at a world coordinate, independent of chunk LOD. */
export function getTerrainHeightfieldNormal(
  heights: Float32Array,
  sourceResolution: number,
  terrainSize: number,
  worldX: number,
  worldZ: number,
): [number, number, number] {
  if (
    !Number.isInteger(sourceResolution) ||
    sourceResolution < 2 ||
    heights.length !== sourceResolution * sourceResolution ||
    !Number.isFinite(terrainSize) ||
    terrainSize <= 0 ||
    !Number.isFinite(worldX) ||
    !Number.isFinite(worldZ)
  ) {
    throw new Error("Invalid terrain heightfield normal input");
  }
  const step = terrainSize / (sourceResolution - 1);
  const epsilon = step * 0.5;
  const dx = (sampleTerrainHeight(heights, sourceResolution, terrainSize, worldX + epsilon, worldZ)
    - sampleTerrainHeight(heights, sourceResolution, terrainSize, worldX - epsilon, worldZ)) / (2 * epsilon);
  const dz = (sampleTerrainHeight(heights, sourceResolution, terrainSize, worldX, worldZ + epsilon)
    - sampleTerrainHeight(heights, sourceResolution, terrainSize, worldX, worldZ - epsilon)) / (2 * epsilon);
  const length = Math.hypot(dx, 1, dz);
  return [-dx / length, 1 / length, -dz / length];
}

/** Returns the LOD-consistent normal for a vertex on a shared chunk boundary. */
export function getTerrainChunkBoundaryNormal(
  heights: Float32Array,
  sourceResolution: number,
  terrainSize: number,
  chunk: TerrainChunkBounds,
  edge: keyof TerrainChunkNeighborSegments,
  t: number,
  segments: number,
  neighborSegments: TerrainChunkNeighborSegments,
): [number, number, number] {
  if (!Number.isFinite(t) || t < 0 || t > 1 || !Number.isInteger(segments) || segments < 1) {
    throw new Error("Invalid terrain boundary normal coordinates");
  }
  const normalAt = (edgeT: number) => {
    const x = edge === "west" ? chunk.minX : edge === "east" ? chunk.maxX : chunk.minX + chunk.width * edgeT;
    const z = edge === "north" ? chunk.minZ : edge === "south" ? chunk.maxZ : chunk.minZ + chunk.depth * edgeT;
    return getTerrainHeightfieldNormal(heights, sourceResolution, terrainSize, x, z);
  };
  const coarseSegments = neighborSegments[edge];
  if (coarseSegments === undefined || coarseSegments >= segments || segments % coarseSegments !== 0) {
    return normalAt(t);
  }
  const scaled = t * coarseSegments;
  const lower = Math.min(coarseSegments - 1, Math.floor(scaled));
  const fraction = Math.max(0, Math.min(1, scaled - lower));
  const a = normalAt(lower / coarseSegments);
  const b = normalAt((lower + 1) / coarseSegments);
  const mixed: [number, number, number] = [
    a[0] * (1 - fraction) + b[0] * fraction,
    a[1] * (1 - fraction) + b[1] * fraction,
    a[2] * (1 - fraction) + b[2] * fraction,
  ];
  const length = Math.hypot(...mixed) || 1;
  return [mixed[0] / length, mixed[1] / length, mixed[2] / length];
}

export interface TerrainChunkNeighborSegments {
  west?: number;
  east?: number;
  north?: number;
  south?: number;
}

/** Finds touching neighbors and returns the coarsest segment count on each shared edge. */
export function getTerrainChunkNeighborSegments(
  chunks: TerrainChunkBounds[],
  segmentsById: Record<string, number>,
  chunk: TerrainChunkBounds,
): TerrainChunkNeighborSegments {
  const epsilon = 1e-6;
  const result: TerrainChunkNeighborSegments = {};
  for (const neighbor of chunks) {
    if (neighbor.id === chunk.id) continue;
    const overlapZ = Math.min(chunk.maxZ, neighbor.maxZ) - Math.max(chunk.minZ, neighbor.minZ);
    const overlapX = Math.min(chunk.maxX, neighbor.maxX) - Math.max(chunk.minX, neighbor.minX);
    const neighborSegments = segmentsById[neighbor.id];
    if (!Number.isInteger(neighborSegments) || neighborSegments < 1) continue;
    if (Math.abs(chunk.minX - neighbor.maxX) <= epsilon && overlapZ > epsilon) result.west = Math.min(result.west ?? Infinity, neighborSegments);
    if (Math.abs(chunk.maxX - neighbor.minX) <= epsilon && overlapZ > epsilon) result.east = Math.min(result.east ?? Infinity, neighborSegments);
    if (Math.abs(chunk.minZ - neighbor.maxZ) <= epsilon && overlapX > epsilon) result.north = Math.min(result.north ?? Infinity, neighborSegments);
    if (Math.abs(chunk.maxZ - neighbor.minZ) <= epsilon && overlapX > epsilon) result.south = Math.min(result.south ?? Infinity, neighborSegments);
  }
  return result;
}

/**
 * Builds a chunk-local grid from the original heightfield. Fine vertices along a
 * shared edge are snapped to the coarser neighbor's piecewise-linear edge profile,
 * eliminating T-junction height mismatches. Skirts remain a secondary safeguard.
 */
export function buildTerrainChunkGeometryData(
  heights: Float32Array,
  sourceResolution: number,
  terrainSize: number,
  chunk: TerrainChunkBounds,
  segments: number,
  skirtDepth = 1.5,
  neighborSegments: TerrainChunkNeighborSegments = {},
): TerrainChunkGeometryData {
  if (
    !Number.isInteger(sourceResolution) ||
    sourceResolution < 2 ||
    heights.length !== sourceResolution * sourceResolution ||
    !Number.isFinite(terrainSize) ||
    terrainSize <= 0
  ) {
    throw new Error("Invalid terrain heightfield dimensions");
  }
  if (!Number.isInteger(segments) || segments < 1 || !Number.isFinite(skirtDepth) || skirtDepth < 0) {
    throw new Error("Invalid terrain chunk geometry settings");
  }
  const side = segments + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  const topIndex = (x: number, z: number) => z * side + x;

  const edgeHeight = (edge: "west" | "east" | "north" | "south", t: number, fallback: number) => {
    const coarseSegments = neighborSegments[edge];
    if (!coarseSegments || coarseSegments >= segments || segments % coarseSegments !== 0) return fallback;
    const scaled = t * coarseSegments;
    const lower = Math.min(coarseSegments - 1, Math.floor(scaled));
    const fraction = Math.max(0, Math.min(1, scaled - lower));
    const sample = (edgeT: number) => {
      const x = edge === "west" ? chunk.minX : edge === "east" ? chunk.maxX : chunk.minX + chunk.width * edgeT;
      const z = edge === "north" ? chunk.minZ : edge === "south" ? chunk.maxZ : chunk.minZ + chunk.depth * edgeT;
      return sampleTerrainHeight(heights, sourceResolution, terrainSize, x, z);
    };
    return sample(lower / coarseSegments) * (1 - fraction) + sample((lower + 1) / coarseSegments) * fraction;
  };

  for (let z = 0; z <= segments; z++) {
    const tz = z / segments;
    const worldZ = chunk.minZ + chunk.depth * tz;
    for (let x = 0; x <= segments; x++) {
      const tx = x / segments;
      const worldX = chunk.minX + chunk.width * tx;
      let height = sampleTerrainHeight(heights, sourceResolution, terrainSize, worldX, worldZ);
      if (x === 0) height = edgeHeight("west", tz, height);
      if (x === segments) height = edgeHeight("east", tz, height);
      if (z === 0) height = edgeHeight("north", tx, height);
      if (z === segments) height = edgeHeight("south", tx, height);
      positions.push(worldX, height, worldZ);
    }
  }

  for (let z = 0; z < segments; z++) {
    for (let x = 0; x < segments; x++) {
      const a = topIndex(x, z);
      const b = topIndex(x + 1, z);
      const c = topIndex(x, z + 1);
      const d = topIndex(x + 1, z + 1);
      indices.push(a, c, b, b, c, d);
    }
  }

  const edges: number[][] = [];
  if (chunk.skirtNorth && neighborSegments.north === undefined) edges.push(Array.from({ length: side }, (_, i) => topIndex(i, 0)));
  if (chunk.skirtEast && neighborSegments.east === undefined) edges.push(Array.from({ length: side }, (_, i) => topIndex(segments, i)));
  if (chunk.skirtSouth && neighborSegments.south === undefined) edges.push(Array.from({ length: side }, (_, i) => topIndex(segments - i, segments)));
  if (chunk.skirtWest && neighborSegments.west === undefined) edges.push(Array.from({ length: side }, (_, i) => topIndex(0, segments - i)));

  for (const edge of edges) {
    const skirtIndices: number[] = [];
    for (const sourceIndex of edge) {
      const offset = sourceIndex * 3;
      const skirtIndex = positions.length / 3;
      positions.push(positions[offset], positions[offset + 1] - skirtDepth, positions[offset + 2]);
      skirtIndices.push(sourceIndex, skirtIndex);
    }
    for (let i = 0; i < edge.length - 1; i++) {
      const topA = skirtIndices[i * 2];
      const bottomA = skirtIndices[i * 2 + 1];
      const topB = skirtIndices[(i + 1) * 2];
      const bottomB = skirtIndices[(i + 1) * 2 + 1];
      indices.push(topA, bottomA, topB, topB, bottomA, bottomB);
    }
  }

  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
