import type { AvatarGesturePreset } from "../../../types";
import type { AvatarDefaultStateId } from "./avatarDefaultStateMachine";
import { getSlInternalAnimation } from "./slInternalAnimations";

export type SlAvatarAnimationProfileId = "female" | "male";

/**
 * Imago's baseline animation profiles intentionally reuse the same Second Life
 * internal animation assets. Gender profiles are selectors, not duplicated
 * asset libraries; administrators can introduce per-profile overrides later.
 */
const SL_BASE_STATE_ANIMATIONS: Readonly<Record<AvatarDefaultStateId, string>> = {
  "stand-1": "stand",
  "stand-2": "stand",
  "stand-3": "stand",
  "stand-4": "stand",
  stand: "stand",
  walk: "walk",
  fly: "fly",
  "fly-slow": "fly",
  hover: "hover",
  "hover-up": "hover",
  "hover-down": "hover",
  land: "stand",
  "soft-land": "stand",
  sit: "sit",
  "sit-ground": "sit",
  talk: "stand",
  "turn-left": "stand",
  "turn-right": "stand",
};

export const SL_DEFAULT_ANIMATION_PROFILES: Readonly<
  Record<SlAvatarAnimationProfileId, Readonly<Partial<Record<AvatarDefaultStateId, string>>>>
> = {
  female: {},
  male: {},
};

export function resolveSlAvatarAnimationProfileId(vrmUrl?: string | null): SlAvatarAnimationProfileId {
  const source = (vrmUrl ?? "").toLowerCase();
  if (source.includes("maxine") || source.includes("female") || source.includes("woman")) return "female";
  return "male";
}

/** Resolve a state to an existing bundled SL BVH-backed gesture. */
export function resolveSlDefaultGesture(
  profileId: SlAvatarAnimationProfileId,
  stateId: AvatarDefaultStateId,
  isSprinting = false,
): AvatarGesturePreset {
  const profileOverride = SL_DEFAULT_ANIMATION_PROFILES[profileId][stateId];
  const animationId = stateId === "walk" && isSprinting
    ? "run"
    : profileOverride ?? SL_BASE_STATE_ANIMATIONS[stateId];
  return getSlInternalAnimation(animationId)?.gesture ?? "idle";
}
