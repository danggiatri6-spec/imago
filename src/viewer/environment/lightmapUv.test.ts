import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  generateNonOverlappingTriangleLightmapUVs,
  validateTriangleLightmapUVs,
  bakeDirectionalLightmap,
  applyBakedLightmap,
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
    expect(generated.getAttribute("uv1").count).toBe(36);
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


describe("directional lightmap baking", () => {
  it("rasterizes uv2 charts into a real linear DataTexture", () => {
    const source = new THREE.PlaneGeometry(2, 2);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const texture = bakeDirectionalLightmap(mesh, [], { resolution: 32, ambientIntensity: 0.25, lights: [] });
    const data = texture.image.data as Uint8Array;
    expect(texture.isDataTexture).toBe(true);
    expect(texture.image.width).toBe(32);
    expect(texture.flipY).toBe(true);
    expect(data.some((value, index) => index % 4 === 0 && value >= 63)).toBe(true);
    expect(data.some((value, index) => index % 4 === 3 && value === 255)).toBe(true);
    texture.dispose();
    geometry.dispose();
    material.dispose();
  });

  it("adds directional Lambert lighting and assigns the baked map to material slots", () => {
    const source = new THREE.PlaneGeometry(2, 2);
    const { geometry } = generateNonOverlappingTriangleLightmapUVs(source);
    source.dispose();
    const material = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const texture = bakeDirectionalLightmap(mesh, [], {
      resolution: 32,
      ambientIntensity: 0.1,
      lights: [{ direction: [0, 0, 1], color: "#ffffff", intensity: 1 }],
    });
    const data = texture.image.data as Uint8Array;
    expect(Math.max(...Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]!))).toBeGreaterThan(220);
    applyBakedLightmap(mesh, texture, 0.8);
    expect(material.lightMap).toBe(texture);
    expect(material.lightMapIntensity).toBe(0.8);
    texture.dispose();
    geometry.dispose();
    material.dispose();
  });
});
