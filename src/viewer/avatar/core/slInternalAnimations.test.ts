import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { SL_INTERNAL_ANIMATIONS, getSlInternalAnimation, isSlGestureLooped } from "./slInternalAnimations";
import { parseSlBvh, sampleSlBvhQuaternions } from "./slBvhLoader";

describe("Second Life internal animation registry", () => {
  it("keeps unique UUIDs and maps every bundled BVH asset to an existing file", () => {
    const ids = new Set<string>();
    const uuids = new Set<string>();
    for (const animation of SL_INTERNAL_ANIMATIONS) {
      expect(ids.has(animation.id)).toBe(false);
      expect(uuids.has(animation.uuid)).toBe(false);
      ids.add(animation.id);
      uuids.add(animation.uuid);
      expect(animation.uuid).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
      expect(fs.existsSync(path.resolve(process.cwd(), "public/animations/sl", animation.bvhFile))).toBe(true);
    }
  });

  it("parses and samples every registered SL default animation", () => {
    for (const animation of SL_INTERNAL_ANIMATIONS) {
      const text = fs.readFileSync(
        path.resolve(process.cwd(), "public/animations/sl", animation.bvhFile),
        "utf8",
      );
      const clip = parseSlBvh(text, animation.bvhFile);
      expect(clip.frameCount, animation.id).toBeGreaterThan(0);
      const sampled = sampleSlBvhQuaternions(clip, 0.1, "sl-zup", animation.looped && !animation.viewerAutoStop);
      expect(Object.keys(sampled).length, animation.id).toBeGreaterThanOrEqual(18);
    }
  });

  it("exposes SL metadata and viewer auto-stop semantics", () => {
    expect(getSlInternalAnimation("walk")?.priority).toBe(3);
    expect(getSlInternalAnimation("sit")?.priority).toBe(4);
    expect(getSlInternalAnimation("bow")?.looped).toBe(false);
    expect(getSlInternalAnimation("prejump")?.viewerAutoStop).toBe(true);
    expect(isSlGestureLooped("bow")).toBe(false);
    expect(isSlGestureLooped("jump-charge")).toBe(false);
    expect(isSlGestureLooped("walk")).toBe(true);
  });

  it("returns a one-shot BVH animation to its rest pose after its final frame", () => {
    const clip = parseSlBvh(`HIERARCHY
ROOT hip
{
  OFFSET 0 0 0
  CHANNELS 3 Zrotation Xrotation Yrotation
}
MOTION
Frames: 3
Frame Time: 0.1
0 0 0
20 0 0
40 0 0
`, "one-shot-test.bvh");
    const beforeEnd = sampleSlBvhQuaternions(clip, 0.05, "bvh-yup", false);
    const afterEnd = sampleSlBvhQuaternions(clip, 1, "bvh-yup", false);
    expect(beforeEnd.pelvis).toBeDefined();
    expect(afterEnd.pelvis).toBeDefined();
    expect(afterEnd.pelvis!.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
  });
});
