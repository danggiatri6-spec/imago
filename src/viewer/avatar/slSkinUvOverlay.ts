import * as THREE from "three";
import { resolveSlSkinUvOverlayUrl } from "./slSkinUvOverlayAssets";

export type SlSkinUvBlendMode = "source-over" | "multiply" | "screen" | "overlay" | "darken" | "lighten";

export type SlSkinUvFeature = "lips" | "eyeliner" | "eyeshadow" | "blush" | "freckles" | "nails" | "body-detail" | "custom";

export interface SlSkinUvRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const SL_SKIN_UV1_ATLAS_SIZE = 4096;

/** 4x4 UV1 atlas slots: each feature receives a 1024x1024 high-resolution tile. */
export const SL_SKIN_UV1_FEATURE_REGIONS: Record<SlSkinUvFeature, SlSkinUvRect> = {
  lips: { x: 0, y: 0, width: 0.25, height: 0.25 },
  eyeliner: { x: 0.25, y: 0, width: 0.25, height: 0.25 },
  eyeshadow: { x: 0.5, y: 0, width: 0.25, height: 0.25 },
  blush: { x: 0.75, y: 0, width: 0.25, height: 0.25 },
  freckles: { x: 0, y: 0.25, width: 0.25, height: 0.25 },
  nails: { x: 0.25, y: 0.25, width: 0.25, height: 0.25 },
  "body-detail": { x: 0.5, y: 0.25, width: 0.25, height: 0.25 },
  custom: { x: 0.75, y: 0.25, width: 0.25, height: 0.25 },
};

export interface SlSkinUvOverlayLayer {
  /** Stable platform asset ID; URL is resolved by the viewer before applying the layer. */
  assetId: string;
  /** Transparent PNG/WebP laid out in the same full-zone UV atlas as the base Skin map. */
  url?: string;
  opacity?: number;
  blendMode?: SlSkinUvBlendMode;
  /** Optional authored UV1 atlas tile. Feature presets use the standard 4x4 atlas. */
  feature?: SlSkinUvFeature;
  uvRect?: SlSkinUvRect;
}

export function normalizeSlSkinUvOverlayLayers(layers: readonly SlSkinUvOverlayLayer[]): SlSkinUvOverlayLayer[] {
  return layers.flatMap((layer) => {
    if (!layer.assetId.trim() || (!layer.url?.trim() && !layer.assetId.startsWith("local-uv-") && !layer.assetId.startsWith("cloud-uv-"))) return [];
    const feature = ["lips", "eyeliner", "eyeshadow", "blush", "freckles", "nails", "body-detail", "custom"].includes(String(layer.feature))
      ? layer.feature as SlSkinUvFeature
      : undefined;
    const rect = layer.uvRect;
    const uvRect = rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
      && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0
      && rect.x + rect.width <= 1 && rect.y + rect.height <= 1
      ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
      : undefined;
    const { feature: _rawFeature, uvRect: _rawUvRect, ...stableLayer } = layer;
    return [{
      ...stableLayer,
      assetId: layer.assetId.trim(),
      opacity: Math.max(0, Math.min(1, Number.isFinite(layer.opacity) ? layer.opacity as number : 1)),
      blendMode: layer.blendMode ?? "source-over",
      ...(feature ? { feature } : {}),
      ...(uvRect ? { uvRect } : {}),
    }];
  });
}


/** Separates full-atlas layers so legacy meshes can still render them without feature UV1 islands. */
export function partitionSlSkinUvOverlayLayers(layers: readonly SlSkinUvOverlayLayer[]): {
  fullAtlasLayers: SlSkinUvOverlayLayer[];
  featureLayers: SlSkinUvOverlayLayer[];
} {
  const normalized = normalizeSlSkinUvOverlayLayers(layers);
  return {
    fullAtlasLayers: normalized.filter((layer) => !layer.feature && !layer.uvRect),
    featureLayers: normalized.filter((layer) => Boolean(layer.feature || layer.uvRect)),
  };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to load Skin UV overlay image."));
    image.src = url;
  });
}

/**
 * Composites transparent, full-zone UV atlas layers over a Skin albedo image.
 * Layer order is significant (bottom to top). All layers must use the same UV
 * layout and orientation as the base image; this function does not invent UVs.
 */
export async function createSlSkinUvComposite(
  baseUrl: string | null | undefined,
  sourceLayers: readonly SlSkinUvOverlayLayer[],
): Promise<THREE.CanvasTexture | null> {
  const layers = normalizeSlSkinUvOverlayLayers(sourceLayers);
  if (!baseUrl && layers.length === 0) return null;
  const [baseImage, overlayImages] = await Promise.all([
    baseUrl ? loadImage(baseUrl) : Promise.resolve(null),
    Promise.all(layers.map(async (layer) => {
      const url = layer.url?.trim() || await resolveSlSkinUvOverlayUrl(layer.assetId);
      if (!url) throw new Error(`Skin UV overlay asset ${layer.assetId} is unavailable on this device.`);
      return loadImage(url);
    })),
  ]);
  const first = baseImage ?? overlayImages[0];
  if (!first) return null;
  const canvas = document.createElement("canvas");
  canvas.width = first.naturalWidth || first.width;
  canvas.height = first.naturalHeight || first.height;
  if (!canvas.width || !canvas.height) throw new Error("Skin UV atlas image has invalid dimensions.");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable for Skin UV compositing.");
  if (baseImage) context.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  layers.forEach((layer, index) => {
    const image = overlayImages[index];
    if (!image) return;
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    if (imageWidth !== canvas.width || imageHeight !== canvas.height) {
      throw new Error(`Skin UV overlay ${layer.assetId} must match the base atlas dimensions (${canvas.width}x${canvas.height}).`);
    }
    context.globalAlpha = layer.opacity ?? 1;
    context.globalCompositeOperation = layer.blendMode ?? "source-over";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  });
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

/** Reorder a Skin overlay layer without mutating the original stack. */
export function moveSlSkinUvOverlayLayer<T extends { assetId: string }>(layers: readonly T[], assetId: string, offset: -1 | 1): T[] {
  const next = [...layers];
  const index = next.findIndex((layer) => layer.assetId === assetId);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}


/**
 * Adds Imago's independent secondary UV attribute without mutating the
 * original SL UV0. Prefer a source-provided UV1; otherwise seed UV1 from UV0
 * so existing SL avatar assets remain visually unchanged until local overlays
 * are authored against a dedicated secondary layout.
 */
export function ensureSlSkinUv1Attribute(geometry: THREE.BufferGeometry): boolean {
  if (geometry.getAttribute("imagoUv1")) return true;
  const source = geometry.getAttribute("uv1") ?? geometry.getAttribute("uv");
  if (!source || source.itemSize < 2) return false;
  geometry.setAttribute("imagoUv1", source.clone());
  return true;
}

/** Creates a transparent UV1 atlas containing only the ordered overlay layers. */
export async function createSlSkinUvOverlayTexture(
  sourceLayers: readonly SlSkinUvOverlayLayer[],
): Promise<THREE.CanvasTexture | null> {
  const layers = normalizeSlSkinUvOverlayLayers(sourceLayers);
  if (layers.length === 0) return null;
  const images = await Promise.all(layers.map(async (layer) => {
    const url = layer.url?.trim() || await resolveSlSkinUvOverlayUrl(layer.assetId);
    if (!url) throw new Error(`Skin UV overlay asset ${layer.assetId} is unavailable on this device.`);
    return loadImage(url);
  }));
  const first = images[0];
  if (!first) return null;
  const hasFeatureTiles = layers.some((layer) => layer.feature || layer.uvRect);
  const width = hasFeatureTiles ? SL_SKIN_UV1_ATLAS_SIZE : first.naturalWidth || first.width;
  const height = hasFeatureTiles ? SL_SKIN_UV1_ATLAS_SIZE : first.naturalHeight || first.height;
  if (!width || !height) throw new Error("Skin UV overlay atlas has invalid dimensions.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable for Skin UV overlay compositing.");
  layers.forEach((layer, index) => {
    const image = images[index];
    if (!image) return;
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    const region = layer.uvRect ?? (layer.feature ? SL_SKIN_UV1_FEATURE_REGIONS[layer.feature] : undefined);
    if (!region && !hasFeatureTiles && (imageWidth !== width || imageHeight !== height)) {
      throw new Error(`Skin UV overlay ${layer.assetId} must match the UV1 atlas dimensions (${width}x${height}) unless it targets a feature tile.`);
    }
    context.globalAlpha = layer.opacity ?? 1;
    context.globalCompositeOperation = layer.blendMode ?? "source-over";
    if (region) {
      context.drawImage(image, region.x * width, region.y * height, region.width * width, region.height * height);
    } else {
      context.drawImage(image, 0, 0, width, height);
    }
  });
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

/** Injects an independent UV1 overlay pass while leaving the material's UV0 map intact. */
export function applySlSkinUv1OverlayShader(
  material: THREE.MeshStandardMaterial,
  texture: THREE.Texture | null,
  opacity = 1,
): void {
  const original = material.userData.imagoSkinUv1Original as {
    onBeforeCompile: THREE.Material["onBeforeCompile"];
    customProgramCacheKey: THREE.Material["customProgramCacheKey"];
  } | undefined;
  if (!texture) {
    if (original) {
      material.onBeforeCompile = original.onBeforeCompile;
      material.customProgramCacheKey = original.customProgramCacheKey;
      delete material.userData.imagoSkinUv1Original;
      material.needsUpdate = true;
    }
    return;
  }
  if (!original) {
    material.userData.imagoSkinUv1Original = {
      onBeforeCompile: material.onBeforeCompile,
      customProgramCacheKey: material.customProgramCacheKey,
    };
  }
  const baseOnBeforeCompile = original?.onBeforeCompile ?? material.onBeforeCompile;
  const baseProgramKey = original?.customProgramCacheKey ?? material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    baseOnBeforeCompile.call(this, shader, renderer);
    shader.uniforms.imagoSkinUv1Overlay = { value: texture };
    shader.uniforms.imagoSkinUv1Opacity = { value: opacity };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\\nattribute vec2 imagoUv1;\\nvarying vec2 vImagoSkinUv1;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\\nvImagoSkinUv1 = imagoUv1;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\\nuniform sampler2D imagoSkinUv1Overlay;\\nuniform float imagoSkinUv1Opacity;\\nvarying vec2 vImagoSkinUv1;")
      .replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
  vec4 imagoSkinOverlaySample = texture2D(imagoSkinUv1Overlay, vImagoSkinUv1);
  float imagoSkinOverlayAlpha = clamp(imagoSkinOverlaySample.a * imagoSkinUv1Opacity, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, imagoSkinOverlaySample.rgb, imagoSkinOverlayAlpha);
#else
  vec4 imagoSkinOverlaySample = texture2D(imagoSkinUv1Overlay, vImagoSkinUv1);
  float imagoSkinOverlayAlpha = clamp(imagoSkinOverlaySample.a * imagoSkinUv1Opacity, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, imagoSkinOverlaySample.rgb, imagoSkinOverlayAlpha);
#endif`);
  };
  material.customProgramCacheKey = () => `${baseProgramKey.call(material)}|imago-skin-uv1-overlay`;
  material.needsUpdate = true;
}


/** Downloads the standard 4x4 UV1 atlas guide for authoring compatible GLB secondary UVs. */
export function downloadSlSkinUv1Template(): void {
  const canvas = document.createElement("canvas");
  canvas.width = SL_SKIN_UV1_ATLAS_SIZE;
  canvas.height = SL_SKIN_UV1_ATLAS_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建 UV1 模板画布。");
  context.fillStyle = "#20252d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "#8b98a8";
  context.lineWidth = 8;
  context.font = "bold 72px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = column * canvas.width / 4;
      const y = row * canvas.height / 4;
      context.strokeRect(x, y, canvas.width / 4, canvas.height / 4);
    }
  }
  for (const [feature, region] of Object.entries(SL_SKIN_UV1_FEATURE_REGIONS)) {
    const x = (region.x + region.width / 2) * canvas.width;
    const y = (region.y + region.height / 2) * canvas.height;
    context.fillStyle = "#e2e8f0";
    context.fillText(feature.toUpperCase(), x, y);
  }
  context.fillStyle = "#94a3b8";
  context.font = "48px sans-serif";
  for (const row of [2, 3]) {
    for (let column = 0; column < 4; column += 1) {
      context.fillText("RESERVED", (column + 0.5) * canvas.width / 4, (row + 0.5) * canvas.height / 4);
    }
  }
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "imago-sl-skin-uv1-template-4096.png";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
