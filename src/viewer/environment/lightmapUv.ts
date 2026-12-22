import * as THREE from "three";

export interface LightmapUvOptions {
  /** Fraction of each chart tile reserved as an edge gutter. */
  gutter?: number;
  /** Optional maximum atlas columns; defaults to a square-ish grid. */
  columns?: number;
  /** Minimum face-normal dot product for joining adjacent faces. */
  normalThreshold?: number;
  /** Maximum distance from a chart's representative plane, relative to mesh size. */
  planarityTolerance?: number;
}

export interface LightmapUvResult {
  geometry: THREE.BufferGeometry;
  triangleCount: number;
  chartCount: number;
  columns: number;
  rows: number;
  gutter: number;
}

type FaceRecord = {
  vertices: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  normal: THREE.Vector3;
  center: THREE.Vector3;
};

const POSITION_EPSILON = 1e-5;

function isVisibleInHierarchy(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function isAvatarOrPeerHierarchy(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.isAvatar === true || current.name === "RemotePeersLayer") return true;
    current = current.parent;
  }
  return false;
}

function isSkinnedOrMorphed(mesh: THREE.Mesh): boolean {
  return Boolean((mesh as THREE.Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh)
    || (mesh.morphTargetInfluences?.length ?? 0) > 0;
}

/**
 * Raycaster treats a mesh as one collider, so every slot must be opaque or
 * transparent faces in a mixed-material mesh would incorrectly block light.
 */
function hasOpaqueMaterialSlots(mesh: THREE.Mesh): boolean {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (materials.length === 0) return false;
  return materials.every((material) => {
    if (!material) return false;
    const candidate = material as THREE.Material & {
      transmission?: number;
      alphaTest?: number;
      alphaMap?: THREE.Texture | null;
      wireframe?: boolean;
    };
    return candidate.visible
      && !candidate.transparent
      && candidate.opacity >= 0.99
      && (candidate.alphaTest ?? 0) <= 0
      && !candidate.alphaMap
      && !(candidate.clippingPlanes?.length)
      && !candidate.wireframe
      && !(typeof candidate.transmission === "number" && candidate.transmission > 0);
  });
}

/** Static, visible, non-avatar, fully opaque geometry that can block light reliably. */
function isStaticOpaqueCaster(mesh: THREE.Mesh): boolean {
  if (isSkinnedOrMorphed(mesh)) return false;
  if (!isVisibleInHierarchy(mesh)) return false;
  if (isAvatarOrPeerHierarchy(mesh)) return false;
  return hasOpaqueMaterialSlots(mesh);
}

/**
 * Keeps conservative candidates that can cast reliable opaque hard shadows.
 * Runtime-driven avatar/peer hierarchies, skinned or morphed meshes, non-shadow
 * casters, and materials requiring per-pixel transparency are excluded because
 * this CPU Raycaster baker does not evaluate animation or texture alpha.
 */
export function filterLightmapOccluders(objects: THREE.Object3D[]): THREE.Object3D[] {
  return objects.filter((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.castShadow) return false;
    return isStaticOpaqueCaster(mesh);
  });
}

function collectOccluderMaterials(objects: THREE.Object3D[]): THREE.Material[] {
  const materials: THREE.Material[] = [];
  for (const object of objects) {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const slots = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of slots) {
        if (material && !materials.includes(material)) materials.push(material);
      }
    });
  }
  return materials;
}

/**
 * Raycasts occluders as double-sided colliders. THREE.Mesh.raycast honours each
 * material's `side`, so single-sided walls would otherwise let light leak
 * through their back faces. Sides are flipped only for this synchronous
 * intersection and restored before returning, so no rendered frame observes it.
 */
function intersectOccluders(
  raycaster: THREE.Raycaster,
  objects: THREE.Object3D[],
  materials: THREE.Material[],
): THREE.Intersection[] {
  const restore: Array<{ material: THREE.Material; side: THREE.Side }> = [];
  for (const material of materials) {
    if (material.side === THREE.DoubleSide) continue;
    restore.push({ material, side: material.side });
    material.side = THREE.DoubleSide;
  }
  try {
    return raycaster.intersectObjects(objects, true);
  } finally {
    for (const entry of restore) entry.material.side = entry.side;
  }
}

/**
 * Builds the collider list for one bake. The baked mesh itself is included when
 * self-shadowing is enabled so concave single meshes shadow their own folds;
 * the ray origin is already biased along the light direction, so coplanar faces
 * of the baked triangle are not re-hit.
 */
function buildShadowObjects(mesh: THREE.Mesh, occluders: THREE.Object3D[], selfShadow: boolean): THREE.Object3D[] {
  const shadowObjects = occluders.filter((object) => object !== mesh && object.visible);
  if (selfShadow && isStaticOpaqueCaster(mesh)) shadowObjects.push(mesh);
  return shadowObjects;
}

function positionKey(point: THREE.Vector3): string {
  return `${Math.round(point.x / POSITION_EPSILON)},${Math.round(point.y / POSITION_EPSILON)},${Math.round(point.z / POSITION_EPSILON)}`;
}

function edgeKey(a: THREE.Vector3, b: THREE.Vector3): string {
  const ka = positionKey(a);
  const kb = positionKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

/**
 * Creates UV2 charts by joining edge-adjacent, consistently oriented,
 * approximately coplanar triangles. Each chart receives its own padded atlas
 * tile and uses a planar projection, substantially reducing wasted texels on
 * ordinary walls, floors, and other broad surfaces compared with one tile per
 * triangle. Highly curved or folded surfaces are split into separate charts.
 *
 * The geometry is de-indexed because chart boundaries may require UV seams.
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
  const faces: FaceRecord[] = [];
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const vertices = [0, 1, 2].map((corner) => {
      const value = new THREE.Vector3().fromBufferAttribute(position, triangle * 3 + corner);
      bounds.expandByPoint(value);
      return value;
    }) as FaceRecord["vertices"];
    const normal = new THREE.Vector3().subVectors(vertices[1], vertices[0])
      .cross(new THREE.Vector3().subVectors(vertices[2], vertices[0]));
    if (normal.lengthSq() > 1e-16) normal.normalize();
    faces.push({
      vertices,
      normal,
      center: vertices[0].clone().add(vertices[1]).add(vertices[2]).multiplyScalar(1 / 3),
    });
  }

  const parent = faces.map((_, index) => index);
  const find = (value: number): number => {
    let root = value;
    while (parent[root] !== root) root = parent[root]!;
    while (parent[value] !== value) {
      const next = parent[value]!;
      parent[value] = root;
      value = next;
    }
    return root;
  };
  const join = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const edges = new Map<string, number[]>();
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    const vertices = faces[faceIndex]!.vertices;
    for (let edge = 0; edge < 3; edge += 1) {
      const key = edgeKey(vertices[edge]!, vertices[(edge + 1) % 3]!);
      const adjacent = edges.get(key) ?? [];
      adjacent.push(faceIndex);
      edges.set(key, adjacent);
    }
  }

  const normalThreshold = THREE.MathUtils.clamp(options.normalThreshold ?? 0.985, -1, 1);
  const meshSize = Math.max(bounds.getSize(point).length(), 1);
  const planeTolerance = meshSize * Math.max(0, options.planarityTolerance ?? 1e-4);
  for (const adjacent of edges.values()) {
    if (adjacent.length !== 2) continue;
    const a = adjacent[0]!, b = adjacent[1]!;
    const faceA = faces[a]!, faceB = faces[b]!;
    if (faceA.normal.lengthSq() < 0.5 || faceB.normal.lengthSq() < 0.5) continue;
    if (faceA.normal.dot(faceB.normal) < normalThreshold) continue;
    const planeDistance = Math.abs(faceA.normal.dot(
      new THREE.Vector3().subVectors(faceB.center, faceA.vertices[0]),
    ));
    if (planeDistance <= planeTolerance) join(a, b);
  }

  const chartFaces = new Map<number, number[]>();
  for (let face = 0; face < triangleCount; face += 1) {
    const root = find(face);
    const members = chartFaces.get(root) ?? [];
    members.push(face);
    chartFaces.set(root, members);
  }
  const charts = [...chartFaces.values()];
  const columns = Math.max(1, Math.min(charts.length, Math.floor(options.columns ?? Math.ceil(Math.sqrt(charts.length)))));
  const rows = Math.ceil(charts.length / columns);
  const gutter = THREE.MathUtils.clamp(options.gutter ?? 0.08, 0.01, 0.2);
  const uv1 = new Float32Array(position.count * 2);

  charts.forEach((members, chartIndex) => {
    const normal = new THREE.Vector3();
    const origin = faces[members[0]!]!.vertices[0]!;
    for (const faceIndex of members) normal.add(faces[faceIndex]!.normal);
    if (normal.lengthSq() < 1e-12) normal.copy(faces[members[0]!]!.normal);
    normal.normalize();
    const reference = Math.abs(normal.y) < 0.9
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
    const axisU = new THREE.Vector3().crossVectors(reference, normal).normalize();
    const axisV = new THREE.Vector3().crossVectors(normal, axisU).normalize();
    const projected = new Map<number, Array<[number, number]>>();
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (const faceIndex of members) {
      const values = faces[faceIndex]!.vertices.map((vertex) => {
        const relative = new THREE.Vector3().subVectors(vertex, origin);
        const u = relative.dot(axisU), v = relative.dot(axisV);
        minU = Math.min(minU, u); maxU = Math.max(maxU, u);
        minV = Math.min(minV, v); maxV = Math.max(maxV, v);
        return [u, v] as [number, number];
      });
      projected.set(faceIndex, values);
    }
    const width = Math.max(maxU - minU, 1e-8);
    const height = Math.max(maxV - minV, 1e-8);
    const column = chartIndex % columns;
    const row = Math.floor(chartIndex / columns);
    const tileWidth = 1 / columns, tileHeight = 1 / rows;
    // Preserve physical texel aspect, accounting for rectangular atlas tiles.
    const projectedAspect = width / height;
    const tileAspect = tileWidth / tileHeight;
    const uvAspect = projectedAspect / tileAspect;
    const aspectU = uvAspect >= 1 ? 1 : uvAspect;
    const aspectV = uvAspect >= 1 ? 1 / uvAspect : 1;
    for (const faceIndex of members) {
      const values = projected.get(faceIndex)!;
      for (let corner = 0; corner < 3; corner += 1) {
        const [u, v] = values[corner]!;
        // Preserve chart proportions in texel space, not merely normalized UV space.
        const localU = 0.5 + ((u - minU) / width - 0.5) * aspectU;
        const localV = 0.5 + ((v - minV) / height - 0.5) * aspectV;
        const vertexIndex = faceIndex * 3 + corner;
        uv1[vertexIndex * 2] = (column + gutter + localU * (1 - 2 * gutter)) * tileWidth;
        uv1[vertexIndex * 2 + 1] = 1 - (row + gutter + localV * (1 - 2 * gutter)) * tileHeight;
      }
    }
  });

  const lightmapUv = new THREE.BufferAttribute(uv1, 2);
  source.setAttribute("uv1", lightmapUv);
  source.setAttribute("uv2", lightmapUv);
  source.computeBoundingBox();
  source.computeBoundingSphere();
  return { geometry: source, triangleCount, chartCount: charts.length, columns, rows, gutter };
}

/** Validates that UV2 exists, matches the triangle-list vertex count, and stays in [0,1]. */
export function validateTriangleLightmapUVs(geometry: THREE.BufferGeometry): boolean {
  const position = geometry.getAttribute("position");
  const uv2 = geometry.getAttribute("uv1") ?? geometry.getAttribute("uv2");
  if (!position || !uv2 || position.count !== uv2.count || position.count % 3 !== 0) return false;
  for (let i = 0; i < uv2.count; i += 1) {
    const u = uv2.getX(i);
    const v = uv2.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return false;
  }
  return true;
}


export interface DirectionalLightBakeSource {
  /** Direction from the shaded surface toward the light, in world space. */
  direction: [number, number, number];
  color?: string;
  intensity?: number;
  /**
   * Mirrors THREE.DirectionalLight.castShadow. When false the light still
   * contributes direct lighting but no occlusion rays are cast, so the bake
   * matches a realtime light that does not project shadows.
   */
  castShadow?: boolean;
}

export interface DirectionalLightBakeOptions {
  resolution?: number;
  ambientIntensity?: number;
  lights?: DirectionalLightBakeSource[];
  shadowBias?: number;
  /**
   * Let the baked mesh occlude itself so concave single meshes shadow their own
   * folds. Defaults to true; disable to keep the previous "other objects only"
   * behaviour.
   */
  selfShadow?: boolean;
}

/**
 * CPU lightmap baker for a single mesh with non-overlapping uv2 charts.
 * Rasterizes each UV2 triangle and evaluates ambient + directional Lambert
 * lighting. Optional scene objects cast hard shadows through THREE.Raycaster.
 * The output is a real RGBA DataTexture suitable for MeshStandardMaterial.lightMap.
 */
export function bakeDirectionalLightmap(
  mesh: THREE.Mesh,
  occluders: THREE.Object3D[] = [],
  options: DirectionalLightBakeOptions = {},
): THREE.DataTexture {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const uv2 = geometry.getAttribute("uv1") ?? geometry.getAttribute("uv2");
  if (!position || !uv2 || position.count !== uv2.count || position.count % 3 !== 0) {
    throw new Error("Lightmap baking requires de-indexed triangle geometry with matching uv1/uv2.");
  }
  if (!validateTriangleLightmapUVs(geometry)) {
    throw new Error("Lightmap baking requires valid uv2 coordinates.");
  }
  const resolution = Math.floor(options.resolution ?? 256);
  if (!Number.isFinite(resolution) || resolution < 16 || resolution > 2048) {
    throw new Error("Lightmap resolution must be between 16 and 2048 pixels.");
  }
  const ambient = THREE.MathUtils.clamp(options.ambientIntensity ?? 0.22, 0, 1);
  const bias = Math.max(0.0001, options.shadowBias ?? 0.015);
  const sources = (options.lights ?? [{ direction: [-0.35, 0.82, 0.44] as [number, number, number], color: "#fff3dc", intensity: 1 }])
    .map((light) => {
      const direction = new THREE.Vector3(...light.direction);
      if (!Number.isFinite(direction.lengthSq()) || direction.lengthSq() < 1e-10) {
        throw new Error("Directional light direction must be a finite non-zero vector.");
      }
      return {
        direction: direction.normalize(),
        color: new THREE.Color(light.color ?? "#ffffff"),
        intensity: THREE.MathUtils.clamp(light.intensity ?? 1, 0, 8),
        castShadow: light.castShadow !== false,
      };
    });
  const pixels = new Uint8Array(resolution * resolution * 4);
  const raycaster = new THREE.Raycaster();
  const shadowObjects = buildShadowObjects(mesh, occluders, options.selfShadow !== false);
  const occluderMaterials = collectOccluderMaterials(shadowObjects);
  const worldPosition = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  mesh.updateWorldMatrix(true, false);
  normalMatrix.getNormalMatrix(mesh.matrixWorld);
  const localPositions = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const worldPositions = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const uvPoints: Array<[number, number]> = [[0, 0], [0, 0], [0, 0]];
  const vertexNormals = geometry.getAttribute("normal");
  const localNormals = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  for (let triangle = 0; triangle < position.count / 3; triangle += 1) {
    for (let corner = 0; corner < 3; corner += 1) {
      const index = triangle * 3 + corner;
      localPositions[corner]!.fromBufferAttribute(position, index);
      worldPositions[corner]!.copy(localPositions[corner]!).applyMatrix4(mesh.matrixWorld);
      uvPoints[corner] = [uv2.getX(index), uv2.getY(index)];
      if (vertexNormals) localNormals[corner]!.fromBufferAttribute(vertexNormals, index);
    }
    const [a, b, c] = uvPoints;
    const denom = (b![1] - c![1]) * (a![0] - c![0]) + (c![0] - b![0]) * (a![1] - c![1]);
    if (Math.abs(denom) < 1e-10) continue;
    const minX = Math.max(0, Math.floor(Math.min(a![0], b![0], c![0]) * resolution));
    const maxX = Math.min(resolution - 1, Math.ceil(Math.max(a![0], b![0], c![0]) * resolution));
    const minY = Math.max(0, Math.floor((1 - Math.max(a![1], b![1], c![1])) * resolution));
    const maxY = Math.min(resolution - 1, Math.ceil((1 - Math.min(a![1], b![1], c![1])) * resolution));

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const u = (x + 0.5) / resolution;
        const v = 1 - (y + 0.5) / resolution;
        const wa = ((b![1] - c![1]) * (u - c![0]) + (c![0] - b![0]) * (v - c![1])) / denom;
        const wb = ((c![1] - a![1]) * (u - c![0]) + (a![0] - c![0]) * (v - c![1])) / denom;
        const wc = 1 - wa - wb;
        if (wa < -1e-5 || wb < -1e-5 || wc < -1e-5) continue;

        worldPosition.copy(worldPositions[0]!).multiplyScalar(wa)
          .addScaledVector(worldPositions[1]!, wb).addScaledVector(worldPositions[2]!, wc);
        if (vertexNormals) {
          worldNormal.copy(localNormals[0]!).multiplyScalar(wa)
            .addScaledVector(localNormals[1]!, wb).addScaledVector(localNormals[2]!, wc)
            .applyMatrix3(normalMatrix).normalize();
        } else {
          worldNormal.subVectors(worldPositions[1]!, worldPositions[0]!)
            .cross(new THREE.Vector3().subVectors(worldPositions[2]!, worldPositions[0]!)).normalize();
        }

        let red = ambient, green = ambient, blue = ambient;
        for (const light of sources) {
          const lambert = Math.max(0, worldNormal.dot(light.direction));
          if (lambert <= 0) continue;
          let visible = true;
          if (light.castShadow && shadowObjects.length) {
            raycaster.set(worldPosition.clone().addScaledVector(light.direction, bias), light.direction);
            raycaster.near = 0;
            raycaster.far = Infinity;
            visible = !intersectOccluders(raycaster, shadowObjects, occluderMaterials).some((hit) => hit.distance > bias * 0.25);
          }
          if (visible) {
            const amount = lambert * light.intensity;
            red += light.color.r * amount;
            green += light.color.g * amount;
            blue += light.color.b * amount;
          }
        }
        const offset = (y * resolution + x) * 4;
        pixels[offset] = Math.round(THREE.MathUtils.clamp(red, 0, 1) * 255);
        pixels[offset + 1] = Math.round(THREE.MathUtils.clamp(green, 0, 1) * 255);
        pixels[offset + 2] = Math.round(THREE.MathUtils.clamp(blue, 0, 1) * 255);
        pixels[offset + 3] = 255;
      }
    }
  }

  const texture = new THREE.DataTexture(pixels, resolution, resolution, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  // Rasterization stores v=1 in the first (top) row; match that UV orientation.
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  texture.name = `BakedLightmap_${mesh.name || "Mesh"}`;
  return texture;
}


export interface AsyncDirectionalLightBakeOptions extends DirectionalLightBakeOptions {
  /** Abort the bake before or between scanline batches. */
  signal?: AbortSignal;
  /** Number of triangle scanlines processed before yielding to the browser. */
  rowsPerYield?: number;
  /** Completed raster candidate texels and total raster candidate texels. */
  onProgress?: (completed: number, total: number) => void;
}

function throwIfBakeAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error("Lightmap baking was cancelled.");
    error.name = "AbortError";
    throw error;
  }
}

function createLightmapDataTexture(pixels: Uint8Array, resolution: number, meshName: string): THREE.DataTexture {
  const texture = new THREE.DataTexture(pixels, resolution, resolution, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  // Rasterization stores v=1 in the first (top) row; match that UV orientation.
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  texture.name = `BakedLightmap_${meshName || "Mesh"}`;
  return texture;
}

/**
 * Cooperative CPU lightmap baker. Work is split into scanline batches so the
 * browser can paint and process input between batches. Cancellation never
 * returns a partially baked texture.
 */
export async function bakeDirectionalLightmapAsync(
  mesh: THREE.Mesh,
  occluders: THREE.Object3D[] = [],
  options: AsyncDirectionalLightBakeOptions = {},
): Promise<THREE.DataTexture> {
  throwIfBakeAborted(options.signal);
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const uv2 = geometry.getAttribute("uv1") ?? geometry.getAttribute("uv2");
  if (!position || !uv2 || position.count !== uv2.count || position.count % 3 !== 0) {
    throw new Error("Lightmap baking requires de-indexed triangle geometry with matching uv1/uv2.");
  }
  if (!validateTriangleLightmapUVs(geometry)) {
    throw new Error("Lightmap baking requires valid uv2 coordinates.");
  }
  const resolution = Math.floor(options.resolution ?? 256);
  if (!Number.isFinite(resolution) || resolution < 16 || resolution > 2048) {
    throw new Error("Lightmap resolution must be between 16 and 2048 pixels.");
  }
  const rowsPerYield = Math.floor(options.rowsPerYield ?? 4);
  if (!Number.isFinite(rowsPerYield) || rowsPerYield < 1 || rowsPerYield > 128) {
    throw new Error("Lightmap rowsPerYield must be between 1 and 128.");
  }
  const ambient = THREE.MathUtils.clamp(options.ambientIntensity ?? 0.22, 0, 1);
  const bias = Math.max(0.0001, options.shadowBias ?? 0.015);
  const sources = (options.lights ?? [{ direction: [-0.35, 0.82, 0.44] as [number, number, number], color: "#fff3dc", intensity: 1 }])
    .map((light) => {
      const direction = new THREE.Vector3(...light.direction);
      if (!Number.isFinite(direction.lengthSq()) || direction.lengthSq() < 1e-10) {
        throw new Error("Directional light direction must be a finite non-zero vector.");
      }
      return {
        direction: direction.normalize(),
        color: new THREE.Color(light.color ?? "#ffffff"),
        intensity: THREE.MathUtils.clamp(light.intensity ?? 1, 0, 8),
        castShadow: light.castShadow !== false,
      };
    });

  const triangleCount = position.count / 3;
  let totalSamples = 0;
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const offset = triangle * 3;
    const ax = uv2.getX(offset), ay = uv2.getY(offset);
    const bx = uv2.getX(offset + 1), by = uv2.getY(offset + 1);
    const cx = uv2.getX(offset + 2), cy = uv2.getY(offset + 2);
    const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx) * resolution));
    const maxX = Math.min(resolution - 1, Math.ceil(Math.max(ax, bx, cx) * resolution));
    const minY = Math.max(0, Math.floor((1 - Math.max(ay, by, cy)) * resolution));
    const maxY = Math.min(resolution - 1, Math.ceil((1 - Math.min(ay, by, cy)) * resolution));
    if (Math.abs(denom) >= 1e-10 && maxY >= minY && maxX >= minX) totalSamples += (maxX - minX + 1) * (maxY - minY + 1);
  }

  const pixels = new Uint8Array(resolution * resolution * 4);
  const raycaster = new THREE.Raycaster();
  const shadowObjects = buildShadowObjects(mesh, occluders, options.selfShadow !== false);
  const occluderMaterials = collectOccluderMaterials(shadowObjects);
  const worldPosition = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  mesh.updateWorldMatrix(true, false);
  normalMatrix.getNormalMatrix(mesh.matrixWorld);
  const localPositions = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const worldPositions = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const localNormals = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const uvPoints: Array<[number, number]> = [[0, 0], [0, 0], [0, 0]];
  const vertexNormals = geometry.getAttribute("normal");
  let completedSamples = 0;
  let rowsSinceYield = 0;

  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    throwIfBakeAborted(options.signal);
    const offset = triangle * 3;
    for (let corner = 0; corner < 3; corner += 1) {
      const index = offset + corner;
      localPositions[corner]!.fromBufferAttribute(position, index);
      worldPositions[corner]!.copy(localPositions[corner]!).applyMatrix4(mesh.matrixWorld);
      uvPoints[corner] = [uv2.getX(index), uv2.getY(index)];
      if (vertexNormals) localNormals[corner]!.fromBufferAttribute(vertexNormals, index);
    }
    const [a, b, c] = uvPoints;
    const denom = (b![1] - c![1]) * (a![0] - c![0]) + (c![0] - b![0]) * (a![1] - c![1]);
    const minX = Math.max(0, Math.floor(Math.min(a![0], b![0], c![0]) * resolution));
    const maxX = Math.min(resolution - 1, Math.ceil(Math.max(a![0], b![0], c![0]) * resolution));
    const minY = Math.max(0, Math.floor((1 - Math.max(a![1], b![1], c![1])) * resolution));
    const maxY = Math.min(resolution - 1, Math.ceil((1 - Math.min(a![1], b![1], c![1])) * resolution));
    if (Math.abs(denom) < 1e-10 || maxY < minY || maxX < minX) continue;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const u = (x + 0.5) / resolution;
        const v = 1 - (y + 0.5) / resolution;
        const wa = ((b![1] - c![1]) * (u - c![0]) + (c![0] - b![0]) * (v - c![1])) / denom;
        const wb = ((c![1] - a![1]) * (u - c![0]) + (a![0] - c![0]) * (v - c![1])) / denom;
        const wc = 1 - wa - wb;
        if (wa < -1e-5 || wb < -1e-5 || wc < -1e-5) continue;

        worldPosition.copy(worldPositions[0]!).multiplyScalar(wa)
          .addScaledVector(worldPositions[1]!, wb).addScaledVector(worldPositions[2]!, wc);
        if (vertexNormals) {
          worldNormal.copy(localNormals[0]!).multiplyScalar(wa)
            .addScaledVector(localNormals[1]!, wb).addScaledVector(localNormals[2]!, wc)
            .applyMatrix3(normalMatrix).normalize();
        } else {
          worldNormal.subVectors(worldPositions[1]!, worldPositions[0]!)
            .cross(new THREE.Vector3().subVectors(worldPositions[2]!, worldPositions[0]!)).normalize();
        }

        let red = ambient, green = ambient, blue = ambient;
        for (const light of sources) {
          const lambert = Math.max(0, worldNormal.dot(light.direction));
          if (lambert <= 0) continue;
          let visible = true;
          if (light.castShadow && shadowObjects.length) {
            raycaster.set(worldPosition.clone().addScaledVector(light.direction, bias), light.direction);
            raycaster.near = 0;
            raycaster.far = Infinity;
            visible = !intersectOccluders(raycaster, shadowObjects, occluderMaterials).some((hit) => hit.distance > bias * 0.25);
          }
          if (visible) {
            const amount = lambert * light.intensity;
            red += light.color.r * amount;
            green += light.color.g * amount;
            blue += light.color.b * amount;
          }
        }
        const pixelOffset = (y * resolution + x) * 4;
        pixels[pixelOffset] = Math.round(THREE.MathUtils.clamp(red, 0, 1) * 255);
        pixels[pixelOffset + 1] = Math.round(THREE.MathUtils.clamp(green, 0, 1) * 255);
        pixels[pixelOffset + 2] = Math.round(THREE.MathUtils.clamp(blue, 0, 1) * 255);
        pixels[pixelOffset + 3] = 255;
      }
      completedSamples += maxX - minX + 1;
      rowsSinceYield += 1;
      if (rowsSinceYield >= rowsPerYield) {
        options.onProgress?.(completedSamples, totalSamples);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        throwIfBakeAborted(options.signal);
        rowsSinceYield = 0;
      }
    }
  }

  throwIfBakeAborted(options.signal);
  options.onProgress?.(totalSamples, totalSamples);
  return createLightmapDataTexture(pixels, resolution, mesh.name);
}

/** Assigns a baked texture to every material slot on a mesh. */
export function applyBakedLightmap(mesh: THREE.Mesh, texture: THREE.Texture, intensity = 1): void {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of materials) {
    const standard = material as THREE.MeshStandardMaterial;
    if (!("lightMap" in standard)) continue;
    standard.lightMap = texture;
    standard.lightMapIntensity = THREE.MathUtils.clamp(intensity, 0, 4);
    standard.needsUpdate = true;
  }
}


/**
 * Encodes a baked lightmap DataTexture as a PNG data URL for object material
 * persistence. Pixel channel values are copied verbatim; consumers must load
 * the result as a non-color (linear data) texture.
 */
export function serializeLightmapDataTexture(texture: THREE.DataTexture): string {
  if (!texture.isDataTexture || typeof document === "undefined") {
    throw new Error("Lightmap PNG serialization requires a DataTexture in a browser environment.");
  }
  const width = texture.image.width;
  const height = texture.image.height;
  const source = texture.image.data as Uint8Array | Uint8ClampedArray;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || source.length !== width * height * 4) {
    throw new Error("Lightmap texture must contain RGBA pixel data.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create a 2D canvas context for lightmap serialization.");
  const image = context.createImageData(width, height);
  image.data.set(source);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}
