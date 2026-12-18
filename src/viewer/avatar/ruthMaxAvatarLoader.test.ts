import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SL_BENTO_BONE_ALIASES } from "./core/avatarDriver";
import { indexSlBentoBones } from "./core/slSkeleton";
import {
  applySlBentoPoseFrame,
  buildBuiltinRuthMaxAvatar,
  buildRuthMaxCdnUrls,
  parseRuthMaxVariantFromUri,
  selectBestRuthMaxRepoPath,
} from "./ruthMaxAvatarLoader";

describe("ruthMaxAvatarLoader", () => {
  it("parses ruth-max:// URIs into Ruth2 v4 / Max / Maxine / Maxwell variants", () => {
    expect(parseRuthMaxVariantFromUri("ruth-max://ruth2v4")).toBe("ruth2v4");
    expect(parseRuthMaxVariantFromUri("ruth-max://max")).toBe("max");
    expect(parseRuthMaxVariantFromUri("ruth-max://maxine")).toBe("maxine");
    expect(parseRuthMaxVariantFromUri("ruth-max://maxwell")).toBe("maxwell");
    expect(parseRuthMaxVariantFromUri("ruth-max://unknown")).toBeNull();
    expect(parseRuthMaxVariantFromUri("https://example.com/a.vrm")).toBeNull();
  });

  it("selects best mesh path from RuthAndRoth/Max repository tree per variant", () => {
    const repoTree = [
      "README.md",
      "Scripts/HUD/hud.lsl",
      "Textures/Max_HUD.png",
      "Contrib/Ada Radius/Maxine_Draft1.1.dae",
      "Contrib/Ada Radius/Maxwell_Draft1.0.dae",
      "Contrib/Ada Radius/Max_HUD_Mesh.dae",
    ];
    expect(selectBestRuthMaxRepoPath(repoTree, "maxine")).toBe("Contrib/Ada Radius/Maxine_Draft1.1.dae");
    expect(selectBestRuthMaxRepoPath(repoTree, "maxwell")).toBe("Contrib/Ada Radius/Maxwell_Draft1.0.dae");
    expect(selectBestRuthMaxRepoPath(repoTree, "ruth2v4")).toBeNull();

    const urls = buildRuthMaxCdnUrls("Contrib/Ada Radius/Maxine_Draft1.1.dae");
    expect(urls[0]).toContain("cdn.jsdelivr.net/gh/RuthAndRoth/Max@master/Contrib/Ada%20Radius/Maxine_Draft1.1.dae");
    expect(urls[1]).toContain("raw.githubusercontent.com/RuthAndRoth/Max/master/Contrib/Ada%20Radius/Maxine_Draft1.1.dae");
  });

  it("maps Ruth2 v4 classic Collada joints into the canonical Bento bone index", () => {
    const root = new THREE.Group();
    const classicJointNames = [
      "PELVIS", "LOWER_BACK", "BELLY", "UPPER_BACK", "CHEST", "NECK", "HEAD",
      "L_CLAVICLE", "L_UPPER_ARM", "L_LOWER_ARM", "mWristLeft",
      "R_CLAVICLE", "R_UPPER_ARM", "R_LOWER_ARM", "mWristRight",
      "L_UPPER_LEG", "L_LOWER_LEG", "mAnkleLeft",
      "R_UPPER_LEG", "R_LOWER_LEG", "mAnkleRight",
    ];
    for (const name of classicJointNames) {
      const bone = new THREE.Bone();
      bone.name = name;
      root.add(bone);
    }

    const indexed = indexSlBentoBones(root);
    expect(indexed.get("mPelvis")?.name).toBe("PELVIS");
    expect(indexed.get("mTorso")?.name).toBe("BELLY");
    expect(indexed.get("mSpine1")?.name).toBe("LOWER_BACK");
    expect(indexed.get("mSpine3")?.name).toBe("UPPER_BACK");
    expect(indexed.get("mChest")?.name).toBe("CHEST");
    expect(indexed.get("mHead")?.name).toBe("HEAD");
    expect(indexed.get("mShoulderLeft")?.name).toBe("L_UPPER_ARM");
    expect(indexed.get("mHipRight")?.name).toBe("R_UPPER_LEG");
    expect(SL_BENTO_BONE_ALIASES.pelvis).toContain("PELVIS");
  });

  it("labels the offline Ruth2 v4 fallback as a placeholder and keeps local overlays unsupported", () => {
    const rig = buildBuiltinRuthMaxAvatar("ruth2v4");
    expect(rig.source).toBe("builtin-bento");
    expect(rig.sourceLabel).toContain("not the Ruth2 source mesh");
    expect(rig.dualUvCapabilities.supported).toBe(false);
    rig.dispose();
  });

  it("builds a complete SL Bento bone hierarchy and drives procedural gestures", () => {
    const rig = buildBuiltinRuthMaxAvatar("maxine");
    expect(rig.bones.pelvis?.name).toBe("mPelvis");
    expect(rig.bones.head?.name).toBe("mHead");
    expect(rig.bones.rightUpperArm?.name).toBe("mShoulderRight");
    expect(rig.bones.leftUpperLeg?.name).toBe("mHipLeft");

    const beforeZ = rig.bones.rightUpperArm!.quaternion.z;
    applySlBentoPoseFrame(rig, "wave", 1.2, false, 1.0);
    expect(rig.bones.rightUpperArm!.quaternion.z).not.toBeCloseTo(beforeZ, 3);
    rig.dispose();
  });
});
