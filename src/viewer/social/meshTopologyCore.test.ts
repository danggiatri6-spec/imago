import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  findNearestTriangleEdge,
  findNearestTriangleVertex,
  getMeshTriangleTopology,
  extrudeMeshTriangle,
  extrudeMeshCoplanarRegion,
  moveMeshVertex,
  moveMeshEdge,
  weldMeshVertices,
  bevelMeshEdge,
  insetMeshFace,
  insetMeshCoplanarRegion,
  deleteMeshCoplanarRegion,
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


describe("extrudeMeshTriangle", () => {
  it("adds a translated cap and three side quads to an indexed triangle", () => {
    const result = extrudeMeshTriangle({
      positions: [0, 0, 0, 2, 0, 0, 0, 0, 2],
      indices: [0, 1, 2],
      uvs: [0, 0, 1, 0, 0, 1],
    }, 0, 1);
    expect(result).not.toBeNull();
    expect(result!.positions).toHaveLength(18);
    expect(result!.indices).toEqual([
      0, 1, 2, 3, 4, 5,
      0, 1, 4, 0, 4, 3,
      1, 2, 5, 1, 5, 4,
      2, 0, 3, 2, 3, 5,
    ]);
    expect(result!.positions.slice(9)).toEqual([0, -1, 0, 2, -1, 0, 0, -1, 2]);
    expect(result!.uvs).toHaveLength(12);
  });

  it("supports non-indexed geometry and rejects invalid or degenerate faces", () => {
    const data = { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1] };
    expect(extrudeMeshTriangle(data, 0, 0.5)?.indices).toHaveLength(24);
    expect(extrudeMeshTriangle(data, 1, 0.5)).toBeNull();
    expect(extrudeMeshTriangle(data, 0, 0)).toBeNull();
    expect(extrudeMeshTriangle({ positions: [0, 0, 0, 1, 0, 0, 2, 0, 0] }, 0, 1)).toBeNull();
  });
});


describe("moveMeshVertex", () => {
  it("moves one indexed vertex in local space and preserves indices and UVs", () => {
    const result = moveMeshVertex({
      positions: [0, 0, 0, 1, 0, 0, 0, 0, 1],
      indices: [0, 1, 2],
      uvs: [0, 0, 1, 0, 0, 1],
      normals: [0, 1, 0, 0, 1, 0, 0, 1, 0],
    }, 1, [0.25, -0.5, 1]);
    expect(result?.positions).toEqual([0, 0, 0, 1.25, -0.5, 1, 0, 0, 1]);
    expect(result?.indices).toEqual([0, 1, 2]);
    expect(result?.uvs).toEqual([0, 0, 1, 0, 0, 1]);
    expect(result).not.toHaveProperty("normals");
  });

  it("rejects invalid vertex indices, malformed meshes and non-finite deltas", () => {
    const data = { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1] };
    expect(moveMeshVertex(data, -1, [1, 0, 0])).toBeNull();
    expect(moveMeshVertex(data, 3, [1, 0, 0])).toBeNull();
    expect(moveMeshVertex(data, 0, [1, Infinity, 0])).toBeNull();
    expect(moveMeshVertex({ positions: [0, 0, 0], indices: [0, 1, 2] }, 0, [1, 0, 0])).toBeNull();
  });
});


describe("moveMeshEdge", () => {
  it("moves both selected endpoints and preserves shared indices and UVs", () => {
    const result = moveMeshEdge({
      positions: [0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1],
      indices: [0, 1, 2, 1, 3, 2],
      uvs: [0, 0, 1, 0, 0, 1, 1, 1],
      normals: Array(12).fill(0),
    }, [1, 2], [0, 0.5, -0.25]);
    expect(result?.positions).toEqual([0, 0, 0, 1, 0.5, -0.25, 0, 0.5, 0.75, 1, 0, 1]);
    expect(result?.indices).toEqual([0, 1, 2, 1, 3, 2]);
    expect(result?.uvs).toEqual([0, 0, 1, 0, 0, 1, 1, 1]);
    expect(result).not.toHaveProperty("normals");
  });

  it("rejects invalid edge endpoints, malformed topology and non-finite deltas", () => {
    const data = { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1] };
    expect(moveMeshEdge(data, [-1, 1], [1, 0, 0])).toBeNull();
    expect(moveMeshEdge(data, [0, 3], [1, 0, 0])).toBeNull();
    expect(moveMeshEdge(data, [1, 1], [1, 0, 0])).toBeNull();
    expect(moveMeshEdge(data, [0, 1], [1, Infinity, 0])).toBeNull();
    expect(moveMeshEdge({ ...data, indices: [0, 1, 9] }, [0, 1], [1, 0, 0])).toBeNull();
  });
});


describe("weldMeshVertices", () => {
  it("welds coincident non-indexed vertices and removes degenerate triangles", () => {
    const result = weldMeshVertices({
      positions: [
        0, 0, 0, 1, 0, 0, 0, 0, 1,
        1, 0, 0, 1, 0, 1, 0, 0, 1,
      ],
    });
    expect(result?.positions).toHaveLength(12);
    expect(result?.indices).toEqual([0, 1, 2, 1, 3, 2]);
    expect(result?.weldedCount).toBe(2);
  });

  it("preserves UV seams rather than merging vertices with different UVs", () => {
    const result = weldMeshVertices({
      positions: [
        0, 0, 0, 1, 0, 0, 0, 0, 1,
        0, 0, 0, 1, 0, 0, 0, 0, 1,
      ],
      uvs: [0, 0, 1, 0, 0, 1, 0.5, 0.5, 1, 0, 0, 1],
    });
    expect(result?.positions).toHaveLength(12);
    expect(result?.uvs).toHaveLength(8);
    expect(result?.weldedCount).toBe(2);
  });

  it("rejects invalid tolerance, malformed indices and fully collapsed geometry", () => {
    const data = { positions: [0, 0, 0, 0, 0, 0, 0, 0, 0] };
    expect(weldMeshVertices(data, 0)).toBeNull();
    expect(weldMeshVertices({ ...data, indices: [0, 1, 9] })).toBeNull();
    expect(weldMeshVertices(data)).toBeNull();
  });
});


describe("extrudeMeshCoplanarRegion", () => {
  it("extrudes a connected two-triangle quad as one region with only boundary walls", () => {
    const result = extrudeMeshCoplanarRegion({
      positions: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
      indices: [0, 1, 3, 1, 2, 3],
      uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    }, 0, 0.5);
    expect(result?.faceCount).toBe(2);
    expect(result?.positions).toHaveLength(24);
    expect(result?.indices).toHaveLength(36);
    expect(result?.uvs).toHaveLength(16);
    // Top vertices follow the region's deterministic first-seen triangle traversal order.
    expect(result?.positions.slice(12)).toEqual([0, -0.5, 0, 1, -0.5, 0, 0, -0.5, 1, 1, -0.5, 1]);
  });

  it("does not include adjacent non-coplanar triangles and rejects invalid inputs", () => {
    const result = extrudeMeshCoplanarRegion({
      positions: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1],
      indices: [0, 1, 3, 1, 2, 3, 1, 4, 2],
    }, 0, 0.25);
    expect(result?.faceCount).toBe(2);
    expect(extrudeMeshCoplanarRegion({ positions: [0, 0, 0, 1, 0, 0, 0, 0, 1] }, 2, 1)).toBeNull();
    expect(extrudeMeshCoplanarRegion({ positions: [0, 0, 0, 1, 0, 0, 0, 0, 1] }, 0, 0)).toBeNull();
  });
});


describe("bevelMeshEdge", () => {
  const data = { positions: [0, 0, 0, 2, 0, 0, 1, 1, 0, 1, -1, 0], indices: [0, 1, 2, 1, 0, 3] };
  it("insets adjacent triangles and creates a bevel quad", () => {
    const result = bevelMeshEdge(data, [0, 1], 0.2);
    expect(result).not.toBeNull();
    expect(result!.indices).toHaveLength(12);
    expect(result!.positions).toHaveLength(24);
    expect(result!.positions.slice(12, 18)).toEqual([0, 0.2, 0, 2, 0.2, 0]);
  });
  it("uses perpendicular bevel width and handles cyclic triangle index order", () => {
    const slanted = {
      positions: [0, 0, 0, 2, 0, 0, 1, 2, 0, 1, -2, 0],
      // First face contains the selected edge as the last-to-first cyclic edge.
      indices: [1, 2, 0, 1, 0, 3],
    };
    const result = bevelMeshEdge(slanted, [0, 1], 0.2);
    expect(result).not.toBeNull();
    expect(result!.positions.slice(12, 18)).toEqual([0, 0.2, 0, 2, 0.2, 0]);
    expect(result!.positions.slice(18, 24)).toEqual([0, -0.2, 0, 2, -0.2, 0]);
  });

  it("preserves UVs and rejects boundary, non-manifold and excessive bevels", () => {
    const withUvs = { ...data, uvs: [0, 0, 1, 0, 0.5, 1, 0.5, -1] };
    const result = bevelMeshEdge(withUvs, [0, 1], 0.2);
    expect(result?.uvs?.length).toBe((result?.positions.length ?? 0) / 3 * 2);
    expect(bevelMeshEdge({ ...data, indices: [0, 1, 2] }, [0, 1], 0.2)).toBeNull();
    expect(bevelMeshEdge({ ...data, indices: [0, 1, 2, 1, 0, 3, 0, 1, 2] }, [0, 1], 0.2)).toBeNull();
    expect(bevelMeshEdge(data, [0, 1], 1.1)).toBeNull();
  });
});


describe("insetMeshFace", () => {
  it("creates an inset triangle and three border quads while preserving UVs", () => {
    const result = insetMeshFace({
      positions: [0, 0, 0, 2, 0, 0, 0, 0, 2],
      indices: [0, 1, 2],
      uvs: [0, 0, 1, 0, 0, 1],
    }, 0, 0.25);
    expect(result).not.toBeNull();
    expect(result!.positions).toHaveLength(18);
    expect(result!.indices).toHaveLength(21);
    expect(result!.uvs).toHaveLength(12);
    const expectedInsetPositions = [1 / 6, 0, 1 / 6, 5 / 3, 0, 1 / 6, 1 / 6, 0, 5 / 3];
    result!.positions.slice(9).forEach((value, index) => {
      expect(value).toBeCloseTo(expectedInsetPositions[index]!, 12);
    });
  });

  it("preserves untouched faces and rejects invalid ratios or degenerate triangles", () => {
    const data = { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1, 2, 0, 0, 3, 0, 0, 2, 0, 1], indices: [0, 1, 2, 3, 4, 5] };
    const result = insetMeshFace(data, 0, 0.2);
    expect(result?.indices.slice(0, 3)).not.toEqual([0, 1, 2]);
    expect(result?.indices.slice(-3)).toEqual([3, 4, 5]);
    expect(insetMeshFace(data, 0, 0)).toBeNull();
    expect(insetMeshFace(data, 0, 0.5)).toBeNull();
    expect(insetMeshFace(data, 5, 0.2)).toBeNull();
    expect(insetMeshFace({ positions: [0, 0, 0, 1, 0, 0, 2, 0, 0] }, 0, 0.2)).toBeNull();
  });
});


describe("insetMeshCoplanarRegion", () => {
  it("insets a connected two-triangle quad as one convex region", () => {
    const result = insetMeshCoplanarRegion({ positions: [0,0,0, 2,0,0, 2,0,2, 0,0,2], indices: [0,1,3, 1,2,3], uvs: [0,0, 1,0, 1,1, 0,1] }, 0, 0.2);
    expect(result?.faceCount).toBe(2);
    expect(result?.positions).toHaveLength(27);
    expect(result?.uvs).toHaveLength(18);
    expect(result?.indices).toHaveLength(36);
  });
  it("rejects concave and non-manifold regions and supports a single triangle", () => {
    const concave = { positions: [0,0,0, 2,0,0, 1,0,1, 2,0,2, 0,0,2], indices: [0,1,2, 1,3,2, 0,2,4] };
    expect(insetMeshCoplanarRegion(concave, 0, 0.2)).toBeNull();
    const triangle = { positions: [0,0,0, 1,0,0, 0,0,1] };
    expect(insetMeshCoplanarRegion(triangle, 0, 0.2)?.faceCount).toBe(1);
    const nonManifold = { positions: [0,0,0,1,0,0,0,0,1,0,0,-1,0,0,2], indices: [0,1,2,1,0,3,0,1,4] };
    expect(insetMeshCoplanarRegion(nonManifold, 0, 0.2)).toBeNull();
    expect(insetMeshCoplanarRegion(triangle, 0, 0.5)).toBeNull();
  });
});

describe("deleteMeshCoplanarRegion", () => {
  it("removes a surrounded connected patch and leaves a real opening", () => {
    const positions = [0,0,0, 2,0,0, 2,0,2, 0,0,2, 0,1,-1, 3,1,0, 2,1,3, -1,1,2];
    const indices = [0,1,3, 1,2,3, 1,0,4, 2,1,5, 3,2,6, 0,3,7];
    const result = deleteMeshCoplanarRegion({ positions, indices }, 0);
    expect(result?.faceCount).toBe(2);
    expect(result?.indices).toEqual([1,0,4, 2,1,5, 3,2,6, 0,3,7]);
  });
  it("rejects exposed patch boundaries and invalid face indices", () => {
    const openQuad = { positions: [0,0,0, 2,0,0, 2,0,2, 0,0,2], indices: [0,1,3, 1,2,3] };
    expect(deleteMeshCoplanarRegion(openQuad, 0)).toBeNull();
    expect(deleteMeshCoplanarRegion(openQuad, 8)).toBeNull();
  });
});
