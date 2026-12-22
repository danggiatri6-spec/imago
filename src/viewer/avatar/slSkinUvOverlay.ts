import * as THREE from "three";
import { resolveSlSkinUvOverlayUrl } from "./slSkinUvOverlayAssets";

export type SlSkinUvBlendMode = "source-over" | "multiply" | "screen" | "overlay" | "darken" | "lighten";

export interface SlSkinUvOverlayLayer {
  /** Stable platform asset ID; URL is resolved by the viewer before applying the layer. */
  assetId: string;
  /** Transparent PNG/WebP laid out in the same full-zone UV atlas as the base Skin map. */
  url?: string;
  opacity?: number;
  blendMode?: SlSkinUvBlendMode;
}

export function normalizeSlSkinUvOverlayLayers(layers: readonly SlSkinUvOverlayLayer[]): SlSkinUvOverlayLayer[] {
  return layers.flatMap((layer) => {
    if (!layer.assetId.trim() || (!layer.url?.trim() && !layer.assetId.startsWith("local-uv-") && !layer.assetId.startsWith("cloud-uv-"))) return [];
    return [{
      ...layer,
      assetId: layer.assetId.trim(),
      opacity: Math.max(0, Math.min(1, Number.isFinite(layer.opacity) ? layer.opacity as number : 1)),
      blendMode: layer.blendMode ?? "source-over",
    }];
  });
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
