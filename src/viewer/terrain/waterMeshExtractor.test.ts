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
