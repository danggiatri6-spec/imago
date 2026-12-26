import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bakeObjectToTerrain, bakeObjectToTerrainCpu, getMeshBakeResolution } from "./meshToTerrainBaker";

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
  it("converts a requested minimum cell size into a bounded heightmap resolution", () => {
    expect(getMeshBakeResolution(100, 0.2, 512, 2048)).toBe(512);
    expect(getMeshBakeResolution(100, 0.05, 512, 2048)).toBe(2001);
    expect(getMeshBakeResolution(1000, 0.02, 512, 2048)).toBe(2048);
    expect(() => getMeshBakeResolution(10, 0)).toThrow("最小分割尺寸");
  });

  it("bakes a normalized top surface and derives RGB splat weights", async () => {
    const root = sampleSlope();
    const result = await bakeObjectToTerrain(root, 256);

    expect(result.terrain.resolution).toBe(256);
    expect(result.terrain.heights).toHaveLength(256 * 256);
    expect(result.heightRangeMeters).toEqual([0, 6]);
    expect(result.sizeMeters).toBe(10);
    expect(result.footprintMeters).toEqual({ minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
    expect(result.terrain.footprintMeters).toEqual(result.footprintMeters);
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

  it("preserves the source world center for offset whole-mesh bakes", () => {
    const root = sampleSlope();
    root.position.set(37, 0, -22);
    const result = bakeObjectToTerrainCpu(root, 256);
    expect(result.terrain.centerMeters).toEqual({ x: 37, z: -22 });
    expect(result.terrain.footprintMeters).toEqual({ minX: 32, maxX: 42, minZ: -27, maxZ: -17 });
    expect(result.terrain.sizeMeters).toBe(10);
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
    });
  });

  it("preserves a rectangular mesh footprint without stretching and fills exterior samples", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -10, 0, -5,  10, 2, -5,  -10, 4, 5,
       10, 2, -5,  10, 6, 5,  -10, 4, 5,
    ], 3));
    const root = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const result = bakeObjectToTerrainCpu(root, 256);

    expect(result.sizeMeters).toBe(20);
    expect(result.terrain.heights).toHaveLength(256 * 256);
    // The 20x10 source occupies the middle half of the square Z footprint.
    // The padded area is extended from the nearest valid edge, not left at minY.
    expect(result.terrain.heights[128]).toBeGreaterThan(0.1);
    expect(result.terrain.heights[255 * 256 + 128]).toBeGreaterThan(0.1);
    expect(result.warning).toContain("宽高比");
    root.geometry.dispose();
    if (root.material instanceof THREE.Material) root.material.dispose();
  });

  it("bakes only an authored local XZ region instead of the whole mesh bounds", () => {
    const root = sampleSlope();
    const region = { minX: -2, maxX: 2, minZ: -3, maxZ: 1 };
    const result = bakeObjectToTerrainCpu(root, 256, region);
    expect(result.sizeMeters).toBe(4);
    expect(result.terrain.centerMeters).toEqual({ x: 0, z: -1 });
    expect(result.terrain.footprintMeters).toEqual({ minX: -2, maxX: 2, minZ: -3, maxZ: 1 });
    expect(result.footprintMeters).toEqual(result.terrain.footprintMeters);
    expect(result.terrain.resolution).toBe(256);
    expect(result.terrain.heights).toHaveLength(256 * 256);
    expect(result.heightRangeMeters[0]).toBeCloseTo(1.4, 4);
    expect(result.heightRangeMeters[1]).toBeCloseTo(3.8, 4);
    expect(() => bakeObjectToTerrainCpu(root, 256, {
      minX: 4, maxX: 4, minZ: -1, maxZ: 1,
    })).toThrow("局部地形转换范围无效");
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
    });
  });

  it("normalizes local height from samples inside the selected footprint only", () => {
    const root = new THREE.Group();
    root.add(sampleSlope());
    const remoteGeometry = new THREE.BufferGeometry();
    remoteGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
      20, 100, 20,  22, 100, 20,  20, 100, 22,
    ], 3));
    root.add(new THREE.Mesh(remoteGeometry, new THREE.MeshBasicMaterial()));
    const result = bakeObjectToTerrainCpu(root, 256, {
      minX: -2, maxX: 2, minZ: -2, maxZ: 2,
    });

    expect(result.heightRangeMeters[1]).toBeLessThan(10);
    expect(result.heightRangeMeters[0]).toBeGreaterThan(0);
    expect(result.terrain.heights.reduce((max, height) => Math.max(max, height), 0)).toBeCloseTo(1, 5);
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
