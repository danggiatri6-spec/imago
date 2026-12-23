import type { SceneVector3 } from "../../types";
import type { AppearanceFocusZone } from "../avatar/SlShapeAndSkinEditor";

export interface AppearanceEditFocus {
  zone: AppearanceFocusZone;
  nonce: number;
  panelSide?: "left" | "right";
}

const APPEARANCE_FOCUS_SPECS: Record<AppearanceFocusZone, { targetY: number; distance: number; pitch: number }> = {
  full: { targetY: 1.12, distance: 2.75, pitch: 0.05 },
  body: { targetY: 1.15, distance: 2.4, pitch: 0.05 },
  head: { targetY: 1.58, distance: 1.15, pitch: 0.06 },
  eyes: { targetY: 1.6, distance: 0.82, pitch: 0.03 },
  ears: { targetY: 1.58, distance: 0.92, pitch: 0.03 },
  nose: { targetY: 1.56, distance: 0.78, pitch: 0.02 },
  mouth: { targetY: 1.52, distance: 0.78, pitch: 0.02 },
  chin: { targetY: 1.46, distance: 0.85, pitch: 0.02 },
  torso: { targetY: 1.22, distance: 1.75, pitch: 0.04 },
  legs: { targetY: 0.55, distance: 2.05, pitch: 0.02 },
  "skin-head": { targetY: 1.56, distance: 1.05, pitch: 0.04 },
  "skin-upper": { targetY: 1.25, distance: 1.6, pitch: 0.04 },
  "skin-lower": { targetY: 0.55, distance: 1.9, pitch: 0.02 },
};

/**
 * OpenSim / Firestorm style Edit Appearance camera framing: keeps the active body
 * region centred in the visible part of the viewport beside the docked floater.
 */
export function computeAppearanceEditFocusPose(
  avatarPos: SceneVector3,
  avatarYaw: number,
  zone: AppearanceFocusZone,
  panelSide: "left" | "right" = "left",
): { position: SceneVector3; target: SceneVector3 } {
  const spec = APPEARANCE_FOCUS_SPECS[zone] ?? APPEARANCE_FOCUS_SPECS.full;
  const angle = avatarYaw + Math.PI; // front of avatar
  const rightX = Math.cos(angle);
  const rightZ = -Math.sin(angle);
  const framingShift = panelSide === "left" ? -0.32 : 0.32;
  const horiz = spec.distance * Math.cos(spec.pitch);
  const target: SceneVector3 = {
    x: avatarPos.x + rightX * framingShift,
    y: avatarPos.y + spec.targetY,
    z: avatarPos.z + rightZ * framingShift,
  };
  return {
    position: {
      x: target.x + Math.sin(angle) * horiz,
      y: Math.max(avatarPos.y + 0.4, target.y + spec.distance * Math.sin(spec.pitch) + 0.02),
      z: target.z + Math.cos(angle) * horiz,
    },
    target,
  };
}

export type SlCameraMode = "follow" | "mouselook" | "alt-zoom" | "scripted" | "flycam";

export type FollowPreset = "rear" | "front" | "side" | "free";

export interface ScriptedCameraParams {
  id: string;
  label: string;
  position: SceneVector3;
  focus: SceneVector3;
  fov?: number;
  lerpSpeed?: number;
}

export const SCRIPTED_CAMERA_PRESETS: ScriptedCameraParams[] = [
  {
    id: "harbor-overlook",
    label: "海湾全景机位 (Harbor)",
    position: { x: 14, y: 8.5, z: 16 },
    focus: { x: 0, y: 1.2, z: 0 },
    fov: 48,
    lerpSpeed: 4.5,
  },
  {
    id: "avatar-portrait",
    label: "角色穿搭特写 (Portrait)",
    position: { x: 0.35, y: 1.48, z: 1.85 },
    focus: { x: 0, y: 1.38, z: 0 },
    fov: 38,
    lerpSpeed: 6.0,
  },
  {
    id: "ocean-skim",
    label: "低空贴海浪机位 (Ocean Skim)",
    position: { x: -16, y: 1.6, z: 18 },
    focus: { x: 4, y: 0.6, z: -6 },
    fov: 54,
    lerpSpeed: 3.5,
  },
  {
    id: "island-birdseye",
    label: "海岛高空俯瞰 (Bird's Eye)",
    position: { x: 0, y: 28, z: 24 },
    focus: { x: 0, y: 0, z: 0 },
    fov: 50,
    lerpSpeed: 4.0,
  },
];

export const MOUSELOOK_ZOOM_THRESHOLD = 0.72;
export const MAX_FLY_ALTITUDE_METERS = 4096;

export function clampFlyAltitude(altitude: number): number {
  if (!Number.isFinite(altitude)) return 0;
  return Math.max(0, Math.min(MAX_FLY_ALTITUDE_METERS, altitude));
}

export function computeFlyVerticalSpeed(currentHeight: number, sprinting = false): number {
  const base = 6.5 + Math.max(0, currentHeight) * 0.12;
  return Math.min(220, base * (sprinting ? 1.6 : 1));
}

/**
 * Computes the desired world-space camera position & look-at target for SL Follow View
 * across Rear, Front, and Side presets relative to the avatar's position and yaw.
 */
export function computeFollowCameraPose(
  avatarPos: SceneVector3,
  avatarYaw: number,
  preset: FollowPreset,
  distance: number,
  pitchOffset = 0,
): { position: SceneVector3; target: SceneVector3 } {
  const clampedDist = Math.max(0.55, Math.min(40, distance));
  const eyeHeight = 1.66;
  const target: SceneVector3 = {
    x: avatarPos.x,
    y: avatarPos.y + eyeHeight,
    z: avatarPos.z,
  };

  // Avatar forward is (-sin(yaw), 0, -cos(yaw)); behind is (+sin(yaw), 0, +cos(yaw))
  let angleOffset = 0; // Rear or Free base
  if (preset === "front") {
    angleOffset = Math.PI;
  } else if (preset === "side") {
    angleOffset = Math.PI * 0.5;
  }

  const camAngle = avatarYaw + angleOffset;
  const horizDist = clampedDist * Math.cos(pitchOffset);
  const vertOffset = Math.sin(pitchOffset) * clampedDist + 0.32;

  return {
    position: {
      x: target.x + Math.sin(camAngle) * horizDist,
      y: Math.max(avatarPos.y + 0.45, target.y + vertOffset),
      z: target.z + Math.cos(camAngle) * horizDist,
    },
    target,
  };
}

export function getSlCameraModeLabel(mode: SlCameraMode, followPreset: FollowPreset): string {
  switch (mode) {
    case "follow":
      return followPreset === "free"
        ? "自由视角 (Free)"
        : followPreset === "front"
          ? "强制跟随 · 正视 (Front)"
          : followPreset === "side"
            ? "强制跟随 · 侧视 (Side)"
            : "强制跟随 · 后视 (Rear)";
    case "mouselook":
      return "第一人称 (Mouselook)";
    case "alt-zoom":
      return "自由焦点 (Alt-Zoom)";
    case "scripted":
      return "脚本机位 (Scripted)";
    case "flycam":
      return "自由飞拍 (Flycam)";
  }
}

/**
 * Computes an intimate over-the-shoulder / face-to-face camera pose focused on
 * the conversation partner's face (y + 1.48m) while chatting.
 */
export function computeChatFaceFocusPose(
  partnerPos: SceneVector3,
  playerPos: SceneVector3,
  distance = 1.45,
): { position: SceneVector3; target: SceneVector3 } {
  const faceY = partnerPos.y + 1.48;
  const target: SceneVector3 = {
    x: partnerPos.x,
    y: faceY,
    z: partnerPos.z,
  };

  let dx = playerPos.x - partnerPos.x;
  let dz = playerPos.z - partnerPos.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) {
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  // Slight right-hand lateral offset for natural conversational framing
  const rightX = -dz;
  const rightZ = dx;
  const clampedDist = Math.max(0.95, Math.min(2.6, distance));

  return {
    position: {
      x: partnerPos.x + dx * clampedDist + rightX * 0.28,
      y: faceY + 0.04,
      z: partnerPos.z + dz * clampedDist + rightZ * 0.28,
    },
    target,
  };
}

/**
 * Asymmetric Spring-Arm smoothing:
 * - Pulls in rapidly when an obstacle blocks the camera-to-avatar line of sight
 * - Springs back smoothly when the obstacle clears to prevent corner jitter
 */
export function stepSpringArmDistance(
  currentDist: number,
  targetDist: number,
  dt: number,
  reducedMotion = false,
): number {
  const safeTarget = Math.max(0.55, targetDist);
  if (reducedMotion || dt <= 0) return safeTarget;
  const speed = safeTarget < currentDist ? 22 : 5.5;
  const alpha = 1 - Math.exp(-speed * Math.min(dt, 0.1));
  return currentDist + (safeTarget - currentDist) * alpha;
}
