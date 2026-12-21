import { describe, expect, it } from "vitest";
import { computeAutoBlinkWeight, computeProceduralPose } from "./vrmPose";
import { validateVrmaFile, validateVrmFile } from "./vrmUtils";

describe("VRM & VRMA Avatar utilities & procedural pose", () => {
  it("validates .vrm extension and size budget", () => {
    expect(validateVrmFile("hero.vrm", 4 * 1024 * 1024)).toEqual({ valid: true });
    expect(validateVrmFile("model.glb", 1024).valid).toBe(false);
    expect(validateVrmFile("huge.vrm", 40 * 1024 * 1024, 25).valid).toBe(false);
  });

  it("validates .vrma external animation extension and size budget", () => {
    expect(validateVrmaFile("dance.vrma", 512 * 1024)).toEqual({ valid: true });
    expect(validateVrmaFile("dance.fbx", 1024).valid).toBe(false);
    expect(validateVrmaFile("huge.vrma", 20 * 1024 * 1024, 10).valid).toBe(false);
  });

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

  it("computes periodic eye-blink weights in [0, 1]", () => {
    expect(computeAutoBlinkWeight(1.0)).toBe(0);
    const midBlink = computeAutoBlinkWeight(4.035);
    expect(midBlink).toBeGreaterThan(0.7);
    expect(midBlink).toBeLessThanOrEqual(1);
  });
});

describe("everyday idle stand variants", () => {
  it("produces four distinct low-amplitude standing poses", () => {
    const poses = [0, 1, 2, 3].map((variant) => computeProceduralPose("idle", 1.2, false, variant));
    const signatures = poses.map((pose) => JSON.stringify(pose));
    expect(new Set(signatures).size).toBe(4);
  });
});
