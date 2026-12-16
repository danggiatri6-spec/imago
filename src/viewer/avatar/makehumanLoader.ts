import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { MAKEHUMAN_CATALOGUE, type MakeHumanAssetEntry } from "./makehumanCatalogue";

export const MAKEHUMAN_URI_PREFIX = "makehuman://";

export interface MakeHumanNormalization {
  scale: number;
  yOffset: number;
}

const DEFAULT_NORMALIZATION: MakeHumanNormalization = {
  scale: 0.102,
  yOffset: 0.86,
};

const objCache = new Map<string, THREE.Group>();
const textureCache = new Map<string, THREE.Texture>();
let cachedBodyNormalization: MakeHumanNormalization | null = null;

export function parseMakeHumanBodyIdFromUri(uri: string | null | undefined): string | null {
  if (!uri || !uri.startsWith(MAKEHUMAN_URI_PREFIX)) return null;
  const tail = uri.slice(MAKEHUMAN_URI_PREFIX.length).trim();
  return tail || "mh-base-body";
}

export function getMakeHumanEntryById(id: string): MakeHumanAssetEntry | undefined {
  return MAKEHUMAN_CATALOGUE.find((entry) => entry.id === id);
}

export function getMakeHumanAssetUrl(relativePath: string): string {
  const raw =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/";
  const base = raw.endsWith("/") ? raw : `${raw}/`;
  const cleanRel = relativePath.replace(/^\/+/, "");
  return `${base}avatars/makehuman/${cleanRel}`;
}

async function loadObjTemplate(relativePath: string): Promise<THREE.Group> {
  const cached = objCache.get(relativePath);
  if (cached) return cached.clone(true);
  const loader = new OBJLoader();
  const url = getMakeHumanAssetUrl(relativePath);
  const group = await loader.loadAsync(url);
  objCache.set(relativePath, group);
  return group.clone(true);
}

async function loadTextureCached(relativePath: string): Promise<THREE.Texture | null> {
  const cached = textureCache.get(relativePath);
  if (cached) return cached;
  const loader = new THREE.TextureLoader();
  const url = getMakeHumanAssetUrl(relativePath);
  try {
    const tex = await loader.loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    textureCache.set(relativePath, tex);
    return tex;
  } catch {
    return null;
  }
}

export function computeMakeHumanNormalization(bodyObj: THREE.Object3D): MakeHumanNormalization {
  const box = new THREE.Box3().setFromObject(bodyObj);
  const height = box.max.y - box.min.y;
  if (!Number.isFinite(height) || height <= 0.01) {
    return DEFAULT_NORMALIZATION;
  }
  const scale = 1.72 / height;
  const yOffset = -box.min.y * scale;
  return { scale, yOffset };
}

function applyMakeHumanTransform(
  group: THREE.Object3D,
  norm: MakeHumanNormalization,
): void {
  group.scale.setScalar(norm.scale);
  group.position.set(0, norm.yOffset, 0);
  // MakeHuman exports face toward +Z; rotate 180deg so avatar faces -Z (viewer forward)
  group.rotation.y = Math.PI;
}

export async function loadMakeHumanBodyGroup(
  bodyId: string,
  equippedSkinId?: string | null,
): Promise<{ root: THREE.Group; normalization: MakeHumanNormalization }> {
  const entry = getMakeHumanEntryById(bodyId) ?? getMakeHumanEntryById("mh-base-body")!;
  const objPath = entry.objPath ?? "bodies/mh_base_body.obj";
  const bodyObj = await loadObjTemplate(objPath);

  if (!cachedBodyNormalization) {
    cachedBodyNormalization = computeMakeHumanNormalization(bodyObj);
  }
  const normalization = cachedBodyNormalization;

  const skinEntry = equippedSkinId ? getMakeHumanEntryById(equippedSkinId) : undefined;
  const skinTex =
    skinEntry?.diffusePath ? await loadTextureCached(skinEntry.diffusePath) : null;

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinTex ? "#ffffff" : "#dfb89e",
    map: skinTex ?? null,
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  bodyObj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = skinMat;
  });

  applyMakeHumanTransform(bodyObj, normalization);

  const root = new THREE.Group();
  root.name = `MakeHumanBody_${entry.id}`;
  root.add(bodyObj);
  return { root, normalization };
}

export async function loadMakeHumanWearableGroup(
  entry: MakeHumanAssetEntry,
  normalization?: MakeHumanNormalization,
): Promise<THREE.Group | null> {
  if (!entry.objPath) return null;
  const wearableObj = await loadObjTemplate(entry.objPath);
  const norm = normalization ?? cachedBodyNormalization ?? DEFAULT_NORMALIZATION;

  const diffuseTex = entry.diffusePath ? await loadTextureCached(entry.diffusePath) : null;
  const isAlphaCutout = entry.category === "hair" || entry.category === "eyes";
  const defaultColor =
    entry.id.includes("pants")
      ? "#303a4a"
      : entry.id.includes("boots")
        ? "#4a3222"
        : entry.id.includes("shirt-white") || entry.id.includes("labcoat")
          ? "#f1f5f9"
          : entry.id.includes("hair")
            ? "#4a3525"
            : "#64748b";

  const mat = new THREE.MeshStandardMaterial({
    color: diffuseTex ? "#ffffff" : defaultColor,
    map: diffuseTex ?? null,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
    transparent: isAlphaCutout,
    alphaTest: isAlphaCutout ? 0.3 : 0,
  });

  wearableObj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = mat;
  });

  applyMakeHumanTransform(wearableObj, norm);

  const wrapper = new THREE.Group();
  wrapper.name = `MakeHumanWearable_${entry.id}`;
  wrapper.add(wearableObj);
  return wrapper;
}
