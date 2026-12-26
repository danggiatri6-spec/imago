import { describe, expect, it } from "vitest";
import { carveLakeBasin, carveStreamChannel, createTerrainV2FromHeightfield, generateTerrainV2 } from "./terrainStudioV2";
import { createSceneManifestV2, encodeHeightmapPng, encodeSplatmapPng, serializeSceneV2, serializeWaterV2 } from "./scenePackV2";

describe("Terrain Studio v2 core", () => {
  it("generates normalized deterministic height and normalized RGB splat weights", () => {
    const a = generateTerrainV2({ resolution: 256, preset: "coral-island", seed: 123 });
    const b = generateTerrainV2({ resolution: 256, preset: "coral-island", seed: 123 });
    expect(a.heights).toHaveLength(256 * 256);
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
    expect(Array.from(a.heights).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
    for (let i = 0; i < a.heights.length; i++) {
      const sum = a.splatWeights[i * 3] + a.splatWeights[i * 3 + 1] + a.splatWeights[i * 3 + 2];
      expect(sum).toBeCloseTo(1, 4);
    }
  });
  it("depresses a lake basin and carves a stream channel", () => {
    const terrain = generateTerrainV2({ resolution: 256, preset: "alpine-lake", seed: 9, smoothingIterations: 0 });
    const center = 128 * 256 + 128;
    const beforeLake = terrain.heights[center];
    carveLakeBasin(terrain, { center: { x: 0, z: 0 }, radiusMeters: 24, depthMeters: 4 });
    expect(terrain.heights[center]).toBeLessThan(beforeLake);
    const beforeStream = terrain.heights[128 * 256 + 160];
    carveStreamChannel(terrain, {
      points: [{ x: -70, z: 0 }, { x: -25, z: 0 }, { x: 25, z: 0 }, { x: 70, z: 0 }],
      widthMeters: 12,
    });
    expect(terrain.heights[128 * 256 + 160]).toBeLessThan(beforeStream);
  });
  it("applies lake and stream stamps relative to an offset terrain patch center", () => {
    const terrain = generateTerrainV2({ resolution: 256, sizeMeters: 64, preset: "alpine-lake", seed: 17, smoothingIterations: 0 });
    terrain.centerMeters = { x: 120, z: -45 };
    const centerIndex = 128 * 256 + 128;
    const beforeLake = terrain.heights[centerIndex];
    carveLakeBasin(terrain, { center: { x: 120, z: -45 }, radiusMeters: 12, depthMeters: 3 });
    expect(terrain.heights[centerIndex]).toBeLessThan(beforeLake);
    const streamIndex = 128 * 256 + 168;
    const beforeStream = terrain.heights[streamIndex];
    carveStreamChannel(terrain, {
      points: [{ x: 90, z: -45 }, { x: 110, z: -45 }, { x: 130, z: -45 }, { x: 150, z: -45 }],
      widthMeters: 10,
    });
    expect(terrain.heights[streamIndex]).toBeLessThan(beforeStream);
  });

  it("maps an absolute lake elevation against the terrain's actual vertical range", () => {
    const source = Float32Array.from({ length: 32 * 32 }, (_, i) => 10 + (i % 32) * (8 / 31));
    const terrain = createTerrainV2FromHeightfield(source, 32, 256, 0);
    terrain.heights.fill(1);
    carveLakeBasin(terrain, { center: { x: 0, z: 0 }, radiusMeters: 32, depthMeters: 2, elevationMeters: 14 });
    const center = terrain.heights[16 * 32 + 16];
    expect(center).toBeLessThanOrEqual(0.5);
    expect(center).toBeGreaterThanOrEqual(0);
  });
  it("serializes backward-compatible ocean plus lakes and streams and a v2 scene manifest", async () => {
    const water = JSON.parse(serializeWaterV2({
      ocean: { enabled: true, levelMeters: 2, shallowColor: "#22c9bd", deepColor: "#034", waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true },
      lakes: [{ id: "lake-1", center: { x: 1, z: 2 }, radiusMeters: 20, elevationMeters: 3, rippleStrength: 0.2 }],
      streams: [{ id: "stream-1", points: [{ x: 0, z: 0 }, { x: 2, z: 1 }, { x: 4, z: 2 }], widthMeters: 5, flowSpeed: 1, foamIntensity: 0.4 }],
    }));
    expect(water).toMatchObject({ enabled: true, levelY: 2, ocean: { enabled: true }, lakes: [{ id: "lake-1" }], streams: [{ id: "stream-1" }] });
    const terrain = generateTerrainV2({ resolution: 256, preset: "coral-island" });
    const manifest = createSceneManifestV2(terrain, [-5, 80], { skySource: "custom", weather: "clear", timeOfDay: 12, fogDensity: 0.01 });
    const heightPng = encodeHeightmapPng(terrain);
    const splatPng = encodeSplatmapPng(terrain);
    expect(heightPng.type).toBe("image/png");
    expect(splatPng.type).toBe("image/png");
    const heightHeader = new Uint8Array(await heightPng.arrayBuffer()).slice(24, 26);
    const splatHeader = new Uint8Array(await splatPng.arrayBuffer()).slice(24, 26);
    expect(Array.from(heightHeader)).toEqual([8, 0]); // 8-bit grayscale
    expect(Array.from(splatHeader)).toEqual([8, 2]); // 8-bit RGB
    expect(JSON.parse(serializeSceneV2(manifest))).toMatchObject({
      version: 2,
      terrain: { heightmap: "terrain/heightmap.png", splatmap: "terrain/splatmap.png", resolution: 256 },
      water: "water/water.json",
    });
    expect(() => serializeSceneV2({ ...manifest, environment: { ...manifest.environment, timeOfDay: 25 } })).toThrow();
  });
});
