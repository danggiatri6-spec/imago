import * as THREE from "three";

export type DualUvZoneKey = "head" | "chest" | "pelvis";
export type DualUvTextureSlotKey = "overlay" | "shimmer";

export interface ZoneBoundsConfig {
  yMin: number;
  yMax: number;
  halfWidth: number;
  minNormalZ: number;
  minZOffset: number;
}

export interface ZoneVisualParams {
  opacity?: number;
  roughness?: number;
  metalness?: number;
  pearlIntensity?: number;
  shimmerIntensity?: number;
  shimmerScale?: number;
  shimmerColor?: THREE.ColorRepresentation;
  debugZone?: boolean;
}

export interface MakeupPreset {
  id: string;
  label: string;
  params: Required<Omit<ZoneVisualParams, "debugZone" | "opacity">>;
}

export const EYESHADOW_MAKEUP_PRESETS: readonly MakeupPreset[] = [
  { id: "matte", label: "日常哑光", params: { roughness: 0.78, metalness: 0, pearlIntensity: 0, shimmerIntensity: 0, shimmerScale: 240, shimmerColor: "#ffffff" } },
  { id: "pearl", label: "细腻珠光", params: { roughness: 0.34, metalness: 0.18, pearlIntensity: 0.38, shimmerIntensity: 0.32, shimmerScale: 260, shimmerColor: "#fff3de" } },
  { id: "glossy", label: "水光湿润", params: { roughness: 0.14, metalness: 0.08, pearlIntensity: 0.55, shimmerIntensity: 0.45, shimmerScale: 300, shimmerColor: "#ffffff" } },
  { id: "glitter", label: "派对爆闪", params: { roughness: 0.22, metalness: 0.3, pearlIntensity: 0.48, shimmerIntensity: 0.95, shimmerScale: 210, shimmerColor: "#ffe0f7" } },
];

// Verified against RuthAndRoth/Ruth2 Mesh/Ruth2_v4/DAE/Ruth2v4.dae.
// Collada material ids/names are mat_head, mat_neck, mat_tank, mat_sleeves,
// mat_hands, mat_shorts and mat_stockings. These are material groups on the
// single Ruth2v4 body mesh, not guessed mesh-name aliases.
const EXACT_MATERIAL_SLOTS: Record<DualUvZoneKey, readonly string[]> = {
  head: ["mat_head", "mat_head-material"],
  chest: ["mat_tank", "mat_tank-material"],
  pelvis: ["mat_shorts", "mat_shorts-material"],
};

export const DEFAULT_ZONE_BOUNDS: Record<DualUvZoneKey, ZoneBoundsConfig> = {
  head: { yMin: 0.875, yMax: 0.955, halfWidth: 0.052, minNormalZ: 0.18, minZOffset: 0 },
  chest: { yMin: 0.690, yMax: 0.800, halfWidth: 0.115, minNormalZ: 0.12, minZOffset: -0.02 },
  pelvis: { yMin: 0.435, yMax: 0.545, halfWidth: 0.075, minNormalZ: -0.22, minZOffset: -0.035 },
};

interface DualUvUniforms {
  uLocalOverlayMap: { value: THREE.Texture | null };
  uLocalShimmerMap: { value: THREE.Texture | null };
  uHasLocalOverlay: { value: number };
  uHasShimmerMap: { value: number };
  uUseExistingUv1: { value: number };
  uZoneRect: { value: THREE.Vector4 };
  uMeshToAvatarBind: { value: THREE.Matrix4 };
  uMeshToAvatarNormal: { value: THREE.Matrix3 };
  uMinNormalZ: { value: number };
  uMinZ: { value: number };
  uFrontSign: { value: number };
  uOverlayOpacity: { value: number };
  uOverlayRoughness: { value: number };
  uOverlayMetalness: { value: number };
  uPearlIntensity: { value: number };
  uShimmerIntensity: { value: number };
  uShimmerScale: { value: number };
  uShimmerColor: { value: THREE.Color };
  uDebugZone: { value: number };
}

interface TextureSlotState {
  requestSeq: number;
  texture: THREE.Texture | null;
  ownedObjectUrl: string | null;
}

interface ZoneTemplateSource {
  geometry: THREE.BufferGeometry;
  materialIndex: number;
}

export type DualUvTemplateMode = "outline" | "mask";

interface ZoneRuntime {
  supported: boolean;
  templateSources: ZoneTemplateSource[];
  useExistingUv1: boolean;
  bounds: ZoneBoundsConfig;
  materials: Set<THREE.MeshStandardMaterial>;
  overlaySlot: TextureSlotState;
  shimmerSlot: TextureSlotState;
}

export interface DualUvCapabilities {
  supported: boolean;
  reason?: string;
  zones: Record<DualUvZoneKey, boolean>;
  detectedSlots: Array<{ mesh: string; material: string; assignedZone: DualUvZoneKey | null }>;
}

export interface SLDualUvController {
  readonly capabilities: DualUvCapabilities;
  setTexture(zone: DualUvZoneKey, slot: DualUvTextureSlotKey, source: File | string | null): void;
  setParams(zone: DualUvZoneKey, params: ZoneVisualParams): void;
  applyPreset(zone: DualUvZoneKey, presetId: string): void;
  updateBounds(zone: DualUvZoneKey, partial: Partial<ZoneBoundsConfig>): void;
  exportUvTemplate(zone: DualUvZoneKey, mode?: DualUvTemplateMode, resolution?: number): Promise<Blob | null>;
  dispose(): void;
}

const ZONE_KEYS: readonly DualUvZoneKey[] = ["head", "chest", "pelvis"];

function matchExactZone(name: string): DualUvZoneKey | null {
  const normalized = name.trim().toLowerCase();
  for (const zone of ZONE_KEYS) if (EXACT_MATERIAL_SLOTS[zone].includes(normalized)) return zone;
  return null;
}

function computeZoneRect(box: THREE.Box3, cfg: ZoneBoundsConfig, frontSign = 1) {
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 0.001);
  return {
    rect: new THREE.Vector4(center.x, Math.max(cfg.halfWidth * height, 0.001), box.min.y + cfg.yMin * height, Math.max((cfg.yMax - cfg.yMin) * height, 0.001)),
    minZ: center.z * frontSign + cfg.minZOffset * height,
  };
}

function patchMaterial(material: THREE.MeshStandardMaterial, zone: DualUvZoneKey, useUv1: boolean, rect: THREE.Vector4, minZ: number, minNormalZ: number, frontSign: number, meshToAvatarBind: THREE.Matrix4): DualUvUniforms {
  const existing = material.userData.slDualUvUniforms as DualUvUniforms | undefined;
  if (existing) return existing;

  const uniforms: DualUvUniforms = {
    uLocalOverlayMap: { value: null }, uLocalShimmerMap: { value: null },
    uHasLocalOverlay: { value: 0 }, uHasShimmerMap: { value: 0 },
    uUseExistingUv1: { value: useUv1 ? 1 : 0 }, uZoneRect: { value: rect.clone() },
    uMeshToAvatarBind: { value: meshToAvatarBind.clone() },
    uMeshToAvatarNormal: { value: new THREE.Matrix3().getNormalMatrix(meshToAvatarBind) },
    uMinNormalZ: { value: minNormalZ }, uMinZ: { value: minZ }, uFrontSign: { value: frontSign },
    uOverlayOpacity: { value: 1 }, uOverlayRoughness: { value: zone === "head" ? 0.34 : 0.45 },
    uOverlayMetalness: { value: 0 }, uPearlIntensity: { value: 0 },
    uShimmerIntensity: { value: 0 }, uShimmerScale: { value: 260 },
    uShimmerColor: { value: new THREE.Color("#fff3de") }, uDebugZone: { value: 0 },
  };
  material.userData.slDualUvUniforms = uniforms;
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const uvVarying = useUv1 ? "attribute vec2 aImagoUv1; varying vec2 vImagoUv1;" : "";
    const uvAssign = useUv1 ? "vImagoUv1 = aImagoUv1;" : "";
    const uvFrag = useUv1 ? "varying vec2 vImagoUv1;" : "";
    const uvRead = useUv1 ? "vImagoUv1" : "vec2(-1.0)";

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform mat4 uMeshToAvatarBind;
        uniform mat3 uMeshToAvatarNormal;
        varying vec3 vImagoBindPosition;
        varying vec3 vImagoBindNormal;
        ${uvVarying}`)
      .replace("#include <begin_vertex>", `vImagoBindPosition = (uMeshToAvatarBind * vec4(position,1.0)).xyz;
        vImagoBindNormal = normalize(uMeshToAvatarNormal * normal);
        ${uvAssign}
        #include <begin_vertex>`);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform sampler2D uLocalOverlayMap;
        uniform sampler2D uLocalShimmerMap;
        uniform float uHasLocalOverlay; uniform float uHasShimmerMap;
        uniform float uUseExistingUv1; uniform vec4 uZoneRect;
        uniform mat4 uMeshToAvatarBind; uniform mat3 uMeshToAvatarNormal;
        uniform float uMinNormalZ; uniform float uMinZ; uniform float uFrontSign;
        uniform float uOverlayOpacity; uniform float uOverlayRoughness;
        uniform float uOverlayMetalness; uniform float uPearlIntensity;
        uniform float uShimmerIntensity; uniform float uShimmerScale;
        uniform vec3 uShimmerColor; uniform float uDebugZone;
        varying vec3 vImagoBindPosition; varying vec3 vImagoBindNormal;
        ${uvFrag}
        float imagoHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec2 imagoUv = uUseExistingUv1 > 0.5 ? ${uvRead} :
          vec2((vImagoBindPosition.x - (uZoneRect.x-uZoneRect.y))/(2.0*uZoneRect.y),
               (vImagoBindPosition.y-uZoneRect.z)/uZoneRect.w);
        float imagoFront = uUseExistingUv1 > 0.5 ? 1.0 :
          smoothstep(uMinNormalZ-0.05,uMinNormalZ+0.05,normalize(vImagoBindNormal).z*uFrontSign) *
          smoothstep(uMinZ-0.008,uMinZ+0.008,vImagoBindPosition.z*uFrontSign);
        float imagoMask = 0.0; float imagoShimmerMask = 0.0;
        vec3 imagoOverlayColor = vec3(1.0);
        bool imagoInside = imagoFront > 0.001 && all(greaterThanEqual(imagoUv,vec2(0.0))) && all(lessThanEqual(imagoUv,vec2(1.0)));
        if (imagoInside) {
          if (uHasLocalOverlay > 0.5) {
            vec4 overlaySample = texture2D(uLocalOverlayMap, imagoUv);
            imagoOverlayColor = overlaySample.rgb;
            imagoMask = overlaySample.a * uOverlayOpacity * imagoFront;
            diffuseColor.rgb = mix(diffuseColor.rgb, overlaySample.rgb, imagoMask);
            imagoShimmerMask = imagoMask * (uHasShimmerMap > 0.5 ? texture2D(uLocalShimmerMap,imagoUv).r : 1.0);
          }
          if (uDebugZone > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(imagoUv,0.5), 0.45*imagoFront);
        }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uOverlayRoughness, imagoShimmerMask);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, clamp(uOverlayMetalness,0.0,0.45), imagoShimmerMask);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        if (imagoShimmerMask > 0.001) {
          vec3 N = normalize(normal); vec3 V = normalize(vViewPosition);
          float fresnel = pow(1.0-clamp(dot(N,V),0.0,1.0),2.6);
          totalEmissiveRadiance += mix(imagoOverlayColor,uShimmerColor,0.55) * fresnel * uPearlIntensity * imagoShimmerMask;
          if (uShimmerIntensity > 0.001) {
            vec2 cell = floor(imagoUv*uShimmerScale);
            float rnd = imagoHash(cell);
            float aa = clamp(1.0-fwidth(imagoUv.x*uShimmerScale)*0.45,0.12,1.0);
            float glint = smoothstep(0.88,0.99,rnd) * aa;
            totalEmissiveRadiance += uShimmerColor * glint * uShimmerIntensity * imagoShimmerMask;
          }
        }`);
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}|imago-dual-uv-${zone}-${useUv1 ? "uv1" : "rest"}-v1`;
  material.needsUpdate = true;
  return uniforms;
}

export function attachSLDualUvSystem(root: THREE.Object3D, options: { isProceduralBody?: boolean; frontSign?: 1 | -1 } = {}): SLDualUvController {
  const detectedSlots: DualUvCapabilities["detectedSlots"] = [];
  const zones = Object.fromEntries(ZONE_KEYS.map((key) => [key, {
    supported: false, useExistingUv1: false, bounds: { ...DEFAULT_ZONE_BOUNDS[key] },
    templateSources: [], materials: new Set<THREE.MeshStandardMaterial>(),
    overlaySlot: { requestSeq: 0, texture: null, ownedObjectUrl: null } as TextureSlotState,
    shimmerSlot: { requestSeq: 0, texture: null, ownedObjectUrl: null } as TextureSlotState,
  }])) as Record<DualUvZoneKey, ZoneRuntime>;
  let disposed = false;
  const frontSign = options.frontSign === -1 ? -1 : 1;
  const textureLoader = new THREE.TextureLoader();
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const avatarBox = new THREE.Box3();
  const materialUseCount = new Map<THREE.Material, number>();
  const materialReplacements = new Map<THREE.Material, THREE.MeshStandardMaterial[]>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) {
      const meshToAvatar = rootInverse.clone().multiply(mesh.matrixWorld);
      avatarBox.union(geometry.boundingBox.clone().applyMatrix4(meshToAvatar));
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    mats.forEach((material) => materialUseCount.set(material, (materialUseCount.get(material) ?? 0) + 1));
  });

  if (!options.isProceduralBody) root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const hasUv1 = mesh.userData.slLocalUvChannel === "uv1" && Boolean(geometry.getAttribute("uv1"));
    if (hasUv1 && !geometry.getAttribute("aImagoUv1")) geometry.setAttribute("aImagoUv1", geometry.getAttribute("uv1"));
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let didClone = false;
    const patchedForMesh = materials.map((material, materialIndex) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return material;
      const zone = matchExactZone(material.name);
      detectedSlots.push({ mesh: mesh.name || "(unnamed)", material: material.name || "(unnamed)", assignedZone: zone });
      if (!zone) return material;
      const state = zones[zone];
      state.supported = true;
      state.useExistingUv1 = state.useExistingUv1 || hasUv1;
      if (geometry.getAttribute("uv")) state.templateSources.push({ geometry, materialIndex });
      const { rect, minZ } = computeZoneRect(avatarBox, state.bounds, frontSign);
      const meshToAvatarBind = rootInverse.clone().multiply(mesh.matrixWorld);
      // A material may be shared by multiple meshes with different bind transforms.
      // Give each mesh its own material/uniform set so one mesh cannot overwrite another's matrix.
      const meshMaterial = material.clone();
      const replacements = materialReplacements.get(material) ?? [];
      replacements.push(meshMaterial);
      materialReplacements.set(material, replacements);
      materialUseCount.set(material, (materialUseCount.get(material) ?? 1) - 1);
      patchMaterial(meshMaterial, zone, hasUv1, rect, minZ, state.bounds.minNormalZ, frontSign, meshToAvatarBind);
      state.materials.add(meshMaterial);
      didClone = true;
      return meshMaterial;
    });
    if (didClone) mesh.material = Array.isArray(mesh.material) ? patchedForMesh : patchedForMesh[0];
  });

  root.userData.slDualUvMaterialReplacements = materialReplacements;
  // Dispose source materials only after every mesh reference has been replaced.
  for (const [material, remainingUses] of materialUseCount) {
    if (remainingUses === 0) material.dispose();
  }

  const capabilities: DualUvCapabilities = {
    supported: !options.isProceduralBody && ZONE_KEYS.some((key) => zones[key].supported),
    reason: options.isProceduralBody ? "当前为内置程序化 Bento 身体，需加载外部 Ruth2v4 / SLUV 素体后启用。" : undefined,
    zones: { head: zones.head.supported, chest: zones.chest.supported, pelvis: zones.pelvis.supported },
    detectedSlots,
  };

  const release = (slot: TextureSlotState) => {
    if (slot.texture) slot.texture.dispose();
    slot.texture = null;
    if (slot.ownedObjectUrl) URL.revokeObjectURL(slot.ownedObjectUrl);
    slot.ownedObjectUrl = null;
  };
  const applyTexture = (zone: ZoneRuntime, key: DualUvTextureSlotKey, texture: THREE.Texture | null) => {
    for (const material of zone.materials) {
      const uniforms = material.userData.slDualUvUniforms as DualUvUniforms | undefined;
      if (!uniforms) continue;
      if (key === "overlay") { uniforms.uLocalOverlayMap.value = texture; uniforms.uHasLocalOverlay.value = texture ? 1 : 0; }
      else { uniforms.uLocalShimmerMap.value = texture; uniforms.uHasShimmerMap.value = texture ? 1 : 0; }
    }
  };
  const getSlot = (zone: ZoneRuntime, key: DualUvTextureSlotKey) => key === "overlay" ? zone.overlaySlot : zone.shimmerSlot;

  return {
    capabilities,
    setTexture(zoneKey, slotKey, source) {
      if (disposed) return;
      const zone = zones[zoneKey];
      if (!zone?.supported) return;
      const slot = getSlot(zone, slotKey);
      const seq = ++slot.requestSeq;
      if (!source) { release(slot); applyTexture(zone, slotKey, null); return; }
      const isFile = typeof File !== "undefined" && source instanceof File;
      const url = isFile ? URL.createObjectURL(source as File) : source as string;
      textureLoader.load(url, (texture) => {
        if (disposed || seq !== slot.requestSeq) {
          texture.dispose();
          if (isFile) URL.revokeObjectURL(url);
          return;
        }
        texture.flipY = true;
        texture.colorSpace = slotKey === "overlay" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.needsUpdate = true;
        release(slot);
        slot.texture = texture;
        slot.ownedObjectUrl = isFile ? url : null;
        applyTexture(zone, slotKey, texture);
      }, undefined, () => {
        if (isFile) URL.revokeObjectURL(url);
      });
    },
    setParams(zoneKey, params) {
      const zone = zones[zoneKey];
      if (disposed || !zone?.supported) return;
      for (const material of zone.materials) {
        const u = material.userData.slDualUvUniforms as DualUvUniforms | undefined;
        if (!u) continue;
        if (params.opacity !== undefined) u.uOverlayOpacity.value = THREE.MathUtils.clamp(params.opacity, 0, 1);
        if (params.roughness !== undefined) u.uOverlayRoughness.value = THREE.MathUtils.clamp(params.roughness, 0.04, 1);
        if (params.metalness !== undefined) u.uOverlayMetalness.value = THREE.MathUtils.clamp(params.metalness, 0, 0.45);
        if (params.pearlIntensity !== undefined) u.uPearlIntensity.value = Math.max(0, params.pearlIntensity);
        if (params.shimmerIntensity !== undefined) u.uShimmerIntensity.value = Math.max(0, params.shimmerIntensity);
        if (params.shimmerScale !== undefined) u.uShimmerScale.value = Math.max(1, params.shimmerScale);
        if (params.shimmerColor !== undefined) u.uShimmerColor.value.set(params.shimmerColor);
        if (params.debugZone !== undefined) u.uDebugZone.value = params.debugZone ? 1 : 0;
      }
    },
    applyPreset(zoneKey, presetId) {
      const preset = EYESHADOW_MAKEUP_PRESETS.find((item) => item.id === presetId);
      if (preset) this.setParams(zoneKey, preset.params);
    },
    updateBounds(zoneKey, partial) {
      const zone = zones[zoneKey];
      if (disposed || !zone?.supported) return;
      Object.assign(zone.bounds, partial);
      const { rect, minZ } = computeZoneRect(avatarBox, zone.bounds, frontSign);
      for (const material of zone.materials) {
        const u = material.userData.slDualUvUniforms as DualUvUniforms | undefined;
        if (!u) continue;
        u.uZoneRect.value.copy(rect); u.uMinZ.value = minZ; u.uMinNormalZ.value = zone.bounds.minNormalZ;
      }
    },
    async exportUvTemplate(zoneKey, mode = "outline", resolution = 2048) {
      const zone = zones[zoneKey];
      if (disposed || !zone?.supported || zone.templateSources.length === 0 || typeof document === "undefined") return null;
      const size = THREE.MathUtils.clamp(Math.round(resolution), 256, 4096);
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.clearRect(0, 0, size, size);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const drawTriangle = (uv: THREE.BufferAttribute, a: number, b: number, c: number) => {
        const ax = uv.getX(a) * size, ay = (1 - uv.getY(a)) * size;
        const bx = uv.getX(b) * size, by = (1 - uv.getY(b)) * size;
        const cx = uv.getX(c) * size, cy = (1 - uv.getY(c)) * size;
        if (![ax, ay, bx, by, cx, cy].every(Number.isFinite)) return;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath();
        if (mode === "mask") {
          ctx.fillStyle = "#ffffff"; ctx.fill();
        } else {
          ctx.lineWidth = Math.max(1, size / 1024);
          ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.stroke();
          ctx.lineWidth = Math.max(0.7, size / 2048);
          ctx.strokeStyle = "rgba(15,23,42,0.95)"; ctx.stroke();
        }
      };
      for (const source of zone.templateSources) {
        const uv = source.geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
        if (!uv) continue;
        const index = source.geometry.getIndex();
        const groups = source.geometry.groups.length
          ? source.geometry.groups.filter((group) => group.materialIndex === source.materialIndex)
          : source.materialIndex === 0 ? [{ start: 0, count: index?.count ?? uv.count, materialIndex: 0 }] : [];
        for (const group of groups) {
          const end = Math.min(group.start + group.count, index?.count ?? uv.count);
          for (let i = group.start; i + 2 < end; i += 3) {
            drawTriangle(uv, index ? index.getX(i) : i, index ? index.getX(i + 1) : i + 1, index ? index.getX(i + 2) : i + 2);
          }
        }
      }
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const key of ZONE_KEYS) {
        const zone = zones[key];
        zone.overlaySlot.requestSeq++; zone.shimmerSlot.requestSeq++;
        release(zone.overlaySlot); release(zone.shimmerSlot);
        applyTexture(zone, "overlay", null); applyTexture(zone, "shimmer", null);
        for (const material of zone.materials) {
          delete material.userData.slDualUvUniforms;
          material.needsUpdate = true;
        }
        zone.materials.clear();
      }
    },
  };
}
