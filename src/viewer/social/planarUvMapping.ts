import * as THREE from "three";
import type { PlacedWorldObject } from "./favoritesAndSearch";

export function createPlanarMappedGeometry(
  source: THREE.BufferGeometry,
  fallbackMapping: "default" | "planar" = "planar",
  faceMappings?: PlacedWorldObject["selectedFaceMaterials"],
): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const position = geometry.getAttribute("position");
  if (!position || position.count < 3) return geometry;
  const originalUv = geometry.getAttribute("uv");
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const size = new THREE.Vector3();
  bounds.getSize(size);
  const uv: number[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const group = geometry.groups.find((entry) => i >= entry.start && i < entry.start + entry.count);
    const materialIndex = group?.materialIndex ?? 0;
    const mapping = faceMappings?.[materialIndex]?.mappingType ?? fallbackMapping;
    if (mapping !== "planar") {
      for (let j = 0; j < 3; j++) uv.push(originalUv?.getX(i + j) ?? 0, originalUv?.getY(i + j) ?? 0);
      continue;
    }
    const a = new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i));
    const b = new THREE.Vector3(position.getX(i + 1), position.getY(i + 1), position.getZ(i + 1));
    const d = new THREE.Vector3(position.getX(i + 2), position.getY(i + 2), position.getZ(i + 2));
    const normal = b.sub(a).cross(d.sub(a)).normalize();
    const axis = Math.abs(normal.x) >= Math.abs(normal.y) && Math.abs(normal.x) >= Math.abs(normal.z) ? "x" : Math.abs(normal.y) >= Math.abs(normal.z) ? "y" : "z";
    for (let j = 0; j < 3; j++) {
      const x = position.getX(i + j), y = position.getY(i + j), z = position.getZ(i + j);
      if (axis === "x") uv.push((z - bounds.min.z) / Math.max(size.z, 1e-5), (y - bounds.min.y) / Math.max(size.y, 1e-5));
      else if (axis === "y") uv.push((x - bounds.min.x) / Math.max(size.x, 1e-5), (z - bounds.min.z) / Math.max(size.z, 1e-5));
      else uv.push((x - bounds.min.x) / Math.max(size.x, 1e-5), (y - bounds.min.y) / Math.max(size.y, 1e-5));
    }
  }
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}
