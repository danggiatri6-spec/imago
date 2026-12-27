import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { parseSlBvh, sampleSlBvhQuaternions } from "./slBvhLoader";
import { SL_INTERNAL_ANIMATIONS } from "./slInternalAnimations";

describe("SL/OpenSim BVH animation loader", () => {
  it("parses official avatar_walk.bvh and samples SL Z-up bone quaternions", () => {
    const bvhPath = path.resolve(process.cwd(), "public/animations/sl/avatar_walk.bvh");
    const text = fs.readFileSync(bvhPath, "utf8");
    const clip = parseSlBvh(text, "avatar_walk.bvh");

    expect(clip.frameCount).toBeGreaterThan(10);
    expect(clip.frameTime).toBeGreaterThan(0);

    const sample = sampleSlBvhQuaternions(clip, 0.25, "sl-zup");
    expect(sample.pelvis).toBeDefined();
    expect(sample.leftUpperArm).toBeDefined();
    expect(sample.rightUpperArm).toBeDefined();
    expect(sample.leftUpperLeg).toBeDefined();
    expect(sample.rightUpperLeg).toBeDefined();
    expect(sample.head).toBeDefined();
  });

  it("returns rotation deltas relative to frame-zero reference pose", () => {
    const clip = { name: "reference-delta-test", frameTime: 0.1, frameCount: 3,
      joints: [{ boneId: "pelvis" as const, rawName: "hip", hasPosition: false, rotOrder: "ZXY" as const, channelOffset: 0, channelCount: 3 }],
      frames: [Float32Array.from([30, 0, 0]), Float32Array.from([40, 0, 0]), Float32Array.from([50, 0, 0])],
    };
    const sampled = sampleSlBvhQuaternions(clip, 0, "bvh-yup", true);
    const euler = new THREE.Euler().setFromQuaternion(sampled.pelvis!, "ZXY");
    expect(THREE.MathUtils.radToDeg(euler.z)).toBeCloseTo(10, 3);
  });

  it("returns identity after a non-looping gesture has completed", () => {
    const clip = { name: "one-shot-test", frameTime: 0.1, frameCount: 3,
      joints: [{ boneId: "pelvis" as const, rawName: "hip", hasPosition: false, rotOrder: "ZXY" as const, channelOffset: 0, channelCount: 3 }],
      frames: [Float32Array.from([0, 0, 0]), Float32Array.from([15, 0, 0]), Float32Array.from([25, 0, 0])],
    };
    const sampled = sampleSlBvhQuaternions(clip, 1, "bvh-yup", false);
    expect(sampled.pelvis?.angleTo(new THREE.Quaternion())).toBeCloseTo(0, 6);
  });

  it("rejects truncated BVH frames instead of silently accepting partial channel data", () => {
    const malformed = `HIERARCHY
ROOT hip
{
  OFFSET 0 0 0
  CHANNELS 3 Xrotation Yrotation Zrotation
}
MOTION
Frames: 1
Frame Time: 0.033333
0 10
`;
    expect(() => parseSlBvh(malformed)).toThrow(/expected 3/);
  });

  it("rejects a mismatch between declared and parsed frame counts", () => {
    const malformed = `HIERARCHY
ROOT hip
{
  OFFSET 0 0 0
  CHANNELS 3 Xrotation Yrotation Zrotation
}
MOTION
Frames: 2
Frame Time: 0.033333
0 0 0
`;
    expect(() => parseSlBvh(malformed)).toThrow(/declares 2 frames but contains 1/);
  });

  it("rejects non-finite channel values", () => {
    const malformed = `HIERARCHY
ROOT hip
{
  OFFSET 0 0 0
  CHANNELS 3 Xrotation Yrotation Zrotation
}
MOTION
Frames: 1
Frame Time: 0.033333
0 NaN 0
`;
    expect(() => parseSlBvh(malformed)).toThrow(/Invalid numeric data/);
  });

  it("loads and samples every BVH asset exposed as a playable SL internal animation", () => {
    for (const animation of SL_INTERNAL_ANIMATIONS) {
      const bvhPath = path.resolve(process.cwd(), "public/animations/sl", animation.bvhFile);
      expect(fs.existsSync(bvhPath), `missing BVH asset for ${animation.id}: ${animation.bvhFile}`).toBe(true);
      const clip = parseSlBvh(fs.readFileSync(bvhPath, "utf8"), animation.bvhFile);
      expect(clip.frameCount, animation.id).toBeGreaterThan(0);
      expect(clip.joints.some((joint) => joint.boneId !== null), animation.id).toBe(true);
      const sample = sampleSlBvhQuaternions(clip, Math.min(0.2, clip.frameTime), "sl-zup", animation.looped);
      expect(Object.keys(sample).length, animation.id).toBeGreaterThan(10);
      for (const quaternion of Object.values(sample)) {
        expect(Number.isFinite(quaternion?.x), `x component for ${animation.id}`).toBe(true);
        expect(Number.isFinite(quaternion?.y), `y component for ${animation.id}`).toBe(true);
        expect(Number.isFinite(quaternion?.z), `z component for ${animation.id}`).toBe(true);
        expect(Number.isFinite(quaternion?.w), `w component for ${animation.id}`).toBe(true);
      }
    }
  });

  it("parses avatar_stand.bvh and avatar_fly.bvh cleanly", () => {
    for (const file of ["avatar_stand.bvh", "avatar_fly.bvh", "avatar_sit.bvh"]) {
      const text = fs.readFileSync(
        path.resolve(process.cwd(), "public/animations/sl", file),
        "utf8",
      );
      const clip = parseSlBvh(text, file);
      expect(clip.frameCount).toBeGreaterThan(0);
      const sample = sampleSlBvhQuaternions(clip, 0.1, "sl-zup");
      expect(Object.keys(sample).length).toBeGreaterThan(10);
    }
  });
});
