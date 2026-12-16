import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  applyInstancedTransforms,
  computeDistanceLodTier,
  configureStaticFrustumCulling,
} from "./lodInstancing";

describe("LOD, Instancing & Frustum Culling", () => {
  it("computes discrete LOD tiers scaled by quality distance factor", () => {
    expect(computeDistanceLodTier(10, 1)).toBe("high");
    expect(computeDistanceLodTier(30, 1)).toBe("medium");
    expect(computeDistanceLodTier(70, 1)).toBe("low");
    expect(computeDistanceLodTier(120, 1)).toBe("culled");
    // On low quality (scale 0.65), 15m transitions to medium
    expect(computeDistanceLodTier(15, 0.65)).toBe("medium");
  });

  it("populates InstancedMesh matrices from transform specs", () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial();
    const instanced = new THREE.InstancedMesh(geo, mat, 2);

    applyInstancedTransforms(instanced, [
      { position: [3, 1, -2] },
      { position: [-5, 2, 4], scale: [2, 2, 2] },
    ]);

    const m0 = new THREE.Matrix4();
    const m1 = new THREE.Matrix4();
    instanced.getMatrixAt(0, m0);
    instanced.getMatrixAt(1, m1);

    const p0 = new THREE.Vector3().setFromMatrixPosition(m0);
    const p1 = new THREE.Vector3().setFromMatrixPosition(m1);
    expect(p0.toArray()).toEqual([3, 1, -2]);
    expect(p1.toArray()).toEqual([-5, 2, 4]);

    geo.dispose();
    mat.dispose();
  });

  it("enables frustum culling on static scene meshes while respecting opt-outs", () => {
    const group = new THREE.Group();
    const normalMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    normalMesh.frustumCulled = false;
    const skyMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    skyMesh.frustumCulled = false;
    skyMesh.userData.disableFrustumCull = true;
    group.add(normalMesh, skyMesh);

    const count = configureStaticFrustumCulling(group);
    expect(count).toBe(1);
    expect(normalMesh.frustumCulled).toBe(true);
    expect(skyMesh.frustumCulled).toBe(false);
  });
});
