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

function segmentsIntersect(a: SketchPoint2, b: SketchPoint2, c: SketchPoint2, d: SketchPoint2): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  return ((o1 > EPSILON && o2 < -EPSILON) || (o1 < -EPSILON && o2 > EPSILON))
    && ((o3 > EPSILON && o4 < -EPSILON) || (o3 < -EPSILON && o4 > EPSILON));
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
  candidates.sort((a, b) => a.distance - b.distance);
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
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const y of [baseY, topY]) {
    for (const point of points) {
      positions.push(point.x, y, point.z);
      uvs.push(point.x, point.z);
    }
  }

  const indices: number[] = [];
  const contour = points.map((point) => new THREE.Vector2(point.x, point.z));
  const capTriangles = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const triangle of capTriangles) {
    // X/Z profile winding maps to -Y in world space.
    const bottom = [triangle[0]!, triangle[1]!, triangle[2]!];
    const top = [triangle[2]! + count, triangle[1]! + count, triangle[0]! + count];
    if (height > 0) indices.push(...bottom, ...top);
    else indices.push(bottom[2]!, bottom[1]!, bottom[0]!, top[2]!, top[1]!, top[0]!);
  }
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    const a = i;
    const b = next;
    const c = next + count;
    const d = i + count;
    if (height > 0) indices.push(a, d, b, b, d, c);
    else indices.push(a, b, d, b, c, d);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  // Duplicate vertices per triangle so cap/side boundaries retain crisp architectural edges.
  const flatGeometry = geometry.toNonIndexed();
  geometry.dispose();
  flatGeometry.computeVertexNormals();
  flatGeometry.computeBoundingBox();
  flatGeometry.computeBoundingSphere();
  return flatGeometry;
}
