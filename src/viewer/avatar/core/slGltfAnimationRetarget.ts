import * as THREE from "three";
import type { AvatarGesturePreset } from "../../../types";
import type { CanonicalBoneId } from "./avatarDriver";
import { SL_BENTO_BONE_ALIASES } from "./avatarDriver";
import { isSlGestureLooped } from "./slInternalAnimations";
import { indexSlBentoBones, slRotationToThree } from "./slSkeleton";
import { getCachedSlBvhClip, preloadSlBvhClip, sampleSlBvhQuaternions } from "./slBvhLoader";

const _convertedSlDelta = new THREE.Quaternion();
const _targetBoneRotation = new THREE.Quaternion();

export interface SlBvhRigBinding {
  root: THREE.Object3D;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
  mappedBoneCount: number;
  mappedNames: Partial<Record<CanonicalBoneId, string>>;
  missingBoneIds: CanonicalBoneId[];
}

const EXTRA_ALIASES: Partial<Record<CanonicalBoneId, string[]>> = {
  pelvis: ["hip", "hips", "root", "pelvis", "mPelvis", "PELVIS"],
  spine: ["abdomen", "spine", "mTorso", "spine_01", "BELLY"],
  chest: ["chest", "upperchest", "mChest", "spine_03", "CHEST"],
  neck: ["neck", "mNeck", "neck_01", "NECK"],
  head: ["head", "mHead", "HEAD"],
  leftShoulder: ["lcollar", "mCollarLeft", "leftshoulder", "clavicle_l", "L_CLAVICLE"],
  leftUpperArm: ["lshldr", "mShoulderLeft", "leftupperarm", "upperarm_l", "L_UPPER_ARM"],
  leftLowerArm: ["lforearm", "mElbowLeft", "leftlowerarm", "lowerarm_l", "L_LOWER_ARM"],
  leftHand: ["lhand", "mWristLeft", "lefthand", "hand_l", "L_HAND"],
  rightShoulder: ["rcollar", "mCollarRight", "rightshoulder", "clavicle_r", "R_CLAVICLE"],
  rightUpperArm: ["rshldr", "mShoulderRight", "rightupperarm", "upperarm_r", "R_UPPER_ARM"],
  rightLowerArm: ["rforearm", "mElbowRight", "rightlowerarm", "lowerarm_r", "R_LOWER_ARM"],
  rightHand: ["rhand", "mWristRight", "righthand", "hand_r", "R_HAND"],
  leftUpperLeg: ["lthigh", "mHipLeft", "leftupperleg", "thigh_l", "L_UPPER_LEG"],
  leftLowerLeg: ["lshin", "mKneeLeft", "leftlowerleg", "shin_l", "calf_l", "L_LOWER_LEG"],
  leftFoot: ["lfoot", "mAnkleLeft", "leftfoot", "foot_l"],
  rightUpperLeg: ["rthigh", "mHipRight", "rightupperleg", "thigh_r", "R_UPPER_LEG"],
  rightLowerLeg: ["rshin", "mKneeRight", "rightlowerleg", "shin_r", "calf_r", "R_LOWER_LEG"],
  rightFoot: ["rfoot", "mAnkleRight", "rightfoot", "foot_r"],
};

export interface SlBentoRigValidationReport {
  hasSkinnedMesh: boolean;
  skinnedMeshCount: number;
  skeletonBoneCount: number;
  weightedBoneCount: number;
  weightedBoneNames: string[];
  mappedCoreJointCount: number;
  missingCoreJointIds: CanonicalBoneId[];
  bentoExtendedBoneCount: number;
  hierarchyIssues: Array<{ boneId: CanonicalBoneId; expectedParent: CanonicalBoneId | null; actualParent: CanonicalBoneId | null }>;
  skeletonNames: string[];
}

const BENTO_EXTENDED_BONE_PATTERN = /^m(?:Face|Hand|Wing|Tail|Eye|Jaw|Lip|Tongue|Finger|Thumb|Index|Middle|Ring|Pinky|Toe|Foot|Ear|Breast|Butt|Pec)/i;
const EXPECTED_CORE_PARENT: Record<CanonicalBoneId, CanonicalBoneId | null> = {
  pelvis: null,
  spine: "pelvis",
  chest: "spine",
  neck: "chest",
  head: "neck",
  leftShoulder: "chest",
  leftUpperArm: "leftShoulder",
  leftLowerArm: "leftUpperArm",
  leftHand: "leftLowerArm",
  rightShoulder: "chest",
  rightUpperArm: "rightShoulder",
  rightLowerArm: "rightUpperArm",
  rightHand: "rightLowerArm",
  leftUpperLeg: "pelvis",
  leftLowerLeg: "leftUpperLeg",
  leftFoot: "leftLowerLeg",
  rightUpperLeg: "pelvis",
  rightLowerLeg: "rightUpperLeg",
  rightFoot: "rightLowerLeg",
};


/** Inspect imported GLB skinning and report core SL/Bento coverage without altering the source rig. */
export function validateSlBentoRig(root: THREE.Object3D): SlBentoRigValidationReport {
  const binding = createSlBvhRigBinding(root);
  const skeletonNames = new Set<string>();
  let skinnedMeshCount = 0;
  const weightedBoneNames = new Set<string>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      skinnedMeshCount++;
      for (const bone of obj.skeleton.bones) skeletonNames.add(bone.name);
      const skinIndices = obj.geometry.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
      const skinWeights = obj.geometry.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
      if (skinIndices && skinWeights) {
        const readComponent = (attribute: THREE.BufferAttribute, vertex: number, component: number) => {
          if (component === 0) return attribute.getX(vertex);
          if (component === 1) return attribute.getY(vertex);
          if (component === 2) return attribute.getZ(vertex);
          return attribute.getW(vertex);
        };
        for (let vertex = 0; vertex < Math.min(skinIndices.count, skinWeights.count); vertex++) {
          for (let component = 0; component < 4; component++) {
            if (readComponent(skinWeights, vertex, component) <= 1e-6) continue;
            const boneIndex = Math.round(readComponent(skinIndices, vertex, component));
            const bone = obj.skeleton.bones[boneIndex];
            if (bone) weightedBoneNames.add(bone.name);
          }
        }
      }
    }
    if (obj instanceof THREE.Bone) skeletonNames.add(obj.name);
  });
  const extendedNames = [...skeletonNames].filter((name) => BENTO_EXTENDED_BONE_PATTERN.test(name));
  const canonicalByBone = new Map<THREE.Bone, CanonicalBoneId>();
  for (const [id, bone] of Object.entries(binding.bones) as Array<[CanonicalBoneId, THREE.Bone]>) {
    canonicalByBone.set(bone, id);
  }
  const hierarchyIssues: SlBentoRigValidationReport["hierarchyIssues"] = [];
  for (const [id, bone] of Object.entries(binding.bones) as Array<[CanonicalBoneId, THREE.Bone]>) {
    let ancestor = bone.parent;
    let actualParent: CanonicalBoneId | null = null;
    while (ancestor && !actualParent) {
      if (ancestor instanceof THREE.Bone) actualParent = canonicalByBone.get(ancestor) ?? null;
      ancestor = ancestor.parent;
    }
    const expectedParent = EXPECTED_CORE_PARENT[id];
    if (actualParent !== expectedParent) hierarchyIssues.push({ boneId: id, expectedParent, actualParent });
  }
  return {
    hasSkinnedMesh: skinnedMeshCount > 0,
    skinnedMeshCount,
    skeletonBoneCount: skeletonNames.size,
    weightedBoneCount: weightedBoneNames.size,
    weightedBoneNames: [...weightedBoneNames].sort(),
    mappedCoreJointCount: binding.mappedBoneCount,
    missingCoreJointIds: binding.missingBoneIds,
    bentoExtendedBoneCount: extendedNames.length,
    hierarchyIssues,
    skeletonNames: [...skeletonNames].sort(),
  };
}

function normalizeBoneName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Collect bones that actually receive non-zero vertex skin weights. */
function collectWeightedBones(root: THREE.Object3D): Set<THREE.Bone> {
  const weighted = new Set<THREE.Bone>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.SkinnedMesh)) return;
    const indices = obj.geometry.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
    const weights = obj.geometry.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
    if (!indices || !weights) return;
    const read = (attribute: THREE.BufferAttribute, vertex: number, component: number) =>
      component === 0 ? attribute.getX(vertex) : component === 1 ? attribute.getY(vertex) :
        component === 2 ? attribute.getZ(vertex) : attribute.getW(vertex);
    for (let vertex = 0; vertex < Math.min(indices.count, weights.count); vertex++) {
      for (let component = 0; component < 4; component++) {
        if (read(weights, vertex, component) <= 1e-6) continue;
        const bone = obj.skeleton.bones[Math.round(read(indices, vertex, component))];
        if (bone) weighted.add(bone);
      }
    }
  });
  return weighted;
}

/** Bind an existing skinned GLB skeleton to the shared SL BVH canonical joint map. */
export function createSlBvhRigBinding(root: THREE.Object3D): SlBvhRigBinding {
  const canonicalSlBones = indexSlBentoBones(root);
  const weightedBones = collectWeightedBones(root);
  const byName = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      byName.set(normalizeBoneName(obj.name), obj);
    }
  });

  const bones: Partial<Record<CanonicalBoneId, THREE.Bone>> = {};
  const restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  const mappedNames: Partial<Record<CanonicalBoneId, string>> = {};
  const missingBoneIds: CanonicalBoneId[] = [];
  for (const id of Object.keys(SL_BENTO_BONE_ALIASES) as CanonicalBoneId[]) {
    const candidates = [
      ...SL_BENTO_BONE_ALIASES[id],
      ...(EXTRA_ALIASES[id] ?? []),
    ];
    const canonicalName = SL_BENTO_BONE_ALIASES[id][0];
    const indexedBone = canonicalSlBones.get(canonicalName);
    const candidateBones = candidates
      .map((name) => byName.get(normalizeBoneName(name)))
      .filter((candidate): candidate is THREE.Bone => candidate instanceof THREE.Bone);
    // Some SL-compatible exports retain both an unweighted canonical m* node
    // and a weighted legacy-named node (for example PELVIS). Both names refer
    // to the same SL joint role; animate the node actually used by skinning.
    // The AK Mesh Head is expected to use this same SL-compatible rig, not a
    // separate head-only skeleton.
    const bone = candidateBones.find((candidate) => weightedBones.has(candidate)) ??
      (indexedBone instanceof THREE.Bone ? indexedBone : undefined) ?? candidateBones[0];
    if (!bone) {
      missingBoneIds.push(id);
      continue;
    }
    bones[id] = bone;
    mappedNames[id] = bone.name;
    restQuats[id] = bone.quaternion.clone();
  }
  return { root, bones, restQuats, mappedBoneCount: Object.keys(bones).length, mappedNames, missingBoneIds };
}

/** Fetch/cache one bundled SL internal BVH clip (stand, walk, run, fly, jump, sit, etc.). */
export function preloadSlBvhAnimation(gesture: AvatarGesturePreset): Promise<unknown> {
  return preloadSlBvhClip(gesture);
}

/** Apply native-format SL BVH local rotations onto the matched GLB bones, relative to their bind pose. */
export function applySlBvhAnimation(
  binding: SlBvhRigBinding,
  gesture: AvatarGesturePreset,
  elapsedSec: number,
  smoothAlpha = 1,
): boolean {
  const clip = getCachedSlBvhClip(gesture);
  if (!clip) {
    void preloadSlBvhClip(gesture);
    return false;
  }
  const sampled = sampleSlBvhQuaternions(clip, elapsedSec, "sl-zup", isSlGestureLooped(gesture));
  const alpha = THREE.MathUtils.clamp(smoothAlpha, 0.01, 1);
  let applied = 0;
  for (const [id, targetDelta] of Object.entries(sampled) as Array<[CanonicalBoneId, THREE.Quaternion]>) {
    const bone = binding.bones[id];
    const rest = binding.restQuats[id];
    if (!bone || !rest) continue;
    const target = _targetBoneRotation.copy(rest).multiply(slRotationToThree(targetDelta, _convertedSlDelta));
    bone.quaternion.slerp(target, alpha);
    applied++;
  }
  return applied > 0;
}
