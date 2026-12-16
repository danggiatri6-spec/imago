import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import {
  configureCompressedGltfLoader,
  inspectGltfSceneResources,
} from "./compressedAssetLoaders";
import {
  loadSimAssetPack,
  resolveSimAssetUri,
  type SimAssetSlotRef,
} from "./ponlaiAssetPack";

export interface ExtractedInstancedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface LoadedSimAssetPackRuntime {
  terrainRoot: THREE.Group | null;
  terrainYOffset: number;
  bambooParts: ExtractedInstancedMeshPart[] | null;
  bambooScale: number;
  rockPart: ExtractedInstancedMeshPart | null;
  rockScale: number;
  cliffAlbedoTex: THREE.Texture | null;
  cliffNormalTex: THREE.Texture | null;
  bambooLeafTex: THREE.Texture | null;
  dispose: () => void;
}

const DEFAULT_KTX2_PATH = "https://cdn.jsdelivr.net/npm/three@0.172.0/examples/jsm/libs/basis/";

function extractMeshParts(root: THREE.Object3D): ExtractedInstancedMeshPart[] {
  const parts: ExtractedInstancedMeshPart[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) return;
    const clonedGeo = mesh.geometry.clone();
    clonedGeo.applyMatrix4(mesh.matrixWorld);
    parts.push({
      geometry: clonedGeo,
      material: mat.clone(),
    });
  });
  return parts;
}

async function loadExternalTextureSlot(
  slotRef: SimAssetSlotRef,
  renderer: THREE.WebGLRenderer,
  anisotropyCap: number,
  isColorTex: boolean,
  revokers: Array<() => void>,
): Promise<THREE.Texture | null> {
  const resolved = await resolveSimAssetUri(slotRef.uri);
  if (!resolved) return null;
  revokers.push(resolved.revoke);

  if (slotRef.format === "ktx2") {
    const ktx2 = new KTX2Loader();
    ktx2.setTranscoderPath(DEFAULT_KTX2_PATH);
    ktx2.detectSupport(renderer);
    try {
      const tex = await ktx2.loadAsync(resolved.url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = Math.min(anisotropyCap, renderer.capabilities.getMaxAnisotropy());
      if (isColorTex) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    } finally {
      ktx2.dispose();
    }
  }

  const loader = new THREE.TextureLoader();
  const tex = await loader.loadAsync(resolved.url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(anisotropyCap, renderer.capabilities.getMaxAnisotropy());
  if (isColorTex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads any external high-poly GLB (Draco + KTX2 + Meshopt) and KTX2/2K PBR textures
 * configured for a Sim via the Admin Console Asset Pack pipeline.
 */
export async function loadSimAssetPackForRuntime(
  simId: string,
  renderer: THREE.WebGLRenderer,
  anisotropyCap: number,
): Promise<LoadedSimAssetPackRuntime | null> {
  const pack = loadSimAssetPack(simId);
  if (!pack || Object.keys(pack.slots).length === 0) return null;

  const revokers: Array<() => void> = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const gltfLoader = new GLTFLoader();
  const compressedHandles = configureCompressedGltfLoader(gltfLoader, { renderer });

  let terrainRoot: THREE.Group | null = null;
  let bambooParts: ExtractedInstancedMeshPart[] | null = null;
  let rockPart: ExtractedInstancedMeshPart | null = null;
  let cliffAlbedoTex: THREE.Texture | null = null;
  let cliffNormalTex: THREE.Texture | null = null;
  let bambooLeafTex: THREE.Texture | null = null;

  try {
    if (pack.slots.terrainGlb) {
      const res = await resolveSimAssetUri(pack.slots.terrainGlb.uri);
      if (res) {
        revokers.push(res.revoke);
        const t0 = performance.now();
        const gltf = await gltfLoader.loadAsync(res.url);
        inspectGltfSceneResources(gltf.scene, performance.now() - t0, anisotropyCap);
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        terrainRoot = gltf.scene;
      }
    }

    if (pack.slots.bambooGlb) {
      const res = await resolveSimAssetUri(pack.slots.bambooGlb.uri);
      if (res) {
        revokers.push(res.revoke);
        const t0 = performance.now();
        const gltf = await gltfLoader.loadAsync(res.url);
        inspectGltfSceneResources(gltf.scene, performance.now() - t0, anisotropyCap);
        const parts = extractMeshParts(gltf.scene);
        if (parts.length > 0) {
          bambooParts = parts;
          for (const p of parts) {
            disposables.push(p.geometry, p.material);
          }
        }
      }
    }

    if (pack.slots.rockGlb) {
      const res = await resolveSimAssetUri(pack.slots.rockGlb.uri);
      if (res) {
        revokers.push(res.revoke);
        const t0 = performance.now();
        const gltf = await gltfLoader.loadAsync(res.url);
        inspectGltfSceneResources(gltf.scene, performance.now() - t0, anisotropyCap);
        const parts = extractMeshParts(gltf.scene);
        if (parts.length > 0) {
          rockPart = parts[0]!;
          disposables.push(rockPart.geometry, rockPart.material);
        }
      }
    }

    if (pack.slots.cliffAlbedoTex) {
      cliffAlbedoTex = await loadExternalTextureSlot(
        pack.slots.cliffAlbedoTex,
        renderer,
        anisotropyCap,
        true,
        revokers,
      );
      if (cliffAlbedoTex) {
        cliffAlbedoTex.repeat.set(16, 16);
        disposables.push(cliffAlbedoTex);
      }
    }

    if (pack.slots.cliffNormalTex) {
      cliffNormalTex = await loadExternalTextureSlot(
        pack.slots.cliffNormalTex,
        renderer,
        anisotropyCap,
        false,
        revokers,
      );
      if (cliffNormalTex) {
        cliffNormalTex.repeat.set(16, 16);
        disposables.push(cliffNormalTex);
      }
    }

    if (pack.slots.bambooLeafTex) {
      bambooLeafTex = await loadExternalTextureSlot(
        pack.slots.bambooLeafTex,
        renderer,
        anisotropyCap,
        true,
        revokers,
      );
      if (bambooLeafTex) {
        bambooLeafTex.wrapS = THREE.ClampToEdgeWrapping;
        bambooLeafTex.wrapT = THREE.ClampToEdgeWrapping;
        disposables.push(bambooLeafTex);
      }
    }
  } finally {
    compressedHandles.dispose();
  }

  return {
    terrainRoot,
    terrainYOffset: pack.terrainYOffset ?? 0,
    bambooParts,
    bambooScale: pack.bambooScale ?? 1.0,
    rockPart,
    rockScale: pack.rockScale ?? 1.0,
    cliffAlbedoTex,
    cliffNormalTex,
    bambooLeafTex,
    dispose: () => {
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      for (const r of revokers) {
        try {
          r();
        } catch {
          // ignore
        }
      }
    },
  };
}
