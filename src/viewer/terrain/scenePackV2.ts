import type { TerrainV2Data, TerrainPoint } from "./terrainStudioV2";

export interface ScenePackOceanV2 {
  enabled: boolean;
  levelMeters: number;
  shallowColor: string;
  deepColor: string;
  waveAmplitude: number;
  waveFrequency: number;
  horizonFog: boolean;
}
export interface ScenePackLakeV2 {
  id: string; center: TerrainPoint; radiusMeters: number; elevationMeters: number; rippleStrength: number;
}
export interface ScenePackStreamV2 {
  id: string; points: TerrainPoint[]; widthMeters: number; flowSpeed: number; foamIntensity: number;
}
export interface ScenePackWaterV2 {
  /** Legacy single-ocean fields retained for existing v2 readers. */
  enabled?: boolean;
  levelY?: number;
  shallowColor?: string;
  deepColor?: string;
  ocean: ScenePackOceanV2;
  lakes: ScenePackLakeV2[];
  streams: ScenePackStreamV2[];
}
export interface ScenePackEnvironmentV2 {
  skySource: "sl-native" | "custom";
  weather: "clear" | "sunset" | "night" | "cloudy" | "light-rain" | "heavy-rain" | "snow";
  timeOfDay: number;
  fogDensity: number;
}
export interface ScenePackSceneV2 {
  version: 2;
  terrain: {
    sizeMeters: number;
    heightRangeMeters: [number, number];
    heightmap: string;
    splatmap: string;
    resolution: number;
  };
  water: "water/water.json";
  environment: ScenePackEnvironmentV2;
  assets?: Array<{ path: string; contentType: string }>;
}

export function serializeWaterV2(input: ScenePackWaterV2): string {
  const ocean = { ...input.ocean };
  const legacy = {
    enabled: ocean.enabled,
    levelY: ocean.levelMeters,
    shallowColor: ocean.shallowColor,
    deepColor: ocean.deepColor,
  };
  return JSON.stringify({ ...legacy, ocean, lakes: input.lakes, streams: input.streams }, null, 2);
}
export function serializeSceneV2(input: ScenePackSceneV2): string {
  if (input.version !== 2) throw new Error("仅支持 Scene Pack v2");
  if (input.terrain.resolution !== 256 && input.terrain.resolution !== 512) {
    throw new Error("地形分辨率必须为 256 或 512");
  }
  if (!(input.terrain.sizeMeters > 0) || input.terrain.heightRangeMeters[1] <= input.terrain.heightRangeMeters[0]) {
    throw new Error("地形尺寸或高度范围无效");
  }
  if (!Number.isFinite(input.environment.timeOfDay) || input.environment.timeOfDay < 0 || input.environment.timeOfDay > 24) {
    throw new Error("timeOfDay 必须在 0 到 24 之间");
  }
  return JSON.stringify(input, null, 2);
}
export function createSceneManifestV2(
  terrain: TerrainV2Data,
  heightRangeMeters: [number, number],
  environment: ScenePackEnvironmentV2,
): ScenePackSceneV2 {
  return {
    version: 2,
    terrain: {
      sizeMeters: terrain.sizeMeters,
      heightRangeMeters,
      heightmap: "terrain/heightmap.png",
      splatmap: "terrain/splatmap.png",
      resolution: terrain.resolution,
    },
    water: "water/water.json",
    environment,
  };
}

/** Creates browser ImageData for a grayscale 8-bit heightmap PNG. */
export function createHeightmapImageData(terrain: TerrainV2Data): ImageData {
  const image = new ImageData(terrain.resolution, terrain.resolution);
  for (let i = 0; i < terrain.heights.length; i++) {
    const value = Math.round(Math.max(0, Math.min(1, terrain.heights[i])) * 255);
    const p = i * 4;
    image.data[p] = value; image.data[p + 1] = value; image.data[p + 2] = value; image.data[p + 3] = 255;
  }
  return image;
}
/** Creates browser ImageData for RGB splatmap PNG (R=beach, G=grass, B=rock). */
export function createSplatmapImageData(terrain: TerrainV2Data): ImageData {
  const image = new ImageData(terrain.resolution, terrain.resolution);
  for (let i = 0; i < terrain.heights.length; i++) {
    const p = i * 4, w = i * 3;
    const r = terrain.splatWeights[w], g = terrain.splatWeights[w + 1], b = terrain.splatWeights[w + 2];
    const total = r + g + b || 1;
    image.data[p] = Math.round(r / total * 255);
    image.data[p + 1] = Math.round(g / total * 255);
    image.data[p + 2] = Math.round(b / total * 255);
    image.data[p + 3] = 255;
  }
  return image;
}
export async function imageDataToPng(imageData: ImageData): Promise<Blob> {
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(imageData.width, imageData.height)
      : Object.assign(document.createElement("canvas"), { width: imageData.width, height: imageData.height });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建 PNG 编码上下文");
  context.putImageData(imageData, 0, 0);
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) => (canvas as HTMLCanvasElement).toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG 编码失败")), "image/png"));
}
