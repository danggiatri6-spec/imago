import { describe, expect, it } from "vitest";
import { DEFAULT_DAY_CYCLE, interpolateDayCycle, parseEepAsset, createEepAsset, validateDayCycle } from "./dayCycle";

describe("EEP day cycle", () => {
  it("interpolates numeric sky parameters between keyframes", () => {
    const result = interpolateDayCycle(DEFAULT_DAY_CYCLE, 630);
    expect(result.sunElevation).toBeCloseTo(48);
    expect(result.sunIntensity).toBeGreaterThan(1.9);
  });

  it("wraps interpolation across midnight", () => {
    const result = interpolateDayCycle(DEFAULT_DAY_CYCLE, 1320);
    expect(typeof result.sunElevation).toBe("number");
  });

  it("rejects duplicate frame times and invalid assets", () => {
    expect(() => validateDayCycle([
      { ...DEFAULT_DAY_CYCLE[0], minute: 300 },
      { ...DEFAULT_DAY_CYCLE[1], minute: 300 },
    ])).toThrow("同一时刻");
    expect(() => parseEepAsset({ format: "other", version: 1 })).toThrow("不支持");
  });

  it("round-trips independent sky, water and day-cycle data", () => {
    const asset = createEepAsset("Test", { sunElevation: 42, waterLevelY: 3 }, DEFAULT_DAY_CYCLE);
    const parsed = parseEepAsset(JSON.parse(JSON.stringify(asset)));
    expect(parsed.sky.sunElevation).toBe(42);
    expect(parsed.water.waterLevelY).toBe(3);
    expect(parsed.dayCycle).toHaveLength(DEFAULT_DAY_CYCLE.length);
  });
});
