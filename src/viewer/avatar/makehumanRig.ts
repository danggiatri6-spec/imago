import * as THREE from "three";
import type { AvatarGesturePreset } from "../../types";
import type { CanonicalBoneId } from "./core/avatarDriver";
import { getMakeHumanAssetUrl } from "./makehumanLoader";

export interface MakeHumanRigInstance {
  /** Root group rotated PI around Y so local +Z (MakeHuman forward) faces world -Z. */
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
  boneIndexMap: Record<CanonicalBoneId, number>;
}

const _poseEuler = new THREE.Euler();
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();
const DEG2RAD = Math.PI / 180;

const MAKEHUMAN_GESTURE_POSE_FILES: Partial<Record<AvatarGesturePreset, string>> = {
  idle: "poses/standing01/standing01.bvh",
  walk: "poses/standing02/standing02.bvh",
  run: "poses/run01/run01.bvh",
  fly: "poses/fly01/fly01.bvh",
  jump: "poses/fly02/fly02.bvh",
  "jump-charge": "poses/fly02/fly02.bvh",
  sit: "poses/sit01/sit01.bvh",
  bow: "poses/fight01/fight01.bvh",
  dance: "poses/gym01/gym01.bvh",
  laugh: "poses/standing03/standing03.bvh",
  cheer: "poses/elvs_yoga_star_pose_1/elvs_yoga_star_pose_1.bvh",
  wave: "poses/henny_cyclist_waving/henny_cyclist_waving.bvh",
};

const MH_BVH_JOINT_TO_CANONICAL: Record<string, CanonicalBoneId> = {
  root: "pelvis",
  spine05: "spine",
  spine04: "spine",
  spine03: "spine",
  spine02: "chest",
  spine01: "chest",
  neck01: "neck",
  neck02: "neck",
  head: "head",
  "upperarm01.l": "leftUpperArm",
  "lowerarm01.l": "leftLowerArm",
  "wrist.l": "leftHand",
  "upperarm01.r": "rightUpperArm",
  "lowerarm01.r": "rightLowerArm",
  "wrist.r": "rightHand",
  "upperleg01.l": "leftUpperLeg",
  "lowerleg01.l": "leftLowerLeg",
  "foot.l": "leftFoot",
  "upperleg01.r": "rightUpperLeg",
  "lowerleg01.r": "rightLowerLeg",
  "foot.r": "rightFoot",
};

type ParsedMakeHumanPose = Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
const mhPoseCache = new Map<string, ParsedMakeHumanPose>();
const mhPoseInflight = new Map<string, Promise<ParsedMakeHumanPose | null>>();

export function parseMakeHumanBvhPose(bvhText: string): ParsedMakeHumanPose {
  const lines = bvhText.split(/\r?\n/);
  const stack: Array<{ name: string }> = [];
  const joints: Array<{
    boneId: CanonicalBoneId | null;
    channelOffset: number;
    hasPos: boolean;
    rotOrder: THREE.EulerOrder;
  }> = [];
  let channelOffset = 0;
  let motionStartIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line === "MOTION") {
      motionStartIdx = i;
      break;
    }
    if (line.startsWith("ROOT ") || line.startsWith("JOINT ")) {
      const name = line.split(/\s+/)[1] ?? "";
      stack.push({ name });
    } else if (line.startsWith("End Site")) {
      stack.push({ name: "__end__" });
    } else if (line === "}") {
      stack.pop();
    } else if (line.startsWith("CHANNELS ")) {
      const parts = line.split(/\s+/);
      const count = parseInt(parts[1] ?? "0", 10);
      const chans = parts.slice(2, 2 + count);
      const hasPos = chans.some((c) => c.endsWith("position"));
      const rotChars = chans
        .filter((c) => c.endsWith("rotation"))
        .map((c) => c[0].toUpperCase())
        .join("");
      const rotOrder = (rotChars.length === 3 ? rotChars : "XYZ") as THREE.EulerOrder;
      const curName = (stack[stack.length - 1]?.name ?? "").toLowerCase();
      const boneId = MH_BVH_JOINT_TO_CANONICAL[curName] ?? null;
      joints.push({ boneId, channelOffset, hasPos, rotOrder });
      channelOffset += count;
    }
  }

  const out: ParsedMakeHumanPose = {};
  if (motionStartIdx < 0) return out;

  // Read first frame values (whitespace-separated numbers after Frame Time:)
  const nums: number[] = [];
  for (let i = motionStartIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("Frames:") || line.startsWith("Frame Time:")) continue;
    for (const tok of line.split(/\s+/)) {
      const v = parseFloat(tok);
      if (Number.isFinite(v)) nums.push(v);
    }
    if (nums.length >= channelOffset) break;
  }

  for (const j of joints) {
    if (!j.boneId) continue;
    const off = j.channelOffset + (j.hasPos ? 3 : 0);
    if (off + 2 >= nums.length) continue;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    for (let k = 0; k < 3; k++) {
      const axis = j.rotOrder[k];
      const rad = nums[off + k] * DEG2RAD;
      if (axis === "X") rx = rad;
      else if (axis === "Y") ry = rad;
      else if (axis === "Z") rz = rad;
    }
    _poseEuler.set(rx, ry, rz, j.rotOrder);
    _deltaQuat.setFromEuler(_poseEuler);
    if (out[j.boneId]) {
      out[j.boneId]!.multiply(_deltaQuat);
    } else {
      out[j.boneId] = _deltaQuat.clone();
    }
  }

  return out;
}

function getCachedMakeHumanPose(gesture: AvatarGesturePreset): ParsedMakeHumanPose | null {
  const file = MAKEHUMAN_GESTURE_POSE_FILES[gesture] ?? MAKEHUMAN_GESTURE_POSE_FILES.idle!;
  return mhPoseCache.get(file) ?? null;
}

function preloadMakeHumanPose(gesture: AvatarGesturePreset): Promise<ParsedMakeHumanPose | null> {
  const file = MAKEHUMAN_GESTURE_POSE_FILES[gesture] ?? MAKEHUMAN_GESTURE_POSE_FILES.idle!;
  const cached = mhPoseCache.get(file);
  if (cached) return Promise.resolve(cached);
  const inflight = mhPoseInflight.get(file);
  if (inflight) return inflight;

  const promise = fetch(getMakeHumanAssetUrl(file))
    .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((text) => {
      const parsed = parseMakeHumanBvhPose(text);
      mhPoseCache.set(file, parsed);
      return parsed;
    })
    .catch(() => null)
    .finally(() => {
      mhPoseInflight.delete(file);
    });
  mhPoseInflight.set(file, promise);
  return promise;
}

export function createMakeHumanRig(): MakeHumanRigInstance {
  const root = new THREE.Group();
  root.name = "MakeHumanSlRigRoot";
  // Local +Z faces world -Z (avatar forward), local +X is avatar's left, local +Y is up
  root.rotation.y = Math.PI;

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

  // Anatomical joint positions in meters (feet at Y=0, height ~1.72m, facing +Z, +X = left)
  const pelvis = makeBone("pelvis", "mPelvis", root, 0, 0.92, 0);
  const spine = makeBone("spine", "mTorso", pelvis, 0, 0.14, 0);
  const chest = makeBone("chest", "mChest", spine, 0, 0.20, 0);
  const neck = makeBone("neck", "mNeck", chest, 0, 0.22, 0);
  makeBone("head", "mHead", neck, 0, 0.10, 0);

  // Left arm (+X in +Z-forward local space)
  const lUpper = makeBone("leftUpperArm", "mShoulderLeft", chest, 0.17, 0.16, 0);
  const lLower = makeBone("leftLowerArm", "mElbowLeft", lUpper, 0.19, -0.17, 0);
  makeBone("leftHand", "mWristLeft", lLower, 0.17, -0.15, 0);

  // Right arm (-X in +Z-forward local space)
  const rUpper = makeBone("rightUpperArm", "mShoulderRight", chest, -0.17, 0.16, 0);
  const rLower = makeBone("rightLowerArm", "mElbowRight", rUpper, -0.19, -0.17, 0);
  makeBone("rightHand", "mWristRight", rLower, -0.17, -0.15, 0);

  // Left leg (+X)
  const lHip = makeBone("leftUpperLeg", "mHipLeft", pelvis, 0.09, -0.04, 0);
  const lKnee = makeBone("leftLowerLeg", "mKneeLeft", lHip, 0, -0.42, 0);
  makeBone("leftFoot", "mAnkleLeft", lKnee, 0, -0.40, 0);

  // Right leg (-X)
  const rHip = makeBone("rightUpperLeg", "mHipRight", pelvis, -0.09, -0.04, 0);
  const rKnee = makeBone("rightLowerLeg", "mKneeRight", rHip, 0, -0.42, 0);
  makeBone("rightFoot", "mAnkleRight", rKnee, 0, -0.40, 0);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  skeleton.calculateInverses();

  return { root, skeleton, bones, restQuats, boneIndexMap };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes smooth 4-bone skinning weights for MakeHuman vertices in normalized
 * (+Z forward, Y in [0, 1.72], +X = left) space.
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

    // 1. Arms: only vertices above the armpit-to-wrist diagonal (excludes wide tunic hems/skirts)
    const armFloorY = 1.24 - Math.max(0, absX - 0.18) * 0.95;
    if (absX > 0.18 && y >= armFloorY && y < 1.56) {
      const upperIdx = isLeft ? boneIndexMap.leftUpperArm : boneIndexMap.rightUpperArm;
      const lowerIdx = isLeft ? boneIndexMap.leftLowerArm : boneIndexMap.rightLowerArm;
      const handIdx = isLeft ? boneIndexMap.leftHand : boneIndexMap.rightHand;

      const armBlend = smoothstep(0.18, 0.24, absX);
      if (absX < 0.36) {
        b0 = upperIdx;
        w0 = armBlend;
        b1 = chestIdx;
        w1 = 1 - armBlend;
      } else if (absX < 0.54) {
        const elbowBlend = smoothstep(0.32, 0.40, absX);
        b0 = lowerIdx;
        w0 = elbowBlend;
        b1 = upperIdx;
        w1 = 1 - elbowBlend;
      } else {
        const wristBlend = smoothstep(0.50, 0.58, absX);
        b0 = handIdx;
        w0 = wristBlend;
        b1 = lowerIdx;
        w1 = 1 - wristBlend;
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
    } else if (y < 1.48) {
      const t = smoothstep(1.40, 1.48, y);
      b0 = neckIdx;
      w0 = t;
      b1 = chestIdx;
      w1 = 1 - t;
    } else {
      const t = smoothstep(1.48, 1.55, y);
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
 * Drives MakeHuman avatar bones using MakeHuman's native .bvh poses (public/avatars/makehuman/poses/)
 * combined with smooth locomotion swing for walk/run/fly/dance.
 */
export function applyMakeHumanSlAnimationFrame(
  rig: MakeHumanRigInstance,
  gesture: AvatarGesturePreset,
  elapsedSec: number,
  reducedMotion: boolean,
  smoothAlpha: number,
): void {
  const alpha = Math.max(0.05, Math.min(1, smoothAlpha));
  const pose = getCachedMakeHumanPose(gesture);
  if (!pose) {
    void preloadMakeHumanPose(gesture);
  }

  const t = reducedMotion ? elapsedSec * 0.25 : elapsedSec;
  const stride =
    gesture === "run"
      ? Math.sin(t * 9.5) * 0.55
      : gesture === "walk"
        ? Math.sin(t * 6.5) * 0.36
        : 0;
  const kneeSwing =
    gesture === "run"
      ? Math.max(0, -Math.sin(t * 9.5)) * 0.55
      : gesture === "walk"
        ? Math.max(0, -Math.sin(t * 6.5)) * 0.32
        : 0;
  const kneeSwingR =
    gesture === "run"
      ? Math.max(0, Math.sin(t * 9.5)) * 0.55
      : gesture === "walk"
        ? Math.max(0, Math.sin(t * 6.5)) * 0.32
        : 0;
  const sway = gesture === "dance" ? Math.sin(t * 4.5) * 0.14 : Math.sin(t * 1.4) * 0.015;

  for (const id of Object.keys(rig.bones) as CanonicalBoneId[]) {
    const bone = rig.bones[id];
    const rest = rig.restQuats[id];
    if (!bone || !rest) continue;

    _targetQuat.copy(rest);
    const poseQuat = pose?.[id];
    if (poseQuat) {
      _targetQuat.multiply(poseQuat);
    }

    // Add gentle locomotion swing in MakeHuman's +Z-forward local space (X-axis = sagittal pitch)
    let pitchX = 0;
    let rollZ = 0;
    if (id === "leftUpperLeg") pitchX = stride;
    else if (id === "rightUpperLeg") pitchX = -stride;
    else if (id === "leftLowerLeg") pitchX = -kneeSwing;
    else if (id === "rightLowerLeg") pitchX = -kneeSwingR;
    else if (id === "leftUpperArm") pitchX = -stride * 0.65;
    else if (id === "rightUpperArm") pitchX = stride * 0.65;
    else if (id === "chest" || id === "spine") rollZ = sway;

    if (pitchX !== 0 || rollZ !== 0) {
      _poseEuler.set(pitchX, 0, rollZ, "XYZ");
      _deltaQuat.setFromEuler(_poseEuler);
      _targetQuat.multiply(_deltaQuat);
    }

    bone.quaternion.slerp(_targetQuat, alpha);
  }
}
