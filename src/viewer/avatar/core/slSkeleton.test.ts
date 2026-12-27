import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { attachMissingSlBentoBones, indexSlBentoBones, SL_SKELETON_BONES } from "./slSkeleton";

describe("canonical SL Bento skeleton", () => {
  it("contains the complete 133-joint official definition", () => {
    expect(SL_SKELETON_BONES).toHaveLength(133);
    expect(SL_SKELETON_BONES[0].name).toBe("mPelvis");
    expect(SL_SKELETON_BONES.find((bone) => bone.name === "mFaceRoot")?.parent).toBe("mHead");
  });

  it("synthesizes missing joints as real Three.js bones under canonical parents", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "mPelvis";
    root.add(pelvis);
    const bones = indexSlBentoBones(root);
    const added = attachMissingSlBentoBones(bones, 1);
    expect(added).toBe(132);
    expect(bones.size).toBe(133);
    expect(bones.get("mFaceRoot")).toBeInstanceOf(THREE.Bone);
    expect(bones.get("mFaceRoot")?.parent?.name).toBe("mHead");
    expect(bones.get("mHandIndex1Left")?.parent?.name).toBe("mHandIndex0Left");
  });

  it("resolves official aliases and prefixed Bento names", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "Armature_mPelvis";
    root.add(pelvis);
    expect(indexSlBentoBones(root).get("mPelvis")).toBe(pelvis);
  });
});
