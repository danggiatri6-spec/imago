import { describe, expect, it } from "vitest";
import { DEFAULT_MULTI_WATER_CONFIG, sampleWaterAt } from "./multiWaterSystem";

describe("multiWaterSystem", () => {
  it("resolves elevated local lake above global ocean at lake coordinates", () => {
    const hit = sampleWaterAt(-12, -10, -0.22, DEFAULT_MULTI_WATER_CONFIG);
    expect(hit).not.toBeNull();
    expect(hit?.type).toBe("lake");
    expect(hit?.levelY).toBeCloseTo(1.15, 2);
  });

  it("falls back to global ocean outside lakes and rivers", () => {
    const hit = sampleWaterAt(45, 45, -0.22, DEFAULT_MULTI_WATER_CONFIG);
    expect(hit).not.toBeNull();
    expect(hit?.type).toBe("ocean");
    expect(hit?.levelY).toBeCloseTo(-0.22, 2);
  });

  it("returns null when ocean, lakes, and rivers are all disabled", () => {
    const hit = sampleWaterAt(-12, -10, -0.22, {
      oceanEnabled: false,
      lakes: DEFAULT_MULTI_WATER_CONFIG.lakes.map((l) => ({ ...l, enabled: false })),
      rivers: DEFAULT_MULTI_WATER_CONFIG.rivers.map((r) => ({ ...r, enabled: false })),
    });
    expect(hit).toBeNull();
  });
});
