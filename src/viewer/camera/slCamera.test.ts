import { describe, expect, it } from "vitest";
import {
  computeChatFaceFocusPose,
  computeFollowCameraPose,
  getSlCameraModeLabel,
  SCRIPTED_CAMERA_PRESETS,
  clampFlyAltitude,
  computeFlyVerticalSpeed,
  MAX_FLY_ALTITUDE_METERS,
  stepSpringArmDistance,
} from "./slCamera";

describe("SL 5-mode camera math", () => {
  it("positions Rear, Front, and Side follow cameras around the avatar accurately", () => {
    const avatar = { x: 0, y: 0, z: 0 };
    const rear = computeFollowCameraPose(avatar, 0, "rear", 4.0);
    const front = computeFollowCameraPose(avatar, 0, "front", 4.0);
    const side = computeFollowCameraPose(avatar, 0, "side", 4.0);

    expect(rear.position.z).toBeGreaterThan(3.5);
    expect(front.position.z).toBeLessThan(-3.5);
    expect(side.position.x).toBeGreaterThan(3.5);
    expect(rear.target.y).toBeCloseTo(1.66, 2);
    expect(rear.position.y).toBeCloseTo(1.98, 2);
  });

  it("provides human-readable labels and scripted camera presets", () => {
    expect(getSlCameraModeLabel("follow", "front")).toContain("Front");
    expect(getSlCameraModeLabel("follow", "free")).toContain("Free");
    expect(getSlCameraModeLabel("mouselook", "rear")).toContain("Mouselook");
    expect(getSlCameraModeLabel("alt-zoom", "rear")).toContain("Alt-Zoom");
    expect(getSlCameraModeLabel("scripted", "rear")).toContain("Scripted");
    expect(getSlCameraModeLabel("flycam", "rear")).toContain("Flycam");
    expect(SCRIPTED_CAMERA_PRESETS.length).toBeGreaterThanOrEqual(4);
  });

  it("focuses camera target on conversation partner face height when chatting", () => {
    const pose = computeChatFaceFocusPose(
      { x: 3.4, y: 0.2, z: -2.6 },
      { x: 0, y: 0, z: 0 },
      1.45,
    );
    expect(pose.target.x).toBeCloseTo(3.4, 3);
    expect(pose.target.y).toBeCloseTo(1.68, 3);
    expect(pose.target.z).toBeCloseTo(-2.6, 3);
    const horizDist = Math.hypot(pose.position.x - pose.target.x, pose.position.z - pose.target.z);
    expect(horizDist).toBeGreaterThan(1.3);
    expect(horizDist).toBeLessThan(1.7);
  });

  it("pulls spring-arm camera in rapidly on wall occlusion and relaxes gently", () => {
    const pulled = stepSpringArmDistance(4.4, 1.2, 0.05);
    const relaxed = stepSpringArmDistance(1.2, 4.4, 0.05);
    expect(pulled).toBeLessThan(2.5);
    expect(4.4 - pulled).toBeGreaterThan(relaxed - 1.2);
    expect(stepSpringArmDistance(4.0, 0.2, 0.05)).toBeGreaterThanOrEqual(0.55);
  });

  it("caps flying altitude at 4096 meters and scales vertical climb speed with altitude", () => {
    expect(MAX_FLY_ALTITUDE_METERS).toBe(4096);
    expect(clampFlyAltitude(-5)).toBe(0);
    expect(clampFlyAltitude(1200)).toBe(1200);
    expect(clampFlyAltitude(5000)).toBe(4096);
    expect(computeFlyVerticalSpeed(0)).toBeCloseTo(6.5, 2);
    expect(computeFlyVerticalSpeed(1000)).toBeGreaterThan(computeFlyVerticalSpeed(10));
    expect(computeFlyVerticalSpeed(4096, true)).toBeLessThanOrEqual(220);
  });
});
