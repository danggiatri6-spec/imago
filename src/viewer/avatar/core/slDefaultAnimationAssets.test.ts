import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseSlBvh } from "./slBvhLoader";
import { SL_DEFAULT_ANIMATION_ASSETS } from "./slDefaultAnimationAssets";

describe("bundled SL default animation assets", () => {
  it("keeps unique ids and official UUIDs and points to real BVH files", () => {
    const ids = new Set<string>();
    const uuids = new Set<string>();
    for (const asset of SL_DEFAULT_ANIMATION_ASSETS) {
      expect(ids.has(asset.id)).toBe(false);
      expect(uuids.has(asset.uuid)).toBe(false);
      ids.add(asset.id);
      uuids.add(asset.uuid);
      expect(asset.uuid).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
      expect(fs.existsSync(path.resolve(process.cwd(), "public/animations/sl", asset.bvhFile))).toBe(true);
    }
  });

  it("parses every bundled clip and maps at least one SL body joint", () => {
    for (const asset of SL_DEFAULT_ANIMATION_ASSETS) {
      const file = path.resolve(process.cwd(), "public/animations/sl", asset.bvhFile);
      const clip = parseSlBvh(fs.readFileSync(file, "utf8"), asset.bvhFile);
      expect(clip.frameCount, asset.id).toBeGreaterThanOrEqual(asset.id === "fly-slow" ? 1 : 2);
      expect(clip.frameTime, asset.id).toBeGreaterThan(0);
      expect(clip.joints.some((joint) => joint.boneId !== null), asset.id).toBe(true);
    }
  });

  it("preserves one-shot and viewer auto-stop semantics", () => {
    expect(SL_DEFAULT_ANIMATION_ASSETS.find((asset) => asset.id === "talk")?.looped).toBe(false);
    expect(SL_DEFAULT_ANIMATION_ASSETS.find((asset) => asset.id === "sit-to-stand")?.looped).toBe(false);
    expect(SL_DEFAULT_ANIMATION_ASSETS.find((asset) => asset.id === "land")?.viewerAutoStop).toBe(true);
    expect(SL_DEFAULT_ANIMATION_ASSETS.find((asset) => asset.id === "stand-1")?.viewerAutoStop).toBe(true);
  });
});
