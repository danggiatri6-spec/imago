import { describe, expect, it } from "vitest";
import { DEFAULT_DAY_CYCLE, interpolateDayCycle, parseEepAsset, createEepAsset, validateDayCycle, resolveSharedEnvironment, resolveSharedEnvironment } from "./dayCycle";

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
    expect(parsed.sky).not.toHaveProperty("waterMode");
    expect(parsed.water).toHaveProperty("waterMode", "ocean");
    expect(parsed.water.waterLevelY).toBe(3);
    expect(parsed.dayCycle).toHaveLength(DEFAULT_DAY_CYCLE.length);
  });
});


describe("shared EEP environment inheritance", () => {
  const region = createEepAsset("Region", { sunElevation: 35 }, DEFAULT_DAY_CYCLE);
  const parcel = createEepAsset("Parcel", { sunElevation: 5 }, DEFAULT_DAY_CYCLE);

  it("inherits the Region environment when Parcel storage contains its empty-object default", () => {
    expect(resolveSharedEnvironment({}, region)).toEqual(region);
    expect(resolveSharedEnvironment(null, region)).toEqual(region);
  });

  it("uses a valid Parcel override ahead of the Region environment", () => {
    expect(resolveSharedEnvironment(parcel, region)).toEqual(parcel);
  });

  it("falls back to the Region environment when a Parcel override is malformed", () => {
    expect(resolveSharedEnvironment({ format: "imago-eep", version: 1, sky: {}, water: {}, dayCycle: [] }, region)).toEqual(region);
  });

  it("returns null when neither scope has a valid environment", () => {
    expect(resolveSharedEnvironment({}, null)).toBeNull();
  });

  it("takes the short path when interpolating azimuth across north", () => {
    const frames = [
      { id: "midnight", minute: 0, label: "midnight", settings: { sunAzimuth: 10 } },
      { id: "evening", minute: 1200, label: "evening", settings: { sunAzimuth: 350 } },
    ];
    expect(interpolateDayCycle(frames, 1320).sunAzimuth).toBeCloseTo(0);
  });

  it("interpolates hexadecimal environment colors", () => {
    const frames = [
      { id: "a", minute: 0, label: "A", settings: { sunColor: "#000000" } },
      { id: "b", minute: 120, label: "B", settings: { sunColor: "#ffffff" } },
    ];
    expect(interpolateDayCycle(frames, 60).sunColor).toBe("#808080");
  });

  it("prefers a valid Parcel override and falls back to Region EEP", () => {
    const region = createEepAsset("Region", { sunElevation: 12 }, DEFAULT_DAY_CYCLE);
    const parcel = createEepAsset("Parcel", { sunElevation: 55 }, DEFAULT_DAY_CYCLE);
    expect(resolveSharedEnvironment(parcel, region)?.name).toBe("Parcel");
    expect(resolveSharedEnvironment({ format: "imago-eep", version: 99 }, region)?.name).toBe("Region");
  });
});
