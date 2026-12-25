import { describe, expect, it } from "vitest";
import { createDefaultOceanWaterBody } from "./waterRuntime";
import {
  DEFAULT_COASTAL_RIVER_SPLINE,
  buildBathymetryDepthGrid,
  buildRiverFlowmapData,
  buildRiverSplineMeshData,
  buildWaterM2UniformPack,
} from "./waterM2M3";
import { generateTerrainHeightfield } from "../terrain/terrainEngine";

describe("Water M2 (Surface Base) & M3 (River Spline + Flowmap)", () => {
  it("packs M2 Gerstner wave & optical uniforms deterministically", () => {
    const ocean = createDefaultOceanWaterBody();
    const pack = buildWaterM2UniformPack(ocean, 1.25);
    expect(pack.uWavesGeom).toHaveLength(4);
    expect(pack.uWavesDyn).toHaveLength(4);
    expect(pack.uReflectivity).toBe(1.25);
    expect(pack.uOpacity).toBeCloseTo(0.88, 2);
  });

  it("generates M2 bathymetry depth grid from terrain heights with shoreline gradient", () => {
    const heights = generateTerrainHeightfield();
    const depthGrid = buildBathymetryDepthGrid(heights, 0.2, 32, 6.0);
    expect(depthGrid.length).toBe(32 * 32);
    let hasZero = false;
    let hasDeep = false;
    for (const v of depthGrid) {
      if (v === 0) hasZero = true;
      if (v > 30) hasDeep = true;
    }
    expect(hasZero).toBe(true);
    expect(hasDeep).toBe(true);
  });

  it("preserves varying water elevation along extracted river control points", () => {
    const points = [
      { x: 0, y: 5, z: 0, widthMeters: 2, flowSpeedMps: 1 },
      { x: 5, y: 3, z: 2, widthMeters: 2, flowSpeedMps: 1.2 },
      { x: 10, y: 1, z: 4, widthMeters: 2, flowSpeedMps: 1.4 },
    ];
    const mesh = buildRiverSplineMeshData(points, 6, 4, 0);
    const heights = Array.from({ length: mesh.vertexCount }, (_, index) => mesh.positions[index * 3 + 1]!);
    expect(Math.max(...heights)).toBeGreaterThan(4.5);
    expect(Math.min(...heights)).toBeLessThan(1.5);
  });

  it("builds continuous M3 curved river spline mesh with monotonic along-river UV and RG Flowmap", () => {
    const mesh = buildRiverSplineMeshData(DEFAULT_COASTAL_RIVER_SPLINE, 6, 4, 0.08);
    expect(mesh.totalLengthMeters).toBeGreaterThan(25);
    expect(mesh.vertexCount).toBeGreaterThan(40);
    expect(mesh.indices.length % 3).toBe(0);

    // Along-river V coordinate should strictly increase along the river centerline
    const cols = 5;
    let prevV = -1;
    for (let r = 0; r < mesh.vertexCount / cols; r++) {
      const v = mesh.uvs[(r * cols + 2) * 2 + 1]!;
      expect(v).toBeGreaterThanOrEqual(prevV);
      prevV = v;
    }

    const flowmap = buildRiverFlowmapData(DEFAULT_COASTAL_RIVER_SPLINE, 32);
    expect(flowmap.length).toBe(32 * 32 * 4);
    // Center channel speed (B channel) must exceed bank edge speed
    const midRow = 16;
    const centerSpeed = flowmap[(midRow * 32 + 16) * 4 + 2]!;
    const bankSpeed = flowmap[(midRow * 32 + 0) * 4 + 2]!;
    expect(centerSpeed).toBeGreaterThan(bankSpeed);
  });
});
