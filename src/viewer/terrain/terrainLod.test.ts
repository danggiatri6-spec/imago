import { describe, expect, it } from "vitest";
import { generateTerrainHeightfield, sampleTerrainHeight } from "./terrainEngine";
import {
  buildTerrainChunkGeometryData,
  createTerrainChunks,
  getTerrainChunkSegments,
  getTerrainChunkSegmentsWithHysteresis,
  getTerrainChunkNeighborSegments,
  getTerrainChunkBoundaryNormal,
  getTerrainHeightfieldNormal,
  getTerrainChunksIntersectingBrush,
} from "./terrainLod";

describe("chunked terrain LOD", () => {
  it("tiles square terrain bounds without gaps or overlaps", () => {
    const chunks = createTerrainChunks(96, 32);
    expect(chunks).toHaveLength(9);
    expect(chunks[0]).toMatchObject({ minX: -48, maxX: -16, minZ: -48, maxZ: -16, skirtWest: false, skirtEast: true, skirtNorth: false, skirtSouth: true });
    expect(chunks[8]).toMatchObject({ minX: 16, maxX: 48, minZ: 16, maxZ: 48 });
    expect(chunks.reduce((sum, chunk) => sum + chunk.width * chunk.depth, 0)).toBe(96 * 96);
    expect(() => createTerrainChunks(0, 32)).toThrow();
  });

  it("marks only chunks intersecting the sculpt brush, including border overlaps", () => {
    const chunks = createTerrainChunks(96, 32);
    expect(getTerrainChunksIntersectingBrush(chunks, -32, -32, 2)).toEqual(["terrain-0-0"]);
    expect(getTerrainChunksIntersectingBrush(chunks, 0, 0, 1)).toEqual(["terrain-1-1"]);
    expect(getTerrainChunksIntersectingBrush(chunks, -16, -16, 0)).toEqual(["terrain-0-0", "terrain-0-1", "terrain-1-0", "terrain-1-1"]);
    expect(() => getTerrainChunksIntersectingBrush(chunks, 0, 0, -1)).toThrow();
  });
  it("reduces chunk grid density with distance and never exceeds source sample density", () => {
    const chunk = createTerrainChunks(512, 32)[0];
    const near = getTerrainChunkSegments(20, 2048, 512, chunk);
    const middle = getTerrainChunkSegments(180, 2048, 512, chunk);
    const far = getTerrainChunkSegments(700, 2048, 512, chunk);
    expect(near).toBe(128);
    expect(middle).toBe(64);
    expect(far).toBe(16);
    expect(getTerrainChunkSegments(20, 97, 512, chunk)).toBe(4);
    expect(() => getTerrainChunkSegments(-1, 97, 512, chunk)).toThrow();
  });

  it("uses hysteresis around LOD boundaries to avoid rapid toggling", () => {
    const chunk = createTerrainChunks(96, 32)[0];
    const near = getTerrainChunkSegmentsWithHysteresis(20, 256, 2048, 96, chunk);
    expect(near).toBe(512);
    expect(getTerrainChunkSegmentsWithHysteresis(52, 256, 2048, 96, chunk)).toBe(256);
    expect(getTerrainChunkSegmentsWithHysteresis(55, 256, 2048, 96, chunk)).toBe(128);
    expect(getTerrainChunkSegmentsWithHysteresis(100, 128, 2048, 96, chunk)).toBe(128);
    expect(getTerrainChunkSegmentsWithHysteresis(110, 128, 2048, 96, chunk)).toBe(64);
    expect(getTerrainChunkSegmentsWithHysteresis(220, 32, 2048, 96, chunk)).toBe(64);
    expect(getTerrainChunkSegmentsWithHysteresis(270, 64, 2048, 96, chunk)).toBe(64);
    expect(getTerrainChunkSegmentsWithHysteresis(300, 64, 2048, 96, chunk)).toBe(32);
    expect(getTerrainChunkSegmentsWithHysteresis(10, 512, 97, 512, createTerrainChunks(512, 32)[0])).toBe(4);
    expect(() => getTerrainChunkSegmentsWithHysteresis(100, 64, 2048, 96, chunk, 0.5)).toThrow();
  });

  it("derives normalized boundary normals from the shared heightfield slope", () => {
    const size = 64;
    const resolution = 65;
    const heights = new Float32Array(resolution * resolution);
    const step = size / (resolution - 1);
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const worldX = -size / 2 + x * step;
        const worldZ = -size / 2 + z * step;
        heights[z * resolution + x] = 2 * worldX + 3 * worldZ;
      }
    }
    const normal = getTerrainHeightfieldNormal(heights, resolution, size, 0, 0);
    const length = Math.sqrt(14);
    expect(normal[0]).toBeCloseTo(-2 / length, 5);
    expect(normal[1]).toBeCloseTo(1 / length, 5);
    expect(normal[2]).toBeCloseTo(-3 / length, 5);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 7);
  });
  it("rejects invalid heightfield normal inputs", () => {
    const heights = new Float32Array(16);
    expect(() => getTerrainHeightfieldNormal(heights, 1, 4, 0, 0)).toThrow();
    expect(() => getTerrainHeightfieldNormal(heights, 4, 0, 0, 0)).toThrow();
    expect(() => getTerrainHeightfieldNormal(heights, 4, 4, Number.NaN, 0)).toThrow();
  });

  it("interpolates shared boundary normals consistently on all four edges", () => {
    const size = 96;
    const resolution = 97;
    const heights = new Float32Array(resolution * resolution);
    const step = size / (resolution - 1);
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const worldX = -size / 2 + x * step;
        const worldZ = -size / 2 + z * step;
        heights[z * resolution + x] = 0.8 * worldX - 1.3 * worldZ + Math.sin(worldX * 0.11) * 2;
      }
    }
    const chunk = createTerrainChunks(size, 32).find((item) => item.id === "terrain-1-1")!;
    const edgeNames = ["west", "east", "north", "south"] as const;
    for (const edge of edgeNames) {
      const neighborSegments = { [edge]: 4 };
      const t = 0.375;
      const actual = getTerrainChunkBoundaryNormal(
        heights, resolution, size, chunk, edge, t, 8, neighborSegments,
      );
      const a = getTerrainHeightfieldNormal(
        heights, resolution, size,
        edge === "west" ? chunk.minX : edge === "east" ? chunk.maxX : chunk.minX + chunk.width * 0.25,
        edge === "north" ? chunk.minZ : edge === "south" ? chunk.maxZ : chunk.minZ + chunk.depth * 0.25,
      );
      const b = getTerrainHeightfieldNormal(
        heights, resolution, size,
        edge === "west" ? chunk.minX : edge === "east" ? chunk.maxX : chunk.minX + chunk.width * 0.5,
        edge === "north" ? chunk.minZ : edge === "south" ? chunk.maxZ : chunk.minZ + chunk.depth * 0.5,
      );
      const mixed = a.map((value, index) => value * 0.5 + b[index] * 0.5);
      const length = Math.hypot(...mixed);
      expect(actual[0]).toBeCloseTo(mixed[0] / length, 6);
      expect(actual[1]).toBeCloseTo(mixed[1] / length, 6);
      expect(actual[2]).toBeCloseTo(mixed[2] / length, 6);
      expect(Math.hypot(...actual)).toBeCloseTo(1, 7);
    }
    expect(() => getTerrainChunkBoundaryNormal(
      heights, resolution, size, chunk, "west", 1.1, 8, { west: 4 },
    )).toThrow();
  });

  it("matches fine-edge normals to the coarse neighbor interpolation on all four sides", () => {
    const size = 96;
    const resolution = 193;
    const heights = new Float32Array(resolution * resolution);
    const step = size / (resolution - 1);
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const worldX = -size / 2 + x * step;
        const worldZ = -size / 2 + z * step;
        heights[z * resolution + x] =
          Math.sin(worldX * 0.17) * 2.4 + Math.cos(worldZ * 0.13) * 1.7 + worldX * 0.08;
      }
    }
    const chunks = createTerrainChunks(size, 32);
    const fine = chunks.find((chunk) => chunk.id === "terrain-1-1")!;
    const cases = [
      { edge: "west", neighborId: "terrain-1-0", neighborEdge: "east" },
      { edge: "east", neighborId: "terrain-1-2", neighborEdge: "west" },
      { edge: "north", neighborId: "terrain-0-1", neighborEdge: "south" },
      { edge: "south", neighborId: "terrain-2-1", neighborEdge: "north" },
    ] as const;
    const fineSegments = 16;
    const coarseSegments = 4;

    for (const { edge, neighborId, neighborEdge } of cases) {
      const neighbor = chunks.find((chunk) => chunk.id === neighborId)!;
      const fineNormalSettings = { [edge]: coarseSegments };
      for (const t of [0.125, 0.375, 0.625, 0.875]) {
        const actual = getTerrainChunkBoundaryNormal(
          heights, resolution, size, fine, edge, t, fineSegments, fineNormalSettings,
        );
        const scaled = t * coarseSegments;
        const lower = Math.floor(scaled);
        const fraction = scaled - lower;
        const pointOnNeighborEdge = (edgeT: number) => {
          const x = neighborEdge === "west" ? neighbor.minX
            : neighborEdge === "east" ? neighbor.maxX
            : neighbor.minX + neighbor.width * edgeT;
          const z = neighborEdge === "north" ? neighbor.minZ
            : neighborEdge === "south" ? neighbor.maxZ
            : neighbor.minZ + neighbor.depth * edgeT;
          return getTerrainHeightfieldNormal(heights, resolution, size, x, z);
        };
        const a = pointOnNeighborEdge(lower / coarseSegments);
        const b = pointOnNeighborEdge((lower + 1) / coarseSegments);
        const mixed = a.map((value, index) => value * (1 - fraction) + b[index] * fraction);
        const length = Math.hypot(...mixed);
        expect(actual[0]).toBeCloseTo(mixed[0] / length, 6);
        expect(actual[1]).toBeCloseTo(mixed[1] / length, 6);
        expect(actual[2]).toBeCloseTo(mixed[2] / length, 6);
      }
    }
  });

  it("stitches a fine edge to the coarser neighbor's piecewise-linear height profile", () => {
    const size = 64;
    const resolution = 65;
    const heights = generateTerrainHeightfield(resolution, size, "island", 31);
    const chunks = createTerrainChunks(size, 32);
    const coarse = chunks[0];
    const fine = chunks[1];
    const segmentsById = { [coarse.id]: 4, [fine.id]: 8 };
    const fineNeighbors = getTerrainChunkNeighborSegments(chunks, segmentsById, fine);
    expect(fineNeighbors.west).toBe(4);

    const coarseData = buildTerrainChunkGeometryData(heights, resolution, size, coarse, 4, 0);
    const fineData = buildTerrainChunkGeometryData(heights, resolution, size, fine, 8, 0, fineNeighbors);
    const coarseSide = 5;
    const fineSide = 9;
    for (let i = 0; i <= 8; i++) {
      const fineOffset = (i * fineSide) * 3;
      const coarseIndex = Math.floor(i / 2);
      const fraction = (i % 2) * 0.5;
      const a = coarseData.positions[(coarseIndex * coarseSide + 4) * 3 + 1];
      const b = coarseData.positions[(Math.min(4, coarseIndex + 1) * coarseSide + 4) * 3 + 1];
      const expected = a * (1 - fraction) + b * fraction;
      expect(fineData.positions[fineOffset + 1]).toBeCloseTo(expected, 5);
      expect(fineData.positions[fineOffset]).toBeCloseTo(fine.minX, 5);
    }
  });

  it("detects coarser neighbors on all four sides of a chunk", () => {
    const chunks = createTerrainChunks(96, 32);
    const center = chunks.find((chunk) => chunk.id === "terrain-1-1")!;
    const segmentsById = Object.fromEntries(chunks.map((chunk) => [chunk.id, 8]));
    segmentsById["terrain-1-0"] = 4;
    segmentsById["terrain-1-2"] = 2;
    segmentsById["terrain-0-1"] = 16;
    segmentsById["terrain-2-1"] = 1;

    expect(getTerrainChunkNeighborSegments(chunks, segmentsById, center)).toEqual({
      west: 4,
      east: 2,
      north: 16,
      south: 1,
    });
  });

  it("keeps all four fine chunk edges aligned to their coarse neighbors", () => {
    const size = 96;
    const resolution = 97;
    const heights = generateTerrainHeightfield(resolution, size, "island", 43);
    const chunks = createTerrainChunks(size, 32);
    const fine = chunks.find((chunk) => chunk.id === "terrain-1-1")!;
    const neighborIds = {
      west: "terrain-1-0",
      east: "terrain-1-2",
      north: "terrain-0-1",
      south: "terrain-2-1",
    } as const;
    const coarseSegments = 4;
    const fineSegments = 8;

    for (const [edge, neighborId] of Object.entries(neighborIds) as Array<[keyof typeof neighborIds, string]>) {
      const neighbor = chunks.find((chunk) => chunk.id === neighborId)!;
      const neighbors = { [edge]: coarseSegments };
      const fineData = buildTerrainChunkGeometryData(
        heights, resolution, size, fine, fineSegments, 0, neighbors,
      );
      const coarseData = buildTerrainChunkGeometryData(
        heights, resolution, size, neighbor, coarseSegments, 0,
      );
      const side = fineSegments + 1;
      const coarseSide = coarseSegments + 1;
      for (let i = 0; i <= fineSegments; i++) {
        const t = i / fineSegments;
        const fineX = edge === "west" ? 0 : edge === "east" ? fineSegments : i;
        const fineZ = edge === "north" ? 0 : edge === "south" ? fineSegments : i;
        const fineOffset = (fineZ * side + fineX) * 3;
        const scaled = t * coarseSegments;
        const lower = Math.min(coarseSegments - 1, Math.floor(scaled));
        const fraction = Math.max(0, Math.min(1, scaled - lower));
        const coarseEdgeIndex = (j: number) => {
          if (edge === "west") return j * coarseSide + coarseSegments;
          if (edge === "east") return j * coarseSide;
          if (edge === "north") return coarseSegments * coarseSide + j;
          return j;
        };
        const a = coarseData.positions[coarseEdgeIndex(lower) * 3 + 1];
        const b = coarseData.positions[coarseEdgeIndex(lower + 1) * 3 + 1];
        const expected = a * (1 - fraction) + b * fraction;
        expect(fineData.positions[fineOffset + 1]).toBeCloseTo(expected, 5);
      }
    }
  });

  it("omits internal skirts when a stitched neighbor is present", () => {
    const size = 64;
    const resolution = 65;
    const heights = generateTerrainHeightfield(resolution, size, "island", 29);
    const chunks = createTerrainChunks(size, 32);
    const chunk = chunks[0];
    const data = buildTerrainChunkGeometryData(
      heights, resolution, size, chunk, 8, 8,
      { east: 8, south: 8 },
    );
    expect(data.positions).toHaveLength(9 * 9 * 3);
    expect(data.indices).toHaveLength(8 * 8 * 6);
  });

  it("samples the source heightfield at exact chunk boundaries and adds edge skirts", () => {
    const resolution = 33;
    const size = 96;
    const heights = generateTerrainHeightfield(resolution, size, "island", 19);
    const chunk = createTerrainChunks(size, 32)[0];
    const data = buildTerrainChunkGeometryData(heights, resolution, size, chunk, 8, 2);
    const topVertexCount = 9 * 9;
    expect(data.positions).toHaveLength((topVertexCount + 2 * 9) * 3);
    expect(data.indices.length).toBeGreaterThan(8 * 8 * 6);
    expect(data.positions[1]).toBeCloseTo(sampleTerrainHeight(heights, resolution, size, chunk.minX, chunk.minZ), 5);
    const lastTopOffset = (topVertexCount - 1) * 3;
    expect(data.positions[lastTopOffset + 1]).toBeCloseTo(
      sampleTerrainHeight(heights, resolution, size, chunk.maxX, chunk.maxZ),
      5,
    );
    expect(Array.from(data.positions).every(Number.isFinite)).toBe(true);
    expect(() => buildTerrainChunkGeometryData(heights, resolution, size, chunk, 0)).toThrow();
  });
});
