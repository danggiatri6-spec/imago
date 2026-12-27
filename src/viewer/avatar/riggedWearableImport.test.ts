import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { completeSlBentoHierarchy, SL_SKELETON_BONES } from "./core/slSkeleton";
import {
  analyzeWearableBoneNames,
  attachWearableToSlAvatar,
  inferWearableAttachment,
  resolveSlBoneNameForWearableBone,
} from "./riggedWearableImport";

describe("riggedWearableImport auto-attachment & rigging", () => {
  it("resolves SL Bento, VRM, and Mixamo bone names to canonical SL bones", () => {
    expect(resolveSlBoneNameForWearableBone("mChest")).toBe("mChest");
    expect(resolveSlBoneNameForWearableBone("Armature_mPelvis")).toBe("mPelvis");
    expect(resolveSlBoneNameForWearableBone("mixamorig:LeftArm")).toBe("mShoulderLeft");
    expect(resolveSlBoneNameForWearableBone("J_Bip_C_Head")).toBe("mHead");
  });

  it("recognizes prefixed SL Bento hair and shoe bones as a direct native rig", () => {
    const hair = analyzeWearableBoneNames(
      ["Armature_mHead", "Armature_mFaceRoot", "Armature_mFaceJaw"],
      ["Armature_mHead", "Armature_mFaceRoot", "Armature_mFaceJaw"],
      1,
      { Armature_mHead: 80, Armature_mFaceRoot: 35, Armature_mFaceJaw: 20 },
      "long_hair.glb",
    );
    expect(hair.rigProfile).toBe("sl-bento");
    expect(hair.match).toBe("direct");
    expect(hair.missingWeightedBones).toEqual([]);
    expect(hair.bodySlot).toBe("hair");
    expect(hair.attachmentPoint).toBe("mHead");

    const shoes = analyzeWearableBoneNames(
      ["Armature_mFootLeft", "Armature_mFootRight"],
      ["Armature_mFootLeft", "Armature_mFootRight"],
      1,
      { Armature_mFootLeft: 100, Armature_mFootRight: 100 },
      "rigged_shoes.glb",
    );
    expect(shoes.rigProfile).toBe("sl-bento");
    expect(shoes.match).toBe("direct");
    expect(shoes.missingWeightedBones).toEqual([]);
    expect(shoes.bodySlot).toBe("feet");
  });

  it("detects SL Bento upper-body clothing and recommends mChest", () => {
    const bones = ["mChest", "mTorso", "mCollarLeft", "mCollarRight", "mShoulderLeft", "mShoulderRight"];
    const report = analyzeWearableBoneNames(
      bones,
      ["mChest", "mCollarLeft", "mCollarRight"],
      1,
      { mChest: 120, mCollarLeft: 40, mCollarRight: 40 },
      "summer_top.glb",
    );
    expect(report.rigProfile).toBe("sl-bento");
    expect(report.match).toBe("direct");
    expect(report.isRigged).toBe(true);
    expect(report.bodySlot).toBe("upper-body");
    expect(report.attachmentPoint).toBe("mChest");
  });

  it("detects full-body rigged dress spanning upper and lower bones", () => {
    const bones = ["mPelvis", "mTorso", "mChest", "mHipLeft", "mHipRight", "mKneeLeft", "mKneeRight"];
    const report = analyzeWearableBoneNames(
      bones,
      bones,
      1,
      { mPelvis: 80, mChest: 90, mTorso: 50, mHipLeft: 40, mHipRight: 40, mKneeLeft: 20, mKneeRight: 20 },
      "evening_dress.glb",
    );
    expect(report.bodySlot).toBe("full-body");
    expect(report.attachmentPoint).toBe("mPelvis");
  });

  it("infers attachment point from filename for non-rigged accessories", () => {
    expect(inferWearableAttachment([], {}, "cyber_hat.glb").attachmentPoint).toBe("mHead");
    expect(inferWearableAttachment([], {}, "long_hair.glb").bodySlot).toBe("hair");
    expect(inferWearableAttachment([], {}, "gold_watch.glb").attachmentPoint).toBe("mWristLeft");
    expect(inferWearableAttachment([], {}, "leather_bag.glb").attachmentPoint).toBe("mWristRight");
    expect(inferWearableAttachment([], {}, "ankle_boots.glb").attachmentPoint).toBe("mFootLeft");
  });

  it("rebinds rigged SkinnedMesh onto matching SL Bento avatar bones", () => {
    const avatarRoot = new THREE.Group();
    const avatarPelvis = new THREE.Bone();
    avatarPelvis.name = "mPelvis";
    const avatarChest = new THREE.Bone();
    avatarChest.name = "mChest";
    avatarPelvis.add(avatarChest);
    avatarRoot.add(avatarPelvis);

    const srcPelvis = new THREE.Bone();
    srcPelvis.name = "mPelvis";
    const srcChest = new THREE.Bone();
    srcChest.name = "mChest";
    srcPelvis.add(srcChest);
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const skinned = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
    const srcSkeleton = new THREE.Skeleton([srcPelvis, srcChest]);
    skinned.add(srcPelvis);
    skinned.bind(srcSkeleton);

    const wearableRoot = new THREE.Group();
    wearableRoot.add(skinned);

    const result = attachWearableToSlAvatar(wearableRoot, avatarRoot, {
      attachmentPoint: "mChest",
      isRigged: true,
    });

    expect(result.mode).toBe("rigged");
    expect(result.reboundBoneCount).toBe(2);
    expect(result.totalBoneCount).toBe(2);
    expect(result.unmappedBones).toEqual([]);
    expect(skinned.skeleton.bones[0]).toBe(avatarPelvis);
    expect(skinned.skeleton.bones[1]).toBe(avatarChest);
    expect(wearableRoot.parent).toBe(avatarRoot);
  });

  it("classifies a Bento-weighted hair mesh by head and face bones", () => {
    const result = inferWearableAttachment(
      ["mHead", "mFaceRoot", "mFaceJaw"],
      { mHead: 80, mFaceRoot: 35, mFaceJaw: 20 },
      "long_ponytail.glb",
    );
    expect(result.bodySlot).toBe("hair");
    expect(result.attachmentPoint).toBe("mHead");
  });

  it("keeps a pair of rigged shoes attached to both SL feet", () => {
    const result = inferWearableAttachment(
      ["mFootLeft", "mFootRight", "mToeLeft", "mToeRight"],
      { mFootLeft: 100, mFootRight: 100, mToeLeft: 25, mToeRight: 25 },
      "rigged_sneakers.glb",
    );
    expect(result.bodySlot).toBe("feet");
    expect(result.attachmentPoint).toBe("mPelvis");
  });

  it("rebinds head, face, and bilateral foot wearable meshes to the shared avatar rig", () => {
    const avatarRoot = new THREE.Group();
    const avatarPelvis = new THREE.Bone(); avatarPelvis.name = "mPelvis";
    const avatarHead = new THREE.Bone(); avatarHead.name = "mHead";
    const avatarFace = new THREE.Bone(); avatarFace.name = "mFaceRoot";
    const avatarLeftFoot = new THREE.Bone(); avatarLeftFoot.name = "mFootLeft";
    const avatarRightFoot = new THREE.Bone(); avatarRightFoot.name = "mFootRight";
    avatarRoot.add(avatarPelvis);
    avatarPelvis.add(avatarHead, avatarLeftFoot, avatarRightFoot);
    avatarHead.add(avatarFace);

    const sourceBones = [
      Object.assign(new THREE.Bone(), { name: "mHead" }),
      Object.assign(new THREE.Bone(), { name: "mFaceRoot" }),
      Object.assign(new THREE.Bone(), { name: "mFootLeft" }),
      Object.assign(new THREE.Bone(), { name: "mFootRight" }),
    ];
    const sourceSkeleton = new THREE.Skeleton(sourceBones);
    const wearableRoot = new THREE.Group();
    wearableRoot.add(sourceBones[0]);
    const hair = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
    const shoes = new THREE.SkinnedMesh(new THREE.BoxGeometry(0.3, 0.1, 0.5), new THREE.MeshBasicMaterial());
    hair.bind(sourceSkeleton);
    shoes.bind(sourceSkeleton);
    wearableRoot.add(hair, shoes);

    const result = attachWearableToSlAvatar(wearableRoot, avatarRoot, { attachmentPoint: "mHead", isRigged: true });
    expect(result.mode).toBe("rigged");
    expect(result.reboundBoneCount).toBe(8);
    expect(result.unmappedBones).toEqual([]);
    for (const mesh of [hair, shoes]) {
      expect(mesh.skeleton.bones).toEqual([avatarHead, avatarFace, avatarLeftFoot, avatarRightFoot]);
    }
    expect(wearableRoot.parent).toBe(avatarRoot);
  });
  it("prefers the avatar bone that actually carries skin weights over an unweighted canonical alias", () => {
    const avatarRoot = new THREE.Group();
    const canonicalPelvis = new THREE.Bone(); canonicalPelvis.name = "mPelvis";
    const weightedLegacyPelvis = new THREE.Bone(); weightedLegacyPelvis.name = "PELVIS";
    avatarRoot.add(canonicalPelvis, weightedLegacyPelvis);

    const bodyGeometry = new THREE.BufferGeometry();
    bodyGeometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([1, 0, 0, 0], 4));
    bodyGeometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    const bodyMesh = new THREE.SkinnedMesh(bodyGeometry, new THREE.MeshBasicMaterial());
    bodyMesh.bind(new THREE.Skeleton([canonicalPelvis, weightedLegacyPelvis]));
    avatarRoot.add(bodyMesh);

    const sourcePelvis = new THREE.Bone(); sourcePelvis.name = "mPelvis";
    const wearableRoot = new THREE.Group();
    wearableRoot.add(sourcePelvis);
    const clothingMesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    clothingMesh.bind(new THREE.Skeleton([sourcePelvis]));
    wearableRoot.add(clothingMesh);

    const result = attachWearableToSlAvatar(wearableRoot, avatarRoot, { attachmentPoint: "mPelvis", isRigged: true });
    expect(result.mode).toBe("rigged");
    expect(clothingMesh.skeleton.bones[0]).toBe(weightedLegacyPelvis);
  });
  it("rebinds a full 133-joint Bento wearable to the completed Ruth/Roth target hierarchy", () => {
    const avatarRoot = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "mPelvis";
    avatarRoot.add(pelvis);

    const bodyMesh = new THREE.SkinnedMesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial(),
    );
    bodyMesh.geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0], 4));
    bodyMesh.geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    bodyMesh.bind(new THREE.Skeleton([pelvis]));
    avatarRoot.add(bodyMesh);
    const completion = completeSlBentoHierarchy(avatarRoot, 1);
    expect(completion.bones.size).toBe(133);

    const sourceBones = SL_SKELETON_BONES.map((definition) => {
      const bone = new THREE.Bone();
      bone.name = definition.name;
      return bone;
    });
    const sourceSkeleton = new THREE.Skeleton(sourceBones);
    const wearableRoot = new THREE.Group();
    for (const bone of sourceBones) wearableRoot.add(bone);
    const garment = new THREE.SkinnedMesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.2),
      new THREE.MeshBasicMaterial(),
    );
    garment.bind(sourceSkeleton);
    wearableRoot.add(garment);

    const result = attachWearableToSlAvatar(wearableRoot, avatarRoot, {
      attachmentPoint: "mPelvis",
      isRigged: true,
    });
    expect(result.mode).toBe("rigged");
    expect(result.totalBoneCount).toBe(133);
    expect(result.reboundBoneCount).toBe(133);
    expect(result.unmappedBones).toEqual([]);
    for (const definition of SL_SKELETON_BONES) {
      expect(garment.skeleton.bones[SL_SKELETON_BONES.indexOf(definition)]).toBe(completion.bones.get(definition.name));
    }
  });

  it("parents non-rigged accessory directly under the inferred SL attachment bone", () => {
    const avatarRoot = new THREE.Group();
    const avatarHead = new THREE.Bone();
    avatarHead.name = "mHead";
    avatarRoot.add(avatarHead);

    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
    const result = attachWearableToSlAvatar(hat, avatarRoot, {
      attachmentPoint: "mHead",
      isRigged: false,
    });

    expect(result.mode).toBe("attached");
    expect(result.attachmentPoint).toBe("mHead");
    expect(hat.parent).toBe(avatarHead);
  });
});
