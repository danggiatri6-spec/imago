import * as THREE from "three";
import type { AvatarRigType } from "../../store/useShowroomStore";

/** Canonical humanoid bone IDs shared across SL Bento, VRM, and MakeHuman rigs */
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
  uvStandard: "sl-bom" | "makehuman-2020" | "vrm-atlas";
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

  /** Shared parametric body-shape interface for SL Shape XML/sliders and MakeHuman Targets */
  applyShapeParams?(params: Record<string, number>): void;
  /** Shared BOM / MakeSkin / VRM PBR skin replacement channel */
  applySkinTextures?(bundle: SkinLayerBundle): Promise<void>;

  update(deltaSeconds: number): void;
  dispose(): void;
}

/** SL Bento skeleton aliases */
export const SL_BENTO_BONE_ALIASES: Record<CanonicalBoneId, string[]> = {
  // Ruth2 v4 Collada exports use classic SL joint names (PELVIS/CHEST/HEAD,
  // L_UPPER_ARM, etc.) alongside Bento mFace/mHand joints.
  pelvis: ["mPelvis", "PELVIS"],
  spine: ["mTorso", "BELLY"],
  chest: ["mChest", "CHEST"],
  neck: ["mNeck", "NECK"],
  head: ["mHead", "HEAD"],
  leftShoulder: ["mCollarLeft", "L_CLAVICLE"],
  leftUpperArm: ["mShoulderLeft", "L_UPPER_ARM"],
  leftLowerArm: ["mElbowLeft", "L_LOWER_ARM"],
  leftHand: ["mWristLeft"],
  rightShoulder: ["mCollarRight", "R_CLAVICLE"],
  rightUpperArm: ["mShoulderRight", "R_UPPER_ARM"],
  rightLowerArm: ["mElbowRight", "R_LOWER_ARM"],
  rightHand: ["mWristRight"],
  leftUpperLeg: ["mHipLeft", "L_UPPER_LEG"],
  leftLowerLeg: ["mKneeLeft", "L_LOWER_LEG"],
  leftFoot: ["mAnkleLeft"],
  rightUpperLeg: ["mHipRight", "R_UPPER_LEG"],
  rightLowerLeg: ["mKneeRight", "R_LOWER_LEG"],
  rightFoot: ["mAnkleRight"],
};

/** MakeHuman exported skeleton aliases (Default / Game Engine / MHX2) */
export const MAKEHUMAN_BONE_ALIASES: Record<CanonicalBoneId, string[]> = {
  pelvis: ["pelvis", "root", "Hips"],
  spine: ["spine_01", "spine01", "Spine"],
  chest: ["spine_03", "spine03", "chest", "Chest"],
  neck: ["neck_01", "neck", "Neck"],
  head: ["head", "Head"],
  leftShoulder: ["clavicle_l", "shoulder.L", "LeftShoulder"],
  leftUpperArm: ["upperarm_l", "upper_arm.L", "LeftUpperArm"],
  leftLowerArm: ["lowerarm_l", "forearm.L", "LeftLowerArm"],
  leftHand: ["hand_l", "hand.L", "LeftHand"],
  rightShoulder: ["clavicle_r", "shoulder.R", "RightShoulder"],
  rightUpperArm: ["upperarm_r", "upper_arm.R", "RightUpperArm"],
  rightLowerArm: ["lowerarm_r", "forearm.R", "RightLowerArm"],
  rightHand: ["hand_r", "hand.R", "RightHand"],
  leftUpperLeg: ["thigh_l", "thigh.L", "LeftUpperLeg"],
  leftLowerLeg: ["calf_l", "shin.L", "LeftLowerLeg"],
  leftFoot: ["foot_l", "foot.L", "LeftFoot"],
  rightUpperLeg: ["thigh_r", "thigh.R", "RightUpperLeg"],
  rightLowerLeg: ["calf_r", "shin.R", "RightLowerLeg"],
  rightFoot: ["foot_r", "foot.R", "RightFoot"],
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
    label: "SL Bento · Ruth2 v4 / Max variants",
    uvStandard: "sl-bom",
    supportsBomSkin: true,
    supportsVrma: false,
    supportsMakeHumanTargets: false,
  },
  vrm: {
    rigType: "vrm",
    label: "VRM 0.x/1.0",
    uvStandard: "vrm-atlas",
    supportsBomSkin: false,
    supportsVrma: true,
    supportsMakeHumanTargets: false,
  },
  makehuman: {
    rigType: "makehuman",
    label: "MakeHuman (Ready)",
    uvStandard: "makehuman-2020",
    supportsBomSkin: false,
    supportsVrma: false,
    supportsMakeHumanTargets: true,
  },
};
