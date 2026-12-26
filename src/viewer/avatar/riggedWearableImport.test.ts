import * as THREE from "three";
import { describe, expect, it } from "vitest";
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
