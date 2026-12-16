import { describe, expect, it } from "vitest";
import { TERRAIN_RESOLUTION, TERRAIN_SIZE, generateTerrainHeightfield } from "../terrain/terrainEngine";
import {
  WATER_SCHEMA_VERSION,
  createDefaultOceanWaterBody,
  createTerrainWaterQueryEngine,
  deserializeWaterBodyDefinition,
  migrateLegacyWorldWaterSpec,
  serializeWaterBodyDefinition,
  validateWaterBodyDefinition,
} from "./waterRuntime";

describe("Viewer Water Runtime M1 + Terrain Bridge", () => {
  it("round-trips serialized WaterBodyDefinition with schemaVersion 1", () => {
    const ocean = createDefaultOceanWaterBody({ id: "viewer-ocean" });
    const json = serializeWaterBodyDefinition(ocean);
    const restored = deserializeWaterBodyDefinition(json);
    expect(restored).toEqual(ocean);
    expect(restored.schemaVersion).toBe(WATER_SCHEMA_VERSION);
  });

  it("integrates directly with terrainEngine island heightfield to distinguish dry island center from offshore ocean", () => {
    const heights = generateTerrainHeightfield(TERRAIN_RESOLUTION, TERRAIN_SIZE, "island");
    const ocean = createDefaultOceanWaterBody({ id: "island-ocean" });
    ocean.surface.levelY = -0.35;

    const engine = createTerrainWaterQueryEngine(heights, [ocean]);

    // Center of island (0, 0) is elevated dry land above sea level
    const centerQuery = engine.sample({ x: 0, y: 1.0, z: 0 }, 1.0);
    expect(centerQuery.insideWater).toBe(false);
    expect(centerQuery.waterDepthMeters).toBe(0);

    // Far offshore corner (44, 44) is submerged below sea level
    const offshoreQuery = engine.sample({ x: 44, y: -1.5, z: 44 }, 1.0);
    expect(offshoreQuery.bodyId).toBe("island-ocean");
    expect(offshoreQuery.waterDepthMeters).toBeGreaterThan(0.5);
    expect(offshoreQuery.insideWater).toBe(true);
    expect(offshoreQuery.densityKgPerM3).toBe(1025);
  });

  it("resolves a local highland pool above global ocean using ADR-W6 overlap rules", () => {
    const heights = generateTerrainHeightfield(TERRAIN_RESOLUTION, TERRAIN_SIZE, "island");
    const ocean = createDefaultOceanWaterBody({ id: "global-ocean", priority: 0 });
    const pool = createDefaultOceanWaterBody({
      id: "plaza-pool",
      type: "pool",
      priority: 10,
      boundary: { kind: "circle", center: { x: 0, z: 0 }, radiusMeters: 6 },
    });
    pool.surface.levelY = 5.0;
    pool.physics.densityKgPerM3 = 1000;

    const engine = createTerrainWaterQueryEngine(heights, [ocean, pool]);
    const poolResult = engine.sample({ x: 0, y: 4.5, z: 0 }, 0.5);
    expect(poolResult.bodyId).toBe("plaza-pool");
    expect(poolResult.insideWater).toBe(true);
    expect(poolResult.densityKgPerM3).toBe(1000);
  });

  it("migrates legacy WorldWaterSpec cleanly", () => {
    const migrated = migrateLegacyWorldWaterSpec({
      enabled: true,
      mode: "lake",
      levelY: 0.5,
      size: 40,
      deepColor: "#114466",
      shallowColor: "#44aa99",
      waveHeight: 0.05,
      waveSpeed: 0.8,
      opacity: 0.82,
    });
    expect(validateWaterBodyDefinition(migrated).valid).toBe(true);
    expect(migrated.type).toBe("lake");
    expect(migrated.boundary.kind).toBe("box");
  });
});
