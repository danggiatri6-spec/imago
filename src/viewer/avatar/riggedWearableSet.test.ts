import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  attachWearableSetToSlAvatar,
  detachWearableFromSlAvatar,
  disposeSlWearable,
  validateSlWearableBatchFiles,
} from "./riggedWearableSet";

function makeAvatar() {
  const root = new THREE.Group();
  const pelvis = new THREE.Bone(); pelvis.name = "mPelvis";
  const chest = new THREE.Bone(); chest.name = "mChest";
  const head = new THREE.Bone(); head.name = "mHead";
  pelvis.add(chest); chest.add(head); root.add(pelvis);
  return { root, pelvis, chest, head };
}

function makeRiggedItem(boneName: string) {
  const bone = new THREE.Bone(); bone.name = boneName;
  const mesh = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(0.2, 0.2, 0.2),
    new THREE.MeshBasicMaterial(),
  );
  mesh.bind(new THREE.Skeleton([bone]));
  const root = new THREE.Group();
  root.add(bone, mesh);
  return { root, mesh };
}

describe("riggedWearableSet", () => {
  it("binds clothing, hair and shoes independently to one shared avatar skeleton", () => {
    const avatar = makeAvatar();
    const clothing = makeRiggedItem("mChest");
    const hair = makeRiggedItem("mHead");
    const shoes = makeRiggedItem("mPelvis");
    const results = attachWearableSetToSlAvatar([
      { id: "top", root: clothing.root, report: { attachmentPoint: "mChest", isRigged: true } },
      { id: "hair", root: hair.root, report: { attachmentPoint: "mHead", isRigged: true } },
      { id: "shoes", root: shoes.root, report: { attachmentPoint: "mPelvis", isRigged: true } },
    ], avatar.root);

    expect(results.map((r) => r.id)).toEqual(["top", "hair", "shoes"]);
    expect(results.every((r) => r.mode === "rigged")).toBe(true);
    expect(clothing.mesh.skeleton.bones[0]).toBe(avatar.chest);
    expect(hair.mesh.skeleton.bones[0]).toBe(avatar.head);
    expect(shoes.mesh.skeleton.bones[0]).toBe(avatar.pelvis);
    expect(clothing.root.parent).toBe(avatar.root);
    expect(hair.root.parent).toBe(avatar.root);
    expect(shoes.root.parent).toBe(avatar.root);
  });

  it("disposes imported wearable geometry, materials and textures and detaches its root", () => {
    const avatar = makeAvatar();
    const item = makeRiggedItem("mChest");
    const texture = new THREE.Texture();
    const material = new THREE.MeshBasicMaterial({ map: texture });
    item.mesh.material = material;
    avatar.root.add(item.root);
    const geometryDisposed = vi.fn();
    const materialDisposed = vi.fn();
    const textureDisposed = vi.fn();
    item.mesh.geometry.addEventListener("dispose", geometryDisposed);
    material.addEventListener("dispose", materialDisposed);
    texture.addEventListener("dispose", textureDisposed);

    disposeSlWearable(item.root);

    expect(item.root.parent).toBeNull();
    expect(geometryDisposed).toHaveBeenCalledTimes(1);
    expect(materialDisposed).toHaveBeenCalledTimes(1);
    expect(textureDisposed).toHaveBeenCalledTimes(1);
  });

  it("removes one wearable without detaching siblings or avatar", () => {
    const avatar = makeAvatar();
    const clothing = makeRiggedItem("mChest");
    const hair = makeRiggedItem("mHead");
    attachWearableSetToSlAvatar([
      { id: "top", root: clothing.root, report: { attachmentPoint: "mChest", isRigged: true } },
      { id: "hair", root: hair.root, report: { attachmentPoint: "mHead", isRigged: true } },
    ], avatar.root);

    detachWearableFromSlAvatar(clothing.root);
    expect(clothing.root.parent).toBeNull();
    expect(hair.root.parent).toBe(avatar.root);
    expect(avatar.root.children).toContain(hair.root);
  });

  it("rejects duplicate stable ids before attaching any items", () => {
    const avatar = makeAvatar();
    const first = makeRiggedItem("mChest");
    const second = makeRiggedItem("mHead");
    expect(() => attachWearableSetToSlAvatar([
      { id: "same", root: first.root, report: { attachmentPoint: "mChest", isRigged: true } },
      { id: "same", root: second.root, report: { attachmentPoint: "mHead", isRigged: true } },
    ], avatar.root)).toThrow(/Duplicate wearable item id/);
    expect(first.root.parent).toBeNull();
    expect(second.root.parent).toBeNull();
  });
});

describe("validateSlWearableBatchFiles", () => {
  it("accepts a batch of GLB and embedded-resource GLTF files within limits", () => {
    expect(validateSlWearableBatchFiles([
      new File(["glb"], "shirt.glb"),
      new File(["gltf"], "hair.gltf"),
    ])).toBeNull();
  });

  it("rejects batches over the item limit", () => {
    const files = Array.from({ length: 13 }, (_, index) => new File(["x"], `wearable-${index}.glb`));
    expect(validateSlWearableBatchFiles(files)).toMatch(/上限为 12 件/);
  });

  it("rejects unsupported formats", () => {
    expect(validateSlWearableBatchFiles([new File(["x"], "shoe.dae")])).toMatch(/只接受 GLB \/ GLTF/);
  });

  it("rejects an individual file larger than 100 MB", () => {
    const large = { name: "large.glb", size: 100 * 1024 * 1024 + 1 } as File;
    expect(validateSlWearableBatchFiles([large])).toMatch(/超过单件 100 MB 限制/);
  });
});
