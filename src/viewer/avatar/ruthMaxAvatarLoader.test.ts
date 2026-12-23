import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ANIME_BASE_AVATAR_STYLE } from "./avatarStyleConverter";
import {
  applySlBentoPoseFrame,
  applyRuthMaxAnimeBeauty,
  getRuthMaxAnimeBeautySupport,
  buildBuiltinRuthMaxAvatar,
  buildRuthMaxCdnUrls,
  parseRuthMaxVariantFromUri,
  selectBestRuthMaxRepoPath,
} from "./ruthMaxAvatarLoader";

describe("ruthMaxAvatarLoader", () => {
  it("defines a selectable semi-realistic anime base appearance profile", () => {
    expect(ANIME_BASE_AVATAR_STYLE.style).toBe("semi-realistic");
    expect(ANIME_BASE_AVATAR_STYLE.skinTone).toBe("anime-peach");
    expect(ANIME_BASE_AVATAR_STYLE.animeBeautyFilter).toBe(true);
    expect(ANIME_BASE_AVATAR_STYLE.styleStrength).toBeGreaterThan(0);
    expect(ANIME_BASE_AVATAR_STYLE.styleStrength).toBeLessThan(1);
  });

  it("parses ruth-max:// URIs into max / maxine / maxwell variants", () => {
    expect(parseRuthMaxVariantFromUri("ruth-max://max")).toBe("max");
    expect(parseRuthMaxVariantFromUri("ruth-max://maxine")).toBe("maxine");
    expect(parseRuthMaxVariantFromUri("ruth-max://maxwell")).toBe("maxwell");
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

    expect(selectBestRuthMaxRepoPath(["Models/Maxwell.dae"], "maxine")).toBeNull();
    expect(selectBestRuthMaxRepoPath(["Models/Maxine.dae"], "maxwell")).toBeNull();
    expect(selectBestRuthMaxRepoPath(["Models/Max.dae"], "max")).toBe("Models/Max.dae");
    expect(selectBestRuthMaxRepoPath(["Models/Maxine.dae"], "max")).toBeNull();

    const urls = buildRuthMaxCdnUrls("Contrib/Ada Radius/Maxine_Draft1.1.dae");
    expect(urls[0]).toContain("cdn.jsdelivr.net/gh/RuthAndRoth/Max@master/Contrib/Ada%20Radius/Maxine_Draft1.1.dae");
    expect(urls[1]).toContain("raw.githubusercontent.com/RuthAndRoth/Max/master/Contrib/Ada%20Radius/Maxine_Draft1.1.dae");
  });

  it("applies the semi-realistic anime face preset from immutable feature transforms", () => {
    const makePart = (name: string) => {
      const object = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8));
      object.name = name;
      object.position.set(0.01, 0.1, 0.02);
      object.scale.set(1, 1, 1);
      return { object, position: object.position.clone(), scale: object.scale.clone() };
    };
    const eye = makePart("eye_L");
    const nose = makePart("nose");
    const ear = makePart("ear_L");
    const rig = { featureParts: { eye_L: eye, nose, ear_L: ear } } as unknown as Parameters<typeof applyRuthMaxAnimeBeauty>[0];

    applyRuthMaxAnimeBeauty(rig, true, 1);
    expect(eye.object.scale.x).toBeCloseTo(1.1);
    expect(nose.object.scale.x).toBeCloseTo(0.96);

    ear.object.position.x = 0.25; // Simulate a separate user Shape edit.
    applyRuthMaxAnimeBeauty(rig, false);
    expect(eye.object.scale.x).toBeCloseTo(1);
    expect(nose.object.scale.x).toBeCloseTo(1);
    expect(eye.object.position.x).toBeCloseTo(eye.position.x);
    expect(ear.object.position.x).toBeCloseTo(0.25);
  });

  it("reports exactly which independently named face features support the anime preset", () => {
    const rig = buildBuiltinRuthMaxAvatar("maxine");
    const support = getRuthMaxAnimeBeautySupport(rig);
    expect(support.supportedCount).toBe(11);
    expect(support.totalCount).toBe(11);
    expect(support.missing).toEqual([]);
    rig.dispose();

    const emptyRig = { featureParts: {} } as unknown as Parameters<typeof getRuthMaxAnimeBeautySupport>[0];
    const emptySupport = getRuthMaxAnimeBeautySupport(emptyRig);
    expect(emptySupport.supportedCount).toBe(0);
    expect(emptySupport.missing).toContain("eye_L");
    expect(emptySupport.missing).toContain("nose");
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
