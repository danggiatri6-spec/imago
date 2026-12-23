import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { sampleTidewaterIslandHeight } from "./tidewaterHeightfield";

// CC0 Poly Haven scans, pinned to an immutable Tidewater source commit.
// Provenance and licence details: docs/TIDEWATER_SCANNED_ASSETS.md
const SOURCE = "https://raw.githubusercontent.com/dgreenheck/tidewater/4811ba48d795197de5621985f404e765c0b7c0ef/public/models/debris/";

const ASSETS = [
  { id: "dead_quiver_trunk", count: 9, scale: 1.0, seed: 11 },
  { id: "dead_quiver_branch_01", count: 14, scale: 1.2, seed: 23 },
  { id: "dead_quiver_branch_02", count: 14, scale: 1.2, seed: 37 },
  { id: "lambis_shell", count: 26, scale: 1.8, seed: 51 },
] as const;

function random01(seed: number): number {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function makeBeachMatrices(count: number, seed: number, scale: number): THREE.Matrix4[] {
  const matrices: THREE.Matrix4[] = [];
  const transform = new THREE.Object3D();
  for (let i = 0, attempt = 0; i < count && attempt < count * 16; attempt++) {
    const angle = random01(seed + attempt * 3.1) * Math.PI * 2;
    const radial = 0.82 + random01(seed + attempt * 7.7 + 1) * 0.12;
    const x = Math.cos(angle) * 174 * radial;
    const z = -132 + Math.sin(angle) * 132 * radial;
    const y = sampleTidewaterIslandHeight(x, z);
    // Keep scans on the sandy swash line, away from submerged terrain and steep inland slopes.
    if (y < 0.15 || y > 3.8) continue;
    const size = scale * (0.78 + random01(seed + attempt * 11.3 + 2) * 0.58);
    transform.position.set(x, y + 0.025, z);
    transform.rotation.set(
      (random01(seed + attempt * 13.1 + 3) - 0.5) * 0.16,
      angle + random01(seed + attempt * 17.9 + 4) * Math.PI * 2,
      (random01(seed + attempt * 19.7 + 5) - 0.5) * 0.18,
    );
    transform.scale.setScalar(size);
    transform.updateMatrix();
    matrices.push(transform.matrix.clone());
    i++;
  }
  return matrices;
}

function disposeMaterial(material: THREE.Material) {
  const m = material as THREE.MeshStandardMaterial;
  m.map?.dispose();
  m.normalMap?.dispose();
  m.aoMap?.dispose();
  m.roughnessMap?.dispose();
  m.metalnessMap?.dispose();
  material.dispose();
}

/** Loads the original CC0 beach debris scans as native Three.js instanced meshes. */
export function TidewaterScannedDebris() {
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    let disposed = false;
    const owned: THREE.Object3D[] = [];

    const loadAsset = async (asset: (typeof ASSETS)[number]) => {
      const loader = new GLTFLoader();
      const textureLoader = new THREE.TextureLoader();
      const [gltf, albedo, normal, arm] = await Promise.all([
        loader.loadAsync(SOURCE + asset.id + ".glb"),
        textureLoader.loadAsync(SOURCE + asset.id + "_albedo.jpg"),
        textureLoader.loadAsync(SOURCE + asset.id + "_normal.jpg"),
        textureLoader.loadAsync(SOURCE + asset.id + "_arm.jpg"),
      ]);
      if (disposed) {
        albedo.dispose(); normal.dispose(); arm.dispose();
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          mesh.geometry?.dispose();
        });
        return;
      }

      albedo.colorSpace = THREE.SRGBColorSpace;
      normal.colorSpace = THREE.NoColorSpace;
      arm.colorSpace = THREE.NoColorSpace;
      for (const texture of [albedo, normal, arm]) {
        texture.anisotropy = 4;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
      }

      let sourceMesh: THREE.Mesh | null = null;
      gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!sourceMesh && mesh.isMesh && mesh.name.startsWith("LOD0")) sourceMesh = mesh;
      });
      if (!sourceMesh) {
        albedo.dispose(); normal.dispose(); arm.dispose();
        throw new Error("Tidewater scan is missing its LOD0 mesh: " + asset.id);
      }

      const source = sourceMesh as THREE.Mesh;
      const geometry = source.geometry.clone();
      gltf.scene.updateMatrixWorld(true);
      geometry.applyMatrix4(source.matrixWorld);
      const uv = geometry.getAttribute("uv");
      if (uv) geometry.setAttribute("uv2", uv.clone());
      const material = new THREE.MeshStandardMaterial({
        map: albedo,
        normalMap: normal,
        aoMap: arm,
        roughnessMap: arm,
        metalnessMap: arm,
        roughness: 0.86,
        metalness: 0,
      });
      const matrices = makeBeachMatrices(asset.count, asset.seed, asset.scale);
      const instances = new THREE.InstancedMesh(geometry, material, matrices.length);
      instances.name = "TidewaterScanned_" + asset.id;
      matrices.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
      instances.instanceMatrix.needsUpdate = true;
      instances.castShadow = true;
      instances.receiveShadow = true;
      instances.frustumCulled = true;
      group.add(instances);
      owned.push(instances);

      gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
    };

    void Promise.allSettled(ASSETS.map(loadAsset)).then((results) => {
      results.forEach((result, index) => {
        if (result.status === "rejected" && !disposed) {
          console.warn("Tidewater CC0 beach scan unavailable:", ASSETS[index].id, result.reason);
        }
      });
    });

    return () => {
      disposed = true;
      for (const object of owned) {
        group.remove(object);
        const mesh = object as THREE.InstancedMesh;
        mesh.geometry.dispose();
        disposeMaterial(mesh.material as THREE.Material);
      }
    };
  }, []);

  return <group ref={groupRef} name="TidewaterScannedBeachDebris" />;
}
