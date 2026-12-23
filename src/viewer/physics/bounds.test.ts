import { describe, expect, it } from "vitest";
import {
  clampPlayerPosition,
  findNearestInteractivePrimitive,
  resolvePlayerMovement,
  resolveTerrainStep,
  computeWaterMovementModifier,
} from "./bounds";
import { EMPTY_WORLD_SCENE } from "../../features/discovery/emptyWorldManifest";
import type { ScenePrimitiveSpec } from "../../types";

const TEST_PRIMITIVES: ScenePrimitiveSpec[] = [{
  id: "test-block",
  type: "box",
  position: { x: 0, y: 1.5, z: 0 },
  scale: { x: 1.5, y: 3, z: 1.5 },
  color: "#ffffff",
  label: "Test block",
  interactionPrompt: "Inspect test block",
  interactionRadius: 4.5,
}];

describe("viewer bounds and collision adapter", () => {
  it("clamps player coordinates within full terrain world bounds and floor height", () => {
    const clamped = clampPlayerPosition({ x: 99, y: 12, z: -60 });
    expect(clamped).toEqual({ x: 46, y: 1.7, z: -46 });
  });

  it("allows climbing mountains well beyond 14m across the 96m SL terrain", () => {
    const resolved = resolvePlayerMovement(
      { x: 24, y: 1.7, z: -20 },
      { x: 26, y: 1.7, z: -22 },
      TEST_PRIMITIVES,
      EMPTY_WORLD_SCENE.bounds,
    );
    expect(resolved.x).toBe(26);
    expect(resolved.z).toBe(-22);
  });

  it("prevents walking through solid primitives via AABB sliding", () => {
    const resolved = resolvePlayerMovement(
      { x: 0, y: 1.7, z: 3 },
      { x: 0, y: 1.7, z: 0.2 },
      TEST_PRIMITIVES,
    );
    expect(resolved.z).toBeGreaterThanOrEqual(1.29);
  });

  it("detects nearest interactive primitive within radius", () => {
    const hit = findNearestInteractivePrimitive(
      { x: 0.5, y: 1.7, z: 2.2 },
      TEST_PRIMITIVES,
    );
    expect(hit?.id).toBe("test-block");

    const miss = findNearestInteractivePrimitive(
      { x: 14, y: 1.7, z: 14 },
      TEST_PRIMITIVES,
    );
    expect(miss).toBeNull();
  });
});

describe("Physics Collision Upgrades (OBB, Cylinder, Slope, Water Drag)", () => {
  it("resolves rotated OBB and cylinder dynamic colliders smoothly", () => {
    const outCyl = resolvePlayerMovement(
      { x: 0, y: 0, z: 0 },
      { x: 0.2, y: 0, z: 0 },
      [],
      undefined,
      [{ id: "table-1", shape: "cylinder", x: 0, z: 0, halfX: 0.8, halfZ: 0.8 }],
    );
    expect(Math.hypot(outCyl.x, outCyl.z)).toBeGreaterThanOrEqual(1.34);

    const outObb = resolvePlayerMovement(
      { x: 0, y: 0, z: 3 },
      { x: 0, y: 0, z: 0.2 },
      [],
      undefined,
      [{ id: "sofa-1", shape: "obb", x: 0, z: 0, halfX: 1.0, halfZ: 0.5, rotationY: Math.PI / 4 }],
    );
    expect(Math.hypot(outObb.x, outObb.z)).toBeGreaterThan(0.95);
  });

  it("blocks steep cliffs while allowing gentle steps and computes water drag/buoyancy", () => {
    const cliff = resolveTerrainStep(
      { x: 0, y: 0, z: 0 },
      { x: 0.2, z: 0 },
      (x) => (x > 0.1 ? 3.0 : 0),
    );
    expect(cliff.blockedBySlope).toBe(true);
    expect(cliff.x).toBe(0);

    const wade = computeWaterMovementModifier(-0.5, 0.0);
    expect(wade.state).toBe("wading");
    expect(wade.speedMultiplier).toBeLessThan(0.9);

    const swim = computeWaterMovementModifier(-2.0, 0.0);
    expect(swim.state).toBe("swimming");
    expect(swim.floatingY).toBeCloseTo(-0.95, 2);
  });
});
