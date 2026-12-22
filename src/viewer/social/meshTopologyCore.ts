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


/**
 * Extrudes one triangle of a persisted SL mesh. The original triangle remains
 * as the bottom cap; a translated cap and three side quads are appended.
 * This is intentionally limited to editable slMeshData, not arbitrary GLB assets.
 */
export function extrudeMeshTriangle(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  faceIndex: number,
  distance: number,
): { positions: number[]; indices: number[]; uvs?: number[] } | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || !Number.isFinite(distance) || Math.abs(distance) < 1e-6) return null;
  if (data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const baseIndices = data.indices ? [...data.indices] : Array.from({ length: data.positions.length / 3 }, (_, i) => i);
  if (baseIndices.length % 3 !== 0 || baseIndices.some((i) => !Number.isInteger(i) || i < 0 || i >= data.positions.length / 3)) return null;
  const offset = faceIndex * 3;
  if (offset + 2 >= baseIndices.length) return null;
  const ids = [baseIndices[offset]!, baseIndices[offset + 1]!, baseIndices[offset + 2]!];
  const point = (id: number) => new THREE.Vector3(
    data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!,
  );
  const [a, b, c] = ids.map(point) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  if (normal.lengthSq() < 1e-12) return null;
  normal.normalize().multiplyScalar(distance);
  const positions = [...data.positions];
  const topIds = ids.map((id) => {
    const p = point(id).add(normal);
    const nextId = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    return nextId;
  }) as [number, number, number];
  const indices = [...baseIndices, ...topIds];
  for (let edge = 0; edge < 3; edge++) {
    const next = (edge + 1) % 3;
    const bottomA = ids[edge]!;
    const bottomB = ids[next]!;
    const topA = topIds[edge]!;
    const topB = topIds[next]!;
    indices.push(bottomA, bottomB, topB, bottomA, topB, topA);
  }
  let uvs: number[] | undefined;
  if (data.uvs && data.uvs.length === data.positions.length / 3 * 2) {
    uvs = [...data.uvs];
    for (const id of ids) uvs.push(data.uvs[id * 2]!, data.uvs[id * 2 + 1]!);
  }
  return { positions, indices, ...(uvs ? { uvs } : {}) };
}


/**
 * Moves one editable mesh vertex in object-local metres. Normals are omitted
 * because the renderer recomputes them after geometry changes.
 */
export function moveMeshVertex(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  vertexIndex: number,
  delta: [number, number, number],
): { positions: number[]; indices?: number[]; uvs?: number[] } | null {
  const vertexCount = data.positions.length / 3;
  if (!Number.isInteger(vertexIndex) || vertexIndex < 0 || !Number.isInteger(vertexCount) || vertexIndex >= vertexCount) return null;
  if (!Array.isArray(delta) || delta.length !== 3 || !delta.every(Number.isFinite)) return null;
  if (!data.positions.every(Number.isFinite)) return null;
  if (data.indices && (data.indices.length % 3 !== 0 || data.indices.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount))) return null;
  const positions = [...data.positions];
  for (let axis = 0; axis < 3; axis++) positions[vertexIndex * 3 + axis] = positions[vertexIndex * 3 + axis]! + delta[axis]!;
  return {
    positions,
    ...(data.indices ? { indices: [...data.indices] } : {}),
    ...(data.uvs && data.uvs.length === vertexCount * 2 ? { uvs: [...data.uvs] } : {}),
  };
}


/**
 * Translates both endpoints of a selected mesh edge in object-local metres.
 * Shared vertex indices stay shared, preserving adjacent-face connectivity.
 */
export function moveMeshEdge(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  edgeVertexIndices: [number, number],
  delta: [number, number, number],
): { positions: number[]; indices?: number[]; uvs?: number[] } | null {
  const vertexCount = data.positions.length / 3;
  const [a, b] = edgeVertexIndices;
  if (!Number.isInteger(vertexCount) || vertexCount < 2 || !data.positions.every(Number.isFinite)) return null;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= vertexCount || b >= vertexCount || a === b) return null;
  if (!Array.isArray(delta) || delta.length !== 3 || !delta.every(Number.isFinite)) return null;
  if (data.indices && (data.indices.length % 3 !== 0 || data.indices.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount))) return null;
  const positions = [...data.positions];
  for (const vertexIndex of [a, b]) {
    for (let axis = 0; axis < 3; axis++) {
      positions[vertexIndex * 3 + axis] = positions[vertexIndex * 3 + axis]! + delta[axis]!;
    }
  }
  return {
    positions,
    ...(data.indices ? { indices: [...data.indices] } : {}),
    ...(data.uvs && data.uvs.length === vertexCount * 2 ? { uvs: [...data.uvs] } : {}),
  };
}


/**
 * Welds coincident editable mesh vertices within a local-space tolerance.
 * When UVs exist, vertices are merged only when their UVs also match, so
 * texture seams remain split. Degenerate triangles created by welding are
 * removed and normals are omitted for renderer recomputation.
 */
export function weldMeshVertices(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  tolerance = 0.001,
): { positions: number[]; indices: number[]; uvs?: number[]; weldedCount: number } | null {
  if (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 1) return null;
  if (!Array.isArray(data.positions) || data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const vertexCount = data.positions.length / 3;
  const sourceIndices = data.indices ? [...data.indices] : Array.from({ length: vertexCount }, (_, i) => i);
  if (sourceIndices.length % 3 !== 0 || sourceIndices.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)) return null;
  const hasUvs = Boolean(data.uvs && data.uvs.length === vertexCount * 2 && data.uvs.every(Number.isFinite));
  const uvTolerance = Math.max(1e-6, tolerance);
  const buckets = new Map<string, number[]>();
  const positions: number[] = [];
  const uvs: number[] = [];
  const remap = new Array<number>(vertexCount);
  const cell = (value: number) => Math.floor(value / tolerance);
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let source = 0; source < vertexCount; source++) {
    const x = data.positions[source * 3]!;
    const y = data.positions[source * 3 + 1]!;
    const z = data.positions[source * 3 + 2]!;
    const cx = cell(x), cy = cell(y), cz = cell(z);
    const uvx = hasUvs ? data.uvs![source * 2]! : 0;
    const uvy = hasUvs ? data.uvs![source * 2 + 1]! : 0;
    let match = -1;
    for (let dx = -1; dx <= 1 && match < 0; dx++) {
      for (let dy = -1; dy <= 1 && match < 0; dy++) {
        for (let dz = -1; dz <= 1 && match < 0; dz++) {
          for (const candidate of buckets.get(key(cx + dx, cy + dy, cz + dz)) ?? []) {
            const px = positions[candidate * 3]!;
            const py = positions[candidate * 3 + 1]!;
            const pz = positions[candidate * 3 + 2]!;
            if (Math.hypot(x - px, y - py, z - pz) > tolerance) continue;
            if (hasUvs && Math.hypot(uvx - uvs[candidate * 2]!, uvy - uvs[candidate * 2 + 1]!) > uvTolerance) continue;
            match = candidate;
            break;
          }
        }
      }
    }
    if (match >= 0) {
      remap[source] = match;
    } else {
      const next = positions.length / 3;
      positions.push(x, y, z);
      if (hasUvs) uvs.push(uvx, uvy);
      remap[source] = next;
      const bucketKey = key(cx, cy, cz);
      const bucket = buckets.get(bucketKey) ?? [];
      bucket.push(next);
      buckets.set(bucketKey, bucket);
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < sourceIndices.length; i += 3) {
    const a = remap[sourceIndices[i]!]!;
    const b = remap[sourceIndices[i + 1]!]!;
    const c = remap[sourceIndices[i + 2]!]!;
    if (a !== b && b !== c && c !== a) indices.push(a, b, c);
  }
  if (indices.length === 0) return null;
  return { positions, indices, ...(hasUvs ? { uvs } : {}), weldedCount: vertexCount - positions.length / 3 };
}


/**
 * Extrudes the connected, consistently-wound coplanar triangle region
 * containing faceIndex. Shared internal edges are omitted from the side wall;
 * only the region boundary receives side quads. UV coordinates are copied
 * per source vertex. This remains a triangle-mesh operation, not a general
 * polygon boolean or arbitrary GLB editor.
 */
export function extrudeMeshCoplanarRegion(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  faceIndex: number,
  distance: number,
  planeTolerance = 0.001,
): { positions: number[]; indices: number[]; uvs?: number[]; faceCount: number } | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || !Number.isFinite(distance) || Math.abs(distance) < 1e-6) return null;
  if (!Number.isFinite(planeTolerance) || planeTolerance <= 0 || planeTolerance > 0.1) return null;
  if (data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const vertexCount = data.positions.length / 3;
  const sourceIndices = data.indices ? [...data.indices] : Array.from({ length: vertexCount }, (_, i) => i);
  if (sourceIndices.length % 3 !== 0 || sourceIndices.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)) return null;
  const faceCount = sourceIndices.length / 3;
  if (faceIndex >= faceCount) return null;
  const point = (id: number) => new THREE.Vector3(data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!);
  const faceIds = (face: number) => [sourceIndices[face * 3]!, sourceIndices[face * 3 + 1]!, sourceIndices[face * 3 + 2]!] as [number, number, number];
  const normalOf = (ids: [number, number, number]) => {
    const [a, b, c] = ids.map(point) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    return normal.lengthSq() < 1e-12 ? null : normal.normalize();
  };
  const seedIds = faceIds(faceIndex);
  const seedNormal = normalOf(seedIds);
  if (!seedNormal) return null;
  const planeOrigin = point(seedIds[0]);
  const isCoplanar = (face: number) => {
    const ids = faceIds(face);
    const normal = normalOf(ids);
    if (!normal || normal.dot(seedNormal) < 0.9999) return false;
    return ids.every((id) => Math.abs(point(id).sub(planeOrigin).dot(seedNormal)) <= planeTolerance);
  };
  const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
  const edgeFaces = new Map<string, number[]>();
  for (let face = 0; face < faceCount; face++) {
    const ids = faceIds(face);
    for (let edge = 0; edge < 3; edge++) {
      const key = edgeKey(ids[edge]!, ids[(edge + 1) % 3]!);
      const list = edgeFaces.get(key) ?? [];
      list.push(face);
      edgeFaces.set(key, list);
    }
  }
  const region = new Set<number>([faceIndex]);
  const queue = [faceIndex];
  while (queue.length) {
    const current = queue.shift()!;
    const ids = faceIds(current);
    for (let edge = 0; edge < 3; edge++) {
      const adjacent = edgeFaces.get(edgeKey(ids[edge]!, ids[(edge + 1) % 3]!)) ?? [];
      if (adjacent.length > 2) return null;
      for (const candidate of adjacent) {
        if (!region.has(candidate) && isCoplanar(candidate)) {
          region.add(candidate);
          queue.push(candidate);
        }
      }
    }
  }
  const boundary: Array<[number, number]> = [];
  for (const face of region) {
    const ids = faceIds(face);
    for (let edge = 0; edge < 3; edge++) {
      const a = ids[edge]!, b = ids[(edge + 1) % 3]!;
      const adjacent = edgeFaces.get(edgeKey(a, b)) ?? [];
      if (adjacent.filter((candidate) => region.has(candidate)).length === 1) boundary.push([a, b]);
    }
  }
  if (boundary.length < 3) return null;
  const positions = [...data.positions];
  const uniqueVertices = new Set<number>();
  for (const face of region) for (const id of faceIds(face)) uniqueVertices.add(id);
  const topMap = new Map<number, number>();
  const offset = seedNormal.clone().multiplyScalar(distance);
  for (const id of uniqueVertices) {
    const p = point(id).add(offset);
    const next = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    topMap.set(id, next);
  }
  const indices = [...sourceIndices];
  for (const face of region) {
    for (const id of faceIds(face)) indices.push(topMap.get(id)!);
  }
  for (const [a, b] of boundary) {
    const topA = topMap.get(a)!, topB = topMap.get(b)!;
    indices.push(a, b, topB, a, topB, topA);
  }
  let uvs: number[] | undefined;
  if (data.uvs && data.uvs.length === vertexCount * 2 && data.uvs.every(Number.isFinite)) {
    uvs = [...data.uvs];
    for (const id of uniqueVertices) uvs.push(data.uvs[id * 2]!, data.uvs[id * 2 + 1]!);
  }
  return { positions, indices, ...(uvs ? { uvs } : {}), faceCount: region.size };
}


/** Chamfers an edge shared by exactly two triangles; boundary and non-manifold edges are rejected. */
export function bevelMeshEdge(data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] }, edgeVertexIndices: [number, number], amount: number): { positions: number[]; indices: number[]; uvs?: number[] } | null {
  const [a, b] = edgeVertexIndices;
  if (!Number.isFinite(amount) || amount <= 1e-6 || data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const count = data.positions.length / 3;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0 || a >= count || b >= count) return null;
  const src = data.indices ? [...data.indices] : Array.from({ length: count }, (_, i) => i);
  if (src.length % 3 || src.some((id) => !Number.isInteger(id) || id < 0 || id >= count)) return null;
  const point = (id: number) => new THREE.Vector3(data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!);
  const pa = point(a), pb = point(b), edgeLength = pa.distanceTo(pb);
  if (edgeLength < 1e-8 || amount * 2 >= edgeLength) return null;
  const adjacent: Array<{ offset: number; ids: [number, number, number]; third: number }> = [];
  for (let offset = 0; offset < src.length; offset += 3) {
    const ids = [src[offset]!, src[offset + 1]!, src[offset + 2]!] as [number, number, number];
    if (ids.includes(a) && ids.includes(b)) {
      const third = ids.find((id) => id !== a && id !== b);
      if (third === undefined) return null;
      const p = ids.map(point);
      if (new THREE.Vector3().subVectors(p[1]!, p[0]!).cross(new THREE.Vector3().subVectors(p[2]!, p[0]!)).lengthSq() < 1e-12) return null;
      if (amount >= pa.distanceTo(point(third)) || amount >= pb.distanceTo(point(third))) return null;
      adjacent.push({ offset, ids, third });
    }
  }
  if (adjacent.length !== 2) return null;
  const hasUvs = Boolean(data.uvs && data.uvs.length === count * 2 && data.uvs.every(Number.isFinite));
  const positions = [...data.positions], uvs = hasUvs ? [...data.uvs!] : undefined;
  const edgeDirection = pb.clone().sub(pa).normalize();
  const insetOffsets = adjacent.map(({ third }) => {
    const toThird = point(third).sub(pa);
    const along = toThird.dot(edgeDirection);
    const perpendicular = toThird.clone().addScaledVector(edgeDirection, -along);
    return { perpendicular, altitude: perpendicular.length(), along };
  });
  if (insetOffsets.some(({ altitude }) => altitude < 1e-8 || amount >= altitude)) return null;
  const inset = adjacent.map(({ third }, index) => {
    const { perpendicular, altitude } = insetOffsets[index]!;
    const ratio = amount / altitude;
    const offset = perpendicular.multiplyScalar(ratio);
    const qa = pa.clone().add(offset);
    const qb = pb.clone().add(offset);
    const aId = positions.length / 3; positions.push(qa.x, qa.y, qa.z);
    const bId = positions.length / 3; positions.push(qb.x, qb.y, qb.z);
    if (uvs) {
      const uvA = new THREE.Vector2(data.uvs![a * 2]!, data.uvs![a * 2 + 1]!);
      const uvB = new THREE.Vector2(data.uvs![b * 2]!, data.uvs![b * 2 + 1]!);
      const uvC = new THREE.Vector2(data.uvs![third * 2]!, data.uvs![third * 2 + 1]!);
      const alongRatio = insetOffsets[index]!.along / edgeLength;
      const weightA = -ratio * alongRatio;
      const weightB = 1 - ratio * alongRatio;
      const ua = uvA.clone().multiplyScalar(1 - weightA - ratio).addScaledVector(uvB, weightA).addScaledVector(uvC, ratio);
      const ub = uvA.clone().multiplyScalar(1 - weightB - ratio).addScaledVector(uvB, weightB).addScaledVector(uvC, ratio);
      uvs.push(ua.x, ua.y, ub.x, ub.y);
    }
    return { aId, bId };
  });
  const rebuilt: number[] = [];
  for (let offset = 0; offset < src.length; offset += 3) {
    const ids = [src[offset]!, src[offset + 1]!, src[offset + 2]!] as [number, number, number];
    const faceIndex = adjacent.findIndex((face) => face.offset === offset);
    if (faceIndex < 0) rebuilt.push(...ids);
    else {
      const replacement = inset[faceIndex]!;
      rebuilt.push(...ids.map((id) => id === a ? replacement.aId : id === b ? replacement.bId : id));
    }
  }
  const hasDirectedEdge = (ids: [number, number, number], from: number, to: number) =>
    ids.some((id, index) => id === from && ids[(index + 1) % 3] === to);
  const forward = hasDirectedEdge(adjacent[0]!.ids, a, b);
  if (hasDirectedEdge(adjacent[1]!.ids, a, b) === forward) return null;
  const q = forward ? [inset[0]!.aId, inset[0]!.bId, inset[1]!.bId, inset[1]!.aId] : [inset[0]!.bId, inset[0]!.aId, inset[1]!.aId, inset[1]!.bId];
  if (uvs) {
    const start = positions.length / 3;
    for (const id of q) {
      positions.push(positions[id * 3]!, positions[id * 3 + 1]!, positions[id * 3 + 2]!);
      uvs.push(uvs[id * 2]!, uvs[id * 2 + 1]!);
    }
    rebuilt.push(start, start + 1, start + 2, start, start + 2, start + 3);
  } else rebuilt.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  return { positions, indices: rebuilt, ...(uvs ? { uvs } : {}) };
}


/**
 * Insets one selected triangle toward its centroid, creating a narrow border
 * ring and a smaller inner triangle. Ratio is relative to each vertex's
 * centroid distance; this is a constrained single-triangle operation.
 */
export function insetMeshFace(
  data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] },
  faceIndex: number,
  ratio: number,
): { positions: number[]; indices: number[]; uvs?: number[] } | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || !Number.isFinite(ratio) || ratio <= 1e-4 || ratio >= 0.5) return null;
  if (!Array.isArray(data.positions) || data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const vertexCount = data.positions.length / 3;
  const source = data.indices ? [...data.indices] : Array.from({ length: vertexCount }, (_, index) => index);
  if (source.length % 3 !== 0 || source.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)) return null;
  const offset = faceIndex * 3;
  if (offset + 2 >= source.length) return null;
  const ids = [source[offset]!, source[offset + 1]!, source[offset + 2]!];
  if (new Set(ids).size !== 3) return null;
  const points = ids.map((id) => new THREE.Vector3(
    data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!,
  ));
  const normal = new THREE.Vector3().subVectors(points[1]!, points[0]!).cross(new THREE.Vector3().subVectors(points[2]!, points[0]!));
  if (normal.lengthSq() < 1e-12) return null;
  const center = points[0]!.clone().add(points[1]!).add(points[2]!).multiplyScalar(1 / 3);
  const inner = points.map((point) => point.clone().lerp(center, ratio));
  const positions = [...data.positions];
  const innerIds = inner.map((point) => {
    const id = positions.length / 3;
    positions.push(point.x, point.y, point.z);
    return id;
  });
  const hasUvs = Boolean(data.uvs && data.uvs.length === vertexCount * 2 && data.uvs.every(Number.isFinite));
  const uvs = hasUvs ? [...data.uvs!] : undefined;
  if (uvs) {
    const centerU = (data.uvs![ids[0]! * 2]! + data.uvs![ids[1]! * 2]! + data.uvs![ids[2]! * 2]!) / 3;
    const centerV = (data.uvs![ids[0]! * 2 + 1]! + data.uvs![ids[1]! * 2 + 1]! + data.uvs![ids[2]! * 2 + 1]!) / 3;
    for (const id of ids) {
      uvs.push(
        data.uvs![id * 2]! * (1 - ratio) + centerU * ratio,
        data.uvs![id * 2 + 1]! * (1 - ratio) + centerV * ratio,
      );
    }
  }
  const indices: number[] = [];
  for (let offsetIndex = 0; offsetIndex < source.length; offsetIndex += 3) {
    if (offsetIndex !== offset) {
      indices.push(source[offsetIndex]!, source[offsetIndex + 1]!, source[offsetIndex + 2]!);
      continue;
    }
    for (let corner = 0; corner < 3; corner++) {
      const next = (corner + 1) % 3;
      indices.push(ids[corner]!, ids[next]!, innerIds[next]!, ids[corner]!, innerIds[next]!, innerIds[corner]!);
    }
    indices.push(innerIds[0]!, innerIds[1]!, innerIds[2]!);
  }
  return { positions, indices, ...(uvs ? { uvs } : {}) };
}


export function insetMeshCoplanarRegion(data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] }, faceIndex: number, ratio: number, planeTolerance = 0.001): { positions: number[]; indices: number[]; uvs?: number[]; faceCount: number } | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || !Number.isFinite(ratio) || ratio <= 1e-4 || ratio >= 0.5) return null;
  if (!Number.isFinite(planeTolerance) || planeTolerance <= 0 || planeTolerance > 0.1) return null;
  if (!Array.isArray(data.positions) || data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const vertexCount = data.positions.length / 3;
  const source = data.indices ? [...data.indices] : Array.from({ length: vertexCount }, (_, i) => i);
  if (source.length % 3 !== 0 || source.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)) return null;
  const faceCount = source.length / 3;
  if (faceIndex >= faceCount) return null;
  const point = (id: number) => new THREE.Vector3(data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!);
  const faceIds = (face: number) => [source[face * 3]!, source[face * 3 + 1]!, source[face * 3 + 2]!] as [number, number, number];
  const normalOf = (ids: [number, number, number]) => {
    const [a, b, c] = ids.map(point) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    return normal.lengthSq() < 1e-12 ? null : normal.normalize();
  };
  const seedNormal = normalOf(faceIds(faceIndex));
  if (!seedNormal) return null;
  const planeOrigin = point(faceIds(faceIndex)[0]);
  const isCoplanar = (face: number) => {
    const ids = faceIds(face), normal = normalOf(ids);
    return Boolean(normal && normal.dot(seedNormal) >= 0.9999 && ids.every((id) => Math.abs(point(id).sub(planeOrigin).dot(seedNormal)) <= planeTolerance));
  };
  const edgeKey = (a: number, b: number) => a < b ? String(a) + ":" + String(b) : String(b) + ":" + String(a);
  const edgeFaces = new Map<string, number[]>();
  for (let face = 0; face < faceCount; face++) {
    const ids = faceIds(face);
    if (new Set(ids).size !== 3 || !normalOf(ids)) return null;
    for (let edge = 0; edge < 3; edge++) {
      const key = edgeKey(ids[edge]!, ids[(edge + 1) % 3]!);
      const list = edgeFaces.get(key) ?? [];
      list.push(face); edgeFaces.set(key, list);
    }
  }
  const region = new Set<number>([faceIndex]), queue = [faceIndex];
  while (queue.length) {
    const ids = faceIds(queue.shift()!);
    for (let edge = 0; edge < 3; edge++) {
      const adjacent = edgeFaces.get(edgeKey(ids[edge]!, ids[(edge + 1) % 3]!)) ?? [];
      if (adjacent.length > 2) return null;
      for (const candidate of adjacent) if (!region.has(candidate) && isCoplanar(candidate)) { region.add(candidate); queue.push(candidate); }
    }
  }
  const boundary: Array<[number, number]> = [];
  for (const face of region) {
    const ids = faceIds(face);
    for (let edge = 0; edge < 3; edge++) {
      const a = ids[edge]!, b = ids[(edge + 1) % 3]!;
      const adjacent = (edgeFaces.get(edgeKey(a, b)) ?? []).filter((candidate) => region.has(candidate));
      if (adjacent.length === 1) boundary.push([a, b]);
      else if (adjacent.length !== 2) return null;
    }
  }
  if (boundary.length < 3) return null;
  const outgoing = new Map<number, number>(), incoming = new Map<number, number>();
  for (const [a, b] of boundary) {
    if (outgoing.has(a)) return null;
    outgoing.set(a, b); incoming.set(b, (incoming.get(b) ?? 0) + 1);
  }
  if ([...outgoing.keys()].some((id) => incoming.get(id) !== 1) || [...incoming.keys()].some((id) => !outgoing.has(id))) return null;
  const loop: number[] = [], visited = new Set<number>();
  let current = boundary[0]![0];
  for (let step = 0; step < boundary.length; step++) {
    if (visited.has(current)) return null;
    visited.add(current); loop.push(current);
    const next = outgoing.get(current); if (next === undefined) return null; current = next;
  }
  if (current !== loop[0] || visited.size !== boundary.length) return null;
  const basisU = point(loop[1]!).sub(point(loop[0]!)).normalize();
  if (basisU.lengthSq() < 1e-12) return null;
  const basisV = new THREE.Vector3().crossVectors(seedNormal, basisU).normalize();
  const projected = loop.map((id) => { const relative = point(id).sub(point(loop[0]!)); return { x: relative.dot(basisU), y: relative.dot(basisV) }; });
  let signedArea = 0;
  for (let i = 0; i < projected.length; i++) { const a = projected[i]!, b = projected[(i + 1) % projected.length]!; signedArea += a.x * b.y - b.x * a.y; }
  if (Math.abs(signedArea) < 1e-10) return null;
  const orientation = Math.sign(signedArea); let hasTurn = false;
  for (let i = 0; i < projected.length; i++) {
    const a = projected[i]!, b = projected[(i + 1) % projected.length]!, c = projected[(i + 2) % projected.length]!;
    const turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (turn * orientation < -1e-8) return null;
    if (Math.abs(turn) > 1e-8) hasTurn = true;
  }
  if (!hasTurn) return null;
  const center = loop.reduce((sum, id) => sum.add(point(id)), new THREE.Vector3()).multiplyScalar(1 / loop.length);
  const positions = [...data.positions];
  const innerIds = loop.map((id) => { const inner = point(id).lerp(center, ratio), next = positions.length / 3; positions.push(inner.x, inner.y, inner.z); return next; });
  const centerId = positions.length / 3; positions.push(center.x, center.y, center.z);
  const hasUvs = Boolean(data.uvs && data.uvs.length === vertexCount * 2 && data.uvs.every(Number.isFinite));
  const uvs = hasUvs ? [...data.uvs!] : undefined;
  if (uvs) {
    const uvCenter = loop.reduce((sum, id) => { sum.x += data.uvs![id * 2]!; sum.y += data.uvs![id * 2 + 1]!; return sum; }, { x: 0, y: 0 });
    uvCenter.x /= loop.length; uvCenter.y /= loop.length;
    for (const id of loop) uvs.push(data.uvs![id * 2]! * (1 - ratio) + uvCenter.x * ratio, data.uvs![id * 2 + 1]! * (1 - ratio) + uvCenter.y * ratio);
    uvs.push(uvCenter.x, uvCenter.y);
  }
  const indices: number[] = [];
  for (let face = 0; face < faceCount; face++) if (!region.has(face)) indices.push(...faceIds(face));
  for (let i = 0; i < loop.length; i++) {
    const next = (i + 1) % loop.length;
    indices.push(loop[i]!, loop[next]!, innerIds[next]!, loop[i]!, innerIds[next]!, innerIds[i]!);
    indices.push(innerIds[i]!, innerIds[next]!, centerId);
  }
  return { positions, indices, ...(uvs ? { uvs } : {}), faceCount: region.size };
}

/** Removes a surrounded coplanar patch, leaving a real open boundary (no cap). */
export function deleteMeshCoplanarRegion(data: { positions: number[]; indices?: number[]; uvs?: number[]; normals?: number[] }, faceIndex: number, planeTolerance = 0.001): { positions: number[]; indices: number[]; uvs?: number[]; faceCount: number } | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || !Number.isFinite(planeTolerance) || planeTolerance <= 0 || planeTolerance > 0.1) return null;
  if (!Array.isArray(data.positions) || data.positions.length < 9 || data.positions.length % 3 !== 0 || !data.positions.every(Number.isFinite)) return null;
  const vertexCount = data.positions.length / 3;
  const source = data.indices ? [...data.indices] : Array.from({ length: vertexCount }, (_, i) => i);
  if (source.length % 3 !== 0 || source.some((id) => !Number.isInteger(id) || id < 0 || id >= vertexCount)) return null;
  const totalFaces = source.length / 3; if (faceIndex >= totalFaces) return null;
  const point = (id: number) => new THREE.Vector3(data.positions[id * 3]!, data.positions[id * 3 + 1]!, data.positions[id * 3 + 2]!);
  const faceIds = (face: number) => [source[face * 3]!, source[face * 3 + 1]!, source[face * 3 + 2]!] as [number, number, number];
  const normalOf = (ids: [number, number, number]) => { const p = ids.map(point) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]; const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0])); return n.lengthSq() < 1e-12 ? null : n.normalize(); };
  const seedIds = faceIds(faceIndex), seedNormal = normalOf(seedIds); if (!seedNormal) return null;
  const origin = point(seedIds[0]);
  const coplanar = (face: number) => { const ids = faceIds(face), n = normalOf(ids); return Boolean(n && n.dot(seedNormal) >= 0.9999 && ids.every((id) => Math.abs(point(id).sub(origin).dot(seedNormal)) <= planeTolerance)); };
  const edgeKey = (a: number, b: number) => a < b ? String(a) + ':' + String(b) : String(b) + ':' + String(a);
  const edgeFaces = new Map<string, number[]>();
  for (let face = 0; face < totalFaces; face++) { const ids = faceIds(face); if (new Set(ids).size !== 3) return null; for (let e = 0; e < 3; e++) { const key = edgeKey(ids[e]!, ids[(e + 1) % 3]!); const list = edgeFaces.get(key) ?? []; list.push(face); edgeFaces.set(key, list); } }
  const region = new Set<number>([faceIndex]), queue = [faceIndex];
  while (queue.length) { const ids = faceIds(queue.shift()!); for (let e = 0; e < 3; e++) { const adjacent = edgeFaces.get(edgeKey(ids[e]!, ids[(e + 1) % 3]!)) ?? []; if (adjacent.length > 2) return null; for (const candidate of adjacent) if (!region.has(candidate) && coplanar(candidate)) { region.add(candidate); queue.push(candidate); } } }
  const outgoing = new Map<number, number>(), incoming = new Map<number, number>(); let boundaryCount = 0;
  for (const face of region) { const ids = faceIds(face); for (let e = 0; e < 3; e++) { const a = ids[e]!, b = ids[(e + 1) % 3]!, adjacent = edgeFaces.get(edgeKey(a, b)) ?? [], inside = adjacent.filter((candidate) => region.has(candidate)).length; if (inside === 2) continue; if (inside !== 1 || adjacent.length !== 2 || outgoing.has(a)) return null; outgoing.set(a, b); incoming.set(b, (incoming.get(b) ?? 0) + 1); boundaryCount++; } }
  if (boundaryCount < 3 || [...outgoing.keys()].some((id) => incoming.get(id) !== 1) || [...incoming.keys()].some((id) => !outgoing.has(id))) return null;
  const start = outgoing.keys().next().value as number; let current = start; const visited = new Set<number>();
  for (let step = 0; step < boundaryCount; step++) { if (visited.has(current)) return null; visited.add(current); const next = outgoing.get(current); if (next === undefined) return null; current = next; }
  if (current !== start || visited.size !== boundaryCount) return null;
  const indices: number[] = []; for (let face = 0; face < totalFaces; face++) if (!region.has(face)) indices.push(...faceIds(face));
  if (!indices.length) return null;
  const hasUvs = Boolean(data.uvs && data.uvs.length === vertexCount * 2 && data.uvs.every(Number.isFinite));
  return { positions: [...data.positions], indices, ...(hasUvs ? { uvs: [...data.uvs!] } : {}), faceCount: region.size };
}
