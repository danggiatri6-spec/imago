import * as THREE from "three";
import { SL_SKELETON_BONES } from "./core/slSkeleton";

function matchesSlBoneAlias(name: string, alias: string): boolean {
  const raw = name.trim();
  const lower = raw.toLowerCase();
  const candidate = alias.trim().toLowerCase();
  if (lower === candidate) return true;
  if (lower.endsWith(candidate)) {
    const prefix = lower.slice(0, -candidate.length);
    if (/[_:| -]$/.test(prefix)) return true;
  }
  // Match exporter prefixes such as ArmaturemPelvis without accepting arbitrary
  // custom names that merely happen to end in a short alias like "joint".
  const bentoSuffix = raw.match(/(m[A-Z][A-Za-z0-9]+)$/)?.[1];
  return Boolean(bentoSuffix && bentoSuffix.toLowerCase() === candidate);
}

function canonicalSlBoneName(name: string): string | null {
  for (const definition of SL_SKELETON_BONES) {
    if ([definition.name, ...definition.aliases].some((alias) => matchesSlBoneAlias(name, alias))) {
      return definition.name;
    }
  }
  return null;
}

export interface SlBentoWearableBindingResult {
  skinnedMeshCount: number;
  weightedBoneCount: number;
  boundBoneCount: number;
}

/**
 * Rebinds a loaded SL Bento wearable to the live Imago SL Bento skeleton.
 * This deliberately accepts SL Bento source rigs only: Mixamo/VRM/MakeHuman
 * need a proportion-aware retarget pass and must not be bound by name alone.
 */
export function bindSlBentoWearableScene(
  scene: THREE.Object3D,
  targetBones: Record<string, THREE.Object3D>,
): SlBentoWearableBindingResult {
  let skinnedMeshCount = 0;
  let weightedBoneCount = 0;
  let boundBoneCount = 0;
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.skeleton) meshes.push(mesh);
  });
  if (meshes.length === 0) {
    throw new Error("Rigged Clothing 缺少 SkinnedMesh，无法绑定到 Avatar。");
  }

  scene.updateMatrixWorld(true);
  for (const mesh of meshes) {
    const sourceSkeleton = mesh.skeleton;
    // Build this map from the mesh's own skeleton: a GLB may contain multiple
    // armatures, and a scene-wide first-match index would bind later meshes wrong.
    const sourceToTarget = new Map<THREE.Object3D, THREE.Object3D>();
    for (const sourceBone of sourceSkeleton.bones) {
      const canonicalName = canonicalSlBoneName(sourceBone.name);
      const targetBone = canonicalName ? targetBones[canonicalName] : undefined;
      if (targetBone) sourceToTarget.set(sourceBone, targetBone);
    }

    const skinIndex = mesh.geometry.getAttribute("skinIndex");
    const skinWeight = mesh.geometry.getAttribute("skinWeight");
    if (!skinIndex || !skinWeight) {
      throw new Error(`Rigged Clothing 网格 ${mesh.name || "(unnamed)"} 缺少 skinIndex/skinWeight。`);
    }

    const weightedIndices = new Set<number>();
    for (let vertex = 0; vertex < skinWeight.count; vertex += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        if (skinWeight.getComponent(vertex, channel) > 0) {
          weightedIndices.add(skinIndex.getComponent(vertex, channel));
        }
      }
    }
    weightedBoneCount += weightedIndices.size;

    const remappedBones = sourceSkeleton.bones.map((sourceBone, index) => {
      let target = sourceToTarget.get(sourceBone);
      if (!target && weightedIndices.has(index)) {
        throw new Error(`无法将加权骨骼“${sourceBone.name || index}”映射到 SL Bento；请使用 SL Bento Rigged Clothing。`);
      }
      if (!target) {
        let ancestor = sourceBone.parent;
        while (ancestor && !target) {
          target = sourceToTarget.get(ancestor);
          ancestor = ancestor.parent;
        }
      }
      if (!target) target = targetBones.mPelvis;
      if (!target) {
        throw new Error("当前 Avatar 没有可用的 SL Bento Pelvis 骨骼。");
      }
      if (weightedIndices.has(index)) boundBoneCount += 1;
      return target;
    });

    const inverses = remappedBones.map((bone) => {
      bone.updateWorldMatrix(true, false);
      return bone.matrixWorld.clone().invert();
    });
    const targetSkeleton = new THREE.Skeleton(remappedBones as THREE.Bone[], inverses);
    mesh.bind(targetSkeleton, mesh.bindMatrix);
    mesh.skeleton.update();
    skinnedMeshCount += 1;
  }

  return { skinnedMeshCount, weightedBoneCount, boundBoneCount };
}

function disposeMaterialResources(
  material: THREE.Material,
  disposedMaterials: Set<THREE.Material>,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (disposedMaterials.has(material)) return;
  disposedMaterials.add(material);
  const disposeTextureValue = (value: unknown): void => {
    if ((value as THREE.Texture | null)?.isTexture) {
      const texture = value as THREE.Texture;
      if (!disposedTextures.has(texture)) {
        disposedTextures.add(texture);
        texture.dispose();
      }
    } else if (Array.isArray(value)) {
      value.forEach(disposeTextureValue);
    } else if (value && typeof value === "object" && "value" in value) {
      disposeTextureValue((value as { value: unknown }).value);
    }
  };
  for (const value of Object.values(material)) disposeTextureValue(value);
  if ("uniforms" in material && material.uniforms) {
    for (const uniform of Object.values(material.uniforms)) disposeTextureValue(uniform);
  }
  material.dispose();
}

/** Releases garment-owned geometry, textures, materials, and skeleton resources exactly once. */
export function disposeRiggedWearableScene(scene: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();
  const disposedSkeletons = new Set<THREE.Skeleton>();
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material) disposeMaterialResources(material, disposedMaterials, disposedTextures);
    }
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton && !disposedSkeletons.has(skinned.skeleton)) {
      disposedSkeletons.add(skinned.skeleton);
      skinned.skeleton.dispose();
    }
  });
}
