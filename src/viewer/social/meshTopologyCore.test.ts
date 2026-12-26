import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  findNearestTriangleEdge,
  findNearestTriangleVertex,
  getMeshTriangleTopology,
} from "./meshTopologyCore";

describe("meshTopologyCore", () => {
  it("resolves indexed triangle vertices and edges from a raycast face index", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0,  2, 0, 0,  0, 0, 2,  9, 0, 9,
    ], 3));
    geometry.setIndex([0, 1, 2]);
    const topology = getMeshTriangleTopology(geometry, 0);
    expect(topology?.vertices.map((vertex) => vertex.index)).toEqual([0, 1, 2]);
    expect(topology?.edges.map((edge) => edge.vertexIndices)).toEqual([[0, 1], [1, 2], [2, 0]]);
    expect(getMeshTriangleTopology(geometry, 1)).toBeNull();
    geometry.dispose();
  });

  it("resolves non-indexed triangles and rejects invalid face indices", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0,  1, 0, 0,  0, 0, 1,
    ], 3));
    expect(getMeshTriangleTopology(geometry, 0)?.vertices[2]?.position.z).toBe(1);
    expect(getMeshTriangleTopology(geometry, -1)).toBeNull();
    expect(getMeshTriangleTopology(geometry, 0.5)).toBeNull();
    geometry.dispose();
  });

  it("finds the nearest vertex and edge with a metric tolerance", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0,  2, 0, 0,  0, 0, 2,
    ], 3));
    const topology = getMeshTriangleTopology(geometry, 0)!;
    const vertex = findNearestTriangleVertex(topology, new THREE.Vector3(0.03, 0, 0.02), 0.1);
    expect(vertex?.vertexIndex).toBe(0);
    expect(vertex?.distance).toBeCloseTo(Math.hypot(0.03, 0.02));

    const edge = findNearestTriangleEdge(topology, new THREE.Vector3(1, 0.04, 0.02), 0.1);
    expect(edge?.vertexIndices).toEqual([0, 1]);
    expect(edge?.point.x).toBeCloseTo(1);
    expect(edge?.point.y).toBe(0);
    expect(edge?.point.z).toBe(0);
    expect(findNearestTriangleEdge(topology, new THREE.Vector3(1, 1, 1), 0.1)).toBeNull();
    geometry.dispose();
  });

  it("returns no hit for invalid tolerance or non-finite points", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0,  1, 0, 0,  0, 0, 1,
    ], 3));
    const topology = getMeshTriangleTopology(geometry, 0)!;
    expect(findNearestTriangleVertex(topology, new THREE.Vector3(), -1)).toBeNull();
    expect(findNearestTriangleEdge(topology, new THREE.Vector3(Infinity, 0, 0), 1)).toBeNull();
    geometry.dispose();
  });
});
