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

function createProceduralSkinTexture(baseHex: string, poreHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = poreHex;
    for (let y = 0; y < 256; y += 4) {
      for (let x = 0; x < 256; x += 4) {
        if (((x * 13 + y * 29) & 7) === 0) {
          ctx.globalAlpha = 0.06;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  return tex;
}

const SKIN_TONE_PRESETS: Record<string, { base: string; pore: string }> = {
  "mh-skin-default": { base: "#e2baa2", pore: "#c49378" },
  "mh-skin-warm-tan": { base: "#c9926d", pore: "#a36c49" },
  "mh-skin-deep-ebony": { base: "#6f4935", pore: "#4f3223" },
};

function applyMakeHumanTransform(
  group: THREE.Object3D,
  norm: MakeHumanNormalization,
  scaleMultiplier = 1,
): void {
  const s = norm.scale * scaleMultiplier;
  group.scale.setScalar(s);
  // Keep vertical center/origin aligned when slightly inflating clothes over the body
  group.position.set(0, norm.yOffset * scaleMultiplier, 0);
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
  let skinTex =
    skinEntry?.diffusePath ? await loadTextureCached(skinEntry.diffusePath) : null;
  if (!skinTex) {
    const preset = SKIN_TONE_PRESETS[skinEntry?.id ?? "mh-skin-default"] ?? SKIN_TONE_PRESETS["mh-skin-default"];
    skinTex = createProceduralSkinTexture(preset.base, preset.pore);
  }

  const skinMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: skinTex,
    roughness: 0.62,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  bodyObj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry.computeVertexNormals();
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = skinMat;
  });

  applyMakeHumanTransform(bodyObj, normalization, 1);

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
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  wearableObj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry.computeVertexNormals();
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = mat;
  });

  const scaleMultiplier = isAlphaCutout ? 1.028 : 1.024;
  applyMakeHumanTransform(wearableObj, norm, scaleMultiplier);

  const wrapper = new THREE.Group();
  wrapper.name = `MakeHumanWearable_${entry.id}`;
  wrapper.add(wearableObj);
  return wrapper;
}
