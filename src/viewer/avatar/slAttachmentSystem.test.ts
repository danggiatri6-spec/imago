import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SlAttachmentManager, SL_ATTACHMENT_BONE_BY_SLOT } from "./slAttachmentSystem";

function makeBones(): Record<string, THREE.Object3D> {
  return Object.fromEntries(
    Object.values(SL_ATTACHMENT_BONE_BY_SLOT).map((name) => [name, new THREE.Group()]),
  );
}

describe("SL Bento attachment manager", () => {
  it("parents an item to its canonical Bento attachment bone and applies offsets", () => {
    const bones = makeBones();
    const manager = new SlAttachmentManager(bones);
    const item = new THREE.Group();
    const offset = new THREE.Vector3(0.1, 0.2, 0.3);
    const rotation = new THREE.Euler(0.1, 0.2, 0.3);

    expect(manager.attach({ id: "hat-1", slot: "head", object: item, offset, rotation })).toBe(true);
    expect(item.parent).toBe(bones.mHead);
    expect(item.position.toArray()).toEqual(offset.toArray());
    expect(item.rotation.toArray()).toEqual(rotation.toArray());
    expect(manager.getItem("hat-1")?.boneName).toBe("mHead");
  });

  it("Wear replaces the item at a slot while Add layers additional items", () => {
    const bones = makeBones();
    const manager = new SlAttachmentManager(bones);
    const first = new THREE.Group();
    const second = new THREE.Group();
    const third = new THREE.Group();

    expect(manager.attach({ id: "hair", slot: "head", object: first })).toBe(true);
    expect(manager.attach({ id: "hat", slot: "head", object: second, mode: "add" })).toBe(true);
    expect(manager.getItems("head")).toHaveLength(2);
    expect(manager.attach({ id: "helmet", slot: "head", object: third, mode: "wear" })).toBe(true);

    expect(manager.getItems("head").map((entry) => entry.id)).toEqual(["helmet"]);
    expect(first.parent).toBeNull();
    expect(second.parent).toBeNull();
    expect(third.parent).toBe(bones.mHead);
  });

  it("moves a uniquely identified item between slots without leaving stale records", () => {
    const bones = makeBones();
    const manager = new SlAttachmentManager(bones);
    const item = new THREE.Group();

    manager.attach({ id: "watch", slot: "leftHand", object: item });
    manager.attach({ id: "watch", slot: "rightHand", object: item, mode: "add" });

    expect(manager.getItems()).toHaveLength(1);
    expect(manager.getItem("watch")?.boneName).toBe("mWristRight");
    expect(item.parent).toBe(bones.mWristRight);
  });

  it("detaches by item, slot, and all without disposing owned geometry", () => {
    const bones = makeBones();
    const manager = new SlAttachmentManager(bones);
    const geometry = new THREE.BoxGeometry();
    const item = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());

    manager.attach({ id: "shoe-l", slot: "leftFoot", object: item });
    expect(manager.detach("shoe-l")).toBe(true);
    expect(item.parent).toBeNull();
    expect(geometry.attributes.position).toBeDefined();

    manager.attach({ id: "a", slot: "head", object: new THREE.Group() });
    manager.attach({ id: "b", slot: "head", object: new THREE.Group(), mode: "add" });
    expect(manager.detachSlot("head")).toBe(2);
    expect(manager.detachAll()).toBe(0);
  });

  it("fails safely when the rig lacks the requested attachment bone", () => {
    const manager = new SlAttachmentManager({});
    expect(manager.attach({ id: "hat", slot: "head", object: new THREE.Group() })).toBe(false);
    expect(manager.getItems()).toHaveLength(0);
  });
});
