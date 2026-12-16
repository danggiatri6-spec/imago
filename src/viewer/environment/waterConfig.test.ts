import { describe, expect, it } from "vitest";
import {
  DEFAULT_WATER_SPEC,
  extractWaterObstacles,
  getReflectionResolutionForQuality,
  getWaterSegmentsForQuality,
  normalizeWaterSpec,
  WATER_MODE_PRESETS,
} from "./waterConfig";

describe("waterConfig", () => {
  it("scales mesh segments and planar reflection resolution across quality presets", () => {
    expect(getWaterSegmentsForQuality("low")).toBe(48);
    expect(getWaterSegmentsForQuality("medium")).toBe(96);
    expect(getWaterSegmentsForQuality("high")).toBe(160);

    expect(getReflectionResolutionForQuality("low")).toBe(0);
    expect(getReflectionResolutionForQuality("medium")).toBe(512);
    expect(getReflectionResolutionForQuality("high")).toBe(1024);
  });

  it("provides distinct presets for ocean, lake, river, and rain-ground modes", () => {
    expect(WATER_MODE_PRESETS.ocean.waveHeight).toBeGreaterThan(0.3);
    expect(WATER_MODE_PRESETS.lake.mode).toBe("lake");
    expect(WATER_MODE_PRESETS.river.flowSpeed).toBeGreaterThan(1);
    expect(WATER_MODE_PRESETS["rain-ground"].rainIntensity).toBeGreaterThan(0.5);
  });

  it("extracts solid obstacle footprints for shoreline foam and river wakes", () => {
    const obstacles = extractWaterObstacles([
      { id: "m1", type: "box", position: { x: 2, y: 1, z: -3 }, scale: { x: 2, y: 3, z: 2 }, color: "#fff" },
      { id: "ring", type: "torus", position: { x: 0, y: 2, z: 0 }, color: "#fff" },
    ]);
    expect(obstacles).toHaveLength(1);
    expect(obstacles[0]).toEqual({ x: 2, z: -3, radius: 1.35 });
  });

  it("clamps extreme or invalid water parameters and normalizes flow direction", () => {
    const normalized = normalizeWaterSpec({
      mode: "river",
      size: 9999,
      waveHeight: 50,
      waveSpeed: -5,
      flowDirection: { x: 3, z: 4 },
      flowSpeed: 99,
      opacity: 2,
      fresnelPower: 100,
      rainIntensity: 5,
    });

    expect(normalized.size).toBe(1200);
    expect(normalized.waveHeight).toBe(1.5);
    expect(normalized.waveSpeed).toBe(0);
    expect(normalized.flowDirection?.x).toBeCloseTo(0.6);
    expect(normalized.flowDirection?.z).toBeCloseTo(0.8);
    expect(normalized.flowSpeed).toBe(6);
    expect(normalized.opacity).toBe(1);
    expect(normalized.fresnelPower).toBe(8);
    expect(normalized.rainIntensity).toBe(1);
    expect(DEFAULT_WATER_SPEC.mode).toBe("ocean");
  });
});
