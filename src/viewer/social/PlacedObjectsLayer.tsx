import {
  DEFAULT_OBJECT_MATERIAL_LAYERS,
  buildSlGltfPbrTextures,
} from "./objectTextureEngine";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { Html, TransformControls } from "@react-three/drei";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { UniversalMeshModel } from "../assets/UniversalMeshModel";
import type { GlbSubMeshInfo, PlacedLinkPart, PlacedWorldObject, SlMeshGeometryData } from "./favoritesAndSearch";
import { buildParametricPrimGeometry, buildSculptGridIndices } from "./slPrimGeometry";
import { createPlanarMappedGeometry } from "./planarUvMapping";
import { generateNonOverlappingTriangleLightmapUVs } from "../environment/lightmapUv";
import { findNearestTriangleEdge, findNearestTriangleVertex, getMeshTriangleTopology } from "./meshTopologyCore";

export type MeshEditSelectionMode = "object" | "vertex" | "edge" | "face";
export interface MeshTopologySelection {
  objectId: string;
  meshName: string;
  mode: Exclude<MeshEditSelectionMode, "object">;
  faceIndex: number;
  vertexIndex?: number;
  edgeVertexIndices?: [number, number];
}

export type ObjectEditInteractionMode = "sl" | "mobile-topdown";
export type SlGizmoMode = "translate" | "rotate" | "scale";
export type SlGizmoSpace = "world" | "local" | "reference";

const sharedCustomTextureLoader = new THREE.TextureLoader();
const customBaseTextureCache = new Map<string, THREE.Texture>();
const MAX_CACHED_CUSTOM_TEXTURES = 64;

function getOrLoadCachedCustomTexture(dataUrl: string, colorSpace: THREE.ColorSpace): THREE.Texture {
  const key = `${colorSpace}:${dataUrl}`;
  let baseTex = customBaseTextureCache.get(key);
  if (!baseTex) {
    if (customBaseTextureCache.size >= MAX_CACHED_CUSTOM_TEXTURES) {
      const oldestKey = customBaseTextureCache.keys().next().value;
      if (oldestKey) {
        const oldest = customBaseTextureCache.get(oldestKey);
        oldest?.dispose();
        customBaseTextureCache.delete(oldestKey);
      }
    }
    baseTex = sharedCustomTextureLoader.load(dataUrl);
    baseTex.colorSpace = colorSpace;
    customBaseTextureCache.set(key, baseTex);
  }
  const cloned = baseTex.clone();
  cloned.colorSpace = colorSpace;
  cloned.needsUpdate = true;
  return cloned;
}

function StudioMirrorObject({ accentHex, glow = 1.2 }: { accentHex: string; glow?: number }) {
  const reflector = useMemo(() => {
    const geom = new THREE.PlaneGeometry(1.75, 2.35);
    const ref = new Reflector(geom, {
      clipBias: 0.003,
      textureWidth: 256,
      textureHeight: 256,
      color: 0xcbd5e1,
    });
    ref.position.set(0, 1.28, 0.05);
    return ref;
  }, []);

  useEffect(() => {
    return () => {
      reflector.geometry.dispose();
      if (Array.isArray(reflector.material)) {
        reflector.material.forEach((m) => m.dispose());
      } else {
        reflector.material.dispose();
      }
      reflector.getRenderTarget().dispose();
    };
  }, [reflector]);

  return (
    <group>
      <mesh position={[0, 1.28, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.92, 2.52, 0.08]} />
        <meshStandardMaterial color="#161d29" roughness={0.35} metalness={0.55} />
      </mesh>
      <mesh position={[0, 2.54, 0.04]}>
        <boxGeometry args={[1.82, 0.045, 0.04]} />
        <meshStandardMaterial color={accentHex} emissive={accentHex} emissiveIntensity={glow} />
      </mesh>
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.98, 0.1, 0.42]} />
        <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.35} />
      </mesh>
      <primitive object={reflector} />
    </group>
  );
}


function LinkPartNode({
  part,
  isSelectedPart,
  registerRef,
  onSelectPart,
}: {
  part: PlacedLinkPart;
  isSelectedPart: boolean;
  registerRef: (node: THREE.Group | null) => void;
  onSelectPart: (partId: string) => void;
}) {
  const partLayers = useMemo(
    () => ({ ...DEFAULT_OBJECT_MATERIAL_LAYERS, ...(part.materialLayers ?? {}) }),
    [part.materialLayers],
  );
  const pbrTex = useMemo(() => {
    const hasPattern = partLayers.baseLayer !== "solid" || partLayers.emissivePattern !== "none";
    if (!hasPattern) return null;
    return buildSlGltfPbrTextures(part.accentHex, partLayers);
  }, [part.accentHex, partLayers]);

  useEffect(() => () => { pbrTex?.dispose(); }, [pbrTex]);

  const shape = part.slPrimShape ?? "box";
  const primGeometry = useMemo(
    () => buildParametricPrimGeometry(shape, part.slPrimParams),
    [shape, part.slPrimParams],
  );
  useEffect(() => () => primGeometry.dispose(), [primGeometry]);
  const baseScale = part.scale ?? 1;
  const sx = part.scaleX ?? baseScale;
  const sy = part.scaleY ?? baseScale;
  const sz = part.scaleZ ?? baseScale;
  const glow = part.glow ?? 0.35;

  return (
    <group
      ref={registerRef}
      position={[part.localX, part.localY, part.localZ]}
      rotation={[part.rotationX ?? 0, part.rotationY, part.rotationZ ?? 0]}
      scale={[sx, sy, sz]}
      name={`LinkPart_${part.partId}`}
      onPointerDown={(e) => {
        if (e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) {
          e.stopPropagation();
          onSelectPart(part.partId);
        }
      }}
      onContextMenu={(e) => {
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        onSelectPart(part.partId);
      }}
    >
      {part.objectKind === "custom-glb" && part.glbUrl ? (
        <UniversalMeshModel url={part.glbUrl} fileName={part.glbFileName} accentHex={part.accentHex} />
      ) : (
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <primitive object={primGeometry} attach="geometry" />
          <meshStandardMaterial
            color={pbrTex ? "#ffffff" : part.accentHex}
            map={pbrTex?.baseColorMap ?? null}
            normalMap={pbrTex?.normalMap ?? null}
            roughness={partLayers.roughness}
            metalness={partLayers.metalness}
            emissive={pbrTex?.emissiveMap ? partLayers.emissiveColor : part.accentHex}
            emissiveMap={pbrTex?.emissiveMap ?? null}
            emissiveIntensity={pbrTex?.emissiveMap ? partLayers.emissiveIntensity : glow * 0.25}
            transparent={partLayers.opacity < 0.99}
            opacity={partLayers.opacity}
          />
        </mesh>
      )}
      {isSelectedPart && (
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[1.08, 1.08, 1.08]} />
          <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.85} />
        </mesh>
      )}
    </group>
  );
}

function MediaFace({ url, faceIndex }: { url: string; faceIndex: number }) {
  let safeUrl: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    safeUrl = parsed.href;
  } catch {
    return null;
  }
  const transforms: Array<{ position: [number, number, number]; rotation: [number, number, number] }> = [
    { position: [0.501, 0, 0], rotation: [0, Math.PI / 2, 0] },
    { position: [-0.501, 0, 0], rotation: [0, -Math.PI / 2, 0] },
    { position: [0, 0.501, 0], rotation: [-Math.PI / 2, 0, 0] },
    { position: [0, -0.501, 0], rotation: [Math.PI / 2, 0, 0] },
    { position: [0, 0, 0.501], rotation: [0, 0, 0] },
    { position: [0, 0, -0.501], rotation: [0, Math.PI, 0] },
  ];
  const transform = transforms[faceIndex] ?? transforms[4]!;
  return <Html position={transform.position} rotation={transform.rotation} transform occlude distanceFactor={1.4}
    style={{ width: "512px", height: "320px", pointerEvents: "auto", overflow: "hidden", background: "#111" }}>
    <iframe src={safeUrl} title="Object media surface" sandbox="allow-scripts allow-forms allow-pointer-lock"
      referrerPolicy="no-referrer" allow="autoplay; fullscreen"
      style={{ width: "100%", height: "100%", border: 0, background: "#111" }} />
  </Html>;
}

function ParametricPrimMesh({ item }: { item: PlacedWorldObject }) {
  const fallbackGeometry = useMemo(() => {
    const base = buildParametricPrimGeometry(item.slPrimShape ?? "box", item.slPrimParams);
    const fallbackMapping = item.materialLayers?.mappingType ?? item.mappingType ?? "default";
    const hasPlanarFace = Object.values(item.selectedFaceMaterials ?? {}).some((face) => face.mappingType === "planar");
    if (fallbackMapping !== "planar" && !hasPlanarFace) return base;
    const mapped = createPlanarMappedGeometry(base, fallbackMapping, item.selectedFaceMaterials);
    base.dispose();
    return mapped;
  }, [item.slPrimShape, item.slPrimParams, item.mappingType, item.materialLayers?.mappingType, item.selectedFaceMaterials]);
  const [sculptGeometry, setSculptGeometry] = useState<THREE.BufferGeometry | null>(null);

  useEffect(() => {
    const dataUrl = item.slPrimParams?.sculptMapDataUrl;
    if (item.slPrimShape !== "sculpt" || !dataUrl) {
      setSculptGeometry(null);
      return;
    }
    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      const canvas = document.createElement("canvas");
      const width = Math.max(2, Math.min(64, image.naturalWidth));
      const height = Math.max(2, Math.min(64, image.naturalHeight));
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      const positions: number[] = [];
      const uvs: number[] = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const offset = (y * width + x) * 4;
          uvs.push(x / (width - 1), 1 - y / (height - 1));
          positions.push(
            (pixels[offset]! / 255 - 0.5),
            (pixels[offset + 1]! / 255 - 0.5),
            (pixels[offset + 2]! / 255 - 0.5),
          );
        }
      }
      const indices = buildSculptGridIndices(
        width,
        height,
        item.slPrimParams?.sculptType ?? "plane",
      );
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const fallbackMapping = item.materialLayers?.mappingType ?? item.mappingType ?? "default";
      const hasPlanarFace = Object.values(item.selectedFaceMaterials ?? {}).some((face) => face.mappingType === "planar");
      if (fallbackMapping === "planar" || hasPlanarFace) {
        const mapped = createPlanarMappedGeometry(geometry, fallbackMapping, item.selectedFaceMaterials);
        geometry.dispose();
        if (alive) setSculptGeometry(mapped);
        else mapped.dispose();
      } else if (alive) {
        setSculptGeometry(geometry);
      } else {
        geometry.dispose();
      }
    };
    image.onerror = () => {
      if (alive) setSculptGeometry(null);
    };
    image.src = dataUrl;
    return () => {
      alive = false;
    };
  }, [item.slPrimShape, item.slPrimParams?.sculptMapDataUrl, item.mappingType, item.materialLayers?.mappingType, item.selectedFaceMaterials]);

  useEffect(() => () => fallbackGeometry.dispose(), [fallbackGeometry]);
  useEffect(() => () => sculptGeometry?.dispose(), [sculptGeometry]);
  return <primitive object={sculptGeometry ?? fallbackGeometry} attach="geometry" />;
}

function SlXmlMeshGeometry({ data, mappingType, faceMappings }: { data: SlMeshGeometryData; mappingType?: "default" | "planar"; faceMappings?: PlacedWorldObject["selectedFaceMaterials"] }) {
  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3));
    if (data.normals && data.normals.length === data.positions.length) {
      geom.setAttribute("normal", new THREE.Float32BufferAttribute(data.normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    if (data.uvs && data.uvs.length > 0) {
      geom.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
    }
    if (data.indices && data.indices.length > 0) {
      geom.setIndex(data.indices);
    }
    geom.computeBoundingBox();
    const box = geom.boundingBox;
    if (box) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      if (maxDim > 2.5 || maxDim < 0.25) {
        const s = 1 / maxDim;
        geom.translate(-center.x, -box.min.y, -center.z);
        geom.scale(s, s, s);
      } else {
        geom.translate(-center.x, -box.min.y, -center.z);
      }
    }
    if (mappingType === "planar" || Object.values(faceMappings ?? {}).some((face) => face.mappingType === "planar")) {
      const mapped = createPlanarMappedGeometry(geom, mappingType ?? "default", faceMappings);
      geom.dispose();
      return mapped;
    }
    return geom;
  }, [data, mappingType, faceMappings]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <primitive object={geometry} attach="geometry" />;
}

function ObjectMeshBody({
  item,
  selectedLinkpartName,
  registerPartRef,
  onSelectPart,
}: {
  item: PlacedWorldObject;
  selectedLinkpartName?: string | null;
  registerPartRef?: (partId: string, node: THREE.Group | null) => void;
  onSelectPart?: (partId: string) => void;
}) {
  const glow = item.glow ?? 0.45;
  const scriptGroupRef = useRef<THREE.Group>(null);
  const [glbLoadTick, setGlbLoadTick] = useState(0);
  const handleGlbLoaded = useCallback(() => setGlbLoadTick((value) => value + 1), []);
  const layers = useMemo(
    () => ({ ...DEFAULT_OBJECT_MATERIAL_LAYERS, ...(item.materialLayers ?? {}) }),
    [item.materialLayers],
  );
  const [customImgs, setCustomImgs] = useState<{
    base: HTMLImageElement | null;
    normal: HTMLImageElement | null;
    orm: HTMLImageElement | null;
    emissive: HTMLImageElement | null;
  }>({ base: null, normal: null, orm: null, emissive: null });

  useEffect(() => {
    let alive = true;
    const loadSlot = (url: string | undefined, key: "base" | "normal" | "orm" | "emissive") => {
      if (!url) {
        setCustomImgs((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (alive) setCustomImgs((prev) => ({ ...prev, [key]: img }));
      };
      img.src = url;
    };
    loadSlot(layers.customBaseDataUrl, "base");
    loadSlot(layers.customNormalDataUrl, "normal");
    loadSlot(layers.customOrmDataUrl, "orm");
    loadSlot(layers.customEmissiveDataUrl, "emissive");
    return () => {
      alive = false;
    };
  }, [
    layers.customBaseDataUrl,
    layers.customNormalDataUrl,
    layers.customOrmDataUrl,
    layers.customEmissiveDataUrl,
  ]);

  const pbrTex = useMemo(() => {
    const hasCustomOrPattern =
      layers.baseLayer !== "solid" ||
      layers.emissivePattern !== "none" ||
      Boolean(customImgs.base || customImgs.normal || customImgs.orm || customImgs.emissive);
    if (!hasCustomOrPattern) return null;
    return buildSlGltfPbrTextures(layers.baseColorHex ?? item.accentHex, layers, customImgs);
  }, [item.accentHex, layers, customImgs]);

  useEffect(() => {
    return () => {
      pbrTex?.dispose();
    };
  }, [pbrTex]);

  const normalScaleVec = useMemo(
    () => new THREE.Vector2(layers.normalScale, layers.normalScale),
    [layers.normalScale],
  );

  const faceMaterialProps = useMemo(() => {
    const created: THREE.Texture[] = [];
    const props = Array.from({ length: 6 }, (_, faceIndex) => {
      const face = item.selectedFaceMaterials?.[faceIndex];
      if (!face) return {};
      const repeatU = Math.max(0.1, Math.min(32, face.repeatU ?? face.repeat ?? layers.repeatU ?? layers.repeat ?? 1));
      const repeatV = Math.max(0.1, Math.min(32, face.repeatV ?? face.repeat ?? layers.repeatV ?? layers.repeat ?? 1));
      const rotation = THREE.MathUtils.degToRad(face.uvRotationDeg ?? layers.uvRotationDeg);
      const offsetU = face.uvOffsetU ?? layers.uvOffsetU ?? 0;
      const offsetV = face.uvOffsetV ?? layers.uvOffsetV ?? 0;
      const configure = (url: string | undefined, colorSpace: THREE.ColorSpace) => {
        if (!url) return null;
        const texture = getOrLoadCachedCustomTexture(url, colorSpace);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeatU, repeatV);
        texture.offset.set(offsetU, offsetV);
        texture.rotation = rotation;
        texture.center.set(0.5, 0.5);
        created.push(texture);
        return texture;
      };
      return {
        ...(face.customBaseDataUrl ? { map: configure(face.customBaseDataUrl, THREE.SRGBColorSpace), color: "#ffffff" } : {}),
        ...(face.customNormalDataUrl ? { normalMap: configure(face.customNormalDataUrl, THREE.NoColorSpace) } : {}),
        ...(face.customOrmDataUrl ? {
          aoMap: configure(face.customOrmDataUrl, THREE.NoColorSpace),
          roughnessMap: configure(face.customOrmDataUrl, THREE.NoColorSpace),
          metalnessMap: configure(face.customOrmDataUrl, THREE.NoColorSpace),
        } : {}),
        ...(face.customEmissiveDataUrl ? { emissiveMap: configure(face.customEmissiveDataUrl, THREE.SRGBColorSpace) } : {}),
        ...(face.emissiveColor ? { emissive: face.emissiveColor } : {}),
        ...(face.normalScale !== undefined ? { normalScale: new THREE.Vector2(face.normalScale, face.normalScale) } : {}),
        ...(face.aoIntensity !== undefined ? { aoMapIntensity: face.aoIntensity } : {}),
      };
    });
    return { props, textures: created };
  }, [item.selectedFaceMaterials, layers.repeat, layers.repeatU, layers.repeatV, layers.uvRotationDeg, layers.uvOffsetU, layers.uvOffsetV]);

  useEffect(() => () => {
    faceMaterialProps.textures.forEach((texture) => texture.dispose());
  }, [faceMaterialProps]);

  const matProps = {
    color: pbrTex ? (customImgs.base ? (layers.baseColorHex ?? item.accentHex) : "#ffffff") : (layers.baseColorHex ?? item.accentHex),
    map: pbrTex?.baseColorMap ?? null,
    normalMap: pbrTex?.normalMap ?? null,
    normalScale: normalScaleVec,
    aoMap: pbrTex?.ormMap ?? null,
    aoMapIntensity: layers.aoIntensity,
    roughnessMap: pbrTex?.ormMap ?? null,
    roughness: layers.roughness,
    metalnessMap: pbrTex?.ormMap ?? null,
    metalness: layers.metalness,
    emissive: pbrTex?.emissiveMap ? layers.emissiveColor : item.accentHex,
    emissiveMap: pbrTex?.emissiveMap ?? null,
    emissiveIntensity: pbrTex?.emissiveMap ? layers.emissiveIntensity : glow * 0.25,
    transparent: layers.opacity < 0.99,
    opacity: layers.opacity,
  };


  useEffect(() => {
    const grp = scriptGroupRef.current;
    if (!grp) return;
    const allocatedTextures: THREE.Texture[] = [];
    const allocatedMaterials: THREE.Material[] = [];
    const allocatedGeometries: THREE.BufferGeometry[] = [];
    const allocatedPbrBundles: Array<{ dispose: () => void }> = [];

    const restoreOriginals = () => {
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const originalMaterials = mesh.userData.__origMaterials as THREE.Material[] | undefined;
        if (originalMaterials) {
          mesh.material = mesh.userData.__origMaterialArray ? originalMaterials : originalMaterials[0]!;
        }
        const originalGeometry = mesh.userData.__origGeometry as THREE.BufferGeometry | undefined;
        if (originalGeometry) mesh.geometry = originalGeometry;
        const originalReceiveShadow = mesh.userData.__origReceiveShadow as boolean | undefined;
        if (typeof originalReceiveShadow === "boolean") mesh.receiveShadow = originalReceiveShadow;
      });
    };

    const disposeAllocated = () => {
      for (const tex of allocatedTextures) {
        tex.dispose();
      }
      allocatedTextures.length = 0;
      for (const mat of allocatedMaterials) {
        mat.dispose();
      }
      allocatedMaterials.length = 0;
      for (const geometry of allocatedGeometries) geometry.dispose();
      allocatedGeometries.length = 0;
      for (const bundle of allocatedPbrBundles) bundle.dispose();
      allocatedPbrBundles.length = 0;
    };

    const applyLayerToMesh = (mesh: THREE.Mesh, layerCfg: Partial<typeof layers>) => {
      const merged = { ...layers, ...layerCfg };
      if (!mesh.userData.__origMaterials) {
        mesh.userData.__origMaterialArray = Array.isArray(mesh.material);
        mesh.userData.__origMaterials = Array.isArray(mesh.material)
          ? [...mesh.material]
          : [mesh.material];
      }
      const origMats = mesh.userData.__origMaterials as THREE.Material[];
      if (!mesh.userData.__origGeometry) mesh.userData.__origGeometry = mesh.geometry;
      if (mesh.userData.__origReceiveShadow === undefined) mesh.userData.__origReceiveShadow = mesh.receiveShadow;
      // A baked lightmap already encodes occlusion, so realtime shadow maps would
      // darken the same texels a second time.
      mesh.receiveShadow = !merged.bakedLightmapDataUrl;
      const sourceGeometry = mesh.userData.__origGeometry as THREE.BufferGeometry;
      const fallbackMapping = layers.mappingType ?? item.mappingType ?? "default";
      const hasPlanarFace = Object.values(item.selectedFaceMaterials ?? {}).some((face) => face.mappingType === "planar");
      if (merged.bakedLightmapDataUrl) {
        const unwrapped = generateNonOverlappingTriangleLightmapUVs(sourceGeometry);
        mesh.geometry = unwrapped.geometry;
        allocatedGeometries.push(unwrapped.geometry);
      } else if (fallbackMapping === "planar" || hasPlanarFace) {
        const mapped = createPlanarMappedGeometry(sourceGeometry, fallbackMapping, item.selectedFaceMaterials);
        mesh.geometry = mapped;
        allocatedGeometries.push(mapped);
      } else {
        mesh.geometry = sourceGeometry;
      }
      const nextMats = origMats.map((origMat, materialIndex) => {
        if (!origMat || (!(origMat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(origMat as THREE.MeshPhongMaterial).isMeshPhongMaterial)) return origMat;
        const faceLayer = item.selectedFaceMaterials?.[materialIndex];
        const effectiveLayer = faceLayer ? { ...merged, ...faceLayer } : merged;
        const repU = Math.max(0.1, Math.min(32, effectiveLayer.repeatU ?? effectiveLayer.repeat ?? 1));
        const repV = Math.max(0.1, Math.min(32, effectiveLayer.repeatV ?? effectiveLayer.repeat ?? 1));
        const rotRad = ((effectiveLayer.uvRotationDeg ?? 0) * Math.PI) / 180;
        const legacy = item.materialSystem === "legacy";
        const std = legacy
          ? new THREE.MeshPhongMaterial({
              color: effectiveLayer.baseColorHex ?? item.accentHex, opacity: effectiveLayer.opacity, transparent: effectiveLayer.opacity < 0.99,
              specular: effectiveLayer.legacySpecularColor ?? "#777777", shininess: effectiveLayer.legacyShininess ?? 30,
              map: (origMat as THREE.MeshStandardMaterial).map?.clone() ?? null,
              emissiveMap: (origMat as THREE.MeshStandardMaterial).emissiveMap?.clone() ?? null,
              emissive: effectiveLayer.emissiveColor, emissiveIntensity: effectiveLayer.emissiveIntensity, side: THREE.DoubleSide,
            })
          : (origMat.clone() as THREE.MeshStandardMaterial);
        if (!legacy) {
          if (effectiveLayer.baseColorHex) std.color.set(effectiveLayer.baseColorHex);
          (std as THREE.MeshStandardMaterial).roughness = effectiveLayer.roughness;
          (std as THREE.MeshStandardMaterial).metalness = effectiveLayer.metalness;
          (std as THREE.MeshStandardMaterial).opacity = effectiveLayer.opacity;
          (std as THREE.MeshStandardMaterial).transparent = effectiveLayer.opacity < 0.99;
          (std as THREE.MeshStandardMaterial).emissiveIntensity = effectiveLayer.emissiveIntensity;
        }
        allocatedMaterials.push(std);

        const configureRepeat = (tex: THREE.Texture | null | undefined) => {
          if (!tex) return;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(repU, repV);
          tex.offset.set(effectiveLayer.uvOffsetU ?? 0, effectiveLayer.uvOffsetV ?? 0);
          tex.rotation = rotRad;
          tex.center.set(0.5, 0.5);
          tex.needsUpdate = true;
        };
        if (legacy) {
          if (std.map) { allocatedTextures.push(std.map); configureRepeat(std.map); }
          if (std.emissiveMap) { allocatedTextures.push(std.emissiveMap); configureRepeat(std.emissiveMap); }
        }
        const generatedPbr = effectiveLayer.baseLayer !== "solid" || effectiveLayer.emissivePattern !== "none"
          ? buildSlGltfPbrTextures(effectiveLayer.baseColorHex ?? item.accentHex, effectiveLayer)
          : null;
        if (generatedPbr) {
          allocatedPbrBundles.push(generatedPbr);
          if (!effectiveLayer.customBaseDataUrl) {
            std.map = generatedPbr.baseColorMap;
            std.color.set("#ffffff");
            configureRepeat(generatedPbr.baseColorMap);
          }
          if (!legacy) {
            const pbrMaterial = std as THREE.MeshStandardMaterial;
            pbrMaterial.normalMap = generatedPbr.normalMap;
            pbrMaterial.aoMap = generatedPbr.ormMap;
            pbrMaterial.roughnessMap = generatedPbr.ormMap;
            pbrMaterial.metalnessMap = generatedPbr.ormMap;
            configureRepeat(generatedPbr.normalMap);
            configureRepeat(generatedPbr.ormMap);
          }
          if (!effectiveLayer.customEmissiveDataUrl && generatedPbr.emissiveMap) {
            std.emissiveMap = generatedPbr.emissiveMap;
            configureRepeat(generatedPbr.emissiveMap);
          }
        }
        if (effectiveLayer.customBaseDataUrl) {
          const t = getOrLoadCachedCustomTexture(effectiveLayer.customBaseDataUrl, THREE.SRGBColorSpace);
          allocatedTextures.push(t);
          configureRepeat(t);
          std.map = t;
          std.color.set(effectiveLayer.baseColorHex ?? item.accentHex);
        } else if (std.map && !legacy && !generatedPbr) {
          const clonedMap = std.map.clone();
          allocatedTextures.push(clonedMap);
          configureRepeat(clonedMap);
          std.map = clonedMap;
        }
        if (!legacy && effectiveLayer.customNormalDataUrl) {
          const t = getOrLoadCachedCustomTexture(effectiveLayer.customNormalDataUrl, THREE.NoColorSpace);
          allocatedTextures.push(t);
          configureRepeat(t);
          (std as THREE.MeshStandardMaterial).normalMap = t;
        } else if (!legacy && (std as THREE.MeshStandardMaterial).normalMap) {
          const clonedNorm = (std as THREE.MeshStandardMaterial).normalMap!.clone();
          allocatedTextures.push(clonedNorm);
          configureRepeat(clonedNorm);
          (std as THREE.MeshStandardMaterial).normalMap = clonedNorm;
        }
        if (!legacy && effectiveLayer.customOrmDataUrl) {
          const t = getOrLoadCachedCustomTexture(effectiveLayer.customOrmDataUrl, THREE.NoColorSpace);
          allocatedTextures.push(t);
          configureRepeat(t);
          const pbrMaterial = std as THREE.MeshStandardMaterial;
          pbrMaterial.aoMap = t;
          pbrMaterial.roughnessMap = t;
          pbrMaterial.metalnessMap = t;
        }
        if (effectiveLayer.customEmissiveDataUrl) {
          const t = getOrLoadCachedCustomTexture(effectiveLayer.customEmissiveDataUrl, THREE.SRGBColorSpace);
          allocatedTextures.push(t);
          configureRepeat(t);
          std.emissiveMap = t;
        }
        if (effectiveLayer.bakedLightmapDataUrl) {
          const lightmap = getOrLoadCachedCustomTexture(effectiveLayer.bakedLightmapDataUrl, THREE.NoColorSpace);
          allocatedTextures.push(lightmap);
          lightmap.channel = 1;
          lightmap.wrapS = THREE.ClampToEdgeWrapping;
          lightmap.wrapT = THREE.ClampToEdgeWrapping;
          const lightmapMaterial = std as THREE.MeshStandardMaterial | THREE.MeshPhongMaterial;
          lightmapMaterial.lightMap = lightmap;
          lightmapMaterial.lightMapIntensity = THREE.MathUtils.clamp(effectiveLayer.bakedLightmapIntensity ?? 1, 0, 4);
        } else {
          const lightmapMaterial = std as THREE.MeshStandardMaterial | THREE.MeshPhongMaterial;
          lightmapMaterial.lightMap = null;
        }
        std.needsUpdate = true;
        return std;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    };

    const hasLinkparts = Boolean(item.linkpartMaterials && Object.keys(item.linkpartMaterials).length > 0);
    const hasMaterialOverrides = Boolean(item.materialLayers && Object.keys(item.materialLayers).length > 0);
    const hasCustomBase = Boolean(layers.customBaseDataUrl || layers.customNormalDataUrl || layers.customOrmDataUrl || layers.customEmissiveDataUrl || layers.bakedLightmapDataUrl);
    const hasFaceOverrides = Object.keys(item.selectedFaceMaterials ?? {}).length > 0;
    const isCustomRepeat = (layers.repeatU ?? layers.repeat) !== 1 || (layers.repeatV ?? layers.repeat) !== 1;
    if (item.objectKind === "custom-glb" && (hasLinkparts || hasMaterialOverrides || hasCustomBase || hasFaceOverrides || isCustomRepeat || (item.mappingType === "planar" || layers.mappingType === "planar" || Object.values(item.selectedFaceMaterials ?? {}).some((face) => face.mappingType === "planar")) || item.materialSystem === "legacy" || Boolean(layers.bakedLightmapDataUrl))) {
      const timer = window.setTimeout(() => {
        grp.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (mesh.geometry instanceof THREE.RingGeometry) return;
          const partOverride = mesh.name && item.linkpartMaterials?.[mesh.name];
          if (partOverride) {
            applyLayerToMesh(mesh, partOverride);
          } else if (hasMaterialOverrides || hasCustomBase || hasFaceOverrides || isCustomRepeat || (item.mappingType === "planar" || layers.mappingType === "planar" || Object.values(item.selectedFaceMaterials ?? {}).some((face) => face.mappingType === "planar")) || item.materialSystem === "legacy") {
            applyLayerToMesh(mesh, layers);
          }
        });
      }, 150);
      return () => {
        window.clearTimeout(timer);
        restoreOriginals();
        disposeAllocated();
      };
    }
    return () => {
      restoreOriginals();
      disposeAllocated();
    };
  }, [item.objectKind, item.materialLayers, item.selectedFaceMaterials, item.linkpartMaterials, item.mappingType, item.materialSystem, layers, glbLoadTick]);


  // Apply GLB sub-mesh isolation (glbSubMeshName), hiddenSubMeshes, and subMeshTransforms
  useEffect(() => {
    if (item.objectKind !== "custom-glb") return;
    const grp = scriptGroupRef.current;
    if (!grp) return;

    const applySubMeshState = () => {
      const hiddenSet = new Set(item.hiddenSubMeshes ?? []);
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry instanceof THREE.RingGeometry) return;

        if (item.glbSubMeshName) {
          mesh.visible = mesh.name === item.glbSubMeshName;
        } else {
          mesh.visible = !hiddenSet.has(mesh.name);
        }

        if (!mesh.userData.__origTransformSaved) {
          mesh.userData.__origPos = mesh.position.clone();
          mesh.userData.__origRot = mesh.rotation.clone();
          mesh.userData.__origScale = mesh.scale.clone();
          mesh.userData.__origTransformSaved = true;
        }

        const customTr = item.subMeshTransforms?.[mesh.name];
        if (customTr) {
          mesh.position.set(customTr.x, customTr.y, customTr.z);
          mesh.rotation.set(customTr.rx, customTr.ry, customTr.rz);
          mesh.scale.set(customTr.sx, customTr.sy, customTr.sz);
        } else if (mesh.userData.__origTransformSaved) {
          mesh.position.copy(mesh.userData.__origPos as THREE.Vector3);
          mesh.rotation.copy(mesh.userData.__origRot as THREE.Euler);
          mesh.scale.copy(mesh.userData.__origScale as THREE.Vector3);
        }
      });
    };

    applySubMeshState();
    const t1 = window.setTimeout(applySubMeshState, 220);
    const t2 = window.setTimeout(applySubMeshState, 900);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [item.objectKind, item.glbUrl, item.glbSubMeshName, item.hiddenSubMeshes, item.subMeshTransforms]);

  useFrame((state, delta) => {
    const grp = scriptGroupRef.current;
    if (!grp) return;
    if (item.scriptId === "spin") {
      grp.rotation.y += delta * 0.85;
      grp.position.y = 0;
    } else if (item.scriptId === "hover") {
      grp.position.y = Math.sin(state.clock.elapsedTime * 2.2) * 0.16;
    } else {
      grp.rotation.y = 0;
      grp.position.y = 0;
    }
  });

  return (
    <group ref={scriptGroupRef}>
      {item.objectKind === "studio-mirror" && (
        <StudioMirrorObject accentHex={item.accentHex} glow={Math.max(0.4, glow * 2)} />
      )}

      {item.objectKind === "cafe-table" && (
        <group>
          <mesh position={[0, 0.42, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.12, 0.84, 14]} />
            <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.72, 0.72, 0.06, 24]} />
            <meshStandardMaterial
              {...matProps}
              color={pbrTex ? "#ffffff" : "#f8fafc"}
            />
          </mesh>
          <mesh position={[0, 1.55, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 1.5, 10]} />
            <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh position={[0, 2.28, 0]} castShadow>
            <coneGeometry args={[1.25, 0.42, 16]} />
            <meshStandardMaterial
              {...matProps}
              emissive={item.accentHex}
              emissiveIntensity={glow * 0.35}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      )}

      {item.objectKind === "sakura-tree" && (
        <group>
          <mesh position={[0, 1.15, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.24, 2.3, 12]} />
            <meshStandardMaterial color="#5c4033" roughness={0.85} />
          </mesh>
          <mesh position={[0, 2.55, 0]} castShadow>
            <dodecahedronGeometry args={[1.15, 1]} />
            <meshStandardMaterial
              {...matProps}
              emissive={item.accentHex}
              emissiveIntensity={glow * 0.25}
            />
          </mesh>
          <mesh position={[0.75, 2.25, 0.35]} castShadow>
            <dodecahedronGeometry args={[0.78, 1]} />
            <meshStandardMaterial color="#fbcfe8" roughness={0.6} />
          </mesh>
          <mesh position={[-0.7, 2.3, -0.25]} castShadow>
            <dodecahedronGeometry args={[0.82, 1]} />
            <meshStandardMaterial color="#f472b6" roughness={0.6} />
          </mesh>
        </group>
      )}

      {item.objectKind === "star-lantern" && (
        <group>
          <mesh position={[0, 0.52, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.22, 1.04, 8]} />
            <meshStandardMaterial color="#64748b" roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.24, 0]}>
            <boxGeometry args={[0.34, 0.38, 0.34]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive={item.accentHex}
              emissiveIntensity={Math.max(0.4, glow * 2.4)}
              roughness={0.2}
            />
          </mesh>
          <mesh position={[0, 1.56, 0]} castShadow>
            <coneGeometry args={[0.42, 0.26, 4]} />
            <meshStandardMaterial color="#475569" roughness={0.75} />
          </mesh>
        </group>
      )}

      {item.objectKind === "beach-sofa" && (
        <group>
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.65, 0.36, 0.86]} />
            <meshStandardMaterial
              {...matProps}
              emissive={item.accentHex}
              emissiveIntensity={glow * 0.2}
            />
          </mesh>
          <mesh position={[0, 0.62, -0.32]} castShadow receiveShadow>
            <boxGeometry args={[1.65, 0.42, 0.22]} />
            <meshStandardMaterial color="#c4b5fd" roughness={0.7} />
          </mesh>
          <mesh position={[-0.76, 0.46, 0]} castShadow>
            <boxGeometry args={[0.16, 0.34, 0.86]} />
            <meshStandardMaterial color="#7c3aed" roughness={0.65} />
          </mesh>
          <mesh position={[0.76, 0.46, 0]} castShadow>
            <boxGeometry args={[0.16, 0.34, 0.86]} />
            <meshStandardMaterial color="#7c3aed" roughness={0.65} />
          </mesh>
        </group>
      )}

      {item.objectKind === "custom-glb" && item.glbUrl && (
        <UniversalMeshModel url={item.glbUrl} fileName={item.glbFileName} accentHex={item.accentHex} onLoaded={handleGlbLoaded} />
      )}

      {item.objectKind === "sl-prim" && (
        <mesh position={item.slMeshData ? [0, 0, 0] : [0, 0.5, 0]} castShadow receiveShadow>
          {item.slMeshData ? (
            <SlXmlMeshGeometry data={item.slMeshData} mappingType={item.materialLayers?.mappingType ?? item.mappingType} faceMappings={item.selectedFaceMaterials} />
          ) : (
            <ParametricPrimMesh item={item} />
          )}
          {!item.slMeshData && (item.slPrimShape ?? "box") === "box" && Object.entries(item.mediaFaces ?? {}).map(([faceKey, media]) => (
            <MediaFace key={faceKey} faceIndex={Number(faceKey)} url={media.url} />
          ))}
          {Array.from({ length: 6 }, (_, faceIndex) => {
            const faceLayer = item.selectedFaceMaterials?.[faceIndex];
            const faceOpacity = faceLayer?.opacity ?? layers.opacity;
            return item.materialSystem === "legacy" ? (
                <meshPhongMaterial key={faceIndex}
                  color={faceLayer?.baseColorHex ?? layers.baseColorHex ?? item.accentHex}
                  map={(faceMaterialProps.props[faceIndex] as { map?: THREE.Texture }).map ?? pbrTex?.baseColorMap ?? null}
                  emissiveMap={(faceMaterialProps.props[faceIndex] as { emissiveMap?: THREE.Texture }).emissiveMap ?? null}
                  opacity={faceOpacity} transparent={faceOpacity < 0.99}
                  specular={faceLayer?.legacySpecularColor ?? layers.legacySpecularColor ?? "#777777"}
                  shininess={faceLayer?.legacyShininess ?? layers.legacyShininess ?? 30}
                  emissive={faceLayer?.emissiveColor ?? layers.emissiveColor}
                  emissiveIntensity={faceLayer?.emissiveIntensity ?? layers.emissiveIntensity}
                  side={THREE.DoubleSide} />
              ) : (
                <meshStandardMaterial key={faceIndex} {...matProps} {...faceMaterialProps.props[faceIndex]}
                  color={faceLayer?.baseColorHex ?? layers.baseColorHex ?? item.accentHex}
                  roughness={faceLayer?.roughness ?? layers.roughness} metalness={faceLayer?.metalness ?? layers.metalness}
                  opacity={faceOpacity} transparent={faceOpacity < 0.99}
                  emissiveIntensity={faceLayer?.emissiveIntensity ?? layers.emissiveIntensity} side={THREE.DoubleSide} />
              );
          })}
        </mesh>
      )}

      {item.objectKind === "point-light" && (
        <group>
          <mesh position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.18, 16, 12]} />
            <meshStandardMaterial
              color={item.accentHex || "#fde68a"}
              emissive={item.accentHex || "#fde68a"}
              emissiveIntensity={2.2}
            />
          </mesh>
          <pointLight
            position={[0, 0.5, 0]}
            color={item.accentHex || "#fde68a"}
            intensity={item.lightIntensity ?? 4.5}
            distance={item.lightDistance ?? 18}
            decay={1.6}
          />
        </group>
      )}

      {item.objectKind === "spot-light" && (
        <group>
          <mesh position={[0, 0.55, 0]} rotation={[Math.PI * 0.15, 0, 0]} castShadow>
            <coneGeometry args={[0.22, 0.44, 16]} />
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.42, 0.1]}>
            <sphereGeometry args={[0.12, 12, 10]} />
            <meshStandardMaterial
              color={item.accentHex || "#f8fafc"}
              emissive={item.accentHex || "#f8fafc"}
              emissiveIntensity={2.5}
            />
          </mesh>
          <spotLight
            position={[0, 0.45, 0.12]}
            color={item.accentHex || "#f8fafc"}
            intensity={item.lightIntensity ?? 8.0}
            distance={item.lightDistance ?? 24}
            angle={0.58}
            penumbra={0.5}
            decay={1.4}
          />
        </group>
      )}

      {item.objectKind === "neon-strip" && (
        <group>
          <mesh position={[0, 0.16, 0]} castShadow>
            <boxGeometry args={[2.2, 0.08, 0.1]} />
            <meshStandardMaterial
              color={item.accentHex || "#22d3ee"}
              emissive={item.accentHex || "#22d3ee"}
              emissiveIntensity={2.8}
            />
          </mesh>
          <pointLight
            position={[0, 0.25, 0]}
            color={item.accentHex || "#22d3ee"}
            intensity={item.lightIntensity ?? 3.5}
            distance={item.lightDistance ?? 12}
            decay={1.8}
          />
        </group>
      )}

      {item.objectKind === "photo-arch" && (
        <group>
          <mesh position={[-1.1, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.13, 2.5, 12]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          <mesh position={[1.1, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.13, 2.5, 12]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          <mesh position={[0, 2.35, 0]} castShadow>
            <torusGeometry args={[1.1, 0.11, 12, 28, Math.PI]} />
            <meshStandardMaterial
              {...matProps}
              emissive={item.accentHex}
              emissiveIntensity={Math.max(0.2, glow)}
            />
          </mesh>
        </group>
      )}

      {item.linkedParts?.map((part) => (
        <LinkPartNode
          key={part.partId}
          part={part}
          isSelectedPart={selectedLinkpartName === part.partId}
          registerRef={(node) => registerPartRef?.(part.partId, node)}
          onSelectPart={(partId) => onSelectPart?.(partId)}
        />
      ))}
    </group>
  );
}

export interface PlacedObjectsLayerProps {
  objects: PlacedWorldObject[];
  selectedObjectId: string | null;
  multiSelectedIds?: string[];
  selectedLinkpartName?: string | null;
  interactionMode: ObjectEditInteractionMode;
  slGizmoMode: SlGizmoMode;
  slGizmoSpace: SlGizmoSpace;
  slGridSnap: number | null;
  topDownBuildActive: boolean;
  maxPlacementRadius?: number;
  sampleGroundHeight: (x: number, z: number) => number;
  onSelectObject: (instanceId: string | null, linkpartName?: string, shiftKey?: boolean) => void;
  onToggleTopDownBuild: (instanceId: string) => void;
  onUpdateObject: (instanceId: string, patch: Partial<PlacedWorldObject>) => void;
  onLiftModeChange: (lifting: boolean, elevationMeters?: number) => void;
  onGizmoDraggingChange: (dragging: boolean) => void;
  onGizmoDuplicateStart?: () => void;
  onScriptGreeterClick?: (item: PlacedWorldObject) => void;
  onObjectClick?: (item: PlacedWorldObject) => void;
  onDiscoveredGlbSubMeshes?: (instanceId: string, subMeshes: GlbSubMeshInfo[]) => void;
  meshEditMode?: MeshEditSelectionMode;
  onMeshTopologySelect?: (selection: MeshTopologySelection) => void;
}

export function PlacedObjectsLayer({
  objects,
  selectedObjectId,
  multiSelectedIds = [],
  selectedLinkpartName = null,
  interactionMode,
  slGizmoMode,
  slGizmoSpace,
  slGridSnap,
  topDownBuildActive,
  maxPlacementRadius = 510,
  sampleGroundHeight,
  onSelectObject,
  onToggleTopDownBuild,
  onUpdateObject,
  onLiftModeChange,
  onGizmoDraggingChange,
  onGizmoDuplicateStart,
  onScriptGreeterClick,
  onObjectClick,
  onDiscoveredGlbSubMeshes,
  meshEditMode = "object",
  onMeshTopologySelect,
}: PlacedObjectsLayerProps) {
  const { camera, gl } = useThree();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [liftingId, setLiftingId] = useState<string | null>(null);
  const [, setGlbScanTick] = useState(0);
  const objectGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const partGroupRefs = useRef<Map<string, THREE.Group>>(new Map());

  const longPressRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    timer: number;
  } | null>(null);

  useEffect(() => {
    const cancelLongPressOnMove = (ev: PointerEvent) => {
      const lp = longPressRef.current;
      if (!lp) return;
      if (Math.hypot(ev.clientX - lp.startX, ev.clientY - lp.startY) > 8) {
        window.clearTimeout(lp.timer);
        longPressRef.current = null;
      }
    };
    const cancelLongPressOnUp = () => {
      const lp = longPressRef.current;
      if (!lp) return;
      window.clearTimeout(lp.timer);
      longPressRef.current = null;
    };
    window.addEventListener("pointermove", cancelLongPressOnMove);
    window.addEventListener("pointerup", cancelLongPressOnUp);
    window.addEventListener("pointercancel", cancelLongPressOnUp);
    return () => {
      window.removeEventListener("pointermove", cancelLongPressOnMove);
      window.removeEventListener("pointerup", cancelLongPressOnUp);
      window.removeEventListener("pointercancel", cancelLongPressOnUp);
    };
  }, []);

  const dragStateRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    startElev: number;
    baseGroundY: number;
    mode: "pending" | "move-xz" | "lift-y";
    holdTimer: number | null;
  } | null>(null);

  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());
  const dragPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const hitPointRef = useRef(new THREE.Vector3());

  // Global pointer move / up listeners for Mobile Top-Down direct drag & 0.3s long-press lift
  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (event: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      const dx = event.clientX - st.startClientX;
      const dy = event.clientY - st.startClientY;

      if (st.mode === "pending" && Math.hypot(dx, dy) > 6) {
        if (st.holdTimer !== null) {
          window.clearTimeout(st.holdTimer);
          st.holdTimer = null;
        }
        st.mode = "move-xz";
      }

      if (st.mode === "lift-y") {
        const rawElev = Math.max(0, Math.min(12, st.startElev - dy * 0.018));
        const snappedElev = rawElev < 0.12 ? 0 : Number(rawElev.toFixed(2));
        onUpdateObject(st.id, {
          elevationOffset: snappedElev,
          y: st.baseGroundY + snappedElev,
        });
        onLiftModeChange(true, snappedElev);
      } else if (st.mode === "move-xz") {
        const rect = gl.domElement.getBoundingClientRect();
        ndcRef.current.set(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        raycasterRef.current.setFromCamera(ndcRef.current, camera);
        dragPlaneRef.current.set(new THREE.Vector3(0, 1, 0), -(st.baseGroundY + st.startElev));
        if (raycasterRef.current.ray.intersectPlane(dragPlaneRef.current, hitPointRef.current)) {
          const clampedX = Math.max(-maxPlacementRadius, Math.min(maxPlacementRadius, hitPointRef.current.x));
          const clampedZ = Math.max(-maxPlacementRadius, Math.min(maxPlacementRadius, hitPointRef.current.z));
          const groundY = Math.max(-0.5, sampleGroundHeight(clampedX, clampedZ));
          st.baseGroundY = groundY;
          onUpdateObject(st.id, {
            x: Number(clampedX.toFixed(2)),
            z: Number(clampedZ.toFixed(2)),
            y: groundY + st.startElev,
          });
        }
      }
    };

    const handlePointerUp = () => {
      const st = dragStateRef.current;
      if (st?.holdTimer !== null && st?.holdTimer !== undefined) {
        window.clearTimeout(st.holdTimer);
      }
      dragStateRef.current = null;
      setDraggingId(null);
      setLiftingId(null);
      onLiftModeChange(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [draggingId, camera, gl, maxPlacementRadius, sampleGroundHeight, onUpdateObject, onLiftModeChange]);


  // Discover GLB sub-meshes when a custom-glb object is selected
  useEffect(() => {
    if (!selectedObjectId || !onDiscoveredGlbSubMeshes) return;
    const obj = objects.find((o) => o.instanceId === selectedObjectId);
    if (!obj || obj.objectKind !== "custom-glb" || obj.glbSubMeshName) return;

    const scan = () => {
      const grp = objectGroupRefs.current.get(selectedObjectId);
      if (!grp) return;
      const seen = new Set<string>();
      const found: GlbSubMeshInfo[] = [];
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry instanceof THREE.RingGeometry) return;
        const mName = mesh.name || `mesh_${found.length}`;
        if (seen.has(mName)) return;
        seen.add(mName);
        const parentName = mesh.parent?.name;
        const displayName =
          parentName &&
          parentName !== "ImportedUniversalMesh" &&
          parentName !== "GLTF_SceneRootNode" &&
          parentName !== "Scene" &&
          !parentName.startsWith("Placed_")
            ? `${parentName} (${mName})`
            : mName;
        found.push({ meshName: mName, displayName });
      });
      if (found.length > 0) {
        onDiscoveredGlbSubMeshes(selectedObjectId, found);
        setGlbScanTick((t) => t + 1);
      }
    };

    scan();
    const t1 = window.setTimeout(scan, 250);
    const t2 = window.setTimeout(scan, 1000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [selectedObjectId, objects, onDiscoveredGlbSubMeshes]);

  const beginObjectPointerDown = (event: ThreeEvent<PointerEvent>, item: PlacedWorldObject) => {
    // Shift + click on an object adds it to the current selection.
    // Marquee selection remains available when starting a drag on empty canvas.
    if (event.nativeEvent.shiftKey && event.nativeEvent.button === 0 && !event.nativeEvent.altKey) {
      // Stop R3F bubbling so the canvas-level miss handler cannot clear the additive selection.
      event.stopPropagation();
      onSelectObject(item.instanceId, selectedLinkpartName ?? undefined, true);
      return;
    }

    event.stopPropagation();

    if (item.scriptId === "greeter") {
      onScriptGreeterClick?.(item);
    }

    // Ctrl (or Cmd) + Left-Click: incremental multi-select toggle (plus linked-part / sub-mesh capture)
    if (event.nativeEvent.ctrlKey || event.nativeEvent.metaKey) {
      let cur: THREE.Object3D | null = event.object as THREE.Object3D | null;
      let linkPartId: string | undefined;
      while (cur) {
        if (cur.name.startsWith("LinkPart_")) {
          linkPartId = cur.name.slice("LinkPart_".length);
          break;
        }
        cur = cur.parent;
      }
      const hitMesh = event.object as THREE.Object3D | undefined;
      const glbPartName =
        hitMesh?.name && !hitMesh.name.startsWith("Placed_") && !hitMesh.name.startsWith("LinkPart_")
          ? hitMesh.name
          : undefined;
      onSelectObject(item.instanceId, linkPartId ?? glbPartName, true);
      return;
    }

    // Require long-press (420ms) on an unselected object before opening its edit menu
    if (selectedObjectId !== item.instanceId) {
      if (longPressRef.current) {
        window.clearTimeout(longPressRef.current.timer);
      }
      const startX = event.clientX;
      const startY = event.clientY;
      const timer = window.setTimeout(() => {
        longPressRef.current = null;
        navigator.vibrate?.(20);
        const hitMesh = event.object as THREE.Object3D | undefined;
    const rawPartName = hitMesh?.name && !hitMesh.name.startsWith("Placed_") ? hitMesh.name : undefined;
    onSelectObject(item.instanceId, rawPartName);
      }, 420);
      longPressRef.current = { id: item.instanceId, startX, startY, timer };
      return;
    }

    onSelectObject(item.instanceId, selectedLinkpartName ?? undefined);

    // In Desktop SL Mode, 3D TransformControls Gizmo handles drag directly (no accidental pointer-drag conflict)
    if (interactionMode === "sl" && !topDownBuildActive) {
      return;
    }

    if (item.locked) return;

    const elev = item.elevationOffset ?? 0;
    const baseGroundY = item.y - elev;

    const timer = window.setTimeout(() => {
      if (
        dragStateRef.current &&
        dragStateRef.current.id === item.instanceId &&
        dragStateRef.current.mode === "pending"
      ) {
        dragStateRef.current.mode = "lift-y";
        setLiftingId(item.instanceId);
        navigator.vibrate?.(20);
        onLiftModeChange(true, elev);
      }
    }, 680);

    dragStateRef.current = {
      id: item.instanceId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startElev: elev,
      baseGroundY,
      mode: "pending",
      holdTimer: timer,
    };
    setDraggingId(item.instanceId);
  };

  const selectedObj = objects.find((o) => o.instanceId === selectedObjectId) ?? null;
  const activeLinkedPart =
    selectedObj && selectedLinkpartName
      ? selectedObj.linkedParts?.find((part) => part.partId === selectedLinkpartName) ?? null
      : null;
  let activeGlbSubMeshObj: THREE.Object3D | undefined;
  if (selectedObj && selectedObj.objectKind === "custom-glb" && selectedLinkpartName && !activeLinkedPart) {
    const rootGrp = objectGroupRefs.current.get(selectedObj.instanceId);
    if (rootGrp) {
      rootGrp.traverse((child) => {
        if (!activeGlbSubMeshObj && (child as THREE.Mesh).isMesh && child.name === selectedLinkpartName) {
          activeGlbSubMeshObj = child;
        }
      });
    }
  }

  const selectedGroup = selectedObj
    ? activeLinkedPart
      ? partGroupRefs.current.get(`${selectedObj.instanceId}::${activeLinkedPart.partId}`)
      : activeGlbSubMeshObj ?? objectGroupRefs.current.get(selectedObj.instanceId)
    : undefined;
  const showSlGizmo =
    interactionMode === "sl" && !topDownBuildActive && Boolean(selectedObj) && !selectedObj?.locked && Boolean(selectedGroup);

  return (
    <group name="PlacedFavoritesObjects">
      {objects.map((item) => {
        const isSelected = selectedObjectId === item.instanceId;
        const isMultiSelected = !isSelected && multiSelectedIds.includes(item.instanceId);
        const isLifting = liftingId === item.instanceId;
        const scale = item.scale ?? 1;
        const sx = item.scaleX ?? scale;
        const sy = item.scaleY ?? scale;
        const sz = item.scaleZ ?? scale;
        const groundY = Math.max(-0.5, sampleGroundHeight(item.x, item.z));

        return (
          <group key={item.instanceId}>
            <group
              ref={(node) => {
                if (node) {
                  objectGroupRefs.current.set(item.instanceId, node);
                } else {
                  objectGroupRefs.current.delete(item.instanceId);
                }
              }}
              position={[item.x, item.y, item.z]}
              rotation={[item.rotationX ?? 0, item.rotationY, item.rotationZ ?? 0]}
              scale={[sx, sy, sz]}
              name={`Placed_${item.instanceId}`}
              userData={{
                walkable: item.walkable !== false,
                isPhysical: Boolean(item.isPhysical),
                isTemporary: Boolean(item.isTemporary),
                clickAction: item.clickAction ?? "touch",
              }}
              onPointerDown={(e) => beginObjectPointerDown(e, item)}
              onClick={(e) => {
                e.stopPropagation();
                if (meshEditMode !== "object" && Number.isInteger(e.faceIndex)) {
                  const hitObject = e.object as THREE.Mesh;
                  const geometry = hitObject?.geometry;
                  if (geometry?.isBufferGeometry) {
                    const topology = getMeshTriangleTopology(geometry, e.faceIndex!);
                    if (topology) {
                      const localHit = e.point.clone();
                      hitObject.worldToLocal(localHit);
                      if (meshEditMode === "face") {
                        onMeshTopologySelect?.({ objectId: item.instanceId, meshName: hitObject.name || "mesh", mode: "face", faceIndex: topology.faceIndex });
                        return;
                      }
                      if (meshEditMode === "vertex") {
                        const hit = findNearestTriangleVertex(topology, localHit, 0.35 / Math.max(hitObject.getWorldScale(new THREE.Vector3()).length() / Math.sqrt(3), 0.001));
                        if (hit) {
                          onMeshTopologySelect?.({ objectId: item.instanceId, meshName: hitObject.name || "mesh", mode: "vertex", faceIndex: topology.faceIndex, vertexIndex: hit.vertexIndex });
                          return;
                        }
                      }
                      if (meshEditMode === "edge") {
                        const hit = findNearestTriangleEdge(topology, localHit, 0.25 / Math.max(hitObject.getWorldScale(new THREE.Vector3()).length() / Math.sqrt(3), 0.001));
                        if (hit) {
                          onMeshTopologySelect?.({ objectId: item.instanceId, meshName: hitObject.name || "mesh", mode: "edge", faceIndex: topology.faceIndex, edgeVertexIndices: hit.vertexIndices });
                          return;
                        }
                      }
                    }
                  }
                  return;
                }
                if (item.selectFaceMode && typeof e.face?.materialIndex === "number") {
                  onUpdateObject(item.instanceId, { selectedFaceIndex: e.face.materialIndex });
                  return;
                }
                onObjectClick?.(item);
              }}
              onContextMenu={(e) => {
                e.stopPropagation();
                e.nativeEvent.preventDefault();
                if (e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) {
                  let cur: THREE.Object3D | null = e.object as THREE.Object3D | null;
                  let linkPartId: string | undefined;
                  while (cur) {
                    if (cur.name.startsWith("LinkPart_")) {
                      linkPartId = cur.name.slice("LinkPart_".length);
                      break;
                    }
                    cur = cur.parent;
                  }
                  const hitMesh = e.object as THREE.Object3D | undefined;
                  const glbPartName =
                    hitMesh?.name && !hitMesh.name.startsWith("Placed_") && !hitMesh.name.startsWith("LinkPart_")
                      ? hitMesh.name
                      : undefined;
                  onSelectObject(item.instanceId, linkPartId ?? glbPartName);
                } else {
                  onSelectObject(item.instanceId, selectedObjectId === item.instanceId ? (selectedLinkpartName ?? undefined) : undefined);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onToggleTopDownBuild(item.instanceId);
              }}
            >
              <ObjectMeshBody
                item={item}
                selectedLinkpartName={isSelected ? selectedLinkpartName : null}
                registerPartRef={(partId, node) => {
                  const key = `${item.instanceId}::${partId}`;
                  if (node) partGroupRefs.current.set(key, node);
                  else partGroupRefs.current.delete(key);
                }}
                onSelectPart={(partId) => {
                  onSelectObject(item.instanceId, partId);
                }}
              />

              {/* Selection / Multi-Select / Locked indicator ring */}
              {(isSelected || isMultiSelected) && (
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
                  <ringGeometry args={[1.18, 1.32, 40]} />
                  <meshBasicMaterial
                    color={
                      item.locked
                        ? "#f87171"
                        : isMultiSelected
                          ? "#a855f7"
                          : isLifting
                            ? "#facc15"
                            : topDownBuildActive
                              ? "#b8f36b"
                              : "#38bdf8"
                    }
                    transparent
                    opacity={0.88}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>

            {/* Vertical Drop-Line + Ground Projection Halo when lifted */}
            {(isLifting || (isSelected && item.y - groundY > 0.05)) && (
              <group position={[item.x, groundY, item.z]}>
                <mesh position={[0, Math.max(0.05, item.y - groundY) * 0.5, 0]}>
                  <cylinderGeometry args={[0.022, 0.022, Math.max(0.05, item.y - groundY), 8]} />
                  <meshBasicMaterial color="#facc15" transparent opacity={0.9} />
                </mesh>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
                  <ringGeometry args={[0.42, 0.56, 32]} />
                  <meshBasicMaterial color="#facc15" transparent opacity={0.85} side={THREE.DoubleSide} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}

      {/* Desktop Second Life 3-Axis Transform Gizmo (Red/Green/Blue X/Y/Z arrows, rotate rings, scale handles) */}
      {showSlGizmo && selectedObj && selectedGroup && (
        <TransformControls
          object={selectedGroup}
          mode={slGizmoMode}
          space={slGizmoSpace === "reference" ? "local" : slGizmoSpace}
          translationSnap={slGridSnap}
          rotationSnap={slGridSnap ? Math.PI / 12 : null}
          scaleSnap={slGridSnap ? 0.1 : null}
          onMouseDown={(event) => {
            if (event instanceof MouseEvent && event.shiftKey) onGizmoDuplicateStart?.();
            onGizmoDraggingChange(true);
          }}
          onMouseUp={() => {
            onGizmoDraggingChange(false);
            const pos = selectedGroup.position;
            const rot = selectedGroup.rotation;
            const scl = selectedGroup.scale;
            if (activeGlbSubMeshObj && selectedLinkpartName) {
              const nextMap = {
                ...(selectedObj.subMeshTransforms ?? {}),
                [selectedLinkpartName]: {
                  x: Number(pos.x.toFixed(3)),
                  y: Number(pos.y.toFixed(3)),
                  z: Number(pos.z.toFixed(3)),
                  rx: Number(rot.x.toFixed(4)),
                  ry: Number(rot.y.toFixed(4)),
                  rz: Number(rot.z.toFixed(4)),
                  sx: Number(Math.max(0.05, Math.min(20, scl.x)).toFixed(3)),
                  sy: Number(Math.max(0.05, Math.min(20, scl.y)).toFixed(3)),
                  sz: Number(Math.max(0.05, Math.min(20, scl.z)).toFixed(3)),
                },
              };
              onUpdateObject(selectedObj.instanceId, { subMeshTransforms: nextMap });
              return;
            }
            if (activeLinkedPart && selectedObj.linkedParts) {
              const nextSx = Number(Math.max(0.05, Math.min(20, scl.x)).toFixed(3));
              const nextSy = Number(Math.max(0.05, Math.min(20, scl.y)).toFixed(3));
              const nextSz = Number(Math.max(0.05, Math.min(20, scl.z)).toFixed(3));
              const updatedParts = selectedObj.linkedParts.map((pt) =>
                pt.partId === activeLinkedPart.partId
                  ? {
                      ...pt,
                      localX: Number(pos.x.toFixed(3)),
                      localY: Number(pos.y.toFixed(3)),
                      localZ: Number(pos.z.toFixed(3)),
                      rotationX: Number(rot.x.toFixed(4)),
                      rotationY: Number(rot.y.toFixed(4)),
                      rotationZ: Number(rot.z.toFixed(4)),
                      scaleX: nextSx,
                      scaleY: nextSy,
                      scaleZ: nextSz,
                      scale: Number(((nextSx + nextSy + nextSz) / 3).toFixed(3)),
                    }
                  : pt,
              );
              onUpdateObject(selectedObj.instanceId, { linkedParts: updatedParts });
              return;
            }
            const nextSx = Number(Math.max(0.1, Math.min(20, scl.x)).toFixed(2));
            const nextSy = Number(Math.max(0.1, Math.min(20, scl.y)).toFixed(2));
            const nextSz = Number(Math.max(0.1, Math.min(20, scl.z)).toFixed(2));
            const oldSx = selectedObj.scaleX ?? selectedObj.scale ?? 1;
            const oldSy = selectedObj.scaleY ?? selectedObj.scale ?? 1;
            const oldSz = selectedObj.scaleZ ?? selectedObj.scale ?? 1;
            const anchorOffset = selectedObj.stretchBothSides
              ? new THREE.Vector3()
              : new THREE.Vector3((nextSx - oldSx) * 0.5, (nextSy - oldSy) * 0.5, (nextSz - oldSz) * 0.5)
                  .applyQuaternion(selectedGroup.quaternion);
            const cx = Math.max(-maxPlacementRadius, Math.min(maxPlacementRadius, pos.x + anchorOffset.x));
            const cz = Math.max(-maxPlacementRadius, Math.min(maxPlacementRadius, pos.z + anchorOffset.z));
            const gy = Math.max(-0.5, sampleGroundHeight(cx, cz));
            const cy = Math.max(gy, Math.min(4096, pos.y + anchorOffset.y));
            const sourceMaterialLayers = selectedObj.materialLayers ?? DEFAULT_OBJECT_MATERIAL_LAYERS;
            // When texture stretching is enabled, leave the current material layers untouched.
            // When disabled, rescale repeats from a fully typed default/material layer object.
            const materialLayers = selectedObj.stretchTextures
              ? undefined
              : {
                  ...sourceMaterialLayers,
                  repeatU: Math.max(0.1, Math.min(32, (sourceMaterialLayers.repeatU ?? sourceMaterialLayers.repeat ?? 1) * nextSx / Math.max(0.01, oldSx))),
                  repeatV: Math.max(0.1, Math.min(32, (sourceMaterialLayers.repeatV ?? sourceMaterialLayers.repeat ?? 1) * nextSz / Math.max(0.01, oldSz))),
                };
            onUpdateObject(selectedObj.instanceId, {
              x: Number(cx.toFixed(2)),
              y: Number(cy.toFixed(2)),
              z: Number(cz.toFixed(2)),
              elevationOffset: Number(Math.max(0, cy - gy).toFixed(2)),
              rotationX: Number(rot.x.toFixed(3)),
              rotationY: Number(rot.y.toFixed(3)),
              rotationZ: Number(rot.z.toFixed(3)),
              scaleX: nextSx,
              scaleY: nextSy,
              scaleZ: nextSz,
              scale: Number(((nextSx + nextSy + nextSz) / 3).toFixed(2)),
              ...(materialLayers ? { materialLayers } : {}),
            });
          }}
        />
      )}
    </group>
  );
}
