import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DEFAULT_SL_SKIN } from "./SlShapeAndSkinEditor";
import { createSlSkinMaterialBinding, resolveSlSkinZone } from "./slSkinMaterialBinding";

describe("SL Bento skin material zones", () => {
  it("resolves built-in Bento mesh names into Head, Upper and Lower zones", () => {
    expect(resolveSlSkinZone("RuthMax_Head")).toBe("head");
    expect(resolveSlSkinZone("RuthMax_Neck")).toBe("head");
    expect(resolveSlSkinZone("RuthMax_Torso")).toBe("upper");
    expect(resolveSlSkinZone("RuthMax_UpperArmLeft")).toBe("upper");
    expect(resolveSlSkinZone("RuthMax_Pelvis")).toBe("lower");
    expect(resolveSlSkinZone("RuthMax_LowerLegRight")).toBe("lower");
  });

  it("prefers explicit SL skin-zone metadata and avoids guessing generic body meshes", () => {
    expect(resolveSlSkinZone("BodyMesh", "SkinMaterial")).toBeNull();
    expect(resolveSlSkinZone("BodyMesh", "SkinMaterial", { slSkinZone: "upper" })).toBe("upper");
    expect(resolveSlSkinZone("HeadMesh", "BodySkin")).toBe("head");
  });

  it("applies zone PBR scalar settings and restores original material state on dispose", () => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: "#aabbcc", roughness: 0.8, metalness: 0.1 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(), material);
    head.name = "RuthMax_Head";
    root.add(head);
    const binding = createSlSkinMaterialBinding(root);
    binding.apply({
      ...DEFAULT_SL_SKIN,
      params: { skinRoughness: 24, skinMetallic: 15 },
    });
    expect(material.roughness).toBeCloseTo(0.24);
    expect(material.metalness).toBeCloseTo(0.15);
    binding.dispose();
    expect(material.roughness).toBeCloseTo(0.8);
    expect(material.metalness).toBeCloseTo(0.1);
    expect(material.color.getHexString()).toBe("aabbcc");
    material.dispose();
    head.geometry.dispose();
  });
});
