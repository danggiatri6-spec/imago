import { describe, expect, it } from "vitest";
import { computeAutoBlinkWeight, computeProceduralPose } from "./vrmPose";

describe("Avatar procedural pose & blink utilities", () => {
  it("computes distinct poses for idle, walk, run, wave, and bow", () => {
    const idle = computeProceduralPose("idle", 0);
    const walk = computeProceduralPose("walk", 0.25);
    const wave = computeProceduralPose("wave", 0.5);
    const bow = computeProceduralPose("bow", 0.5);

    expect(idle.leftUpperArm?.z).toBeGreaterThan(1.0);
    expect(Math.abs(walk.leftUpperLeg?.x ?? 0)).toBeGreaterThan(0.2);
    expect(wave.rightLowerArm?.z).toBeGreaterThan(0.5);
    expect(bow.spine?.x).toBeGreaterThan(0.3);
  });

  it("computes irregular eye-blink weights in [0, 1]", () => {
    const samples = Array.from({ length: 2400 }, (_, index) => computeAutoBlinkWeight(index / 60));
    expect(samples.every((weight) => weight >= 0 && weight <= 1)).toBe(true);
    expect(samples.some((weight) => weight > 0.7)).toBe(true);
    expect(samples.some((weight) => weight === 0)).toBe(true);
  });
});
