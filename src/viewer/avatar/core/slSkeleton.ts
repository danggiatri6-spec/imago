import * as THREE from "three";

export type SlBoneSupport = "base" | "extended";

export interface SlSkeletonBoneDef {
  readonly name: string;
  readonly parent: string | null;
  readonly group: string;
  readonly support: SlBoneSupport;
  readonly connected: boolean;
  /** Local offset in Second Life Z-up coordinate space (+X forward, +Y left, +Z up) */
  readonly posSl: readonly [number, number, number];
  readonly endSl: readonly [number, number, number];
  readonly aliases: readonly string[];
}

/**
 * Official Second Life Bento Skeleton (version 2.0, 133 bones),
 * imported from avatar_skeleton.xml.
 */
export const SL_SKELETON_BONES: readonly SlSkeletonBoneDef[] = [
  {
    "name": "mPelvis",
    "parent": null,
    "group": "Torso",
    "support": "base",
    "connected": false,
    "posSl": [
      0,
      0,
      1.067
    ],
    "endSl": [
      0,
      0,
      0.084
    ],
    "aliases": [
      "hip",
      "avatar_mPelvis"
    ]
  },
  {
    "name": "mSpine1",
    "parent": "mPelvis",
    "group": "Spine",
    "support": "extended",
    "connected": true,
    "posSl": [
      0,
      0,
      0.084
    ],
    "endSl": [
      0,
      0,
      -0.084
    ],
    "aliases": [
      "avatar_mSpine1"
    ]
  },
  {
    "name": "mSpine2",
    "parent": "mSpine1",
    "group": "Spine",
    "support": "extended",
    "connected": true,
    "posSl": [
      0,
      0,
      -0.084
    ],
    "endSl": [
      0,
      0,
      0.084
    ],
    "aliases": [
      "avatar_mSpine2"
    ]
  },
  {
    "name": "mTorso",
    "parent": "mSpine2",
    "group": "Torso",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      0,
      0.084
    ],
    "endSl": [
      -0.015,
      0,
      0.205
    ],
    "aliases": [
      "abdomen",
      "avatar_mTorso"
    ]
  },
  {
    "name": "mSpine3",
    "parent": "mTorso",
    "group": "Spine",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.015,
      0,
      0.205
    ],
    "endSl": [
      0.015,
      0,
      -0.205
    ],
    "aliases": [
      "avatar_mSpine3"
    ]
  },
  {
    "name": "mSpine4",
    "parent": "mSpine3",
    "group": "Spine",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.015,
      0,
      -0.205
    ],
    "endSl": [
      -0.015,
      0,
      0.205
    ],
    "aliases": [
      "avatar_mSpine4"
    ]
  },
  {
    "name": "mChest",
    "parent": "mSpine4",
    "group": "Torso",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.015,
      0,
      0.205
    ],
    "endSl": [
      -0.01,
      0,
      0.25
    ],
    "aliases": [
      "chest",
      "avatar_mChest"
    ]
  },
  {
    "name": "mNeck",
    "parent": "mChest",
    "group": "Torso",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.01,
      0,
      0.251
    ],
    "endSl": [
      0,
      0,
      0.077
    ],
    "aliases": [
      "neck",
      "avatar_mNeck"
    ]
  },
  {
    "name": "mHead",
    "parent": "mNeck",
    "group": "Torso",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      0,
      0.076
    ],
    "endSl": [
      0,
      0,
      0.079
    ],
    "aliases": [
      "head",
      "avatar_mHead"
    ]
  },
  {
    "name": "mSkull",
    "parent": "mHead",
    "group": "Extra",
    "support": "base",
    "connected": false,
    "posSl": [
      0,
      0,
      0.079
    ],
    "endSl": [
      0,
      0,
      0.033
    ],
    "aliases": [
      "figureHair",
      "avatar_mSkull"
    ]
  },
  {
    "name": "mEyeRight",
    "parent": "mHead",
    "group": "Extra",
    "support": "base",
    "connected": false,
    "posSl": [
      0.098,
      -0.036,
      0.079
    ],
    "endSl": [
      0.025,
      0,
      0
    ],
    "aliases": [
      "avatar_mEyeRight"
    ]
  },
  {
    "name": "mEyeLeft",
    "parent": "mHead",
    "group": "Extra",
    "support": "base",
    "connected": false,
    "posSl": [
      0.098,
      0.036,
      0.079
    ],
    "endSl": [
      0.025,
      0,
      0
    ],
    "aliases": [
      "avatar_mEyeLeft"
    ]
  },
  {
    "name": "mFaceRoot",
    "parent": "mHead",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.025,
      0,
      0.045
    ],
    "endSl": [
      0.02,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceRoot"
    ]
  },
  {
    "name": "mFaceEyeAltRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      -0.036,
      0.034
    ],
    "endSl": [
      0.025,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyeAltRight"
    ]
  },
  {
    "name": "mFaceEyeAltLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      0.036,
      0.034
    ],
    "endSl": [
      0.025,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyeAltLeft"
    ]
  },
  {
    "name": "mFaceForeheadLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.061,
      0.035,
      0.083
    ],
    "endSl": [
      0.024,
      0.004,
      0.018
    ],
    "aliases": [
      "avatar_mFaceForeheadLeft"
    ]
  },
  {
    "name": "mFaceForeheadRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.061,
      -0.035,
      0.083
    ],
    "endSl": [
      0.024,
      -0.004,
      0.018
    ],
    "aliases": [
      "avatar_mFaceForeheadRight"
    ]
  },
  {
    "name": "mFaceEyebrowOuterLeft",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.064,
      0.051,
      0.048
    ],
    "endSl": [
      0.023,
      0.013,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowOuterLeft"
    ]
  },
  {
    "name": "mFaceEyebrowCenterLeft",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.07,
      0.043,
      0.056
    ],
    "endSl": [
      0.027,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowCenterLeft"
    ]
  },
  {
    "name": "mFaceEyebrowInnerLeft",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.075,
      0.022,
      0.051
    ],
    "endSl": [
      0.026,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowInnerLeft"
    ]
  },
  {
    "name": "mFaceEyebrowOuterRight",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.064,
      -0.051,
      0.048
    ],
    "endSl": [
      0.023,
      -0.013,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowOuterRight"
    ]
  },
  {
    "name": "mFaceEyebrowCenterRight",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.07,
      -0.043,
      0.056
    ],
    "endSl": [
      0.027,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowCenterRight"
    ]
  },
  {
    "name": "mFaceEyebrowInnerRight",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.075,
      -0.022,
      0.051
    ],
    "endSl": [
      0.026,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyebrowInnerRight"
    ]
  },
  {
    "name": "mFaceEyeLidUpperLeft",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      0.036,
      0.034
    ],
    "endSl": [
      0.027,
      0,
      0.005
    ],
    "aliases": [
      "avatar_mFaceEyeLidUpperLeft"
    ]
  },
  {
    "name": "mFaceEyeLidLowerLeft",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      0.036,
      0.034
    ],
    "endSl": [
      0.024,
      0,
      -0.007
    ],
    "aliases": [
      "avatar_mFaceEyeLidLowerLeft"
    ]
  },
  {
    "name": "mFaceEyeLidUpperRight",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      -0.036,
      0.034
    ],
    "endSl": [
      0.027,
      0,
      0.005
    ],
    "aliases": [
      "avatar_mFaceEyeLidUpperRight"
    ]
  },
  {
    "name": "mFaceEyeLidLowerRight",
    "parent": "mFaceRoot",
    "group": "Eyes",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.073,
      -0.036,
      0.034
    ],
    "endSl": [
      0.024,
      0,
      -0.007
    ],
    "aliases": [
      "avatar_mFaceEyeLidLowerRight"
    ]
  },
  {
    "name": "mFaceEar1Left",
    "parent": "mFaceRoot",
    "group": "Ears",
    "support": "extended",
    "connected": false,
    "posSl": [
      0,
      0.08,
      0.002
    ],
    "endSl": [
      -0.019,
      0.018,
      0.025
    ],
    "aliases": [
      "avatar_mFaceEar1Left"
    ]
  },
  {
    "name": "mFaceEar2Left",
    "parent": "mFaceEar1Left",
    "group": "Ears",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.019,
      0.018,
      0.025
    ],
    "endSl": [
      0,
      0,
      0.033
    ],
    "aliases": [
      "avatar_mFaceEar2Left"
    ]
  },
  {
    "name": "mFaceEar1Right",
    "parent": "mFaceRoot",
    "group": "Ears",
    "support": "extended",
    "connected": false,
    "posSl": [
      0,
      -0.08,
      0.002
    ],
    "endSl": [
      -0.019,
      -0.018,
      0.025
    ],
    "aliases": [
      "avatar_mFaceEar1Right"
    ]
  },
  {
    "name": "mFaceEar2Right",
    "parent": "mFaceEar1Right",
    "group": "Ears",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.019,
      -0.018,
      0.025
    ],
    "endSl": [
      0,
      0,
      0.033
    ],
    "aliases": [
      "avatar_mFaceEar2Right"
    ]
  },
  {
    "name": "mFaceNoseLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.086,
      0.015,
      -0.004
    ],
    "endSl": [
      0.015,
      0.004,
      0
    ],
    "aliases": [
      "avatar_mFaceNoseLeft"
    ]
  },
  {
    "name": "mFaceNoseCenter",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.102,
      0,
      0
    ],
    "endSl": [
      0.025,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceNoseCenter"
    ]
  },
  {
    "name": "mFaceNoseRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.086,
      -0.015,
      -0.004
    ],
    "endSl": [
      0.015,
      -0.004,
      0
    ],
    "aliases": [
      "avatar_mFaceNoseRight"
    ]
  },
  {
    "name": "mFaceCheekLowerLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.05,
      0.034,
      -0.031
    ],
    "endSl": [
      0.013,
      0.03,
      0
    ],
    "aliases": [
      "avatar_mFaceCheekLowerLeft"
    ]
  },
  {
    "name": "mFaceCheekUpperLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.07,
      0.034,
      -0.005
    ],
    "endSl": [
      0.022,
      0.015,
      0
    ],
    "aliases": [
      "avatar_mFaceCheekUpperLeft"
    ]
  },
  {
    "name": "mFaceCheekLowerRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.05,
      -0.034,
      -0.031
    ],
    "endSl": [
      0.013,
      -0.03,
      0
    ],
    "aliases": [
      "avatar_mFaceCheekLowerRight"
    ]
  },
  {
    "name": "mFaceCheekUpperRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.07,
      -0.034,
      -0.005
    ],
    "endSl": [
      0.022,
      -0.015,
      0
    ],
    "aliases": [
      "avatar_mFaceCheekUpperRight"
    ]
  },
  {
    "name": "mFaceJaw",
    "parent": "mFaceRoot",
    "group": "Mouth",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.001,
      0,
      -0.015
    ],
    "endSl": [
      0.059,
      0,
      -0.039
    ],
    "aliases": [
      "avatar_mFaceJaw"
    ]
  },
  {
    "name": "mFaceChin",
    "parent": "mFaceJaw",
    "group": "Mouth",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.074,
      0,
      -0.054
    ],
    "endSl": [
      0.021,
      0,
      -0.018
    ],
    "aliases": [
      "avatar_mFaceChin"
    ]
  },
  {
    "name": "mFaceTeethLower",
    "parent": "mFaceJaw",
    "group": "Mouth",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.021,
      0,
      -0.039
    ],
    "endSl": [
      0.035,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceTeethLower"
    ]
  },
  {
    "name": "mFaceLipLowerLeft",
    "parent": "mFaceTeethLower",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      0
    ],
    "endSl": [
      0.034,
      0.017,
      0.005
    ],
    "aliases": [
      "avatar_mFaceLipLowerLeft"
    ]
  },
  {
    "name": "mFaceLipLowerRight",
    "parent": "mFaceTeethLower",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      0
    ],
    "endSl": [
      0.034,
      -0.017,
      0.005
    ],
    "aliases": [
      "avatar_mFaceLipLowerRight"
    ]
  },
  {
    "name": "mFaceLipLowerCenter",
    "parent": "mFaceTeethLower",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      0
    ],
    "endSl": [
      0.04,
      0,
      0.002
    ],
    "aliases": [
      "avatar_mFaceLipLowerCenter"
    ]
  },
  {
    "name": "mFaceTongueBase",
    "parent": "mFaceTeethLower",
    "group": "Mouth",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.039,
      0,
      0.005
    ],
    "endSl": [
      0.022,
      0,
      0.007
    ],
    "aliases": [
      "avatar_mFaceTongueBase"
    ]
  },
  {
    "name": "mFaceTongueTip",
    "parent": "mFaceTongueBase",
    "group": "Mouth",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.022,
      0,
      0.007
    ],
    "endSl": [
      0.01,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceTongueTip"
    ]
  },
  {
    "name": "mFaceJawShaper",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0,
      0,
      0
    ],
    "endSl": [
      -0.017,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceJawShaper"
    ]
  },
  {
    "name": "mFaceForeheadCenter",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.069,
      0,
      0.065
    ],
    "endSl": [
      0.036,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceForeheadCenter"
    ]
  },
  {
    "name": "mFaceNoseBase",
    "parent": "mFaceRoot",
    "group": "Nose",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.094,
      0,
      -0.016
    ],
    "endSl": [
      0.014,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceNoseBase"
    ]
  },
  {
    "name": "mFaceTeethUpper",
    "parent": "mFaceRoot",
    "group": "Mouth",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.02,
      0,
      -0.03
    ],
    "endSl": [
      0.035,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceTeethUpper"
    ]
  },
  {
    "name": "mFaceLipUpperLeft",
    "parent": "mFaceTeethUpper",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      -0.003
    ],
    "endSl": [
      0.041,
      0.015,
      0
    ],
    "aliases": [
      "avatar_mFaceLipUpperLeft"
    ]
  },
  {
    "name": "mFaceLipUpperRight",
    "parent": "mFaceTeethUpper",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      -0.003
    ],
    "endSl": [
      0.041,
      -0.015,
      0
    ],
    "aliases": [
      "avatar_mFaceLipUpperRight"
    ]
  },
  {
    "name": "mFaceLipCornerLeft",
    "parent": "mFaceTeethUpper",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.028,
      -0.019,
      -0.01
    ],
    "endSl": [
      0.045,
      0.051,
      0
    ],
    "aliases": [
      "avatar_mFaceLipCornerLeft"
    ]
  },
  {
    "name": "mFaceLipCornerRight",
    "parent": "mFaceTeethUpper",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.028,
      0.019,
      -0.01
    ],
    "endSl": [
      0.045,
      -0.051,
      0
    ],
    "aliases": [
      "avatar_mFaceLipCornerRight"
    ]
  },
  {
    "name": "mFaceLipUpperCenter",
    "parent": "mFaceTeethUpper",
    "group": "Lips",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.045,
      0,
      -0.003
    ],
    "endSl": [
      0.043,
      0,
      0.002
    ],
    "aliases": [
      "avatar_mFaceLipUpperCenter"
    ]
  },
  {
    "name": "mFaceEyecornerInnerLeft",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.075,
      0.017,
      0.032
    ],
    "endSl": [
      0.016,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyecornerInnerLeft"
    ]
  },
  {
    "name": "mFaceEyecornerInnerRight",
    "parent": "mFaceRoot",
    "group": "Face",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.075,
      -0.017,
      0.032
    ],
    "endSl": [
      0.016,
      0,
      0
    ],
    "aliases": [
      "avatar_mFaceEyecornerInnerRight"
    ]
  },
  {
    "name": "mFaceNoseBridge",
    "parent": "mFaceRoot",
    "group": "Nose",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.091,
      0,
      0.02
    ],
    "endSl": [
      0.015,
      0,
      0.008
    ],
    "aliases": [
      "avatar_mFaceNoseBridge"
    ]
  },
  {
    "name": "mCollarLeft",
    "parent": "mChest",
    "group": "Arms",
    "support": "base",
    "connected": false,
    "posSl": [
      -0.021,
      0.085,
      0.165
    ],
    "endSl": [
      0,
      0.079,
      0
    ],
    "aliases": [
      "lCollar",
      "avatar_mCollarLeft"
    ]
  },
  {
    "name": "mShoulderLeft",
    "parent": "mCollarLeft",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      0.079,
      0
    ],
    "endSl": [
      0,
      0.247,
      0
    ],
    "aliases": [
      "lShldr",
      "avatar_mShoulderLeft"
    ]
  },
  {
    "name": "mElbowLeft",
    "parent": "mShoulderLeft",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      0.248,
      0
    ],
    "endSl": [
      0,
      0.205,
      0
    ],
    "aliases": [
      "lForeArm",
      "avatar_mElbowLeft"
    ]
  },
  {
    "name": "mWristLeft",
    "parent": "mElbowLeft",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      0.205,
      0
    ],
    "endSl": [
      0,
      0.06,
      0
    ],
    "aliases": [
      "lHand",
      "avatar_mWristLeft"
    ]
  },
  {
    "name": "mHandMiddle1Left",
    "parent": "mWristLeft",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.013,
      0.101,
      0.015
    ],
    "endSl": [
      -0.001,
      0.04,
      -0.006
    ],
    "aliases": [
      "avatar_mHandMiddle1Left"
    ]
  },
  {
    "name": "mHandMiddle2Left",
    "parent": "mHandMiddle1Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.001,
      0.04,
      -0.006
    ],
    "endSl": [
      -0.001,
      0.049,
      -0.008
    ],
    "aliases": [
      "avatar_mHandMiddle2Left"
    ]
  },
  {
    "name": "mHandMiddle3Left",
    "parent": "mHandMiddle2Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.001,
      0.049,
      -0.008
    ],
    "endSl": [
      -0.002,
      0.033,
      -0.006
    ],
    "aliases": [
      "avatar_mHandMiddle3Left"
    ]
  },
  {
    "name": "mHandIndex1Left",
    "parent": "mWristLeft",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.038,
      0.097,
      0.015
    ],
    "endSl": [
      0.017,
      0.036,
      -0.006
    ],
    "aliases": [
      "avatar_mHandIndex1Left"
    ]
  },
  {
    "name": "mHandIndex2Left",
    "parent": "mHandIndex1Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.017,
      0.036,
      -0.006
    ],
    "endSl": [
      0.014,
      0.032,
      -0.006
    ],
    "aliases": [
      "avatar_mHandIndex2Left"
    ]
  },
  {
    "name": "mHandIndex3Left",
    "parent": "mHandIndex2Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.014,
      0.032,
      -0.006
    ],
    "endSl": [
      0.011,
      0.025,
      -0.004
    ],
    "aliases": [
      "avatar_mHandIndex3Left"
    ]
  },
  {
    "name": "mHandRing1Left",
    "parent": "mWristLeft",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.01,
      0.099,
      0.009
    ],
    "endSl": [
      -0.013,
      0.038,
      -0.008
    ],
    "aliases": [
      "avatar_mHandRing1Left"
    ]
  },
  {
    "name": "mHandRing2Left",
    "parent": "mHandRing1Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.013,
      0.038,
      -0.008
    ],
    "endSl": [
      -0.013,
      0.04,
      -0.009
    ],
    "aliases": [
      "avatar_mHandRing2Left"
    ]
  },
  {
    "name": "mHandRing3Left",
    "parent": "mHandRing2Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.013,
      0.04,
      -0.009
    ],
    "endSl": [
      -0.01,
      0.028,
      -0.006
    ],
    "aliases": [
      "avatar_mHandRing3Left"
    ]
  },
  {
    "name": "mHandPinky1Left",
    "parent": "mWristLeft",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.031,
      0.095,
      0.003
    ],
    "endSl": [
      -0.024,
      0.025,
      -0.006
    ],
    "aliases": [
      "avatar_mHandPinky1Left"
    ]
  },
  {
    "name": "mHandPinky2Left",
    "parent": "mHandPinky1Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.024,
      0.025,
      -0.006
    ],
    "endSl": [
      -0.015,
      0.018,
      -0.004
    ],
    "aliases": [
      "avatar_mHandPinky2Left"
    ]
  },
  {
    "name": "mHandPinky3Left",
    "parent": "mHandPinky2Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.015,
      0.018,
      -0.004
    ],
    "endSl": [
      -0.013,
      0.016,
      -0.004
    ],
    "aliases": [
      "avatar_mHandPinky3Left"
    ]
  },
  {
    "name": "mHandThumb1Left",
    "parent": "mWristLeft",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.031,
      0.026,
      0.004
    ],
    "endSl": [
      0.028,
      0.032,
      0
    ],
    "aliases": [
      "avatar_mHandThumb1Left"
    ]
  },
  {
    "name": "mHandThumb2Left",
    "parent": "mHandThumb1Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.028,
      0.032,
      -0.001
    ],
    "endSl": [
      0.023,
      0.031,
      0
    ],
    "aliases": [
      "avatar_mHandThumb2Left"
    ]
  },
  {
    "name": "mHandThumb3Left",
    "parent": "mHandThumb2Left",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.023,
      0.031,
      -0.001
    ],
    "endSl": [
      0.015,
      0.025,
      0
    ],
    "aliases": [
      "avatar_mHandThumb3Left"
    ]
  },
  {
    "name": "mCollarRight",
    "parent": "mChest",
    "group": "Arms",
    "support": "base",
    "connected": false,
    "posSl": [
      -0.021,
      -0.085,
      0.165
    ],
    "endSl": [
      0,
      -0.079,
      0
    ],
    "aliases": [
      "rCollar",
      "avatar_mCollarRight"
    ]
  },
  {
    "name": "mShoulderRight",
    "parent": "mCollarRight",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      -0.079,
      0
    ],
    "endSl": [
      0,
      -0.247,
      0
    ],
    "aliases": [
      "rShldr",
      "avatar_mShoulderRight"
    ]
  },
  {
    "name": "mElbowRight",
    "parent": "mShoulderRight",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      -0.248,
      0
    ],
    "endSl": [
      0,
      -0.205,
      0
    ],
    "aliases": [
      "rForeArm",
      "avatar_mElbowRight"
    ]
  },
  {
    "name": "mWristRight",
    "parent": "mElbowRight",
    "group": "Arms",
    "support": "base",
    "connected": true,
    "posSl": [
      0,
      -0.205,
      0
    ],
    "endSl": [
      0,
      -0.06,
      0
    ],
    "aliases": [
      "rHand",
      "avatar_mWristRight"
    ]
  },
  {
    "name": "mHandMiddle1Right",
    "parent": "mWristRight",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.013,
      -0.101,
      0.015
    ],
    "endSl": [
      -0.001,
      -0.04,
      -0.006
    ],
    "aliases": [
      "avatar_mHandMiddle1Right"
    ]
  },
  {
    "name": "mHandMiddle2Right",
    "parent": "mHandMiddle1Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.001,
      -0.04,
      -0.006
    ],
    "endSl": [
      -0.001,
      -0.049,
      -0.008
    ],
    "aliases": [
      "avatar_mHandMiddle2Right"
    ]
  },
  {
    "name": "mHandMiddle3Right",
    "parent": "mHandMiddle2Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.001,
      -0.049,
      -0.008
    ],
    "endSl": [
      -0.002,
      -0.033,
      -0.006
    ],
    "aliases": [
      "avatar_mHandMiddle3Right"
    ]
  },
  {
    "name": "mHandIndex1Right",
    "parent": "mWristRight",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.038,
      -0.097,
      0.015
    ],
    "endSl": [
      0.017,
      -0.036,
      -0.006
    ],
    "aliases": [
      "avatar_mHandIndex1Right"
    ]
  },
  {
    "name": "mHandIndex2Right",
    "parent": "mHandIndex1Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.017,
      -0.036,
      -0.006
    ],
    "endSl": [
      0.014,
      -0.032,
      -0.006
    ],
    "aliases": [
      "avatar_mHandIndex2Right"
    ]
  },
  {
    "name": "mHandIndex3Right",
    "parent": "mHandIndex2Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.014,
      -0.032,
      -0.006
    ],
    "endSl": [
      0.011,
      -0.025,
      -0.004
    ],
    "aliases": [
      "avatar_mHandIndex3Right"
    ]
  },
  {
    "name": "mHandRing1Right",
    "parent": "mWristRight",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.01,
      -0.099,
      0.009
    ],
    "endSl": [
      -0.013,
      -0.038,
      -0.008
    ],
    "aliases": [
      "avatar_mHandRing1Right"
    ]
  },
  {
    "name": "mHandRing2Right",
    "parent": "mHandRing1Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.013,
      -0.038,
      -0.008
    ],
    "endSl": [
      -0.013,
      -0.04,
      -0.009
    ],
    "aliases": [
      "avatar_mHandRing2Right"
    ]
  },
  {
    "name": "mHandRing3Right",
    "parent": "mHandRing2Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.013,
      -0.04,
      -0.009
    ],
    "endSl": [
      -0.01,
      -0.028,
      -0.006
    ],
    "aliases": [
      "avatar_mHandRing3Right"
    ]
  },
  {
    "name": "mHandPinky1Right",
    "parent": "mWristRight",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.031,
      -0.095,
      0.003
    ],
    "endSl": [
      -0.024,
      -0.025,
      -0.006
    ],
    "aliases": [
      "avatar_mHandPinky1Right"
    ]
  },
  {
    "name": "mHandPinky2Right",
    "parent": "mHandPinky1Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.024,
      -0.025,
      -0.006
    ],
    "endSl": [
      -0.015,
      -0.018,
      -0.004
    ],
    "aliases": [
      "avatar_mHandPinky2Right"
    ]
  },
  {
    "name": "mHandPinky3Right",
    "parent": "mHandPinky2Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.015,
      -0.018,
      -0.004
    ],
    "endSl": [
      -0.013,
      -0.016,
      -0.004
    ],
    "aliases": [
      "avatar_mHandPinky3Right"
    ]
  },
  {
    "name": "mHandThumb1Right",
    "parent": "mWristRight",
    "group": "Hand",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.031,
      -0.026,
      0.004
    ],
    "endSl": [
      0.028,
      -0.032,
      0
    ],
    "aliases": [
      "avatar_mHandThumb1Right"
    ]
  },
  {
    "name": "mHandThumb2Right",
    "parent": "mHandThumb1Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.028,
      -0.032,
      -0.001
    ],
    "endSl": [
      0.023,
      -0.031,
      0
    ],
    "aliases": [
      "avatar_mHandThumb2Right"
    ]
  },
  {
    "name": "mHandThumb3Right",
    "parent": "mHandThumb2Right",
    "group": "Hand",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.023,
      -0.031,
      -0.001
    ],
    "endSl": [
      0.015,
      -0.025,
      0
    ],
    "aliases": [
      "avatar_mHandThumb3Right"
    ]
  },
  {
    "name": "mWingsRoot",
    "parent": "mChest",
    "group": "Wing",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.014,
      0,
      0
    ],
    "endSl": [
      -0.061,
      0,
      0
    ],
    "aliases": [
      "avatar_mWingsRoot"
    ]
  },
  {
    "name": "mWing1Left",
    "parent": "mWingsRoot",
    "group": "Wing",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.099,
      0.105,
      0.181
    ],
    "endSl": [
      -0.168,
      0.169,
      0.067
    ],
    "aliases": [
      "avatar_mWing1Left"
    ]
  },
  {
    "name": "mWing2Left",
    "parent": "mWing1Left",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.168,
      0.169,
      0.067
    ],
    "endSl": [
      -0.181,
      0.183,
      0
    ],
    "aliases": [
      "avatar_mWing2Left"
    ]
  },
  {
    "name": "mWing3Left",
    "parent": "mWing2Left",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.181,
      0.183,
      0
    ],
    "endSl": [
      -0.171,
      0.173,
      0
    ],
    "aliases": [
      "avatar_mWing3Left"
    ]
  },
  {
    "name": "mWing4Left",
    "parent": "mWing3Left",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.171,
      0.173,
      0
    ],
    "endSl": [
      -0.146,
      0.132,
      0
    ],
    "aliases": [
      "avatar_mWing4Left"
    ]
  },
  {
    "name": "mWing4FanLeft",
    "parent": "mWing3Left",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.171,
      0.173,
      0
    ],
    "endSl": [
      -0.068,
      0.062,
      -0.159
    ],
    "aliases": [
      "avatar_mWing4FanLeft"
    ]
  },
  {
    "name": "mWing1Right",
    "parent": "mWingsRoot",
    "group": "Wing",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.099,
      -0.105,
      0.181
    ],
    "endSl": [
      -0.168,
      -0.169,
      0.067
    ],
    "aliases": [
      "avatar_mWing1Right"
    ]
  },
  {
    "name": "mWing2Right",
    "parent": "mWing1Right",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.168,
      -0.169,
      0.067
    ],
    "endSl": [
      -0.181,
      -0.183,
      0
    ],
    "aliases": [
      "avatar_mWing2Right"
    ]
  },
  {
    "name": "mWing3Right",
    "parent": "mWing2Right",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.181,
      -0.183,
      0
    ],
    "endSl": [
      -0.171,
      -0.173,
      0
    ],
    "aliases": [
      "avatar_mWing3Right"
    ]
  },
  {
    "name": "mWing4Right",
    "parent": "mWing3Right",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.171,
      -0.173,
      0
    ],
    "endSl": [
      -0.146,
      -0.132,
      0
    ],
    "aliases": [
      "avatar_mWing4Right"
    ]
  },
  {
    "name": "mWing4FanRight",
    "parent": "mWing3Right",
    "group": "Wing",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.171,
      -0.173,
      0
    ],
    "endSl": [
      -0.068,
      -0.062,
      -0.159
    ],
    "aliases": [
      "avatar_mWing4FanRight"
    ]
  },
  {
    "name": "mHipRight",
    "parent": "mPelvis",
    "group": "Legs",
    "support": "base",
    "connected": false,
    "posSl": [
      0.034,
      -0.129,
      -0.041
    ],
    "endSl": [
      -0.001,
      0.049,
      -0.491
    ],
    "aliases": [
      "rThigh",
      "avatar_mHipRight"
    ]
  },
  {
    "name": "mKneeRight",
    "parent": "mHipRight",
    "group": "Legs",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.001,
      0.049,
      -0.491
    ],
    "endSl": [
      -0.029,
      0,
      -0.469
    ],
    "aliases": [
      "rShin",
      "avatar_mKneeRight"
    ]
  },
  {
    "name": "mAnkleRight",
    "parent": "mKneeRight",
    "group": "Legs",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.029,
      0,
      -0.468
    ],
    "endSl": [
      0.112,
      0,
      -0.061
    ],
    "aliases": [
      "rFoot",
      "avatar_mAnkleRight"
    ]
  },
  {
    "name": "mFootRight",
    "parent": "mAnkleRight",
    "group": "Extra",
    "support": "base",
    "connected": true,
    "posSl": [
      0.112,
      0,
      -0.061
    ],
    "endSl": [
      0.105,
      -0.01,
      0
    ],
    "aliases": [
      "avatar_mFootRight"
    ]
  },
  {
    "name": "mToeRight",
    "parent": "mFootRight",
    "group": "Extra",
    "support": "base",
    "connected": false,
    "posSl": [
      0.109,
      0,
      0
    ],
    "endSl": [
      0.02,
      0,
      0
    ],
    "aliases": [
      "avatar_mToeRight"
    ]
  },
  {
    "name": "mHipLeft",
    "parent": "mPelvis",
    "group": "Legs",
    "support": "base",
    "connected": false,
    "posSl": [
      0.034,
      0.127,
      -0.041
    ],
    "endSl": [
      -0.001,
      -0.046,
      -0.491
    ],
    "aliases": [
      "lThigh",
      "avatar_mHipLeft"
    ]
  },
  {
    "name": "mKneeLeft",
    "parent": "mHipLeft",
    "group": "Legs",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.001,
      -0.046,
      -0.491
    ],
    "endSl": [
      -0.029,
      0.001,
      -0.469
    ],
    "aliases": [
      "lShin",
      "avatar_mKneeLeft"
    ]
  },
  {
    "name": "mAnkleLeft",
    "parent": "mKneeLeft",
    "group": "Legs",
    "support": "base",
    "connected": true,
    "posSl": [
      -0.029,
      0.001,
      -0.468
    ],
    "endSl": [
      0.112,
      0,
      -0.061
    ],
    "aliases": [
      "lFoot",
      "avatar_mAnkleLeft"
    ]
  },
  {
    "name": "mFootLeft",
    "parent": "mAnkleLeft",
    "group": "Extra",
    "support": "base",
    "connected": true,
    "posSl": [
      0.112,
      0,
      -0.061
    ],
    "endSl": [
      0.105,
      0.008,
      0.001
    ],
    "aliases": [
      "avatar_mFootLeft"
    ]
  },
  {
    "name": "mToeLeft",
    "parent": "mFootLeft",
    "group": "Extra",
    "support": "base",
    "connected": false,
    "posSl": [
      0.109,
      0,
      0
    ],
    "endSl": [
      0.02,
      0,
      0
    ],
    "aliases": [
      "avatar_mToeLeft"
    ]
  },
  {
    "name": "mTail1",
    "parent": "mPelvis",
    "group": "Tail",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.116,
      0,
      0.047
    ],
    "endSl": [
      -0.197,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail1"
    ]
  },
  {
    "name": "mTail2",
    "parent": "mTail1",
    "group": "Tail",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.197,
      0,
      0
    ],
    "endSl": [
      -0.168,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail2"
    ]
  },
  {
    "name": "mTail3",
    "parent": "mTail2",
    "group": "Tail",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.168,
      0,
      0
    ],
    "endSl": [
      -0.142,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail3"
    ]
  },
  {
    "name": "mTail4",
    "parent": "mTail3",
    "group": "Tail",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.142,
      0,
      0
    ],
    "endSl": [
      -0.112,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail4"
    ]
  },
  {
    "name": "mTail5",
    "parent": "mTail4",
    "group": "Tail",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.112,
      0,
      0
    ],
    "endSl": [
      -0.094,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail5"
    ]
  },
  {
    "name": "mTail6",
    "parent": "mTail5",
    "group": "Tail",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.094,
      0,
      0
    ],
    "endSl": [
      -0.089,
      0,
      0
    ],
    "aliases": [
      "avatar_mTail6"
    ]
  },
  {
    "name": "mGroin",
    "parent": "mPelvis",
    "group": "Groin",
    "support": "extended",
    "connected": false,
    "posSl": [
      0.064,
      0,
      -0.097
    ],
    "endSl": [
      0.004,
      0,
      -0.066
    ],
    "aliases": [
      "avatar_mGroin"
    ]
  },
  {
    "name": "mHindLimbsRoot",
    "parent": "mPelvis",
    "group": "Limb",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.2,
      0,
      0.084
    ],
    "endSl": [
      -0.204,
      0,
      0
    ],
    "aliases": [
      "avatar_mHindLimbsRoot"
    ]
  },
  {
    "name": "mHindLimb1Left",
    "parent": "mHindLimbsRoot",
    "group": "Limb",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.204,
      0.129,
      -0.125
    ],
    "endSl": [
      0.002,
      -0.046,
      -0.491
    ],
    "aliases": [
      "avatar_mHindLimb1Left"
    ]
  },
  {
    "name": "mHindLimb2Left",
    "parent": "mHindLimb1Left",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.002,
      -0.046,
      -0.491
    ],
    "endSl": [
      -0.03,
      -0.003,
      -0.468
    ],
    "aliases": [
      "avatar_mHindLimb2Left"
    ]
  },
  {
    "name": "mHindLimb3Left",
    "parent": "mHindLimb2Left",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.03,
      -0.003,
      -0.468
    ],
    "endSl": [
      0.112,
      0,
      -0.061
    ],
    "aliases": [
      "avatar_mHindLimb3Left"
    ]
  },
  {
    "name": "mHindLimb4Left",
    "parent": "mHindLimb3Left",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.112,
      0,
      -0.061
    ],
    "endSl": [
      0.105,
      0.008,
      0
    ],
    "aliases": [
      "avatar_mHindLimb4Left"
    ]
  },
  {
    "name": "mHindLimb1Right",
    "parent": "mHindLimbsRoot",
    "group": "Limb",
    "support": "extended",
    "connected": false,
    "posSl": [
      -0.204,
      -0.129,
      -0.125
    ],
    "endSl": [
      0.002,
      0.046,
      -0.491
    ],
    "aliases": [
      "avatar_mHindLimb1Right"
    ]
  },
  {
    "name": "mHindLimb2Right",
    "parent": "mHindLimb1Right",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.002,
      0.046,
      -0.491
    ],
    "endSl": [
      -0.03,
      0.003,
      -0.468
    ],
    "aliases": [
      "avatar_mHindLimb2Right"
    ]
  },
  {
    "name": "mHindLimb3Right",
    "parent": "mHindLimb2Right",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      -0.03,
      0.003,
      -0.468
    ],
    "endSl": [
      0.112,
      0,
      -0.061
    ],
    "aliases": [
      "avatar_mHindLimb3Right"
    ]
  },
  {
    "name": "mHindLimb4Right",
    "parent": "mHindLimb3Right",
    "group": "Limb",
    "support": "extended",
    "connected": true,
    "posSl": [
      0.112,
      0,
      -0.061
    ],
    "endSl": [
      0.105,
      -0.008,
      0
    ],
    "aliases": [
      "avatar_mHindLimb4Right"
    ]
  }
] as const;

export const SL_SKELETON_BONE_MAP: ReadonlyMap<string, SlSkeletonBoneDef> = new Map(
  SL_SKELETON_BONES.map((b) => [b.name, b]),
);

export const SL_BONE_ALIAS_INDEX: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const b of SL_SKELETON_BONES) {
    map.set(b.name.toLowerCase(), b.name);
    for (const alias of b.aliases) {
      map.set(alias.toLowerCase(), b.name);
    }
  }
  return map;
})();

/**
 * Converts a Second Life Z-up offset (+X forward, +Y left, +Z up)
 * into Three.js Y-up space (+X left/right, +Y up, +Z forward) matching
 * -90deg X rotation of SL Collada exports.
 */
const SL_TO_THREE_ROTATION_BASIS = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -Math.PI / 2,
);
const SL_TO_THREE_ROTATION_BASIS_INVERSE = SL_TO_THREE_ROTATION_BASIS.clone().invert();

/** Converts a local rotation delta from SL Z-up axes into Three.js Y-up axes. */
export function slRotationToThree(
  rotationSl: THREE.Quaternion,
  target = new THREE.Quaternion(),
): THREE.Quaternion {
  return target.copy(SL_TO_THREE_ROTATION_BASIS)
    .multiply(rotationSl)
    .multiply(SL_TO_THREE_ROTATION_BASIS_INVERSE)
    .normalize();
}

export function slPosToThree(posSl: readonly [number, number, number], scale = 1): [number, number, number] {
  const [x, y, z] = posSl;
  return [x * scale, z * scale, -y * scale];
}

/**
 * Indexes all Second Life Bento bones present in a loaded 3D object hierarchy
 * by matching canonical SL bone names (e.g. mPelvis, mHandIndex1Left, mFaceJaw)
 * and official aliases (e.g. avatar_mPelvis, lHand, rShldr).
 */
export function indexSlBentoBones(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const found = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    if (!obj.name) return;
    const raw = obj.name.trim();
    const direct = SL_BONE_ALIAS_INDEX.get(raw.toLowerCase());
    if (direct && !found.has(direct)) {
      found.set(direct, obj);
      return;
    }
    // Handle Blender/Collada prefixes like "Armature_mPelvis" or "Max_mPelvis"
    const m = raw.match(/(m[A-Z][A-Za-z0-9]+)$/);
    if (m) {
      const canonical = SL_BONE_ALIAS_INDEX.get(m[1].toLowerCase());
      if (canonical && !found.has(canonical)) {
        found.set(canonical, obj);
      }
    }
  });
  return found;
}

/**
 * Rebuilds a legacy SL-compatible flattened joint tree into the canonical
 * SL chain while preserving every joint's bind-pose world transform.
 * Standard Bento rigs that already contain mPelvis are left untouched.
 */
export function normalizeLegacyAkSlHierarchy(root: THREE.Object3D): { applied: boolean; reparentedCount: number } {
  const byName = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    if (obj.name) byName.set(obj.name.trim().toLowerCase(), obj);
  });
  const standardPelvis = byName.get("mpelvis");
  const legacyPelvis = byName.get("pelvis");
  if (!standardPelvis && !legacyPelvis) return { applied: false, reparentedCount: 0 };

  const links: Array<[string, string]> = standardPelvis
    ? [["mHipLeft", "mPelvis"], ["mHipRight", "mPelvis"]]
    : [
        ["BELLY", "PELVIS"], ["CHEST", "BELLY"], ["NECK", "CHEST"], ["HEAD", "NECK"],
        ["L_CLAVICLE", "CHEST"], ["L_UPPER_ARM", "L_CLAVICLE"],
        ["L_LOWER_ARM", "L_UPPER_ARM"], ["mWristLeft", "L_LOWER_ARM"], ["L_HAND", "mWristLeft"],
        ["R_CLAVICLE", "CHEST"], ["R_UPPER_ARM", "R_CLAVICLE"],
        ["R_LOWER_ARM", "R_UPPER_ARM"], ["mWristRight", "R_LOWER_ARM"], ["R_HAND", "mWristRight"],
        ["L_UPPER_LEG", "PELVIS"], ["L_LOWER_LEG", "L_UPPER_LEG"], ["mAnkleLeft", "L_LOWER_LEG"],
        ["R_UPPER_LEG", "PELVIS"], ["R_LOWER_LEG", "R_UPPER_LEG"], ["mAnkleRight", "R_LOWER_LEG"],
      ];
  root.updateMatrixWorld(true);
  let reparentedCount = 0;
  for (const [childName, parentName] of links) {
    const child = byName.get(childName.toLowerCase());
    const parent = byName.get(parentName.toLowerCase());
    if (!child || !parent || child === parent || child.parent === parent) continue;
    parent.attach(child);
    reparentedCount++;
  }
  root.updateMatrixWorld(true);
  return { applied: reparentedCount > 0, reparentedCount };
}

/**
 * Ensures every bone from the 133-bone SL Bento hierarchy exists on the rig
 * by attaching missing extended/base bones under their SL parent bone.
 * Returns the number of bones synthesized.
 */
export function attachMissingSlBentoBones(
  bones: Map<string, THREE.Object3D>,
  scale = 1,
): number {
  let added = 0;
  for (const def of SL_SKELETON_BONES) {
    if (bones.has(def.name)) continue;
    if (!def.parent) continue;
    const parentObj = bones.get(def.parent);
    if (!parentObj) continue;
    const node = new THREE.Bone();
    node.name = def.name;
    const [tx, ty, tz] = slPosToThree(def.posSl, scale);
    node.position.set(tx, ty, tz);
    parentObj.add(node);
    bones.set(def.name, node);
    added += 1;
  }
  return added;
}

/**
 * Completes an SL-compatible avatar rig with the canonical 133-joint SL Bento
 * hierarchy. Existing body and head joints are reused; only missing joints are
 * synthesized. Existing joints are reparented only to complete the canonical
 * SL hierarchy, with their bind-pose world matrices preserved.
 */
export function completeSlBentoHierarchy(
  root: THREE.Object3D,
  scale = 1,
): { bones: Map<string, THREE.Object3D>; synthesizedBoneCount: number; reparentedCount: number } {
  const bones = indexSlBentoBones(root);
  const aliases: Array<[string, string]> = [
    ["mPelvis", "PELVIS"], ["mTorso", "BELLY"], ["mChest", "CHEST"], ["mNeck", "NECK"], ["mHead", "HEAD"],
    ["mCollarLeft", "L_CLAVICLE"], ["mShoulderLeft", "L_UPPER_ARM"],
    ["mElbowLeft", "L_LOWER_ARM"], ["mHipLeft", "L_UPPER_LEG"], ["mKneeLeft", "L_LOWER_LEG"],
    ["mCollarRight", "R_CLAVICLE"], ["mShoulderRight", "R_UPPER_ARM"],
    ["mElbowRight", "R_LOWER_ARM"], ["mHipRight", "R_UPPER_LEG"], ["mKneeRight", "R_LOWER_LEG"],
  ];
  const byName = new Map<string, THREE.Object3D>();
  root.traverse((obj) => { if (obj.name) byName.set(obj.name.trim().toLowerCase(), obj); });
  for (const [canonicalName, sourceName] of aliases) {
    if (!bones.has(canonicalName)) {
      const source = byName.get(sourceName.toLowerCase());
      if (source) bones.set(canonicalName, source);
    }
  }

  const synthesizedBoneCount = attachMissingSlBentoBones(bones, scale);
  root.updateMatrixWorld(true);
  let reparentedCount = 0;
  for (const def of SL_SKELETON_BONES) {
    if (!def.parent) continue;
    const child = bones.get(def.name);
    const parent = bones.get(def.parent);
    if (!child || !parent || child === parent || child.parent === parent) continue;
    parent.attach(child);
    reparentedCount++;
  }
  root.updateMatrixWorld(true);

  // Some Ruth exports contain a second, weighted compatibility joint as a
  // leaf directly below its canonical m* joint (for example PELVIS below
  // mPelvis, BELLY below mTorso, and L_UPPER_LEG below mHipLeft). Insert that
  // weighted joint into the motion chain by moving the canonical joint's
  // other children beneath it. Object3D.attach preserves each child's bind-
  // pose world transform, while BVH rotations on the weighted alias now carry
  // the downstream spine, head, arm, leg, hand, and Bento facial joints.
  const weightedAliasPairs: Array<[string, string]> = [
    ["mPelvis", "PELVIS"], ["mTorso", "BELLY"], ["mChest", "CHEST"],
    ["mNeck", "NECK"], ["mHead", "HEAD"],
    ["mCollarLeft", "L_CLAVICLE"], ["mShoulderLeft", "L_UPPER_ARM"],
    ["mElbowLeft", "L_LOWER_ARM"], ["mWristLeft", "L_HAND"],
    ["mCollarRight", "R_CLAVICLE"], ["mShoulderRight", "R_UPPER_ARM"],
    ["mElbowRight", "R_LOWER_ARM"], ["mWristRight", "R_HAND"],
    ["mHipLeft", "L_UPPER_LEG"], ["mKneeLeft", "L_LOWER_LEG"], ["mAnkleLeft", "L_FOOT"],
    ["mHipRight", "R_UPPER_LEG"], ["mKneeRight", "R_LOWER_LEG"], ["mAnkleRight", "R_FOOT"],
  ];
  for (const [canonicalName, aliasName] of weightedAliasPairs) {
    const canonical = byName.get(canonicalName.toLowerCase());
    const alias = byName.get(aliasName.toLowerCase());
    if (!(canonical instanceof THREE.Bone) || !(alias instanceof THREE.Bone) || alias.parent !== canonical) continue;
    for (const child of [...canonical.children]) {
      if (child === alias) continue;
      alias.attach(child);
      reparentedCount++;
    }
  }
  root.updateMatrixWorld(true);

  // Add every canonical joint to each imported SkinnedMesh skeleton as well
  // as the scene graph. New joints receive bind inverses from their preserved
  // bind-pose world matrices; existing skin indices and weights are unchanged.
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) skeletons.add(obj.skeleton);
  });
  for (const skeleton of skeletons) {
    const present = new Set(skeleton.bones);
    for (const def of SL_SKELETON_BONES) {
      const bone = bones.get(def.name);
      if (!(bone instanceof THREE.Bone) || present.has(bone)) continue;
      skeleton.bones.push(bone);
      skeleton.boneInverses.push(bone.matrixWorld.clone().invert());
      present.add(bone);
    }
    skeleton.init();
    skeleton.update();
  }
  return { bones, synthesizedBoneCount, reparentedCount };
}
