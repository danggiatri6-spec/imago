import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { attachMissingSlBentoBones, indexSlBentoBones, normalizeLegacyAkSlHierarchy, SL_SKELETON_BONES } from "./slSkeleton";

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
    expect(bones.get("mHandIndex1Left")?.parent?.name).toBe("mWristLeft");
  });

  it("reparents flattened male AK joints without changing bind-pose world matrices", () => {
    const root = new THREE.Group();
    const names = ["PELVIS", "BELLY", "CHEST", "NECK", "HEAD"];
    const bones = new Map<string, THREE.Bone>();
    names.forEach((name, index) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(index * 0.03, 1 + index * 0.2, -index * 0.01);
      root.add(bone);
      bones.set(name, bone);
    });
    root.updateMatrixWorld(true);
    const before = new Map([...bones].map(([name, bone]) => [name, bone.matrixWorld.clone()]));
    const result = normalizeLegacyAkSlHierarchy(root);
    root.updateMatrixWorld(true);
    expect(result.applied).toBe(true);
    expect(result.reparentedCount).toBe(4);
    expect(bones.get("BELLY")?.parent).toBe(bones.get("PELVIS"));
    expect(bones.get("CHEST")?.parent).toBe(bones.get("BELLY"));
    expect(bones.get("HEAD")?.parent).toBe(bones.get("NECK"));
    for (const [name, bone] of bones) {
      bone.matrixWorld.elements.forEach((value, index) => {
        expect(value).toBeCloseTo(before.get(name)!.elements[index], 6);
      });
    }
    expect(normalizeLegacyAkSlHierarchy(root).reparentedCount).toBe(0);
  });

  it("resolves official aliases and prefixed Bento names", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "Armature_mPelvis";
    root.add(pelvis);
    expect(indexSlBentoBones(root).get("mPelvis")).toBe(pelvis);
  });
});
