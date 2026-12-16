import { describe, expect, it } from "vitest";
import {
  CameraUnderwaterStateMachine,
  UNDERWATER_OPTICAL_PRESETS,
  computeBeerLambertTransmittance,
  resolveM5CausticsQuality,
  sampleWaveSynchronizedCaustics,
} from "./waterM4M5";

describe("Water M4 (Underwater Optics) & M5 (Wave-Synchronized Caustics)", () => {
  it("computes physically valid Beer-Lambert RGB absorption (red attenuates faster than blue)", () => {
    const deep = UNDERWATER_OPTICAL_PRESETS["deep-ocean"];
    const [tR, tG, tB] = computeBeerLambertTransmittance(deep.absorptionRgb, 5.0);
    expect(tR).toBeLessThan(tG);
    expect(tG).toBeLessThan(tB);
    expect(tB).toBeLessThanOrEqual(1);
    expect(tR).toBeGreaterThan(0);
  });

  it("prevents camera surface-crossing flicker using ±0.08m hysteresis band", () => {
    const sm = new CameraUnderwaterStateMachine(0.08);
    // Slight wave ripple crossing within ±0.05m must NOT trigger underwater flip
    const s1 = sm.update(-0.04, 0.0, 0.016);
    expect(s1.isUnderwater).toBe(false);

    // Diving past 0.08m enters underwater cleanly
    const s2 = sm.update(-0.25, 0.0, 0.1);
    expect(s2.isUnderwater).toBe(true);
    expect(s2.submersionFactor).toBeGreaterThan(0.5);

    // Rising to +0.03m (still inside hysteresis band) remains stable underwater
    const s3 = sm.update(0.03, 0.0, 0.016);
    expect(s3.isUnderwater).toBe(true);

    // Rising clearly above surface exits underwater smoothly
    const s4 = sm.update(0.25, 0.0, 0.2);
    expect(s4.isUnderwater).toBe(false);
  });

  it("disables expensive M5 caustics on Low quality tier and attenuates caustics smoothly with depth", () => {
    const preset = UNDERWATER_OPTICAL_PRESETS["tropical-clear"];
    expect(resolveM5CausticsQuality("low", preset).enabled).toBe(false);
    expect(resolveM5CausticsQuality("high", preset).enabled).toBe(true);

    const shallow = sampleWaveSynchronizedCaustics(2.0, 3.0, 1.0, 1.5, 1.0);
    const veryDeep = sampleWaveSynchronizedCaustics(2.0, 3.0, 10.0, 1.5, 1.0);
    expect(shallow).toBeGreaterThan(veryDeep);
    expect(sampleWaveSynchronizedCaustics(2.0, 3.0, 0.0, 1.5, 1.0)).toBe(0);
  });
});
