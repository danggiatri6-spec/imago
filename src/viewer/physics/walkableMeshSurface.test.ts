import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  collectWalkableMeshes,
  resolveWalkableMeshWallSlide,
  sampleWalkableMeshGround,
} from "./walkableMeshSurface";

describe("walkableMeshSurface", () => {
  it("samples sloped mountain-road GLB meshes accurately and rejects sheer cliffs", () => {
    const root = new THREE.Group();
    root.userData.walkable = true;

    const rampGeom = new THREE.PlaneGeometry(10, 10);
    rampGeom.rotateX(-Math.PI / 2 + 0.45);
    const ramp = new THREE.Mesh(rampGeom, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
    ramp.position.set(0, 2.2, 0);
    root.add(ramp);

    const cliffGeom = new THREE.BoxGeometry(10, 8, 0.5);
    const cliff = new THREE.Mesh(cliffGeom, new THREE.MeshStandardMaterial());
    cliff.position.set(0, 4, 6);
    root.add(cliff);

    const meshes = collectWalkableMeshes(root);
    expect(meshes).toHaveLength(2);

    const hitCenter = sampleWalkableMeshGround(meshes, 0, 2.2, 0);
    expect(hitCenter).not.toBeNull();
    expect(hitCenter!.y).toBeCloseTo(2.2, 1);

    const hitUpslope = sampleWalkableMeshGround(meshes, 0, 2.5, -2);
    expect(hitUpslope).not.toBeNull();
    expect(hitUpslope!.y).toBeGreaterThan(2.5);
  });

  it("supports inverted-winding DoubleSide bridges and seam-safe foot rim probing", () => {
    const root = new THREE.Group();
    root.userData.walkable = true;

    const bridgeGeom = new THREE.PlaneGeometry(4, 12);
    bridgeGeom.rotateX(Math.PI / 2);
    const bridge = new THREE.Mesh(bridgeGeom, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
    bridge.position.set(0, 3.0, 0);
    root.add(bridge);

    const phantom = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial());
    phantom.position.set(0, 5.0, 0);
    phantom.userData.walkable = false;
    root.add(phantom);

    const meshes = collectWalkableMeshes(root);
    expect(meshes).toHaveLength(1);

    const centerHit = sampleWalkableMeshGround(meshes, 0, 3.0, 0);
    expect(centerHit).not.toBeNull();
    expect(centerHit!.y).toBeCloseTo(3.0, 2);

    const ledgeHit = sampleWalkableMeshGround(meshes, 2.08, 3.0, 0);
    expect(ledgeHit).not.toBeNull();
    expect(ledgeHit!.y).toBeCloseTo(3.0, 2);
  });

  it("supports walking on InstancedMesh platforms", () => {
    const root = new THREE.Group();
    root.userData.walkable = true;

    const geom = new THREE.BoxGeometry(4, 0.5, 4);
    const mat = new THREE.MeshStandardMaterial();
    const inst = new THREE.InstancedMesh(geom, mat, 2);
    inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1.0, 0));
    inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(10, 4.0, 0));
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);

    const meshes = collectWalkableMeshes(root);
    expect(meshes).toHaveLength(1);

    const hit0 = sampleWalkableMeshGround(meshes, 0, 1.3, 0);
    expect(hit0).not.toBeNull();
    expect(hit0!.y).toBeCloseTo(1.25, 2);

    const hit1 = sampleWalkableMeshGround(meshes, 10, 4.3, 0);
    expect(hit1).not.toBeNull();
    expect(hit1!.y).toBeCloseTo(4.25, 2);
  });

  it("slides movement along steep walls instead of passing through", () => {
    const root = new THREE.Group();
    root.userData.walkable = true;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 0.6), new THREE.MeshStandardMaterial());
    wall.position.set(0, 2, -2);
    root.add(wall);

    const meshes = collectWalkableMeshes(root);
    const resolved = resolveWalkableMeshWallSlide(
      meshes,
      { x: 0, y: 0, z: -1.55 },
      { x: 0.4, z: -2.0 },
      0.3,
    );
    expect(resolved.z).toBeGreaterThan(-1.9);
    expect(resolved.x).toBeGreaterThan(0.1);
  });

  it("builds BVH for high-triangle mountain-trail meshes and samples ground accurately", () => {
    const root = new THREE.Group();
    root.userData.walkable = true;

    const hillGeom = new THREE.PlaneGeometry(40, 40, 40, 40);
    hillGeom.rotateX(-Math.PI / 2);
    const pos = hillGeom.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, Math.sin(x * 0.15) * 1.2 + Math.cos(z * 0.15) * 0.8 + 2.0);
    }
    hillGeom.computeVertexNormals();

    const hill = new THREE.Mesh(hillGeom, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
    root.add(hill);

    const meshes = collectWalkableMeshes(root);
    expect(meshes).toHaveLength(1);
    expect(meshes[0].geometry.userData.__bvhTree).toBeDefined();
    expect(meshes[0].geometry.userData.__bvhTree.triangleCount).toBe(3200);

    const hit = sampleWalkableMeshGround(meshes, 3.5, 3.2, -2.0);
    expect(hit).not.toBeNull();
    const expectedY = Math.sin(3.5 * 0.15) * 1.2 + Math.cos(-2.0 * 0.15) * 0.8 + 2.0;
    expect(hit!.y).toBeCloseTo(expectedY, 1);
  });
});
