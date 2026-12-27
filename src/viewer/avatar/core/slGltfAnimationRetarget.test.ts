import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createSlBvhRigBinding } from "./slGltfAnimationRetarget";

describe("SL BVH retargeting on GLB bone hierarchies", () => {
  it("maps standard SL skeleton names to canonical avatar joints and snapshots bind rotations", () => {
    const root = new THREE.Group();
    const names = [
      "mPelvis", "mTorso", "mChest", "mNeck", "mHead",
      "mCollarLeft", "mShoulderLeft", "mElbowLeft", "mWristLeft",
      "mCollarRight", "mShoulderRight", "mElbowRight", "mWristRight",
      "mHipLeft", "mKneeLeft", "mAnkleLeft",
      "mHipRight", "mKneeRight", "mAnkleRight",
    ];
    for (const name of names) {
      const bone = new THREE.Bone();
      bone.name = name;
      root.add(bone);
      bone.rotation.set(0.08, -0.03, 0.02);
    }
    const binding = createSlBvhRigBinding(root);
    expect(binding.mappedBoneCount).toBe(19);
    expect(binding.bones.pelvis?.name).toBe("mPelvis");
    expect(binding.bones.leftUpperLeg?.name).toBe("mHipLeft");
    expect(binding.bones.rightFoot?.name).toBe("mAnkleRight");
    expect(binding.restQuats.head?.length()).toBeCloseTo(1);
    expect(binding.missingBoneIds).toEqual([]);
    expect(binding.mappedNames.pelvis).toBe("mPelvis");
  });

  it("accepts common GLTF humanoid bone aliases after name normalization", () => {
    const root = new THREE.Group();
    for (const name of ["Hips", "Spine", "Chest", "Neck", "Head", "LeftUpperArm", "RightUpperArm", "LeftUpperLeg", "RightUpperLeg"]) {
      const bone = new THREE.Bone();
      bone.name = name;
      root.add(bone);
    }
    const binding = createSlBvhRigBinding(root);
    expect(binding.bones.pelvis?.name).toBe("Hips");
    expect(binding.bones.head?.name).toBe("Head");
    expect(binding.mappedBoneCount).toBeGreaterThanOrEqual(8);
    expect(binding.missingBoneIds).toContain("leftFoot");
    expect(binding.mappedNames.head).toBe("Head");
  });
});
