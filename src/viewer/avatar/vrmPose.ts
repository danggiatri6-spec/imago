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
  standVariant = 0,
): HumanoidPoseMap {
  const motionScale = reducedMotion ? 0.25 : 1;
  const breath = Math.sin(elapsedSec * 1.9) * 0.025 * motionScale;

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

  if (gesture === "fly" || gesture === "fly-slow" || gesture === "hover-up" || gesture === "hover-down") {
    const directionalHover = gesture === "hover-up" || gesture === "hover-down";
    const verticalPitch = gesture === "hover-up" ? -0.24 : gesture === "hover-down" ? 0.2 : 0;
    const flap = Math.sin(elapsedSec * (gesture === "fly-slow" ? 2.1 : 3.8)) * (gesture === "fly-slow" ? 0.05 : 0.12) * motionScale;
    const hover = Math.sin(elapsedSec * 2.6) * 0.06 * motionScale;
    return {
      spine: { x: 0.08 + breath + verticalPitch, y: 0, z: 0 },
      chest: { x: 0.06 + verticalPitch * 0.35, y: 0, z: 0 },
      // Tilt head up so character looks forward while body is parallel to the ground
      head: { x: -0.78 - verticalPitch * 0.3, y: 0, z: 0 },
      leftUpperArm: { x: directionalHover ? 0.32 : 0.42, y: 0, z: 0.48 + flap },
      rightUpperArm: { x: directionalHover ? 0.32 : 0.42, y: 0, z: -0.48 - flap },
      leftLowerArm: { x: -0.18, y: 0, z: 0 },
      rightLowerArm: { x: -0.18, y: 0, z: 0 },
      leftUpperLeg: { x: 0.08 + hover, y: 0, z: 0 },
      rightUpperLeg: { x: 0.18 - hover, y: 0, z: 0 },
      leftLowerLeg: { x: 0.14, y: 0, z: 0 },
      rightLowerLeg: { x: 0.42, y: 0, z: 0 },
    };
  }

  if (gesture === "soft-land" || gesture === "land") {
    return {
      spine: { x: 0.24 + breath, y: 0, z: 0 },
      chest: { x: 0.12, y: 0, z: 0 },
      head: { x: -0.12, y: 0, z: 0 },
      leftUpperArm: { x: -0.18, y: 0, z: 0.28 },
      rightUpperArm: { x: -0.18, y: 0, z: -0.28 },
      leftLowerArm: { x: -0.12, y: 0, z: 0 },
      rightLowerArm: { x: -0.12, y: 0, z: 0 },
      leftUpperLeg: { x: -0.42, y: 0, z: 0 },
      rightUpperLeg: { x: -0.42, y: 0, z: 0 },
      leftLowerLeg: { x: 0.72, y: 0, z: 0 },
      rightLowerLeg: { x: 0.72, y: 0, z: 0 },
    };
  }

  if (gesture === "turn-left" || gesture === "turn-right") {
    const direction = gesture === "turn-left" ? 1 : -1;
    return {
      spine: { x: breath, y: direction * 0.12, z: 0 },
      chest: { x: 0, y: direction * 0.08, z: 0 },
      head: { x: 0, y: direction * 0.18, z: 0 },
    };
  }

  if (gesture === "talk") {
    const nod = Math.sin(elapsedSec * 3.2) * 0.025 * motionScale;
    return {
      spine: { x: breath, y: 0, z: 0 },
      chest: { x: nod * 0.4, y: 0, z: 0 },
      head: { x: nod, y: Math.sin(elapsedSec * 1.7) * 0.035 * motionScale, z: 0 },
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

  // Four restrained everyday stand variations. These are procedural pose
  // variants until the corresponding licensed SL stand BVH assets are supplied.
  const standPose = {
    spine: { x: breath, y: 0, z: 0 },
    chest: { x: breath * 0.8, y: 0, z: 0 },
    head: { x: -breath * 0.5, y: Math.sin(elapsedSec * 0.6) * 0.06 * motionScale, z: 0 },
    leftUpperArm: { x: 0, y: 0, z: 1.18 + breath * 0.5 },
    rightUpperArm: { x: 0, y: 0, z: -1.18 - breath * 0.5 },
    leftLowerArm: { x: -0.08, y: 0, z: 0 },
    rightLowerArm: { x: -0.08, y: 0, z: 0 },
    leftUpperLeg: { x: 0, y: 0, z: 0 },
    rightUpperLeg: { x: 0, y: 0, z: 0 },
    leftLowerLeg: { x: 0, y: 0, z: 0 },
    rightLowerLeg: { x: 0, y: 0, z: 0 },
  };
  const sway = Math.sin(elapsedSec * 0.75) * 0.035 * motionScale;
  switch (standVariant % 4) {
    case 1:
      standPose.spine.y = 0.035 + sway;
      standPose.head.z = -0.035;
      standPose.leftUpperArm.x = -0.035;
      break;
    case 2:
      standPose.spine.z = 0.035 + sway;
      standPose.chest.x += 0.018;
      standPose.rightUpperArm.x = -0.025;
      break;
    case 3:
      standPose.spine.y = -0.03 - sway;
      standPose.head.z = 0.03;
      standPose.leftUpperLeg.x = -0.025;
      standPose.rightUpperLeg.x = 0.025;
      break;
    default:
      break;
  }
  return standPose;
}

/**
 * Computes a natural eye-blink weight in [0, 1] every ~4 seconds.
 */
export function computeAutoBlinkWeight(elapsedSec: number): number {
  const cycle = elapsedSec % 4.2;
  if (cycle > 3.95 && cycle < 4.12) {
    const t = (cycle - 3.95) / 0.17;
    return Math.sin(t * Math.PI);
  }
  return 0;
}

/**
 * Applies procedural pose, expression preset, and auto-blink directly to a VRM instance.
 */
export function applyVrmProceduralFrame(
  vrm: VRM,
  gesture: AvatarGesturePreset,
  expression: AvatarExpressionPreset,
  elapsedSec: number,
  reducedMotion = false,
  standVariant = 0,
): void {
  const pose = computeProceduralPose(gesture, elapsedSec, reducedMotion, standVariant);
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

  const exprManager = vrm.expressionManager;
  if (exprManager) {
    for (const preset of EXPRESSION_PRESETS) {
      exprManager.setValue(preset as VRMExpressionPresetName, preset === expression ? 1 : 0);
    }
    const blinkWeight = reducedMotion ? 0 : computeAutoBlinkWeight(elapsedSec);
    exprManager.setValue("blink" as VRMExpressionPresetName, blinkWeight);
  }
}
