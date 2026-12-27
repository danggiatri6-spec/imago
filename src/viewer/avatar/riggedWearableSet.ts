import * as THREE from "three";
import {
  attachWearableToSlAvatar,
  type RiggedWearableReport,
} from "./riggedWearableImport";

export interface SlWearableSetItem {
  id: string;
  root: THREE.Object3D;
  report: Pick<RiggedWearableReport, "attachmentPoint" | "isRigged">;
}

export interface SlWearableSetResult {
  id: string;
  root: THREE.Object3D;
  mode: "rigged" | "attached";
  attachmentPoint: string;
  reboundBoneCount: number;
  totalBoneCount: number;
  unmappedBones: string[];
}

/**
 * Attach multiple independent wearable assets to one avatar.
 * Rigged meshes are rebound to the avatar's same live SL skeleton; rigid items
 * remain bone-parented. Each item has a stable id so callers can replace/remove
 * one asset without rebuilding or duplicating the avatar.
 */
export function attachWearableSetToSlAvatar(
  items: SlWearableSetItem[],
  targetRoot: THREE.Object3D,
): SlWearableSetResult[] {
  const ids = new Set<string>();
  for (const item of items) {
    if (!item.id.trim()) throw new Error("Wearable item id must not be empty.");
    if (ids.has(item.id)) throw new Error(`Duplicate wearable item id: ${item.id}`);
    ids.add(item.id);
    if (item.root === targetRoot || item.root.parent === targetRoot) {
      throw new Error(`Wearable ${item.id} is already attached to this avatar.`);
    }
  }

  return items.map(({ id, root, report }) => {
    const result = attachWearableToSlAvatar(root, targetRoot, report);
    return {
      id,
      root,
      mode: result.mode,
      attachmentPoint: result.attachmentBoneName,
      reboundBoneCount: result.reboundBoneCount,
      totalBoneCount: result.totalBoneCount,
      unmappedBones: result.unmappedBones,
    };
  });
}

/** Remove an individual wearable root without touching the avatar or other items. */
export function detachWearableFromSlAvatar(root: THREE.Object3D): void {
  root.parent?.remove(root);
}

/** Dispose geometry/materials/textures owned by an imported wearable scene. */
export function disposeSlWearable(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((node) => {
    const renderable = node as THREE.Mesh;
    if (!renderable.isMesh) return;
    geometries.add(renderable.geometry);
    for (const material of Array.isArray(renderable.material) ? renderable.material : [renderable.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  detachWearableFromSlAvatar(root);
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}
