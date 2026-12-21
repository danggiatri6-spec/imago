import type { AvatarGesturePreset } from "../../../types";

/**
 * Second Life-style default avatar motion arbitration.
 *
 * SL animation priority is evaluated per joint, not as one global avatar-state
 * winner. This module keeps that rule separate from the renderer so locomotion,
 * sitting, speech and flight layers can be resolved deterministically.
 */
export type SlDefaultMotionState =
  | "stand"
  | "walk"
  | "run"
  | "turn-left"
  | "turn-right"
  | "sit"
  | "talk"
  | "fly-slow"
  | "hover-up"
  | "hover-down"
  | "land"
  | "soft-land";

export type SlAnimationPriority = 0 | 1 | 2 | 3 | 4;

/**
 * Default-motion priorities follow the SL 0–4 priority scale.
 * The resolver intentionally applies priority per joint, because a higher
 * priority animation only overrides the joints it actually animates.
 */
export const SL_DEFAULT_MOTION_PRIORITY: Record<SlDefaultMotionState, SlAnimationPriority> = {
  stand: 1,
  walk: 2,
  run: 2,
  "turn-left": 2,
  "turn-right": 2,
  sit: 3,
  talk: 2,
  "fly-slow": 2,
  "hover-up": 2,
  "hover-down": 2,
  land: 2,
  "soft-land": 2,
};

export interface SlMotionLayer<T = unknown> {
  id: string;
  priority: SlAnimationPriority;
  sequence: number;
  joints: readonly string[];
  payload: T;
}

export function resolveSlJointAnimationLayers<T>(
  layers: readonly SlMotionLayer<T>[],
): Map<string, SlMotionLayer<T>> {
  const winners = new Map<string, SlMotionLayer<T>>();
  for (const layer of layers) {
    for (const joint of layer.joints) {
      const current = winners.get(joint);
      if (
        !current ||
        layer.priority > current.priority ||
        (layer.priority === current.priority && layer.sequence > current.sequence)
      ) {
        winners.set(joint, layer);
      }
    }
  }
  return winners;
}

export type SlFlightPhase = "grounded" | "takeoff" | "ascending" | "hover" | "descending" | "landing";

export interface SlFlightSample {
  airborne: boolean;
  verticalVelocity: number;
  verticalDisplacement: number;
  horizontalSpeed: number;
  previousPhase: SlFlightPhase;
}

export function resolveSlFlightPhase(sample: SlFlightSample): SlFlightPhase {
  const { airborne, verticalVelocity, verticalDisplacement, previousPhase } = sample;
  if (!airborne) {
    if (previousPhase === "descending" || previousPhase === "ascending" || previousPhase === "takeoff") {
      return "landing";
    }
    return "grounded";
  }
  if (verticalVelocity > 0.35 || (previousPhase === "grounded" && verticalDisplacement > 0.08)) {
    return previousPhase === "grounded" ? "takeoff" : "ascending";
  }
  if (verticalVelocity < -0.35) return "descending";
  return "hover";
}

export function flightPhaseToDefaultMotion(phase: SlFlightPhase): SlDefaultMotionState | null {
  switch (phase) {
    case "takeoff":
    case "ascending":
      return "hover-up";
    case "hover":
      return "fly-slow";
    case "descending":
      return "hover-down";
    case "landing":
      return "soft-land";
    case "grounded":
      return null;
  }
}

/** Choose one of the four standard stand slots without immediately repeating. */
export function chooseNextStandIndex(
  currentIndex: number,
  random: () => number = Math.random,
): number {
  const next = Math.max(0, Math.min(3, Math.floor(random() * 4)));
  if (next !== currentIndex) return next;
  return (next + 1 + Math.floor(random() * 3)) % 4;
}

export function resolveDefaultMotionPriority(
  state: SlDefaultMotionState,
): SlAnimationPriority {
  return SL_DEFAULT_MOTION_PRIORITY[state];
}

/** State arbitration for the avatar's everyday default layer stack. */
export function resolveDefaultAvatarGesture(
  flight: SlDefaultMotionState | null,
  manual: AvatarGesturePreset,
  locomotion: SlDefaultMotionState,
): AvatarGesturePreset {
  if (flight) return flight === "stand" ? "idle" : flight;

  const manualIsDefault =
    manual === "idle" ||
    manual === "sit" ||
    manual === "talk" ||
    manual === "turn-left" ||
    manual === "turn-right";
  const manualState: SlDefaultMotionState | null =
    manual === "idle" ? "stand" : manualIsDefault ? manual as SlDefaultMotionState : null;
  const manualPriority = manualState ? resolveDefaultMotionPriority(manualState) : -1;
  const locomotionPriority = resolveDefaultMotionPriority(locomotion);

  // SL priority is evaluated per joint in the full animation system; at this
  // state-selection boundary, equal-priority manual defaults are newest.
  if (manualState && manualPriority >= locomotionPriority) return manual;
  if (locomotion !== "stand") return locomotion;
  return manual;
}
