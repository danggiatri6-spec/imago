import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import { configureCompressedGltfLoader } from "../assets/compressedAssetLoaders";
import { SL_BENTO_BONE_ALIASES, type CanonicalBoneId } from "./core/avatarDriver";
import { attachMissingSlBentoBones, indexSlBentoBones } from "./core/slSkeleton";
import {
  getCachedSlBvhClip,
  preloadCoreSlAnimations,
  preloadSlBvhClip,
  sampleSlBvhQuaternions,
} from "./core/slBvhLoader";
import { computeProceduralPose } from "./vrmPose";
import type { VrmLiveFaceState } from "./expressionPackLibrary";
import {
  DEFAULT_AVATAR_STYLE,
  SKIN_TONE_HEX,
  applyAvatarRenderStyleToScene,
  type AvatarStyleConfig,
} from "./avatarStyleConverter";
import { getOutfitTheme, type OutfitThemeId } from "./freeAvatarCatalogue";
import { attachSLDualUvSystem, type DualUvCapabilities, type SLDualUvController } from "./slDualUvSystem";

export type RuthMaxVariant = "max" | "maxine" | "maxwell" | "ruth2v4";

export const RUTH_MAX_GITHUB_REPO = "RuthAndRoth/Max";
export const RUTH_MAX_GITHUB_BRANCH = "master";
export const RUTH_MAX_GITHUB_URL = "https://github.com/RuthAndRoth/Max";
export const RUTH_MAX_LICENSE = "CC-BY-4.0 (RuthAndRoth Community / Linden Lab UV)";
export const RUTH_MAX_URI_PREFIX = "ruth-max://";
export const RUTH2_V4_GITHUB_REPO = "RuthAndRoth/Ruth2";
export const RUTH2_V4_GITHUB_BRANCH = "master";
export const RUTH2_V4_GITHUB_URL = "https://github.com/RuthAndRoth/Ruth2";
export const RUTH2_V4_LICENSE = "AGPL-3.0-or-later (mesh) · CC-BY-3.0 (rig) · CC-BY (SL UV)";
const RUTH2_V4_DAE_PATH = "Mesh/Ruth2_v4/DAE/Ruth2v4.dae";

const REPO_TREE_API_URL = `https://api.github.com/repos/${RUTH_MAX_GITHUB_REPO}/git/trees/${RUTH_MAX_GITHUB_BRANCH}?recursive=1`;
const REPO_TREE_CACHE_KEY = "world_ruth_max_repo_tree_v1";
const REPO_TREE_TTL_MS = 12 * 60 * 60 * 1000;

export interface RuthMaxPresetSpec {
  id: RuthMaxVariant;
  uri: string;
  name: string;
  labelZh: string;
  description: string;
  license: string;
  repoUrl: string;
}

export const RUTH_MAX_PRESETS: readonly RuthMaxPresetSpec[] = [
  {
    id: "ruth2v4",
    uri: "ruth-max://ruth2v4",
    name: "Ruth2 v4",
    labelZh: "Ruth2 v4（女性 SLUV 素体 · Bento / BoM）",
    description: "RuthAndRoth/Ruth2 官方 Ruth2 v4 身体网格，标准 SL UV，兼容 Bento 骨架与 Bakes on Mesh。",
    license: RUTH2_V4_LICENSE,
    repoUrl: RUTH2_V4_GITHUB_URL,
  },
  {
    id: "max",
    uri: "ruth-max://max",
    name: "RuthAndRoth Max",
    labelZh: "RuthAndRoth Max（备用中性 SL Bento 变体）",
    description: "GitHub RuthAndRoth/Max 标准中性 SL Bento 网格与 BOM UV 骨架",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
  {
    id: "maxine",
    uri: "ruth-max://maxine",
    name: "RuthAndRoth Maxine",
    labelZh: "RuthAndRoth Maxine (女性体态 · SL Bento)",
    description: "RuthAndRoth/Max 女性形变体，兼容 SL BOM 皮肤与 Bento 动作",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
  {
    id: "maxwell",
    uri: "ruth-max://maxwell",
    name: "RuthAndRoth Maxwell",
    labelZh: "RuthAndRoth Maxwell (男性体态 · SL Bento)",
    description: "RuthAndRoth/Max 男性形变体，兼容 SL BOM 皮肤与 Bento 动作",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
] as const;

export function parseRuthMaxVariantFromUri(uri: string | null | undefined): RuthMaxVariant | null {
  if (!uri || !uri.startsWith(RUTH_MAX_URI_PREFIX)) return null;
  const tail = uri.slice(RUTH_MAX_URI_PREFIX.length).trim().toLowerCase();
  if (tail === "ruth2v4") return "ruth2v4";
  if (tail === "max") return "max";
  if (tail === "maxine") return "maxine";
  if (tail === "maxwell") return "maxwell";
  return null;
}

export interface RuthMaxRigInstance {
  root: THREE.Group;
  source: "local-asset" | "github-dae" | "github-glb" | "builtin-bento";
  sourceLabel: string;
  variant: RuthMaxVariant;
  bones: Partial<Record<CanonicalBoneId, THREE.Object3D>>;
  slBones: Record<string, THREE.Object3D>;
  bentoBoneCount: number;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
  anchors: {
    head: THREE.Object3D | null;
    upperChest: THREE.Object3D | null;
    hips: THREE.Object3D | null;
    rightHand: THREE.Object3D | null;
    leftHand: THREE.Object3D | null;
    leftFoot: THREE.Object3D | null;
    rightFoot: THREE.Object3D | null;
  };
  skinMaterials: THREE.MeshStandardMaterial[];
  outfitMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  dualUv: SLDualUvController;
  dualUvCapabilities: DualUvCapabilities;
  dispose: () => void;
}

const _poseEuler = new THREE.Euler(0, 0, 0, "YXZ");
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

interface VariantProportions {
  height: number;
  shoulderHalf: number;
  waistRadius: number;
  hipRadius: number;
  chestDepth: number;
  armRadius: number;
  legRadius: number;
  headScale: number;
}

function getVariantProportions(variant: RuthMaxVariant): VariantProportions {
  if (variant === "maxine" || variant === "ruth2v4") {
    return {
      height: 1.68,
      shoulderHalf: 0.185,
      waistRadius: 0.105,
      hipRadius: 0.155,
      chestDepth: 0.125,
      armRadius: 0.042,
      legRadius: 0.062,
      headScale: 0.96,
    };
  }
  if (variant === "maxwell") {
    return {
      height: 1.80,
      shoulderHalf: 0.235,
      waistRadius: 0.135,
      hipRadius: 0.145,
      chestDepth: 0.132,
      armRadius: 0.052,
      legRadius: 0.070,
      headScale: 1.02,
    };
  }
  return {
    height: 1.73,
    shoulderHalf: 0.205,
    waistRadius: 0.120,
    hipRadius: 0.148,
    chestDepth: 0.125,
    armRadius: 0.047,
    legRadius: 0.066,
    headScale: 1.0,
  };
}

/**
 * Ranks candidate mesh paths discovered in GitHub RuthAndRoth/Max repository.
 * Prefers GLB/GLTF first, then Collada DAE matching the requested variant (maxine/maxwell/max),
 * skipping HUD/prop/LOD-only auxiliary files.
 */
export function selectBestRuthMaxRepoPath(
  paths: readonly string[],
  variant: RuthMaxVariant,
): string | null {
  // Ruth2 v4 lives in its own repository and is loaded by its dedicated URL path below.
  if (variant === "ruth2v4") return null;
  const candidates = paths.filter((p) => {
    const lower = p.toLowerCase();
    if (!/\.(glb|gltf|dae)$/.test(lower)) return false;
    if (/(?:hud|nail|teeth|tongue|eyelash|alpha|box|packaging)/i.test(lower)) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  const scorePath = (p: string): number => {
    const lower = p.toLowerCase();
    let score = 0;
    if (lower.endsWith(".glb")) score += 40;
    else if (lower.endsWith(".gltf")) score += 30;
    else if (lower.endsWith(".dae")) score += 25;

    if (!lower.startsWith("contrib/")) score += 20;
    if (lower.includes("ada radius") || lower.includes("adaradius")) score += 12;
    if (lower.includes("body") || lower.includes("avatar") || lower.includes("max")) score += 10;

    if (variant === "maxine") {
      if (lower.includes("maxine") || lower.includes("female")) score += 35;
      if (lower.includes("maxwell") || lower.includes("male")) score -= 20;
    } else if (variant === "maxwell") {
      if (lower.includes("maxwell") || lower.includes("male")) score += 35;
      if (lower.includes("maxine") || lower.includes("female")) score -= 20;
    } else {
      if (/max|max[_.-]/i.test(lower) && !lower.includes("maxine") && !lower.includes("maxwell")) {
        score += 25;
      } else if (lower.includes("maxine")) {
        score += 14;
      }
    }
    return score;
  };

  return [...candidates].sort((a, b) => scorePath(b) - scorePath(a))[0] ?? null;
}

export function buildRuthMaxCdnUrls(repoPath: string): string[] {
  const encoded = repoPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return [
    `https://cdn.jsdelivr.net/gh/${RUTH_MAX_GITHUB_REPO}@${RUTH_MAX_GITHUB_BRANCH}/${encoded}`,
    `https://raw.githubusercontent.com/${RUTH_MAX_GITHUB_REPO}/${RUTH_MAX_GITHUB_BRANCH}/${encoded}`,
  ];
}

async function discoverRuthMaxRepoPaths(signal?: AbortSignal): Promise<string[]> {
  if (typeof window !== "undefined") {
    try {
      const cachedRaw = window.localStorage.getItem(REPO_TREE_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { fetchedAt?: number; paths?: string[] };
        if (
          typeof parsed.fetchedAt === "number" &&
          Array.isArray(parsed.paths) &&
          Date.now() - parsed.fetchedAt < REPO_TREE_TTL_MS
        ) {
          return parsed.paths;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  const res = await fetch(REPO_TREE_API_URL, {
    signal,
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) {
    throw new Error(`GitHub tree API returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { tree?: Array<{ path?: string; type?: string }> };
  const paths = (json.tree ?? [])
    .filter((entry) => entry.type === "blob" && typeof entry.path === "string")
    .map((entry) => entry.path as string);

  if (typeof window !== "undefined" && paths.length > 0) {
    try {
      window.localStorage.setItem(
        REPO_TREE_CACHE_KEY,
        JSON.stringify({ fetchedAt: Date.now(), paths }),
      );
    } catch {
      // ignore quota errors
    }
  }
  return paths;
}

function mapSlBentoBones(root: THREE.Object3D): {
  bones: Partial<Record<CanonicalBoneId, THREE.Object3D>>;
  slBones: Record<string, THREE.Object3D>;
  bentoBoneCount: number;
  restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>;
} {
  const bones: Partial<Record<CanonicalBoneId, THREE.Object3D>> = {};
  const restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  const aliasEntries = Object.entries(SL_BENTO_BONE_ALIASES) as Array<[CanonicalBoneId, string[]]>;

  root.traverse((obj) => {
    const rawName = (obj.name || "").trim();
    if (!rawName) return;
    const norm = rawName.toLowerCase().replace(/^.*[:|]/, "");
    for (const [canonicalId, aliases] of aliasEntries) {
      if (bones[canonicalId]) continue;
      if (aliases.some((alias) => norm === alias.toLowerCase() || norm.endsWith(alias.toLowerCase()))) {
        bones[canonicalId] = obj;
        restQuats[canonicalId] = obj.quaternion.clone();
      }
    }
  });

  const slBoneMap = indexSlBentoBones(root);
  return { bones, slBones: Object.fromEntries(slBoneMap), bentoBoneCount: slBoneMap.size, restQuats };
}

function logRuthMaxAssetProbe(
  root: THREE.Object3D,
  variant: RuthMaxVariant,
  source: string,
  sourceLabel: string,
): void {
  if (!import.meta.env?.DEV) return;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const axis = (v: THREE.Vector3) => v.transformDirection(root.matrixWorld).toArray().map((n) => Number(n.toFixed(4)));
  const meshes: Array<Record<string, unknown>> = [];
  const frontSign: 1 | -1 = source === "github-dae" || sourceLabel.toLowerCase().includes(".dae") ? -1 : 1;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const uv1 = mesh.geometry.getAttribute("uv1") as THREE.BufferAttribute | undefined;
    let uv1Range: { min: [number, number]; max: [number, number] } | null = null;
    if (uv1 && uv1.count > 0) {
      const min = [Infinity, Infinity];
      const max = [-Infinity, -Infinity];
      for (let i = 0; i < uv1.count; i++) {
        const u = uv1.getX(i), v = uv1.getY(i);
        min[0] = Math.min(min[0], u); min[1] = Math.min(min[1], v);
        max[0] = Math.max(max[0], u); max[1] = Math.max(max[1], v);
      }
      uv1Range = { min: min as [number, number], max: max as [number, number] };
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    meshes.push({ mesh: mesh.name || "(unnamed)", materials: mats.map((m) => m?.name || "(unnamed)"), hasUv1: Boolean(uv1), uv1Range });
  });
  console.info("[Imago][SLDualUV asset probe]", {
    variant, source, sourceLabel, frontSign, forwardAxis: frontSign < 0 ? "-Z" : "+Z (glTF/local default; verify from runtime probe)",
    bodyKind: source === "builtin-bento" ? "procedural-bento-unsupported" : "external-sl-uv-candidate",
    avatarBounds: { min: box.min.toArray(), max: box.max.toArray(), size: size.toArray() },
    avatarAxes: { localUpY: axis(new THREE.Vector3(0, 1, 0)), localForwardMinusZ: axis(new THREE.Vector3(0, 0, -1)), localForwardPlusZ: axis(new THREE.Vector3(0, 0, 1)) },
    meshes,
  });
}

function normalizeLoadedRuthMaxScene(
  rawScene: THREE.Object3D,
  variant: RuthMaxVariant,
  source: "local-asset" | "github-dae" | "github-glb",
  sourceLabel: string,
): RuthMaxRigInstance {
  const root = new THREE.Group();
  root.name = `RuthMaxAvatar_${variant}`;
  root.userData.isAvatar = true;
  root.userData.ruthMaxVariant = variant;

  const props = getVariantProportions(variant);
  const skinMaterials: THREE.MeshStandardMaterial[] = [];
  const outfitMaterials: THREE.MeshStandardMaterial[] = [];
  const accentMaterials: THREE.MeshStandardMaterial[] = [];

  rawScene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const upgrade = (mat: THREE.Material | null | undefined): THREE.MeshStandardMaterial => {
      const rawMap = (mat as THREE.MeshStandardMaterial | undefined)?.map ?? null;
      const rawNormal = (mat as THREE.MeshStandardMaterial | undefined)?.normalMap ?? null;
      const hasValidMap = Boolean(
        rawMap &&
          (source === "local-asset" ||
            (rawMap.image && ((rawMap.image as HTMLImageElement).width ?? 0) > 0)),
      );
      const hasValidNormal = Boolean(
        rawNormal && rawNormal.image && ((rawNormal.image as HTMLImageElement).width ?? 0) > 0,
      );
      const existingMap = hasValidMap ? rawMap : null;
      const existingNormal = hasValidNormal ? rawNormal : null;
      const lname = `${mesh.name} ${mat?.name ?? ""}`.toLowerCase();
      const materialName = (mat?.name ?? "").toLowerCase().replace(/-material$/, "");
      const isRuth2BodyMaterial =
        sourceLabel.toLowerCase().includes("ruth2") &&
        /^mat_(head|neck|tank|sleeves|hands|shorts|stockings)$/.test(materialName);
      const isEyelash = /lash|brow/.test(lname);
      const isEye = /eye|iris/.test(lname) && !isEyelash;
      // Ruth2 v4 uses these as texture groups on one body mesh, not detachable clothing.
      const isCloth = !isRuth2BodyMaterial && /tank|short|feet|cloth|shirt|pant|skirt|dress|shoe|boot|top|jacket|outfit/.test(lname);

      const defaultColor = existingMap
        ? "#ffffff"
        : isEyelash
          ? "#1e293b"
          : isEye
            ? "#e2e8f0"
            : isCloth
              ? "#334155"
              : "#e8c4aa";

      const std = new THREE.MeshStandardMaterial({
        name: mat?.name || mesh.name || "RuthMaxMat",
        color: defaultColor,
        map: existingMap,
        normalMap: existingNormal,
        roughness: isEye ? 0.25 : 0.58,
        metalness: 0.04,
        side: THREE.DoubleSide,
        transparent: isEyelash,
        alphaTest: isEyelash ? 0.35 : 0,
        vertexColors: false,
      });
      if (isCloth) {
        std.userData.__skinMap = existingMap;
        outfitMaterials.push(std);
      } else if (isEye || isEyelash) {
        // Keep natural iris/eyelash textures without neon emissive tint
      } else if (/hair|accent/.test(lname)) {
        accentMaterials.push(std);
      } else {
        skinMaterials.push(std);
      }
      return std;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => upgrade(m));
    } else {
      mesh.material = upgrade(mesh.material);
    }
  });

  // Normalize height to SL Bento variant scale & ground feet at Y=0
  const wrapper = new THREE.Group();
  wrapper.add(rawScene);
  wrapper.updateMatrixWorld(true);
  wrapper.traverse((o) => {
    const sk = o as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh && sk.skeleton) {
      sk.bind(sk.skeleton, sk.matrixWorld);
      sk.skeleton.calculateInverses();
      sk.skeleton.update();
    }
  });
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Detect Z-up Collada exports that weren't rotated by loader
  if (size.z > size.y * 1.35 && size.z > 0.2) {
    wrapper.rotation.x = -Math.PI / 2;
    wrapper.updateMatrixWorld(true);
    box.setFromObject(wrapper);
    box.getSize(size);
    box.getCenter(center);
  }

  // SL Collada faces +X after -90deg X rotation; rotate +90deg Y so avatar faces -Z (SlCameraController forward)
  if (source === "local-asset" || source === "github-dae") {
    wrapper.rotation.y = Math.PI / 2;
    wrapper.updateMatrixWorld(true);
    box.setFromObject(wrapper);
    box.getSize(size);
    box.getCenter(center);
  }

  const maxY = Math.max(0.5, size.y);
  const uniformScale = props.height / maxY;
  wrapper.scale.setScalar(uniformScale);
  wrapper.updateMatrixWorld(true);
  box.setFromObject(wrapper);
  box.getCenter(center);
  wrapper.position.set(-center.x, -box.min.y, -center.z);
  wrapper.updateMatrixWorld(true);
  wrapper.traverse((o) => {
    const sk = o as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh && sk.skeleton) {
      sk.bind(sk.skeleton, sk.matrixWorld);
      sk.skeleton.calculateInverses();
      sk.skeleton.update();
    }
  });
  root.add(wrapper);
  root.updateMatrixWorld(true);
  logRuthMaxAssetProbe(root, variant, source, sourceLabel);
  const frontSign: 1 | -1 = source === "github-dae" || sourceLabel.toLowerCase().includes(".dae") ? -1 : 1;
  const dualUv = attachSLDualUvSystem(root, { frontSign });
  const materialReplacements = root.userData.slDualUvMaterialReplacements as Map<THREE.Material, THREE.MeshStandardMaterial[]> | undefined;
  if (materialReplacements?.size) {
    const liveMaterials = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => liveMaterials.add(material));
    });
    const remapStyleMaterials = (items: THREE.MeshStandardMaterial[]) => {
      const mapped = items.flatMap((material) => [
        ...(liveMaterials.has(material) ? [material] : []),
        ...(materialReplacements.get(material) ?? []),
      ]);
      items.splice(0, items.length, ...Array.from(new Set(mapped)));
    };
    // Keep outfit/skin tinting pointed at the actual cloned per-mesh materials.
    remapStyleMaterials(skinMaterials);
    remapStyleMaterials(outfitMaterials);
    remapStyleMaterials(accentMaterials);
    delete root.userData.slDualUvMaterialReplacements;
  }

  const { bones, restQuats } = mapSlBentoBones(rawScene);
  const slBoneMap = indexSlBentoBones(rawScene);
  attachMissingSlBentoBones(slBoneMap, uniformScale);

  return {
    root,
    source,
    sourceLabel,
    variant,
    bones,
    slBones: Object.fromEntries(slBoneMap),
    bentoBoneCount: slBoneMap.size,
    restQuats,
    anchors: {
      head: bones.head ?? null,
      upperChest: bones.chest ?? bones.spine ?? null,
      hips: bones.pelvis ?? null,
      rightHand: bones.rightHand ?? null,
      leftHand: bones.leftHand ?? null,
      leftFoot: bones.leftFoot ?? null,
      rightFoot: bones.rightFoot ?? null,
    },
    skinMaterials,
    outfitMaterials,
    accentMaterials,
    dualUv,
    dualUvCapabilities: dualUv.capabilities,
    dispose: () => {
      dualUv.dispose();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else if (mesh.material) {
          mesh.material.dispose();
        }
      });
    },
  };
}

async function tryLoadExternalAssetUrl(
  url: string,
  variant: RuthMaxVariant,
  source: "local-asset" | "github-dae" | "github-glb",
  sourceLabel: string,
  signal?: AbortSignal,
): Promise<RuthMaxRigInstance | null> {
  const lower = url.toLowerCase().split("?")[0];
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    // Skip Vite SPA HTML fallback responses when local optional file isn't present
    if (contentType.includes("text/html")) return null;

    if (lower.endsWith(".dae")) {
      const xmlText = await res.text();
      if (!xmlText.includes("<COLLADA") && !xmlText.includes("<collada")) return null;
      const { ColladaLoader } = await import("three/examples/jsm/loaders/ColladaLoader.js");
      const resourcePath = url.includes("/") ? url.slice(0, url.lastIndexOf("/") + 1) : "";
      const parsed = new ColladaLoader().parse(xmlText, resourcePath);
      if (!parsed?.scene) return null;
      return normalizeLoadedRuthMaxScene(parsed.scene, variant, source, sourceLabel);
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 64) return null;
    const loader = new GLTFLoader();
    const handles = configureCompressedGltfLoader(loader);
    try {
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(buffer, "", resolve, reject);
      });
      return normalizeLoadedRuthMaxScene(gltf.scene, variant, source, sourceLabel);
    } finally {
      handles.dispose();
    }
  } catch {
    return null;
  }
}

/**
 * Attempts to load the official RuthAndRoth/Max mesh:
 * 1) Local bundled files in /avatars/ruth-max/ (if synced via `pnpm run sync:ruth-max`)
 * 2) Live GitHub RuthAndRoth/Max repository (.glb/.dae) via jsDelivr / raw.githubusercontent.com
 * Returns null if offline or unavailable so the built-in SL Bento sculpted rig stays active seamlessly.
 */
export async function loadRuthMaxAvatarFromRepo(
  variant: RuthMaxVariant,
  signal?: AbortSignal,
): Promise<RuthMaxRigInstance | null> {
  // Tier 1: Local bundled assets under public/avatars/ruth-max/
  const rawBase =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  const localCandidates = variant === "ruth2v4"
    ? [`${base}avatars/ruth2v4/Ruth2v4.dae`, `${base}avatars/ruth-max/ruth2v4.dae`]
    : [
        `${base}avatars/ruth-max/${variant}.glb`,
        `${base}avatars/ruth-max/${variant}.dae`,
        `${base}avatars/ruth-max/max.glb`,
        `${base}avatars/ruth-max/max.dae`,
      ];
  for (const localUrl of localCandidates) {
    if (signal?.aborted) return null;
    const loaded = await tryLoadExternalAssetUrl(
      localUrl,
      variant,
      "local-asset",
      variant === "ruth2v4"
        ? `Local Ruth2 v4 (${localUrl.split("/").pop()})`
        : `Local RuthAndRoth/Max (${localUrl.split("/").pop()})`,
      signal,
    );
    if (loaded) return loaded;
  }

  if (variant === "ruth2v4") {
    const encodedPath = RUTH2_V4_DAE_PATH.split("/").map((part) => encodeURIComponent(part)).join("/");
    const urls = [
      `https://cdn.jsdelivr.net/gh/${RUTH2_V4_GITHUB_REPO}@${RUTH2_V4_GITHUB_BRANCH}/${encodedPath}`,
      `https://raw.githubusercontent.com/${RUTH2_V4_GITHUB_REPO}/${RUTH2_V4_GITHUB_BRANCH}/${encodedPath}`,
    ];
    for (const url of urls) {
      if (signal?.aborted) return null;
      const loaded = await tryLoadExternalAssetUrl(
        url,
        variant,
        "github-dae",
        `GitHub ${RUTH2_V4_GITHUB_REPO} (Ruth2v4.dae · AGPL)`,
        signal,
      );
      if (loaded) return loaded;
    }
    return null;
  }

  // Tier 2: Auto-discover latest mesh directly from GitHub RuthAndRoth/Max
  try {
    const repoPaths = await discoverRuthMaxRepoPaths(signal);
    const bestPath = selectBestRuthMaxRepoPath(repoPaths, variant);
    if (!bestPath) return null;

    const cdnUrls = buildRuthMaxCdnUrls(bestPath);
    const sourceKind = bestPath.toLowerCase().endsWith(".dae") ? "github-dae" : "github-glb";
    for (const cdnUrl of cdnUrls) {
      if (signal?.aborted) return null;
      const loaded = await tryLoadExternalAssetUrl(
        cdnUrl,
        variant,
        sourceKind,
        `GitHub ${RUTH_MAX_GITHUB_REPO} (${bestPath.split("/").pop()})`,
        signal,
      );
      if (loaded) return loaded;
    }
  } catch {
    // Graceful offline fallback handled by Tier 3 built-in SL Bento sculpted rig
  }

  return null;
}

/**
 * Tier 3: Zero-latency Built-in SL Bento Sculpted RuthAndRoth/Max Avatar Rig.
 * Uses the exact Second Life Bento bone hierarchy (mPelvis -> mTorso -> mChest -> mNeck -> mHead,
 * mShoulderLeft/Right -> mElbowLeft/Right -> mWristLeft/Right, mHipLeft/Right -> mKneeLeft/Right -> mAnkleLeft/Right)
 * with Max / Maxine / Maxwell anatomical morph proportions so the viewer works offline immediately.
 */
export function buildBuiltinRuthMaxAvatar(variant: RuthMaxVariant): RuthMaxRigInstance {
  const p = getVariantProportions(variant);
  const root = new THREE.Group();
  root.name = `RuthMaxBuiltin_${variant}`;
  root.userData.isAvatar = true;
  root.userData.ruthMaxVariant = variant;

  const skinMat = new THREE.MeshStandardMaterial({
    color: "#ebd0be",
    roughness: 0.56,
    metalness: 0.03,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: variant === "maxine" || variant === "ruth2v4" ? "#334e68" : variant === "maxwell" ? "#243b53" : "#1f3a4d",
    roughness: 0.62,
    metalness: 0.08,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.72,
    metalness: 0.06,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: variant === "maxine" || variant === "ruth2v4" ? "#3b261d" : "#26201c",
    roughness: 0.48,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0ea5e9",
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.2 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: variant === "maxine" || variant === "ruth2v4" ? "#2563eb" : "#0f766e",
    roughness: 0.15,
  });

  const addMesh = (
    parent: THREE.Object3D,
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    name = "",
  ) => {
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // SL Bento Root Hierarchy (hips height ~ 0.92 * height/1.73)
  const scaleH = p.height / 1.73;
  const pelvisY = 0.93 * scaleH;

  const mPelvis = new THREE.Group();
  mPelvis.name = "mPelvis";
  mPelvis.position.set(0, pelvisY, 0);
  root.add(mPelvis);

  // Pelvis / Hips mesh
  addMesh(
    mPelvis,
    new THREE.SphereGeometry(p.hipRadius, 18, 14),
    bottomMat,
    [0, 0.01, 0],
    [1.06, 0.72, 0.84],
    "RuthMax_Pelvis",
  );

  // mTorso (Spine)
  const mTorso = new THREE.Group();
  mTorso.name = "mTorso";
  mTorso.position.set(0, 0.09 * scaleH, 0);
  mPelvis.add(mTorso);

  addMesh(
    mTorso,
    new THREE.CylinderGeometry(p.waistRadius * 1.12, p.waistRadius * 0.96, 0.22 * scaleH, 18),
    topMat,
    [0, 0.11 * scaleH, 0],
    [1.05, 1, 0.78],
    "RuthMax_Torso",
  );

  // mChest
  const mChest = new THREE.Group();
  mChest.name = "mChest";
  mChest.position.set(0, 0.22 * scaleH, 0);
  mTorso.add(mChest);

  addMesh(
    mChest,
    new THREE.CapsuleGeometry(p.shoulderHalf * 0.74, 0.14 * scaleH, 10, 18),
    topMat,
    [0, 0.11 * scaleH, 0],
    [1.05, 1, p.chestDepth / (p.shoulderHalf * 0.74)],
    "RuthMax_Chest",
  );
  // Subtle collar accent trim
  addMesh(
    mChest,
    new THREE.TorusGeometry(0.085, 0.012, 8, 22),
    accentMat,
    [0, 0.24 * scaleH, 0.01],
    [1, 1, 0.85],
    "RuthMax_CollarTrim",
  ).rotation.x = Math.PI / 2;

  // mNeck + mHead
  const mNeck = new THREE.Group();
  mNeck.name = "mNeck";
  mNeck.position.set(0, 0.25 * scaleH, 0);
  mChest.add(mNeck);

  addMesh(
    mNeck,
    new THREE.CylinderGeometry(0.046 * p.headScale, 0.054 * p.headScale, 0.10 * scaleH, 14),
    skinMat,
    [0, 0.045 * scaleH, 0],
    [1, 1, 1],
    "RuthMax_Neck",
  );

  const mHead = new THREE.Group();
  mHead.name = "mHead";
  mHead.position.set(0, 0.10 * scaleH, 0);
  mNeck.add(mHead);

  // Sculpted head + jaw
  addMesh(
    mHead,
    new THREE.SphereGeometry(0.112 * p.headScale, 22, 18),
    skinMat,
    [0, 0.11 * scaleH, 0],
    [0.92, 1.12, 0.98],
    "RuthMax_Head",
  );
  // Hair cap
  addMesh(
    mHead,
    new THREE.SphereGeometry(0.118 * p.headScale, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
    [0, 0.125 * scaleH, -0.01],
    [0.96, 1.08, 1.04],
    "RuthMax_Hair",
  );
  if (variant === "maxine") {
    addMesh(
      mHead,
      new THREE.CapsuleGeometry(0.068, 0.18, 8, 14),
      hairMat,
      [0, 0.02 * scaleH, -0.095],
      [1.25, 1, 0.62],
      "RuthMax_HairBack",
    );
  }
  // Eyes (+Z is forward in our avatar group)
  for (const sx of [-1, 1]) {
    addMesh(
      mHead,
      new THREE.SphereGeometry(0.015 * p.headScale, 12, 10),
      eyeWhiteMat,
      [sx * 0.036 * p.headScale, 0.118 * scaleH, 0.095 * p.headScale],
      [1.15, 0.85, 0.55],
      "RuthMax_Eye",
    );
    addMesh(
      mHead,
      new THREE.SphereGeometry(0.009 * p.headScale, 10, 8),
      irisMat,
      [sx * 0.036 * p.headScale, 0.118 * scaleH, 0.103 * p.headScale],
      [1, 1, 0.45],
      "RuthMax_Iris",
    );
  }

  // Arms: mShoulderLeft/Right -> mElbowLeft/Right -> mWristLeft/Right
  const upperArmLen = 0.27 * scaleH;
  const lowerArmLen = 0.25 * scaleH;
  const buildArm = (side: "Left" | "Right") => {
    const sign = side === "Left" ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.name = `mShoulder${side}`;
    shoulder.position.set(sign * p.shoulderHalf, 0.20 * scaleH, 0);
    mChest.add(shoulder);

    addMesh(
      shoulder,
      new THREE.SphereGeometry(p.armRadius * 1.18, 12, 10),
      topMat,
      [0, 0, 0],
      [1, 1, 1],
      `RuthMax_Shoulder_${side}`,
    );
    addMesh(
      shoulder,
      new THREE.CapsuleGeometry(p.armRadius, upperArmLen * 0.72, 8, 12),
      topMat,
      [0, -upperArmLen * 0.5, 0],
      [1, 1, 1],
      `RuthMax_UpperArm_${side}`,
    );

    const elbow = new THREE.Group();
    elbow.name = `mElbow${side}`;
    elbow.position.set(0, -upperArmLen, 0);
    shoulder.add(elbow);

    addMesh(
      elbow,
      new THREE.CapsuleGeometry(p.armRadius * 0.86, lowerArmLen * 0.72, 8, 12),
      skinMat,
      [0, -lowerArmLen * 0.5, 0],
      [1, 1, 1],
      `RuthMax_Forearm_${side}`,
    );

    const wrist = new THREE.Group();
    wrist.name = `mWrist${side}`;
    wrist.position.set(0, -lowerArmLen, 0);
    elbow.add(wrist);

    addMesh(
      wrist,
      new THREE.BoxGeometry(0.038, 0.095, 0.068),
      skinMat,
      [0, -0.048, 0.008],
      [1, 1, 1],
      `RuthMax_Hand_${side}`,
    );
    return { shoulder, elbow, wrist };
  };

  const leftArm = buildArm("Left");
  const rightArm = buildArm("Right");

  // Legs: mHipLeft/Right -> mKneeLeft/Right -> mAnkleLeft/Right
  const upperLegLen = 0.43 * scaleH;
  const lowerLegLen = 0.42 * scaleH;
  const buildLeg = (side: "Left" | "Right") => {
    const sign = side === "Left" ? 1 : -1;
    const hip = new THREE.Group();
    hip.name = `mHip${side}`;
    hip.position.set(sign * p.hipRadius * 0.56, -0.02, 0);
    mPelvis.add(hip);

    addMesh(
      hip,
      new THREE.CapsuleGeometry(p.legRadius, upperLegLen * 0.72, 8, 14),
      bottomMat,
      [0, -upperLegLen * 0.5, 0],
      [1, 1, 1],
      `RuthMax_Thigh_${side}`,
    );

    const knee = new THREE.Group();
    knee.name = `mKnee${side}`;
    knee.position.set(0, -upperLegLen, 0);
    hip.add(knee);

    addMesh(
      knee,
      new THREE.CapsuleGeometry(p.legRadius * 0.82, lowerLegLen * 0.72, 8, 14),
      bottomMat,
      [0, -lowerLegLen * 0.5, 0],
      [1, 1, 1],
      `RuthMax_Shin_${side}`,
    );

    const ankle = new THREE.Group();
    ankle.name = `mAnkle${side}`;
    ankle.position.set(0, -lowerLegLen, 0);
    knee.add(ankle);

    addMesh(
      ankle,
      new THREE.BoxGeometry(0.082, 0.072, 0.21),
      hairMat,
      [0, -0.042, 0.042],
      [1, 1, 1],
      `RuthMax_Foot_${side}`,
    );
    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg("Left");
  const rightLeg = buildLeg("Right");

  const bones: Partial<Record<CanonicalBoneId, THREE.Object3D>> = {
    pelvis: mPelvis,
    spine: mTorso,
    chest: mChest,
    neck: mNeck,
    head: mHead,
    leftUpperArm: leftArm.shoulder,
    leftLowerArm: leftArm.elbow,
    leftHand: leftArm.wrist,
    rightUpperArm: rightArm.shoulder,
    rightLowerArm: rightArm.elbow,
    rightHand: rightArm.wrist,
    leftUpperLeg: leftLeg.hip,
    leftLowerLeg: leftLeg.knee,
    leftFoot: leftLeg.ankle,
    rightUpperLeg: rightLeg.hip,
    rightLowerLeg: rightLeg.knee,
    rightFoot: rightLeg.ankle,
  };
  const restQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  for (const [k, bone] of Object.entries(bones) as Array<[CanonicalBoneId, THREE.Object3D]>) {
    restQuats[k] = bone.quaternion.clone();
  }
  const slBoneMap = indexSlBentoBones(root);
  attachMissingSlBentoBones(slBoneMap, scaleH);
  logRuthMaxAssetProbe(root, variant, "builtin-bento", `Built-in procedural Bento (${variant})`);
  const dualUv = attachSLDualUvSystem(root, { isProceduralBody: true });

  return {
    root,
    source: "builtin-bento",
    sourceLabel: variant === "ruth2v4"
      ? "Ruth2 v4 unavailable · procedural Bento placeholder (not the Ruth2 source mesh)"
      : `RuthAndRoth/Max (${variant} · Built-in SL Bento)`,
    variant,
    bones,
    slBones: Object.fromEntries(slBoneMap),
    bentoBoneCount: slBoneMap.size,
    restQuats,
    anchors: {
      head: mHead,
      upperChest: mChest,
      hips: mPelvis,
      rightHand: rightArm.wrist,
      leftHand: leftArm.wrist,
      leftFoot: leftLeg.ankle,
      rightFoot: rightLeg.ankle,
    },
    skinMaterials: [skinMat],
    outfitMaterials: [topMat, bottomMat],
    accentMaterials: [accentMat],
    dualUv,
    dualUvCapabilities: dualUv.capabilities,
    dispose: () => {
      dualUv.dispose();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
      });
      skinMat.dispose();
      topMat.dispose();
      bottomMat.dispose();
      hairMat.dispose();
      accentMat.dispose();
      eyeWhiteMat.dispose();
      irisMat.dispose();
    },
  };
}

export function applyRuthMaxStyleAndOutfit(
  rig: RuthMaxRigInstance,
  outfitTheme: OutfitThemeId,
  baseOutfitEquipped: boolean,
  avatarStyle: AvatarStyleConfig = DEFAULT_AVATAR_STYLE,
  expression: AvatarExpressionPreset = "neutral",
): void {
  const theme = getOutfitTheme(outfitTheme);
  const skinSpec = SKIN_TONE_HEX[avatarStyle.skinTone ?? "natural"] ?? SKIN_TONE_HEX.natural;

  for (const mat of rig.skinMaterials) {
    if (!mat.map) {
      mat.color.set(skinSpec.hex);
    }
  }
  for (const mat of rig.outfitMaterials) {
    if (baseOutfitEquipped) {
      if (mat.userData.__skinMap === undefined) {
        mat.userData.__skinMap = mat.map ?? null;
      }
      if (mat.map) {
        mat.map = null;
        mat.needsUpdate = true;
      }
      const lowerName = (mat.name || "").toLowerCase();
      if (/short|pant|skirt|feet|shoe|boot/.test(lowerName)) {
        mat.color.set("#1e293b");
      } else {
        mat.color.set(theme.primaryColor);
      }
    } else {
      const skinMap = (mat.userData.__skinMap as THREE.Texture | null | undefined) ?? null;
      if (mat.map !== skinMap) {
        mat.map = skinMap;
        mat.needsUpdate = true;
      }
      mat.color.set(skinMap ? "#ffffff" : skinSpec.hex);
    }
  }
  const accentHex =
    expression === "happy"
      ? "#b8f36b"
      : expression === "angry"
        ? "#f87171"
        : expression === "sad"
          ? "#60a5fa"
          : expression === "surprised"
            ? "#facc15"
            : theme.accentColor;
  for (const mat of rig.accentMaterials) {
    mat.color.set(accentHex);
    mat.emissive.set(accentHex);
  }
  applyAvatarRenderStyleToScene(rig.root, avatarStyle);
}

/**
 * Drives any RuthAndRoth/Max SL Bento rig (external .dae/.glb or built-in sculpted Bento rig)
 * using our shared procedural locomotion & gesture poses + optional face-tracking head angles.
 */
export function applySlBentoPoseFrame(
  rig: RuthMaxRigInstance,
  gesture: AvatarGesturePreset,
  elapsedSec: number,
  reducedMotion: boolean,
  smoothAlpha: number,
  liveFace?: VrmLiveFaceState | null,
): void {
  const alpha = Math.max(0.05, Math.min(1, smoothAlpha));
  const isBuiltinDownArms = rig.source === "builtin-bento";
  const isZUpCollada = rig.source === "local-asset" || rig.source === "github-dae";

  if (isZUpCollada) {
    preloadCoreSlAnimations();
    const bvhClip = getCachedSlBvhClip(gesture);
    if (!bvhClip) {
      void preloadSlBvhClip(gesture);
    } else {
      const bvhQuats = sampleSlBvhQuaternions(bvhClip, reducedMotion ? elapsedSec * 0.25 : elapsedSec, "sl-zup");
      const faceW = liveFace?.activeWeight ?? 0;
      for (const [id, q] of Object.entries(bvhQuats) as Array<[CanonicalBoneId, THREE.Quaternion]>) {
        if (id === "pelvis") continue;
        const bone = rig.bones[id];
        const rest = rig.restQuats[id];
        if (!bone || !rest) continue;
        _targetQuat.copy(rest).multiply(q);
        if (id === "head" && faceW > 0.001 && liveFace) {
          _poseEuler.set(0, liveFace.headPitch * faceW, liveFace.headYaw * faceW, "ZXY");
          _deltaQuat.setFromEuler(_poseEuler);
          _targetQuat.multiply(_deltaQuat);
        }
        bone.quaternion.slerp(_targetQuat, alpha);
      }
      return;
    }
  }

  const pose = computeProceduralPose(gesture, elapsedSec, reducedMotion);

  const applyBone = (
    id: CanonicalBoneId,
    eulerX: number,
    eulerY: number,
    eulerZ: number,
  ) => {
    const bone = rig.bones[id];
    const rest = rig.restQuats[id];
    if (!bone || !rest) return;
    if (isZUpCollada) {
      // Convert VRM Y-up Euler (X=pitch, Y=yaw, Z=roll) into SL Z-up bone local space (+X fwd, +Y left, +Z up)
      _poseEuler.set(-eulerZ, eulerX, eulerY, "ZXY");
    } else {
      _poseEuler.set(eulerX, eulerY, eulerZ, "YXZ");
    }
    _deltaQuat.setFromEuler(_poseEuler);
    _targetQuat.copy(rest).multiply(_deltaQuat);
    bone.quaternion.slerp(_targetQuat, alpha);
  };

  const mapPose = (key: keyof typeof pose, boneId: CanonicalBoneId, zBias = 0) => {
    const p = pose[key];
    if (!p) {
      applyBone(boneId, 0, 0, zBias);
      return;
    }
    applyBone(boneId, p.x, p.y, p.z + zBias);
  };

  mapPose("spine", "spine");
  mapPose("chest", "chest");
  // In builtin rig, arms rest pointing downward (z=0), whereas VRM T-pose assumes z=±1.12 brings arms down
  const leftArmZBias = isBuiltinDownArms ? -1.12 : 0;
  const rightArmZBias = isBuiltinDownArms ? 1.12 : 0;
  mapPose("leftUpperArm", "leftUpperArm", leftArmZBias);
  mapPose("rightUpperArm", "rightUpperArm", rightArmZBias);
  mapPose("leftLowerArm", "leftLowerArm");
  mapPose("rightLowerArm", "rightLowerArm");
  mapPose("leftUpperLeg", "leftUpperLeg");
  mapPose("rightUpperLeg", "rightUpperLeg");
  mapPose("leftLowerLeg", "leftLowerLeg");
  mapPose("rightLowerLeg", "rightLowerLeg");

  const headPose = pose.head ?? { x: 0, y: 0, z: 0 };
  const faceW = liveFace?.activeWeight ?? 0;
  // vrmPose.ts already tilts head.x = -0.78 during "fly" to look forward in SL Z-up space
  applyBone(
    "head",
    headPose.x + (liveFace?.headPitch ?? 0) * faceW,
    headPose.y + (liveFace?.headYaw ?? 0) * faceW,
    headPose.z + (liveFace?.headRoll ?? 0) * faceW,
  );
}
