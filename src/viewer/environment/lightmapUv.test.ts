import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  generateNonOverlappingTriangleLightmapUVs,
  validateTriangleLightmapUVs,
} from "./lightmapUv";

describe("lightmapUv", () => {
  let generated: THREE.BufferGeometry | null = null;
  afterEach(() => {
    generated?.dispose();
    generated = null;
  });

  it("creates unique UV2 tiles for indexed geometry", () => {
    const input = new THREE.BoxGeometry(2, 2, 2);
    const result = generateNonOverlappingTriangleLightmapUVs(input);
    generated = result.geometry;
    input.dispose();
    expect(result.triangleCount).toBe(12);
    expect(generated.index).toBeNull();
    expect(generated.getAttribute("uv2").count).toBe(36);
    expect(validateTriangleLightmapUVs(generated)).toBe(true);
  });

  it("supports an explicit atlas column count and bounded gutters", () => {
    const input = new THREE.PlaneGeometry(1, 1, 2, 2);
    const result = generateNonOverlappingTriangleLightmapUVs(input, { columns: 2, gutter: 0.15 });
    generated = result.geometry;
    input.dispose();
    expect(result.columns).toBe(2);
    expect(result.rows).toBe(4);
    expect(result.gutter).toBe(0.15);
    expect(validateTriangleLightmapUVs(generated)).toBe(true);
  });

  it("rejects non-triangle-list geometry", () => {
    const input = new THREE.BufferGeometry();
    input.setAttribute("position", new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 1,1,0], 3));
    expect(() => generateNonOverlappingTriangleLightmapUVs(input)).toThrow(/triangle-list/);
    input.dispose();
  });
});
