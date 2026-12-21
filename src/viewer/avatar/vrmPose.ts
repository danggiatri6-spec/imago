import type { VRM, VRMExpressionPresetName, VRMHumanBoneName } from "@pixiv/three-vrm";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";

export interface BoneEulerPose {
  x: number;
  y: number;
  z: number;
}

export type HumanoidPoseMap = Partial<Record<VRMHumanBoneName, BoneEulerPose>>;

const EXPRESSION_PRESETS: readonly AvatarExpressionPreset[] = [
  "neutral",
  "happy",
  "angry",
  "sad",
  "relaxed",
  "surprised",
];

/**
 * Computes a smooth procedural humanoid pose for VRM normalized bones
 * so any VRM 0.x or 1.0 avatar animates naturally out of the box.
 */
export function computeProceduralPose(
  gesture: AvatarGesturePreset,
  elapsedSec: number,
  reducedMotion = false,
): HumanoidPoseMap {
  const motionScale = reducedMotion ? 0.25 : 1;
  // Slightly irregular breathing avoids the mechanical metronome feel of a fixed sine wave.
  const breath = (Math.sin(elapsedSec * 1.82) * 0.019 + Math.sin(elapsedSec * 0.91 + 0.7) * 0.006) * motionScale;

  if (gesture === "walk" || gesture === "run") {
    const freq = gesture === "run" ? 9.5 : 6.2;
    const stride = (gesture === "run" ? 0.68 : 0.42) * motionScale;
    const armSwing = (gesture === "run" ? 0.72 : 0.38) * motionScale;
    const phase = Math.sin(elapsedSec * freq);
    const lean = (gesture === "run" ? 0.14 : 0.05) * motionScale;

    return {
      spine: { x: lean + breath, y: phase * 0.06 * motionScale, z: 0 },
      chest: { x: breath, y: -phase * 0.05 * motionScale, z: 0 },
      leftUpperArm: { x: -phase * armSwing, y: 0, z: 1.12 },
      rightUpperArm: { x: phase * armSwing, y: 0, z: -1.12 },
      leftLowerArm: { x: gesture === "run" ? -0.65 : -0.25, y: 0, z: 0 },
      rightLowerArm: { x: gesture === "run" ? -0.65 : -0.25, y: 0, z: 0 },
      leftUpperLeg: { x: phase * stride, y: 0, z: 0 },
      rightUpperLeg: { x: -phase * stride, y: 0, z: 0 },
      leftLowerLeg: { x: Math.max(0, -phase * stride * 0.85), y: 0, z: 0 },
      rightLowerLeg: { x: Math.max(0, phase * stride * 0.85), y: 0, z: 0 },
    };
  }

  if (gesture === "wave") {
    const waveOsc = Math.sin(elapsedSec * 7.5) * 0.35 * motionScale;
    return {
      spine: { x: breath, y: 0, z: 0 },
      head: { x: 0, y: 0.08 * motionScale, z: -0.06 * motionScale },
      leftUpperArm: { x: 0, y: 0, z: 1.18 },
      rightUpperArm: { x: -0.25, y: 0, z: 0.75 },
      rightLowerArm: { x: 0, y: 0, z: 0.95 + waveOsc },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "jump-charge") {
    return {
      spine: { x: 0.32, y: 0, z: 0 },
      chest: { x: 0.18, y: 0, z: 0 },
      head: { x: -0.24, y: 0, z: 0 },
      leftUpperArm: { x: 0.72, y: 0, z: 0.28 },
      rightUpperArm: { x: 0.72, y: 0, z: -0.28 },
      leftLowerArm: { x: -0.45, y: 0, z: 0 },
      rightLowerArm: { x: -0.45, y: 0, z: 0 },
      leftUpperLeg: { x: -1.02, y: 0.05, z: 0 },
      rightUpperLeg: { x: -1.02, y: -0.05, z: 0 },
      leftLowerLeg: { x: 1.72, y: 0, z: 0 },
      rightLowerLeg: { x: 1.72, y: 0, z: 0 },
    };
  }

  if (gesture === "jump") {
    return {
      spine: { x: 0.16, y: 0, z: 0 },
      chest: { x: 0.08, y: 0, z: 0 },
      head: { x: -0.1, y: 0, z: 0 },
      leftUpperArm: { x: -0.92, y: 0, z: 0.62 },
      rightUpperArm: { x: -0.92, y: 0, z: -0.62 },
      leftLowerArm: { x: -0.58, y: 0, z: 0 },
      rightLowerArm: { x: -0.58, y: 0, z: 0 },
      leftUpperLeg: { x: -0.88, y: 0, z: 0 },
      rightUpperLeg: { x: -0.52, y: 0, z: 0 },
      leftLowerLeg: { x: 1.56, y: 0, z: 0 },
      rightLowerLeg: { x: 1.18, y: 0, z: 0 },
    };
  }

  if (gesture === "fly") {
    const flap = Math.sin(elapsedSec * 3.8) * 0.12 * motionScale;
    const hover = Math.sin(elapsedSec * 2.6) * 0.06 * motionScale;
    return {
      spine: { x: 0.08 + breath, y: 0, z: 0 },
      chest: { x: 0.06, y: 0, z: 0 },
      // Tilt head up so character looks forward while body is parallel to the ground
      head: { x: -0.78, y: 0, z: 0 },
      leftUpperArm: { x: 0.42, y: 0, z: 0.48 + flap },
      rightUpperArm: { x: 0.42, y: 0, z: -0.48 - flap },
      leftLowerArm: { x: -0.18, y: 0, z: 0 },
      rightLowerArm: { x: -0.18, y: 0, z: 0 },
      leftUpperLeg: { x: 0.08 + hover, y: 0, z: 0 },
      rightUpperLeg: { x: 0.18 - hover, y: 0, z: 0 },
      leftLowerLeg: { x: 0.14, y: 0, z: 0 },
      rightLowerLeg: { x: 0.42, y: 0, z: 0 },
    };
  }

  if (gesture === "crouch") {
    return {
      spine: { x: 0.18 + breath, y: 0, z: 0 },
      chest: { x: 0.08, y: 0, z: 0 },
      head: { x: -0.08, y: 0, z: 0 },
      leftUpperArm: { x: -0.18, y: 0, z: 0.92 },
      rightUpperArm: { x: -0.18, y: 0, z: -0.92 },
      leftLowerArm: { x: -0.38, y: 0, z: 0 },
      rightLowerArm: { x: -0.38, y: 0, z: 0 },
      leftUpperLeg: { x: -0.72, y: 0.04, z: 0 },
      rightUpperLeg: { x: -0.72, y: -0.04, z: 0 },
      leftLowerLeg: { x: 1.28, y: 0, z: 0 },
      rightLowerLeg: { x: 1.28, y: 0, z: 0 },
    };
  }

  if (gesture === "hover") {
    const drift = Math.sin(elapsedSec * 2.2) * 0.035 * motionScale;
    return {
      spine: { x: -0.04 + breath, y: 0, z: drift },
      chest: { x: -0.02, y: 0, z: -drift * 0.5 },
      head: { x: -0.04, y: 0, z: 0 },
      leftUpperArm: { x: 0.08, y: 0, z: 0.86 },
      rightUpperArm: { x: 0.08, y: 0, z: -0.86 },
      leftLowerArm: { x: -0.12, y: 0, z: 0 },
      rightLowerArm: { x: -0.12, y: 0, z: 0 },
      leftUpperLeg: { x: 0.08 + drift, y: 0, z: 0 },
      rightUpperLeg: { x: 0.08 - drift, y: 0, z: 0 },
      leftLowerLeg: { x: 0.16, y: 0, z: 0 },
      rightLowerLeg: { x: 0.16, y: 0, z: 0 },
    };
  }

  if (gesture === "sit") {
    return {
      spine: { x: 0.03 + breath, y: 0, z: 0 },
      chest: { x: breath * 0.6, y: 0, z: 0 },
      head: { x: -0.02, y: Math.sin(elapsedSec * 0.7) * 0.04 * motionScale, z: 0 },
      leftUpperArm: { x: -0.32, y: 0, z: 1.12 },
      rightUpperArm: { x: -0.32, y: 0, z: -1.12 },
      leftLowerArm: { x: -0.48, y: 0, z: 0 },
      rightLowerArm: { x: -0.48, y: 0, z: 0 },
      leftUpperLeg: { x: -1.42, y: 0.06, z: 0 },
      rightUpperLeg: { x: -1.42, y: -0.06, z: 0 },
      leftLowerLeg: { x: 1.42, y: 0, z: 0 },
      rightLowerLeg: { x: 1.42, y: 0, z: 0 },
    };
  }

  if (gesture === "bow") {
    const bowAngle = 0.42 * motionScale;
    return {
      spine: { x: bowAngle, y: 0, z: 0 },
      chest: { x: bowAngle * 0.45, y: 0, z: 0 },
      head: { x: bowAngle * 0.35, y: 0, z: 0 },
      leftUpperArm: { x: 0.15, y: 0, z: 1.25 },
      rightUpperArm: { x: 0.15, y: 0, z: -1.25 },
      leftLowerArm: { x: 0, y: 0, z: 0 },
      rightLowerArm: { x: 0, y: 0, z: 0 },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "cheer") {
    const bounce = Math.sin(elapsedSec * 7.2) * 0.28 * motionScale;
    return {
      spine: { x: -0.06 + breath, y: Math.sin(elapsedSec * 3.6) * 0.08 * motionScale, z: 0 },
      chest: { x: -0.04, y: 0, z: Math.sin(elapsedSec * 3.6) * 0.06 * motionScale },
      head: { x: -0.08 * motionScale, y: 0, z: Math.sin(elapsedSec * 3.6) * 0.1 * motionScale },
      leftUpperArm: { x: -0.25, y: 0, z: -0.78 + bounce * 0.5 },
      rightUpperArm: { x: -0.25, y: 0, z: 0.78 - bounce * 0.5 },
      leftLowerArm: { x: 0, y: 0, z: -0.45 + bounce },
      rightLowerArm: { x: 0, y: 0, z: 0.45 - bounce },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "shy") {
    const sway = Math.sin(elapsedSec * 2.4) * 0.09 * motionScale;
    return {
      spine: { x: 0.08 * motionScale + breath, y: sway, z: sway * 0.7 },
      head: { x: 0.16 * motionScale, y: -sway * 0.8, z: 0.12 * motionScale },
      leftUpperArm: { x: -0.52, y: 0.35, z: 0.92 },
      rightUpperArm: { x: -0.52, y: -0.35, z: -0.92 },
      leftLowerArm: { x: -0.95, y: 0.2, z: 0 },
      rightLowerArm: { x: -0.95, y: -0.2, z: 0 },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "laugh") {
    const chuckle = Math.sin(elapsedSec * 10.5) * 0.12 * motionScale;
    return {
      spine: { x: -0.1 * motionScale + chuckle * 0.4, y: 0, z: 0 },
      chest: { x: -0.08 * motionScale + chuckle * 0.5, y: 0, z: 0 },
      head: { x: -0.14 * motionScale + chuckle * 0.7, y: 0, z: Math.sin(elapsedSec * 5.2) * 0.08 * motionScale },
      leftUpperArm: { x: -0.45 + chuckle, y: 0.25, z: 0.95 },
      rightUpperArm: { x: -0.45 - chuckle, y: -0.25, z: -0.95 },
      leftLowerArm: { x: -0.75, y: 0, z: 0 },
      rightLowerArm: { x: -0.75, y: 0, z: 0 },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "shock") {
    const shiver = Math.sin(elapsedSec * 18) * 0.035 * motionScale;
    return {
      spine: { x: -0.18 * motionScale, y: 0, z: shiver },
      chest: { x: -0.1 * motionScale, y: 0, z: -shiver },
      head: { x: -0.16 * motionScale, y: 0, z: shiver },
      leftUpperArm: { x: -0.85, y: 0.35, z: 0.48 },
      rightUpperArm: { x: -0.85, y: -0.35, z: -0.48 },
      leftLowerArm: { x: -1.15, y: 0, z: 0 },
      rightLowerArm: { x: -1.15, y: 0, z: 0 },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "pout") {
    return {
      spine: { x: -0.04 + breath, y: -0.18 * motionScale, z: 0 },
      head: { x: 0.04, y: -0.22 * motionScale, z: -0.08 * motionScale },
      leftUpperArm: { x: -0.35, y: 0.45, z: 0.86 },
      rightUpperArm: { x: -0.35, y: -0.45, z: -0.86 },
      leftLowerArm: { x: -1.05, y: 0.35, z: 0 },
      rightLowerArm: { x: -1.05, y: -0.35, z: 0 },
      leftUpperLeg: { x: 0, y: 0, z: 0 },
      rightUpperLeg: { x: 0, y: 0, z: 0 },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
    };
  }

  if (gesture === "dance") {
    const beat = Math.sin(elapsedSec * 6.4) * motionScale;
    const halfBeat = Math.cos(elapsedSec * 3.2) * motionScale;
    return {
      spine: { x: breath, y: beat * 0.16, z: halfBeat * 0.1 },
      chest: { x: 0, y: -beat * 0.12, z: -halfBeat * 0.08 },
      head: { x: Math.abs(beat) * 0.08, y: halfBeat * 0.12, z: beat * 0.12 },
      leftUpperArm: { x: -0.35 + beat * 0.5, y: 0, z: 0.65 - halfBeat * 0.45 },
      rightUpperArm: { x: -0.35 - beat * 0.5, y: 0, z: -0.65 - halfBeat * 0.45 },
      leftLowerArm: { x: -0.55 - beat * 0.3, y: 0, z: 0 },
      rightLowerArm: { x: -0.55 + beat * 0.3, y: 0, z: 0 },
      leftUpperLeg: { x: beat * 0.22, y: 0, z: 0 },
      rightUpperLeg: { x: -beat * 0.22, y: 0, z: 0 },
      leftLowerLeg: { x: Math.max(0, -beat * 0.28), y: 0, z: 0 },
      rightLowerLeg: { x: Math.max(0, beat * 0.28), y: 0, z: 0 },
    };
  }

  // Default relaxed idle with slow weight shifts, tiny shoulder settling and head-roll micro-motion.
  const weightShift = Math.sin(elapsedSec * 0.37 + 0.8) * 0.018 * motionScale;
  const idleSway = Math.sin(elapsedSec * 0.53) * 0.012 * motionScale;
  return {
    spine: { x: breath, y: idleSway, z: weightShift },
    chest: { x: breath * 0.8, y: -idleSway * 0.55, z: weightShift * 0.45 },
    head: { x: -breath * 0.5, y: Math.sin(elapsedSec * 0.6) * 0.06 * motionScale, z: Math.sin(elapsedSec * 0.29 + 1.4) * 0.018 * motionScale },
    leftUpperArm: { x: Math.sin(elapsedSec * 0.43) * 0.012 * motionScale, y: 0, z: 1.18 + breath * 0.5 + weightShift * 0.25 },
    rightUpperArm: { x: Math.sin(elapsedSec * 0.43 + 1.2) * 0.012 * motionScale, y: 0, z: -1.18 - breath * 0.5 - weightShift * 0.25 },
    leftLowerArm: { x: -0.08, y: 0, z: 0 },
    rightLowerArm: { x: -0.08, y: 0, z: 0 },
    leftUpperLeg: { x: weightShift * 0.3, y: 0, z: 0 },
    rightUpperLeg: { x: -weightShift * 0.3, y: 0, z: 0 },
    leftLowerLeg: { x: 0, y: 0, z: 0 },
    rightLowerLeg: { x: 0, y: 0, z: 0 },
  };
}

/**
 * Deterministic pseudo-random blink schedule. Irregular intervals and occasional
 * short double blinks feel less synthetic while remaining reproducible per avatar.
 */
export function computeAutoBlinkWeight(elapsedSec: number): number {
  const interval = 4.7;
  const cycleIndex = Math.floor(elapsedSec / interval);
  const local = elapsedSec - cycleIndex * interval;
  const random01 = (seed: number) => {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  const start = 1.1 + random01(cycleIndex + 1) * 2.7;
  const duration = 0.105 + random01(cycleIndex + 19) * 0.055;
  const primary = blinkEnvelope(local, start, duration);
  const doubleBlink = random01(cycleIndex + 7) > 0.78
    ? blinkEnvelope(local, start + duration + 0.095, duration * 0.82)
    : 0;
  return Math.max(primary, doubleBlink);
}

function blinkEnvelope(time: number, start: number, duration: number): number {
  const t = (time - start) / duration;
  if (t <= 0 || t >= 1) return 0;
  return Math.sin(t * Math.PI);
}

/**
 * Small, quick gaze jumps that settle back to center between saccades.
 * Returned values are radians (pitch, yaw) for normalized eye bones.
 */
export function computeEyeSaccadeOffset(elapsedSec: number, reducedMotion = false): { pitch: number; yaw: number } {
  if (reducedMotion) return { pitch: 0, yaw: 0 };
  const interval = 3.35;
  const index = Math.floor(elapsedSec / interval);
  const local = elapsedSec - index * interval;
  const random01 = (seed: number) => {
    const value = Math.sin(seed * 91.7 + 17.3) * 24634.6345;
    return value - Math.floor(value);
  };
  const start = 0.45 + random01(index + 3) * 2.2;
  const duration = 0.11 + random01(index + 11) * 0.07;
  const t = (local - start) / duration;
  if (t <= 0 || t >= 1) return { pitch: 0, yaw: 0 };
  const envelope = Math.sin(t * Math.PI);
  const direction = random01(index + 23) > 0.5 ? 1 : -1;
  return {
    pitch: (random01(index + 31) - 0.5) * 0.055 * envelope,
    yaw: direction * (0.035 + random01(index + 41) * 0.07) * envelope,
  };
}

const smoothedExpressionWeights = new WeakMap<VRM, Partial<Record<AvatarExpressionPreset, number>>>();

/**
 * Applies procedural pose, expression preset, and auto-blink directly to a VRM instance.
 */
export function applyVrmProceduralFrame(
  vrm: VRM,
  gesture: AvatarGesturePreset,
  expression: AvatarExpressionPreset,
  elapsedSec: number,
  reducedMotion = false,
  deltaSec = 1 / 60,
): void {
  const pose = computeProceduralPose(gesture, elapsedSec, reducedMotion);
  const isVrm1 = vrm.meta?.metaVersion === "1";
  const humanoid = vrm.humanoid;
  if (humanoid) {
    for (const [boneName, euler] of Object.entries(pose)) {
      if (!euler) continue;
      const node = humanoid.getNormalizedBoneNode(boneName as VRMHumanBoneName);
      if (node) {
        const isArm =
          boneName === "leftUpperArm" ||
          boneName === "rightUpperArm" ||
          boneName === "leftLowerArm" ||
          boneName === "rightLowerArm";
        const z = isVrm1 && isArm ? -euler.z : euler.z;
        node.rotation.set(euler.x, euler.y, z);
      }
    }
  }

  const saccade = computeEyeSaccadeOffset(elapsedSec, reducedMotion);
  for (const eyeName of ["leftEye", "rightEye"] as const) {
    const eye = humanoid?.getNormalizedBoneNode(eyeName);
    if (eye) {
      eye.rotation.x = saccade.pitch;
      eye.rotation.y = saccade.yaw;
    }
  }

  const exprManager = vrm.expressionManager;
  if (exprManager) {
    const current = smoothedExpressionWeights.get(vrm) ?? {};
    const alpha = 1 - Math.exp(-Math.max(0, deltaSec) * 11.5);
    for (const preset of EXPRESSION_PRESETS) {
      const target = preset === expression ? 1 : 0;
      const next = (current[preset] ?? (preset === "neutral" ? 1 : 0)) + (target - (current[preset] ?? (preset === "neutral" ? 1 : 0))) * alpha;
      current[preset] = next;
      exprManager.setValue(preset as VRMExpressionPresetName, next);
    }
    smoothedExpressionWeights.set(vrm, current);
    const blinkWeight = reducedMotion ? 0 : computeAutoBlinkWeight(elapsedSec);
    exprManager.setValue("blink" as VRMExpressionPresetName, blinkWeight);
  }
}
