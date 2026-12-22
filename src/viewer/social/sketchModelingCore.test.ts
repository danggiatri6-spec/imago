import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  collectPlacedObjectSnapEdges,
  collectPlacedObjectSnapVertices,
  createCircleProfile,
  createArcProfile,
  createLineProfile,
  createPolygonProfile,
  offsetSketchProfile,
  createRectangleProfile,
  pushPullProfile,
  snapSketchPoint,
  validateSketchProfile,
} from "./sketchModelingCore";

describe("sketchModelingCore", () => {
  let geometry: ReturnType<typeof pushPullProfile> | null = null;
  afterEach(() => {
    geometry?.dispose();
    geometry = null;
  });

  it("creates a rectangle profile with normalized corners", () => {
    const profile = createRectangleProfile("wall", { x: 4, z: 3 }, { x: -2, z: -1 });
    expect(profile.points).toEqual([
      { x: -2, z: -1 }, { x: 4, z: -1 }, { x: 4, z: 3 }, { x: -2, z: 3 },
    ]);
    expect(validateSketchProfile(profile.points).valid).toBe(true);
  });

  it("creates a bounded circle profile", () => {
    const profile = createCircleProfile("column", { x: 1, z: 2 }, 2, 12);
    expect(profile.points).toHaveLength(12);
    expect(profile.points[0]!.x).toBeCloseTo(3);
  });

  it("creates a valid constant-width arc profile through three points", () => {
    const profile = createArcProfile("arc-wall", { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, 0.2, 16);
    expect(profile.points).toHaveLength(34);
    expect(validateSketchProfile(profile.points).valid).toBe(true);
    const xs = profile.points.map(point => point.x);
    const zs = profile.points.map(point => point.z);
    expect(Math.max(...zs)).toBeGreaterThan(0.9);
    expect(Math.min(...xs)).toBeLessThan(-0.9);
  });

  it("rejects collinear and zero-thickness arcs", () => {
    expect(() => createArcProfile("bad", { x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 })).toThrow();
    expect(() => createArcProfile("bad", { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, 0)).toThrow();
  });

  it("rejects self-intersecting and degenerate profiles", () => {
    expect(validateSketchProfile([
      { x: 0, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }, { x: 2, z: 0 },
    ]).valid).toBe(false);
    expect(validateSketchProfile([
      { x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 },
    ]).valid).toBe(false);
    expect(validateSketchProfile([
      { x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 },
      { x: 1, z: 0 }, { x: 0, z: 2 },
    ]).valid).toBe(false);
  });

  it("collects transformed triangle edges for edge and midpoint snapping", () => {
    const scene = new THREE.Scene();
    const placed = new THREE.Group();
    placed.name = "Placed_edge-test";
    placed.position.set(5, 0, -2);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), new THREE.MeshBasicMaterial());
    placed.add(mesh);
    scene.add(placed);

    const edges = collectPlacedObjectSnapEdges(scene);
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.some((edge) => edge.a.x === 4 && edge.b.x === 6 || edge.a.x === 6 && edge.b.x === 4)).toBe(true);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it("collects transformed mesh vertices only from placed object roots", () => {
    const scene = new THREE.Scene();
    const placed = new THREE.Group();
    placed.name = "Placed_wall-1";
    placed.position.set(10, 0, -4);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), new THREE.MeshBasicMaterial());
    mesh.position.set(1, 0, 0);
    placed.add(mesh);
    scene.add(placed);
    const unrelated = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 100), new THREE.MeshBasicMaterial());
    scene.add(unrelated);

    const points = collectPlacedObjectSnapVertices(scene);
    // X/Z projection collapses the top and bottom vertices onto the same four corners.
    expect(points).toHaveLength(4);
    expect(points).toContainEqual({ x: 10, z: -5 });
    expect(points).toContainEqual({ x: 12, z: -3 });
    mesh.geometry.dispose();
    mesh.material.dispose();
    unrelated.geometry.dispose();
    unrelated.material.dispose();
  });

  it("prefers a nearby vertex over grid snapping", () => {
    const result = snapSketchPoint({ x: 1.02, z: 1.01 }, {
      tolerance: 0.1, gridSize: 1, vertices: [{ x: 1, z: 1 }],
    });
    expect(result.kind).toBe("vertex");
    expect(result.point).toEqual({ x: 1, z: 1 });
  });

  it("push/pulls a closed profile into a bounded solid", () => {
    geometry = pushPullProfile(createRectangleProfile("slab", { x: 0, z: 0 }, { x: 4, z: 3 }), 2, 1);
    expect(geometry.getAttribute("position").count).toBe(36);
    expect(geometry.index).toBeNull();
    expect(geometry.boundingBox?.min.y).toBe(1);
    expect(geometry.boundingBox?.max.y).toBe(3);
  });

  it("supports negative push/pull height", () => {
    geometry = pushPullProfile(createRectangleProfile("cutout", { x: 0, z: 0 }, { x: 1, z: 1 }), -2, 3);
    expect(geometry.boundingBox?.min.y).toBe(1);
    expect(geometry.boundingBox?.max.y).toBe(3);
  });
  it.each([2, -2])("keeps every face normal outward for push/pull height %s", (height) => {
    geometry = pushPullProfile(createRectangleProfile("normal-check", { x: -2, z: -1 }, { x: 2, z: 1 }), height, 0);
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const lowerY = Math.min(0, height);
    const upperY = Math.max(0, height);
    for (let i = 0; i < positions.count; i += 3) {
      const ax = positions.getX(i), ay = positions.getY(i), az = positions.getZ(i);
      const bx = positions.getX(i + 1), by = positions.getY(i + 1), bz = positions.getZ(i + 1);
      const cx = positions.getX(i + 2), cy = positions.getY(i + 2), cz = positions.getZ(i + 2);
      const ab = { x: bx - ax, y: by - ay, z: bz - az };
      const ac = { x: cx - ax, y: cy - ay, z: cz - az };
      const faceNormal = {
        x: ab.y * ac.z - ab.z * ac.y,
        y: ab.z * ac.x - ab.x * ac.z,
        z: ab.x * ac.y - ab.y * ac.x,
      };
      const center = { x: (ax + bx + cx) / 3, y: (ay + by + cy) / 3, z: (az + bz + cz) / 3 };
      const expected = Math.abs(center.y - lowerY) < 1e-5
        ? { x: 0, y: -1, z: 0 }
        : Math.abs(center.y - upperY) < 1e-5
          ? { x: 0, y: 1, z: 0 }
          : { x: center.x, y: 0, z: center.z };
      expect(faceNormal.x * expected.x + faceNormal.y * expected.y + faceNormal.z * expected.z).toBeGreaterThan(0);
      expect(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i))).toBeCloseTo(1);
    }
  });

  it("push/pulls a circle profile into a cylindrical mesh", () => {
    geometry = pushPullProfile(createCircleProfile("cylinder", { x: 0, z: 0 }, 2, 64), 3, 0);
    expect(geometry.boundingBox?.min.x).toBeCloseTo(-2);
    expect(geometry.boundingBox?.max.x).toBeCloseTo(2);
    expect(geometry.boundingBox?.min.z).toBeCloseTo(-2);
    expect(geometry.boundingBox?.max.z).toBeCloseTo(2);
    expect(geometry.boundingBox?.max.y).toBe(3);
    expect(geometry.getAttribute("position").count).toBeGreaterThan(300);
  });

  it("uses wall-local UVs for side faces", () => {
    geometry = pushPullProfile(createRectangleProfile("uv-check", { x: 0, z: 0 }, { x: 4, z: 3 }), 2, 0);
    const uv = geometry.getAttribute("uv");
    const position = geometry.getAttribute("position");
    const sideUvs: Array<[number, number]> = [];
    for (let i = 0; i < position.count; i += 3) {
      const ax = position.getX(i), ay = position.getY(i), az = position.getZ(i);
      const bx = position.getX(i + 1), by = position.getY(i + 1), bz = position.getZ(i + 1);
      const cx = position.getX(i + 2), cy = position.getY(i + 2), cz = position.getZ(i + 2);
      const ab = { x: bx - ax, y: by - ay, z: bz - az };
      const ac = { x: cx - ax, y: cy - ay, z: cz - az };
      const normalY = ab.z * ac.x - ab.x * ac.z;
      if (Math.abs(normalY) < 1e-6) {
        sideUvs.push([uv.getX(i), uv.getY(i)], [uv.getX(i + 1), uv.getY(i + 1)], [uv.getX(i + 2), uv.getY(i + 2)]);
      }
    }
    expect(Math.max(...sideUvs.map(([u]) => u))).toBeGreaterThanOrEqual(4);
    expect(Math.max(...sideUvs.map(([, v]) => v))).toBe(2);
  });


  it("creates and validates a freeform polygon profile", () => {
    const profile = createPolygonProfile("room", [
      { x: 0, z: 0 }, { x: 5, z: 0 }, { x: 4, z: 3 }, { x: 1, z: 4 },
      { x: 0, z: 0 },
    ]);
    expect(profile.kind).toBe("polygon");
    expect(profile.points).toHaveLength(4);
    expect(validateSketchProfile(profile.points).valid).toBe(true);
  });

  it("creates a thin profile from a line segment for wall-like Push/Pull", () => {
    const profile = createLineProfile("line-wall", { x: 0, z: 0 }, { x: 4, z: 0 }, 0.2);
    expect(profile.points).toHaveLength(4);
    expect(profile.points.map(point => point.z)).toEqual(expect.arrayContaining([-0.1, 0.1]));
    expect(Math.max(...profile.points.map(point => point.x))).toBeCloseTo(4);
    expect(Math.min(...profile.points.map(point => point.x))).toBeCloseTo(0);
    expect(validateSketchProfile(profile.points).valid).toBe(true);
  });

  it("rejects zero-length and invalid-thickness line profiles", () => {
    expect(() => createLineProfile("bad", { x: 1, z: 1 }, { x: 1, z: 1 })).toThrow();
    expect(() => createLineProfile("bad", { x: 0, z: 0 }, { x: 1, z: 0 }, 0)).toThrow();
  });

  it("offsets a rectangle outward and inward by a metric distance", () => {
    const source = createRectangleProfile("wall", { x: 0, z: 0 }, { x: 4, z: 3 });
    const outer = offsetSketchProfile(source, 0.25);
    const inner = offsetSketchProfile(source, -0.25);
    expect(outer.points.map((point) => point.x)).toEqual(expect.arrayContaining([-0.25, 4.25]));
    expect(outer.points.map((point) => point.z)).toEqual(expect.arrayContaining([-0.25, 3.25]));
    expect(inner.points.map((point) => point.x)).toEqual(expect.arrayContaining([0.25, 3.75]));
    expect(inner.points.map((point) => point.z)).toEqual(expect.arrayContaining([0.25, 2.75]));
  });

  it("rejects offsets that collapse a narrow profile", () => {
    const narrow = createRectangleProfile("narrow", { x: 0, z: 0 }, { x: 1, z: 1 });
    expect(() => offsetSketchProfile(narrow, -0.6)).toThrow();
  });

});
