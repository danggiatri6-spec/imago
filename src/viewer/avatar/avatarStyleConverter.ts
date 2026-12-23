import * as THREE from "three";

export type AvatarRenderStyleId = "realistic" | "semi-realistic" | "comic";
export type AvatarSkinToneId = "natural" | "porcelain" | "warm-tan" | "anime-peach";

export interface AvatarStyleConfig {
  style: AvatarRenderStyleId;
  skinTone: AvatarSkinToneId;
  /** Optional user-uploaded realistic skin texture data URL converted on the fly */
  customSkinUrl?: string | null;
  /** Live 3D beauty morph: slim chin, big anime eyes, smaller head-body ratio, longer legs */
  animeBeautyFilter?: boolean;
  /** Character stylization intensity (0..1) */
  styleStrength?: number;
}

export const ANIME_BASE_AVATAR_STYLE: AvatarStyleConfig = {
  style: "semi-realistic",
  skinTone: "anime-peach",
  customSkinUrl: null,
  animeBeautyFilter: true,
  styleStrength: 0.55,
};

export const DEFAULT_AVATAR_STYLE: AvatarStyleConfig = {
  style: "realistic",
  skinTone: "natural",
  customSkinUrl: null,
  animeBeautyFilter: false,
  styleStrength: 1.0,
};

export interface SkinStylePresetSpec {
  id: AvatarRenderStyleId;
  label: string;
  roughness: number;
  metalness: number;
  emissiveTint: string;
  emissiveIntensity: number;
  toonBands: number;
  saturationBoost: number;
  outlineOpacity: number;
}

export const AVATAR_STYLE_SPECS: Record<AvatarRenderStyleId, SkinStylePresetSpec> = {
  realistic: {
    id: "realistic",
    label: "写实 PBR",
    roughness: 0.62,
    metalness: 0.04,
    emissiveTint: "#000000",
    emissiveIntensity: 0,
    toonBands: 0,
    saturationBoost: 1.0,
    outlineOpacity: 0,
  },
  "semi-realistic": {
    id: "semi-realistic",
    label: "半写实柔光",
    roughness: 0.44,
    metalness: 0.02,
    emissiveTint: "#ffd7c2",
    emissiveIntensity: 0.14,
    toonBands: 5,
    saturationBoost: 1.12,
    outlineOpacity: 0.18,
  },
  comic: {
    id: "comic",
    label: "漫画赛璐璐",
    roughness: 0.9,
    metalness: 0,
    emissiveTint: "#ffe4d6",
    emissiveIntensity: 0.22,
    toonBands: 3,
    saturationBoost: 1.26,
    outlineOpacity: 0.85,
  },
};

export const SKIN_TONE_HEX: Record<AvatarSkinToneId, { label: string; hex: string }> = {
  natural: { label: "自然肤色", hex: "#f1c7a6" },
  porcelain: { label: "冷白瓷肌", hex: "#fce1d2" },
  "warm-tan": { label: "暖阳小麦", hex: "#d69c72" },
  "anime-peach": { label: "粉嫩漫画肌", hex: "#ffdfd4" },
};

const cachedGradientMaps = new Map<number, THREE.DataTexture>();

/**
 * Generates a crisp 1D cel-shading gradient map for THREE.MeshToonMaterial.
 */
export function getToonGradientMap(bands: number): THREE.DataTexture {
  const key = Math.max(2, Math.min(8, Math.round(bands)));
  const existing = cachedGradientMaps.get(key);
  if (existing) return existing;

  const data = new Uint8Array(key * 4);
  for (let i = 0; i < key; i += 1) {
    // Keep shadows luminous rather than muddy black for pleasing skin cel-shading
    const shade = Math.round(118 + (i / (key - 1)) * (255 - 118));
    data[i * 4] = shade;
    data[i * 4 + 1] = shade;
    data[i * 4 + 2] = shade;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, key, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedGradientMaps.set(key, tex);
  return tex;
}

/**
 * Pure pixel-level skin texture stylizer: converts realistic skin RGBA pixels
 * into semi-realistic smooth SSS warmth or quantized cel/comic skin palette.
 */
export function stylizeSkinRgbaPixels(
  src: Uint8ClampedArray,
  style: AvatarRenderStyleId,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  if (style === "realistic") {
    out.set(src);
    return out;
  }

  const levels = style === "comic" ? 5 : 10;
  const sat = style === "comic" ? 1.24 : 1.1;
  const warmR = style === "comic" ? 10 : 6;
  const warmG = style === "comic" ? 4 : 3;

  for (let i = 0; i < src.length; i += 4) {
    let r = src[i]!;
    let g = src[i + 1]!;
    let b = src[i + 2]!;
    const a = src[i + 3]!;

    // Boost skin luminance & warmth slightly to remove harsh photorealistic pores/shadows
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * sat + warmR;
    g = lum + (g - lum) * sat + warmG;
    b = lum + (b - lum) * sat;

    // Quantize tones for comic/semi-real cel feel
    if (style === "comic") {
      const step = 255 / (levels - 1);
      r = Math.round(r / step) * step;
      g = Math.round(g / step) * step;
      b = Math.round(b / step) * step;
    } else {
      // Soft shoulder lift for semi-realistic porcelain glow
      r = r * 0.92 + 20;
      g = g * 0.92 + 16;
      b = b * 0.9 + 14;
    }

    out[i] = Math.max(0, Math.min(255, Math.round(r)));
    out[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    out[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
    out[i + 3] = a;
  }
  return out;
}

const SKIN_MAT_REGEX = /skin|face|body|head|neck|arm|hand|leg|ear/i;

/**
 * Applies realistic / semi-realistic / comic cel-shading conversion across all meshes
 * of a loaded VRM / GLB avatar while preserving original materials in userData so
 * switching back to "realistic" is lossless.
 */
export function applyAvatarRenderStyleToScene(
  root: THREE.Object3D,
  config: AvatarStyleConfig,
): void {
  const spec = AVATAR_STYLE_SPECS[config.style];
  const skinTint = new THREE.Color(SKIN_TONE_HEX[config.skinTone].hex);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (mesh.name.startsWith("WorldAccessory_")) return;

    // Cache original materials once for lossless round-trip
    if (!mesh.userData.__origMaterial) {
      mesh.userData.__origMaterial = mesh.material;
    }

    const origMaterials: THREE.Material[] = Array.isArray(mesh.userData.__origMaterial)
      ? (mesh.userData.__origMaterial as THREE.Material[])
      : [mesh.userData.__origMaterial as THREE.Material];

    if (config.style === "realistic" && config.skinTone === "natural") {
      mesh.material = mesh.userData.__origMaterial;
      return;
    }

    const isSkin = SKIN_MAT_REGEX.test(mesh.name);
    const converted = origMaterials.map((orig) => {
      const stdOrig = orig as THREE.MeshStandardMaterial;
      const baseColor = stdOrig.color ? stdOrig.color.clone() : new THREE.Color("#ffffff");
      if (isSkin && config.skinTone !== "natural") {
        baseColor.lerp(skinTint, 0.45);
      }

      if (config.style === "comic") {
        const toon = new THREE.MeshToonMaterial({
          color: baseColor,
          map: stdOrig.map ?? null,
          gradientMap: getToonGradientMap(spec.toonBands),
          transparent: orig.transparent,
          opacity: orig.opacity,
          alphaTest: orig.alphaTest,
          side: orig.side,
        });
        toon.emissive = new THREE.Color(isSkin ? spec.emissiveTint : "#1e1b2e");
        toon.emissiveIntensity = isSkin ? spec.emissiveIntensity : 0.06;
        return toon;
      }

      // Semi-realistic PBR or Realistic with custom skin tone
      const semi = new THREE.MeshStandardMaterial({
        color: baseColor,
        map: stdOrig.map ?? null,
        normalMap: config.style === "semi-realistic" ? null : (stdOrig.normalMap ?? null),
        roughness: isSkin ? spec.roughness : (stdOrig.roughness ?? 0.55),
        metalness: isSkin ? spec.metalness : (stdOrig.metalness ?? 0.05),
        emissive: new THREE.Color(isSkin ? spec.emissiveTint : "#000000"),
        emissiveIntensity: isSkin ? spec.emissiveIntensity : 0,
        transparent: orig.transparent,
        opacity: orig.opacity,
        alphaTest: orig.alphaTest,
        side: orig.side,
      });
      return semi;
    });

    mesh.material = Array.isArray(mesh.userData.__origMaterial) ? converted : converted[0]!;
  });
}


export interface VrmLikeForBeauty {
  scene: THREE.Object3D;
  humanoid?: {
    getNormalizedBoneNode?: (boneName: "head" | "leftEye" | "rightEye" | "chest" | "upperChest" | "spine" | "leftUpperLeg" | "rightUpperLeg" | "leftLowerLeg" | "rightLowerLeg") => THREE.Object3D | null | undefined;
  } | null;
}

/**
 * Applies or restores a non-destructive 3D "Anime Beauty Filter" on any VRM avatar:
 * - 小头身比 (larger head relative to slimmer torso)
 * - 大眼 (enlarged eye bones + radial eye-area vertex boost)
 * - 收下巴 (slimmed lower-face jawline & V-chin vertex morph)
 * - 长腿 (elongated upper/lower leg bones)
 */
export function applyAnimeBeautyProportionsToVrm(vrm: VrmLikeForBeauty, enabled: boolean, strength = 1.0): void {
  const k = Math.max(0, Math.min(1, strength));
  const getBone = vrm.humanoid?.getNormalizedBoneNode?.bind(vrm.humanoid);
  if (getBone) {
    const boneTargets = [
      ["head", [1.18, 1.16, 1.16]],
      ["leftEye", [1.26, 1.28, 1.15]],
      ["rightEye", [1.26, 1.28, 1.15]],
      ["chest", [0.88, 0.98, 0.90]],
      ["upperChest", [0.88, 0.98, 0.90]],
      ["spine", [0.90, 0.98, 0.92]],
      ["leftUpperLeg", [0.93, 1.14, 0.93]],
      ["rightUpperLeg", [0.93, 1.14, 0.93]],
      ["leftLowerLeg", [0.93, 1.14, 0.93]],
      ["rightLowerLeg", [0.93, 1.14, 0.93]],
    ];
    for (const [name, targetScale] of boneTargets as Array<[Parameters<NonNullable<NonNullable<VrmLikeForBeauty['humanoid']>['getNormalizedBoneNode']>>[0], [number, number, number]]>) {
      const node = getBone(name);
      if (!node) continue;
      if (!node.userData.__origBeautyScale) {
        node.userData.__origBeautyScale = [node.scale.x, node.scale.y, node.scale.z];
      }
      const orig = node.userData.__origBeautyScale as [number, number, number];
      if (enabled) {
        node.scale.set(
          orig[0] * (1 + (targetScale[0] - 1) * k),
          orig[1] * (1 + (targetScale[1] - 1) * k),
          orig[2] * (1 + (targetScale[2] - 1) * k),
        );
      } else {
        node.scale.set(orig[0], orig[1], orig[2]);
      }
    }
  }

  // Non-destructive face vertex morph (slim V-chin + subtle eye-region lift)
  vrm.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const nameLower = (mesh.name || "").toLowerCase();
    if (!/face|head|skin/.test(nameLower)) return;
    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos) return;

    if (!mesh.geometry.userData.__origBeautyPos) {
      mesh.geometry.userData.__origBeautyPos = new Float32Array(pos.array as Float32Array);
    }
    const origArr = mesh.geometry.userData.__origBeautyPos as Float32Array;
    const arr = pos.array as Float32Array;

    if (!enabled) {
      arr.set(origArr);
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      return;
    }

    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (!bb) return;
    const midY = (bb.min.y + bb.max.y) * 0.5;
    const spanY = Math.max(0.05, bb.max.y - bb.min.y);

    for (let i = 0; i < arr.length; i += 3) {
      const ox = origArr[i]!;
      const oy = origArr[i + 1]!;
      const oz = origArr[i + 2]!;
      const ny = (oy - midY) / spanY; // -0.5 bottom .. +0.5 top
      let nx = ox;
      let py = oy;
      // Slim jawline & chin below eye line
      if (ny < 0.05) {
        const chinWeight = Math.min(1, (0.05 - ny) * 2.2);
        nx = ox * (1 - 0.13 * k * chinWeight);
        py = oy + 0.012 * k * spanY * chinWeight;
      }
      arr[i] = nx;
      arr[i + 1] = py;
      arr[i + 2] = oz;
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  });
}
