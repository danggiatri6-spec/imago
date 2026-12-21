import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AssetLoadState } from "../../types";
import { disposeObject3D } from "../runtime/disposal";
import { configureStaticFrustumCulling } from "../runtime/lodInstancing";
import { worldAssetCache } from "./assetCache";
import { recordSceneTrafficBytes } from "../../services/sceneBillingStore";
import {
  configureCompressedGltfLoader,
  inspectGltfSceneResources,
  type GltfDecodeReport,
} from "./compressedAssetLoaders";

export interface GltfModelProps {
  url: string;
  worldId?: string;
  walkable?: boolean;
  anisotropyCap?: number;
  onStateChange?: (state: AssetLoadState, progress?: number, error?: string) => void;
  onDecodeReport?: (report: GltfDecodeReport) => void;
  onSceneLoaded?: () => void;
}

export function GltfModel({
  url,
  worldId,
  walkable = true,
  anisotropyCap = 4,
  onStateChange,
  onDecodeReport,
  onSceneLoaded,
}: GltfModelProps) {
  const { gl } = useThree();
  const [scene, setScene] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const loader = new GLTFLoader();
    const compressedHandles = configureCompressedGltfLoader(loader, { renderer: gl });
    let loadedGroup: THREE.Group | null = null;

    const parseBuffer = (buffer: ArrayBuffer) => {
      const decodeStart = typeof performance !== "undefined" ? performance.now() : Date.now();
      loader.parse(
        buffer,
        "",
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          const decodeEnd = typeof performance !== "undefined" ? performance.now() : Date.now();
          const decodeMs = Math.max(0, decodeEnd - decodeStart);
          gltf.scene.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              const std = mat as THREE.MeshStandardMaterial & { transmission?: number };
              if (std.transparent && (std.opacity ?? 1) >= 0.98 && !(std.transmission && std.transmission > 0)) {
                // Prevent BLEND-exported solid walls/foliage from losing depthWrite and being overwritten by water
                std.transparent = false;
                std.depthWrite = true;
                std.alphaTest = Math.max(std.alphaTest || 0, 0.35);
                std.needsUpdate = true;
              } else if (std.transparent) {
                mesh.renderOrder = Math.max(mesh.renderOrder, 4);
              }
            }
          });
          gltf.scene.userData.walkable = walkable;
          configureStaticFrustumCulling(gltf.scene);
          const report = inspectGltfSceneResources(gltf.scene, decodeMs, anisotropyCap);
          onDecodeReport?.(report);

          loadedGroup = gltf.scene;
          setScene(gltf.scene);
          onSceneLoaded?.();
          onStateChange?.("loaded", 100);
        },
        (parseError) => {
          if (cancelled) return;
          const message =
            parseError instanceof Error ? parseError.message : "Failed to parse GLB/GLTF asset.";
          onStateChange?.("failed", 0, message);
        },
      );
    };

    const cached = worldAssetCache.get(url);
    if (cached) {
      onStateChange?.("loading", 85);
      parseBuffer(cached);
    } else {
      onStateChange?.("loading", 0);

      fetch(url, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Asset returned HTTP ${response.status}`);
          }
          const buffer = await response.arrayBuffer();
          if (cancelled) return;
          worldAssetCache.set(url, buffer);
          if (worldId) recordSceneTrafficBytes(worldId, buffer.byteLength);
          onStateChange?.("loading", 75);
          parseBuffer(buffer);
        })
        .catch((error: unknown) => {
          if (cancelled || (error instanceof Error && error.name === "AbortError")) {
            onStateChange?.("cancelled", 0);
            return;
          }
          onStateChange?.(
            "failed",
            0,
            error instanceof Error ? error.message : "Asset download failed.",
          );
        });
    }

    return () => {
      cancelled = true;
      controller.abort();
      compressedHandles.dispose();
      if (loadedGroup) {
        disposeObject3D(loadedGroup);
      }
      setScene(null);
    };
  }, [url, worldId, walkable, gl, anisotropyCap, onStateChange, onDecodeReport, onSceneLoaded]);

  if (!scene) return null;
  return <primitive object={scene} />;
}
