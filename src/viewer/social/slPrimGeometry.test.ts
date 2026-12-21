import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildParametricPrimGeometry } from "./slPrimGeometry";

function bounds(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

describe("buildParametricPrimGeometry", () => {
  it("builds all supported primitive presets with finite vertices", () => {
    const shapes = [
      "box", "cylinder", "sphere", "torus", "cone", "prism",
      "pyramid", "tetrahedron", "hemi-sphere", "hemi-cylinder",
      "hemi-cone", "hemi-pyramid", "tube", "ring", "tree", "grass", "sculpt",
    ] as const;
    for (const shape of shapes) {
      const geometry = buildParametricPrimGeometry(shape);
      const positions = geometry.getAttribute("position");
      expect(positions.count).toBeGreaterThan(0);
      for (let i = 0; i < positions.count; i++) {
        expect(Number.isFinite(positions.getX(i))).toBe(true);
        expect(Number.isFinite(positions.getY(i))).toBe(true);
        expect(Number.isFinite(positions.getZ(i))).toBe(true);
      }
      geometry.dispose();
    }
  });

  it("preserves a neutral default shape without an unintended full twist", () => {
    const geometry = buildParametricPrimGeometry("box");
    const box = bounds(geometry);
    expect(box.min.x).toBeCloseTo(-0.5, 1);
    expect(box.max.x).toBeCloseTo(0.5, 1);
    expect(box.min.y).toBeCloseTo(-0.5, 1);
    expect(box.max.y).toBeCloseTo(0.5, 1);
    geometry.dispose();
  });

  it("applies taper to the vertical profile", () => {
    const geometry = buildParametricPrimGeometry("cylinder", { taperX: -0.8, taperY: -0.8 });
    const box = bounds(geometry);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.5);
    expect(box.max.y - box.min.y).toBeCloseTo(1, 1);
    geometry.dispose();
  });

  it("applies hollow profile geometry", () => {
    const solid = buildParametricPrimGeometry("box");
    const hollow = buildParametricPrimGeometry("box", { hollow: 40, hollowShape: "circle" });
    expect(hollow.getAttribute("position").count).not.toBe(solid.getAttribute("position").count);
    expect(bounds(hollow).max.x - bounds(hollow).min.x).toBeCloseTo(1, 1);
    solid.dispose();
    hollow.dispose();
  });

  it("preserves native prim face material groups through deformation", () => {
    const geometry = buildParametricPrimGeometry("box");
    const materialIndices = new Set(geometry.groups.map((group) => group.materialIndex));
    expect(materialIndices.size).toBe(6);
    expect([...materialIndices].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(geometry.groups.every((group) => group.count > 0 && group.count % 3 === 0)).toBe(true);
    geometry.dispose();
  });

  it("splits single-material sphere surfaces into selectable regions", () => {
    const geometry = buildParametricPrimGeometry("sphere");
    const materialIndices = new Set(geometry.groups.map((group) => group.materialIndex));
    expect(materialIndices.size).toBeGreaterThan(1);
    expect([...materialIndices].every((index) => index >= 0 && index < 6)).toBe(true);
    geometry.dispose();
  });

  it("preserves UVs after parametric deformation", () => {
    const geometry = buildParametricPrimGeometry("cylinder", { twistBegin: -30, twistEnd: 30 });
    expect(geometry.getAttribute("uv")).toBeDefined();
    expect(geometry.getAttribute("uv").count).toBe(geometry.getAttribute("position").count);
    geometry.dispose();
  });
});
