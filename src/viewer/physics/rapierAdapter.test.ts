import { describe, expect, it } from "vitest";
import { RapierPhysicsAdapter } from "./rapierAdapter";

describe("RapierPhysicsAdapter (Rigid-Body, Gravity, Jump, Terrain & Colliders)", () => {
  it("applies gravity to falling bodies and lands cleanly on terrain heightfield", () => {
    const world = new RapierPhysicsAdapter({ x: 0, y: 4.0, z: 0 });
    for (let i = 0; i < 90; i++) {
      world.step({
        desiredMoveXZ: { x: 0, z: 0 },
        dtSeconds: 1 / 60,
        primitives: [],
        sampleGroundHeight: () => 0.5,
      });
    }
    const state = world.getState();
    expect(state.grounded).toBe(true);
    expect(state.position.y).toBeCloseTo(0.5, 2);
    expect(state.velocity.y).toBe(0);
  });

  it("supports jump impulse, dynamic cylinder collision sliding, and water buoyancy", () => {
    const world = new RapierPhysicsAdapter({ x: 0, y: 0, z: 0 });
    const afterJump = world.step({
      desiredMoveXZ: { x: 2.0, z: 0 },
      jumpRequested: true,
      dtSeconds: 1 / 60,
      primitives: [],
      dynamicColliders: [{ id: "pillar", shape: "cylinder", x: 0, z: 0, halfX: 0.8, halfZ: 0.8 }],
      sampleGroundHeight: () => 0,
    });
    expect(afterJump.grounded).toBe(false);
    expect(afterJump.position.y).toBeGreaterThan(0);
    expect(Math.hypot(afterJump.position.x, afterJump.position.z)).toBeGreaterThanOrEqual(1.34);

    // Deep water triggers swimming buoyancy state
    world.teleport(10, 0, 10);
    const swim = world.step({
      desiredMoveXZ: { x: 0, z: 0 },
      dtSeconds: 0.05,
      primitives: [],
      sampleGroundHeight: () => -3.0,
      waterLevelY: 0.0,
    });
    expect(swim.waterState).toBe("swimming");
  });
});
