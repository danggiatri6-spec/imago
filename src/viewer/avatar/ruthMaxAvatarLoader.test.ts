import { describe, expect, it } from "vitest";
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
