import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bakeObjectToTerrain, bakeObjectToTerrainCpu } from "./meshToTerrainBaker";

function sampleSlope(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -5, 0, -5,  5, 2, -5,  -5, 4, 5,
     5, 2, -5,  5, 6, 5,  -5, 4, 5,
  ], 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
}

describe("mesh-to-terrain baker", () => {
  it("bakes a normalized top surface and derives RGB splat weights", async () => {
    const root = sampleSlope();
    const result = await bakeObjectToTerrain(root, 256);

    expect(result.terrain.resolution).toBe(256);
    expect(result.terrain.heights).toHaveLength(256 * 256);
    expect(result.heightRangeMeters).toEqual([0, 6]);
    expect(result.sizeMeters).toBe(10);
    expect(result.terrain.heights.every((height) => height >= 0 && height <= 1)).toBe(true);
    const maximumHeight = result.terrain.heights.reduce((max, height) => Math.max(max, height), 0);
    expect(maximumHeight).toBeGreaterThan(0.8);
    for (let i = 0; i < result.terrain.heights.length; i += 997) {
      const offset = i * 3;
      const sum = result.terrain.splatWeights[offset] + result.terrain.splatWeights[offset + 1] + result.terrain.splatWeights[offset + 2];
      expect(sum).toBeCloseTo(1, 4);
    }
    expect(result.warning).toContain("2.5D");
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
    });
  });

  it("keeps a deterministic CPU top-surface fallback available", () => {
    const root = sampleSlope();
    const result = bakeObjectToTerrainCpu(root, 256);
    expect(result.terrain.heights).toHaveLength(256 * 256);
    expect(result.heightRangeMeters).toEqual([0, 6]);
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
    });
  });
});
