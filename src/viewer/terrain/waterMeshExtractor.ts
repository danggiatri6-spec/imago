import * as THREE from "three";
import type { LakeWaterBody, StreamSplineWater } from "./waterSystemSpec";

export type WaterMeshExtraction =
  | { kind: "lake"; water: LakeWaterBody; confidence: "high" | "medium"; reason: string }
  | { kind: "stream"; water: StreamSplineWater; confidence: "high" | "medium"; reason: string }
  | { kind: "review"; reason: string };

const MIN_HORIZONTAL_AREA_RATIO = 0.88;
const MAX_VERTICAL_SPREAD_METERS = 0.45;
const MIN_EXTENT_METERS = 1.5;

/**
 * Converts a confirmed, nearly-horizontal water mesh into the editor's parametric
 * water model. Irregular shorelines are approximated by an ellipse or straight
 * spline; unsupported geometry is returned for manual review, never discarded.
 */
export function extractWaterFromMesh(
  mesh: THREE.Mesh,
  options: { id?: string; name?: string } = {},
): WaterMeshExtraction {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute("position");
  if (!position || position.count < 3) return { kind: "review", reason: "网格没有足够的顶点。" };
  const index = mesh.geometry.getIndex();
  const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
  let totalArea = 0;
  let horizontalArea = 0;
  let weightedY = 0;
  const points: THREE.Vector3[] = [];
  const bounds = new THREE.Box3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();

  for (let tri = 0; tri < triangleCount; tri++) {
    const ia = index ? index.getX(tri * 3) : tri * 3;
    const ib = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
    const ic = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
    a.fromBufferAttribute(position, ia).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(position, ib).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(position, ic).applyMatrix4(mesh.matrixWorld);
    ab.subVectors(b, a); ac.subVectors(c, a);
    normal.crossVectors(ab, ac);
    const area2 = normal.length();
    if (area2 < 1e-8) continue;
    const area = area2 * 0.5;
    totalArea += area;
    if (Math.abs(normal.y) / area2 >= MIN_HORIZONTAL_AREA_RATIO) {
      horizontalArea += area;
      const centerY = (a.y + b.y + c.y) / 3;
      weightedY += centerY * area;
    }
    points.push(a.clone(), b.clone(), c.clone());
    bounds.expandByPoint(a); bounds.expandByPoint(b); bounds.expandByPoint(c);
  }

  if (totalArea <= 1e-8 || points.length < 3) return { kind: "review", reason: "网格没有有效三角面。" };
  const horizontalRatio = horizontalArea / totalArea;
  const size = bounds.getSize(new THREE.Vector3());
  if (horizontalRatio < MIN_HORIZONTAL_AREA_RATIO) {
    return { kind: "review", reason: `水面三角形水平占比仅 ${(horizontalRatio * 100).toFixed(0)}%，可能包含岸壁、瀑布或立面。` };
  }
  if (size.y > MAX_VERTICAL_SPREAD_METERS) {
    return { kind: "review", reason: `水面高度跨度 ${size.y.toFixed(2)}m，超出平面水体容差。` };
  }
  if (size.x < MIN_EXTENT_METERS || size.z < MIN_EXTENT_METERS) {
    return { kind: "review", reason: "水面范围太小或退化，无法可靠提取。" };
  }

  const id = options.id ?? `water-${mesh.uuid}`;
  const name = options.name ?? mesh.name ?? "提取水体";
  const levelY = weightedY / horizontalArea;
  const aspect = Math.max(size.x, size.z) / Math.max(0.001, Math.min(size.x, size.z));
  if (aspect < 2.8) {
    return {
      kind: "lake",
      confidence: aspect < 1.8 && horizontalRatio > 0.97 ? "high" : "medium",
      reason: "检测到近水平、紧凑的水面；已按边界范围近似为椭圆湖面，复杂岸线需在编辑器中调整。",
      water: {
        id, name, centerX: (bounds.min.x + bounds.max.x) * 0.5, centerZ: (bounds.min.z + bounds.max.z) * 0.5,
        radiusX: size.x * 0.5, radiusZ: size.z * 0.5, waterLevelY: levelY,
        shallowColor: "#38bdf8", deepColor: "#0c4a6e", opacity: 0.85,
      },
    };
  }

  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanZ = points.reduce((sum, point) => sum + point.z, 0) / points.length;
  let xx = 0, zz = 0, xz = 0;
  for (const point of points) {
    const dx = point.x - meanX, dz = point.z - meanZ;
    xx += dx * dx; zz += dz * dz; xz += dx * dz;
  }
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz);
  const axisX = Math.cos(angle), axisZ = Math.sin(angle);
  let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const projection = (point.x - meanX) * axisX + (point.z - meanZ) * axisZ;
    min = Math.min(min, projection);
    max = Math.max(max, projection);
  }
  const pointA = { x: meanX + axisX * min, y: levelY, z: meanZ + axisZ * min };
  const pointB = { x: meanX + axisX * max, y: levelY, z: meanZ + axisZ * max };
  return {
    kind: "stream",
    confidence: aspect >= 4 && horizontalRatio > 0.97 ? "high" : "medium",
    reason: "检测到细长水面；已按主轴拟合为两点溪流中心线，弯曲河道需要人工增加控制点。",
    water: {
      id, name, points: [pointA, pointB], widthMeters: Math.min(size.x, size.z),
      flowSpeed: 1, foamIntensity: 0.35, shallowColor: "#38bdf8", foamColor: "#dffaff",
    },
  };
}
