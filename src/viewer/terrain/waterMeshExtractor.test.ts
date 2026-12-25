import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { extractWaterFromMesh } from "./waterMeshExtractor";

function makePlane(width: number, depth: number, y = 2): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, depth, 4, 4);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, y, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  return mesh;
}

function makeCurvedStream(points: Array<[number, number]>, width = 2): THREE.Mesh {
  const positions: number[] = [];
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - previous[0];
    const dz = next[1] - previous[1];
    const length = Math.hypot(dx, dz) || 1;
    const offsetX = (-dz / length) * width * 0.5;
    const offsetZ = (dx / length) * width * 0.5;
    left.push([points[i][0] + offsetX, points[i][1] + offsetZ]);
    right.push([points[i][0] - offsetX, points[i][1] - offsetZ]);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = left[i], b = right[i], c = left[i + 1], d = right[i + 1];
    positions.push(
      a[0], 2, a[1], c[0], 2, c[1], b[0], 2, b[1],
      b[0], 2, b[1], c[0], 2, c[1], d[0], 2, d[1],
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  return mesh;
}

describe("GLB water mesh extraction", () => {
  it("extracts a compact horizontal mesh as an elliptical lake", () => {
    const result = extractWaterFromMesh(makePlane(20, 12), { id: "lake-a", name: "Pond" });
    expect(result.kind).toBe("lake");
    if (result.kind !== "lake") return;
    expect(result.water.radiusX).toBeCloseTo(10);
    expect(result.water.radiusZ).toBeCloseTo(6);
    expect(result.water.waterLevelY).toBeCloseTo(2);
  });

  it("fits a long horizontal mesh to a stream centerline", () => {
    const result = extractWaterFromMesh(makePlane(40, 5), { id: "stream-a", name: "River" });
    expect(result.kind).toBe("stream");
    if (result.kind !== "stream") return;
    expect(result.water.points).toHaveLength(2);
    expect(result.water.widthMeters).toBeCloseTo(5);
    expect(Math.hypot(
      result.water.points[1].x - result.water.points[0].x,
      result.water.points[1].z - result.water.points[0].z,
    )).toBeGreaterThan(35);
  });

  it("extracts a curved stream centerline from segmented water mesh cross sections", () => {
    const mesh = makeCurvedStream([
      [-20, 0], [-10, 5], [0, -5], [10, 5], [20, 0],
    ]);
    const result = extractWaterFromMesh(mesh, { id: "curved-stream", name: "Curved River" });
    expect(result.kind).toBe("stream");
    if (result.kind !== "stream") return;
    expect(result.water.points.length).toBeGreaterThanOrEqual(3);
    const zValues = result.water.points.map((point) => point.z);
    expect(Math.max(...zValues) - Math.min(...zValues)).toBeGreaterThan(5);
    expect(result.water.widthMeters).toBeGreaterThan(1);
    expect(result.water.widthMeters).toBeLessThan(3);
    mesh.geometry.dispose();
    if (mesh.material instanceof THREE.Material) mesh.material.dispose();
  });

  it("sends steep or non-planar meshes to manual review", () => {
    const geometry = new THREE.BoxGeometry(12, 4, 12);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const result = extractWaterFromMesh(mesh);
    expect(result.kind).toBe("review");
  });

  it("uses world transforms when extracting water coordinates", () => {
    const mesh = makePlane(10, 8, 0);
    mesh.position.set(30, 7, -15);
    mesh.updateMatrixWorld(true);
    const result = extractWaterFromMesh(mesh);
    expect(result.kind).toBe("lake");
    if (result.kind !== "lake") return;
    expect(result.water.centerX).toBeCloseTo(30);
    expect(result.water.centerZ).toBeCloseTo(-15);
    expect(result.water.waterLevelY).toBeCloseTo(7);
  });
});
