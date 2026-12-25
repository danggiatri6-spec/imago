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
 * water model. Irregular shorelines are approximated by an ellipse or segmented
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
  const horizontalSamples: Array<{ x: number; y: number; z: number; area: number }> = [];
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
    if (Math.abs(normal.y) / area2 >= MIN_HORIZONTAL_AREA_RATIO) {
      horizontalSamples.push({
        x: (a.x + b.x + c.x) / 3,
        y: (a.y + b.y + c.y) / 3,
        z: (a.z + b.z + c.z) / 3,
        area,
      });
    }
    bounds.expandByPoint(a); bounds.expandByPoint(b); bounds.expandByPoint(c);
  }

  if (totalArea <= 1e-8 || horizontalSamples.length === 0) return { kind: "review", reason: "网格没有有效三角面。" };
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

  const sampleArea = horizontalSamples.reduce((sum, sample) => sum + sample.area, 0);
  const meanX = horizontalSamples.reduce((sum, sample) => sum + sample.x * sample.area, 0) / sampleArea;
  const meanZ = horizontalSamples.reduce((sum, sample) => sum + sample.z * sample.area, 0) / sampleArea;
  let xx = 0, zz = 0, xz = 0;
  for (const sample of horizontalSamples) {
    const dx = sample.x - meanX, dz = sample.z - meanZ;
    xx += dx * dx * sample.area;
    zz += dz * dz * sample.area;
    xz += dx * dz * sample.area;
  }
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz);
  const axisX = Math.cos(angle), axisZ = Math.sin(angle);
  const sideX = -axisZ, sideZ = axisX;
  let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
  for (const sample of horizontalSamples) {
    const projection = (sample.x - meanX) * axisX + (sample.z - meanZ) * axisZ;
    min = Math.min(min, projection);
    max = Math.max(max, projection);
  }
  const axisLength = Math.max(0.001, max - min);
  let streamMin = Number.POSITIVE_INFINITY, streamMax = Number.NEGATIVE_INFINITY;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const z of [bounds.min.z, bounds.max.z]) {
      const projection = (x - meanX) * axisX + (z - meanZ) * axisZ;
      streamMin = Math.min(streamMin, projection);
      streamMax = Math.max(streamMax, projection);
    }
  }
  const estimatedWidth = Math.max(0.5, horizontalArea / axisLength);
  const binCount = Math.max(2, Math.min(16, Math.ceil(axisLength / Math.max(estimatedWidth * 1.5, 4))));
  const bins = Array.from({ length: binCount }, () => ({
    x: 0, y: 0, z: 0, area: 0,
  }));
  for (const sample of horizontalSamples) {
    const projection = (sample.x - meanX) * axisX + (sample.z - meanZ) * axisZ;
    const binIndex = Math.min(binCount - 1, Math.floor(((projection - min) / axisLength) * binCount));
    const bin = bins[binIndex];
    bin.x += sample.x * sample.area;
    bin.y += sample.y * sample.area;
    bin.z += sample.z * sample.area;
    bin.area += sample.area;
  }
  const centerline = bins
    .filter((bin) => bin.area > 1e-8)
    .map((bin) => ({
      x: bin.x / bin.area,
      y: bin.y / bin.area,
      z: bin.z / bin.area,
    }));
  const distinctCenterline = centerline.filter((point, index) =>
    index === 0 || Math.hypot(
      point.x - centerline[index - 1].x,
      point.z - centerline[index - 1].z,
    ) > 0.1,
  );
  const lateralValues = distinctCenterline.map((point) =>
    (point.x - meanX) * sideX + (point.z - meanZ) * sideZ,
  );
  const lateralSpread = lateralValues.length
    ? Math.max(...lateralValues) - Math.min(...lateralValues)
    : 0;
  const pathLength = distinctCenterline.slice(1).reduce((sum, point, index) =>
    sum + Math.hypot(
      point.x - distinctCenterline[index].x,
      point.z - distinctCenterline[index].z,
    ), 0);
  const widthMeters = Math.max(0.5, Math.min(
    Math.min(size.x, size.z),
    horizontalArea / Math.max(axisLength, pathLength),
  ));
  const isCurved = distinctCenterline.length >= 3 && lateralSpread > widthMeters * 0.35;
  const streamPoints = isCurved
    ? distinctCenterline
    : [
        { x: meanX + axisX * streamMin, y: levelY, z: meanZ + axisZ * streamMin },
        { x: meanX + axisX * streamMax, y: levelY, z: meanZ + axisZ * streamMax },
      ];
  const confidence = aspect >= 4 && horizontalRatio > 0.97 ? "high" : "medium";
  const reason = isCurved
    ? "检测到细长水面；已按沿主轴分段的截面面积中心拟合弯曲溪流中心线，仍建议检查分叉和急弯。"
    : "检测到细长水面；已按主轴拟合为两点溪流中心线，复杂弯曲或分叉河道需要人工增加控制点。";
  return {
    kind: "stream",
    confidence,
    reason,
    water: {
      id, name, points: streamPoints, widthMeters,
      flowSpeed: 1, foamIntensity: 0.35, shallowColor: "#38bdf8", foamColor: "#dffaff",
    },
  };
}
