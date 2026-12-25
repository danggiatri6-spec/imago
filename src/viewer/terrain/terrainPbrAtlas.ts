import * as THREE from "three";
import { createProceduralTerrainTexture, type TerrainTextureLayer } from "./terrainTextures";

export interface TerrainPbrAtlases {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}

const ATLAS_WIDTH = 2048;
const ATLAS_HEIGHT = 1024;
const TILE_SIZE = 512;
const TILE_INSET = 8;
const INNER_SIZE = TILE_SIZE - TILE_INSET * 2;

function readRedChannel(
  texture: THREE.Texture | null,
  size: number,
): Uint8ClampedArray | null {
  if (!texture) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(texture.image as CanvasImageSource, 0, 0, size, size);
  const rgba = context.getImageData(0, 0, size, size).data;
  const red = new Uint8ClampedArray(size * size);
  for (let i = 0; i < red.length; i++) red[i] = rgba[i * 4];
  return red;
}

export function packOrmChannelPixels(
  pixelCount: number,
  ao: Uint8ClampedArray | null,
  roughness: Uint8ClampedArray | null,
  metallic: Uint8ClampedArray | null,
): Uint8ClampedArray {
  if (!Number.isInteger(pixelCount) || pixelCount < 1 ||
      [ao, roughness, metallic].some((channel) => channel !== null && channel.length !== pixelCount)) {
    throw new Error("ORM 材质通道尺寸无效");
  }
  const output = new Uint8ClampedArray(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    output[i * 4] = ao?.[i] ?? 255;
    output[i * 4 + 1] = roughness?.[i] ?? 255;
    output[i * 4 + 2] = metallic?.[i] ?? 0;
    output[i * 4 + 3] = 255;
  }
  return output;
}

async function tryLoadTexture(loader: THREE.TextureLoader, url: string | null | undefined): Promise<THREE.Texture | null> {
  if (!url) return null;
  try {
    return await loader.loadAsync(url);
  } catch {
    return null;
  }
}

function extendTileGutter(
  context: CanvasRenderingContext2D,
  tileX: number,
  tileY: number,
): void {
  const innerX = tileX + TILE_INSET;
  const innerY = tileY + TILE_INSET;
  context.drawImage(context.canvas, innerX, innerY, 1, INNER_SIZE, tileX, innerY, TILE_INSET, INNER_SIZE);
  context.drawImage(context.canvas, innerX + INNER_SIZE - 1, innerY, 1, INNER_SIZE,
    innerX + INNER_SIZE, innerY, TILE_INSET, INNER_SIZE);
  context.drawImage(context.canvas, tileX, innerY, TILE_SIZE, 1, tileX, tileY, TILE_SIZE, TILE_INSET);
  context.drawImage(context.canvas, tileX, innerY + INNER_SIZE - 1, TILE_SIZE, 1,
    tileX, innerY + INNER_SIZE, TILE_SIZE, TILE_INSET);
}

function createAtlasTexture(canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Combines eight independently uploaded terrain layers into three GPU atlases:
 * albedo, tangent-space normal, and packed AO/roughness/metallic (ORM).
 * Three samplers keep the shader compatible with mobile WebGL texture limits.
 */
export async function buildTerrainPbrAtlases(
  layers: TerrainTextureLayer[],
): Promise<TerrainPbrAtlases> {
  if (typeof document === "undefined") throw new Error("地形 PBR 贴图图集需要浏览器环境");
  if (layers.length !== 8) throw new Error("地形 PBR 必须配置八个材质层");

  const albedoCanvas = document.createElement("canvas");
  const normalCanvas = document.createElement("canvas");
  const ormCanvas = document.createElement("canvas");
  for (const canvas of [albedoCanvas, normalCanvas, ormCanvas]) {
    canvas.width = ATLAS_WIDTH;
    canvas.height = ATLAS_HEIGHT;
  }
  const albedoContext = albedoCanvas.getContext("2d");
  const normalContext = normalCanvas.getContext("2d");
  const ormContext = ormCanvas.getContext("2d");
  if (!albedoContext || !normalContext || !ormContext) {
    throw new Error("无法创建地形 PBR 图集画布");
  }

  const ormImage = ormContext.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  const loader = new THREE.TextureLoader();
  const temporaryTextures: THREE.Texture[] = [];
  try {
    for (let layerIndex = 0; layerIndex < 8; layerIndex++) {
      const layer = layers[layerIndex];
      const tileX = (layerIndex % 4) * TILE_SIZE;
      const tileY = Math.floor(layerIndex / 4) * TILE_SIZE;
      const innerX = tileX + TILE_INSET;
      const innerY = tileY + TILE_INSET;

      const albedoTexture = await tryLoadTexture(loader, layer.customUrl);
      const resolvedAlbedo = albedoTexture ?? createProceduralTerrainTexture(layer.preset);
      temporaryTextures.push(resolvedAlbedo);
      albedoContext.drawImage(resolvedAlbedo.image as CanvasImageSource, innerX, innerY, INNER_SIZE, INNER_SIZE);
      extendTileGutter(albedoContext, tileX, tileY);

      const normalTexture = await tryLoadTexture(loader, layer.normalUrl);
      if (normalTexture) temporaryTextures.push(normalTexture);
      normalContext.fillStyle = "rgb(128,128,255)";
      normalContext.fillRect(innerX, innerY, INNER_SIZE, INNER_SIZE);
      if (normalTexture) {
        normalContext.drawImage(normalTexture.image as CanvasImageSource, innerX, innerY, INNER_SIZE, INNER_SIZE);
      }
      extendTileGutter(normalContext, tileX, tileY);

      const roughnessTexture = await tryLoadTexture(loader, layer.roughnessUrl);
      const aoTexture = await tryLoadTexture(loader, layer.aoUrl);
      const metallicTexture = await tryLoadTexture(loader, layer.metallicUrl);
      for (const texture of [roughnessTexture, aoTexture, metallicTexture]) {
        if (texture) temporaryTextures.push(texture);
      }
      const roughness = readRedChannel(roughnessTexture, INNER_SIZE);
      const ao = readRedChannel(aoTexture, INNER_SIZE);
      const metallic = readRedChannel(metallicTexture, INNER_SIZE);
      const packed = packOrmChannelPixels(INNER_SIZE * INNER_SIZE, ao, roughness, metallic);
      for (let y = 0; y < INNER_SIZE; y++) {
        const sourceOffset = y * INNER_SIZE * 4;
        const targetOffset = ((innerY + y) * ATLAS_WIDTH + innerX) * 4;
        ormImage.data.set(packed.subarray(sourceOffset, sourceOffset + INNER_SIZE * 4), targetOffset);
      }
    }
    ormContext.putImageData(ormImage, 0, 0);
    for (let layerIndex = 0; layerIndex < 8; layerIndex++) {
      extendTileGutter(
        ormContext,
        (layerIndex % 4) * TILE_SIZE,
        Math.floor(layerIndex / 4) * TILE_SIZE,
      );
    }
    return {
      albedo: createAtlasTexture(albedoCanvas, THREE.SRGBColorSpace),
      normal: createAtlasTexture(normalCanvas, THREE.NoColorSpace),
      orm: createAtlasTexture(ormCanvas, THREE.NoColorSpace),
    };
  } finally {
    for (const texture of temporaryTextures) texture.dispose();
  }
}

export function disposeTerrainPbrAtlases(atlases: TerrainPbrAtlases | null | undefined): void {
  atlases?.albedo.dispose();
  atlases?.normal.dispose();
  atlases?.orm.dispose();
}
