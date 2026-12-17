import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { MAKEHUMAN_CATALOGUE } from "./makehumanCatalogue";
import { createDefaultFavorites } from "../social/favoritesAndSearch";
import {
  applyMakeHumanSlAnimationFrame,
  attachMakeHumanSkinning,
  createMakeHumanRig,
  liftMakeHumanArmsToTPose,
} from "./makehumanRig";

describe("MakeHuman categorized assets", () => {
  it("stores bodies, skins, clothes, hair, and eyes in separate folders", () => {
    const root = path.resolve(process.cwd(), "public/avatars/makehuman");
    for (const dir of ["bodies", "skins", "clothes", "hair", "eyes"]) {
      expect(fs.existsSync(path.join(root, dir))).toBe(true);
    }
    for (const item of MAKEHUMAN_CATALOGUE) {
      if (item.objPath) {
        expect(item.objPath.startsWith(`${item.category}/`)).toBe(true);
        expect(fs.existsSync(path.join(root, item.objPath))).toBe(true);
      }
      if (item.mhmatPath) {
        expect(item.mhmatPath.startsWith(`${item.category}/`)).toBe(true);
      }
      for (const rel of [item.diffusePath, item.thumbPath, item.mhcloPath]) {
        if (rel) {
          expect(rel.startsWith(`${item.category}/`)).toBe(true);
          expect(fs.existsSync(path.join(root, rel)), `missing ${rel}`).toBe(true);
        }
      }
    }
  });

  it("imports many community skins and lists them in the Body tab skins folder (not Clothing or Texture)", () => {
    const skins = MAKEHUMAN_CATALOGUE.filter((m) => m.category === "skins");
    expect(skins.length).toBeGreaterThanOrEqual(40);
    const favorites = createDefaultFavorites();
    for (const skin of skins) {
      expect(
        favorites.some(
          (f) =>
            f.category === "body" &&
            f.bodyFolder === "skins" &&
            f.kind === "skin" &&
            f.makehumanId === skin.id,
        ),
      ).toBe(true);
      expect(
        favorites.some((f) => f.category === "clothing" && f.makehumanId === skin.id),
      ).toBe(false);
      expect(
        favorites.some((f) => f.category === "texture" && f.makehumanId === skin.id),
      ).toBe(false);
    }
  });

  it("registers MakeHuman bodies and clothes/hair/eyes in default Inventory", () => {
    const favorites = createDefaultFavorites();
    const mhBodies = MAKEHUMAN_CATALOGUE.filter((m) => m.category === "bodies");
    const mhWearables = MAKEHUMAN_CATALOGUE.filter(
      (m) => m.category !== "bodies" && m.category !== "skins",
    );

    for (const body of mhBodies) {
      expect(
        favorites.some(
          (f) => f.category === "body" && f.makehumanId === body.id && f.bodyFolder === "makehuman",
        ),
      ).toBe(true);
    }
    expect(favorites.some((f) => f.category === "body" && f.bodyFolder === "vrm")).toBe(true);
    expect(favorites.some((f) => f.category === "body" && f.bodyFolder === "secondlife")).toBe(true);
    for (const item of mhWearables) {
      expect(
        favorites.some(
          (f) => f.category === "clothing" && f.kind === "makehuman" && f.makehumanId === item.id,
        ),
      ).toBe(true);
    }
  });

  it("creates an SL-compatible MakeHuman skeleton, computes skinning weights, and animates limbs", () => {
    const rig = createMakeHumanRig();
    expect(rig.skeleton.bones.length).toBe(19);
    expect(rig.bones.leftShoulder?.name).toBe("mCollarLeft");
    expect(rig.bones.rightShoulder?.name).toBe("mCollarRight");
    expect(rig.root.rotation.y).toBe(0);
    const lShoulderWorld = new THREE.Vector3();
    rig.bones.leftUpperArm!.getWorldPosition(lShoulderWorld);
    expect(lShoulderWorld.x).toBeGreaterThan(0.15);
    expect(lShoulderWorld.y).toBeCloseTo(1.374, 1);

    const rigDir = path.resolve(process.cwd(), "public/avatars/makehuman/rig");
    expect(fs.existsSync(path.join(rigDir, "sl_makehuman_rig.json"))).toBe(true);
    expect(fs.existsSync(path.join(rigDir, "sl_weight_field.bin"))).toBe(true);
    const geom = new THREE.BoxGeometry(0.4, 1.7, 0.2, 2, 6, 2);
    geom.translate(0, 0.85, 0);
    liftMakeHumanArmsToTPose(geom);
    attachMakeHumanSkinning(geom, rig.boneIndexMap);
    expect(geom.getAttribute("skinIndex")).toBeDefined();
    expect(geom.getAttribute("skinWeight")).toBeDefined();

    const before = rig.bones.leftUpperLeg!.quaternion.clone();
    applyMakeHumanSlAnimationFrame(rig, "walk", 0.35, false, 1.0);
    expect(rig.bones.leftUpperLeg!.quaternion.equals(before)).toBe(false);
    expect(Number.isFinite(rig.bones.leftUpperLeg!.quaternion.x)).toBe(true);

    // Verify leg splay straightening brings A-pose ankle (0.218, 0.10) inward toward vertical (~0.10)
    const legGeom = new THREE.BufferGeometry();
    legGeom.setAttribute("position", new THREE.Float32BufferAttribute([0.218, 0.1, 0, -0.218, 0.1, 0], 3));
    liftMakeHumanArmsToTPose(legGeom);
    expect(legGeom.getAttribute("position").getX(0)).toBeLessThan(0.13);
    expect(legGeom.getAttribute("position").getX(1)).toBeGreaterThan(-0.13);
  });
});
