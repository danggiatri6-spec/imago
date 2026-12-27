import { describe, expect, it } from "vitest";
import { generateTerrainHeightfield, sampleTerrainHeight } from "./terrainEngine";
import {
  createBirchGeometrySet,
  createFernGeometrySet,
  createPineGeometrySet,
  createShrubGeometrySet,
  createSpruceGeometrySet,
  FOREST_GLADE_CLEAR_HALF,
  generateForestGladePlacements,
  isOutsideForestGladeClearing,
  resolveForestGladeConfig,
} from "./treegen";

describe("treegen forest_glade ecosystem", () => {
  it("resolves inrealm2 scene_revisions.manifest_json contract fields cleanly", () => {
    const resolved = resolveForestGladeConfig({
      scene_kind: "base",
      ground_type: "forest_glade",
      sky_preset: "sl-annan-golden",
      env_settings: { sunElevation: 32, cloudDensity: 0.35 },
    });

    expect(resolved.isForestGlade).toBe(true);
    expect(resolved.sceneKind).toBe("base");
    expect(resolved.groundType).toBe("forest_glade");
    expect(resolved.skyPreset).toBe("sl-annan-golden");
    expect(resolved.clearHalfMeters).toBe(34);
    expect(resolved.envSettings).toEqual({ sunElevation: 32, cloudDensity: 0.35 });

    const other = resolveForestGladeConfig({ scene_kind: "full", ground_type: "island" });
    expect(other.isForestGlade).toBe(false);
    expect(other.sceneKind).toBe("full");
  });

  it("places all trees and understory strictly outside the central 68x68m clearing", () => {
    const heights = generateTerrainHeightfield(97, 96, "forest-glade", 42);
    const sampleHeight = (x: number, z: number) => sampleTerrainHeight(heights, 97, 96, x, z);

    const placements = generateForestGladePlacements({
      clearHalfMeters: FOREST_GLADE_CLEAR_HALF,
      terrainHalfBound: 46.5,
      treeCount: 132,
      understoryCount: 168,
      seed: 20261227,
      sampleHeight,
    });

    expect(placements.length).toBeGreaterThan(250);
    const speciesSeen = new Set(placements.map((p) => p.species));
    expect(speciesSeen.has("spruce")).toBe(true);
    expect(speciesSeen.has("pine")).toBe(true);
    expect(speciesSeen.has("birch")).toBe(true);
    expect(speciesSeen.has("shrub")).toBe(true);
    expect(speciesSeen.has("fern")).toBe(true);

    for (const p of placements) {
      expect(isOutsideForestGladeClearing(p.x, p.z, FOREST_GLADE_CLEAR_HALF)).toBe(true);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeGreaterThan(34);
      expect(p.y).toBeCloseTo(sampleHeight(p.x, p.z), 5);
      expect(p.rotY).toBeGreaterThanOrEqual(0);
      expect(p.rotY).toBeLessThanOrEqual(Math.PI * 2);
      expect(p.scale).toBeGreaterThan(0.5);
      expect(p.scale).toBeLessThan(1.6);
    }
  });

  it("is deterministic for the same seed", () => {
    const a = generateForestGladePlacements({ seed: 777, terrainHalfBound: 46 });
    const b = generateForestGladePlacements({ seed: 777, terrainHalfBound: 46 });
    expect(a).toEqual(b);
  });

  it("generates an open, gently undulating walkable 68x68m clearing for forest-glade terrain", () => {
    const heights = generateTerrainHeightfield(97, 96, "forest-glade", 42);
    let minClearing = Infinity;
    let maxClearing = -Infinity;
    let maxOuter = -Infinity;

    for (let z = -34; z <= 34; z += 4) {
      for (let x = -34; x <= 34; x += 4) {
        const y = sampleTerrainHeight(heights, 97, 96, x, z);
        if (Math.abs(x) <= 28 && Math.abs(z) <= 28) {
          minClearing = Math.min(minClearing, y);
          maxClearing = Math.max(maxClearing, y);
        }
      }
    }
    for (let x = -46; x <= 46; x += 2) {
      maxOuter = Math.max(maxOuter, sampleTerrainHeight(heights, 97, 96, x, 46));
    }

    expect(minClearing).toBeGreaterThan(0.6);
    expect(maxClearing - minClearing).toBeLessThan(0.4);
    expect(maxOuter).toBeGreaterThan(maxClearing);
  });

  it("builds valid merged geometry sets with position, normal, and vertex AO colors", () => {
    const builders = [
      createSpruceGeometrySet,
      createPineGeometrySet,
      createBirchGeometrySet,
      createShrubGeometrySet,
      createFernGeometrySet,
    ];
    for (const build of builders) {
      const set = build();
      for (const geom of [set.trunk, set.foliage]) {
        expect(geom.getAttribute("position").count).toBeGreaterThan(0);
        expect(geom.getAttribute("normal").count).toBe(geom.getAttribute("position").count);
        expect(geom.getAttribute("color").count).toBe(geom.getAttribute("position").count);
        geom.dispose();
      }
    }
  });
});
