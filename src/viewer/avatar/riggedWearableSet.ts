import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  attachWearableToSlAvatar,
  inspectWearableObject3D,
  type RiggedWearableReport,
} from "./riggedWearableImport";

export const SL_WEARABLE_BATCH_MAX_ITEMS = 12;
export const SL_WEARABLE_BATCH_MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Return a user-facing validation message, or null when a batch is acceptable. */
export function validateSlWearableBatchFiles(files: File[]): string | null {
  if (files.length > SL_WEARABLE_BATCH_MAX_ITEMS) {
    return `批量上限为 ${SL_WEARABLE_BATCH_MAX_ITEMS} 件，请分批选择。`;
  }
  const invalid = files.find((file) => !/\.(glb|gltf)$/i.test(file.name));
  if (invalid) return `不支持 ${invalid.name}，批量穿戴只接受 GLB / GLTF。`;
  const oversized = files.find((file) => file.size > SL_WEARABLE_BATCH_MAX_FILE_BYTES);
  if (oversized) return `${oversized.name} 超过单件 100 MB 限制。`;
  return null;
}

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

  const attachedRoots: THREE.Object3D[] = [];
  try {
    return items.map(({ id, root, report }) => {
      const result = attachWearableToSlAvatar(root, targetRoot, report);
      attachedRoots.push(root);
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
  } catch (error) {
    // Batch binding is atomic from the scene's perspective: a bad item must
    // not leave earlier pieces attached while later ones fail.
    for (const root of attachedRoots) root.parent?.remove(root);
    throw error;
  }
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


export interface ImportedSlWearable {
  id: string;
  fileName: string;
  root: THREE.Group;
  report: RiggedWearableReport;
}

/** Parse a batch of user-selected GLB/GLTF wearable files, preserving each as
 * an independent scene root so it can be replaced or removed separately. */
export async function importSlWearableBatch(files: File[]): Promise<ImportedSlWearable[]> {
  const loader = new GLTFLoader();
  const seen = new Set<string>();
  const parsed = await Promise.allSettled(files.map(async (file, index) => {
    const extension = file.name.toLowerCase().split(".").pop();
    if (extension !== "glb" && extension !== "gltf") {
      throw new Error(`Unsupported wearable format: ${file.name}. Use GLB or GLTF.`);
    }
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      void file.arrayBuffer().then((buffer) => loader.parse(buffer, "", resolve, reject), reject);
    });
    const idBase = file.name.replace(/\.[^.]+$/, "").trim() || `wearable-${index + 1}`;
    let id = idBase;
    let suffix = 2;
    while (seen.has(id)) id = `${idBase}-${suffix++}`;
    seen.add(id);
    try {
      const report = inspectWearableObject3D(gltf.scene, file.name);
      return { id, fileName: file.name, root: gltf.scene, report };
    } catch (error) {
      disposeSlWearable(gltf.scene);
      throw new Error(`无法分析 ${file.name} 的 SL 骨架：${error instanceof Error ? error.message : String(error)}`);
    }
  }));

  const prepared = parsed.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const failed = parsed.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failed) {
    // Promise.allSettled lets every parse finish before we dispose successful
    // siblings; otherwise a rejected batch leaked the GLTFs that parsed first.
    for (const item of prepared) disposeSlWearable(item.root);
    const reason = failed.reason instanceof Error ? failed.reason.message : String(failed.reason);
    throw new Error(`穿戴批次导入失败：${reason}`);
  }
  return prepared;
}

/** Bind a fully parsed import batch to one avatar skeleton in a single call. */
export function bindImportedSlWearableBatch(
  imported: ImportedSlWearable[],
  targetRoot: THREE.Object3D,
): SlWearableSetResult[] {
  return attachWearableSetToSlAvatar(
    imported.map(({ id, root, report }) => ({ id, root, report })),
    targetRoot,
  );
}
