import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MAKEHUMAN_CATALOGUE, getCustomMakeHumanSkinEntry, type MakeHumanAssetEntry } from "./makehumanCatalogue";
import { getCustomMakeHumanSkinUrl } from "./customMakehumanSkinStore";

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
let cachedBodyVerticesPromise: Promise<Float32Array> | null = null;

export function parseMakeHumanBodyIdFromUri(uri: string | null | undefined): string | null {
  if (!uri || !uri.startsWith(MAKEHUMAN_URI_PREFIX)) return null;
  const tail = uri.slice(MAKEHUMAN_URI_PREFIX.length).trim();
  return tail || "mh-base-body";
}

export function getMakeHumanEntryById(id: string): MakeHumanAssetEntry | undefined {
  return getCustomMakeHumanSkinEntry(id) ?? MAKEHUMAN_CATALOGUE.find((entry) => entry.id === id);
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

function parseObjVertices(objText: string): Float32Array {
  const coords: number[] = [];
  const lines = objText.split(/\r?\n/);
  for (const line of lines) {
    if (line.startsWith("v ")) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 4) {
        coords.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
      }
    }
  }
  return new Float32Array(coords);
}

async function getBaseBodyVertices(): Promise<Float32Array> {
  if (!cachedBodyVerticesPromise) {
    cachedBodyVerticesPromise = fetch(getMakeHumanAssetUrl("bodies/mh_base_body.obj"))
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch mh_base_body.obj: ${res.status}`);
        return res.text();
      })
      .then(parseObjVertices);
  }
  return cachedBodyVerticesPromise;
}

function fitObjTextWithMhclo(
  objText: string,
  mhcloText: string,
  bodyVerts: Float32Array,
): string {
  const mhcloLines = mhcloText.split(/\r?\n/);
  let sx = 1;
  let sy = 1;
  let sz = 1;
  let inVerts = false;
  const fittedVerts: [number, number, number][] = [];

  const getBodyCoord = (idx: number): [number, number, number] => {
    const o = idx * 3;
    if (o + 2 >= bodyVerts.length) return [0, 0, 0];
    return [bodyVerts[o], bodyVerts[o + 1], bodyVerts[o + 2]];
  };

  for (const rawLine of mhcloLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    if (!inVerts) {
      if (line.startsWith("x_scale ")) {
        const [, a, b, d] = line.split(/\s+/);
        const va = getBodyCoord(parseInt(a, 10));
        const vb = getBodyCoord(parseInt(b, 10));
        const denom = parseFloat(d) || 1;
        sx = Math.abs(va[0] - vb[0]) / denom || 1;
      } else if (line.startsWith("y_scale ")) {
        const [, a, b, d] = line.split(/\s+/);
        const va = getBodyCoord(parseInt(a, 10));
        const vb = getBodyCoord(parseInt(b, 10));
        const denom = parseFloat(d) || 1;
        sy = Math.abs(va[1] - vb[1]) / denom || 1;
      } else if (line.startsWith("z_scale ")) {
        const [, a, b, d] = line.split(/\s+/);
        const va = getBodyCoord(parseInt(a, 10));
        const vb = getBodyCoord(parseInt(b, 10));
        const denom = parseFloat(d) || 1;
        sz = Math.abs(va[2] - vb[2]) / denom || 1;
      } else if (line.startsWith("verts ")) {
        inVerts = true;
      }
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length === 1) {
      const idx = parseInt(parts[0], 10);
      if (Number.isFinite(idx)) {
        fittedVerts.push(getBodyCoord(idx));
      }
    } else if (parts.length >= 9) {
      const i0 = parseInt(parts[0], 10);
      const i1 = parseInt(parts[1], 10);
      const i2 = parseInt(parts[2], 10);
      const w0 = parseFloat(parts[3]);
      const w1 = parseFloat(parts[4]);
      const w2 = parseFloat(parts[5]);
      const dx = parseFloat(parts[6]);
      const dy = parseFloat(parts[7]);
      const dz = parseFloat(parts[8]);
      const p0 = getBodyCoord(i0);
      const p1 = getBodyCoord(i1);
      const p2 = getBodyCoord(i2);
      fittedVerts.push([
        w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + dx * sx,
        w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + dy * sy,
        w0 * p0[2] + w1 * p1[2] + w2 * p2[2] + dz * sz,
      ]);
    }
  }

  if (fittedVerts.length === 0) return objText;

  let vIdx = 0;
  return objText
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith("v ") && vIdx < fittedVerts.length) {
        const [x, y, z] = fittedVerts[vIdx++];
        return `v ${x.toFixed(5)} ${y.toFixed(5)} ${z.toFixed(5)}`;
      }
      return line;
    })
    .join("\n");
}

function cloneGroupWithGeometries(src: THREE.Group): THREE.Group {
  const cloned = src.clone(true);
  cloned.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry = mesh.geometry.clone();
    }
  });
  return cloned;
}

async function loadObjTemplate(relativePath: string, mhcloPath?: string): Promise<THREE.Group> {
  const cacheKey = mhcloPath ? `${relativePath}::${mhcloPath}` : relativePath;
  const cached = objCache.get(cacheKey);
  if (cached) return cloneGroupWithGeometries(cached);

  const loader = new OBJLoader();
  const url = getMakeHumanAssetUrl(relativePath);

  let group: THREE.Group;
  if (mhcloPath) {
    try {
      const [objRes, mhcloRes, bodyVerts] = await Promise.all([
        fetch(url),
        fetch(getMakeHumanAssetUrl(mhcloPath)),
        getBaseBodyVertices(),
      ]);
      if (objRes.ok && mhcloRes.ok) {
        const [objText, mhcloText] = await Promise.all([objRes.text(), mhcloRes.text()]);
        const fittedText = fitObjTextWithMhclo(objText, mhcloText, bodyVerts);
        group = loader.parse(fittedText);
      } else {
        group = await loader.loadAsync(url);
      }
    } catch {
      group = await loader.loadAsync(url);
    }
  } else {
    group = await loader.loadAsync(url);
  }

  objCache.set(cacheKey, group);
  return cloneGroupWithGeometries(group);
}

async function loadTextureCached(relativePath: string): Promise<THREE.Texture | null> {
  const cached = textureCache.get(relativePath);
  if (cached) return cached;
  const loader = new THREE.TextureLoader();
  const customId = relativePath.startsWith("custom://") ? relativePath.slice("custom://".length) : null;
  const url = customId ? getCustomMakeHumanSkinUrl(customId) : getMakeHumanAssetUrl(relativePath);
  if (!url) return null;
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
};

function applySmoothNormals(mesh: THREE.Mesh): void {
  if (!mesh.geometry) return;
  try {
    mesh.geometry = toCreasedNormals(mesh.geometry, Math.PI / 2.2);
  } catch {
    mesh.geometry.computeVertexNormals();
  }
}

function bakeNormalizedGeometry(
  mesh: THREE.Mesh,
  norm: MakeHumanNormalization,
  scaleMultiplier = 1,
): void {
  if (!mesh.geometry) return;
  const s = norm.scale * scaleMultiplier;
  mesh.geometry.scale(s, s, s);
  mesh.geometry.translate(0, norm.yOffset, 0);
}

function applyMakeHumanTransform(
  group: THREE.Object3D,
  norm: MakeHumanNormalization,
  scaleMultiplier = 1,
): void {
  group.scale.setScalar(norm.scale * scaleMultiplier);
  group.position.set(0, norm.yOffset, 0);
  // MakeHuman exports face toward +Z; rotate 180deg so avatar faces -Z (viewer forward)
  group.rotation.y = Math.PI;
}

export async function loadMakeHumanBodyGroup(
  bodyId: string,
  equippedSkinId?: string | null,
): Promise<{ root: THREE.Group; normalization: MakeHumanNormalization }> {
  const entry = getMakeHumanEntryById(bodyId);
  if (!entry) {
    throw new Error("Bundled MakeHuman sample bodies were removed. Select Base Female Avatar or Base Male Avatar, or import your own supported avatar asset.");
  }
  const objPath = entry.objPath ?? "bodies/mh_base_body.obj";
  const bodyObj = await loadObjTemplate(objPath);

  if (!cachedBodyNormalization) {
    cachedBodyNormalization = computeMakeHumanNormalization(bodyObj);
  }
  const normalization = cachedBodyNormalization;

  const skinEntry = equippedSkinId ? getMakeHumanEntryById(equippedSkinId) : undefined;
  if (skinEntry && (!skinEntry.uvStandard || skinEntry.uvStandard !== entry.uvStandard)) {
    throw new Error(`Skin "${skinEntry.name}" uses UV layout "${skinEntry.uvStandard}", which is incompatible with body "${entry.name}".`);
  }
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

  const eyeMat = new THREE.MeshStandardMaterial({
    color: "#223042",
    roughness: 0.2,
    metalness: 0.1,
  });

  const toRemove: THREE.Object3D[] = [];
  bodyObj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = (mesh.name || "").toLowerCase();
    if (name === "helper-l-eye" || name === "helper-r-eye") {
      applySmoothNormals(mesh);
      bakeNormalizedGeometry(mesh, normalization, 1);
      mesh.material = eyeMat;
      return;
    }
    if (name.startsWith("helper") || name.startsWith("joint")) {
      toRemove.push(mesh);
      return;
    }
    applySmoothNormals(mesh);
    bakeNormalizedGeometry(mesh, normalization, 1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = skinMat;
  });
  for (const obj of toRemove) {
    obj.removeFromParent();
  }

  const root = new THREE.Group();
  root.name = `MakeHumanBody_${entry.id}`;
  root.add(bodyObj);
  return { root, normalization };
}

export async function loadMakeHumanWearableGroup(
  entry: MakeHumanAssetEntry,
  normalization?: MakeHumanNormalization,
  forSkinnedRig = false,
): Promise<THREE.Group | null> {
  if (!entry.objPath) return null;
  const wearableObj = await loadObjTemplate(entry.objPath, entry.mhcloPath);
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
    applySmoothNormals(mesh);
    if (forSkinnedRig) {
      bakeNormalizedGeometry(mesh, norm, 1.006);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.material = mat;
  });

  if (!forSkinnedRig) {
    applyMakeHumanTransform(wearableObj, norm, 1.006);
  }

  const wrapper = new THREE.Group();
  wrapper.name = `MakeHumanWearable_${entry.id}`;
  wrapper.add(wearableObj);
  return wrapper;
}
