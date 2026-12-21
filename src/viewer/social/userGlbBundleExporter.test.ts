import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  countUniqueTexturesInObject3D,
  filterUserPlacedObjects,
  sanitizeGlbFileName,
} from "./userGlbBundleExporter";
import type { PlacedWorldObject } from "./favoritesAndSearch";

describe("userGlbBundleExporter", () => {
  it("sanitizes username into a valid .glb filename", () => {
    expect(sanitizeGlbFileName("Anna")).toBe("Anna-world-items.glb");
    expect(sanitizeGlbFileName("@Nova Creator")).toBe("Nova-Creator-world-items.glb");
    expect(sanitizeGlbFileName("   ")).toBe("creator-world-items.glb");
  });

  it("allows owners and explicitly exportable objects, but blocks other users' private objects", () => {
    const items: PlacedWorldObject[] = [
      {
        instanceId: "obj-1",
        favoriteId: "fav-1",
        name: "Sofa",
        objectKind: "beach-sofa",
        accentHex: "#a78bfa",
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        ownerId: "user-anna",
      },
      {
        instanceId: "obj-2",
        favoriteId: "fav-2",
        name: "Lamp",
        objectKind: "cafe-table",
        accentHex: "#fbbf24",
        x: 1,
        y: 0,
        z: 1,
        rotationY: 0,
        ownerId: "user-other",
      },
      {
        instanceId: "obj-3",
        favoriteId: "fav-3",
        name: "Table",
        objectKind: "cafe-table",
        accentHex: "#7dd3fc",
        x: 2,
        y: 0,
        z: 2,
        rotationY: 0,
      },
    ];

    items.push({
      instanceId: "obj-4",
      favoriteId: "fav-4",
      name: "Public lamp",
      objectKind: "cafe-table",
      accentHex: "#ffffff",
      x: 3,
      y: 0,
      z: 3,
      rotationY: 0,
      ownerId: "user-other",
      everyonePermMask: 1 << 16,
    });
    items.push({
      instanceId: "obj-5",
      favoriteId: "fav-5",
      name: "Shared chair",
      objectKind: "cafe-table",
      accentHex: "#ffffff",
      x: 4,
      y: 0,
      z: 4,
      rotationY: 0,
      ownerId: "user-other",
      anyoneExport: true,
    });

    const annaItems = filterUserPlacedObjects(items, "user-anna");
    expect(annaItems.map((i) => i.instanceId)).toEqual(["obj-1", "obj-3", "obj-4", "obj-5"]);
    expect(filterUserPlacedObjects(items, "user-bob").map((i) => i.instanceId))
      .toEqual(["obj-3", "obj-4", "obj-5"]);
  });

  it("counts unique textures across meshes and materials", () => {
    const group = new THREE.Group();
    const texA = new THREE.Texture();
    const texB = new THREE.Texture();
    const m1 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: texA, normalMap: texB }),
    );
    const m2 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: texA }),
    );
    group.add(m1, m2);
    expect(countUniqueTexturesInObject3D(group)).toBe(2);
  });
});
