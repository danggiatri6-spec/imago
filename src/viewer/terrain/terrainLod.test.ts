import { describe, expect, it } from "vitest";
import { generateTerrainHeightfield, sampleTerrainHeight } from "./terrainEngine";
import {
  buildTerrainChunkGeometryData,
  createTerrainChunks,
  getTerrainChunkSegments,
  getTerrainChunkSegmentsWithHysteresis,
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
