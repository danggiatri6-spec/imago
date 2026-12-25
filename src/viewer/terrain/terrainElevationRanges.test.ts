import { describe, expect, it } from "vitest";
import { DEFAULT_ELEVATION_RANGES, normalizeTerrainElevationRanges } from "./terrainTextures";

describe("eight-layer terrain elevation ranges", () => {
  it("keeps all seven boundaries strictly increasing and within the supported range", () => {
    const normalized = normalizeTerrainElevationRanges({
      ...DEFAULT_ELEVATION_RANGES,
      level1To2: 10,
      level2To3: 10,
      level3To4: 10,
      level4To5: 10,
      level5To6: 10,
      level6To7: 10,
      level7To8: 10,
      blendWidth: 8,
    });
    const values = [
      normalized.level1To2, normalized.level2To3, normalized.level3To4,
      normalized.level4To5, normalized.level5To6, normalized.level6To7,
      normalized.level7To8,
    ];
    expect(values.every((value) => value >= -1.5 && value <= 10)).toBe(true);
    for (let i = 1; i < values.length; i++) expect(Number((values[i] - values[i - 1]).toFixed(2))).toBeGreaterThanOrEqual(0.01);
    expect(normalized.blendWidth).toBe(3);
  });

  it("replaces non-finite boundaries with defaults", () => {
    const normalized = normalizeTerrainElevationRanges({
      ...DEFAULT_ELEVATION_RANGES,
      level3To4: Number.NaN,
    });
    expect(Number.isFinite(normalized.level3To4)).toBe(true);
  });
});
