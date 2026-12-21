/**
 * React Three Fiber bridge mounting EnvironmentManager, ForestInstancer, ScaleReference,
 * and InteractionRunner directly into the existing main Viewer THREE.Scene (no iframe).
 */

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EnvironmentManager, type ShowcaseEnvPresetId } from "./EnvironmentManager";
import { ForestInstancer } from "./ForestInstancer";
import { ScaleReference } from "./ScaleReference";
import { InteractionRunner, type HudVariantGroup } from "./InteractionRunner";
import type { ExhibitCategory } from "../converter/folderReader";

export interface ShowcaseEnhancerBridgeProps {
  /** Whether showcase environment override is active */
  envEnabled: boolean;
  envPreset: ShowcaseEnvPresetId;
  /** Optional public R2 base URL for /public-env/ HDRIs */
  publicEnvBaseUrl?: string;
  /** Toggle 1.8m humanoid scale reference */
  scaleRefVisible: boolean;
  /** Toggle InstancedMesh forest mode (applies when exhibit category === "foliage") */
  forestEnabled: boolean;
  /** Optional exhibit GLB URL loaded directly into the main scene (e.g. from /?item={id}) */
  exhibitModelUrl?: string | null;
  exhibitCategory?: ExhibitCategory;
  /** Optional sibling scene.json URL (silent 404 skip) */
  exhibitSceneJsonUrl?: string | null;
  onHudGroupsChange?: (groups: HudVariantGroup[]) => void;
  onRegisterHudSelect?: (fn: ((groupIdx: number, variantId: string) => void) | null) => void;
}

export function ShowcaseEnhancerBridge({
  envEnabled,
  envPreset,
  publicEnvBaseUrl = "",
  scaleRefVisible,
  forestEnabled,
  exhibitModelUrl,
  exhibitCategory = "other",
  exhibitSceneJsonUrl,
  onHudGroupsChange,
  onRegisterHudSelect,
}: ShowcaseEnhancerBridgeProps) {
  const { scene, camera, gl } = useThree();
  const envMgrRef = useRef<EnvironmentManager | null>(null);
  const forestRef = useRef<ForestInstancer | null>(null);
  const scaleRef = useRef<ScaleReference | null>(null);
  const interactionRef = useRef<InteractionRunner | null>(null);
  const exhibitRootRef = useRef<THREE.Group | null>(null);

  // 1. Mount / manage EnvironmentManager
  useEffect(() => {
    const mgr = new EnvironmentManager(scene, gl, publicEnvBaseUrl);
    envMgrRef.current = mgr;
    if (envEnabled) {
      mgr.attach(envPreset);
    }
    return () => {
      mgr.dispose();
      envMgrRef.current = null;
    };
  }, [scene, gl, publicEnvBaseUrl]);

  useEffect(() => {
    const mgr = envMgrRef.current;
    if (!mgr) return;
    if (envEnabled) {
      mgr.attach(envPreset);
    } else {
      mgr.detach();
    }
  }, [envEnabled, envPreset]);

  // 2. Mount / manage 1.8m ScaleReference
  useEffect(() => {
    const sr = new ScaleReference(scene);
    scaleRef.current = sr;
    sr.setVisible(scaleRefVisible);
    return () => {
      sr.dispose();
      scaleRef.current = null;
    };
  }, [scene]);

  useEffect(() => {
    scaleRef.current?.setVisible(scaleRefVisible);
  }, [scaleRefVisible]);

  // 3. Mount ForestInstancer lifecycle
  useEffect(() => {
    const fi = new ForestInstancer(scene);
    forestRef.current = fi;
    return () => {
      fi.dispose();
      forestRef.current = null;
    };
  }, [scene]);

  // 4. Load optional exhibit GLB directly into the main scene + silent InteractionRunner
  useEffect(() => {
    let cancelled = false;
    const prevRoot = exhibitRootRef.current;
    if (prevRoot) {
      scene.remove(prevRoot);
      exhibitRootRef.current = null;
    }
    interactionRef.current?.dispose();
    interactionRef.current = null;
    forestRef.current?.clear();
    onHudGroupsChange?.([]);
    onRegisterHudSelect?.(null);

    if (!exhibitModelUrl) return;

    void (async () => {
      try {
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(exhibitModelUrl);
        if (cancelled) return;

        const root = gltf.scene;
        root.name = "imago-showcase-exhibit";
        scene.add(root);
        exhibitRootRef.current = root;

        if (forestEnabled && exhibitCategory === "foliage") {
          forestRef.current?.buildFromSource(root, { count: 48 });
        }

        // Silent-by-default scene.json lookup
        const sceneJsonUrl =
          exhibitSceneJsonUrl ??
          (exhibitModelUrl.startsWith("http") || exhibitModelUrl.startsWith("/")
            ? exhibitModelUrl.replace(/[^/]+$/, "scene.json")
            : null);

        if (sceneJsonUrl) {
          const runner = new InteractionRunner(root, camera, gl.domElement, (groups) => {
            if (!cancelled) onHudGroupsChange?.(groups);
          });
          const hasInteractions = await runner.loadFromUrl(sceneJsonUrl);
          if (cancelled) {
            runner.dispose();
            return;
          }
          if (hasInteractions) {
            interactionRef.current = runner;
            onRegisterHudSelect?.((groupIdx, variantId) => runner.selectHudVariant(groupIdx, variantId));
          } else {
            runner.dispose();
          }
        }
      } catch (err) {
        console.warn("[ShowcaseEnhancerBridge] Failed to load exhibit GLB:", err);
      }
    })();

    return () => {
      cancelled = true;
      if (exhibitRootRef.current) {
        scene.remove(exhibitRootRef.current);
        exhibitRootRef.current = null;
      }
      interactionRef.current?.dispose();
      interactionRef.current = null;
      forestRef.current?.clear();
      onRegisterHudSelect?.(null);
    };
  }, [exhibitModelUrl, exhibitSceneJsonUrl, scene, camera, gl]);

  // 5. Toggle ForestInstancer reactively
  useEffect(() => {
    const fi = forestRef.current;
    const root = exhibitRootRef.current;
    if (!fi || !root) return;
    if (forestEnabled && exhibitCategory === "foliage") {
      fi.buildFromSource(root, { count: 48 });
    } else {
      fi.clear();
    }
  }, [forestEnabled, exhibitCategory]);

  // 6. Per-frame updates (water shader time + smooth door animation)
  useFrame((_state, delta) => {
    envMgrRef.current?.update(delta);
    interactionRef.current?.update(delta);
  });

  return null;
}
