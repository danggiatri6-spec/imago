import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyInstancedTransforms } from "../runtime/lodInstancing";
import { resolvePlayerMovement } from "./bounds";
import { extractSceneCollisionData } from "./sceneColliders";

describe("sceneColliders", () => {
  it("extracts wall/obstacle colliders and skips terrain/water surfaces", () => {
    const scene = new THREE.Scene();

    const terrain = new THREE.Mesh(
      new THREE.BoxGeometry(100, 1, 100),
      new THREE.MeshBasicMaterial(),
    );
    terrain.name = "TerrainSurface";
    scene.add(terrain);

    const water = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.2, 20),
      new THREE.MeshBasicMaterial(),
    );
    water.name = "WorldWaterSurface";
    water.position.set(0, 0.5, 0);
    scene.add(water);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(4, 3, 0.3),
      new THREE.MeshBasicMaterial(),
    );
    wall.position.set(0, 1.5, -5);
    scene.add(wall);

    const { colliders } = extractSceneCollisionData(scene, 0);
    expect(colliders.length).toBe(1);
    expect(colliders[0]!.z).toBeCloseTo(-5, 2);
  });

  it("extracts per-instance colliders for InstancedMesh instead of one giant merged AABB", () => {
    const scene = new THREE.Scene();
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.7, 8);
    const trunkMat = new THREE.MeshBasicMaterial();
    const trees = new THREE.InstancedMesh(trunkGeo, trunkMat, 4);

    applyInstancedTransforms(trees, [
      { position: [-8.5, 1.45, 6.2] },
      { position: [8.5, 1.45, 6.2] },
      { position: [-9.5, 1.45, -9.5] },
      { position: [9.5, 1.45, -9.5] },
    ]);
    scene.add(trees);

    const { colliders } = extractSceneCollisionData(scene, 0);
    expect(colliders.length).toBe(4);

    // Center plaza (0, 0) -> (0, 2) must remain completely walkable
    const resolved = resolvePlayerMovement(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 2 },
      [],
      undefined,
      colliders,
      0.26,
    );
    expect(resolved.x).toBeCloseTo(0, 3);
    expect(resolved.z).toBeCloseTo(2, 3);
  });

  it("blocks tall rounded boulders at ground level, makes their tops walkable when jumping, and skips noCollision grass", () => {
    const scene = new THREE.Scene();

    const grass = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.4, 0.9, 0.4),
      new THREE.MeshBasicMaterial(),
      10,
    );
    grass.userData = { noCollision: true };
    scene.add(grass);

    const boulderGeo = new THREE.IcosahedronGeometry(1, 1);
    const boulders = new THREE.InstancedMesh(boulderGeo, new THREE.MeshBasicMaterial(), 1);
    boulders.userData = { collisionShape: "round", colliderScaleXZ: 0.82, walkableTopInset: 0.14 };
    applyInstancedTransforms(boulders, [{ position: [5, 0.4, 0], scale: [1.4, 1.1, 1.3] }]);
    scene.add(boulders);

    // At ground level (y = 0), tall boulder blocks laterally
    const groundRes = extractSceneCollisionData(scene, 0);
    expect(groundRes.colliders.length).toBe(1);
    expect(groundRes.stepSurfaces.length).toBe(0);

    // When avatar jumps near the boulder top (y = 1.0), boulder becomes a walkable step surface
    const jumpRes = extractSceneCollisionData(scene, 1.0);
    expect(jumpRes.colliders.length).toBe(0);
    expect(jumpRes.stepSurfaces.length).toBe(1);
    expect(jumpRes.stepSurfaces[0]!.circle).toBeDefined();
    expect(jumpRes.stepSurfaces[0]!.topY).toBeGreaterThan(1.0);
  });
});
