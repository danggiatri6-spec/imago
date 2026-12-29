import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const INREALM_API_BASE = "https://inrealm2-api.onrender.com";

interface CloudSceneAsset {
  path: string;
  url: string;
  sha256: string;
}

interface CloudSceneModel {
  id?: string;
  name?: string;
  asset?: string;
  position?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}

interface CloudScenePayload {
  scene_id: string;
  title: string;
  ground_type?: string;
  capabilities?: {
    sky?: boolean;
    ocean?: boolean;
    river_lake?: boolean;
    season?: boolean;
  };
  manifest?: {
    ground_type?: string;
    ocean_enabled?: boolean;
    content?: {
      models?: CloudSceneModel[];
    };
  };
  assets?: CloudSceneAsset[];
}

export function InRealmCloudSceneLayer({ sceneId }: { sceneId: string }) {
  const groupRef = useRef<THREE.Group | null>(null);
  const [showOcean, setShowOcean] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.setCrossOrigin("anonymous");
    const loadedObjects: THREE.Object3D[] = [];

    (async () => {
      try {
        const res = await fetch(
          `${INREALM_API_BASE}/api/v1/inrealm/public/scenes/${encodeURIComponent(sceneId)}`,
        );
        if (!res.ok || cancelled) return;
        const payload = (await res.json()) as CloudScenePayload;
        if (cancelled) return;

        const oceanOn =
          payload.capabilities?.ocean ??
          payload.manifest?.ocean_enabled ??
          payload.ground_type !== "land_only";
        setShowOcean(Boolean(oceanOn));

        const assetUrlByPath = new Map<string, string>();
        for (const a of payload.assets ?? []) {
          assetUrlByPath.set(a.path, a.url);
        }

        const models = payload.manifest?.content?.models ?? [];
        const uniqueUrls = new Map<string, Promise<THREE.Group>>();
        const loadGlb = (url: string) => {
          let p = uniqueUrls.get(url);
          if (!p) {
            p = new Promise<THREE.Group>((resolve, reject) => {
              loader.load(
                url,
                (gltf) => resolve(gltf.scene),
                undefined,
                reject,
              );
            });
            uniqueUrls.set(url, p);
          }
          return p;
        };

        for (const m of models) {
          const apath = m.asset ?? "";
          const url = assetUrlByPath.get(apath);
          if (!url) continue;
          try {
            const proto = await loadGlb(url);
            if (cancelled || !groupRef.current) return;
            const inst = proto.clone(true);
            const isFoliage = /(tree|palm|coconut|pine|spruce|larch|cedar|fir|willow|cypress|redwood|sequoia|acacia|oak|birch|maple|sakura|cherry|blossom|canopy|bush|shrub|grass|fern|foliage|leaf|leaves|plant|flower|vine|hedge|bamboo)/i.test(
              `${m.name ?? ""} ${apath}`,
            );
            inst.userData.walkable = !isFoliage;
            if (isFoliage) inst.userData.noCollision = true;
            inst.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (!mesh.isMesh) return;
              mesh.userData.walkable = !isFoliage;
              if (isFoliage) mesh.userData.noCollision = true;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const mat of mats) {
                if (!mat) continue;
                mat.side = THREE.DoubleSide;
                const std = mat as THREE.MeshStandardMaterial;
                if (std.map || std.alphaMap) {
                  std.alphaTest = Math.max(std.alphaTest ?? 0, 0.35);
                }
                mat.needsUpdate = true;
              }
            });

            // Convert SL Z-up (x, y, z) to Three.js Y-up (x, z, -y)
            const pos = m.position ?? [0, 0, 0];
            inst.position.set(pos[0], pos[2], -pos[1]);
            const rot = m.rotation ?? [0, 0, 0, 1];
            inst.quaternion.set(rot[0], rot[2], -rot[1], rot[3]).normalize();
            const scl = m.scale ?? [1, 1, 1];
            inst.scale.set(scl[0], scl[2], scl[1]);

            groupRef.current.add(inst);
            loadedObjects.push(inst);
          } catch {
            // Skip individual broken GLB without crashing the scene
          }
        }
      } catch {
        // Ignore network errors cleanly
      }
    })();

    return () => {
      cancelled = true;
      if (groupRef.current) {
        for (const obj of loadedObjects) {
          groupRef.current.remove(obj);
        }
      }
    };
  }, [sceneId]);

  return (
    <group name={`inrealm-cloud-scene-${sceneId}`}>
      <ambientLight intensity={0.72} color="#dbeafe" />
      <directionalLight position={[120, 180, 90]} intensity={1.35} color="#fff7ed" />
      <hemisphereLight args={["#93c5fd", "#334155", 0.55]} />
      {showOcean && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[2400, 2400, 1, 1]} />
          <meshStandardMaterial
            color="#0b6b7a"
            roughness={0.18}
            metalness={0.15}
            transparent
            opacity={0.9}
          />
        </mesh>
      )}
      <group ref={groupRef} />
    </group>
  );
}
