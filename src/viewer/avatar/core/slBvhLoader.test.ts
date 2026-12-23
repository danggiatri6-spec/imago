import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseSlBvh, sampleSlBvhQuaternions } from "./slBvhLoader";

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
  it("holds the final authored pose after a non-looping clip ends", () => {
    const clip = {
      name: "one-shot",
      frameTime: 0.1,
      frameCount: 3,
      joints: [{ boneId: "head" as const, rawName: "Head", hasPosition: false, rotOrder: "XYZ" as const, channelOffset: 0, channelCount: 3 }],
      frames: [new Float32Array([0, 0, 0]), new Float32Array([0, 0, 15]), new Float32Array([0, 0, 45])],
    };
    const finalFrame = sampleSlBvhQuaternions(clip, 0.2, "bvh-yup", false).head;
    const afterEnd = sampleSlBvhQuaternions(clip, 5, "bvh-yup", false).head;
    expect(finalFrame).toBeDefined();
    expect(afterEnd).toBeDefined();
    expect(afterEnd!.angleTo(finalFrame!)).toBeLessThan(1e-6);
  });

});