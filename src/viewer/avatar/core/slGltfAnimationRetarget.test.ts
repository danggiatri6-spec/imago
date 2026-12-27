import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { applySlBvhAnimation, createSlBvhRigBinding, validateSlBentoRig } from "./slGltfAnimationRetarget";
import { preloadSlBvhClip } from "./slBvhLoader";
import { normalizeLegacyAkSlHierarchy } from "./slSkeleton";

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


  it("resolves official avatar_skeleton.xml aliases through the canonical index", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "avatar_mPelvis";
    const hip = new THREE.Bone();
    hip.name = "avatar_mHipLeft";
    root.add(pelvis, hip);
    const binding = createSlBvhRigBinding(root);
    expect(binding.bones.pelvis).toBe(pelvis);
    expect(binding.bones.leftUpperLeg).toBe(hip);
  });

  it("binds all 19 core SL joints on the legacy compatibility-alias naming scheme", () => {
    const root = new THREE.Group();
    const names = [
      "PELVIS", "BELLY", "CHEST", "NECK", "HEAD",
      "L_CLAVICLE", "L_UPPER_ARM", "L_LOWER_ARM", "mWristLeft", "L_HAND",
      "R_CLAVICLE", "R_UPPER_ARM", "R_LOWER_ARM", "mWristRight", "R_HAND",
      "L_UPPER_LEG", "L_LOWER_LEG", "mAnkleLeft",
      "R_UPPER_LEG", "R_LOWER_LEG", "mAnkleRight",
    ];
    for (const name of names) { const bone = new THREE.Bone(); bone.name = name; root.add(bone); }
    const normalized = normalizeLegacyAkSlHierarchy(root);
    const binding = createSlBvhRigBinding(root);
    const report = validateSlBentoRig(root);
    expect(normalized.reparentedCount).toBeGreaterThan(0);
    expect(binding.mappedBoneCount).toBe(19);
    expect(binding.missingBoneIds).toEqual([]);
    expect(report.hierarchyIssues).toEqual([]);
  });

  it("drives the SL-compatible joint actually referenced by skin weights", () => {
    const root = new THREE.Group();
    const originalPelvis = new THREE.Bone(); originalPelvis.name = "mPelvis";
    const weightedPelvis = new THREE.Bone(); weightedPelvis.name = "PELVIS";
    root.add(originalPelvis, weightedPelvis);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([1, 0, 0, 0], 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.bind(new THREE.Skeleton([originalPelvis, weightedPelvis]));
    root.add(mesh);

    const binding = createSlBvhRigBinding(root);
    expect(binding.bones.pelvis).toBe(weightedPelvis);
    expect(binding.mappedNames.pelvis).toBe("PELVIS");
    expect(originalPelvis.name).toBe("mPelvis");
    expect(mesh.skeleton.bones).toEqual([originalPelvis, weightedPelvis]);
  });

  it("reports skinned mesh presence, skeleton coverage and Bento extensions", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "mPelvis";
    const torso = new THREE.Bone();
    torso.name = "mTorso";
    const finger = new THREE.Bone();
    finger.name = "mHandThumb1Left";
    root.add(pelvis, torso, finger);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 1, 2, 0], 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.add(pelvis);
    mesh.add(torso);
    mesh.add(finger);
    mesh.bind(new THREE.Skeleton([pelvis, torso, finger]));
    root.add(mesh);
    const report = validateSlBentoRig(root);
    expect(report.hasSkinnedMesh).toBe(true);
    expect(report.skinnedMeshCount).toBe(1);
    expect(report.skeletonBoneCount).toBe(3);
    expect(report.weightedBoneCount).toBe(1);
    expect(report.weightedBoneNames).toEqual(["mPelvis"]);
    expect(report.bentoExtendedBoneCount).toBe(1);
    expect(report.missingCoreJointIds.length).toBeGreaterThan(0);
    expect(report.hierarchyIssues.length).toBeGreaterThan(0);
  });

  it("applies changing official SL walk frames to the mapped weighted leg joints", async () => {
    const bvhText = fs.readFileSync(
      path.resolve(process.cwd(), "public/animations/sl/avatar_walk.bvh"),
      "utf8",
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => bvhText,
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const clip = await preloadSlBvhClip("walk");
      expect(clip).not.toBeNull();

      const root = new THREE.Group();
      const names = [
        "PELVIS", "BELLY", "CHEST", "NECK", "HEAD",
        "L_CLAVICLE", "L_UPPER_ARM", "L_LOWER_ARM", "L_HAND",
        "R_CLAVICLE", "R_UPPER_ARM", "R_LOWER_ARM", "R_HAND",
        "L_UPPER_LEG", "L_LOWER_LEG", "L_FOOT",
        "R_UPPER_LEG", "R_LOWER_LEG", "R_FOOT",
      ];
      const boneByName = new Map<string, THREE.Bone>();
      for (const name of names) {
        const bone = new THREE.Bone();
        bone.name = name;
        boneByName.set(name, bone);
        root.add(bone);
      }

      const skeletonBones = [...boneByName.values()];
      const leftLegIndex = skeletonBones.indexOf(boneByName.get("L_UPPER_LEG")!);
      const rightLegIndex = skeletonBones.indexOf(boneByName.get("R_UPPER_LEG")!);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "skinIndex",
        new THREE.Uint16BufferAttribute([leftLegIndex, 0, 0, 0, rightLegIndex, 0, 0, 0], 4),
      );
      geometry.setAttribute(
        "skinWeight",
        new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4),
      );
      const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
      mesh.bind(new THREE.Skeleton(skeletonBones));
      root.add(mesh);

      const binding = createSlBvhRigBinding(root);
      const leftLeg = binding.bones.leftUpperLeg;
      const rightLeg = binding.bones.rightUpperLeg;
      expect(leftLeg?.name).toBe("L_UPPER_LEG");
      expect(rightLeg?.name).toBe("R_UPPER_LEG");

      const restLeft = leftLeg!.quaternion.clone();
      const restRight = rightLeg!.quaternion.clone();
      expect(applySlBvhAnimation(binding, "walk", 0.2, 1)).toBe(true);
      const firstLeft = leftLeg!.quaternion.clone();
      const firstRight = rightLeg!.quaternion.clone();
      expect(firstLeft.angleTo(restLeft)).toBeGreaterThan(1e-4);
      expect(firstRight.angleTo(restRight)).toBeGreaterThan(1e-4);

      expect(applySlBvhAnimation(binding, "walk", 0.6, 1)).toBe(true);
      expect(leftLeg!.quaternion.angleTo(firstLeft)).toBeGreaterThan(1e-4);
      expect(rightLeg!.quaternion.angleTo(firstRight)).toBeGreaterThan(1e-4);
    } finally {
      vi.unstubAllGlobals();
    }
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
