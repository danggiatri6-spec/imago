import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SlHudAttachmentManager, SL_HUD_SLOTS } from "./slHudAttachmentSystem";

describe("SL screen-space HUD attachments", () => {
  it("parents HUD objects to the active camera and lays them out in camera space", () => {
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
    const manager = new SlHudAttachmentManager(camera);
    const hud = new THREE.Group();

    expect(manager.attach({ id: "radar", slot: "topRight", object: hud })).toBe(true);
    expect(hud.parent).toBe(camera);
    expect(hud.position.z).toBe(-1);
    expect(hud.position.x).toBeGreaterThan(0);
    expect(hud.position.y).toBeGreaterThan(0);
    expect(hud.userData.slHudAttachment.slot).toBe("topRight");
  });

  it("supports all nine viewer HUD attachment points", () => {
    expect(SL_HUD_SLOTS.map((slot) => slot.id)).toEqual([
      "center2", "topRight", "top", "topLeft", "center",
      "bottomLeft", "bottom", "bottomRight", "center1",
    ]);
  });

  it("reflows HUD positions when the viewport aspect ratio changes", () => {
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const manager = new SlHudAttachmentManager(camera);
    const hud = new THREE.Group();
    manager.attach({ id: "map", slot: "topRight", object: hud });
    const originalX = hud.position.x;

    camera.aspect = 2;
    camera.updateProjectionMatrix();
    manager.updateLayout();

    expect(hud.position.x).toBeGreaterThan(originalX);
  });

  it("hides and restores every HUD without detaching it", () => {
    const camera = new THREE.PerspectiveCamera();
    const manager = new SlHudAttachmentManager(camera);
    const first = new THREE.Group();
    const second = new THREE.Group();
    manager.attach({ id: "a", slot: "center", object: first });
    manager.attach({ id: "b", slot: "bottom", object: second });

    expect(manager.toggleVisible()).toBe(false);
    expect(first.visible).toBe(false);
    expect(second.visible).toBe(false);
    expect(manager.toggleVisible()).toBe(true);
    expect(first.visible).toBe(true);
    expect(manager.getItems()).toHaveLength(2);
  });

  it("detaches by item or slot without disposing inventory-owned geometry", () => {
    const camera = new THREE.PerspectiveCamera();
    const manager = new SlHudAttachmentManager(camera);
    const geometry = new THREE.BoxGeometry();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    manager.attach({ id: "one", slot: "top", object: mesh });
    manager.attach({ id: "two", slot: "top", object: new THREE.Group() });

    expect(manager.detachSlot("top")).toBe(2);
    expect(mesh.parent).toBeNull();
    expect(geometry.attributes.position).toBeDefined();
    expect(manager.detachAll()).toBe(0);
  });

  it("rejects invalid attachment size and distance", () => {
    const manager = new SlHudAttachmentManager(new THREE.PerspectiveCamera());
    expect(manager.attach({ id: "bad-size", slot: "center", object: new THREE.Group(), size: 0 })).toBe(false);
    expect(manager.attach({ id: "bad-distance", slot: "center", object: new THREE.Group(), distance: -1 })).toBe(false);
  });
});
