import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SL_BENTO_BONE_ALIASES, MAKEHUMAN_BONE_ALIASES, type CanonicalBoneId } from "./core/avatarDriver";
import { indexSlBentoBones, SL_SKELETON_BONES } from "./core/slSkeleton";

export type WearableRigProfile = "sl-bento" | "makehuman" | "mixamo" | "vrm-humanoid" | "unknown";
export type WearableRigMatch = "direct" | "retargetable" | "manual-review" | "not-rigged";
export type SlAttachmentPoint =
  | "mPelvis"
  | "mTorso"
  | "mChest"
  | "mNeck"
  | "mHead"
  | "mCollarLeft"
  | "mCollarRight"
  | "mShoulderLeft"
  | "mShoulderRight"
  | "mElbowLeft"
  | "mElbowRight"
  | "mWristLeft"
  | "mWristRight"
  | "mHipLeft"
  | "mHipRight"
  | "mKneeLeft"
  | "mKneeRight"
  | "mAnkleLeft"
  | "mAnkleRight"
  | "mFootLeft"
  | "mFootRight";
export type WearableBodySlot =
  | "full-body"
  | "upper-body"
  | "lower-body"
  | "head"
  | "hair"
  | "hands"
  | "feet"
  | "accessory"
  | "unknown";

export interface RiggedWearableReport {
  rigProfile: WearableRigProfile;
  match: WearableRigMatch;
  isRigged: boolean;
  attachmentPoint: SlAttachmentPoint;
  attachmentLabel: string;
  bodySlot: WearableBodySlot;
  primaryBoneName: string | null;
  skinnedMeshCount: number;
  sourceBoneCount: number;
  recognizedBoneCount: number;
  weightedBoneCount: number;
  mappedWeightedBoneCount: number;
  missingWeightedBones: string[];
  canonicalBones: CanonicalBoneId[];
  boneNames: string[];
  recommendation: string;
}

export interface AttachWearableResult {
  mode: "rigged" | "attached";
  attachmentPoint: SlAttachmentPoint;
  attachmentBoneName: string;
  skinnedMeshCount: number;
  reboundBoneCount: number;
  totalBoneCount: number;
  unmappedBones: string[];
}

const CANONICAL_IDS = Object.keys(SL_BENTO_BONE_ALIASES) as CanonicalBoneId[];

function normalizeBoneName(value: string): string {
  return value.toLowerCase().replace(/^mixamorig[:_]?/, "").replace(/^j_bip_/, "")
    .replace(/^[cr]_/, "")
    .replace(/[^a-z0-9]/g, "");
}

// Blender/Collada exporters commonly prefix SL joints (for example
// Armature_mChest). Resolve the canonical SL suffix before alias matching so
// these files are recognized as native Bento rigs instead of "unknown".
function normalizeSlBoneName(value: string): string {
  const trimmed = value.trim();
  const suffix = trimmed.match(/(m[A-Z][A-Za-z0-9]+)$/);
  const candidate = suffix?.[1] ?? trimmed;
  return normalizeBoneName(candidate).replace(/^avatar/, "");
}

const VRM_ALIASES: Record<CanonicalBoneId, string[]> = {
  pelvis: ["hips", "pelvis"],
  spine: ["spine"],
  chest: ["chest"],
  neck: ["neck"],
  head: ["head"],
  leftShoulder: ["lshoulder", "leftshoulder"],
  leftUpperArm: ["lupperarm", "leftupperarm", "leftarm"],
  leftLowerArm: ["llowerarm", "leftlowerarm", "leftforearm"],
  leftHand: ["lhand", "lefthand"],
  rightShoulder: ["rshoulder", "rightshoulder"],
  rightUpperArm: ["rupperarm", "rightupperarm", "rightarm"],
  rightLowerArm: ["rlowerarm", "rightlowerarm", "rightforearm"],
  rightHand: ["rhand", "righthand"],
  leftUpperLeg: ["lupperleg", "leftupperleg", "leftupleg"],
  leftLowerLeg: ["llowerleg", "leftlowerleg", "leftleg"],
  leftFoot: ["lfoot", "leftfoot"],
  rightUpperLeg: ["rupperleg", "rightupperleg", "rightupleg"],
  rightLowerLeg: ["rlowerleg", "rightlowerleg", "rightleg"],
  rightFoot: ["rfoot", "rightfoot"],
};

function aliasesFor(id: CanonicalBoneId): string[] {
  return [
    ...SL_BENTO_BONE_ALIASES[id],
    ...MAKEHUMAN_BONE_ALIASES[id],
    ...VRM_ALIASES[id],
  ].map(normalizeBoneName);
}

function isSlBentoBoneName(name: string): boolean {
  const normalized = normalizeSlBoneName(name);
  return SL_SKELETON_BONES.some((bone) =>
    [bone.name, ...bone.aliases].some((alias) => normalizeSlBoneName(alias) === normalized),
  );
}

function canonicalForBone(name: string): CanonicalBoneId | null {
  const normalized = normalizeSlBoneName(name);
  for (const id of CANONICAL_IDS) {
    if (aliasesFor(id).includes(normalizeBoneName(name)) || aliasesFor(id).includes(normalized)) return id;
  }
  return null;
}

const CANONICAL_TO_SL_BONE: Record<CanonicalBoneId, SlAttachmentPoint> = {
  pelvis: "mPelvis",
  spine: "mTorso",
  chest: "mChest",
  neck: "mNeck",
  head: "mHead",
  leftShoulder: "mCollarLeft",
  leftUpperArm: "mShoulderLeft",
  leftLowerArm: "mElbowLeft",
  leftHand: "mWristLeft",
  rightShoulder: "mCollarRight",
  rightUpperArm: "mShoulderRight",
  rightLowerArm: "mElbowRight",
  rightHand: "mWristRight",
  leftUpperLeg: "mHipLeft",
  leftLowerLeg: "mKneeLeft",
  leftFoot: "mFootLeft",
  rightUpperLeg: "mHipRight",
  rightLowerLeg: "mKneeRight",
  rightFoot: "mFootRight",
};

const ATTACHMENT_LABELS: Record<SlAttachmentPoint, string> = {
  mPelvis: "Pelvis（骨盆 / 胯部）",
  mTorso: "Torso（腰腹）",
  mChest: "Chest（胸部 / 上身）",
  mNeck: "Neck（颈部）",
  mHead: "Head（头部）",
  mCollarLeft: "Left Collar（左锁骨）",
  mCollarRight: "Right Collar（右锁骨）",
  mShoulderLeft: "Left Shoulder（左肩）",
  mShoulderRight: "Right Shoulder（右肩）",
  mElbowLeft: "Left Elbow（左肘）",
  mElbowRight: "Right Elbow（右肘）",
  mWristLeft: "Left Hand（左手 / 腕）",
  mWristRight: "Right Hand（右手 / 腕）",
  mHipLeft: "Left Hip（左胯）",
  mHipRight: "Right Hip（右胯）",
  mKneeLeft: "Left Knee（左膝）",
  mKneeRight: "Right Knee（右膝）",
  mAnkleLeft: "Left Ankle（左踝）",
  mAnkleRight: "Right Ankle（右踝）",
  mFootLeft: "Left Foot（左脚）",
  mFootRight: "Right Foot（右脚）",
};

export function resolveSlBoneNameForWearableBone(name: string): string | null {
  const normalized = normalizeBoneName(name).replace(/^avatar/, "");
  const exact = SL_SKELETON_BONES.find((bone) =>
    [bone.name, ...bone.aliases].some(
      (alias) => normalizeBoneName(alias).replace(/^avatar/, "") === normalized,
    ),
  );
  if (exact) return exact.name;
  // Handle Blender/Collada prefixes like "Armature_mChest"
  const suffix = name.trim().match(/(m[A-Z][A-Za-z0-9]+)$/);
  if (suffix) {
    const bySuffix = SL_SKELETON_BONES.find((bone) => bone.name.toLowerCase() === suffix[1].toLowerCase());
    if (bySuffix) return bySuffix.name;
  }
  const canonical = canonicalForBone(name);
  return canonical ? CANONICAL_TO_SL_BONE[canonical] : null;
}

function normalizeToAttachmentPoint(slBone: string | null): SlAttachmentPoint | null {
  if (!slBone) return null;
  if (slBone in ATTACHMENT_LABELS) return slBone as SlAttachmentPoint;
  if (slBone.startsWith("mFace") || slBone.startsWith("mEye") || slBone.startsWith("mSkull")) return "mHead";
  if (slBone.startsWith("mHand") && slBone.endsWith("Left")) return "mWristLeft";
  if (slBone.startsWith("mHand") && slBone.endsWith("Right")) return "mWristRight";
  if (slBone.startsWith("mToe") && slBone.endsWith("Left")) return "mFootLeft";
  if (slBone.startsWith("mToe") && slBone.endsWith("Right")) return "mFootRight";
  if (slBone === "mSpine1" || slBone === "mSpine2") return "mTorso";
  if (slBone === "mSpine3" || slBone === "mSpine4") return "mChest";
  if (slBone === "mTail1" || slBone === "mGroin" || slBone === "mHindLimbsRoot") return "mPelvis";
  if (slBone.startsWith("mWing")) return "mChest";
  return null;
}

function inferFromFileName(fileNameHint = ""): { attachmentPoint: SlAttachmentPoint; bodySlot: WearableBodySlot } {
  const lower = fileNameHint.toLowerCase();
  if (/hair|wig|ponytail|bangs|bun/.test(lower)) return { attachmentPoint: "mHead", bodySlot: "hair" };
  if (/hat|cap|helmet|crown|tiara|glasses|shades|eyewear|mask|earring|headband|head/.test(lower)) {
    return { attachmentPoint: "mHead", bodySlot: "head" };
  }
  if (/neck|collar|choker|scarf|tie|pendant/.test(lower)) return { attachmentPoint: "mNeck", bodySlot: "accessory" };
  if (/lhand|left.?hand|left.?glove|watch|bracelet/.test(lower)) return { attachmentPoint: "mWristLeft", bodySlot: "hands" };
  if (/rhand|right.?hand|right.?glove|ring|sword|wand|bag|purse|clutch|phone/.test(lower)) {
    return { attachmentPoint: "mWristRight", bodySlot: "hands" };
  }
  if (/shoe|boot|heel|sneaker|sandal|sock|foot|feet/.test(lower)) return { attachmentPoint: "mFootLeft", bodySlot: "feet" };
  if (/skirt|pant|trouser|jeans|short|legging|bikini.?bottom|belt|tail/.test(lower)) {
    return { attachmentPoint: "mPelvis", bodySlot: "lower-body" };
  }
  if (/dress|gown|jumpsuit|bodysuit|swimsuit|outfit|suit|romper/.test(lower)) {
    return { attachmentPoint: "mPelvis", bodySlot: "full-body" };
  }
  if (/shirt|top|blouse|jacket|coat|hoodie|sweater|vest|bra|wing|cape|backpack/.test(lower)) {
    return { attachmentPoint: "mChest", bodySlot: "upper-body" };
  }
  return { attachmentPoint: "mChest", bodySlot: "accessory" };
}

export function inferWearableAttachment(
  weightedBoneNames: string[],
  weightTotalsByBone: Record<string, number> = {},
  fileNameHint = "",
): { attachmentPoint: SlAttachmentPoint; attachmentLabel: string; bodySlot: WearableBodySlot; primaryBoneName: string | null } {
  if (weightedBoneNames.length === 0) {
    const inferred = inferFromFileName(fileNameHint);
    return {
      attachmentPoint: inferred.attachmentPoint,
      attachmentLabel: ATTACHMENT_LABELS[inferred.attachmentPoint],
      bodySlot: inferred.bodySlot,
      primaryBoneName: null,
    };
  }

  let primaryBoneName: string | null = null;
  let maxWeight = -1;
  let headW = 0;
  let upperW = 0;
  let lowerW = 0;
  let leftHandW = 0;
  let rightHandW = 0;
  let leftFootW = 0;
  let rightFootW = 0;
  let totalW = 0;

  for (const boneName of weightedBoneNames) {
    const w = weightTotalsByBone[boneName] ?? 1;
    totalW += w;
    if (w > maxWeight) {
      maxWeight = w;
      primaryBoneName = boneName;
    }
    const point = normalizeToAttachmentPoint(resolveSlBoneNameForWearableBone(boneName));
    if (!point) continue;
    if (point === "mHead" || point === "mNeck") headW += w;
    else if (point === "mWristLeft") leftHandW += w;
    else if (point === "mWristRight") rightHandW += w;
    else if (point === "mFootLeft" || point === "mAnkleLeft") leftFootW += w;
    else if (point === "mFootRight" || point === "mAnkleRight") rightFootW += w;
    else if (point === "mChest" || point === "mTorso" || point === "mCollarLeft" || point === "mCollarRight" || point === "mShoulderLeft" || point === "mShoulderRight" || point === "mElbowLeft" || point === "mElbowRight") {
      upperW += w;
    } else if (point === "mPelvis" || point === "mHipLeft" || point === "mHipRight" || point === "mKneeLeft" || point === "mKneeRight") {
      lowerW += w;
    }
  }

  const safeTotal = totalW || 1;
  let attachmentPoint: SlAttachmentPoint = "mChest";
  let bodySlot: WearableBodySlot = "unknown";

  if (headW / safeTotal >= 0.6) {
    attachmentPoint = "mHead";
    bodySlot = /hair|wig|ponytail|bangs|bun|髮|发/.test(fileNameHint.toLowerCase()) ? "hair" : "head";
  } else if ((leftHandW + rightHandW) / safeTotal >= 0.6) {
    attachmentPoint = leftHandW >= rightHandW ? "mWristLeft" : "mWristRight";
    bodySlot = "hands";
  } else if ((leftFootW + rightFootW) / safeTotal >= 0.6) {
    // Rigged pair of shoes stays bound on pelvis/both feet; single shoe attaches to dominant foot.
    const bothFeet = leftFootW > 0 && rightFootW > 0 && Math.min(leftFootW, rightFootW) / Math.max(leftFootW, rightFootW) > 0.35;
    attachmentPoint = bothFeet ? "mPelvis" : leftFootW >= rightFootW ? "mFootLeft" : "mFootRight";
    bodySlot = "feet";
  } else if (upperW / safeTotal >= 0.25 && lowerW / safeTotal >= 0.25) {
    attachmentPoint = "mPelvis";
    bodySlot = "full-body";
  } else if (upperW >= lowerW && upperW > 0) {
    attachmentPoint = "mChest";
    bodySlot = "upper-body";
  } else if (lowerW > 0) {
    attachmentPoint = "mPelvis";
    bodySlot = "lower-body";
  } else {
    const primarySl = normalizeToAttachmentPoint(primaryBoneName ? resolveSlBoneNameForWearableBone(primaryBoneName) : null);
    if (primarySl) {
      attachmentPoint = primarySl;
      bodySlot = "accessory";
    } else {
      const inferred = inferFromFileName(fileNameHint);
      attachmentPoint = inferred.attachmentPoint;
      bodySlot = inferred.bodySlot;
    }
  }

  return {
    attachmentPoint,
    attachmentLabel: ATTACHMENT_LABELS[attachmentPoint],
    bodySlot,
    primaryBoneName,
  };
}

function profileForNames(names: string[]): WearableRigProfile {
  const normalized = names.map(normalizeBoneName);
  const has = (name: string) => normalized.includes(normalizeBoneName(name));
  const slHits = names.filter(isSlBentoBoneName).length;
  const hasExplicitSlJoint = names.some((name) => /(?:^|[_:])m[A-Z][A-Za-z0-9]+$/.test(name.trim()));
  const mhHits = Object.values(MAKEHUMAN_BONE_ALIASES).flat().filter(has).length;
  const mixamoHits = ["mixamorigHips", "mixamorigSpine", "mixamorigLeftArm", "mixamorigRightArm"].filter(has).length;
  const vrmHits = names.filter((name) => /^J_Bip_/i.test(name)).length;
  // Small hair/footwear rigs may contain only two or three SL joints. An
  // explicit m* Bento joint plus another recognized joint is sufficient;
  // generic aliases such as "hip" alone must not claim an SL rig.
  if ((slHits >= 2 && hasExplicitSlJoint) || slHits >= 4) return "sl-bento";
  if (vrmHits >= 4) return "vrm-humanoid";
  if (mixamoHits >= 2) return "mixamo";
  if (mhHits >= 4) return "makehuman";
  return "unknown";
}

function disposeScene(scene: THREE.Object3D): void {
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material?.dispose();
  });
}

export function analyzeWearableBoneNames(
  boneNames: string[],
  weightedBoneNames: string[] = boneNames,
  skinnedMeshCount = 1,
  weightTotalsByBone: Record<string, number> = {},
  fileNameHint = "",
): RiggedWearableReport {
  const canonical = new Set<CanonicalBoneId>();
  for (const name of boneNames) {
    const id = canonicalForBone(name);
    if (id) {
      canonical.add(id);
    }
  }
  const isMapped = (name: string) => canonicalForBone(name) !== null || isSlBentoBoneName(name);
  const mappedWeighted = weightedBoneNames.filter(isMapped);
  const missing = weightedBoneNames.filter((name) => !isMapped(name));
  const profile = profileForNames(boneNames);
  const coverage = weightedBoneNames.length ? mappedWeighted.length / weightedBoneNames.length : 0;
  const isRigged = skinnedMeshCount > 0 && boneNames.length > 0;
  const attachment = inferWearableAttachment(weightedBoneNames, weightTotalsByBone, fileNameHint);
  const match: WearableRigMatch = !isRigged
    ? "not-rigged"
    : profile === "sl-bento" && coverage >= 0.9
      ? "direct"
      : coverage >= 0.75 && canonical.size >= 8
        ? "retargetable"
        : "manual-review";
  const recommendation = match === "direct"
    ? `检测到 SL Bento 骨架，自动识别挂载点：${attachment.attachmentLabel}。保留原蒙皮权重，可直接绑定到 Imago SL Bento Avatar。`
    : match === "retargetable"
      ? `检测到可识别的人形骨架，自动识别挂载点：${attachment.attachmentLabel}。上传时保留原权重并通过骨骼别名映射到目标 Avatar。`
      : match === "not-rigged"
        ? `未检测到 Rigged 骨架，将作为刚性附件自动挂载到：${attachment.attachmentLabel}。`
        : `骨骼映射覆盖不足，但已识别建议挂载点：${attachment.attachmentLabel}；请检查缺失骨骼或提供目标骨架。`;
  return {
    rigProfile: profile,
    match,
    isRigged,
    attachmentPoint: attachment.attachmentPoint,
    attachmentLabel: attachment.attachmentLabel,
    bodySlot: attachment.bodySlot,
    primaryBoneName: attachment.primaryBoneName,
    skinnedMeshCount,
    sourceBoneCount: boneNames.length,
    recognizedBoneCount: canonical.size,
    weightedBoneCount: weightedBoneNames.length,
    mappedWeightedBoneCount: mappedWeighted.length,
    missingWeightedBones: [...new Set(missing)],
    canonicalBones: [...canonical],
    boneNames,
    recommendation,
  };
}

const SL_COLLISION_VOLUME_TO_MBONE: Record<string, SlAttachmentPoint> = {
  PELVIS: "mPelvis",
  BELLY: "mTorso",
  LOWER_BACK: "mTorso",
  CHEST: "mChest",
  UPPER_BACK: "mChest",
  NECK: "mNeck",
  HEAD: "mHead",
  L_CLAVICLE: "mCollarLeft",
  R_CLAVICLE: "mCollarRight",
  L_UPPER_ARM: "mShoulderLeft",
  R_UPPER_ARM: "mShoulderRight",
  L_LOWER_ARM: "mElbowLeft",
  R_LOWER_ARM: "mElbowRight",
  L_HAND: "mWristLeft",
  R_HAND: "mWristRight",
  L_UPPER_LEG: "mHipLeft",
  R_UPPER_LEG: "mHipRight",
  L_LOWER_LEG: "mKneeLeft",
  R_LOWER_LEG: "mKneeRight",
  L_FOOT: "mFootLeft",
  R_FOOT: "mFootRight",
};

function buildMannequinBoneMap(targetRoot: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = indexSlBentoBones(targetRoot);
  const weightedBySlBone = new Map<string, THREE.Bone>();
  targetRoot.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    const indices = mesh.geometry.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
    const weights = mesh.geometry.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
    if (!indices || !weights) return;
    for (let vertex = 0; vertex < Math.min(indices.count, weights.count); vertex += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        if (weights.getComponent(vertex, channel) <= 1e-6) continue;
        const bone = mesh.skeleton.bones[Math.round(indices.getComponent(vertex, channel))];
        if (!bone) continue;
        const slName = SL_COLLISION_VOLUME_TO_MBONE[bone.name] ?? resolveSlBoneNameForWearableBone(bone.name);
        if (!slName) continue;
        const existing = weightedBySlBone.get(slName);
        // Match avatar animation retargeting: prefer the canonical m* joint when
        // it is weighted; otherwise use the weighted legacy SL alias (e.g. PELVIS).
        if (!existing || bone.name === slName) weightedBySlBone.set(slName, bone);
      }
    }
  });
  for (const [slName, bone] of weightedBySlBone) map.set(slName, bone);
  targetRoot.traverse((node) => {
    const mapped = SL_COLLISION_VOLUME_TO_MBONE[node.name];
    if (mapped && !map.has(mapped)) map.set(mapped, node);
  });
  return map;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function computeRigAlignmentMatrix(
  origBones: THREE.Bone[],
  origInverses: THREE.Matrix4[],
  targetBoneMap: Map<string, THREE.Object3D>,
  targetInverseByBone: Map<THREE.Object3D, THREE.Matrix4>,
): THREE.Matrix4 {
  const pairRest = new Map<string, { pg: THREE.Vector3; pt: THREE.Vector3 }>();
  let firstPair: { pg: THREE.Vector3; pt: THREE.Vector3 } | null = null;

  for (let i = 0; i < origBones.length; i++) {
    const slName = resolveSlBoneNameForWearableBone(origBones[i].name);
    if (!slName) continue;
    const targetObj = targetBoneMap.get(slName);
    if (!targetObj) continue;
    const targetInv = targetInverseByBone.get(targetObj);
    if (!targetInv) continue;

    const origRest = origInverses[i].clone().invert();
    const targetRest = targetInv.clone().invert();
    const pg = new THREE.Vector3().setFromMatrixPosition(origRest);
    const pt = new THREE.Vector3().setFromMatrixPosition(targetRest);
    if (!pairRest.has(slName)) {
      pairRest.set(slName, { pg, pt });
    }
    if (!firstPair) {
      firstPair = { pg, pt };
    }
  }

  if (!firstPair) return new THREE.Matrix4().identity();

  const lrCandidates: Array<[string, string]> = [
    ["mShoulderLeft", "mShoulderRight"],
    ["mCollarLeft", "mCollarRight"],
    ["mHipLeft", "mHipRight"],
  ];
  let rotY = 0;
  for (const [leftName, rightName] of lrCandidates) {
    const left = pairRest.get(leftName);
    const right = pairRest.get(rightName);
    if (!left || !right) continue;
    const vg = left.pg.clone().sub(right.pg);
    vg.y = 0;
    const vt = left.pt.clone().sub(right.pt);
    vt.y = 0;
    if (vg.lengthSq() < 1e-6 || vt.lengthSq() < 1e-6) continue;
    // Rotate vg around Y by rawYaw so it aligns with vt:
    // For R_y(θ): angle = atan2(vt.x, vt.z) - atan2(vg.x, vg.z)
    let rawYaw = Math.atan2(vt.x, vt.z) - Math.atan2(vg.x, vg.z);
    while (rawYaw > Math.PI) rawYaw -= 2 * Math.PI;
    while (rawYaw < -Math.PI) rawYaw += 2 * Math.PI;
    if (vg.clone().applyAxisAngle(Y_AXIS, rawYaw).dot(vt) < 0) {
      rawYaw = -rawYaw;
    }
    const snapped = Math.round(rawYaw / (Math.PI / 2)) * (Math.PI / 2);
    rotY = Math.abs(rawYaw - snapped) <= 0.35 ? snapped : 0;
    break;
  }

  const anchor =
    pairRest.get("mPelvis") ??
    pairRest.get("mTorso") ??
    pairRest.get("mChest") ??
    firstPair;
  const pgRot = anchor.pg.clone().applyAxisAngle(Y_AXIS, rotY);
  const delta = anchor.pt.clone().sub(pgRot);

  return new THREE.Matrix4()
    .makeTranslation(delta.x, delta.y, delta.z)
    .multiply(new THREE.Matrix4().makeRotationY(rotY));
}

/**
 * Automatically attaches an uploaded wearable (rigged clothing or rigid accessory)
 * to an SL Bento avatar root:
 * - If rigged (SkinnedMesh present): rebinds each SkinnedMesh's skeleton to matching
 *   canonical SL Bento / Collision Volume bones on `targetRoot`, aligning garment rest
 *   pose to the target mannequin's bind pose so clothing follows posed limbs cleanly.
 * - If non-rigged: parents `wearableRoot` directly under the inferred SL attachment bone.
 */
export function attachWearableToSlAvatar(
  wearableRoot: THREE.Object3D,
  targetRoot: THREE.Object3D,
  report?: Pick<RiggedWearableReport, "attachmentPoint" | "isRigged">,
): AttachWearableResult {
  const slBoneMap = buildMannequinBoneMap(targetRoot);
  const targetInverseByBone = new Map<THREE.Object3D, THREE.Matrix4>();
  targetRoot.traverse((node) => {
    const tm = node as THREE.SkinnedMesh;
    if (!tm.isSkinnedMesh || !tm.skeleton) return;
    for (let j = 0; j < tm.skeleton.bones.length; j++) {
      const b = tm.skeleton.bones[j];
      const inv = tm.skeleton.boneInverses[j];
      if (b && inv && !targetInverseByBone.has(b)) {
        targetInverseByBone.set(b, inv.clone());
      }
    }
  });

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  wearableRoot.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.skeleton) skinnedMeshes.push(mesh);
  });

  const targetPoint: SlAttachmentPoint = report?.attachmentPoint ?? "mChest";
  const shouldUseRig = (report?.isRigged ?? skinnedMeshes.length > 0) && skinnedMeshes.length > 0;

  if (shouldUseRig) {
    let reboundBoneCount = 0;
    let totalBoneCount = 0;
    const unmapped = new Set<string>();
    const hasTargetInverses = targetInverseByBone.size > 0;

    for (const mesh of skinnedMeshes) {
      const origBones = mesh.skeleton.bones;
      const origInverses = mesh.skeleton.boneInverses.map((m) => m.clone());
      const alignMatrix = hasTargetInverses
        ? computeRigAlignmentMatrix(origBones, origInverses, slBoneMap, targetInverseByBone)
        : null;
      const mappedBones: THREE.Bone[] = [];
      const newInverses: THREE.Matrix4[] = [];

      for (let i = 0; i < origBones.length; i++) {
        const bone = origBones[i];
        totalBoneCount += 1;
        const slName = resolveSlBoneNameForWearableBone(bone.name);
        const targetObj = slName ? slBoneMap.get(slName) : undefined;
        if (targetObj && (targetObj as THREE.Bone).isBone) {
          mappedBones.push(targetObj as THREE.Bone);
          const targetInv = hasTargetInverses ? targetInverseByBone.get(targetObj) : undefined;
          if (targetInv && alignMatrix) {
            newInverses.push(targetInv.clone().multiply(alignMatrix));
          } else {
            newInverses.push(origInverses[i]);
          }
          reboundBoneCount += 1;
        } else {
          mappedBones.push(bone);
          newInverses.push(origInverses[i]);
          unmapped.add(bone.name);
        }
      }

      const newSkeleton = new THREE.Skeleton(mappedBones, newInverses);
      mesh.bind(newSkeleton, mesh.bindMatrix.clone());
    }

    if (hasTargetInverses) {
      wearableRoot.position.set(0, 0, 0);
      wearableRoot.rotation.set(0, 0, 0);
      wearableRoot.scale.set(1, 1, 1);
    }
    targetRoot.add(wearableRoot);
    return {
      mode: "rigged",
      attachmentPoint: targetPoint,
      attachmentBoneName: slBoneMap.get(targetPoint)?.name ?? targetPoint,
      skinnedMeshCount: skinnedMeshes.length,
      reboundBoneCount,
      totalBoneCount,
      unmappedBones: [...unmapped],
    };
  }

  const attachBone = slBoneMap.get(targetPoint) ?? targetRoot;
  attachBone.updateMatrixWorld(true);
  if (wearableRoot.parent) {
    wearableRoot.updateMatrixWorld(true);
    attachBone.attach(wearableRoot);
  } else {
    attachBone.add(wearableRoot);
  }
  return {
    mode: "attached",
    attachmentPoint: targetPoint,
    attachmentBoneName: attachBone.name || targetPoint,
    skinnedMeshCount: 0,
    reboundBoneCount: 0,
    totalBoneCount: 0,
    unmappedBones: [],
  };
}

export function inspectWearableObject3D(
  root: THREE.Object3D,
  fileNameHint = "",
): RiggedWearableReport {
  const boneNames: string[] = [];
  const weightedNames = new Set<string>();
  const weightTotalsByBone: Record<string, number> = {};
  let skinnedMeshCount = 0;
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    skinnedMeshCount += 1;
    for (const bone of mesh.skeleton.bones) {
      if (!boneNames.includes(bone.name)) boneNames.push(bone.name);
    }
    const indices = mesh.geometry.getAttribute("skinIndex");
    const weights = mesh.geometry.getAttribute("skinWeight");
    if (!indices || !weights) return;
    for (let vertex = 0; vertex < weights.count; vertex += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        const w = weights.getComponent(vertex, channel);
        if (w > 0) {
          const index = indices.getComponent(vertex, channel);
          const name = mesh.skeleton.bones[index]?.name;
          if (name) {
            weightedNames.add(name);
            weightTotalsByBone[name] = (weightTotalsByBone[name] ?? 0) + w;
          }
        }
      }
    }
  });
  return analyzeWearableBoneNames(boneNames, [...weightedNames], skinnedMeshCount, weightTotalsByBone, fileNameHint);
}

export async function inspectRiggedWearable(file: File): Promise<RiggedWearableReport> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "glb" && extension !== "gltf" && extension !== "vrm") {
    return analyzeWearableBoneNames([], [], 0, {}, file.name);
  }
  const loader = new GLTFLoader();
  const buffer = await file.arrayBuffer();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buffer, "", (result) => resolve(result), reject);
  });
  try {
    return inspectWearableObject3D(gltf.scene, file.name);
  } finally {
    disposeScene(gltf.scene);
  }
}
