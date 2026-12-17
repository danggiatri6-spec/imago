import * as THREE from "three";
import type { AvatarGesturePreset } from "../../types";
import type { CanonicalBoneId } from "./core/avatarDriver";
import {
  getCachedSlBvhClip,
  preloadCoreSlAnimations,
  preloadSlBvhClip,
  sampleSlBvhQuaternions,
} from "./core/slBvhLoader";
import { computeProceduralPose } from "./vrmPose";

export interface MakeHumanRigInstance {
  /** Root group rotated PI around Y so local +Z (SL BVH forward) faces world -Z. */
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
  boneIndexMap: Record<CanonicalBoneId, number>;
}

const _poseEuler = new THREE.Euler();
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

// Exact measured shoulder/hip pivots & A-pose angles of normalized mh_base_body.obj (1.72m tall)
const SHOULDER_X = 0.165;
const SHOULDER_Y = 1.374;
const A_POSE_ARM_ANGLE = 0.785; // ~45 deg downward slope from shoulder to elbow/wrist
const HIP_X = 0.095;
const HIP_Y = 0.88;
const A_POSE_LEG_SPLAY = 0.145; // ~8.3 deg outward leg splay from hip to ankle in mh_base_body.obj

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Creates a Y-up, +Z-forward T-pose SL Bento skeleton aligned to normalized MakeHuman dimensions.
 */
export function createMakeHumanRig(): MakeHumanRigInstance {
  const root = new THREE.Group();
  root.name = "MakeHumanSlRigRoot";
  // Keep root unrotated at bind time so skeleton boneInverses match the +Z-forward mesh vertices;
  // MakeHumanAvatarRoot applies the outer rotation.y = Math.PI to face world -Z.

  const bones: Partial<Record<CanonicalBoneId, THREE.Bone>> = {};
  const restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  const boneList: THREE.Bone[] = [];
  const boneIndexMap = {} as Record<CanonicalBoneId, number>;

  const makeBone = (
    id: CanonicalBoneId,
    name: string,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones[id] = b;
    restQuats[id] = b.quaternion.clone();
    boneIndexMap[id] = boneList.length;
    boneList.push(b);
    return b;
  };

  // SL Bento canonical bones in T-pose (feet at Y=0, height 1.72m, +Z forward, +X left)
  const pelvis = makeBone("pelvis", "mPelvis", root, 0, 0.92, 0);
  const spine = makeBone("spine", "mTorso", pelvis, 0, 0.14, 0);
  const chest = makeBone("chest", "mChest", spine, 0, 0.18, 0);
  const neck = makeBone("neck", "mNeck", chest, 0, 0.21, 0);
  makeBone("head", "mHead", neck, 0, 0.10, 0);

  // Left arm in horizontal T-pose (+X)
  const lUpper = makeBone("leftUpperArm", "mShoulderLeft", chest, SHOULDER_X, SHOULDER_Y - 1.24, 0);
  const lLower = makeBone("leftLowerArm", "mElbowLeft", lUpper, 0.23, 0, 0);
  makeBone("leftHand", "mWristLeft", lLower, 0.225, 0, 0);

  // Right arm in horizontal T-pose (-X)
  const rUpper = makeBone("rightUpperArm", "mShoulderRight", chest, -SHOULDER_X, SHOULDER_Y - 1.24, 0);
  const rLower = makeBone("rightLowerArm", "mElbowRight", rUpper, -0.23, 0, 0);
  makeBone("rightHand", "mWristRight", rLower, -0.225, 0, 0);

  // Left leg (+X)
  const lHip = makeBone("leftUpperLeg", "mHipLeft", pelvis, HIP_X, -0.04, 0);
  const lKnee = makeBone("leftLowerLeg", "mKneeLeft", lHip, 0, -0.42, 0);
  makeBone("leftFoot", "mAnkleLeft", lKnee, 0, -0.40, 0);

  // Right leg (-X)
  const rHip = makeBone("rightUpperLeg", "mHipRight", pelvis, -HIP_X, -0.04, 0);
  const rKnee = makeBone("rightLowerLeg", "mKneeRight", rHip, 0, -0.42, 0);
  makeBone("rightFoot", "mAnkleRight", rKnee, 0, -0.40, 0);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  skeleton.calculateInverses();

  return { root, skeleton, bones, restQuats, boneIndexMap };
}

/**
 * Smoothly lifts MakeHuman A-pose arms (+45°) into horizontal SL T-pose AND brings
 * splayed A-pose legs (~8.3° outward) inward to straight vertical SL T-pose legs.
 */
export function liftMakeHumanArmsToTPose(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute("position");
  if (!pos) return;
  const norm = geometry.getAttribute("normal");

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const absX = Math.abs(x);

    // 1. Lift A-pose arms to horizontal T-pose
    const armFloorY = 1.20 - Math.max(0, absX - SHOULDER_X) * 1.15;
    if (absX > 0.13 && y >= armFloorY && y < 1.56) {
      const w = smoothstep(0.13, 0.21, absX);
      const sign = x >= 0 ? 1 : -1;
      const angle = sign * A_POSE_ARM_ANGLE * w;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const sx = sign * SHOULDER_X;
      const dx = x - sx;
      const dy = y - SHOULDER_Y;
      pos.setX(i, sx + dx * cos - dy * sin);
      pos.setY(i, SHOULDER_Y + dx * sin + dy * cos);

      if (norm) {
        const nx = norm.getX(i);
        const ny = norm.getY(i);
        norm.setX(i, nx * cos - ny * sin);
        norm.setY(i, nx * sin + ny * cos);
      }
      continue;
    }

    // 2. Straighten A-pose splayed legs into vertical SL T-pose legs
    if (y < HIP_Y && absX > 0.01) {
      const w = smoothstep(HIP_Y, 0.76, y);
      const sign = x >= 0 ? 1 : -1;
      // Left leg (+X) rotates -A_POSE_LEG_SPLAY around Z to swing inward (-X); Right leg (-X) rotates +A_POSE_LEG_SPLAY
      const angle = -sign * A_POSE_LEG_SPLAY * w;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const hx = sign * HIP_X;
      const dx = x - hx;
      const dy = y - HIP_Y;
      pos.setX(i, hx + dx * cos - dy * sin);
      pos.setY(i, HIP_Y + dx * sin + dy * cos);

      if (norm) {
        const nx = norm.getX(i);
        const ny = norm.getY(i);
        norm.setX(i, nx * cos - ny * sin);
        norm.setY(i, nx * sin + ny * cos);
      }
    }
  }
  pos.needsUpdate = true;
  if (norm) norm.needsUpdate = true;
}

/**
 * Computes smooth 4-bone SL Bento skinning weights for MakeHuman vertices in T-pose
 * (+Z forward, Y in [0, 1.72], +X = left).
 */
export function attachMakeHumanSkinning(
  geometry: THREE.BufferGeometry,
  boneIndexMap: Record<CanonicalBoneId, number>,
): void {
  const pos = geometry.getAttribute("position");
  if (!pos) return;

  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const pelvisIdx = boneIndexMap.pelvis;
  const spineIdx = boneIndexMap.spine;
  const chestIdx = boneIndexMap.chest;
  const neckIdx = boneIndexMap.neck;
  const headIdx = boneIndexMap.head;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const absX = Math.abs(x);
    const isLeft = x >= 0;

    let b0 = pelvisIdx;
    let w0 = 1;
    let b1 = pelvisIdx;
    let w1 = 0;

    // 1. Arms in horizontal T-pose (y in [1.20, 1.56], absX > 0.14)
    if (absX > 0.14 && y >= 1.20 && y < 1.56) {
      const upperIdx = isLeft ? boneIndexMap.leftUpperArm : boneIndexMap.rightUpperArm;
      const lowerIdx = isLeft ? boneIndexMap.leftLowerArm : boneIndexMap.rightLowerArm;
      const handIdx = isLeft ? boneIndexMap.leftHand : boneIndexMap.rightHand;

      if (absX < 0.35) {
        const t = smoothstep(0.14, 0.22, absX);
        b0 = upperIdx;
        w0 = t;
        b1 = chestIdx;
        w1 = 1 - t;
      } else if (absX < 0.57) {
        const t = smoothstep(0.35, 0.44, absX);
        b0 = lowerIdx;
        w0 = t;
        b1 = upperIdx;
        w1 = 1 - t;
      } else {
        const t = smoothstep(0.57, 0.65, absX);
        b0 = handIdx;
        w0 = t;
        b1 = lowerIdx;
        w1 = 1 - t;
      }
    }
    // 2. Legs: below pelvis crease (y < 0.90)
    else if (y < 0.90) {
      const hipIdx = isLeft ? boneIndexMap.leftUpperLeg : boneIndexMap.rightUpperLeg;
      const kneeIdx = isLeft ? boneIndexMap.leftLowerLeg : boneIndexMap.rightLowerLeg;
      const footIdx = isLeft ? boneIndexMap.leftFoot : boneIndexMap.rightFoot;

      if (y > 0.80) {
        const hipBlend = smoothstep(0.90, 0.80, y);
        b0 = hipIdx;
        w0 = hipBlend;
        b1 = pelvisIdx;
        w1 = 1 - hipBlend;
      } else if (y > 0.44) {
        const kneeBlend = smoothstep(0.52, 0.42, y);
        b0 = kneeIdx;
        w0 = kneeBlend;
        b1 = hipIdx;
        w1 = 1 - kneeBlend;
      } else {
        const ankleBlend = smoothstep(0.14, 0.06, y);
        b0 = footIdx;
        w0 = ankleBlend;
        b1 = kneeIdx;
        w1 = 1 - ankleBlend;
      }
    }
    // 3. Torso -> Chest -> Neck -> Head
    else if (y < 1.04) {
      const t = smoothstep(0.92, 1.04, y);
      b0 = spineIdx;
      w0 = t;
      b1 = pelvisIdx;
      w1 = 1 - t;
    } else if (y < 1.24) {
      const t = smoothstep(1.06, 1.24, y);
      b0 = chestIdx;
      w0 = t;
      b1 = spineIdx;
      w1 = 1 - t;
    } else if (y < 1.45) {
      const t = smoothstep(1.38, 1.45, y);
      b0 = neckIdx;
      w0 = t;
      b1 = chestIdx;
      w1 = 1 - t;
    } else {
      const t = smoothstep(1.45, 1.53, y);
      b0 = headIdx;
      w0 = t;
      b1 = neckIdx;
      w1 = 1 - t;
    }

    const base = i * 4;
    skinIndices[base] = b0;
    skinIndices[base + 1] = b1;
    skinWeights[base] = w0;
    skinWeights[base + 1] = w1;
  }

  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
}

export function bindMakeHumanGroupToRig(
  sourceGroup: THREE.Group,
  rig: MakeHumanRigInstance,
): THREE.Group {
  const skinnedContainer = new THREE.Group();
  skinnedContainer.name = `${sourceGroup.name}_Skinned`;

  sourceGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geom = mesh.geometry.clone();
    liftMakeHumanArmsToTPose(geom);
    attachMakeHumanSkinning(geom, rig.boneIndexMap);
    const skinned = new THREE.SkinnedMesh(geom, mesh.material);
    skinned.name = mesh.name;
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;
    skinned.frustumCulled = false;
    skinned.bind(rig.skeleton, new THREE.Matrix4());
    skinnedContainer.add(skinned);
  });

  return skinnedContainer;
}

/**
 * Drives the T-pose SL Bento MakeHuman skeleton with SL/OpenSim .bvh animations
 * (falling back to procedural VRM/SL poses while a .bvh clip is downloading).
 */
export function applyMakeHumanSlAnimationFrame(
  rig: MakeHumanRigInstance,
  gesture: AvatarGesturePreset,
  elapsedSec: number,
  reducedMotion: boolean,
  smoothAlpha: number,
): void {
  const alpha = Math.max(0.05, Math.min(1, smoothAlpha));
  preloadCoreSlAnimations();
  const bvhClip = getCachedSlBvhClip(gesture);
  if (!bvhClip) {
    void preloadSlBvhClip(gesture);
  } else {
    const bvhQuats = sampleSlBvhQuaternions(
      bvhClip,
      reducedMotion ? elapsedSec * 0.25 : elapsedSec,
      "bvh-yup",
    );
    for (const [id, q] of Object.entries(bvhQuats) as Array<[CanonicalBoneId, THREE.Quaternion]>) {
      const bone = rig.bones[id];
      const rest = rig.restQuats[id];
      if (!bone || !rest) continue;
      _targetQuat.copy(rest).multiply(q);
      bone.quaternion.slerp(_targetQuat, alpha);
    }
    return;
  }

  // Procedural T-pose fallback while BVH clip is fetching
  const pose = computeProceduralPose(gesture, elapsedSec, reducedMotion);
  const applyBone = (id: CanonicalBoneId, rx: number, ry: number, rz: number) => {
    const bone = rig.bones[id];
    const rest = rig.restQuats[id];
    if (!bone || !rest) return;
    _poseEuler.set(rx, ry, rz, "YXZ");
    _deltaQuat.setFromEuler(_poseEuler);
    _targetQuat.copy(rest).multiply(_deltaQuat);
    bone.quaternion.slerp(_targetQuat, alpha);
  };
  const mapPose = (key: keyof typeof pose, boneId: CanonicalBoneId) => {
    const p = pose[key];
    applyBone(boneId, p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
  };
  mapPose("spine", "spine");
  mapPose("chest", "chest");
  mapPose("head", "head");
  mapPose("leftUpperArm", "leftUpperArm");
  mapPose("rightUpperArm", "rightUpperArm");
  mapPose("leftLowerArm", "leftLowerArm");
  mapPose("rightLowerArm", "rightLowerArm");
  mapPose("leftUpperLeg", "leftUpperLeg");
  mapPose("rightUpperLeg", "rightUpperLeg");
  mapPose("leftLowerLeg", "leftLowerLeg");
  mapPose("rightLowerLeg", "rightLowerLeg");
}
