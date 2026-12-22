import { SL_DEFAULT_ANIMATION_ASSETS, type SlDefaultAnimationAsset } from "./slDefaultAnimationAssets";

/**
 * Daily locomotion & default-behavior states strictly scoped to Second Life
 * built-in baseline behaviors (no dance, performance, or social gestures).
 */
export type AvatarDefaultStateId =
  | "stand-1"
  | "stand-2"
  | "stand-3"
  | "stand-4"
  | "stand"
  | "walk"
  | "fly"
  | "fly-slow"
  | "hover"
  | "hover-up"
  | "hover-down"
  | "land"
  | "soft-land"
  | "sit"
  | "sit-ground"
  | "talk"
  | "turn-left"
  | "turn-right";

export interface AvatarDefaultInput {
  isFlying: boolean;
  isGrounded: boolean;
  isSitting: boolean;
  sitOnGround?: boolean;
  isTalking: boolean;
  horizontalSpeed: number;
  verticalSpeed: number;
  turningDirection: -1 | 0 | 1;
  justLandedImpactSpeed?: number;
  nowMs: number;
}

export interface AvatarDefaultMachineState {
  activeState: AvatarDefaultStateId;
  activeStandVariant: "stand-1" | "stand-2" | "stand-3" | "stand-4";
  priority: number;
  lastStandRotationMs: number;
  landingUntilMs: number;
  landingVariant: "land" | "soft-land" | null;
}

/**
 * Second Life priority hierarchy for daily default behaviors:
 * Sit (4) > Walk (3) > Talk (2) > Turn (1) > Locomotion/Idle (0)
 */
export const SL_DEFAULT_STATE_PRIORITY: Readonly<Record<AvatarDefaultStateId, number>> = {
  sit: 4,
  "sit-ground": 4,
  walk: 3,
  talk: 2,
  "turn-left": 1,
  "turn-right": 1,
  land: 1,
  "soft-land": 1,
  fly: 0,
  "fly-slow": 0,
  hover: 0,
  "hover-up": 0,
  "hover-down": 0,
  stand: 0,
  "stand-1": 0,
  "stand-2": 0,
  "stand-3": 0,
  "stand-4": 0,
};

export const STAND_VARIANTS = ["stand-1", "stand-2", "stand-3", "stand-4"] as const;
export type StandVariantId = (typeof STAND_VARIANTS)[number];

const DEFAULT_STAND_ROTATION_MS = 12_000;
const HARD_LAND_DURATION_MS = 650;
const SOFT_LAND_DURATION_MS = 420;
const HARD_LAND_SPEED_THRESHOLD = 4.5;
const FLY_SLOW_MAX_SPEED = 2.6;
const HOVER_VERTICAL_THRESHOLD = 0.25;

const DEFAULT_ASSET_BY_ID: ReadonlyMap<string, SlDefaultAnimationAsset> = new Map(
  SL_DEFAULT_ANIMATION_ASSETS.map((asset) => [asset.id, asset]),
);

export function createAvatarDefaultMachineState(nowMs = 0): AvatarDefaultMachineState {
  return {
    activeState: "stand-1",
    activeStandVariant: "stand-1",
    priority: 0,
    lastStandRotationMs: nowMs,
    landingUntilMs: 0,
    landingVariant: null,
  };
}

export function pickNextStandVariant(
  current: StandVariantId,
  randomFn: () => number = Math.random,
): StandVariantId {
  const candidates = STAND_VARIANTS.filter((variant) => variant !== current);
  const clamped = Math.max(0, Math.min(0.999999, randomFn()));
  return candidates[Math.floor(clamped * candidates.length)] ?? "stand-1";
}

export function resolveDefaultAnimationFile(
  stateId: AvatarDefaultStateId,
  availableIds?: ReadonlySet<string>,
): string {
  const isAvailable = (id: string) => (availableIds ? availableIds.has(id) : true);

  if (isAvailable(stateId)) {
    const asset = DEFAULT_ASSET_BY_ID.get(stateId);
    if (asset) return asset.bvhFile;
    if (stateId === "stand") return "avatar_stand.bvh";
    if (stateId === "walk") return "avatar_walk.bvh";
    if (stateId === "fly") return "avatar_fly.bvh";
    if (stateId === "hover") return "avatar_hover.bvh";
    if (stateId === "sit") return "avatar_sit.bvh";
  }

  // Graceful fallback when a specific variant asset is missing: never throw.
  return "avatar_stand.bvh";
}

export function stepAvatarDefaultStateMachine(
  prev: AvatarDefaultMachineState,
  input: AvatarDefaultInput,
  options: {
    standRotationIntervalMs?: number;
    randomFn?: () => number;
    availableAssetIds?: ReadonlySet<string>;
  } = {},
): AvatarDefaultMachineState {
  const rotationIntervalMs = options.standRotationIntervalMs ?? DEFAULT_STAND_ROTATION_MS;
  const randomFn = options.randomFn ?? Math.random;
  const hasAsset = (id: AvatarDefaultStateId) =>
    options.availableAssetIds ? options.availableAssetIds.has(id) : true;

  const safeState = (preferred: AvatarDefaultStateId, fallback: AvatarDefaultStateId = "stand"): AvatarDefaultStateId =>
    hasAsset(preferred) ? preferred : fallback;

  // 1. Sit has highest SL priority (4) and is never interrupted by idle rotation.
  if (input.isSitting) {
    const sitState: AvatarDefaultStateId = input.sitOnGround ? safeState("sit-ground", "sit") : "sit";
    return {
      ...prev,
      activeState: sitState,
      priority: SL_DEFAULT_STATE_PRIORITY[sitState],
      landingUntilMs: 0,
      landingVariant: null,
    };
  }

  // 2. Flight & Hover states (FlySlow, Hover Up, Hover Down, Hover, Fly).
  if (input.isFlying || !input.isGrounded) {
    let flightState: AvatarDefaultStateId = "hover";
    if (input.verticalSpeed > HOVER_VERTICAL_THRESHOLD) {
      flightState = safeState("hover-up", "hover");
    } else if (input.verticalSpeed < -HOVER_VERTICAL_THRESHOLD) {
      flightState = safeState("hover-down", "hover");
    } else if (input.horizontalSpeed > FLY_SLOW_MAX_SPEED) {
      flightState = "fly";
    } else if (input.horizontalSpeed > 0.1) {
      flightState = safeState("fly-slow", "fly");
    }
    return {
      ...prev,
      activeState: flightState,
      priority: SL_DEFAULT_STATE_PRIORITY[flightState],
      landingUntilMs: 0,
      landingVariant: null,
    };
  }

  // 3. Touchdown transition: Land vs Soft Land (viewerAutoStop).
  let landingUntilMs = prev.landingUntilMs;
  let landingVariant = prev.landingVariant;
  if (input.justLandedImpactSpeed && input.justLandedImpactSpeed > 0) {
    const isHard = input.justLandedImpactSpeed >= HARD_LAND_SPEED_THRESHOLD;
    landingVariant = isHard ? "land" : "soft-land";
    landingUntilMs = input.nowMs + (isHard ? HARD_LAND_DURATION_MS : SOFT_LAND_DURATION_MS);
  }
  if (landingVariant && input.nowMs < landingUntilMs) {
    const resolvedLand = safeState(landingVariant, "stand");
    return {
      ...prev,
      activeState: resolvedLand,
      priority: SL_DEFAULT_STATE_PRIORITY[resolvedLand],
      landingUntilMs,
      landingVariant,
    };
  }

  // 4. Ground locomotion: Walk (priority 3) overrides Talk (2) and Turn (1).
  if (input.horizontalSpeed > 0.1) {
    return {
      ...prev,
      activeState: "walk",
      priority: SL_DEFAULT_STATE_PRIORITY.walk,
      landingUntilMs: 0,
      landingVariant: null,
    };
  }

  // 5. Talk (priority 2) overrides Turn (1) and Idle Stand (0).
  if (input.isTalking) {
    const talkState = safeState("talk", "stand");
    return {
      ...prev,
      activeState: talkState,
      priority: SL_DEFAULT_STATE_PRIORITY[talkState],
      landingUntilMs: 0,
      landingVariant: null,
    };
  }

  // 6. In-place Turn (priority 1) overrides Idle Stand (0).
  if (input.turningDirection !== 0) {
    const turnState: AvatarDefaultStateId =
      input.turningDirection < 0 ? safeState("turn-left", "stand") : safeState("turn-right", "stand");
    return {
      ...prev,
      activeState: turnState,
      priority: SL_DEFAULT_STATE_PRIORITY[turnState],
      landingUntilMs: 0,
      landingVariant: null,
    };
  }

  // 7. Idle: random rotation across stand-1 .. stand-4 without immediate repeat.
  let nextVariant = prev.activeStandVariant;
  let lastStandRotationMs = prev.lastStandRotationMs;
  if (input.nowMs - prev.lastStandRotationMs >= rotationIntervalMs) {
    nextVariant = pickNextStandVariant(prev.activeStandVariant, randomFn);
    lastStandRotationMs = input.nowMs;
  }
  const resolvedStand = safeState(nextVariant, "stand");
  return {
    activeState: resolvedStand,
    activeStandVariant: nextVariant,
    priority: SL_DEFAULT_STATE_PRIORITY[resolvedStand],
    lastStandRotationMs,
    landingUntilMs: 0,
    landingVariant: null,
  };
}
