import { afterEach, describe, expect, it } from "vitest";
import {
  createCircleProfile,
  createRectangleProfile,
  pushPullProfile,
  snapSketchPoint,
  validateSketchProfile,
} from "./sketchModelingCore";

describe("sketchModelingCore", () => {
  let geometry: ReturnType<typeof pushPullProfile> | null = null;
  afterEach(() => {
    geometry?.dispose();
    geometry = null;
  });

  it("creates a rectangle profile with normalized corners", () => {
    const profile = createRectangleProfile("wall", { x: 4, z: 3 }, { x: -2, z: -1 });
    expect(profile.points).toEqual([
      { x: -2, z: -1 }, { x: 4, z: -1 }, { x: 4, z: 3 }, { x: -2, z: 3 },
    ]);
    expect(validateSketchProfile(profile.points).valid).toBe(true);
  });

  it("creates a bounded circle profile", () => {
    const profile = createCircleProfile("column", { x: 1, z: 2 }, 2, 12);
    expect(profile.points).toHaveLength(12);
    expect(profile.points[0]!.x).toBeCloseTo(3);
  });

  it("rejects self-intersecting and degenerate profiles", () => {
    expect(validateSketchProfile([
      { x: 0, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }, { x: 2, z: 0 },
    ]).valid).toBe(false);
    expect(validateSketchProfile([
      { x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 },
    ]).valid).toBe(false);
  });

  it("prefers a nearby vertex over grid snapping", () => {
    const result = snapSketchPoint({ x: 1.02, z: 1.01 }, {
      tolerance: 0.1, gridSize: 1, vertices: [{ x: 1, z: 1 }],
    });
    expect(result.kind).toBe("vertex");
    expect(result.point).toEqual({ x: 1, z: 1 });
  });

  it("push/pulls a closed profile into a bounded solid", () => {
    geometry = pushPullProfile(createRectangleProfile("slab", { x: 0, z: 0 }, { x: 4, z: 3 }), 2, 1);
    expect(geometry.getAttribute("position").count).toBe(8);
    expect(geometry.index?.count).toBe(36);
    expect(geometry.boundingBox?.min.y).toBe(1);
    expect(geometry.boundingBox?.max.y).toBe(3);
  });

  it("supports negative push/pull height", () => {
    geometry = pushPullProfile(createRectangleProfile("cutout", { x: 0, z: 0 }, { x: 1, z: 1 }), -2, 3);
    expect(geometry.boundingBox?.min.y).toBe(1);
    expect(geometry.boundingBox?.max.y).toBe(3);
  });
});
