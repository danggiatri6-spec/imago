import { describe, expect, it } from "vitest";
import { getQualitySettings, resolveReducedMotion } from "./quality";

describe("viewer quality settings", () => {
  it("disables shadows, post-processing and caps DPR on low quality preset", () => {
    const low = getQualitySettings("low", false);
    expect(low.shadows).toBe(false);
    expect(low.postProcessing).toBe(false);
    expect(low.shadowMapSize).toBe(512);
    expect(low.anisotropy).toBe(1);
    expect(low.dpr).toEqual([1, 1]);
  });

  it("scales DPR for mobile devices while preserving high desktop settings", () => {
    const highDesktop = getQualitySettings("high", false, false);
    const highMobile = getQualitySettings("high", false, true);
    expect(highDesktop.dpr).toEqual([1, 2]);
    expect(highDesktop.shadowMapSize).toBe(2048);
    expect(highMobile.dpr).toEqual([1, 1.25]);
  });

  it("propagates reducedMotion preference and resolves system/on/off overrides", () => {
    const high = getQualitySettings("high", true);
    expect(high.shadows).toBe(true);
    expect(high.reducedMotion).toBe(true);

    expect(resolveReducedMotion("system", true)).toBe(true);
    expect(resolveReducedMotion("system", false)).toBe(false);
    expect(resolveReducedMotion("on", false)).toBe(true);
    expect(resolveReducedMotion("off", true)).toBe(false);
  });
});
