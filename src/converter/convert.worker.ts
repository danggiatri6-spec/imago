/**
 * Pure-frontend Web Worker converting Second Life DAE / OBJ (+MTL) / GLB into optimized binary GLB.
 * - Receives ArrayBuffers via Transferable Objects (zero main-thread freeze)
 * - Dynamically imports ColladaLoader, OBJLoader, MTLLoader, TGALoader, GLTFExporter
 * - Strips path prefixes via LoadingManager.setURLModifier and matches folder textures by lowercase basename
 * - Compresses textures >1024px to WebP (quality 0.8) via OffscreenCanvas
 * - Auto-grounds model (Box3 center X/Z = 0, bottom min.y = 0)
 * - Auto-fixes foliage / alpha materials (transparent = false, alphaTest = 0.5, DoubleSide)
 * - Exports binary GLB via GLTFExporter and transfers ArrayBuffer back to main thread
 */

import * as THREE from "three";
import { getBasename, type ExhibitCategory, type ModelFormat } from "./folderReader";
import { compressImageBuffer, compressRgbaDataToWebp } from "./textureCompress";
import { ensureWorkerDomShims } from "./workerDomShim";

export interface WorkerTransferFile {
  relativePath: string;
  name: string;
  basenameLower: string;
  buffer: ArrayBuffer;
}

export interface ConvertWorkerRequest {
  id: string;
  format: ModelFormat;
  category: ExhibitCategory;
  primaryFile: WorkerTransferFile;
  mtlFile?: WorkerTransferFile | null;
  companionFiles: WorkerTransferFile[];
  maxTextureSize?: number;
  webpQuality?: number;
}

export interface ConvertWorkerProgress {
  id: string;
  type: "progress";
  stage: string;
  percent: number;
}

export interface ConvertWorkerSuccess {
  id: string;
  type: "result";
  glbBuffer: ArrayBuffer;
  stats: {
    originalBytes: number;
    outputBytes: number;
    meshCount: number;
    materialCount: number;
    compressedTextureCount: number;
    boundingSize: [number, number, number];
  };
}

export interface ConvertWorkerError {
  id: string;
  type: "error";
  message: string;
}

export type ConvertWorkerResponse = ConvertWorkerProgress | ConvertWorkerSuccess | ConvertWorkerError;

/**
 * Pure helper exported for unit tests:
 * Center object horizontally (X/Z = 0) and rest bottom precisely on Y = 0.
 */
export function autoGroundObject(root: THREE.Object3D): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return new THREE.Vector3(0, 0, 0);
  }
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
  return size;
}

/**
 * Pure helper exported for unit tests:
 * Enforce foliage / alpha-cutout material rules to prevent leaf transparency sorting flicker.
 */
export function fixMaterialsForCategory(root: THREE.Object3D, category: ExhibitCategory): number {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);

      const std = mat as THREE.MeshStandardMaterial;
      const hasAlphaChannel =
        Boolean(mat.transparent) ||
        Boolean(std.alphaMap) ||
        (typeof mat.opacity === "number" && mat.opacity < 0.99);

      if (category === "foliage" || hasAlphaChannel) {
        mat.transparent = false;
        mat.alphaTest = 0.5;
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
    }
  });
  return seen.size;
}

function guessImageMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "image/png";
}

function createPlaceholderTexture(): THREE.DataTexture {
  const data = new Uint8Array([220, 220, 220, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build a custom THREE.LoadingManager backed by the transferred folder files:
 * - Registers TGALoader for .tga textures
 * - Uses setURLModifier to strip arbitrary path prefixes and match by lowercase basename
 * - Uses createImageBitmap + OffscreenCanvas to load & compress textures without DOM <img>
 */
async function createWorkerLoadingManager(
  companionFiles: WorkerTransferFile[],
  maxTextureSize: number,
  webpQuality: number,
): Promise<{
  manager: THREE.LoadingManager;
  getCompressedCount: () => number;
  cleanup: () => void;
}> {
  const { TGALoader } = await import("three/examples/jsm/loaders/TGALoader.js");
  const manager = new THREE.LoadingManager();
  const fileMap = new Map<string, WorkerTransferFile>();
  const objectUrls: string[] = [];
  const urlToFile = new Map<string, WorkerTransferFile>();
  let compressedCount = 0;

  for (const file of companionFiles) {
    fileMap.set(file.basenameLower, file);
  }

  // Strip directory prefixes & match purely by lowercase basename
  manager.setURLModifier((url: string) => {
    if (url.startsWith("blob:") || url.startsWith("data:")) return url;
    const baseLower = getBasename(url).toLowerCase();
    const matched = fileMap.get(baseLower);
    if (!matched) return url;
    const blob = new Blob([matched.buffer], { type: guessImageMime(matched.name) });
    const objUrl = URL.createObjectURL(blob);
    objectUrls.push(objUrl);
    urlToFile.set(objUrl, matched);
    return objUrl;
  });

  // Register TGALoader for .tga files
  const tgaLoader = new TGALoader(manager);
  manager.addHandler(/\.tga$/i, tgaLoader);

  // Worker-safe image loader that decodes via createImageBitmap & compresses to <=1024 WebP
  const workerBitmapTextureLoader = {
    load(
      url: string,
      onLoad?: (texture: THREE.Texture) => void,
      _onProgress?: (ev: ProgressEvent) => void,
      onError?: (err: unknown) => void,
    ): THREE.Texture {
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      manager.itemStart(url);

      const resolvedUrl = manager.resolveURL(url);
      const matchedFile = urlToFile.get(resolvedUrl) ?? fileMap.get(getBasename(url).toLowerCase());

      if (!matchedFile) {
        manager.itemEnd(url);
        const placeholder = createPlaceholderTexture();
        onLoad?.(placeholder);
        return placeholder;
      }

      if (matchedFile.basenameLower.endsWith(".tga")) {
        try {
          const dataTex = tgaLoader.parse(matchedFile.buffer);
          const img = dataTex.image as { data?: Uint8Array; width?: number; height?: number } | undefined;
          if (img?.data && img.width && img.height) {
            void compressRgbaDataToWebp(img.data, img.width, img.height, {
              maxDimension: maxTextureSize,
              quality: webpQuality,
              mimeType: "image/webp",
            })
              .then(async (res) => {
                if (res && typeof createImageBitmap === "function") {
                  const bmp = await createImageBitmap(new Blob([res.buffer], { type: res.mimeType }));
                  texture.image = bmp;
                  texture.needsUpdate = true;
                  compressedCount += 1;
                } else {
                  texture.image = dataTex.image;
                  texture.needsUpdate = true;
                }
                onLoad?.(texture);
                manager.itemEnd(url);
              })
              .catch((err) => {
                onError?.(err);
                manager.itemEnd(url);
              });
            return texture;
          }
          texture.image = dataTex.image;
          texture.needsUpdate = true;
          onLoad?.(texture);
          manager.itemEnd(url);
          return texture;
        } catch (err) {
          onError?.(err);
          manager.itemEnd(url);
          return texture;
        }
      }

      void compressImageBuffer(matchedFile.buffer, guessImageMime(matchedFile.name), {
        maxDimension: maxTextureSize,
        quality: webpQuality,
        mimeType: "image/webp",
      })
        .then(async (res) => {
          compressedCount += 1;
          if (typeof createImageBitmap === "function") {
            const bmp = await createImageBitmap(new Blob([res.buffer], { type: res.mimeType }));
            texture.image = bmp;
            texture.needsUpdate = true;
          }
          onLoad?.(texture);
          manager.itemEnd(url);
        })
        .catch((err) => {
          onError?.(err);
          manager.itemEnd(url);
        });

      return texture;
    },
  };

  // Handle all standard image formats inside Web Worker without DOM <img>
  manager.addHandler(/\.(png|jpe?g|webp|bmp|gif|avif|tga)$/i, workerBitmapTextureLoader as unknown as THREE.Loader);

  return {
    manager,
    getCompressedCount: () => compressedCount,
    cleanup: () => {
      for (const u of objectUrls) {
        URL.revokeObjectURL(u);
      }
    },
  };
}

async function waitForManagerIdle(manager: THREE.LoadingManager): Promise<void> {
  await new Promise<void>((resolve) => {
    let settled = false;
    const prevOnLoad = manager.onLoad;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    manager.onLoad = () => {
      prevOnLoad?.();
      done();
    };
    // Safety timeout in case no external assets were queued
    setTimeout(done, 150);
  });
}

async function handleConvert(req: ConvertWorkerRequest, post: (msg: ConvertWorkerResponse, transfer?: Transferable[]) => void): Promise<void> {
  ensureWorkerDomShims();

  const maxTextureSize = req.maxTextureSize ?? 1024;
  const webpQuality = req.webpQuality ?? 0.8;
  const originalBytes =
    req.primaryFile.buffer.byteLength +
    (req.mtlFile?.buffer.byteLength ?? 0) +
    req.companionFiles.reduce((acc, f) => acc + f.buffer.byteLength, 0);

  post({ id: req.id, type: "progress", stage: "Initializing converter...", percent: 10 });

  // Fast path: direct GLB upload still passes through auto-ground & foliage material normalization
  const { manager, getCompressedCount, cleanup } = await createWorkerLoadingManager(
    req.companionFiles,
    maxTextureSize,
    webpQuality,
  );

  try {
    let rootObject: THREE.Object3D;

    if (req.format === "dae") {
      post({ id: req.id, type: "progress", stage: "Parsing COLLADA (.dae)...", percent: 30 });
      const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
      const loader = new ColladaLoader(manager);
      const xmlText = new TextDecoder("utf-8").decode(req.primaryFile.buffer);
      const collada = loader.parse(xmlText, "");
      rootObject = collada.scene;
    } else if (req.format === "obj") {
      post({ id: req.id, type: "progress", stage: "Parsing Wavefront (.obj / .mtl)...", percent: 30 });
      const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
      const objLoader = new OBJLoader(manager);
      if (req.mtlFile) {
        const { MTLLoader } = await import("three/examples/jsm/loaders/MTLLoader.js");
        const mtlLoader = new MTLLoader(manager);
        const mtlText = new TextDecoder("utf-8").decode(req.mtlFile.buffer);
        const materials = mtlLoader.parse(mtlText, "");
        materials.preload();
        objLoader.setMaterials(materials);
      }
      const objText = new TextDecoder("utf-8").decode(req.primaryFile.buffer);
      rootObject = objLoader.parse(objText);
    } else {
      post({ id: req.id, type: "progress", stage: "Loading GLB...", percent: 30 });
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const gltfLoader = new GLTFLoader(manager);
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        gltfLoader.parse(req.primaryFile.buffer, "", resolve, reject);
      });
      rootObject = gltf.scene;
    }

    post({ id: req.id, type: "progress", stage: "Compressing textures (WebP <=1024px)...", percent: 55 });
    await waitForManagerIdle(manager);

    post({ id: req.id, type: "progress", stage: "Auto-grounding & fixing materials...", percent: 72 });
    const boundingSize = autoGroundObject(rootObject);
    const materialCount = fixMaterialsForCategory(rootObject, req.category);

    let meshCount = 0;
    rootObject.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });

    post({ id: req.id, type: "progress", stage: "Exporting binary GLB...", percent: 88 });
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const exporter = new GLTFExporter();
    const glbResult = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        rootObject,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error("GLTFExporter did not return binary ArrayBuffer"));
          }
        },
        (err) => reject(err),
        { binary: true, onlyVisible: true },
      );
    });

    post(
      {
        id: req.id,
        type: "result",
        glbBuffer: glbResult,
        stats: {
          originalBytes,
          outputBytes: glbResult.byteLength,
          meshCount,
          materialCount,
          compressedTextureCount: getCompressedCount(),
          boundingSize: [
            Number(boundingSize.x.toFixed(3)),
            Number(boundingSize.y.toFixed(3)),
            Number(boundingSize.z.toFixed(3)),
          ],
        },
      },
      [glbResult],
    );
  } finally {
    cleanup();
  }
}

const workerScope = globalThis as unknown as {
  postMessage?: (msg: ConvertWorkerResponse, transfer?: Transferable[]) => void;
  onmessage?: ((event: MessageEvent<ConvertWorkerRequest>) => void) | null;
};

if (typeof workerScope.postMessage === "function" && typeof window === "undefined") {
  workerScope.onmessage = (event: MessageEvent<ConvertWorkerRequest>) => {
    const req = event.data;
    const post = (msg: ConvertWorkerResponse, transfer?: Transferable[]) => {
      if (transfer && transfer.length > 0) {
        workerScope.postMessage?.(msg, transfer);
      } else {
        workerScope.postMessage?.(msg);
      }
    };
    void handleConvert(req, post).catch((err) => {
      post({
        id: req.id,
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    });
  };
}
