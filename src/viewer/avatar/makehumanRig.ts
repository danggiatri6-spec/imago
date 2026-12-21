import * as THREE from "three";
import type { AvatarGesturePreset } from "../../types";
import type { CanonicalBoneId } from "./core/avatarDriver";
import {
  getCachedSlBvhClip,
  preloadCoreSlAnimations,
  preloadSlBvhClip,
  sampleSlBvhQuaternions,
} from "./core/slBvhLoader";
import { isSlGestureLooped } from "./core/slInternalAnimations";
import { getMakeHumanAssetUrl } from "./makehumanLoader";
import { computeProceduralPose } from "./vrmPose";

export interface MakeHumanRigInstance {
  /** Root group kept unrotated at bind time; MakeHumanAvatarRoot applies rotation.y = PI. */
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
  boneIndexMap: Record<CanonicalBoneId, number>;
}

interface SlRigBoneDef {
  id: CanonicalBoneId;
  name: string;
  parent: CanonicalBoneId | null;
  pos: [number, number, number];
}

interface SlWeightField {
  count: number;
  positions: Float32Array;
  joints: Uint8Array;
  weights: Uint8Array;
  grid: Map<string, number[]>;
}

const DEFAULT_SL_BONE_DEFS: readonly SlRigBoneDef[] = [
  { id: "pelvis", name: "mPelvis", parent: null, pos: [0, 0.921, 0] },
  { id: "spine", name: "mTorso", parent: "pelvis", pos: [0, 0.084, 0] },
  { id: "chest", name: "mChest", parent: "spine", pos: [0, 0.204, -0.014] },
  { id: "neck", name: "mNeck", parent: "chest", pos: [0, 0.253, -0.009] },
  { id: "head", name: "mHead", parent: "neck", pos: [0, 0.078, 0] },
  { id: "leftShoulder", name: "mCollarLeft", parent: "chest", pos: [0.079, 0.165, -0.019] },
  { id: "leftUpperArm", name: "mShoulderLeft", parent: "leftShoulder", pos: [0.086, 0, 0] },
  { id: "leftLowerArm", name: "mElbowLeft", parent: "leftUpperArm", pos: [0.23, 0, 0] },
  { id: "leftHand", name: "mWristLeft", parent: "leftLowerArm", pos: [0.18, 0, 0] },
  { id: "rightShoulder", name: "mCollarRight", parent: "chest", pos: [-0.079, 0.165, -0.019] },
  { id: "rightUpperArm", name: "mShoulderRight", parent: "rightShoulder", pos: [-0.086, 0, 0] },
  { id: "rightLowerArm", name: "mElbowRight", parent: "rightUpperArm", pos: [-0.23, 0, 0] },
  { id: "rightHand", name: "mWristRight", parent: "rightLowerArm", pos: [-0.18, 0, 0] },
  { id: "leftUpperLeg", name: "mHipLeft", parent: "pelvis", pos: [0.118, -0.041, 0.031] },
  { id: "leftLowerLeg", name: "mKneeLeft", parent: "leftUpperLeg", pos: [-0.043, -0.421, 0] },
  { id: "leftFoot", name: "mAnkleLeft", parent: "leftLowerLeg", pos: [0.001, -0.402, -0.027] },
  { id: "rightUpperLeg", name: "mHipRight", parent: "pelvis", pos: [-0.119, -0.041, 0.031] },
  { id: "rightLowerLeg", name: "mKneeRight", parent: "rightUpperLeg", pos: [0.045, -0.421, 0] },
  { id: "rightFoot", name: "mAnkleRight", parent: "rightLowerLeg", pos: [0, -0.402, -0.027] },
];

let cachedRigBoneDefs: readonly SlRigBoneDef[] | null = null;
let cachedWeightField: SlWeightField | null = null;
let preloadRigPromise: Promise<void> | null = null;

const CELL_SIZE = 0.07;
function cellKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

function buildWeightFieldGrid(positions: Float32Array, count: number): Map<string, number[]> {
  const grid = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const cx = Math.floor(positions[o] / CELL_SIZE);
    const cy = Math.floor(positions[o + 1] / CELL_SIZE);
    const cz = Math.floor(positions[o + 2] / CELL_SIZE);
    const k = cellKey(cx, cy, cz);
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(i);
  }
  return grid;
}

export async function preloadMakeHumanSlRigData(): Promise<void> {
  if (cachedRigBoneDefs && cachedWeightField) return;
  if (!preloadRigPromise) {
    preloadRigPromise = (async () => {
      try {
        const [rigRes, wfRes] = await Promise.all([
          fetch(getMakeHumanAssetUrl("rig/sl_makehuman_rig.json")),
          fetch(getMakeHumanAssetUrl("rig/sl_weight_field.bin")),
        ]);
        if (rigRes.ok) {
          const json = (await rigRes.json()) as { bones?: SlRigBoneDef[] };
          if (Array.isArray(json.bones) && json.bones.length >= 17) {
            cachedRigBoneDefs = json.bones;
          }
        }
        if (wfRes.ok) {
          const buf = await wfRes.arrayBuffer();
          const view = new DataView(buf);
          const count = view.getUint32(0, true);
          const posBytes = count * 3 * 4;
          const jointBytes = count * 4;
          const positions = new Float32Array(buf, 4, count * 3);
          const joints = new Uint8Array(buf, 4 + posBytes, jointBytes);
          const weights = new Uint8Array(buf, 4 + posBytes + jointBytes, jointBytes);
          cachedWeightField = {
            count,
            positions,
            joints,
            weights,
            grid: buildWeightFieldGrid(positions, count),
          };
        }
      } catch {
        // Fall back to analytical 19-bone weights if offline
      }
    })();
  }
  return preloadRigPromise;
}

const _poseEuler = new THREE.Euler();
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

// Measured arm centerline of normalized mh_base_body.obj (1.72m tall, left arm +X)
const ARM_CENTERLINE: ReadonlyArray<[number, number, number]> = [
  [0.165, 1.374, 0.016],
  [0.221, 1.335, 0.008],
  [0.259, 1.277, 0.011],
  [0.300, 1.229, 0.025],
  [0.339, 1.201, 0.046],
  [0.389, 1.110, 0.192],
  [0.416, 1.090, 0.221],
  [0.463, 1.046, 0.265],
  [0.490, 1.011, 0.254],
];

const SHOULDER_X = 0.165;
const SHOULDER_Y = 1.374;
const HIP_X = 0.095;
const HIP_Y = 0.88;
const A_POSE_LEG_SPLAY = 0.145; // ~8.3 deg outward leg splay from hip to ankle in mh_base_body.obj

interface ArmSegment {
  ax: number;
  ay: number;
  az: number;
  dx: number;
  dy: number;
  dz: number;
  lenSq: number;
  len: number;
  sx: number;
  sdx: number;
  rot: THREE.Matrix3;
}

const ARM_SEGMENTS: ArmSegment[] = (() => {
  const segs: ArmSegment[] = [];
  const cumLens: number[] = [0];
  for (let i = 0; i < ARM_CENTERLINE.length - 1; i++) {
    const a = ARM_CENTERLINE[i];
    const b = ARM_CENTERLINE[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    cumLens.push(cumLens[i] + len);
  }
  const targetDir = new THREE.Vector3(1, 0, 0);
  const srcDir = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < ARM_CENTERLINE.length - 1; i++) {
    const a = ARM_CENTERLINE[i];
    const b = ARM_CENTERLINE[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const lenSq = dx * dx + dy * dy + dz * dz;
    const len = Math.sqrt(lenSq);
    srcDir.set(dx, dy, dz).normalize();
    q.setFromUnitVectors(srcDir, targetDir);
    m4.makeRotationFromQuaternion(q);
    const rot = new THREE.Matrix3().setFromMatrix4(m4);
    segs.push({
      ax: a[0],
      ay: a[1],
      az: a[2],
      dx,
      dy,
      dz,
      lenSq,
      len,
      sx: SHOULDER_X + cumLens[i],
      sdx: len,
      rot,
    });
  }
  return segs;
})();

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

  const defs = cachedRigBoneDefs ?? DEFAULT_SL_BONE_DEFS;
  const bones: Partial<Record<CanonicalBoneId, THREE.Bone>> = {};
  const restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  const boneList: THREE.Bone[] = [];
  const boneIndexMap = {} as Record<CanonicalBoneId, number>;

  for (const def of defs) {
    const parentObj: THREE.Object3D = def.parent && bones[def.parent] ? bones[def.parent]! : root;
    const b = new THREE.Bone();
    b.name = def.name;
    b.position.set(def.pos[0], def.pos[1], def.pos[2]);
    parentObj.add(b);
    bones[def.id] = b;
    restQuats[def.id] = b.quaternion.clone();
    boneIndexMap[def.id] = boneList.length;
    boneList.push(b);
  }

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  skeleton.calculateInverses();

  return { root, skeleton, bones, restQuats, boneIndexMap };
}

/**
 * Smoothly unbends MakeHuman A-pose arms (downward + forward forearm bend) into horizontal
 * SL T-pose, and straightens splayed A-pose legs (~8.3° outward) into vertical SL T-pose legs.
 */
export function liftMakeHumanArmsToTPose(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute("position");
  if (!pos) return;
  const norm = geometry.getAttribute("normal");
  const shoulderZ = ARM_CENTERLINE[0][2];
  const offVec = new THREE.Vector3();
  const normVec = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const absX = Math.abs(x);

    // 1. Unbend A-pose arms along measured arm centerline into straight +X/-X T-pose
    if (absX > 0.13 && y > 0.95 && y < 1.56) {
      const sign = x >= 0 ? 1 : -1;
      const lx = absX;
      let bestDistSq = Infinity;
      let bestIdx = 0;
      let bestU = 0;
      for (let s = 0; s < ARM_SEGMENTS.length; s++) {
        const seg = ARM_SEGMENTS[s];
        const u = Math.max(
          0,
          Math.min(
            1,
            ((lx - seg.ax) * seg.dx + (y - seg.ay) * seg.dy + (z - seg.az) * seg.dz) / seg.lenSq,
          ),
        );
        const px = seg.ax + u * seg.dx;
        const py = seg.ay + u * seg.dy;
        const pz = seg.az + u * seg.dz;
        const dSq = (lx - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = s;
          bestU = u;
        }
      }
      const seg = ARM_SEGMENTS[bestIdx];
      const px = seg.ax + bestU * seg.dx;
      const py = seg.ay + bestU * seg.dy;
      const pz = seg.az + bestU * seg.dz;
      offVec.set(lx - px, y - py, z - pz).applyMatrix3(seg.rot);
      const tx = sign * (seg.sx + bestU * seg.sdx + offVec.x);
      const ty = SHOULDER_Y + offVec.y;
      const tz = shoulderZ + offVec.z;

      const w = smoothstep(0.13, 0.21, absX);
      pos.setXYZ(i, x + (tx - x) * w, y + (ty - y) * w, z + (tz - z) * w);

      if (norm && w > 0.5) {
        normVec.set(sign * norm.getX(i), norm.getY(i), norm.getZ(i)).applyMatrix3(seg.rot);
        norm.setXYZ(i, sign * normVec.x, normVec.y, normVec.z);
      }
      continue;
    }

    // 2. Straighten A-pose splayed legs into vertical SL T-pose legs
    if (y < HIP_Y && absX > 0.01) {
      const w = smoothstep(HIP_Y, 0.76, y);
      const sign = x >= 0 ? 1 : -1;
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

function findNearestWeightSample(wf: SlWeightField, x: number, y: number, z: number): number {
  const cx = Math.floor(x / CELL_SIZE);
  const cy = Math.floor(y / CELL_SIZE);
  const cz = Math.floor(z / CELL_SIZE);
  let bestIdx = -1;
  let bestDistSq = Infinity;

  for (let r = 0; r <= 2 && bestIdx < 0; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          const bucket = wf.grid.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (!bucket) continue;
          for (const idx of bucket) {
            const o = idx * 3;
            const dSq =
              (x - wf.positions[o]) ** 2 +
              (y - wf.positions[o + 1]) ** 2 +
              (z - wf.positions[o + 2]) ** 2;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestIdx = idx;
            }
          }
        }
      }
    }
  }

  if (bestIdx >= 0) return bestIdx;

  // Brute-force fallback for far outlier vertices
  for (let idx = 0; idx < wf.count; idx++) {
    const o = idx * 3;
    const dSq =
      (x - wf.positions[o]) ** 2 +
      (y - wf.positions[o + 1]) ** 2 +
      (z - wf.positions[o + 2]) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = idx;
    }
  }
  return Math.max(0, bestIdx);
}

/**
 * Computes 4-bone SL Bento skinning weights for MakeHuman vertices in T-pose.
 * Uses the Ruth2 v4 Avastar weight field when preloaded, with analytical fallback for unit tests.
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

  const wf = cachedWeightField;
  if (wf) {
    for (let i = 0; i < count; i++) {
      const sample = findNearestWeightSample(wf, pos.getX(i), pos.getY(i), pos.getZ(i));
      const base = i * 4;
      const sBase = sample * 4;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        skinIndices[base + k] = wf.joints[sBase + k];
        const w = wf.weights[sBase + k] / 255;
        skinWeights[base + k] = w;
        sum += w;
      }
      if (sum > 0) {
        for (let k = 0; k < 4; k++) skinWeights[base + k] /= sum;
      } else {
        skinWeights[base] = 1;
      }
    }
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
    return;
  }

  // Analytical fallback when sl_weight_field.bin is not yet loaded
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
    } else if (y < 0.90) {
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
    } else if (y < 1.04) {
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
      isSlGestureLooped(gesture),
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
