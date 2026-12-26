import * as THREE from "three";

/** Creator sketch geometry uses world X/Z as the drawing plane and world Y as height. */
export interface SketchPoint2 {
  x: number;
  z: number;
}

export interface SketchProfile {
  id: string;
  kind: "rectangle" | "circle" | "polygon";
  points: SketchPoint2[];
  closed: true;
}

export type SketchSnapKind = "vertex" | "edge" | "midpoint" | "grid" | "axis";

export interface SketchSnapResult {
  point: SketchPoint2;
  kind: SketchSnapKind;
  distance: number;
}

export interface SketchSnapOptions {
  tolerance: number;
  gridSize?: number;
  vertices?: SketchPoint2[];
  edges?: Array<{ a: SketchPoint2; b: SketchPoint2 }>;
  axisOrigin?: SketchPoint2;
  axisLock?: "x" | "z" | null;
}

/**
 * Collects actual world-space vertices from placed Creator objects. The scan is
 * deliberately restricted to Placed_* roots so terrain, avatars and scene décor
 * do not become accidental CAD snap targets.
 */
export function collectPlacedObjectSnapVertices(
  scene: THREE.Object3D,
  maxVertices = 5000,
): SketchPoint2[] {
  const points: SketchPoint2[] = [];
  const seen = new Set<string>();
  const world = new THREE.Vector3();
  scene.updateMatrixWorld(true);

  scene.traverse((root) => {
    if (!root.name.startsWith("Placed_")) return;
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (materials.some((material) => "wireframe" in material && material.wireframe === true)) return;
      const position = mesh.geometry.getAttribute("position");
      if (!position) return;
      for (let index = 0; index < position.count && points.length < maxVertices; index += 1) {
        world.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
        const point = { x: world.x, z: world.z };
        if (!finitePoint(point)) continue;
        const key = `${Math.round(point.x * 1000)}:${Math.round(point.z * 1000)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        points.push(point);
      }
    });
  });
  return points;
}

/** Collect unique projected triangle edges for midpoint and nearest-edge snapping. */
export function collectPlacedObjectSnapEdges(
  scene: THREE.Object3D,
  maxEdges = 10000,
): Array<{ a: SketchPoint2; b: SketchPoint2 }> {
  const edges: Array<{ a: SketchPoint2; b: SketchPoint2 }> = [];
  const seen = new Set<string>();
  const a3 = new THREE.Vector3();
  const b3 = new THREE.Vector3();
  scene.updateMatrixWorld(true);

  scene.traverse((root) => {
    if (!root.name.startsWith("Placed_") || edges.length >= maxEdges) return;
    root.traverse((node) => {
      if (edges.length >= maxEdges) return;
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const position = mesh.geometry.getAttribute("position");
      if (!position) return;
      const index = mesh.geometry.getIndex();
      const count = index ? index.count : position.count;
      for (let i = 0; i + 2 < count && edges.length < maxEdges; i += 3) {
        const ids = [0, 1, 2].map((offset) => index ? index.getX(i + offset) : i + offset);
        for (let side = 0; side < 3 && edges.length < maxEdges; side += 1) {
          const from = ids[side]!;
          const to = ids[(side + 1) % 3]!;
          a3.fromBufferAttribute(position, from).applyMatrix4(mesh.matrixWorld);
          b3.fromBufferAttribute(position, to).applyMatrix4(mesh.matrixWorld);
          const a = { x: a3.x, z: a3.z };
          const b = { x: b3.x, z: b3.z };
          if (!finitePoint(a) || !finitePoint(b) || distance2(a, b) <= EPSILON) continue;
          const keyA = `${Math.round(a.x * 1000)}:${Math.round(a.z * 1000)}`;
          const keyB = `${Math.round(b.x * 1000)}:${Math.round(b.z * 1000)}`;
          const key = keyA < keyB ? `${keyA}|${keyB}` : `${keyB}|${keyA}`;
          if (seen.has(key)) continue;
          seen.add(key);
          edges.push({ a, b });
        }
      }
    });
  });
  return edges;
}

const EPSILON = 1e-8;

function finitePoint(point: SketchPoint2): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function distance2(a: SketchPoint2, b: SketchPoint2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function signedArea(points: SketchPoint2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function orientation(a: SketchPoint2, b: SketchPoint2, c: SketchPoint2): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function pointOnSegment(point: SketchPoint2, a: SketchPoint2, b: SketchPoint2): boolean {
  return Math.abs(orientation(a, b, point)) <= EPSILON
    && point.x >= Math.min(a.x, b.x) - EPSILON
    && point.x <= Math.max(a.x, b.x) + EPSILON
    && point.z >= Math.min(a.z, b.z) - EPSILON
    && point.z <= Math.max(a.z, b.z) + EPSILON;
}

function segmentsIntersect(a: SketchPoint2, b: SketchPoint2, c: SketchPoint2, d: SketchPoint2): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  const proper = ((o1 > EPSILON && o2 < -EPSILON) || (o1 < -EPSILON && o2 > EPSILON))
    && ((o3 > EPSILON && o4 < -EPSILON) || (o3 < -EPSILON && o4 > EPSILON));
  return proper
    || (Math.abs(o1) <= EPSILON && pointOnSegment(c, a, b))
    || (Math.abs(o2) <= EPSILON && pointOnSegment(d, a, b))
    || (Math.abs(o3) <= EPSILON && pointOnSegment(a, c, d))
    || (Math.abs(o4) <= EPSILON && pointOnSegment(b, c, d));
}

/** Rejects degenerate and self-intersecting profiles before they reach the mesh kernel. */
export function validateSketchProfile(points: SketchPoint2[]): { valid: boolean; reason?: string } {
  if (points.length < 3) return { valid: false, reason: "A closed profile needs at least three points." };
  if (points.some((point) => !finitePoint(point))) return { valid: false, reason: "Profile coordinates must be finite." };
  for (let i = 0; i < points.length; i += 1) {
    if (distance2(points[i]!, points[(i + 1) % points.length]!) <= EPSILON) {
      return { valid: false, reason: "Profile contains a zero-length edge." };
    }
  }
  if (Math.abs(signedArea(points)) <= EPSILON) return { valid: false, reason: "Profile area is zero." };
  for (let i = 0; i < points.length; i += 1) {
    const previous = points[(i - 1 + points.length) % points.length]!;
    const current = points[i]!;
    const next = points[(i + 1) % points.length]!;
    const incomingX = current.x - previous.x;
    const incomingZ = current.z - previous.z;
    const outgoingX = next.x - current.x;
    const outgoingZ = next.z - current.z;
    if (
      Math.abs(orientation(previous, current, next)) <= EPSILON
      && incomingX * outgoingX + incomingZ * outgoingZ < -EPSILON
    ) {
      return { valid: false, reason: "Profile contains overlapping adjacent edges." };
    }
  }
  for (let i = 0; i < points.length; i += 1) {
    const iNext = (i + 1) % points.length;
    for (let j = i + 1; j < points.length; j += 1) {
      const jNext = (j + 1) % points.length;
      if (i === j || iNext === j || jNext === i) continue;
      if (segmentsIntersect(points[i]!, points[iNext]!, points[j]!, points[jNext]!)) {
        return { valid: false, reason: "Profile edges intersect." };
      }
    }
  }
  return { valid: true };
}

export function createRectangleProfile(
  id: string,
  start: SketchPoint2,
  end: SketchPoint2,
): SketchProfile {
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minZ = Math.min(start.z, end.z);
  const maxZ = Math.max(start.z, end.z);
  return {
    id,
    kind: "rectangle",
    closed: true,
    points: [
      { x: minX, z: minZ },
      { x: maxX, z: minZ },
      { x: maxX, z: maxZ },
      { x: minX, z: maxZ },
    ],
  };
}

export function createCircleProfile(
  id: string,
  center: SketchPoint2,
  radius: number,
  segments = 48,
): SketchProfile {
  if (!finitePoint(center) || !Number.isFinite(radius) || radius <= 0) {
    throw new Error("Circle center and radius must be finite, and radius must be positive.");
  }
  const count = Math.max(8, Math.min(256, Math.floor(segments)));
  return {
    id,
    kind: "circle",
    closed: true,
    points: Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2;
      return { x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius };
    }),
  };
}

/**
 * Builds a constant-width swept profile along the circular arc through three points.
 * The middle point selects the sweep direction; the result is a closed polygon.
 */
export function createArcProfile(
  id: string,
  start: SketchPoint2,
  through: SketchPoint2,
  end: SketchPoint2,
  thickness = 0.1,
  segments = 24,
): SketchProfile {
  if (![start.x, start.z, through.x, through.z, end.x, end.z, thickness].every(Number.isFinite)
    || thickness <= EPSILON) {
    throw new Error("Arc points must be finite and thickness must be positive.");
  }
  const determinant = 2 * (
    start.x * (through.z - end.z)
    + through.x * (end.z - start.z)
    + end.x * (start.z - through.z)
  );
  if (Math.abs(determinant) <= EPSILON) {
    throw new Error("Arc points must not be collinear.");
  }
  const startSq = start.x * start.x + start.z * start.z;
  const throughSq = through.x * through.x + through.z * through.z;
  const endSq = end.x * end.x + end.z * end.z;
  const center = {
    x: (startSq * (through.z - end.z) + throughSq * (end.z - start.z) + endSq * (start.z - through.z)) / determinant,
    z: (startSq * (end.x - through.x) + throughSq * (start.x - end.x) + endSq * (through.x - start.x)) / determinant,
  };
  const radius = distance2(center, start);
  if (!Number.isFinite(radius) || radius <= thickness / 2) {
    throw new Error("Arc radius must be larger than half its thickness.");
  }
  const angle = (point: SketchPoint2) => Math.atan2(point.z - center.z, point.x - center.x);
  const startAngle = angle(start);
  const throughAngle = angle(through);
  const endAngle = angle(end);
  const tau = Math.PI * 2;
  const ccw = (value: number) => (value % tau + tau) % tau;
  const ccwSweep = ccw(endAngle - startAngle);
  const throughSweep = ccw(throughAngle - startAngle);
  const sweep = throughSweep <= ccwSweep + EPSILON ? ccwSweep : ccwSweep - tau;
  if (Math.abs(sweep) <= EPSILON || Math.abs(sweep) >= tau - EPSILON) {
    throw new Error("Arc sweep is invalid.");
  }
  const count = Math.max(4, Math.min(256, Math.floor(segments)));
  const centerline = Array.from({ length: count + 1 }, (_, index) => {
    const theta = startAngle + sweep * index / count;
    return { x: center.x + Math.cos(theta) * radius, z: center.z + Math.sin(theta) * radius };
  });
  const half = thickness / 2;
  const left: SketchPoint2[] = [];
  const right: SketchPoint2[] = [];
  for (let index = 0; index < centerline.length; index += 1) {
    const previous = centerline[Math.max(0, index - 1)]!;
    const next = centerline[Math.min(centerline.length - 1, index + 1)]!;
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz);
    if (length <= EPSILON) throw new Error("Arc contains a degenerate segment.");
    const nx = -dz / length * half;
    const nz = dx / length * half;
    const point = centerline[index]!;
    left.push({ x: point.x + nx, z: point.z + nz });
    right.push({ x: point.x - nx, z: point.z - nz });
  }
  return createPolygonProfile(id, [...left, ...right.reverse()]);
}

function closestPointOnSegment(point: SketchPoint2, a: SketchPoint2, b: SketchPoint2): SketchPoint2 {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq <= EPSILON
    ? 0
    : THREE.MathUtils.clamp(((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq, 0, 1);
  return { x: a.x + dx * t, z: a.z + dz * t };
}

/** Chooses the nearest eligible geometric snap; grid snapping is the final fallback. */
export function snapSketchPoint(point: SketchPoint2, options: SketchSnapOptions): SketchSnapResult {
  const candidates: SketchSnapResult[] = [];
  const add = (candidate: SketchPoint2, kind: SketchSnapKind) => {
    const distance = distance2(point, candidate);
    if (distance <= options.tolerance) candidates.push({ point: candidate, kind, distance });
  };
  for (const vertex of options.vertices ?? []) add(vertex, "vertex");
  for (const edge of options.edges ?? []) {
    add({ x: (edge.a.x + edge.b.x) / 2, z: (edge.a.z + edge.b.z) / 2 }, "midpoint");
    add(closestPointOnSegment(point, edge.a, edge.b), "edge");
  }
  if (options.axisOrigin && options.axisLock) {
    add(
      options.axisLock === "x"
        ? { x: point.x, z: options.axisOrigin.z }
        : { x: options.axisOrigin.x, z: point.z },
      "axis",
    );
  }
  const priority: Record<SketchSnapKind, number> = {
    vertex: 0,
    midpoint: 1,
    edge: 2,
    axis: 3,
    grid: 4,
  };
  candidates.sort((a, b) => {
    const delta = a.distance - b.distance;
    return Math.abs(delta) > 1e-6 ? delta : priority[a.kind] - priority[b.kind];
  });
  if (candidates[0]) return candidates[0];

  const grid = options.gridSize ?? 0;
  if (grid > 0 && Number.isFinite(grid)) {
    const snapped = {
      x: Math.round(point.x / grid) * grid,
      z: Math.round(point.z / grid) * grid,
    };
    return { point: snapped, kind: "grid", distance: distance2(point, snapped) };
  }
  return { point: { ...point }, kind: "grid", distance: 0 };
}

/**
 * Extrudes a simple closed X/Z profile into a closed solid along world Y.
 * This is a first-stage prism kernel; holes and arbitrary face topology are intentionally
 * handled by later modeling operations rather than silently producing invalid caps.
 */
export function pushPullProfile(
  profile: SketchProfile,
  height: number,
  baseY = 0,
): THREE.BufferGeometry {
  const validation = validateSketchProfile(profile.points);
  if (!validation.valid) throw new Error(validation.reason);
  if (!Number.isFinite(height) || Math.abs(height) <= EPSILON || !Number.isFinite(baseY)) {
    throw new Error("Push/Pull height must be finite and non-zero.");
  }

  const points = [...profile.points];
  if (signedArea(points) < 0) points.reverse();
  const count = points.length;
  const topY = baseY + height;
  const lowerY = Math.min(baseY, topY);
  const upperY = Math.max(baseY, topY);
  const positions: number[] = [];
  const uvs: number[] = [];

  const addTriangle = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    uvA: THREE.Vector2,
    uvB: THREE.Vector2,
    uvC: THREE.Vector2,
    expectedNormal: THREE.Vector3,
  ) => {
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const vertices = normal.dot(expectedNormal) >= 0 ? [a, b, c] : [a, c, b];
    const texCoords = normal.dot(expectedNormal) >= 0 ? [uvA, uvB, uvC] : [uvA, uvC, uvB];
    for (let i = 0; i < 3; i += 1) {
      const vertex = vertices[i]!;
      const uv = texCoords[i]!;
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(uv.x, uv.y);
    }
  };

  const contour = points.map((point) => new THREE.Vector2(point.x, point.z));
  const capTriangles = THREE.ShapeUtils.triangulateShape(contour, []);
  const bottomNormal = new THREE.Vector3(0, -1, 0);
  const topNormal = new THREE.Vector3(0, 1, 0);
  for (const triangle of capTriangles) {
    const tri = triangle.map((index) => points[index]!) as [SketchPoint2, SketchPoint2, SketchPoint2];
    const lower = tri.map((point) => new THREE.Vector3(point.x, lowerY, point.z)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const upper = tri.map((point) => new THREE.Vector3(point.x, upperY, point.z)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const capUv = tri.map((point) => new THREE.Vector2(point.x, point.z)) as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
    addTriangle(lower[0], lower[1], lower[2], capUv[0], capUv[1], capUv[2], bottomNormal);
    addTriangle(upper[0], upper[1], upper[2], capUv[0], capUv[1], capUv[2], topNormal);
  }

  let perimeter = 0;
  const edgeOffsets = [0];
  for (let i = 0; i < count; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % count]!;
    perimeter += distance2(a, b);
    edgeOffsets.push(perimeter);
  }
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    const a = points[i]!;
    const b = points[next]!;
    const edgeLength = distance2(a, b);
    const outward = new THREE.Vector3(b.z - a.z, 0, -(b.x - a.x)).normalize();
    const lowerA = new THREE.Vector3(a.x, lowerY, a.z);
    const lowerB = new THREE.Vector3(b.x, lowerY, b.z);
    const upperA = new THREE.Vector3(a.x, upperY, a.z);
    const upperB = new THREE.Vector3(b.x, upperY, b.z);
    const u0 = edgeOffsets[i]!;
    const u1 = u0 + edgeLength;
    const v0 = 0;
    const v1 = upperY - lowerY;
    addTriangle(
      lowerA, upperA, lowerB,
      new THREE.Vector2(u0, v0), new THREE.Vector2(u0, v1), new THREE.Vector2(u1, v0),
      outward,
    );
    addTriangle(
      lowerB, upperA, upperB,
      new THREE.Vector2(u1, v0), new THREE.Vector2(u0, v1), new THREE.Vector2(u1, v1),
      outward,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}


/** Creates a validated freeform closed profile from points drawn in the Creator viewport. */
export function createPolygonProfile(id: string, points: SketchPoint2[]): SketchProfile {
  const normalized = points.length > 1
    && distance2(points[0]!, points[points.length - 1]!) <= EPSILON
    ? points.slice(0, -1)
    : [...points];
  const validation = validateSketchProfile(normalized);
  if (!validation.valid) throw new Error(validation.reason);
  return { id, kind: "polygon", closed: true, points: normalized.map((point) => ({ ...point })) };
}

/** Creates a thin rectangular profile from a two-point line, suitable for wall-like Push/Pull. */
export function createLineProfile(
  id: string,
  start: SketchPoint2,
  end: SketchPoint2,
  thickness = 0.05,
): SketchProfile {
  if (![start.x, start.z, end.x, end.z, thickness].every(Number.isFinite)
    || thickness <= EPSILON
    || distance2(start, end) <= EPSILON) {
    throw new Error("Line requires two distinct finite points and a positive thickness.");
  }
  const half = thickness / 2;
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  const nx = -dz / length * half;
  const nz = dx / length * half;
  return createPolygonProfile(id, [
    { x: start.x + nx, z: start.z + nz },
    { x: end.x + nx, z: end.z + nz },
    { x: end.x - nx, z: end.z - nz },
    { x: start.x - nx, z: start.z - nz },
  ]);
}

function lineIntersection(
  a: SketchPoint2,
  directionA: SketchPoint2,
  b: SketchPoint2,
  directionB: SketchPoint2,
): SketchPoint2 | null {
  const cross = directionA.x * directionB.z - directionA.z * directionB.x;
  if (Math.abs(cross) <= EPSILON) return null;
  const delta = { x: b.x - a.x, z: b.z - a.z };
  const t = (delta.x * directionB.z - delta.z * directionB.x) / cross;
  return { x: a.x + directionA.x * t, z: a.z + directionA.z * t };
}

/**
 * Offsets a simple polygon in the X/Z plane. Positive distance expands outward;
 * negative distance offsets inward. Invalid/self-intersecting results are rejected.
 */
export function offsetSketchProfile(profile: SketchProfile, distance: number): SketchProfile {
  const sourceValidation = validateSketchProfile(profile.points);
  if (!sourceValidation.valid) throw new Error(sourceValidation.reason);
  if (!Number.isFinite(distance) || Math.abs(distance) <= EPSILON) {
    throw new Error("Offset distance must be finite and non-zero.");
  }

  const points = profile.points;
  if (distance < 0) {
    // Reject an inward offset once it reaches half the narrowest polygon span.
    // Without this guard, parallel edges can cross and create a misleading
    // second, apparently-valid polygon on the other side of the collapse.
    let minimumSpan = Number.POSITIVE_INFINITY;
    for (let index = 0; index < points.length; index += 1) {
      const a = points[index]!;
      const b = points[(index + 1) % points.length]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      const nx = -dz / length;
      const nz = dx / length;
      const projections = points.map((point) => point.x * nx + point.z * nz);
      minimumSpan = Math.min(minimumSpan, Math.max(...projections) - Math.min(...projections));
    }
    if (Math.abs(distance) * 2 >= minimumSpan - EPSILON) {
      throw new Error("Inward offset collapses the profile's narrowest span.");
    }
  }
  const orientationSign = signedArea(points) >= 0 ? 1 : -1;
  const shiftedEdges = points.map((point, index) => {
    const next = points[(index + 1) % points.length]!;
    const dx = next.x - point.x;
    const dz = next.z - point.z;
    const length = Math.hypot(dx, dz);
    const outward = { x: orientationSign * dz / length, z: -orientationSign * dx / length };
    return {
      point: { x: point.x + outward.x * distance, z: point.z + outward.z * distance },
      direction: { x: dx, z: dz },
    };
  });

  const offsetPoints = points.map((_, index) => {
    const previous = shiftedEdges[(index - 1 + shiftedEdges.length) % shiftedEdges.length]!;
    const current = shiftedEdges[index]!;
    const intersection = lineIntersection(previous.point, previous.direction, current.point, current.direction);
    if (!intersection) throw new Error("Offset is undefined at a parallel or collapsed corner.");
    return intersection;
  });
  const validation = validateSketchProfile(offsetPoints);
  if (!validation.valid) throw new Error(`Offset would create invalid geometry: ${validation.reason}`);

  const sourceArea = Math.abs(signedArea(points));
  const offsetArea = Math.abs(signedArea(offsetPoints));
  if (distance < 0 && offsetArea >= sourceArea - EPSILON) {
    throw new Error("Inward offset collapses or reverses the profile.");
  }
  return { id: `${profile.id}-offset`, kind: "polygon", closed: true, points: offsetPoints };
}
