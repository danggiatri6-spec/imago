import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildParametricPrimGeometry, buildSculptGridIndices } from "./slPrimGeometry";
import { SL_PRIM_CATALOG } from "./favoritesAndSearch";

function bounds(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

describe("buildSculptGridIndices", () => {
  it("keeps plane topology open on both axes", () => {
    const indices = buildSculptGridIndices(4, 3, "plane");
    expect(indices).toHaveLength((4 - 1) * (3 - 1) * 6);
    expect(Math.max(...indices)).toBe(11);
  });

  it("wraps longitude for sphere and cylinder topology", () => {
    const plane = buildSculptGridIndices(4, 3, "plane");
    const sphere = buildSculptGridIndices(4, 3, "sphere");
    expect(sphere).toHaveLength(4 * (3 - 1) * 6);
    expect(sphere.length).toBeGreaterThan(plane.length);
    expect(sphere).toContain(3);
    expect(sphere).toContain(0);
  });

  it("wraps both axes for torus topology", () => {
    const indices = buildSculptGridIndices(4, 3, "torus");
    expect(indices).toHaveLength(4 * 3 * 6);
    expect(indices.every((index) => index >= 0 && index < 12)).toBe(true);
  });
});

describe("buildParametricPrimGeometry", () => {
  it("does not expose legacy Tree and Grass placeholders as creatable Prim types", () => {
    const creatableShapes = SL_PRIM_CATALOG.map((entry) => entry.shape);
    expect(creatableShapes).not.toContain("tree");
    expect(creatableShapes).not.toContain("grass");
  });

  it("builds all supported and legacy compatibility shapes with finite vertices", () => {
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

  it("interpolates path-cut boundaries instead of dropping crossing triangles", () => {
    const geometry = buildParametricPrimGeometry("box", { pathCutBegin: 0.25, pathCutEnd: 0.75 });
    const box = bounds(geometry);
    expect(box.min.y).toBeCloseTo(-0.25, 2);
    expect(box.max.y).toBeCloseTo(0.25, 2);
    expect(geometry.getAttribute("position").count).toBeGreaterThan(0);
    geometry.dispose();
  });

  it("interpolates slice boundaries and keeps finite UV coordinates", () => {
    const geometry = buildParametricPrimGeometry("cylinder", { sliceBegin: 0.2, sliceEnd: 0.8 });
    const positions = geometry.getAttribute("position");
    const uvs = geometry.getAttribute("uv");
    expect(positions.count).toBeGreaterThan(0);
    expect(uvs.count).toBe(positions.count);
    for (let i = 0; i < uvs.count; i++) {
      expect(Number.isFinite(uvs.getX(i))).toBe(true);
      expect(Number.isFinite(uvs.getY(i))).toBe(true);
    }
    geometry.dispose();
  });

  it("adds cap triangles across both PathCut boundary planes", () => {
    const geometry = buildParametricPrimGeometry("box", { pathCutBegin: 0.25, pathCutEnd: 0.75 });
    const positions = geometry.getAttribute("position");
    let lowerCapTriangles = 0;
    let upperCapTriangles = 0;
    for (let i = 0; i < positions.count; i += 3) {
      const y0 = positions.getY(i), y1 = positions.getY(i + 1), y2 = positions.getY(i + 2);
      if (Math.abs(y0 - y1) < 1e-5 && Math.abs(y1 - y2) < 1e-5) {
        if (Math.abs(y0 + 0.25) < 1e-4) lowerCapTriangles++;
        if (Math.abs(y0 - 0.25) < 1e-4) upperCapTriangles++;
      }
    }
    expect(lowerCapTriangles).toBeGreaterThan(0);
    expect(upperCapTriangles).toBeGreaterThan(0);
    geometry.dispose();
  });

  it("keeps the hollow opening empty when PathCut caps are generated", () => {
    const geometry = buildParametricPrimGeometry("box", { hollow: 45, pathCutBegin: 0.25, pathCutEnd: 0.75 });
    const positions = geometry.getAttribute("position");
    let capTriangles = 0;
    let centerFilledTriangles = 0;
    for (let i = 0; i < positions.count; i += 3) {
      const y0 = positions.getY(i), y1 = positions.getY(i + 1), y2 = positions.getY(i + 2);
      if (Math.abs(y0 - y1) > 1e-5 || Math.abs(y1 - y2) > 1e-5 || Math.abs(Math.abs(y0) - 0.25) > 1e-4) continue;
      capTriangles++;
      const cx = (positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)) / 3;
      const cz = (positions.getZ(i) + positions.getZ(i + 1) + positions.getZ(i + 2)) / 3;
      if (Math.abs(cx) < 0.12 && Math.abs(cz) < 0.12) centerFilledTriangles++;
    }
    expect(capTriangles).toBeGreaterThan(0);
    expect(centerFilledTriangles).toBe(0);
    geometry.dispose();
  });
  it("preserves UVs after parametric deformation", () => {
    const geometry = buildParametricPrimGeometry("cylinder", { twistBegin: -30, twistEnd: 30 });
    expect(geometry.getAttribute("uv")).toBeDefined();
    expect(geometry.getAttribute("uv").count).toBe(geometry.getAttribute("position").count);
    geometry.dispose();
  });
});
