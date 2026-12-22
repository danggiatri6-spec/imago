import { describe, expect, it } from "vitest";
import { analyzeWearableBoneNames } from "./riggedWearableImport";

describe("rigged wearable import", () => {
  it("recognizes SL Bento garments as directly compatible", () => {
    const names = ["mPelvis", "mTorso", "mChest", "mNeck", "mHead", "mCollarLeft", "mShoulderLeft", "mElbowLeft", "mWristLeft", "mCollarRight", "mShoulderRight", "mElbowRight", "mWristRight"];
    const report = analyzeWearableBoneNames(names, names.slice(0, 10), 1);
    expect(report.rigProfile).toBe("sl-bento");
    expect(report.match).toBe("direct");
    expect(report.missingWeightedBones).toEqual([]);
  });

  it("recognizes Mixamo naming and marks it for automatic retarget mapping", () => {
    const names = ["mixamorig:Hips", "mixamorig:Spine", "mixamorig:Spine2", "mixamorig:Neck", "mixamorig:Head", "mixamorig:LeftShoulder", "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand", "mixamorig:RightShoulder", "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand", "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot"];
    const report = analyzeWearableBoneNames(names, names, 1);
    expect(report.rigProfile).toBe("mixamo");
    expect(report.match).toBe("retargetable");
  });

  it("rejects static meshes as rigged clothing", () => {
    const report = analyzeWearableBoneNames([], [], 0);
    expect(report.match).toBe("not-rigged");
    expect(report.recommendation).toContain("不是 Rigged Clothing");
  });

  it("flags unknown weighted bones instead of silently claiming compatibility", () => {
    const report = analyzeWearableBoneNames(["mPelvis", "mTorso", "customJointA"], ["mPelvis", "customJointA"], 1);
    expect(report.match).toBe("manual-review");
    expect(report.missingWeightedBones).toContain("customJointA");
  });
});
