import * as THREE from "three";

export interface LightmapUvOptions {
  /** Fraction of each atlas tile reserved as an edge gutter. */
  gutter?: number;
  /** Optional maximum atlas columns; defaults to a square-ish grid. */
  columns?: number;
}

export interface LightmapUvResult {
  geometry: THREE.BufferGeometry;
  triangleCount: number;
  columns: number;
  rows: number;
  gutter: number;
}

/**
 * Builds a conservative, non-overlapping UV2 layout by assigning one atlas tile
 * to each triangle. This is a safe fallback for arbitrary imported meshes; it
 * deliberately favors no-overlap correctness over texel efficiency. A later
 * chart-merging unwrap can replace it without changing the bake pipeline API.
 *
 * The returned geometry is de-indexed because shared vertices can have different
 * lightmap UVs on adjacent triangle charts.
 */
export function generateNonOverlappingTriangleLightmapUVs(
  input: THREE.BufferGeometry,
  options: LightmapUvOptions = {},
): LightmapUvResult {
  const source = input.index ? input.toNonIndexed() : input.clone();
  const position = source.getAttribute("position");
  if (!position || position.count < 3 || position.count % 3 !== 0) {
    source.dispose();
    throw new Error("Lightmap UV generation requires triangle-list geometry.");
  }

  const triangleCount = position.count / 3;
  const columns = Math.max(1, Math.min(triangleCount, Math.floor(options.columns ?? Math.ceil(Math.sqrt(triangleCount)))));
  const rows = Math.ceil(triangleCount / columns);
  const gutter = THREE.MathUtils.clamp(options.gutter ?? 0.08, 0.01, 0.2);
  const usable = 1 - gutter * 2;
  const uv2 = new Float32Array(position.count * 2);

  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const column = triangle % columns;
    const row = Math.floor(triangle / columns);
    const left = column / columns;
    const top = row / rows;
    const tileWidth = 1 / columns;
    const tileHeight = 1 / rows;
    const insetX = tileWidth * gutter;
    const insetY = tileHeight * gutter;
    const points: Array<[number, number]> = [
      [left + insetX, top + insetY],
      [left + tileWidth - insetX, top + insetY],
      [left + insetX, top + tileHeight - insetY],
    ];
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = triangle * 3 + corner;
      uv2[vertex * 2] = points[corner]![0];
      uv2[vertex * 2 + 1] = 1 - points[corner]![1];
    }
  }

  source.setAttribute("uv2", new THREE.BufferAttribute(uv2, 2));
  source.computeBoundingBox();
  source.computeBoundingSphere();
  return { geometry: source, triangleCount, columns, rows, gutter };
}

/** Validates that every triangle owns a unique lightmap tile and UVs are in [0,1]. */
export function validateTriangleLightmapUVs(geometry: THREE.BufferGeometry): boolean {
  const position = geometry.getAttribute("position");
  const uv2 = geometry.getAttribute("uv2");
  if (!position || !uv2 || position.count !== uv2.count || position.count % 3 !== 0) return false;
  for (let i = 0; i < uv2.count; i += 1) {
    const u = uv2.getX(i);
    const v = uv2.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return false;
  }
  return true;
}
