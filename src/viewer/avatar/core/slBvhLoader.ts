import * as THREE from "three";
import type { AvatarGesturePreset } from "../../../types";
import type { CanonicalBoneId } from "./avatarDriver";
import { SL_INTERNAL_ANIMATIONS } from "./slInternalAnimations";

export interface SlBvhJointChannel {
  boneId: CanonicalBoneId | null;
  rawName: string;
  hasPosition: boolean;
  rotOrder: THREE.EulerOrder;
  channelOffset: number;
  channelCount: number;
}

export interface ParsedSlBvhClip {
  name: string;
  frameTime: number;
  frameCount: number;
  joints: SlBvhJointChannel[];
  frames: Float32Array[];
}

const BVH_BONE_MAP: Record<string, CanonicalBoneId> = {
  hip: "pelvis",
  mpelvis: "pelvis",
  abdomen: "spine",
  mtorso: "spine",
  chest: "chest",
  mchest: "chest",
  neck: "neck",
  mneck: "neck",
  head: "head",
  mhead: "head",
  lcollar: "leftShoulder",
  mcollarleft: "leftShoulder",
  lshldr: "leftUpperArm",
  mshoulderleft: "leftUpperArm",
  lforearm: "leftLowerArm",
  melbowleft: "leftLowerArm",
  lhand: "leftHand",
  mwristleft: "leftHand",
  rcollar: "rightShoulder",
  mcollarright: "rightShoulder",
  rshldr: "rightUpperArm",
  mshoulderright: "rightUpperArm",
  rforearm: "rightLowerArm",
  melbowright: "rightLowerArm",
  rhand: "rightHand",
  mwristright: "rightHand",
  lthigh: "leftUpperLeg",
  mhipleft: "leftUpperLeg",
  lshin: "leftLowerLeg",
  mkneeleft: "leftLowerLeg",
  lfoot: "leftFoot",
  mankleleft: "leftFoot",
  rthigh: "rightUpperLeg",
  mhipright: "rightUpperLeg",
  rshin: "rightLowerLeg",
  mkneeright: "rightLowerLeg",
  rfoot: "rightFoot",
  mankleright: "rightFoot",
};

const DEG2RAD = Math.PI / 180;

// Basis rotation mapping SL BVH (+X left, +Y up, +Z forward) -> SL Z-up (+X fwd, +Y left, +Z up)
const _bvhToSlBasis = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0),
  ),
);
const _bvhToSlBasisInv = _bvhToSlBasis.clone().invert();
const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
const _sourceRestInverse = new THREE.Quaternion();
const sourceRestCache = new WeakMap<ParsedSlBvhClip, Partial<Record<"sl-zup" | "bvh-yup", Map<SlBvhJointChannel, THREE.Quaternion>>>>();

function parseRotOrder(tokens: string[]): THREE.EulerOrder {
  const letters = tokens
    .filter((t) => t.endsWith("rotation"))
    .map((t) => t[0].toUpperCase())
    .join("");
  if (
    letters === "XYZ" ||
    letters === "YXZ" ||
    letters === "ZXY" ||
    letters === "ZYX" ||
    letters === "YZX" ||
    letters === "XZY"
  ) {
    return letters;
  }
  return "ZXY";
}

export function parseSlBvh(bvhText: string, name = "sl-bvh"): ParsedSlBvhClip {
  const lines = bvhText.split(/\r?\n/);
  const joints: SlBvhJointChannel[] = [];
  const nameStack: string[] = [];
  let channelOffset = 0;
  let inMotion = false;
  let frameTime = 1 / 30;
  let declaredFrameCount: number | null = null;
  const frames: Float32Array[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (!inMotion) {
      if (line === "MOTION") {
        inMotion = true;
        continue;
      }
      const rootOrJoint = /^(?:ROOT|JOINT)\s+(\S+)/.exec(line);
      if (rootOrJoint) {
        nameStack.push(rootOrJoint[1]);
        continue;
      }
      if (line.startsWith("End Site")) {
        nameStack.push("__EndSite__");
        continue;
      }
      if (line === "}") {
        nameStack.pop();
        continue;
      }
      if (line.startsWith("CHANNELS")) {
        const parts = line.split(/\s+/);
        const count = parseInt(parts[1], 10) || 0;
        const chanTokens = parts.slice(2, 2 + count);
        const rawName = nameStack[nameStack.length - 1] ?? "";
        const boneId = BVH_BONE_MAP[rawName.toLowerCase()] ?? null;
        joints.push({
          boneId,
          rawName,
          hasPosition: chanTokens.some((t) => t.endsWith("position")),
          rotOrder: parseRotOrder(chanTokens),
          channelOffset,
          channelCount: count,
        });
        channelOffset += count;
      }
    } else {
      if (line.startsWith("Frames:")) {
        const count = Number.parseInt(line.slice("Frames:".length).trim(), 10);
        if (!Number.isInteger(count) || count < 1) throw new Error(`Invalid BVH Frames declaration: ${line}`);
        declaredFrameCount = count;
        continue;
      }
      if (line.startsWith("Frame Time:")) {
        const ft = parseFloat(line.split(":")[1]);
        if (Number.isFinite(ft) && ft > 0) frameTime = ft;
        continue;
      }
      // Reject malformed numeric rows before building the typed frame buffer.
      const nums = line.split(/\s+/).map(Number);
      if (nums.some((value) => !Number.isFinite(value))) {
        throw new Error(`Invalid numeric data in BVH frame ${frames.length + 1}`);
      }
      if (nums.length !== channelOffset) {
        throw new Error(`BVH frame ${frames.length + 1} has ${nums.length} channels; expected ${channelOffset}`);
      }
      frames.push(Float32Array.from(nums));
    }
  }

  if (!inMotion || channelOffset === 0 || joints.length === 0) {
    throw new Error("Invalid BVH: missing hierarchy channels or MOTION section");
  }
  if (frames.length === 0) throw new Error("Invalid BVH: no motion frames found");
  if (declaredFrameCount !== null && frames.length !== declaredFrameCount) {
    throw new Error(`BVH declares ${declaredFrameCount} frames but contains ${frames.length}`);
  }

  return {
    name,
    frameTime,
    frameCount: frames.length,
    joints,
    frames,
  };
}

/**
 * Evaluates an SL BVH clip at `elapsedSec` and returns local SL Z-up quaternions
 * keyed by CanonicalBoneId. Automatically skips SL's frame-0 T-pose reference when multi-frame.
 */
export function sampleSlBvhQuaternions(
  clip: ParsedSlBvhClip,
  elapsedSec: number,
  targetSpace: "sl-zup" | "bvh-yup" = "sl-zup",
  looped = true,
): Partial<Record<CanonicalBoneId, THREE.Quaternion>> {
  const out: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  if (clip.frames.length === 0) return out;

  // SL BVH exports put a T-pose reference in frame 0; loop over frames [1..N-1]
  const startIdx = clip.frames.length > 2 ? 1 : 0;
  const loopLen = clip.frames.length - startIdx;
  if (!looped && elapsedSec >= clip.frameTime * loopLen) {
    for (const joint of clip.joints) {
      if (joint.boneId && joint.channelCount >= 3) out[joint.boneId] = new THREE.Quaternion();
    }
    return out;
  }
  const framePosition = Math.max(0, elapsedSec / clip.frameTime);
  const rawFrame = looped ? framePosition % loopLen : Math.min(framePosition, loopLen - 1);
  const frameIndex = Math.floor(rawFrame);
  const f0 = startIdx + frameIndex;
  const f1 = looped
    ? startIdx + ((frameIndex + 1) % loopLen)
    : Math.min(startIdx + frameIndex + 1, clip.frames.length - 1);
  const frac = rawFrame - frameIndex;

  const row0 = clip.frames[f0];
  const row1 = clip.frames[f1];

  const evalJoint = (row: Float32Array, j: SlBvhJointChannel, qOut: THREE.Quaternion) => {
    let off = j.channelOffset + (j.hasPosition ? 3 : 0);
    let rx = 0;
    let ry = 0;
    let rz = 0;
    for (const axis of j.rotOrder) {
      const deg = row[off++] ?? 0;
      if (axis === "X") rx = deg * DEG2RAD;
      else if (axis === "Y") ry = deg * DEG2RAD;
      else if (axis === "Z") rz = deg * DEG2RAD;
    }
    // Reverse order because THREE.Euler applies intrinsic rotations left-to-right matching BVH order
    _tmpEuler.set(rx, ry, rz, j.rotOrder);
    qOut.setFromEuler(_tmpEuler);
    if (targetSpace === "sl-zup") {
      qOut.premultiply(_bvhToSlBasis).multiply(_bvhToSlBasisInv);
    }
  };

  let restBySpace = sourceRestCache.get(clip);
  if (!restBySpace) {
    restBySpace = {};
    sourceRestCache.set(clip, restBySpace);
  }
  let sourceRestForSpace = restBySpace[targetSpace];
  if (!sourceRestForSpace) {
    sourceRestForSpace = new Map<SlBvhJointChannel, THREE.Quaternion>();
    for (const joint of clip.joints) {
      if (!joint.boneId || joint.channelCount < 3) continue;
      const rest = new THREE.Quaternion();
      evalJoint(clip.frames[0], joint, rest);
      sourceRestForSpace.set(joint, rest);
    }
    restBySpace[targetSpace] = sourceRestForSpace;
  }

  const q1 = new THREE.Quaternion();
  for (const j of clip.joints) {
    if (!j.boneId || j.channelCount < 3) continue;
    evalJoint(row0, j, _tmpQuat);
    if (f0 !== f1 && frac > 0.001) {
      evalJoint(row1, j, q1);
      _tmpQuat.slerp(q1, frac);
    }
    // Frame 0 is the BVH source rig's reference pose. Retarget only its
    // relative rotation delta so the target GLB keeps its own bind pose.
    const sourceRest = sourceRestForSpace.get(j);
    if (!sourceRest) continue;
    const delta = _sourceRestInverse.copy(sourceRest).invert().multiply(_tmpQuat).normalize();
    out[j.boneId] = delta.clone();
  }

  return out;
}

export const SL_GESTURE_BVH_FILES: Partial<Record<AvatarGesturePreset, string>> =
  Object.fromEntries(
    SL_INTERNAL_ANIMATIONS.map((animation) => [animation.gesture, animation.bvhFile]),
  ) as Partial<Record<AvatarGesturePreset, string>>;

const clipCache = new Map<string, ParsedSlBvhClip>();
const inflightCache = new Map<string, Promise<ParsedSlBvhClip | null>>();

export function getCachedSlBvhClip(gesture: AvatarGesturePreset): ParsedSlBvhClip | null {
  const file = SL_GESTURE_BVH_FILES[gesture];
  if (!file) return null;
  return clipCache.get(file) ?? null;
}

export function preloadSlBvhClip(gesture: AvatarGesturePreset): Promise<ParsedSlBvhClip | null> {
  const file = SL_GESTURE_BVH_FILES[gesture];
  if (!file) return Promise.resolve(null);
  const existing = clipCache.get(file);
  if (existing) return Promise.resolve(existing);
  const pending = inflightCache.get(file);
  if (pending) return pending;

  if (typeof fetch !== "function") return Promise.resolve(null);
  const rawBase =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  const url = `${base}animations/sl/${file}`;

  const p = fetch(url)
    .then(async (res) => {
      if (!res.ok) return null;
      const text = await res.text();
      if (!text.includes("HIERARCHY") || !text.includes("MOTION")) return null;
      const parsed = parseSlBvh(text, file);
      clipCache.set(file, parsed);
      return parsed;
    })
    .catch(() => null)
    .finally(() => {
      inflightCache.delete(file);
    });

  inflightCache.set(file, p);
  return p;
}

export function preloadCoreSlAnimations(): void {
  const core: AvatarGesturePreset[] = ["idle", "walk", "run", "fly", "jump", "sit", "wave", "dance", "crouch", "hover"];
  for (const g of core) {
    void preloadSlBvhClip(g);
  }
}
