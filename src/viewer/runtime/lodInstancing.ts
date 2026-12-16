import * as THREE from "three";

export type LodTier = "high" | "medium" | "low" | "culled";

export interface InstanceTransformSpec {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

/**
 * Computes discrete LOD tier based on camera distance and quality-scaled thresholds.
 */
export function computeDistanceLodTier(distance: number, distanceScale = 1): LodTier {
  const s = Math.max(0.4, distanceScale);
  if (distance <= 18 * s) return "high";
  if (distance <= 45 * s) return "medium";
  if (distance <= 95 * s) return "low";
  return "culled";
}

/**
 * Populates an InstancedMesh's matrices from declarative transform specs.
 */
export function applyInstancedTransforms(
  mesh: THREE.InstancedMesh,
  specs: InstanceTransformSpec[],
): void {
  const dummy = new THREE.Object3D();
  const count = Math.min(mesh.count, specs.length);
  for (let i = 0; i < count; i++) {
    const spec = specs[i]!;
    dummy.position.set(spec.position[0], spec.position[1], spec.position[2]);
    if (spec.rotation) {
      dummy.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
    } else {
      dummy.rotation.set(0, 0, 0);
    }
    if (spec.scale) {
      dummy.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    } else {
      dummy.scale.set(1, 1, 1);
    }
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * Enables frustum culling on static scene meshes and bounds computation for tighter culling.
 */
export function configureStaticFrustumCulling(root: THREE.Object3D): number {
  let updated = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData?.disableFrustumCull) {
      mesh.frustumCulled = true;
      if (mesh.geometry && !mesh.geometry.boundingSphere) {
        mesh.geometry.computeBoundingSphere();
      }
      updated += 1;
    }
  });
  return updated;
}
