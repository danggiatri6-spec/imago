import * as THREE from "three";
import type { AvatarRigType } from "../../store/useShowroomStore";

/** Canonical humanoid bone IDs for the SL Bento skeleton. */
export type CanonicalBoneId =
  | "pelvis"
  | "spine"
  | "chest"
  | "neck"
  | "head"
  | "leftShoulder"
  | "leftUpperArm"
  | "leftLowerArm"
  | "leftHand"
  | "rightShoulder"
  | "rightUpperArm"
  | "rightLowerArm"
  | "rightHand"
  | "leftUpperLeg"
  | "leftLowerLeg"
  | "leftFoot"
  | "rightUpperLeg"
  | "rightLowerLeg"
  | "rightFoot";

export type AttachmentSlotId =
  | "head"
  | "spine"
  | "pelvis"
  | "leftHand"
  | "rightHand"
  | "leftFoot"
  | "rightFoot";

export interface SkinLayerBundle {
  uvStandard: "sl-bom";
  albedoLayers: string[];
  normalMapUrl?: string;
  roughnessMapUrl?: string;
}

export interface IAvatarDriver {
  readonly rigType: AvatarRigType;
  readonly rootObject: THREE.Object3D;

  getBone(id: CanonicalBoneId): THREE.Bone | null;
  attachItem(
    slot: AttachmentSlotId,
    item: THREE.Object3D,
    offset?: THREE.Vector3,
    rotation?: THREE.Euler,
  ): void;
  detachItem(slot: AttachmentSlotId, itemId: string): void;

  playAnimation(clip: THREE.AnimationClip, options?: { loop?: boolean; fadeIn?: number }): void;
  setExpression(name: string, weight: number): void;

  /** SL Shape XML and viewer shape-slider interface. */
  applyShapeParams?(params: Record<string, number>): void;
  /** SL Bake-on-Mesh skin replacement channel. */
  applySkinTextures?(bundle: SkinLayerBundle): Promise<void>;

  update(deltaSeconds: number): void;
  dispose(): void;
}

/** SL Bento skeleton aliases */
export const SL_BENTO_BONE_ALIASES: Record<CanonicalBoneId, string[]> = {
  pelvis: ["mPelvis"],
  spine: ["mTorso"],
  chest: ["mChest"],
  neck: ["mNeck"],
  head: ["mHead"],
  leftShoulder: ["mCollarLeft"],
  leftUpperArm: ["mShoulderLeft"],
  leftLowerArm: ["mElbowLeft"],
  leftHand: ["mWristLeft"],
  rightShoulder: ["mCollarRight"],
  rightUpperArm: ["mShoulderRight"],
  rightLowerArm: ["mElbowRight"],
  rightHand: ["mWristRight"],
  leftUpperLeg: ["mHipLeft"],
  leftLowerLeg: ["mKneeLeft"],
  leftFoot: ["mAnkleLeft"],
  rightUpperLeg: ["mHipRight"],
  rightLowerLeg: ["mKneeRight"],
  rightFoot: ["mAnkleRight"],
};

export interface AvatarRigCapabilitySummary {
  rigType: AvatarRigType;
  label: string;
  uvStandard: SkinLayerBundle["uvStandard"];
  supportsBomSkin: boolean;
  supportsVrma: boolean;
  supportsMakeHumanTargets: boolean;
}

export const AVATAR_RIG_CAPABILITIES: Record<AvatarRigType, AvatarRigCapabilitySummary> = {
  "sl-bento": {
    rigType: "sl-bento",
    label: "SL Bento · Ruth/Roth/Max",
    uvStandard: "sl-bom",
    supportsBomSkin: true,
    supportsVrma: false,
    supportsMakeHumanTargets: false,
  },
};
