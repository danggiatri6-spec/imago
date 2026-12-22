import { describe, expect, it } from "vitest";
import {
  createAvatarDefaultMachineState,
  pickNextStandVariant,
  resolveDefaultAnimationFile,
  SL_DEFAULT_STATE_PRIORITY,
  stepAvatarDefaultStateMachine,
  type AvatarDefaultInput,
} from "./avatarDefaultStateMachine";

function baseInput(overrides: Partial<AvatarDefaultInput> = {}): AvatarDefaultInput {
  return {
    isFlying: false,
    isGrounded: true,
    isSitting: false,
    isTalking: false,
    horizontalSpeed: 0,
    verticalSpeed: 0,
    turningDirection: 0,
    nowMs: 0,
    ...overrides,
  };
}

describe("Avatar default behavior state machine (SL baseline)", () => {
  it("rotates randomly across stand-1..stand-4 in Idle without immediate repeat", () => {
    let state = createAvatarDefaultMachineState(0);
    expect(state.activeState).toBe("stand-1");

    // Before interval elapses, stays on stand-1
    state = stepAvatarDefaultStateMachine(state, baseInput({ nowMs: 5_000 }), {
      standRotationIntervalMs: 10_000,
      randomFn: () => 0.1,
    });
    expect(state.activeState).toBe("stand-1");

    // After interval elapses, switches to a different stand variant
    state = stepAvatarDefaultStateMachine(state, baseInput({ nowMs: 10_000 }), {
      standRotationIntervalMs: 10_000,
      randomFn: () => 0.0,
    });
    expect(state.activeState).toBe("stand-2");
    expect(pickNextStandVariant("stand-2", () => 0.99)).toBe("stand-4");
  });

  it("handles FlySlow, Fly, Hover, Hover Up, and Hover Down transitions", () => {
    const start = createAvatarDefaultMachineState(0);

    const flySlow = stepAvatarDefaultStateMachine(
      start,
      baseInput({ isFlying: true, isGrounded: false, horizontalSpeed: 1.5 }),
    );
    expect(flySlow.activeState).toBe("fly-slow");

    const flyFast = stepAvatarDefaultStateMachine(
      flySlow,
      baseInput({ isFlying: true, isGrounded: false, horizontalSpeed: 5.0 }),
    );
    expect(flyFast.activeState).toBe("fly");

    const hoverUp = stepAvatarDefaultStateMachine(
      flyFast,
      baseInput({ isFlying: true, isGrounded: false, verticalSpeed: 1.2 }),
    );
    expect(hoverUp.activeState).toBe("hover-up");

    const hoverDown = stepAvatarDefaultStateMachine(
      hoverUp,
      baseInput({ isFlying: true, isGrounded: false, verticalSpeed: -1.1 }),
    );
    expect(hoverDown.activeState).toBe("hover-down");

    const hoverStill = stepAvatarDefaultStateMachine(
      hoverDown,
      baseInput({ isFlying: true, isGrounded: false, horizontalSpeed: 0, verticalSpeed: 0 }),
    );
    expect(hoverStill.activeState).toBe("hover");
  });

  it("plays Land or Soft Land on touchdown and auto-returns to Idle", () => {
    const start = createAvatarDefaultMachineState(0);

    const softLand = stepAvatarDefaultStateMachine(
      start,
      baseInput({ isGrounded: true, justLandedImpactSpeed: 2.0, nowMs: 1_000 }),
    );
    expect(softLand.activeState).toBe("soft-land");

    const afterSoftLand = stepAvatarDefaultStateMachine(
      softLand,
      baseInput({ isGrounded: true, nowMs: 2_000 }),
    );
    expect(afterSoftLand.activeState).toBe("stand-1");

    const hardLand = stepAvatarDefaultStateMachine(
      afterSoftLand,
      baseInput({ isGrounded: true, justLandedImpactSpeed: 6.2, nowMs: 3_000 }),
    );
    expect(hardLand.activeState).toBe("land");
  });

  it("enforces SL priorities: Sit (4) > Walk (3) > Talk (2) > Turn (1) > Stand (0)", () => {
    expect(SL_DEFAULT_STATE_PRIORITY.sit).toBeGreaterThan(SL_DEFAULT_STATE_PRIORITY.walk);
    expect(SL_DEFAULT_STATE_PRIORITY.walk).toBeGreaterThan(SL_DEFAULT_STATE_PRIORITY.talk);
    expect(SL_DEFAULT_STATE_PRIORITY.talk).toBeGreaterThan(SL_DEFAULT_STATE_PRIORITY["turn-left"]);
    expect(SL_DEFAULT_STATE_PRIORITY["turn-left"]).toBeGreaterThan(SL_DEFAULT_STATE_PRIORITY["stand-1"]);

    const start = createAvatarDefaultMachineState(0);

    // Sit overrides Walk, Talk, Turn, and is not interrupted by Idle rotation
    const sitting = stepAvatarDefaultStateMachine(
      start,
      baseInput({ isSitting: true, isTalking: true, horizontalSpeed: 3.0, turningDirection: 1, nowMs: 60_000 }),
    );
    expect(sitting.activeState).toBe("sit");

    // Talk overrides Turn and Idle rotation
    const talking = stepAvatarDefaultStateMachine(
      start,
      baseInput({ isTalking: true, turningDirection: -1, nowMs: 60_000 }),
    );
    expect(talking.activeState).toBe("talk");

    // Turn overrides Idle
    const turningLeft = stepAvatarDefaultStateMachine(start, baseInput({ turningDirection: -1 }));
    expect(turningLeft.activeState).toBe("turn-left");
  });

  it("falls back safely to avatar_stand.bvh when an animation asset is missing", () => {
    const partialAssets = new Set<string>(["stand"]);
    const start = createAvatarDefaultMachineState(0);
    const next = stepAvatarDefaultStateMachine(
      start,
      baseInput({ isTalking: true, nowMs: 20_000 }),
      { availableAssetIds: partialAssets },
    );
    expect(next.activeState).toBe("stand");
    expect(resolveDefaultAnimationFile("fly-slow", partialAssets)).toBe("avatar_stand.bvh");
    expect(resolveDefaultAnimationFile("fly-slow")).toBe("avatar_flyslow.bvh");
  });
});
