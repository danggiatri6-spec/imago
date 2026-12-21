import { useEffect, useState } from "react";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { GltfModel } from "./GltfModel";

export interface ObjCompanionAssets {
  mtlFiles: File[];
  textureFiles: File[];
}

const localMeshFileCache = new Map<string, File>();
const objCompanionCache = new Map<string, ObjCompanionAssets>();

export function registerLocalMeshFile(url: string, file: File): void {
  localMeshFileCache.set(url, file);
}

export function unregisterLocalMeshFile(url: string): void {
  localMeshFileCache.delete(url);
  objCompanionCache.delete(url);
}

export function registerObjCompanionAssets(url: string, assets: ObjCompanionAssets): void {
  objCompanionCache.set(url, assets);
}

export interface UniversalMeshModelProps {
  url: string;
  fileName?: string;
  accentHex?: string;
  onLoaded?: () => void;
}

function getMeshExt(url: string, fileName?: string): string {
  const target = (fileName || url).split("?")[0].split("#")[0].trim().toLowerCase();
  const dotIdx = target.lastIndexOf(".");
  return dotIdx >= 0 ? target.slice(dotIdx) : ".glb";
}

function baseNameLower(p: string): string {
  const norm = p.replace(/\\/g, "/").split("?")[0].split("#")[0].trim();
  const idx = norm.lastIndexOf("/");
  return (idx >= 0 ? norm.slice(idx + 1) : norm).toLowerCase();
}

function sanitizeObjText(raw: string, keepMtllib: boolean): string {
  let out = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!keepMtllib) {
    out = out.replace(/^\s*mtllib\b.*$/gim, "# $&");
  }
  return out;
}

function normalizeImportedGroup(
  root: THREE.Object3D,
  accentHex = "#38bdf8",
  isObjLike = false,
  fallbackDiffuseMap?: THREE.Texture | null,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = "ImportedUniversalMesh";
  wrapper.add(root);

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (mesh.geometry && !mesh.geometry.getAttribute("normal")) {
        try {
          mesh.geometry.computeVertexNormals();
        } catch {
          // Ignore malformed geometries
        }
      }

      const upgradeMat = (mat: THREE.Material | null | undefined): THREE.Material => {
        if (!mat) {
          return new THREE.MeshStandardMaterial({
            color: fallbackDiffuseMap ? "#ffffff" : accentHex,
            map: fallbackDiffuseMap ?? null,
            roughness: 0.52,
            metalness: 0.14,
            side: isObjLike ? THREE.DoubleSide : THREE.FrontSide,
          });
        }
        // OBJLoader / MTLLoader assigns MeshPhongMaterial — convert to PBR StandardMaterial preserving all maps
        if (isObjLike && (mat as THREE.MeshPhongMaterial).isMeshPhongMaterial) {
          const phong = mat as THREE.MeshPhongMaterial;
          const diffuseMap = phong.map ?? fallbackDiffuseMap ?? null;
          if (diffuseMap) {
            diffuseMap.colorSpace = THREE.SRGBColorSpace;
            diffuseMap.needsUpdate = true;
          }
          const color = diffuseMap
            ? new THREE.Color("#ffffff")
            : phong.color
              ? phong.color.clone()
              : new THREE.Color(accentHex);
          return new THREE.MeshStandardMaterial({
            name: phong.name,
            color,
            map: diffuseMap,
            normalMap: phong.normalMap ?? null,
            bumpMap: phong.bumpMap ?? null,
            bumpScale: phong.bumpScale ?? 1,
            alphaMap: phong.alphaMap ?? null,
            emissive: phong.emissive ? phong.emissive.clone() : new THREE.Color(0x000000),
            emissiveMap: phong.emissiveMap ?? null,
            roughness: 0.58,
            metalness: 0.1,
            transparent: phong.transparent && (phong.opacity ?? 1) < 0.98,
            opacity: phong.opacity ?? 1,
            alphaTest: phong.alphaMap ? 0.35 : 0,
            side: THREE.DoubleSide,
          });
        }
        const std = mat as THREE.MeshStandardMaterial & { transmission?: number };
        if (isObjLike) {
          std.side = THREE.DoubleSide;
          if (!std.map && fallbackDiffuseMap) {
            fallbackDiffuseMap.colorSpace = THREE.SRGBColorSpace;
            std.map = fallbackDiffuseMap;
            std.color.set("#ffffff");
            std.needsUpdate = true;
          }
        }
        if (std.transparent && (std.opacity ?? 1) >= 0.98 && !(std.transmission && std.transmission > 0)) {
          std.transparent = false;
          std.depthWrite = true;
          std.alphaTest = Math.max(std.alphaTest || 0, 0.35);
          std.needsUpdate = true;
        } else if (std.transparent) {
          mesh.renderOrder = Math.max(mesh.renderOrder, 4);
        }
        return mat;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => upgradeMat(m));
      } else {
        mesh.material = upgradeMat(mesh.material);
      }
    }
  });

  // Auto-center X/Z and place bottom at y = 0 for clean placement on terrain
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (Number.isFinite(maxDim) && (maxDim > 60 || (maxDim > 0 && maxDim < 0.04))) {
      const targetSize = 2.0;
      const factor = targetSize / maxDim;
      root.scale.multiplyScalar(factor);
      root.updateMatrixWorld(true);
      box.setFromObject(root);
    }
    const center = new THREE.Vector3();
    box.getCenter(center);
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= box.min.y;
  }

  return wrapper;
}

export function UniversalMeshModel({ url, fileName, accentHex = "#38bdf8", onLoaded }: UniversalMeshModelProps) {
  const ext = getMeshExt(url, fileName);
  const isGltf = ext === ".glb" || ext === ".gltf";
  const [loadedGroup, setLoadedGroup] = useState<THREE.Group | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isGltf) {
      setLoadedGroup(null);
      setFailed(false);
      return;
    }

    let cancelled = false;
    const createdBlobUrls: string[] = [];
    setFailed(false);
    setLoadedGroup(null);

    const loadMesh = async () => {
      try {
        let root: THREE.Object3D | null = null;
        let fallbackDiffuseMap: THREE.Texture | null = null;
        const cachedFile = localMeshFileCache.get(url);

        if (ext === ".obj") {
          let objText: string;
          if (cachedFile) {
            objText = await cachedFile.text();
          } else {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            objText = await resp.text();
          }

          const companions = objCompanionCache.get(url);
          const textureUrlByName = new Map<string, string>();
          if (companions?.textureFiles.length) {
            for (const tf of companions.textureFiles) {
              const tUrl = URL.createObjectURL(tf);
              createdBlobUrls.push(tUrl);
              textureUrlByName.set(baseNameLower(tf.name), tUrl);
            }
          }

          const objLoader = new OBJLoader();
          const hasMtl = Boolean(companions && companions.mtlFiles.length > 0);

          if (hasMtl && companions) {
            const manager = new THREE.LoadingManager();
            manager.setURLModifier((reqUrl) => {
              const key = baseNameLower(reqUrl);
              const matched = textureUrlByName.get(key);
              if (matched) return matched;
              // Fallback: match without extension (e.g. .tga -> .png)
              const stem = key.replace(/\.[^.]+$/, "");
              for (const [k, v] of textureUrlByName.entries()) {
                if (k.replace(/\.[^.]+$/, "") === stem) return v;
              }
              return reqUrl;
            });

            const mtlText = (await companions.mtlFiles[0]!.text())
              .replace(/^\uFEFF/, "")
              .replace(/\r\n?/g, "\n");
            const mtlLoader = new MTLLoader(manager);
            const materials = mtlLoader.parse(mtlText, "");
            materials.preload();
            objLoader.setMaterials(materials);
          } else if (textureUrlByName.size > 0) {
            // User uploaded .obj + image(s) without .mtl: apply first companion image directly as diffuse map
            const firstTexUrl = textureUrlByName.values().next().value as string | undefined;
            if (firstTexUrl) {
              fallbackDiffuseMap = await new THREE.TextureLoader().loadAsync(firstTexUrl);
              fallbackDiffuseMap.colorSpace = THREE.SRGBColorSpace;
            }
          }

          const clean = sanitizeObjText(objText, hasMtl);
          root = objLoader.parse(clean);
        } else if (ext === ".fbx") {
          const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
          if (cachedFile) {
            const buf = await cachedFile.arrayBuffer();
            root = new FBXLoader().parse(buf, "");
          } else {
            root = await new FBXLoader().loadAsync(url);
          }
        } else if (ext === ".stl") {
          const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
          const geom = cachedFile
            ? new STLLoader().parse(await cachedFile.arrayBuffer())
            : await new STLLoader().loadAsync(url);
          geom.computeVertexNormals();
          root = new THREE.Mesh(
            geom,
            new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide }),
          );
        } else if (ext === ".ply") {
          const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
          const geom = cachedFile
            ? new PLYLoader().parse(await cachedFile.arrayBuffer())
            : await new PLYLoader().loadAsync(url);
          geom.computeVertexNormals();
          const hasVertexColors = Boolean(geom.getAttribute("color"));
          root = new THREE.Mesh(
            geom,
            new THREE.MeshStandardMaterial({
              color: hasVertexColors ? "#ffffff" : accentHex,
              vertexColors: hasVertexColors,
              roughness: 0.45,
              metalness: 0.2,
              side: THREE.DoubleSide,
            }),
          );
        } else if (ext === ".dae") {
          const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
          const companions = objCompanionCache.get(url);
          const textureUrlByName = new Map<string, string>();
          for (const textureFile of companions?.textureFiles ?? []) {
            const textureUrl = URL.createObjectURL(textureFile);
            createdBlobUrls.push(textureUrl);
            textureUrlByName.set(baseNameLower(textureFile.name), textureUrl);
          }

          // SL mesh exports commonly reference texture files by relative filename in the DAE.
          // Redirect those references to the files selected in the same batch upload.
          const manager = new THREE.LoadingManager();
          manager.setURLModifier((requestUrl) => {
            let requestName = requestUrl;
            try {
              requestName = decodeURIComponent(requestUrl);
            } catch {
              // Keep the original URL when it contains malformed escaping.
            }
            const key = baseNameLower(requestName);
            const exact = textureUrlByName.get(key);
            if (exact) return exact;
            const stem = key.replace(/\.[^.]+$/, "");
            for (const [fileName, localUrl] of textureUrlByName.entries()) {
              if (fileName.replace(/\.[^.]+$/, "") === stem) return localUrl;
            }
            return requestUrl;
          });

          const colladaLoader = new ColladaLoader(manager);
          const res = cachedFile
            ? colladaLoader.parse(await cachedFile.text(), "")
            : await colladaLoader.loadAsync(url);
          root = res.scene;
        } else if (ext === ".3ds") {
          const { TDSLoader } = await import("three/examples/jsm/loaders/TDSLoader.js");
          root = cachedFile
            ? new TDSLoader().parse(await cachedFile.arrayBuffer(), "")
            : await new TDSLoader().loadAsync(url);
        } else if (ext === ".usdz") {
          const { USDZLoader } = await import("three/examples/jsm/loaders/USDZLoader.js");
          root = cachedFile
            ? new USDZLoader().parse(await cachedFile.arrayBuffer())
            : await new USDZLoader().loadAsync(url);
        } else if (ext === ".3mf") {
          const { ThreeMFLoader } = await import("three/examples/jsm/loaders/3MFLoader.js");
          root = cachedFile
            ? new ThreeMFLoader().parse(await cachedFile.arrayBuffer())
            : await new ThreeMFLoader().loadAsync(url);
        } else if (ext === ".amf") {
          const { AMFLoader } = await import("three/examples/jsm/loaders/AMFLoader.js");
          root = cachedFile
            ? new AMFLoader().parse(await cachedFile.arrayBuffer())
            : await new AMFLoader().loadAsync(url);
        } else if (ext === ".wrl") {
          const { VRMLLoader } = await import("three/examples/jsm/loaders/VRMLLoader.js");
          root = cachedFile
            ? new VRMLLoader().parse(await cachedFile.text(), "")
            : await new VRMLLoader().loadAsync(url);
        }

        if (!cancelled && root) {
          const isObjLike = ext === ".obj" || ext === ".stl" || ext === ".ply" || ext === ".dae";
          setLoadedGroup(normalizeImportedGroup(root, accentHex, isObjLike, fallbackDiffuseMap));
          onLoaded?.();
        }
      } catch (err) {
        console.error("[UniversalMeshModel] Failed to load mesh:", ext, fileName, err);
        if (!cancelled) {
          setFailed(true);
        }
      }
    };

    void loadMesh();

    return () => {
      cancelled = true;
      for (const u of createdBlobUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // Ignore
        }
      }
    };
  }, [url, ext, isGltf, accentHex, fileName]);

  if (isGltf) {
    return <GltfModel url={url} onSceneLoaded={onLoaded} />;
  }

  if (failed) {
    return (
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.9, 0.9, 0.9]} />
        <meshStandardMaterial color="#f87171" roughness={0.5} />
      </mesh>
    );
  }

  if (!loadedGroup) {
    return (
      <mesh position={[0, 0.4, 0]}>
        <boxGeometry args={[0.6, 0.6, 0.6]} />
        <meshStandardMaterial color={accentHex} wireframe transparent opacity={0.65} />
      </mesh>
    );
  }

  return <primitive object={loadedGroup} />;
}
