import * as THREE from "three";

export interface MeshTopologyVertex {
  index: number;
  position: THREE.Vector3;
}

export interface MeshTopologyEdge {
  vertexIndices: [number, number];
  start: THREE.Vector3;
  end: THREE.Vector3;
}

export interface MeshTriangleTopology {
  faceIndex: number;
  vertices: [MeshTopologyVertex, MeshTopologyVertex, MeshTopologyVertex];
  edges: [MeshTopologyEdge, MeshTopologyEdge, MeshTopologyEdge];
}

export interface MeshVertexHit {
  vertexIndex: number;
  position: THREE.Vector3;
  distance: number;
}

export interface MeshEdgeHit {
  vertexIndices: [number, number];
  point: THREE.Vector3;
  distance: number;
}

/**
 * Resolves the actual triangle hit by Three.js Raycaster. faceIndex is a
 * triangle ordinal, not a material-group index; this works for indexed and
 * non-indexed BufferGeometry.
 */
export function getMeshTriangleTopology(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
): MeshTriangleTopology | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0) return null;
  const position = geometry.getAttribute("position");
  if (!position || position.itemSize < 3) return null;
  const index = geometry.getIndex();
  const offset = faceIndex * 3;
  if (offset + 2 >= (index?.count ?? position.count)) return null;

  const ids = [0, 1, 2].map((corner) => index ? index.getX(offset + corner) : offset + corner);
  if (ids.some((id) => !Number.isInteger(id) || id < 0 || id >= position.count)) return null;

  const vertices = ids.map((id) => ({
    index: id,
    position: new THREE.Vector3().fromBufferAttribute(position, id),
  })) as MeshTriangleTopology["vertices"];

  const edges = [
    [0, 1],
    [1, 2],
    [2, 0],
  ].map(([from, to]) => ({
    vertexIndices: [vertices[from]!.index, vertices[to]!.index] as [number, number],
    start: vertices[from]!.position.clone(),
    end: vertices[to]!.position.clone(),
  })) as MeshTriangleTopology["edges"];

  return { faceIndex, vertices, edges };
}

/** Returns the nearest triangle vertex when it falls within maxDistance. */
export function findNearestTriangleVertex(
  topology: MeshTriangleTopology,
  point: THREE.Vector3,
  maxDistance: number,
): MeshVertexHit | null {
  if (!Number.isFinite(maxDistance) || maxDistance < 0 || !point.toArray().every(Number.isFinite)) return null;
  let nearest: MeshVertexHit | null = null;
  for (const vertex of topology.vertices) {
    const distance = point.distanceTo(vertex.position);
    if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
      nearest = { vertexIndex: vertex.index, position: vertex.position.clone(), distance };
    }
  }
  return nearest;
}

/** Returns the nearest edge segment and its closest point within maxDistance. */
export function findNearestTriangleEdge(
  topology: MeshTriangleTopology,
  point: THREE.Vector3,
  maxDistance: number,
): MeshEdgeHit | null {
  if (!Number.isFinite(maxDistance) || maxDistance < 0 || !point.toArray().every(Number.isFinite)) return null;
  let nearest: MeshEdgeHit | null = null;
  for (const edge of topology.edges) {
    const segment = new THREE.Line3(edge.start, edge.end);
    const closest = segment.closestPointToPoint(point, true, new THREE.Vector3());
    const distance = point.distanceTo(closest);
    if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
      nearest = {
        vertexIndices: [...edge.vertexIndices],
        point: closest,
        distance,
      };
    }
  }
  return nearest;
}
