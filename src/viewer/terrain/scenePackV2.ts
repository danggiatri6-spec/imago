import type { TerrainV2Data, TerrainPoint } from "./terrainStudioV2";
import type { MeshSceneAction, MeshSceneRole } from "./meshSceneClassifier";
import type { TerrainElevationRanges, TerrainTexturePresetId } from "./terrainTextures";

export interface ScenePackSourceTransformV2 {
  scale: number;
  centerX: number;
  centerZ: number;
}

/** Maps original source-GLB XZ coordinates into the fitted editor workspace. */
export function sourceToEditorXZ(point: { x: number; z: number }, transform: ScenePackSourceTransformV2): { x: number; z: number } {
  return { x: (point.x - transform.centerX) * transform.scale, z: (point.z - transform.centerZ) * transform.scale };
}

/** Reverses sourceToEditorXZ before serializing a pack that retains the original GLB. */
export function editorToSourceXZ(point: { x: number; z: number }, transform: ScenePackSourceTransformV2): { x: number; z: number } {
  if (!Number.isFinite(transform.scale) || transform.scale <= 0) throw new Error("场景坐标缩放无效");
  return { x: point.x / transform.scale + transform.centerX, z: point.z / transform.scale + transform.centerZ };
}

export interface ScenePackTerrainFootprintV2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function transformTerrainFootprint(
  footprint: ScenePackTerrainFootprintV2,
  transformPoint: (point: { x: number; z: number }) => { x: number; z: number },
): ScenePackTerrainFootprintV2 {
  const values = [footprint.minX, footprint.maxX, footprint.minZ, footprint.maxZ];
  if (!values.every(Number.isFinite) || footprint.maxX <= footprint.minX || footprint.maxZ <= footprint.minZ) {
    throw new Error("地形覆盖范围无效");
  }
  const corners = [
    transformPoint({ x: footprint.minX, z: footprint.minZ }),
    transformPoint({ x: footprint.minX, z: footprint.maxZ }),
    transformPoint({ x: footprint.maxX, z: footprint.minZ }),
    transformPoint({ x: footprint.maxX, z: footprint.maxZ }),
  ];
  return {
    minX: Math.min(...corners.map((point) => point.x)),
    maxX: Math.max(...corners.map((point) => point.x)),
    minZ: Math.min(...corners.map((point) => point.z)),
    maxZ: Math.max(...corners.map((point) => point.z)),
  };
}

/** Transforms the authored rectangle from source GLB coordinates into the fitted editor frame. */
export function sourceToEditorTerrainFootprint(
  footprint: ScenePackTerrainFootprintV2,
  transform: ScenePackSourceTransformV2,
): ScenePackTerrainFootprintV2 {
  if (!Number.isFinite(transform.scale) || transform.scale <= 0) throw new Error("场景坐标缩放无效");
  return transformTerrainFootprint(footprint, (point) => sourceToEditorXZ(point, transform));
}

/** Transforms the authored rectangle back to source GLB coordinates for Scene Pack export. */
export function editorToSourceTerrainFootprint(
  footprint: ScenePackTerrainFootprintV2,
  transform: ScenePackSourceTransformV2,
): ScenePackTerrainFootprintV2 {
  return transformTerrainFootprint(footprint, (point) => editorToSourceXZ(point, transform));
}

export function transformSceneLengthToEditor(value: number, transform: ScenePackSourceTransformV2): number {
  return value * transform.scale;
}

export function transformSceneLengthToSource(value: number, transform: ScenePackSourceTransformV2): number {
  if (!Number.isFinite(transform.scale) || transform.scale <= 0) throw new Error("场景坐标缩放无效");
  return value / transform.scale;
}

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
  /** Optional freeform shoreline polygon in scene-root local X/Z meters. */
  boundaryPoints?: TerrainPoint[];
  /** Optional v2 extensions; older packs use radiusMeters for both axes. */
  radiusX?: number; radiusZ?: number; shallowColor?: string; deepColor?: string; opacity?: number;
}
export interface ScenePackStreamPointV2 extends TerrainPoint { y?: number }
export interface ScenePackStreamV2 {
  id: string; points: ScenePackStreamPointV2[]; widthMeters: number; flowSpeed: number; foamIntensity: number;
  shallowColor?: string; foamColor?: string; reverseFlow?: boolean;
}
export interface ScenePackWaterfallV2 {
  id: string; name: string; sourceStreamId?: string;
  topX: number; topY: number; topZ: number; bottomX: number; bottomY: number; bottomZ: number;
  widthMeters: number; dropHeightMeters: number; slopeDeg: number; flowSpeed: number;
  mistEnabled: boolean; autoDetected: boolean;
}

/** Canonical Viewer-side query representation; horizontal X/Y, elevation Z. */
export interface ScenePackRuntimeWaterBodyV1 {
  id: string;
  type: "ocean" | "lake" | "pool" | "stream";
  priority: number;
  version: number;
  surfaceElevationZ: number;
  boundary:
    | { kind: "global" }
    | { kind: "ellipse"; centerX: number; centerY: number; radiusX: number; radiusY: number }
    | { kind: "river-spline"; points: Array<{
        x: number; y: number; surfaceElevationZ: number; widthMeters: number; flowSpeedMps: number;
      }> };
}
export interface ScenePackRuntimeWaterfallV1 {
  id: string;
  sourceStreamId?: string;
  top: { x: number; y: number; z: number };
  bottom: { x: number; y: number; z: number };
  widthMeters: number;
  dropHeightMeters: number;
  flowSpeedMps: number;
  mistEnabled: boolean;
}
export interface ScenePackWaterRuntimeV1 {
  schemaVersion: 1;
  coordinateSystem: "inrealm_z_up";
  bodies: ScenePackRuntimeWaterBodyV1[];
  waterfalls: ScenePackRuntimeWaterfallV1[];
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
  /** Optional extensions keep older Scene Pack v2 archives readable. */
  waterfalls?: ScenePackWaterfallV2[];
  waterfallSlopeThresholdDeg?: number;
  waterfallMinDropMeters?: number;
}
export interface ScenePackEnvironmentV2 {
  skySource: "sl-native" | "custom";
  weather: "clear" | "sunset" | "night" | "cloudy" | "light-rain" | "heavy-rain" | "snow";
  timeOfDay: number;
  fogDensity: number;
}
export interface ScenePackAssetDescriptor { path: string; contentType: string; }
export interface ScenePackAssetInput extends ScenePackAssetDescriptor { data: Blob | Uint8Array | string; }
export interface ScenePackSceneObjectV2 {
  nodePath: number[];
  name: string;
  role: MeshSceneRole;
  action: MeshSceneAction;
  triangleCount: number;
  materialNames: string[];
  boundsMeters: { x: number; y: number; z: number };
  /** True only when this GLB mesh was successfully converted into editable water data. */
  waterExtracted?: boolean;
}

export interface ScenePackTerrainMaterialLayerV2 {
  index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  name: string;
  preset: TerrainTexturePresetId;
  tileScale: number;
  albedo?: string;
  normal?: string;
  roughness?: string;
  ao?: string;
  metallic?: string;
}

export interface ScenePackSceneV2 {
  version: 2;
  terrain: {
    sizeMeters: number;
    /** X/Z center in the original source-GLB world frame; absent in legacy v2 packs (defaults to 0,0). */
    centerMeters?: { x: number; z: number };
    /** Exact source coverage; square heightmap padding must not be treated as converted terrain. */
    footprintMeters?: { minX: number; maxX: number; minZ: number; maxZ: number };
    heightRangeMeters: [number, number];
    heightmap: string;
    splatmap: string;
    resolution: number;
    heightmapFloat32?: string;
    materialLayers?: ScenePackTerrainMaterialLayerV2[];
    elevationRanges?: TerrainElevationRanges;
  };
  water: "water/water.json";
  environment: ScenePackEnvironmentV2;
  assets?: Array<{ path: string; contentType: string }>;
  sceneObjects?: ScenePackSceneObjectV2[];
}

export function createScenePackWaterRuntimeV1(input: ScenePackWaterV2): ScenePackWaterRuntimeV1 {
  if (!Number.isFinite(input.ocean.levelMeters)) {
    throw new Error("Scene Pack 海平面高度无效");
  }
  const bodies: ScenePackRuntimeWaterBodyV1[] = [];
  if (input.ocean.enabled) {
    bodies.push({
      id: "ocean-global",
      type: "ocean",
      priority: 0,
      version: 1,
      surfaceElevationZ: input.ocean.levelMeters,
      boundary: { kind: "global" },
    });
  }
  for (const lake of input.lakes) {
    const radiusX = lake.radiusX ?? lake.radiusMeters;
    const radiusY = lake.radiusZ ?? lake.radiusMeters;
    if (!lake.id.trim() || lake.id.length > 96 || ![lake.center.x, lake.center.z, radiusX, radiusY, lake.elevationMeters].every(Number.isFinite) ||
        radiusX <= 0 || radiusY <= 0) {
      throw new Error("Scene Pack 湖泊水体数据无效");
    }
    bodies.push({
      id: lake.id,
      type: "lake",
      priority: 10,
      version: 1,
      surfaceElevationZ: lake.elevationMeters,
      boundary: {
        kind: "ellipse",
        centerX: lake.center.x,
        centerY: -lake.center.z,
        radiusX,
        radiusY,
      },
    });
  }
  for (const stream of input.streams) {
    if (!stream.id.trim() || stream.id.length > 96 || stream.points.length < 2 || stream.points.length > 8192 ||
        !Number.isFinite(stream.widthMeters) || stream.widthMeters <= 0 ||
        !Number.isFinite(stream.flowSpeed) || stream.flowSpeed < 0) {
      throw new Error("Scene Pack 溪流水体数据无效");
    }
    const sourcePoints = stream.reverseFlow ? [...stream.points].reverse() : stream.points;
    const points = sourcePoints.map((point) => ({
      x: point.x,
      y: -point.z,
      surfaceElevationZ: point.y ?? input.ocean.levelMeters,
      widthMeters: stream.widthMeters,
      flowSpeedMps: stream.flowSpeed,
    }));
    if (points.some((point) => ![point.x, point.y, point.surfaceElevationZ].every(Number.isFinite)) ||
        points.slice(1).every((point, index) =>
          Math.hypot(point.x - points[index]!.x, point.y - points[index]!.y) <= 1e-6)) {
      throw new Error("Scene Pack 溪流控制点无效或全部重合");
    }
    bodies.push({
      id: stream.id,
      type: "stream",
      priority: 20,
      version: 1,
      surfaceElevationZ: points[0]!.surfaceElevationZ,
      boundary: { kind: "river-spline", points },
    });
  }
  const waterfalls = (input.waterfalls ?? []).map((waterfall) => {
    const values = [
      waterfall.topX, waterfall.topY, waterfall.topZ,
      waterfall.bottomX, waterfall.bottomY, waterfall.bottomZ,
      waterfall.widthMeters, waterfall.dropHeightMeters, waterfall.flowSpeed,
    ];
    const horizontalLength = Math.hypot(
      waterfall.bottomX - waterfall.topX,
      waterfall.bottomZ - waterfall.topZ,
    );
    if (!waterfall.id.trim() || waterfall.id.length > 96 ||
        !values.every(Number.isFinite) || waterfall.widthMeters <= 0 ||
        waterfall.dropHeightMeters <= 0 || waterfall.flowSpeed < 0 ||
        waterfall.topY <= waterfall.bottomY || horizontalLength > Math.max(0.25, waterfall.widthMeters * 2)) {
      throw new Error("Scene Pack 瀑布幕布数据无效");
    }
    return {
      id: waterfall.id,
      ...(waterfall.sourceStreamId ? { sourceStreamId: waterfall.sourceStreamId } : {}),
      top: { x: waterfall.topX, y: -waterfall.topZ, z: waterfall.topY },
      bottom: { x: waterfall.bottomX, y: -waterfall.bottomZ, z: waterfall.bottomY },
      widthMeters: waterfall.widthMeters,
      dropHeightMeters: waterfall.dropHeightMeters,
      flowSpeedMps: waterfall.flowSpeed,
      mistEnabled: waterfall.mistEnabled,
    };
  });
  if (bodies.length + waterfalls.length > 1024) throw new Error("Scene Pack 水体数量超过 1024 个限制");
  const ids = new Set<string>();
  for (const body of bodies) {
    if (!body.id.trim() || ids.has(body.id)) {
      throw new Error(`Scene Pack 水体 ID 为空或重复：${body.id}`);
    }
    ids.add(body.id);
  }
  for (const waterfall of waterfalls) {
    if (!waterfall.id.trim() || ids.has(waterfall.id)) {
      throw new Error(`Scene Pack 水体 ID 为空或重复：${waterfall.id}`);
    }
    ids.add(waterfall.id);
  }
  return { schemaVersion: 1, coordinateSystem: "inrealm_z_up", bodies, waterfalls };
}

export function serializeWaterV2(input: ScenePackWaterV2): string {
  const ocean = { ...input.ocean };
  const legacy = {
    enabled: ocean.enabled,
    levelY: ocean.levelMeters,
    shallowColor: ocean.shallowColor,
    deepColor: ocean.deepColor,
  };
  const runtime = createScenePackWaterRuntimeV1(input);
  return JSON.stringify({
    ...legacy, ocean, lakes: input.lakes, streams: input.streams, runtime,
    ...(input.waterfalls ? { waterfalls: input.waterfalls } : {}),
    ...(input.waterfallSlopeThresholdDeg !== undefined ? { waterfallSlopeThresholdDeg: input.waterfallSlopeThresholdDeg } : {}),
    ...(input.waterfallMinDropMeters !== undefined ? { waterfallMinDropMeters: input.waterfallMinDropMeters } : {}),
  }, null, 2);
}
export function serializeSceneV2(input: ScenePackSceneV2): string {
  if (input.version !== 2) throw new Error("仅支持 Scene Pack v2");
  if (!Number.isInteger(input.terrain.resolution) || input.terrain.resolution < 256 || input.terrain.resolution > 2048) {
    throw new Error("地形分辨率必须在 256–2048 之间");
  }
  const terrainCenter = input.terrain.centerMeters ?? { x: 0, z: 0 };
  const footprint = input.terrain.footprintMeters;
  const footprintFitsTerrainFrame = !footprint || (
    footprint.minX >= terrainCenter.x - input.terrain.sizeMeters * 0.5 - 1e-6 &&
    footprint.maxX <= terrainCenter.x + input.terrain.sizeMeters * 0.5 + 1e-6 &&
    footprint.minZ >= terrainCenter.z - input.terrain.sizeMeters * 0.5 - 1e-6 &&
    footprint.maxZ <= terrainCenter.z + input.terrain.sizeMeters * 0.5 + 1e-6
  );
  if (!Number.isFinite(input.terrain.sizeMeters) || !(input.terrain.sizeMeters > 0) ||
      !input.terrain.heightRangeMeters.every(Number.isFinite) ||
      input.terrain.heightRangeMeters[1] <= input.terrain.heightRangeMeters[0] ||
      !Number.isFinite(terrainCenter.x) || !Number.isFinite(terrainCenter.z) ||
      (footprint !== undefined &&
        (![footprint.minX, footprint.maxX, footprint.minZ, footprint.maxZ].every(Number.isFinite) === false ||
          footprint.maxX <= footprint.minX || footprint.maxZ <= footprint.minZ || !footprintFitsTerrainFrame))) {
    throw new Error("地形尺寸或高度范围无效");
  }
  if (input.terrain.elevationRanges !== undefined) {
    const ranges = input.terrain.elevationRanges;
    const boundaries = [
      ranges.level1To2, ranges.level2To3, ranges.level3To4, ranges.level4To5,
      ranges.level5To6, ranges.level6To7, ranges.level7To8,
    ];
    if (boundaries.some((value) => !Number.isFinite(value)) ||
        boundaries.some((value, index) => index > 0 && value <= boundaries[index - 1]) ||
        !Number.isFinite(ranges.blendWidth) || ranges.blendWidth < 0.01 || ranges.blendWidth > 3) {
      throw new Error("Scene Pack 地形高度层阈值无效");
    }
  }
  if (input.terrain.materialLayers !== undefined) {
    if (input.terrain.materialLayers.length !== 4 && input.terrain.materialLayers.length !== 8) throw new Error("Scene Pack 地形材质层数量必须为 4（旧版）或 8（当前版）");
    const indices = new Set<number>();
    const allowedPresets: TerrainTexturePresetId[] = ["sand", "grass", "rock", "snow", "moss", "sakura", "basalt", "cobble"];
    for (const layer of input.terrain.materialLayers) {
      if (!Number.isInteger(layer.index) || layer.index < 0 || layer.index > 7 || (input.terrain.materialLayers.length === 4 && layer.index > 3) || indices.has(layer.index) ||
          !layer.name.trim() || !allowedPresets.includes(layer.preset) ||
          !Number.isFinite(layer.tileScale) || layer.tileScale <= 0) {
        throw new Error("Scene Pack 地形材质层参数无效");
      }
      indices.add(layer.index);
    }
  }
  if (input.terrain.materialLayers !== undefined) {
    const assetPaths = new Set((input.assets ?? []).map((asset) => asset.path));
    for (const layer of input.terrain.materialLayers) {
      for (const key of ["albedo", "normal", "roughness", "ao", "metallic"] as const) {
        const path = layer[key];
        if (path !== undefined && (!path.startsWith("assets/") || !assetPaths.has(path))) {
          throw new Error("Scene Pack PBR 材质贴图引用不存在或路径无效");
        }
      }
    }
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
  assets: ScenePackAssetDescriptor[] = [],
  sceneObjects: ScenePackSceneObjectV2[] = [],
  materialLayers: ScenePackTerrainMaterialLayerV2[] = [],
  elevationRanges?: TerrainElevationRanges,
): ScenePackSceneV2 {
  return {
    version: 2,
    terrain: {
      sizeMeters: terrain.sizeMeters,
      ...(terrain.centerMeters ? { centerMeters: { ...terrain.centerMeters } } : {}),
      ...(terrain.footprintMeters ? { footprintMeters: { ...terrain.footprintMeters } } : {}),
      heightRangeMeters,
      heightmap: "terrain/heightmap.png",
      splatmap: "terrain/splatmap.png",
      resolution: terrain.resolution,
      heightmapFloat32: "terrain/heightmap.f32",
      ...(materialLayers.length ? { materialLayers } : {}),
      ...(elevationRanges ? { elevationRanges } : {}),
    },
    water: "water/water.json",
    environment,
    ...(assets.length ? { assets } : {}),
    ...(sceneObjects.length ? { sceneObjects } : {}),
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


interface StoredZipFile { path: string; data: Blob | Uint8Array | string }
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}
/** Builds a standards-compliant ZIP archive using STORE (no compression), with no ZIP dependency. */
export async function createStoredZip(files: StoredZipFile[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path.replace(/^\/+/, ""));
    const data = typeof file.data === "string" ? encoder.encode(file.data)
      : file.data instanceof Blob ? new Uint8Array(await file.data.arrayBuffer()) : file.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    locals.push(local, data);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
    central.set(name, 46); centrals.push(central);
    offset += local.length + data.length;
  }
  const centralDirectory = concatBytes(centrals);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDirectory.length, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
  const zipBytes = concatBytes([...locals, centralDirectory, end]);
  return new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" });
}

function writeU32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 255; target[offset + 1] = (value >>> 16) & 255;
  target[offset + 2] = (value >>> 8) & 255; target[offset + 3] = value & 255;
}
function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (const byte of bytes) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const name = new TextEncoder().encode(type);
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length); chunk.set(name, 4); chunk.set(data, 8);
  const checksumInput = new Uint8Array(name.length + data.length);
  checksumInput.set(name); checksumInput.set(data, name.length);
  writeU32BE(chunk, 8 + data.length, crc32(checksumInput));
  return chunk;
}
/** Zlib stream containing valid uncompressed DEFLATE blocks; avoids native dependencies. */
function zlibStore(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let offset = 0; offset < bytes.length;) {
    const length = Math.min(65535, bytes.length - offset);
    const final = offset + length >= bytes.length;
    const block = new Uint8Array(5 + length);
    block[0] = final ? 1 : 0;
    block[1] = length & 255; block[2] = (length >>> 8) & 255;
    const inverse = (~length) & 0xffff;
    block[3] = inverse & 255; block[4] = (inverse >>> 8) & 255;
    block.set(bytes.subarray(offset, offset + length), 5);
    parts.push(block); offset += length;
  }
  const checksum = new Uint8Array(4);
  writeU32BE(checksum, 0, adler32(bytes)); parts.push(checksum);
  return concatBytes(parts);
}
function encodePng(width: number, height: number, colorType: 0 | 2, pixels: Uint8Array): Blob {
  const channels = colorType === 0 ? 1 : 3;
  if (pixels.length !== width * height * channels) throw new Error("PNG 像素数据尺寸不匹配");
  const scanlines = new Uint8Array(height * (width * channels + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * channels + 1);
    scanlines[row] = 0;
    scanlines.set(pixels.subarray(y * width * channels, (y + 1) * width * channels), row + 1);
  }
  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width); writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; ihdr[9] = colorType; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const pngBytes = concatBytes([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", zlibStore(scanlines)), pngChunk("IEND", new Uint8Array())]);
  return new Blob([pngBytes as unknown as BlobPart], { type: "image/png" });
}
export function encodeHeightmapFloat32(terrain: TerrainV2Data): Blob {
  const bytes = new Uint8Array(terrain.heights.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < terrain.heights.length; i++) view.setFloat32(i * 4, terrain.heights[i], true);
  return new Blob([bytes], { type: "application/octet-stream" });
}
export function encodeHeightmapPng(terrain: TerrainV2Data): Blob {
  const pixels = Uint8Array.from(terrain.heights, (value) => Math.round(Math.max(0, Math.min(1, value)) * 255));
  return encodePng(terrain.resolution, terrain.resolution, 0, pixels);
}
export function encodeSplatmapPng(terrain: TerrainV2Data): Blob {
  const pixels = new Uint8Array(terrain.heights.length * 3);
  for (let i = 0; i < terrain.heights.length; i++) {
    const w = i * 3, total = terrain.splatWeights[w] + terrain.splatWeights[w + 1] + terrain.splatWeights[w + 2] || 1;
    pixels[w] = Math.round(terrain.splatWeights[w] / total * 255);
    pixels[w + 1] = Math.round(terrain.splatWeights[w + 1] / total * 255);
    pixels[w + 2] = Math.round(terrain.splatWeights[w + 2] / total * 255);
  }
  return encodePng(terrain.resolution, terrain.resolution, 2, pixels);
}

export async function createScenePackV2Archive(
  terrain: TerrainV2Data,
  scene: ScenePackSceneV2,
  waterJson: string,
  assets: ScenePackAssetInput[] = [],
): Promise<Blob> {
  const expectedSamples = terrain.resolution * terrain.resolution;
  if (!Number.isInteger(terrain.resolution) || terrain.resolution < 2 ||
      terrain.heights.length !== expectedSamples || terrain.splatWeights.length !== expectedSamples * 3) {
    throw new Error("Scene Pack 地形采样数据与分辨率不匹配");
  }
  if (scene.version !== 2 || scene.terrain.resolution !== terrain.resolution ||
      Math.abs(scene.terrain.sizeMeters - terrain.sizeMeters) > 0.001 ||
      (scene.terrain.centerMeters?.x ?? 0) !== (terrain.centerMeters?.x ?? 0) ||
      (scene.terrain.centerMeters?.z ?? 0) !== (terrain.centerMeters?.z ?? 0)) {
    throw new Error("Scene Pack 清单与地形分辨率或尺寸不一致");
  }
  for (let i = 0; i < terrain.heights.length; i++) {
    if (!Number.isFinite(terrain.heights[i]) || terrain.heights[i] < 0 || terrain.heights[i] > 1) {
      throw new Error("Scene Pack 高度样本必须是 [0,1] 范围内的有限数值");
    }
    const offset = i * 3;
    const r = terrain.splatWeights[offset];
    const g = terrain.splatWeights[offset + 1];
    const b = terrain.splatWeights[offset + 2];
    if (![r, g, b].every(Number.isFinite) || r < 0 || g < 0 || b < 0 || r + g + b <= 1e-8) {
      throw new Error("Scene Pack 材质权重样本无效");
    }
  }
  const heightmap = encodeHeightmapPng(terrain);
  const splatmap = encodeSplatmapPng(terrain);
  const declaredAssets = new Map<string, string>();
  for (const asset of scene.assets ?? []) {
    if (!asset.path.startsWith("assets/") || asset.path.includes("\\") ||
        asset.path.endsWith("/") || asset.path.split("/").some((part) => !part || part === "." || part === "..") ||
        !asset.contentType.trim() || declaredAssets.has(asset.path)) {
      throw new Error("Scene Pack 资源清单无效或包含重复路径");
    }
    declaredAssets.set(asset.path, asset.contentType);
  }
  const suppliedAssets = new Map<string, string>();
  for (const asset of assets) {
    if (!asset.path.startsWith("assets/") || asset.path.includes("\\") ||
        asset.path.endsWith("/") || asset.path.split("/").some((part) => !part || part === "." || part === "..") ||
        !asset.contentType.trim()) {
      throw new Error("Scene Pack 资源路径必须安全地位于 assets/ 目录");
    }
    if (suppliedAssets.has(asset.path)) throw new Error(`Scene Pack 资源路径重复：${asset.path}`);
    suppliedAssets.set(asset.path, asset.contentType);
  }
  if (declaredAssets.size !== suppliedAssets.size ||
      [...declaredAssets].some(([path, contentType]) => suppliedAssets.get(path) !== contentType)) {
    throw new Error("scene.json 中声明的资源与归档内资源不一致");
  }
  return createStoredZip([
    { path: "terrain/heightmap.png", data: heightmap },
    { path: "terrain/heightmap.f32", data: encodeHeightmapFloat32(terrain) },
    { path: "terrain/splatmap.png", data: splatmap },
    { path: "water/water.json", data: waterJson },
    { path: "scene.json", data: serializeSceneV2(scene) },
    ...assets.map(({ path, data }) => ({ path, data })),
  ]);
}
