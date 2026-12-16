import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { applyAnimeBeautyProportionsToVrm, AVATAR_STYLE_SPECS, stylizeSkinRgbaPixels } from "./avatarStyleConverter";

describe("avatarStyleConverter", () => {
  it("preserves pixels identically in realistic mode", () => {
    const src = new Uint8ClampedArray([210, 165, 138, 255, 140, 102, 82, 255]);
    const out = stylizeSkinRgbaPixels(src, "realistic");
    expect(Array.from(out)).toEqual(Array.from(src));
  });

  it("softens and warms realistic skin in semi-realistic mode", () => {
    const src = new Uint8ClampedArray([180, 132, 108, 255]);
    const out = stylizeSkinRgbaPixels(src, "semi-realistic");
    expect(out[0]!).toBeGreaterThan(src[0]!);
    expect(out[3]!).toBe(255);
  });

  it("quantizes skin tones into crisp cel bands in comic mode", () => {
    const src = new Uint8ClampedArray([183, 134, 111, 255, 92, 66, 54, 255]);
    const out = stylizeSkinRgbaPixels(src, "comic");
    expect(AVATAR_STYLE_SPECS.comic.toonBands).toBe(3);
    // Comic quantization snaps RGB values to 5-level step multiples (~63.75)
    expect(out[0]!).not.toBe(src[0]!);
    expect(out[3]!).toBe(255);
  });

  it("applies and cleanly restores anime beauty proportions (head, eyes, legs) on VRM bones", () => {
    const head = new THREE.Object3D();
    const leftEye = new THREE.Object3D();
    const leftUpperLeg = new THREE.Object3D();
    const bones: Record<string, THREE.Object3D> = { head, leftEye, leftUpperLeg };
    const vrmMock = {
      scene: new THREE.Group(),
      humanoid: { getNormalizedBoneNode: (n: string) => bones[n] ?? null },
    };

    applyAnimeBeautyProportionsToVrm(vrmMock, true);
    expect(head.scale.x).toBeGreaterThan(1.1);
    expect(leftEye.scale.y).toBeGreaterThan(1.2);
    expect(leftUpperLeg.scale.y).toBeGreaterThan(1.1);

    applyAnimeBeautyProportionsToVrm(vrmMock, false);
    expect(head.scale.x).toBeCloseTo(1);
    expect(leftEye.scale.y).toBeCloseTo(1);
    expect(leftUpperLeg.scale.y).toBeCloseTo(1);
  });
});
