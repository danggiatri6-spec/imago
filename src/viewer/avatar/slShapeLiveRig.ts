import * as THREE from "three";
import type { CanonicalBoneId } from "./core/avatarDriver";
import type { RuthMaxFeaturePart } from "./ruthMaxAvatarLoader";
import { computeSlAppearanceRigMetrics, type SlShapeParams } from "./SlShapeAndSkinEditor";

type BoneMap = Partial<Record<CanonicalBoneId, THREE.Object3D>>;

function applyFeature(
  parts: Record<string, RuthMaxFeaturePart> | undefined,
  key: string,
  transform: (part: RuthMaxFeaturePart) => void,
): void {
  const part = parts?.[key];
  if (!part) return;
  part.object.position.copy(part.position);
  part.object.scale.copy(part.scale);
  transform(part);
}

/**
 * Applies live OpenSim / Firestorm Editing Shape parameters to any SL Bento-compatible rig.
 * Called on every slider change so the edited region is visible immediately without Save.
 */
export function applySlShapeToRig(
  bones: BoneMap,
  root: THREE.Object3D,
  shape: SlShapeParams,
  featureParts?: Record<string, RuthMaxFeaturePart>,
): void {
  const m = computeSlAppearanceRigMetrics(shape);
  root.scale.set(m.rootScale[0], m.rootScale[1], m.rootScale[2]);
  // Feet height above ground is controlled once by showroomStore.hoverHeight on
  // the avatar group, so both Shape Hover and Quick Preferences Hover Height stay
  // in sync without stacking two offsets.

  if (bones.head) bones.head.scale.set(m.headScale[0], m.headScale[1], m.headScale[2]);
  if (bones.neck) bones.neck.scale.set(m.neckScale[0], m.neckScale[1], m.neckScale[2]);
  if (bones.chest) bones.chest.scale.set(m.chestScale[0], m.chestScale[1], m.chestScale[2]);
  if (bones.pelvis) bones.pelvis.scale.set(m.pelvisScale[0], m.pelvisScale[1], m.pelvisScale[2]);
  if (bones.leftUpperArm) bones.leftUpperArm.scale.set(m.armThickness, m.armScaleY, m.armThickness);
  if (bones.rightUpperArm) bones.rightUpperArm.scale.set(m.armThickness, m.armScaleY, m.armThickness);
  if (bones.leftUpperLeg) {
    bones.leftUpperLeg.scale.set(m.legThickness, m.legScaleY, m.legThickness);
    bones.leftUpperLeg.rotation.z = m.kneeAngleZ;
  }
  if (bones.rightUpperLeg) {
    bones.rightUpperLeg.scale.set(m.legThickness, m.legScaleY, m.legThickness);
    bones.rightUpperLeg.rotation.z = -m.kneeAngleZ;
  }
  if (bones.leftHand) bones.leftHand.scale.setScalar(m.handScale);
  if (bones.rightHand) bones.rightHand.scale.setScalar(m.handScale);
  if (bones.leftFoot) bones.leftFoot.scale.setScalar(m.footScale);
  if (bones.rightFoot) bones.rightFoot.scale.setScalar(m.footScale);

  const d = m.faceDeform;
  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? 1 : -1;
    const spacingDelta = sign * (d.eyeSpacing - 1) * 0.036;
    const popDelta = sign * d.eyePop;

    applyFeature(featureParts, `eye_${side}`, (p) => {
      p.object.scale.set(
        p.scale.x * d.eyeScale[0],
        p.scale.y * d.eyeScale[1],
        p.scale.z * d.eyeScale[2],
      );
      p.object.position.set(
        p.position.x + spacingDelta + popDelta,
        p.position.y,
        p.position.z + d.eyeDepth,
      );
    });
    applyFeature(featureParts, `iris_${side}`, (p) => {
      p.object.scale.set(
        p.scale.x * d.eyeScale[0] * (0.96 + d.eyeScale[1] * 0.04),
        p.scale.y * d.eyeScale[1],
        p.scale.z,
      );
      p.object.position.set(
        p.position.x + spacingDelta + popDelta,
        p.position.y,
        p.position.z + d.eyeDepth + 0.002,
      );
    });
    applyFeature(featureParts, `brow_${side}`, (p) => {
      p.object.scale.set(p.scale.x * d.browScale, p.scale.y * d.browScale, p.scale.z);
      p.object.position.y = p.position.y + (d.browScale - 1) * 0.004;
    });
    applyFeature(featureParts, `cheek_${side}`, (p) => {
      p.object.scale.set(
        p.scale.x * d.cheekScale[0],
        p.scale.y * d.cheekScale[1],
        p.scale.z * d.cheekScale[2],
      );
      p.object.position.x = p.position.x + sign * (d.cheekScale[0] - 1) * 0.008;
    });
    applyFeature(featureParts, `ear_${side}`, (p) => {
      p.object.scale.set(p.scale.x * d.earScale[0], p.scale.y * d.earScale[1], p.scale.z * d.earScale[2]);
      p.object.position.x = p.position.x + sign * d.earAngle * 0.014;
      p.object.rotation.z = sign * d.earAngle * 0.35;
    });
  }

  applyFeature(featureParts, "nose", (p) => {
    p.object.scale.set(p.scale.x * d.noseScale[0], p.scale.y * d.noseScale[1], p.scale.z * d.noseScale[2]);
    p.object.position.set(
      p.position.x + d.noseOffset[0],
      p.position.y + d.noseOffset[1],
      p.position.z + d.noseOffset[2],
    );
  });
  applyFeature(featureParts, "mouth", (p) => {
    p.object.scale.set(p.scale.x * d.lipScale[0], p.scale.y * d.lipScale[1], p.scale.z * d.lipScale[2]);
    p.object.position.set(
      p.position.x + d.lipOffset[0],
      p.position.y + d.lipOffset[1],
      p.position.z + d.lipOffset[2],
    );
  });
  applyFeature(featureParts, "jaw", (p) => {
    p.object.scale.set(p.scale.x * d.jawScale[0], p.scale.y * d.jawScale[1], p.scale.z * d.jawScale[2]);
    p.object.position.y = p.position.y + (d.jawScale[1] - 1) * 0.006;
  });

  // External rigs without named feature meshes still react to face sliders via headScale bias + shear.
  if (!featureParts || Object.keys(featureParts).length === 0) {
    if (bones.head) {
      const shear = d.headShear;
      bones.head.scale.x *= 1 + Math.abs(shear) * 0.12;
      bones.head.scale.z *= 1 + Math.abs(shear) * 0.08;
    }
  }
}
