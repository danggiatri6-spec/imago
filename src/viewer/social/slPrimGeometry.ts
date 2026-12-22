import * as THREE from "three";
import type { SlPrimParams } from "./favoritesAndSearch";
import type { SlPrimShape } from "./slXmlObjectImport";

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function hollowCrossSectionPoints(shape: SlPrimShape, p: SlPrimParams): { outer: THREE.Vector2[]; holes: THREE.Vector2[][] } {
  const outer = shape === "cylinder"
    ? Array.from({ length: 32 }, (_, i) => new THREE.Vector2(Math.cos((i / 32) * Math.PI * 2) * 0.5, Math.sin((i / 32) * Math.PI * 2) * 0.5))
    : shape === "prism"
      ? [new THREE.Vector2(0, 0.5), new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5)]
      : [new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0.5, 0.5), new THREE.Vector2(-0.5, 0.5)];
  const radius = Math.max(0.02, 0.5 * clamp(Math.max(p.holeSize ?? 0, (p.hollow ?? 0) / 100), 0, 0.95));
  const kind = p.hollowShape ?? "circle";
  const hole = kind === "square"
    ? [new THREE.Vector2(-radius, -radius), new THREE.Vector2(radius, -radius), new THREE.Vector2(radius, radius), new THREE.Vector2(-radius, radius)]
    : kind === "triangle"
      ? [new THREE.Vector2(0, radius), new THREE.Vector2(-radius, -radius), new THREE.Vector2(radius, -radius)]
      : Array.from({ length: 32 }, (_, i) => {
          const angle = -(i / 32) * Math.PI * 2;
          return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
        });
  return { outer, holes: [hole] };
}

function hollowExtrusionGeometry(shape: SlPrimShape, p: SlPrimParams): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  if (shape === "cylinder") {
    outer.absarc(0, 0, 0.5, 0, Math.PI * 2, false);
  } else if (shape === "prism") {
    outer.moveTo(0, 0.5);
    outer.lineTo(-0.5, -0.5);
    outer.lineTo(0.5, -0.5);
    outer.closePath();
  } else {
    outer.moveTo(-0.5, -0.5);
    outer.lineTo(0.5, -0.5);
    outer.lineTo(0.5, 0.5);
    outer.lineTo(-0.5, 0.5);
    outer.closePath();
  }
  const inner = new THREE.Path();
  const radius = Math.max(0.02, 0.5 * clamp(Math.max(p.holeSize ?? 0, (p.hollow ?? 0) / 100), 0, 0.95));
  const kind = p.hollowShape ?? "circle";
  if (kind === "square") {
    inner.moveTo(-radius, -radius);
    inner.lineTo(radius, -radius);
    inner.lineTo(radius, radius);
    inner.lineTo(-radius, radius);
    inner.closePath();
  } else if (kind === "triangle") {
    inner.moveTo(0, radius);
    inner.lineTo(-radius, -radius);
    inner.lineTo(radius, -radius);
    inner.closePath();
  } else {
    inner.absarc(0, 0, radius, 0, Math.PI * 2, true);
  }
  outer.holes.push(inner);
  const geometry = new THREE.ExtrudeGeometry(outer, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 32,
    steps: 1,
  });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

function baseGeometry(shape: SlPrimShape, p: SlPrimParams): THREE.BufferGeometry {
  const radial = 32;
  const hollow = clamp((p.hollow ?? 0) / 100, 0, 0.95);
  const hole = clamp(Math.max(p.holeSize ?? 0, hollow), 0, 0.95);
  if (hole > 0.001 && (shape === "box" || shape === "cylinder" || shape === "prism")) {
    return hollowExtrusionGeometry(shape, p);
  }
  if ((shape === "cylinder" || shape === "tube") && hole > 0.001) {
    const inner = Math.max(0.015, 0.5 * hole);
    return new THREE.LatheGeometry([
      new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0.5, 0.5),
      new THREE.Vector2(inner, 0.5), new THREE.Vector2(inner, -0.5),
    ], radial);
  }
  switch (shape) {
    case "box": return new THREE.BoxGeometry(1, 1, 1, 8, 8, 8);
    case "sphere": return new THREE.SphereGeometry(0.5, radial, Math.max(8, Math.floor(radial * 0.7)));
    case "hemi-sphere": return new THREE.SphereGeometry(0.5, radial, Math.max(8, Math.floor(radial * 0.7)), 0, Math.PI * 2, 0, Math.PI / 2);
    case "cylinder": return new THREE.CylinderGeometry(0.5, 0.5, 1, radial, 12, false);
    case "tube": return new THREE.CylinderGeometry(0.5, 0.5, 1, radial, 12, true);
    case "cone": return new THREE.ConeGeometry(0.5, 1, radial, 12);
    case "hemi-cylinder": return new THREE.CylinderGeometry(0.5, 0.5, 0.5, radial, 8, false);
    case "hemi-cone": return new THREE.ConeGeometry(0.5, 0.5, radial, 8);
    case "prism": return new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 8);
    case "pyramid":
    case "hemi-pyramid": return new THREE.ConeGeometry(0.5, shape === "pyramid" ? 1 : 0.5, 4, 1);
    case "tetrahedron": return new THREE.TetrahedronGeometry(0.62, 0);
    case "torus":
    case "ring": {
      const arc = Math.PI * 2 * clamp(p.revolutions ?? 1, 0.1, 4);
      return new THREE.TorusGeometry(0.34, shape === "ring" ? 0.12 : 0.16, 12, radial, arc);
    }
    // Legacy imported SL/OpenSim tree/grass prims still need a drawable fallback.
    // These simple meshes are compatibility placeholders, not vegetation assets.
    case "tree": return new THREE.ConeGeometry(0.48, 1, 7, 4);
    case "grass": return new THREE.ConeGeometry(0.32, 1, 3, 3);
    case "sculpt": return new THREE.SphereGeometry(0.5, radial, 24);
  }
}

/** Build topology-aware triangle indices for an RGB sculpt grid.
 * SL-style sphere/cylinder maps wrap longitude; torus maps wrap both axes.
 * This is an Imago preview topology, not a byte-for-byte OpenSim sculpt decoder.
 */
export function buildSculptGridIndices(width: number, height: number, sculptType: NonNullable<SlPrimParams["sculptType"]> = "plane"): number[] {
  const w = Math.max(2, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const wrapX = sculptType === "sphere" || sculptType === "cylinder" || sculptType === "torus";
  const wrapY = sculptType === "torus";
  const cellsX = wrapX ? w : w - 1;
  const cellsY = wrapY ? h : h - 1;
  const indices: number[] = [];
  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      const nx = (x + 1) % w;
      const ny = (y + 1) % h;
      const a = y * w + x;
      const b = y * w + nx;
      const c = ny * w + x;
      const d = ny * w + nx;
      indices.push(a, c, b, b, c, d);
    }
  }
  return indices;
}

export function buildParametricPrimGeometry(shape: SlPrimShape, params?: SlPrimParams): THREE.BufferGeometry {
  const p: SlPrimParams = params ?? {};
  const geometry = baseGeometry(shape, p).toNonIndexed();
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  const pathB = clamp(p.pathCutBegin ?? 0, 0, 0.99);
  const pathE = clamp(p.pathCutEnd ?? 1, pathB + 0.01, 1);
  const sliceB = clamp(p.sliceBegin ?? 0, 0, 0.99);
  const sliceE = clamp(p.sliceEnd ?? 1, sliceB + 0.01, 1);
  const twistB = THREE.MathUtils.degToRad(clamp(p.twistBegin ?? 0, -360, 360));
  const twistE = THREE.MathUtils.degToRad(clamp(p.twistEnd ?? 0, -360, 360));
  const taperX = clamp(p.taperX ?? 0, -1, 1);
  const taperY = clamp(p.taperY ?? 0, -1, 1);
  const shearX = clamp(p.shearX ?? 0, -1, 1);
  const shearY = clamp(p.shearY ?? 0, -1, 1);
  const skew = clamp(p.skew ?? 0, -1, 1);
  const radiusOffset = clamp(p.radiusOffset ?? 0, -1, 1);
  const hollowPathCaps = clamp(Math.max(p.holeSize ?? 0, (p.hollow ?? 0) / 100), 0, 0.95) > 0.001 && (shape === "box" || shape === "cylinder" || shape === "prism");

  const keep: number[] = [];
  const keepUvs: number[] = [];
  const outputGroups: Array<{ start: number; count: number; materialIndex: number }> = [];
  const sourceGroups = geometry.groups;

  const sourceMaterialIndexAt = (vertexOffset: number): number => {
    const group = sourceGroups.find((g) => vertexOffset >= g.start && vertexOffset < g.start + g.count);
    if (group && sourceGroups.length > 1) return group.materialIndex ?? 0;
    // Single-material primitives (notably spheres) still need selectable surface regions.
    const ax = pos.getX(vertexOffset), ay = pos.getY(vertexOffset), az = pos.getZ(vertexOffset);
    const bx = pos.getX(vertexOffset + 1), by = pos.getY(vertexOffset + 1), bz = pos.getZ(vertexOffset + 1);
    const cx = pos.getX(vertexOffset + 2), cy = pos.getY(vertexOffset + 2), cz = pos.getZ(vertexOffset + 2);
    const ab = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const ac = new THREE.Vector3(cx - ax, cy - ay, cz - az);
    const normal = ab.cross(ac).normalize();
    const nx = Math.abs(normal.x), ny = Math.abs(normal.y), nz = Math.abs(normal.z);
    if (nx >= ny && nx >= nz) return normal.x >= 0 ? 0 : 1;
    if (ny >= nx && ny >= nz) return normal.y >= 0 ? 2 : 3;
    return normal.z >= 0 ? 4 : 5;
  };

  type ClipVertex = { x: number; y: number; z: number; u: number; v: number; path: number; slice: number };
  const interpolate = (a: ClipVertex, b: ClipVertex, t: number): ClipVertex => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    u: a.u + (b.u - a.u) * t,
    v: a.v + (b.v - a.v) * t,
    path: a.path + (b.path - a.path) * t,
    slice: a.slice + (b.slice - a.slice) * t,
  });
  const clipPolygon = (polygon: ClipVertex[], key: "path" | "slice", bound: number, keepAbove: boolean): ClipVertex[] => {
    if (!polygon.length) return [];
    const output: ClipVertex[] = [];
    let previous = polygon[polygon.length - 1]!;
    let previousInside = keepAbove ? previous[key] >= bound : previous[key] <= bound;
    for (const current of polygon) {
      const currentInside = keepAbove ? current[key] >= bound : current[key] <= bound;
      if (currentInside !== previousInside) {
        const denominator = current[key] - previous[key];
        const t = Math.abs(denominator) < 1e-9 ? 0 : clamp((bound - previous[key]) / denominator, 0, 1);
        output.push(interpolate(previous, current, t));
      }
      if (currentInside) output.push(current);
      previous = current;
      previousInside = currentInside;
    }
    return output;
  };

  const pathCapSegments = new Map<number, Array<[[number, number, number], [number, number, number]]>>();
  const transformVertex = (vertex: ClipVertex): [number, number, number] => {
    const t = vertex.path;
    const twist = twistB + (twistE - twistB) * t;
    const taperScaleX = Math.max(0.02, 1 + (t - 0.5) * 2 * taperX);
    const taperScaleY = Math.max(0.02, 1 + (t - 0.5) * 2 * taperY);
    const radialScale = Math.max(0.02, 1 + radiusOffset * (t - 0.5) * 2);
    const sx = vertex.x * taperScaleX * radialScale;
    const sz = vertex.z * taperScaleY * radialScale;
    const cos = Math.cos(twist), sin = Math.sin(twist);
    return [
      sx * cos - sz * sin + shearX * (t - 0.5) + skew * (t - 0.5),
      vertex.y,
      sx * sin + sz * cos + shearY * (t - 0.5),
    ];
  };
  for (let i = 0; i < pos.count; i += 3) {
    const vertices: ClipVertex[] = [];
    const angles: number[] = [];
    for (let j = 0; j < 3; j++) {
      const k = i + j;
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      angles.push(Math.atan2(z, x) / (Math.PI * 2) + 0.5);
      vertices.push({
        x, y, z,
        u: uv?.getX(k) ?? 0,
        v: uv?.getY(k) ?? 0,
        path: clamp(y + 0.5, 0, 1),
        slice: 0,
      });
    }
    // Unwrap angular coordinates around the first vertex so triangles crossing
    // the -PI/PI seam are clipped as one continuous polygon.
    const anchor = angles[0]!;
    for (let j = 0; j < 3; j++) {
      let angle = angles[j]!;
      while (angle - anchor > 0.5) angle -= 1;
      while (angle - anchor < -0.5) angle += 1;
      vertices[j]!.slice = angle;
    }
    const sliceMid = (sliceB + sliceE) * 0.5;
    const shift = Math.round(sliceMid - anchor);
    for (const vertex of vertices) vertex.slice += shift;

    let polygon = vertices;
    polygon = clipPolygon(polygon, "path", pathB, true);
    polygon = clipPolygon(polygon, "path", pathE, false);
    polygon = clipPolygon(polygon, "slice", sliceB, true);
    polygon = clipPolygon(polygon, "slice", sliceE, false);
    if (polygon.length < 3) continue;

    // Record the clipped surface perimeter on each path plane. These segments
    // are stitched into closed contours and triangulated as real cap faces.
    if (!hollowPathCaps) for (const boundary of [pathB, pathE]) {
      const segments = pathCapSegments.get(boundary) ?? [];
      for (let edge = 0; edge < polygon.length; edge++) {
        const current = polygon[edge]!;
        const next = polygon[(edge + 1) % polygon.length]!;
        if (Math.abs(current.path - boundary) < 1e-6 && Math.abs(next.path - boundary) < 1e-6) {
          segments.push([transformVertex(current), transformVertex(next)]);
        }
      }
      pathCapSegments.set(boundary, segments);
    }

    const materialIndex = sourceMaterialIndexAt(i);
    for (let fan = 1; fan < polygon.length - 1; fan++) {
      const tri = [polygon[0]!, polygon[fan]!, polygon[fan + 1]!];
      const outputStart = keep.length / 3;
      for (const vertex of tri) {
        const [x, y, z] = transformVertex(vertex);
        keep.push(x, y, z);
        keepUvs.push(vertex.u, vertex.v);
      }
      const previous = outputGroups[outputGroups.length - 1];
      if (previous && previous.materialIndex === materialIndex && previous.start + previous.count === outputStart) {
        previous.count += 3;
      } else {
        outputGroups.push({ start: outputStart, count: 3, materialIndex });
      }
    }
  }

  // Close both PathCut ends. Segment loops are nested so Hollow openings
  // become triangulation holes rather than accidentally being filled solid.
  for (const [boundary, segments] of pathCapSegments) {
    const pointKey = (point: [number, number, number]) => `${point[0].toFixed(5)},${point[2].toFixed(5)}`;
    const points = new Map<string, [number, number, number]>();
    const adjacency = new Map<string, string[]>();
    for (const [a, b] of segments) {
      const ka = pointKey(a), kb = pointKey(b);
      if (ka === kb) continue;
      points.set(ka, a);
      points.set(kb, b);
      adjacency.set(ka, [...(adjacency.get(ka) ?? []), kb]);
      adjacency.set(kb, [...(adjacency.get(kb) ?? []), ka]);
    }
    const edgeKey = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;
    const usedEdges = new Set<string>();
    const loops: string[][] = [];
    for (const [startKey, neighbors] of adjacency) {
      for (const first of neighbors) {
        if (usedEdges.has(edgeKey(startKey, first))) continue;
        const loop = [startKey];
        let previous = startKey, current = first;
        usedEdges.add(edgeKey(previous, current));
        let guard = 0;
        while (current !== startKey && guard++ < segments.length + 4) {
          loop.push(current);
          const next = (adjacency.get(current) ?? []).find((candidate) => candidate !== previous && !usedEdges.has(edgeKey(current, candidate)));
          if (!next) break;
          previous = current;
          current = next;
          usedEdges.add(edgeKey(previous, current));
        }
        if (current === startKey && loop.length >= 3) loops.push(loop);
      }
    }
    const areaOf = (loop: string[]) => {
      let area = 0;
      for (let i = 0; i < loop.length; i++) {
        const a = points.get(loop[i]!)!, b = points.get(loop[(i + 1) % loop.length]!)!;
        area += a[0] * b[2] - b[0] * a[2];
      }
      return area * 0.5;
    };
    const contains = (loop: string[], x: number, z: number) => {
      let inside = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = points.get(loop[i]!)!, b = points.get(loop[j]!)!;
        if ((a[2] > z) !== (b[2] > z) && x < ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2]) + a[0]) inside = !inside;
      }
      return inside;
    };
    const orderedLoops = loops.map((loop) => ({ loop, area: Math.abs(areaOf(loop)) })).sort((a, b) => b.area - a.area);
    for (let index = 0; index < orderedLoops.length; index++) {
      const outer = orderedLoops[index]!.loop;
      const probe = points.get(outer[0]!)!;
      const parentCount = orderedLoops.slice(0, index).filter((candidate) => contains(candidate.loop, probe[0], probe[2])).length;
      if (parentCount % 2 !== 0) continue;
      const holeLoops = orderedLoops.slice(index + 1)
        .filter((candidate) => {
          const childProbe = points.get(candidate.loop[0]!)!;
          return contains(outer, childProbe[0], childProbe[2]) &&
            orderedLoops.slice(index + 1, orderedLoops.indexOf(candidate)).every((middle) => !contains(middle.loop, childProbe[0], childProbe[2]));
        })
        .map((candidate) => candidate.loop);
      const holes = holeLoops.map((loop) => loop.map((key) => new THREE.Vector2(points.get(key)![0], points.get(key)![2])));
      const contour = outer.map((key) => new THREE.Vector2(points.get(key)![0], points.get(key)![2]));
      const triangles = THREE.ShapeUtils.triangulateShape(contour, holes);
      const flattenedKeys = [outer, ...holeLoops].flat();
      for (const triangle of triangles) {
        const triPoints = triangle.map((vertexIndex) => {
          const key = flattenedKeys[vertexIndex]!;
          return points.get(key)!;
        });
        const ab = new THREE.Vector3().subVectors(new THREE.Vector3(...triPoints[1]!), new THREE.Vector3(...triPoints[0]!));
        const ac = new THREE.Vector3().subVectors(new THREE.Vector3(...triPoints[2]!), new THREE.Vector3(...triPoints[0]!));
        const normalY = ab.cross(ac).y;
        const order = boundary === pathB ? (normalY > 0 ? [0, 2, 1] : [0, 1, 2]) : (normalY < 0 ? [0, 2, 1] : [0, 1, 2]);
        const outputStart = keep.length / 3;
        for (const corner of order) {
          const point = triPoints[corner]!;
          keep.push(point[0], point[1], point[2]);
          keepUvs.push(point[0] + 0.5, point[2] + 0.5);
        }
        const previousGroup = outputGroups[outputGroups.length - 1];
        if (previousGroup && previousGroup.materialIndex === 0 && previousGroup.start + previousGroup.count === outputStart) {
          previousGroup.count += 3;
        } else {
          outputGroups.push({ start: outputStart, count: 3, materialIndex: 0 });
        }
      }
    }
  }

  if (hollowPathCaps) {
    const { outer, holes } = hollowCrossSectionPoints(shape, p);
    const triangles = THREE.ShapeUtils.triangulateShape(outer.map((point) => point.clone()), holes.map((hole) => hole.map((point) => point.clone())));
    const flattened = [outer, ...holes].flat();
    for (const boundary of [pathB, pathE]) {
      for (const triangle of triangles) {
        const triPoints = triangle.map((index) => flattened[index]!);
        const transformed = triPoints.map((point) => transformVertex({
          x: point.x,
          y: boundary - 0.5,
          z: point.y,
          u: point.x + 0.5,
          v: point.y + 0.5,
          path: boundary,
          slice: 0,
        }));
        const ab = new THREE.Vector3().subVectors(new THREE.Vector3(...transformed[1]!), new THREE.Vector3(...transformed[0]!));
        const ac = new THREE.Vector3().subVectors(new THREE.Vector3(...transformed[2]!), new THREE.Vector3(...transformed[0]!));
        const normalY = ab.cross(ac).y;
        const order = boundary === pathB ? (normalY > 0 ? [0, 2, 1] : [0, 1, 2]) : (normalY < 0 ? [0, 2, 1] : [0, 1, 2]);
        const outputStart = keep.length / 3;
        for (const corner of order) {
          const point = transformed[corner]!;
          keep.push(point[0], point[1], point[2]);
          keepUvs.push(triPoints[corner]!.x + 0.5, triPoints[corner]!.y + 0.5);
        }
        const previousGroup = outputGroups[outputGroups.length - 1];
        if (previousGroup && previousGroup.materialIndex === 0 && previousGroup.start + previousGroup.count === outputStart) {
          previousGroup.count += 3;
        } else {
          outputGroups.push({ start: outputStart, count: 3, materialIndex: 0 });
        }
      }
    }
  }

  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3));
  for (const group of outputGroups) {
    result.addGroup(group.start, group.count, group.materialIndex);
  }
  if (keepUvs.length === (keep.length / 3) * 2) {
    result.setAttribute("uv", new THREE.Float32BufferAttribute(keepUvs, 2));
  }
  result.computeVertexNormals();
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}
