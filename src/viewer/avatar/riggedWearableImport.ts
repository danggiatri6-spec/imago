import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SL_BENTO_BONE_ALIASES, MAKEHUMAN_BONE_ALIASES, type CanonicalBoneId } from "./core/avatarDriver";
import { SL_SKELETON_BONES } from "./core/slSkeleton";

export type WearableRigProfile = "sl-bento" | "makehuman" | "mixamo" | "vrm-humanoid" | "unknown";
export type WearableRigMatch = "direct" | "retargetable" | "manual-review" | "not-rigged";

export interface RiggedWearableReport {
  rigProfile: WearableRigProfile;
  match: WearableRigMatch;
  skinnedMeshCount: number;
  sourceBoneCount: number;
  recognizedBoneCount: number;
  weightedBoneCount: number;
  mappedWeightedBoneCount: number;
  missingWeightedBones: string[];
  canonicalBones: CanonicalBoneId[];
  boneNames: string[];
  recommendation: string;
}

const CANONICAL_IDS = Object.keys(SL_BENTO_BONE_ALIASES) as CanonicalBoneId[];

function normalizeBoneName(value: string): string {
  return value.toLowerCase().replace(/^mixamorig[:_]?/, "").replace(/^j_bip_/, "")
    .replace(/^[cr]_/, "")
    .replace(/[^a-z0-9]/g, "");
}

const VRM_ALIASES: Record<CanonicalBoneId, string[]> = {
  pelvis: ["hips", "pelvis"],
  spine: ["spine"],
  chest: ["chest"],
  neck: ["neck"],
  head: ["head"],
  leftShoulder: ["lshoulder", "leftshoulder"],
  leftUpperArm: ["lupperarm", "leftupperarm", "leftarm"],
  leftLowerArm: ["llowerarm", "leftlowerarm", "leftforearm"],
  leftHand: ["lhand", "lefthand"],
  rightShoulder: ["rshoulder", "rightshoulder"],
  rightUpperArm: ["rupperarm", "rightupperarm", "rightarm"],
  rightLowerArm: ["rlowerarm", "rightlowerarm", "rightforearm"],
  rightHand: ["rhand", "righthand"],
  leftUpperLeg: ["lupperleg", "leftupperleg", "leftupleg"],
  leftLowerLeg: ["llowerleg", "leftlowerleg", "leftleg"],
  leftFoot: ["lfoot", "leftfoot"],
  rightUpperLeg: ["rupperleg", "rightupperleg", "rightupleg"],
  rightLowerLeg: ["rlowerleg", "rightlowerleg", "rightleg"],
  rightFoot: ["rfoot", "rightfoot"],
};

function aliasesFor(id: CanonicalBoneId): string[] {
  return [
    ...SL_BENTO_BONE_ALIASES[id],
    ...MAKEHUMAN_BONE_ALIASES[id],
    ...VRM_ALIASES[id],
  ].map(normalizeBoneName);
}

function isSlBentoBoneName(name: string): boolean {
  const normalized = normalizeBoneName(name).replace(/^avatar/, "");
  return SL_SKELETON_BONES.some((bone) => [bone.name, ...bone.aliases].some((alias) => normalizeBoneName(alias).replace(/^avatar/, "") === normalized));
}

function canonicalForBone(name: string): CanonicalBoneId | null {
  const normalized = normalizeBoneName(name);
  for (const id of CANONICAL_IDS) {
    if (aliasesFor(id).includes(normalized)) return id;
  }
  return null;
}

function profileForNames(names: string[]): WearableRigProfile {
  const normalized = names.map(normalizeBoneName);
  const has = (name: string) => normalized.includes(normalizeBoneName(name));
  const slHits = names.filter(isSlBentoBoneName).length;
  const mhHits = Object.values(MAKEHUMAN_BONE_ALIASES).flat().filter(has).length;
  const mixamoHits = ["mixamorigHips", "mixamorigSpine", "mixamorigLeftArm", "mixamorigRightArm"].filter(has).length;
  const vrmHits = names.filter((name) => /^J_Bip_/i.test(name)).length;
  if (slHits >= 4) return "sl-bento";
  if (vrmHits >= 4) return "vrm-humanoid";
  if (mixamoHits >= 2) return "mixamo";
  if (mhHits >= 4) return "makehuman";
  return "unknown";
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

function disposeScene(scene: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();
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
  });
}

export function analyzeWearableBoneNames(
  boneNames: string[],
  weightedBoneNames: string[] = boneNames,
  skinnedMeshCount = 1,
): RiggedWearableReport {
  const canonical = new Set<CanonicalBoneId>();
  for (const name of boneNames) {
    const id = canonicalForBone(name);
    if (id) {
      canonical.add(id);
    }
  }
  const isMapped = (name: string) => canonicalForBone(name) !== null || isSlBentoBoneName(name);
  const mappedWeighted = weightedBoneNames.filter(isMapped);
  const missing = weightedBoneNames.filter((name) => !isMapped(name));
  const profile = profileForNames(boneNames);
  const coverage = weightedBoneNames.length ? mappedWeighted.length / weightedBoneNames.length : 0;
  const match: WearableRigMatch = boneNames.length === 0
    ? "not-rigged"
    : profile === "sl-bento" && coverage >= 0.9
      ? "direct"
      : coverage >= 0.75 && canonical.size >= 8
        ? "retargetable"
        : "manual-review";
  const recommendation = match === "direct"
    ? "检测到 SL Bento 骨架。保留原蒙皮权重，可直接匹配 Imago SL Bento Avatar。"
    : match === "retargetable"
      ? "检测到可识别的人形骨架。上传时保留原权重，并通过骨骼别名映射到目标 Avatar；请在预览中确认肩、髋和手腕位置。"
      : match === "not-rigged"
        ? "文件中没有 SkinnedMesh。它不是 Rigged Clothing；请上传带骨骼和蒙皮权重的 GLB/VRM。"
        : "骨骼映射覆盖不足。文件仍可保存为草稿，但不能自动宣称兼容；请检查缺失骨骼或提供目标骨架。";
  return {
    rigProfile: profile,
    match,
    skinnedMeshCount,
    sourceBoneCount: boneNames.length,
    recognizedBoneCount: canonical.size,
    weightedBoneCount: weightedBoneNames.length,
    mappedWeightedBoneCount: mappedWeighted.length,
    missingWeightedBones: [...new Set(missing)],
    canonicalBones: [...canonical],
    boneNames,
    recommendation,
  };
}

export async function inspectRiggedWearable(file: File): Promise<RiggedWearableReport> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "glb" && extension !== "gltf" && extension !== "vrm") {
    return analyzeWearableBoneNames([], [], 0);
  }
  const loader = new GLTFLoader();
  const buffer = await file.arrayBuffer();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buffer, "", (result) => resolve(result), reject);
  });
  try {
    const boneNames: string[] = [];
    const weightedNames = new Set<string>();
    let skinnedMeshCount = 0;
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
      skinnedMeshCount += 1;
      for (const bone of mesh.skeleton.bones) {
        if (!boneNames.includes(bone.name)) boneNames.push(bone.name);
      }
      const indices = mesh.geometry.getAttribute("skinIndex");
      const weights = mesh.geometry.getAttribute("skinWeight");
      if (!indices || !weights) return;
      const used = new Set<number>();
      for (let vertex = 0; vertex < weights.count; vertex += 1) {
        for (let channel = 0; channel < 4; channel += 1) {
          if (weights.getComponent(vertex, channel) > 0) used.add(indices.getComponent(vertex, channel));
        }
      }
      for (const index of used) {
        const name = mesh.skeleton.bones[index]?.name;
        if (name) weightedNames.add(name);
      }
    });
    return analyzeWearableBoneNames(boneNames, [...weightedNames], skinnedMeshCount);
  } finally {
    disposeScene(gltf.scene);
  }
}
