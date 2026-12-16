import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export interface CompressedLoaderOptions {
  dracoDecoderPath?: string;
  ktx2TranscoderPath?: string;
  renderer?: THREE.WebGLRenderer | null;
}

export interface CompressedLoaderHandles {
  dracoLoader: DRACOLoader;
  ktx2Loader: KTX2Loader;
  meshoptEnabled: boolean;
  dispose: () => void;
}

const DEFAULT_DRACO_PATH = "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";
const DEFAULT_KTX2_PATH = "https://cdn.jsdelivr.net/npm/three@0.172.0/examples/jsm/libs/basis/";

/**
 * Configures a Three.js GLTFLoader with industry-standard Draco mesh compression,
 * Meshopt decoding, and KTX2/BasisU GPU-compressed texture transcoding.
 */
export function configureCompressedGltfLoader(
  loader: GLTFLoader,
  options: CompressedLoaderOptions = {},
): CompressedLoaderHandles {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(options.dracoDecoderPath ?? DEFAULT_DRACO_PATH);
  dracoLoader.setDecoderConfig({ type: "wasm" });
  loader.setDRACOLoader(dracoLoader);

  const ktx2Loader = new KTX2Loader();
  ktx2Loader.setTranscoderPath(options.ktx2TranscoderPath ?? DEFAULT_KTX2_PATH);
  if (options.renderer) {
    ktx2Loader.detectSupport(options.renderer);
  }
  loader.setKTX2Loader(ktx2Loader);

  loader.setMeshoptDecoder(MeshoptDecoder);

  return {
    dracoLoader,
    ktx2Loader,
    meshoptEnabled: true,
    dispose: () => {
      dracoLoader.dispose();
      ktx2Loader.dispose();
    },
  };
}

export interface GltfDecodeReport {
  decodeMs: number;
  meshCount: number;
  triangles: number;
  textureCount: number;
  estimatedTextureVramMb: number;
  maxTextureDimension: number;
  hasOversizedTextures: boolean;
}

/**
 * Traverses a parsed glTF scene to evaluate decode overhead, triangle density,
 * texture memory footprint, and apply anisotropy capping per quality tier.
 */
export function inspectGltfSceneResources(
  root: THREE.Object3D,
  decodeMs: number,
  anisotropyCap = 4,
): GltfDecodeReport {
  let meshCount = 0;
  let triangles = 0;
  let maxTextureDimension = 0;
  let estimatedBytes = 0;
  const seenTextures = new Set<THREE.Texture>();

  const inspectTex = (tex: unknown) => {
    if (!(tex instanceof THREE.Texture) || seenTextures.has(tex)) return;
    seenTextures.add(tex);
    tex.anisotropy = Math.max(1, Math.min(tex.anisotropy || 1, anisotropyCap));

    const img = tex.image as { width?: number; height?: number } | undefined;
    const w = typeof img?.width === "number" ? img.width : 512;
    const h = typeof img?.height === "number" ? img.height : 512;
    maxTextureDimension = Math.max(maxTextureDimension, w, h);

    // Compressed textures (KTX2/BasisU) take ~0.5-1 byte/px; uncompressed RGBA8 takes ~4 bytes/px + 33% mipmaps
    const isCompressed = (tex as THREE.CompressedTexture).isCompressedTexture === true;
    const bytesPerPx = isCompressed ? 1 : 4;
    estimatedBytes += w * h * bytesPerPx * 1.33;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;

    const geo = mesh.geometry;
    if (geo) {
      const idx = geo.index;
      const pos = geo.attributes?.position;
      if (idx) {
        triangles += Math.floor(idx.count / 3);
      } else if (pos) {
        triangles += Math.floor(pos.count / 3);
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      inspectTex(std.map);
      inspectTex(std.normalMap);
      inspectTex(std.roughnessMap);
      inspectTex(std.metalnessMap);
      inspectTex(std.emissiveMap);
      inspectTex(std.aoMap);
    }
  });

  return {
    decodeMs: Number(decodeMs.toFixed(1)),
    meshCount,
    triangles,
    textureCount: seenTextures.size,
    estimatedTextureVramMb: Number((estimatedBytes / (1024 * 1024)).toFixed(2)),
    maxTextureDimension,
    hasOversizedTextures: maxTextureDimension > 2048,
  };
}

export interface AssetCompressionInspection {
  assetId: string;
  meshCompression: "draco" | "meshopt" | "none";
  textureCompression: "ktx2" | "webp" | "png";
  fileSizeKb: number;
  estimatedVramMb: number;
  triangles: number;
  drawCalls: number;
}

export interface AssetCompressionValidationResult {
  passed: boolean;
  tier: "desktop" | "mobile";
  warnings: string[];
  errors: string[];
}

export const ASSET_COMPRESSION_LIMITS = {
  desktop: { maxFileSizeKb: 25_000, maxVramMb: 128, maxTriangles: 250_000, maxDrawCalls: 180 },
  mobile: { maxFileSizeKb: 10_000, maxVramMb: 64, maxTriangles: 95_000, maxDrawCalls: 95 },
} as const;

export function validateCompressedAssetBudget(
  asset: AssetCompressionInspection,
  tier: "desktop" | "mobile" = "mobile",
): AssetCompressionValidationResult {
  const limits = ASSET_COMPRESSION_LIMITS[tier];
  const warnings: string[] = [];
  const errors: string[] = [];

  if (asset.meshCompression === "none" && asset.triangles > 20_000) {
    warnings.push(`网格超过 20k 面建议开启 Draco 或 Meshopt 压缩（当前 ${asset.triangles} 面）`);
  }
  if (asset.textureCompression === "png" && asset.estimatedVramMb > 16) {
    warnings.push(`高显存贴图建议使用 KTX2/BasisU 硬件压缩纹理（当前 ${asset.estimatedVramMb}MB）`);
  }
  if (asset.fileSizeKb > limits.maxFileSizeKb) {
    errors.push(`资产包体积 ${asset.fileSizeKb}KB 超过 ${tier} 上限 ${limits.maxFileSizeKb}KB`);
  }
  if (asset.estimatedVramMb > limits.maxVramMb) {
    errors.push(`预估显存 ${asset.estimatedVramMb}MB 超过 ${tier} 上限 ${limits.maxVramMb}MB`);
  }
  if (asset.triangles > limits.maxTriangles) {
    errors.push(`三角形数 ${asset.triangles} 超过 ${tier} 上限 ${limits.maxTriangles}`);
  }
  if (asset.drawCalls > limits.maxDrawCalls) {
    errors.push(`DrawCalls ${asset.drawCalls} 超过 ${tier} 上限 ${limits.maxDrawCalls}`);
  }

  return {
    passed: errors.length === 0,
    tier,
    warnings,
    errors,
  };
}
