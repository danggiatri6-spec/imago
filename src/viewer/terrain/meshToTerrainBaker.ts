import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import type { TerrainV2Data } from "./terrainStudioV2";
import { rebuildTerrainSplatWeights } from "./terrainStudioV2";

export function getMeshBakeResolution(sizeMeters: number, minimumCellSizeMeters: number, minimumResolution = 256, maximumResolution = 2048): number {
  if (!Number.isFinite(sizeMeters) || sizeMeters <= 0) throw new Error("地形水平尺寸必须大于 0");
  if (!Number.isFinite(minimumCellSizeMeters) || minimumCellSizeMeters <= 0) throw new Error("最小分割尺寸必须大于 0");
  return Math.min(maximumResolution, Math.max(minimumResolution, Math.ceil(sizeMeters / minimumCellSizeMeters) + 1));
}

export interface MeshBakeResult {
  terrain: TerrainV2Data;
  heightRangeMeters: [number, number];
  sizeMeters: number;
  /** Actual source coverage before square heightfield padding. */
  footprintMeters: MeshTerrainBakeRegion;
  warning: string;
}

/** Optional local XZ footprint, in the imported scene's world coordinates. */
export interface MeshTerrainBakeRegion {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
function resolveBakeRegion(bounds: THREE.Box3, region?: MeshTerrainBakeRegion) {
  if (!region) return {
    minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z,
  };
  const values = [region.minX, region.maxX, region.minZ, region.maxZ];
  if (!values.every(Number.isFinite) || region.maxX <= region.minX || region.maxZ <= region.minZ)
    throw new Error("局部地形转换范围无效");
  return region;
}

function barycentricXZ(
  px: number, pz: number,
  ax: number, az: number, bx: number, bz: number, cx: number, cz: number,
): [number, number, number] | null {
  const v0x = bx - ax, v0z = bz - az, v1x = cx - ax, v1z = cz - az;
  const v2x = px - ax, v2z = pz - az;
  const den = v0x * v1z - v1x * v0z;
  if (Math.abs(den) < 1e-10) return null;
  const v = (v2x * v1z - v1x * v2z) / den;
  const w = (v0x * v2z - v2x * v0z) / den;
  const u = 1 - v - w;
  return u >= -1e-5 && v >= -1e-5 && w >= -1e-5 ? [u, v, w] : null;
}

/**
 * Fills uncovered samples from the nearest covered sample using a multi-source
 * breadth-first traversal. This prevents empty pixels from becoming minY cliffs.
 * Coverage is used to identify the source footprint during baking; the current
 * TerrainV2Data contract does not yet persist a coverage mask.
 */
function fillUncoveredHeights(heights: Float32Array, covered: Uint8Array, resolution: number): void {
  const queue = new Int32Array(heights.length);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < covered.length; i++) {
    if (covered[i]) queue[tail++] = i;
  }
  if (tail === 0) throw new Error("模型未覆盖任何地形像素");

  while (head < tail) {
    const index = queue[head++];
    const x = index % resolution;
    const z = Math.floor(index / resolution);
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x + 1 < resolution ? index + 1 : -1,
      z > 0 ? index - resolution : -1,
      z + 1 < resolution ? index + resolution : -1,
    ];
    for (const next of neighbors) {
      if (next < 0 || covered[next]) continue;
      covered[next] = 1;
      heights[next] = heights[index];
      queue[tail++] = next;
    }
  }
}

/** CPU-side top-surface rasterization. No source mesh bytes are uploaded. */
export function bakeObjectToTerrainCpu(root: THREE.Object3D, resolution: number, region?: MeshTerrainBakeRegion): MeshBakeResult {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error("模型没有可烘焙的网格");
  const footprint = resolveBakeRegion(bounds, region);
  const sizeX = footprint.maxX - footprint.minX, sizeZ = footprint.maxZ - footprint.minZ;
  const sizeMeters = Math.max(sizeX, sizeZ);
  const centerX = (footprint.minX + footprint.maxX) * 0.5;
  const centerZ = (footprint.minZ + footprint.maxZ) * 0.5;
  if (!(sizeMeters > 0)) throw new Error("模型包围盒尺寸无效");
  // Keep real world heights until coverage is known. A local bake must not
  // inherit distant peaks from the rest of the source model's bounding box.
  const rawHeights = new Float32Array(resolution * resolution);
  const heights = new Float32Array(resolution * resolution);
  const covered = new Uint8Array(resolution * resolution);
  const positions = new THREE.Vector3();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute("position");
    if (!position) return;
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    const readVertex = (n: number): THREE.Vector3 => {
      const vertexIndex = index ? index.getX(n) : n;
      positions.fromBufferAttribute(position, vertexIndex).applyMatrix4(object.matrixWorld);
      return positions.clone();
    };
    for (let tri = 0; tri + 2 < count; tri += 3) {
      const a = readVertex(tri), b = readVertex(tri + 1), c = readVertex(tri + 2);
      // Fit the source bounds inside a square terrain footprint without stretching.
      const minX = Math.max(0, Math.floor(((Math.min(a.x, b.x, c.x) - (centerX - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1)));
      const maxX = Math.min(resolution - 1, Math.ceil(((Math.max(a.x, b.x, c.x) - (centerX - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1)));
      const minZ = Math.max(0, Math.floor(((Math.min(a.z, b.z, c.z) - (centerZ - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1)));
      const maxZ = Math.min(resolution - 1, Math.ceil(((Math.max(a.z, b.z, c.z) - (centerZ - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1)));
      for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
        const wx = centerX - sizeMeters * 0.5 + (x / (resolution - 1)) * sizeMeters;
        const wz = centerZ - sizeMeters * 0.5 + (z / (resolution - 1)) * sizeMeters;
        // A rectangular selection is stored in the terrain system's square
        // heightfield; do not accidentally bake geometry in its padded margins.
        if (wx < footprint.minX || wx > footprint.maxX || wz < footprint.minZ || wz > footprint.maxZ) continue;
        const weights = barycentricXZ(wx, wz, a.x, a.z, b.x, b.z, c.x, c.z);
        if (!weights) continue;
        const y = weights[0] * a.y + weights[1] * b.y + weights[2] * c.y;
        const i = z * resolution + x;
        if (!covered[i] || y > rawHeights[i]) {
          rawHeights[i] = y;
          covered[i] = 1;
        }
      }
    }
  });
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < rawHeights.length; i++) {
    if (!covered[i]) continue;
    minY = Math.min(minY, rawHeights[i]);
    maxY = Math.max(maxY, rawHeights[i]);
  }
  if (!Number.isFinite(minY) || !Number.isFinite(maxY) || !(maxY > minY))
    throw new Error("所选区域没有有效的地形高度变化");
  const heightRange = maxY - minY;
  for (let i = 0; i < rawHeights.length; i++) {
    if (covered[i]) heights[i] = (rawHeights[i] - minY) / heightRange;
  }
  fillUncoveredHeights(heights, covered, resolution);
  const terrain: TerrainV2Data = {
    resolution, sizeMeters, centerMeters: { x: centerX, z: centerZ }, footprintMeters: { ...footprint }, seed: 0, preset: "coral-island", heights,
    splatWeights: new Float32Array(resolution * resolution * 3),
  };
  rebuildTerrainSplatWeights(terrain, 0.02);
  return {
    terrain,
    heightRangeMeters: [minY, maxY],
    sizeMeters,
    footprintMeters: { ...footprint },
    warning: "已按原始宽高比适配正方形地形范围，并以最近有效地表高度填充模型覆盖区外的空白；高度图仍为 2.5D，洞穴或悬空结构请保留为独立 GLB。原模型 Albedo/PBR 贴图尚未烘焙。",
  };
}

/**
 * GPU top-down height bake. The orthographic render target stores normalized
 * world-space Y in RGB and coverage in alpha. Empty pixels remain zero.
 */
function bakeObjectToTerrainGpu(root: THREE.Object3D, resolution: number, region?: MeshTerrainBakeRegion): MeshBakeResult {
  if (typeof document === "undefined") throw new Error("WebGL terrain bake requires a browser document");
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error("模型没有可烘焙的网格");
  const footprint = resolveBakeRegion(bounds, region);
  const sizeX = footprint.maxX - footprint.minX, sizeZ = footprint.maxZ - footprint.minZ;
  const sizeMeters = Math.max(sizeX, sizeZ);
  const centerX = (footprint.minX + footprint.maxX) * 0.5;
  const centerZ = (footprint.minZ + footprint.maxZ) * 0.5;
  const minY = bounds.min.y, maxY = bounds.max.y;
  const heightRange = maxY - minY;
  if (!(sizeMeters > 0) || !(heightRange > 0)) throw new Error("模型包围盒尺寸无效");

  const scene = new THREE.Scene();
  scene.add(root);
  const camera = new THREE.OrthographicCamera(
    -sizeMeters / 2, sizeMeters / 2, sizeMeters / 2, -sizeMeters / 2,
    0.1, heightRange + 30,
  );
  camera.up.set(0, 0, -1);
  camera.position.set(centerX, maxY + 10, centerZ);
  camera.lookAt(centerX, (minY + maxY) * 0.5, centerZ);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const heightMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    uniforms: {
      uMinY: { value: minY },
      uHeightRange: { value: heightRange },
    },
    vertexShader: `
      varying float vWorldY;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldY = worldPosition.y;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uMinY;
      uniform float uHeightRange;
      varying float vWorldY;
      void main() {
        float normalizedHeight = clamp((vWorldY - uMinY) / uHeightRange, 0.0, 1.0);
        gl_FragColor = vec4(normalizedHeight, normalizedHeight, normalizedHeight, 1.0);
      }
    `,
  });
  const renderer = new THREE.WebGLRenderer({
    canvas: document.createElement("canvas"),
    antialias: false,
    alpha: true,
    preserveDrawingBuffer: false,
  });
  const target = new THREE.WebGLRenderTarget(resolution, resolution, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(resolution, resolution, false);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    scene.overrideMaterial = heightMaterial;
    renderer.setRenderTarget(target);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    const pixels = new Uint8Array(resolution * resolution * 4);
    renderer.readRenderTargetPixels(target, 0, 0, resolution, resolution, pixels);
    const heights = new Float32Array(resolution * resolution);
    let coveredPixels = 0;
    for (let z = 0; z < resolution; z++) {
      // readRenderTargetPixels starts at the bottom row; heightfield z=0 is minZ.
      const sourceRow = resolution - 1 - z;
      for (let x = 0; x < resolution; x++) {
        const source = (sourceRow * resolution + x) * 4;
        const targetIndex = z * resolution + x;
        if (pixels[source + 3] > 0) {
          heights[targetIndex] = pixels[source] / 255;
          coveredPixels++;
        }
      }
    }
    if (coveredPixels === 0) throw new Error("模型未覆盖任何地形像素");
    const covered = new Uint8Array(resolution * resolution);
    for (let z = 0; z < resolution; z++) {
      const sourceRow = resolution - 1 - z;
      for (let x = 0; x < resolution; x++) {
        const source = (sourceRow * resolution + x) * 4;
        covered[z * resolution + x] = pixels[source + 3] > 0 ? 1 : 0;
      }
    }
    fillUncoveredHeights(heights, covered, resolution);

    const terrain: TerrainV2Data = {
      resolution, sizeMeters, centerMeters: { x: centerX, z: centerZ },
      // Keep the exact source XZ bounds alongside the square raster. This is
      // required by Studio/Scene Pack so square padding is never mistaken for
      // authored terrain coverage after a GPU bake.
      footprintMeters: { ...footprint },
      seed: 0, preset: "coral-island", heights,
      splatWeights: new Float32Array(resolution * resolution * 3),
    };
    rebuildTerrainSplatWeights(terrain, 0.02);
    return {
      terrain,
      heightRangeMeters: [minY, maxY],
      sizeMeters,
      footprintMeters: { ...footprint },
      warning: "已按原始宽高比适配正方形地形范围，并以最近有效地表高度填充模型覆盖区外的空白；高度图仍为 2.5D，洞穴或悬空结构请保留为独立 GLB。原模型 Albedo/PBR 贴图尚未烘焙。",
    };
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
    heightMaterial.dispose();
    renderer.dispose();
    scene.remove(root);
  }
}


/**
 * Bakes the visible top-facing material composite into an XZ-aligned PNG.
 * This is a lit diffuse composite (not a lossless export of individual PBR maps).
 */
export async function bakeObjectToTerrainAlbedo(root: THREE.Object3D, resolution: number, region?: MeshTerrainBakeRegion): Promise<Blob> {
  if (typeof document === "undefined") throw new Error("贴图烘焙需要浏览器环境");
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error("模型没有可烘焙的贴图表面");
  const footprint = resolveBakeRegion(bounds, region);
  const sizeMeters = Math.max(footprint.maxX - footprint.minX, footprint.maxZ - footprint.minZ);
  const heightRange = Math.max(0.1, bounds.max.y - bounds.min.y);
  if (!(sizeMeters > 0)) throw new Error("模型水平尺寸无效");
  const centerX = (footprint.minX + footprint.maxX) * 0.5;
  const centerZ = (footprint.minZ + footprint.maxZ) * 0.5;

  const scene = new THREE.Scene();
  const center = bounds.getCenter(new THREE.Vector3());
  center.x = centerX;
  center.z = centerZ;
  const camera = new THREE.OrthographicCamera(
    -sizeMeters / 2, sizeMeters / 2, sizeMeters / 2, -sizeMeters / 2, 0.1, heightRange + 30,
  );
  camera.up.set(0, 0, -1);
  camera.position.set(center.x, bounds.max.y + 10, center.z);
  camera.lookAt(center.x, center.y, center.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const ambient = new THREE.HemisphereLight(0xffffff, 0x777777, 1.7);
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(center.x + sizeMeters * 0.35, bounds.max.y + heightRange, center.z - sizeMeters * 0.4);
  scene.add(ambient, sun, root);

  const renderer = new THREE.WebGLRenderer({
    canvas: document.createElement("canvas"), antialias: false, alpha: true, preserveDrawingBuffer: false,
  });
  const target = new THREE.WebGLRenderTarget(resolution, resolution, {
    format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(resolution, resolution, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    const pixels = new Uint8Array(resolution * resolution * 4);
    renderer.readRenderTargetPixels(target, 0, 0, resolution, resolution, pixels);
    const canvas = document.createElement("canvas");
    canvas.width = resolution;
    canvas.height = resolution;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建地形贴图编码上下文");
    const image = context.createImageData(resolution, resolution);
    for (let y = 0; y < resolution; y++) {
      const sourceY = resolution - 1 - y;
      const sourceStart = sourceY * resolution * 4;
      image.data.set(pixels.subarray(sourceStart, sourceStart + resolution * 4), y * resolution * 4);
    }
    if (region) {
      // The terrain data is square even when the authored selection is not.
      // Extend the selected rectangle's edge texels into the square padding,
      // matching the height baker's nearest-height edge extension.
      const minPixelX = Math.max(0, Math.min(resolution - 1, Math.round(((region.minX - (centerX - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1))));
      const maxPixelX = Math.max(0, Math.min(resolution - 1, Math.round(((region.maxX - (centerX - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1))));
      const minPixelY = Math.max(0, Math.min(resolution - 1, Math.round(((region.minZ - (centerZ - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1))));
      const maxPixelY = Math.max(0, Math.min(resolution - 1, Math.round(((region.maxZ - (centerZ - sizeMeters * 0.5)) / sizeMeters) * (resolution - 1))));
      const sourcePixels = new Uint8ClampedArray(image.data);
      for (let y = 0; y < resolution; y++) {
        const sourceY = Math.max(minPixelY, Math.min(maxPixelY, y));
        for (let x = 0; x < resolution; x++) {
          if (x >= minPixelX && x <= maxPixelX && y >= minPixelY && y <= maxPixelY) continue;
          const sourceX = Math.max(minPixelX, Math.min(maxPixelX, x));
          const targetOffset = (y * resolution + x) * 4;
          const sourceOffset = (sourceY * resolution + sourceX) * 4;
          image.data.set(sourcePixels.subarray(sourceOffset, sourceOffset + 4), targetOffset);
        }
      }
    }
    context.putImageData(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("地形贴图 PNG 编码失败")), "image/png");
    });
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
    renderer.dispose();
    scene.remove(root);
  }
}

/** Prefer GPU orthographic baking; keep deterministic CPU rasterization as a WebGL fallback. */
export async function bakeObjectToTerrain(root: THREE.Object3D, resolution: number, region?: MeshTerrainBakeRegion): Promise<MeshBakeResult> {
  // The GPU path currently normalizes against the full mesh bounds. Use the
  // region-aware CPU rasterizer for local conversions so distant geometry
  // cannot reduce local height precision or leak into a rectangular selection.
  if (region) return bakeObjectToTerrainCpu(root, resolution, region);
  try {
    return bakeObjectToTerrainGpu(root, resolution, region);
  } catch {
    const fallback = bakeObjectToTerrainCpu(root, resolution, region);
    return {
      ...fallback,
      warning: `${fallback.warning}（当前设备 WebGL 烘焙不可用，已使用 CPU 顶面栅格回退。）`,
    };
  }
}

export async function parseMeshFile(file: File): Promise<THREE.Object3D> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "obj") return new OBJLoader().parse(await file.text());
  if (extension === "glb" || extension === "gltf") {
    const data = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) =>
      loader.parse(data, "", (result) => resolve(result), reject),
    );
    return gltf.scene;
  }
  throw new Error("仅支持 .obj、.glb 或 .gltf 文件");
}
