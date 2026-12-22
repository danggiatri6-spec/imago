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

  // Three r152+ maps texture channel 1 to the `uv1` attribute. Keep `uv2`
  // as an alias for legacy callers and existing authoring tools.
  const lightmapUv = new THREE.BufferAttribute(uv2, 2);
  source.setAttribute("uv1", lightmapUv);
  source.setAttribute("uv2", lightmapUv);
  source.computeBoundingBox();
  source.computeBoundingSphere();
  return { geometry: source, triangleCount, columns, rows, gutter };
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
}

export interface DirectionalLightBakeOptions {
  resolution?: number;
  ambientIntensity?: number;
  lights?: DirectionalLightBakeSource[];
  shadowBias?: number;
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
      };
    });
  const pixels = new Uint8Array(resolution * resolution * 4);
  const raycaster = new THREE.Raycaster();
  const shadowObjects = occluders.filter((object) => object !== mesh);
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
          if (shadowObjects.length) {
            raycaster.set(worldPosition.clone().addScaledVector(light.direction, bias), light.direction);
            raycaster.near = 0;
            raycaster.far = Infinity;
            visible = !raycaster.intersectObjects(shadowObjects, true).some((hit) => hit.distance > bias * 0.25);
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
