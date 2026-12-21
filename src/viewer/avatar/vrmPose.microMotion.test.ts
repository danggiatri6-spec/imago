import { describe, expect, it } from "vitest";
import { computeAutoBlinkWeight, computeEyeSaccadeOffset, computeProceduralPose } from "./vrmPose";

describe("VRM procedural idle micro-motion", () => {
  it("keeps breathing and idle weight shifts subtle and finite", () => {
    for (const time of [0, 1, 2.7, 11.3, 90]) {
      const pose = computeProceduralPose("idle", time);
      expect(Number.isFinite(pose.spine?.x)).toBe(true);
      expect(Math.abs(pose.spine?.z ?? 0)).toBeLessThan(0.03);
      expect(Math.abs(pose.head?.z ?? 0)).toBeLessThan(0.03);
    }
  });

  it("uses an irregular deterministic blink schedule", () => {
    const samples = Array.from({ length: 1800 }, (_, i) => computeAutoBlinkWeight(i / 60));
    expect(Math.max(...samples)).toBeGreaterThan(0.9);
    expect(samples.filter((value) => value > 0.1).length).toBeGreaterThan(3);
    expect(computeAutoBlinkWeight(8.25)).toBe(computeAutoBlinkWeight(8.25));
  });

  it("adds brief eye saccades and respects reduced motion", () => {
    const offsets = Array.from({ length: 1200 }, (_, i) => computeEyeSaccadeOffset(i / 60));
    expect(offsets.some((offset) => Math.abs(offset.yaw) > 0.04)).toBe(true);
    expect(computeEyeSaccadeOffset(2, true)).toEqual({ pitch: 0, yaw: 0 });
  });
});
