import type { ScenePackSceneObjectV2, ScenePackSceneV2 } from "./scenePackV2";

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 10_000;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const UTF8 = new TextDecoder("utf-8", { fatal: true });

export interface LoadedScenePackV2 {
  scene: ScenePackSceneV2;
  water: Record<string, unknown>;
  files: Map<string, Blob>;
  sourceSceneAssets: Array<{ path: string; contentType: string; blob: Blob }>;
}

interface CentralEntry {
  path: string;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

function readU16(view: DataView, offset: number): number {
  if (offset + 2 > view.byteLength) throw new Error("Scene Pack ZIP 结构损坏");
  return view.getUint16(offset, true);
}
function readU32(view: DataView, offset: number): number {
  if (offset + 4 > view.byteLength) throw new Error("Scene Pack ZIP 结构损坏");
  return view.getUint32(offset, true);
}
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function normalizeArchivePath(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized) ||
      normalized.split("/").some((part) => part === ".." || part === ".")) {
    throw new Error(`Scene Pack 包含不安全的资源路径：${path}`);
  }
  return normalized;
}
function findEocd(view: DataView): number {
  const min = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let offset = view.byteLength - 22; offset >= min; offset--) {
    if (readU32(view, offset) === EOCD_SIGNATURE) {
      const commentLength = readU16(view, offset + 20);
      if (offset + 22 + commentLength === view.byteLength) return offset;
    }
  }
  throw new Error("不是有效的 Scene Pack ZIP 文件（缺少目录结束标记）");
}
function readCentralDirectory(bytes: Uint8Array): CentralEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(view);
  const disk = readU16(view, eocd + 4);
  const centralDisk = readU16(view, eocd + 6);
  const diskEntries = readU16(view, eocd + 8);
  const totalEntries = readU16(view, eocd + 10);
  const centralSize = readU32(view, eocd + 12);
  const centralOffset = readU32(view, eocd + 16);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries) {
    throw new Error("不支持分卷 ZIP Scene Pack");
  }
  if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error("暂不支持 ZIP64 Scene Pack");
  }
  if (centralOffset + centralSize > eocd) throw new Error("Scene Pack ZIP 中央目录越界");

  if (totalEntries > MAX_ARCHIVE_ENTRIES) throw new Error("Scene Pack 文件数量超过 10000 个限制");
  const entries: CentralEntry[] = [];
  const seen = new Set<string>();
  let totalUncompressedSize = 0;
  let offset = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (readU32(view, offset) !== CENTRAL_SIGNATURE) throw new Error("Scene Pack ZIP 中央目录损坏");
    const flags = readU16(view, offset + 8);
    const method = readU16(view, offset + 10);
    const crc = readU32(view, offset + 16);
    const compressedSize = readU32(view, offset + 20);
    const uncompressedSize = readU32(view, offset + 24);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    const localOffset = readU32(view, offset + 42);
    const nameStart = offset + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > view.byteLength) throw new Error("Scene Pack ZIP 文件名或扩展字段越界");
    if ((flags & 1) !== 0) throw new Error("不支持加密的 Scene Pack ZIP");
    if (method !== 0 && method !== 8) throw new Error(`不支持 ZIP 压缩方式：${method}`);
    if (uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) {
      throw new Error("Scene Pack 单个资源超过 256 MB 限制");
    }
    totalUncompressedSize += uncompressedSize;
    if (totalUncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("Scene Pack 解压后总资源超过 512 MB 限制");
    }
    const path = normalizeArchivePath(UTF8.decode(bytes.subarray(nameStart, nameStart + nameLength)));
    if (path.endsWith("/")) { offset = next; continue; }
    if (seen.has(path)) throw new Error(`Scene Pack 存在重复资源路径：${path}`);
    seen.add(path);
    entries.push({ path, method, crc, compressedSize, uncompressedSize, localOffset });
    offset = next;
  }
  if (offset !== centralOffset + centralSize) throw new Error("Scene Pack ZIP 中央目录长度不匹配");
  return entries;
}
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("当前浏览器不支持 ZIP Deflate 解压");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function extractEntry(bytes: Uint8Array, entry: CentralEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localOffset;
  if (readU32(view, offset) !== 0x04034b50) throw new Error(`资源头损坏：${entry.path}`);
  const flags = readU16(view, offset + 6);
  const method = readU16(view, offset + 8);
  const nameLength = readU16(view, offset + 26);
  const extraLength = readU16(view, offset + 28);
  if ((flags & 1) !== 0 || method !== entry.method) throw new Error(`资源压缩标记不一致：${entry.path}`);
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.byteLength) throw new Error(`资源数据越界：${entry.path}`);
  const compressed = bytes.subarray(dataStart, dataEnd);
  const result = entry.method === 0 ? new Uint8Array(compressed) : await inflateRaw(compressed);
  if (result.byteLength !== entry.uncompressedSize || crc32(result) !== entry.crc) {
    throw new Error(`资源校验失败（长度或 CRC32 不匹配）：${entry.path}`);
  }
  return result;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateSceneManifest(value: unknown): ScenePackSceneV2 {
  if (!isRecord(value) || value.version !== 2 || !isRecord(value.terrain) ||
      !isRecord(value.environment) || value.water !== "water/water.json") {
    throw new Error("Scene Pack scene.json 格式无效或版本不受支持");
  }
  const terrain = value.terrain;
  const range = terrain.heightRangeMeters;
  if (!Number.isFinite(terrain.sizeMeters) || Number(terrain.sizeMeters) <= 0 ||
      (terrain.centerMeters !== undefined && (!isRecord(terrain.centerMeters) ||
        !finiteNumber(terrain.centerMeters.x) || !finiteNumber(terrain.centerMeters.z))) ||
      (terrain.footprintMeters !== undefined && (!isRecord(terrain.footprintMeters) ||
        !finiteNumber(terrain.footprintMeters.minX) || !finiteNumber(terrain.footprintMeters.maxX) ||
        !finiteNumber(terrain.footprintMeters.minZ) || !finiteNumber(terrain.footprintMeters.maxZ) ||
        Number(terrain.footprintMeters.maxX) <= Number(terrain.footprintMeters.minX) ||
        Number(terrain.footprintMeters.maxZ) <= Number(terrain.footprintMeters.minZ))) ||
      !Array.isArray(range) || range.length !== 2 ||
      !range.every((v) => typeof v === "number" && Number.isFinite(v)) ||
      Number(range[1]) <= Number(range[0]) ||
      (!Number.isInteger(terrain.resolution) || Number(terrain.resolution) < 256 || Number(terrain.resolution) > 2048) ||
      terrain.heightmap !== "terrain/heightmap.png" || terrain.splatmap !== "terrain/splatmap.png" || (terrain.heightmapFloat32 !== undefined && terrain.heightmapFloat32 !== "terrain/heightmap.f32")) {
    throw new Error("Scene Pack 地形清单无效");
  }
  const environment = value.environment;
  if (!["sl-native", "custom"].includes(String(environment.skySource)) ||
      !["clear", "sunset", "night", "cloudy", "light-rain", "heavy-rain", "snow"].includes(String(environment.weather)) ||
      !Number.isFinite(environment.timeOfDay) || Number(environment.timeOfDay) < 0 ||
      Number(environment.timeOfDay) > 24 || !Number.isFinite(environment.fogDensity)) {
    throw new Error("Scene Pack 环境清单无效");
  }
  if (value.assets !== undefined) {
    if (!Array.isArray(value.assets)) throw new Error("Scene Pack 资源清单无效");
    const assetPaths = new Set<string>();
    for (const asset of value.assets) {
      if (!isRecord(asset) || typeof asset.path !== "string" || typeof asset.contentType !== "string" ||
          !asset.contentType.trim()) throw new Error("Scene Pack 资源清单无效");
      const safePath = normalizeArchivePath(asset.path);
      if (safePath !== asset.path || !safePath.startsWith("assets/") || safePath.endsWith("/") ||
          assetPaths.has(safePath)) throw new Error("Scene Pack 资源清单无效或包含重复路径");
      assetPaths.add(safePath);
    }
  }
  if (value.terrain.elevationRanges !== undefined) {
    const ranges = value.terrain.elevationRanges;
    if (!isRecord(ranges)) throw new Error("Scene Pack 地形高度层阈值无效");
    const boundaries = [
      ranges.level1To2, ranges.level2To3, ranges.level3To4, ranges.level4To5,
      ranges.level5To6, ranges.level6To7, ranges.level7To8,
    ];
    if (boundaries.some((value) => !finiteNumber(value)) ||
        boundaries.some((value, index) => index > 0 && Number(value) <= Number(boundaries[index - 1])) ||
        !finiteNumber(ranges.blendWidth) || ranges.blendWidth < 0.01 || ranges.blendWidth > 3) {
      throw new Error("Scene Pack 地形高度层阈值无效");
    }
  }
  if (value.terrain.materialLayers !== undefined) {
    const layers = value.terrain.materialLayers;
    if (!Array.isArray(layers) || (layers.length !== 4 && layers.length !== 8)) {
      throw new Error("Scene Pack 地形材质层清单无效");
    }
    const allowedPresets = ["sand", "grass", "rock", "snow", "moss", "sakura", "basalt", "cobble"];
    const assetPaths = new Set(
      Array.isArray(value.assets)
        ? value.assets.filter(isRecord).map((asset) => asset.path).filter((path): path is string => typeof path === "string")
        : [],
    );
    const indices = new Set<number>();
    for (const layer of layers) {
      if (!isRecord(layer) || !Number.isInteger(layer.index) || Number(layer.index) < 0 ||
          Number(layer.index) > 7 || (layers.length === 4 && Number(layer.index) > 3) || indices.has(Number(layer.index)) ||
          typeof layer.name !== "string" || !layer.name.trim() ||
          typeof layer.preset !== "string" || !allowedPresets.includes(layer.preset) ||
          !finiteNumber(layer.tileScale) || layer.tileScale <= 0) {
        throw new Error("Scene Pack 地形材质层参数无效");
      }
      indices.add(Number(layer.index));
      for (const key of ["albedo", "normal", "roughness", "ao", "metallic"] as const) {
        const assetPath = layer[key];
        if (assetPath !== undefined &&
            (typeof assetPath !== "string" || !assetPath.startsWith("assets/") || !assetPaths.has(assetPath))) {
          throw new Error("Scene Pack PBR 材质贴图引用不存在或路径无效");
        }
      }
    }
  }
  if (value.sceneObjects !== undefined) {
    if (!Array.isArray(value.sceneObjects)) throw new Error("Scene Pack 对象分类清单无效");
    const nodePaths = new Set<string>();
    for (const item of value.sceneObjects) {
      if (!isRecord(item) || !Array.isArray(item.nodePath) ||
          !item.nodePath.every((part) => Number.isInteger(part) && Number(part) >= 0) ||
          typeof item.name !== "string" || !item.name.trim() ||
          !["terrain", "vegetation", "water", "building", "rock", "review"].includes(String(item.role)) ||
          !["bake-terrain", "keep-object", "extract-water", "ignore-heightmap", "review"].includes(String(item.action)) ||
          !Number.isInteger(item.triangleCount) || Number(item.triangleCount) < 0 ||
          !Array.isArray(item.materialNames) || !item.materialNames.every((name) => typeof name === "string") ||
          !isRecord(item.boundsMeters) ||
          ![item.boundsMeters.x, item.boundsMeters.y, item.boundsMeters.z].every((size) => finiteNumber(size) && size >= 0) ||
          (item.waterExtracted !== undefined && typeof item.waterExtracted !== "boolean") ||
          (item.waterExtracted === true && item.action !== "extract-water")) {
        throw new Error("Scene Pack 对象分类清单无效");
      }
      const key = item.nodePath.join("/");
      if (nodePaths.has(key)) throw new Error("Scene Pack 对象分类清单包含重复网格路径");
      nodePaths.add(key);
    }
  }
  return value as unknown as ScenePackSceneV2;
}

/**
 * Reads Imago's ZIP-based Scene Pack v2. Both STORE (our exporter) and
 * standard Deflate entries are supported. Files are returned as Blobs so GLB
 * assets can be handed directly to GLTFLoader without copying through text.
 */
function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}
function validateScenePackWater(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || !Array.isArray(value.lakes) || !Array.isArray(value.streams)) {
    throw new Error("Scene Pack water.json 格式无效");
  }

  // Older v2 archives stored ocean settings only as flat fields. Normalize
  // them to the nested representation while preserving the original fields.
  const rawOcean = isRecord(value.ocean) ? {
    enabled: value.ocean.enabled,
    levelMeters: value.ocean.levelMeters,
    shallowColor: value.ocean.shallowColor,
    deepColor: value.ocean.deepColor,
    waveAmplitude: value.ocean.waveAmplitude ?? 0.4,
    waveFrequency: value.ocean.waveFrequency ?? 1.2,
    horizonFog: value.ocean.horizonFog ?? true,
  } : {
    enabled: value.enabled,
    levelMeters: value.levelY,
    shallowColor: value.shallowColor,
    deepColor: value.deepColor,
    waveAmplitude: 0.4,
    waveFrequency: 1.2,
    horizonFog: true,
  };
  if (typeof rawOcean.enabled !== "boolean" || !finiteNumber(rawOcean.levelMeters) ||
      typeof rawOcean.shallowColor !== "string" || typeof rawOcean.deepColor !== "string" ||
      !finiteNumber(rawOcean.waveAmplitude) || rawOcean.waveAmplitude < 0 ||
      !finiteNumber(rawOcean.waveFrequency) || rawOcean.waveFrequency < 0 ||
      typeof rawOcean.horizonFog !== "boolean") {
    throw new Error("Scene Pack 海洋参数无效");
  }

  const lakeIds = new Set<string>();
  for (const lake of value.lakes) {
    if (!isRecord(lake) || typeof lake.id !== "string" || !lake.id.trim() || lakeIds.has(lake.id) || !isRecord(lake.center) ||
        !finiteNumber(lake.center.x) || !finiteNumber(lake.center.z) ||
        !finiteNumber(lake.radiusMeters) || lake.radiusMeters <= 0 ||
        !finiteNumber(lake.elevationMeters) || !finiteNumber(lake.rippleStrength) || lake.rippleStrength < 0 || lake.rippleStrength > 1 ||
        (lake.radiusX !== undefined && (!finiteNumber(lake.radiusX) || lake.radiusX <= 0)) ||
        (lake.radiusZ !== undefined && (!finiteNumber(lake.radiusZ) || lake.radiusZ <= 0)) ||
        (lake.opacity !== undefined && (!finiteNumber(lake.opacity) || lake.opacity < 0 || lake.opacity > 1)) ||
        !optionalString(lake.shallowColor) || !optionalString(lake.deepColor)) {
      throw new Error("Scene Pack 湖泊参数无效");
    }
    lakeIds.add(lake.id);
  }

  const streamIds = new Set<string>();
  for (const stream of value.streams) {
    if (!isRecord(stream) || typeof stream.id !== "string" || !stream.id.trim() || streamIds.has(stream.id) || !Array.isArray(stream.points) ||
        stream.points.length < 2 || !stream.points.every((point) =>
          isRecord(point) && finiteNumber(point.x) && finiteNumber(point.z) &&
          (point.y === undefined || finiteNumber(point.y))) ||
        !finiteNumber(stream.widthMeters) || stream.widthMeters <= 0 ||
        !finiteNumber(stream.flowSpeed) || stream.flowSpeed < 0 ||
        (stream.foamIntensity !== undefined && (!finiteNumber(stream.foamIntensity) || stream.foamIntensity < 0 || stream.foamIntensity > 1)) ||
        (stream.reverseFlow !== undefined && typeof stream.reverseFlow !== "boolean") ||
        !optionalString(stream.shallowColor) || !optionalString(stream.foamColor)) {
      throw new Error("Scene Pack 溪流参数无效");
    }
    let hasLength = false;
    for (let i = 1; i < stream.points.length; i++) {
      const previous = stream.points[i - 1] as Record<string, unknown>;
      const current = stream.points[i] as Record<string, unknown>;
      const dx = Number(current.x) - Number(previous.x);
      const dz = Number(current.z) - Number(previous.z);
      const dy = Number(current.y ?? 0) - Number(previous.y ?? 0);
      if (Math.hypot(dx, dy, dz) > 1e-4) hasLength = true;
    }
    if (!hasLength) throw new Error("Scene Pack 溪流路径长度无效");
    streamIds.add(stream.id);
  }

  if (value.waterfalls !== undefined && (!Array.isArray(value.waterfalls) || value.waterfalls.some((fall) =>
    !isRecord(fall) || typeof fall.id !== "string" || !fall.id.trim() || typeof fall.name !== "string" || !fall.name.trim() ||
    ![fall.topX, fall.topY, fall.topZ, fall.bottomX, fall.bottomY, fall.bottomZ,
      fall.widthMeters, fall.dropHeightMeters, fall.slopeDeg, fall.flowSpeed].every(finiteNumber) ||
    Number(fall.widthMeters) <= 0 || Number(fall.dropHeightMeters) <= 0 ||
    Number(fall.slopeDeg) < 0 || Number(fall.slopeDeg) > 90 || Number(fall.flowSpeed) < 0 ||
    typeof fall.mistEnabled !== "boolean" || typeof fall.autoDetected !== "boolean" ||
    (fall.sourceStreamId !== undefined && (typeof fall.sourceStreamId !== "string" || !fall.sourceStreamId.trim() || !streamIds.has(fall.sourceStreamId)))))) {
    throw new Error("Scene Pack 瀑布参数无效");
  }
  if (Array.isArray(value.waterfalls) && new Set(value.waterfalls.map((fall) => (fall as Record<string, unknown>).id)).size !== value.waterfalls.length) {
    throw new Error("Scene Pack 瀑布参数无效");
  }
  if ((value.waterfallSlopeThresholdDeg !== undefined &&
       (!finiteNumber(value.waterfallSlopeThresholdDeg) || value.waterfallSlopeThresholdDeg < 0 || value.waterfallSlopeThresholdDeg > 90)) ||
      (value.waterfallMinDropMeters !== undefined &&
       (!finiteNumber(value.waterfallMinDropMeters) || value.waterfallMinDropMeters < 0))) {
    throw new Error("Scene Pack 瀑布检测阈值无效");
  }
  return { ...value, ocean: rawOcean };
}

export async function loadScenePackV2Archive(input: Blob | ArrayBuffer | Uint8Array): Promise<LoadedScenePackV2> {
  const source = input instanceof Blob ? await input.arrayBuffer() : input instanceof Uint8Array ? input : input;
  if (source.byteLength > MAX_ARCHIVE_BYTES) throw new Error("Scene Pack 超过 512 MB 限制");
  const bytes = new Uint8Array(source);
  const entries = readCentralDirectory(bytes);
  const files = new Map<string, Blob>();
  for (const entry of entries) {
    const content = await extractEntry(bytes, entry);
    files.set(entry.path, new Blob([content as BlobPart], {
      type: entry.path.endsWith(".glb") ? "model/gltf-binary" :
        entry.path.endsWith(".png") ? "image/png" : "application/octet-stream",
    }));
  }
  const sceneBlob = files.get("scene.json");
  const waterBlob = files.get("water/water.json");
  const heightmap = files.get("terrain/heightmap.png");
  const splatmap = files.get("terrain/splatmap.png");
  if (!sceneBlob || !waterBlob || !heightmap || !splatmap) {
    throw new Error("Scene Pack 缺少 scene.json、水体或地形贴图资源");
  }
  const scene = validateSceneManifest(JSON.parse(await sceneBlob.text()));
  const parsedWater: unknown = JSON.parse(await waterBlob.text());
  const water = validateScenePackWater(parsedWater);
  if (scene.terrain.heightmapFloat32) {
    const floatBlob = files.get(scene.terrain.heightmapFloat32);
    if (!floatBlob || floatBlob.size !== scene.terrain.resolution * scene.terrain.resolution * 4) {
      throw new Error("Scene Pack Float32 高度图缺失或尺寸无效");
    }
  }
  const declared = new Map((scene.assets ?? []).map((asset) => [asset.path, asset.contentType]));
  const actual = [...files.keys()].filter((path) => path.startsWith("assets/"));
  if (declared.size !== actual.length || actual.some((path) => !declared.has(path))) {
    throw new Error("Scene Pack 声明的资源与归档内容不一致");
  }
  const sourceSceneAssets = actual.map((path) => ({
    path,
    contentType: declared.get(path) ?? "application/octet-stream",
    blob: files.get(path)!,
  }));
  return { scene, water, files, sourceSceneAssets };
}

/** Resolves a recorded mesh by its original child-index path after GLB reload. */
export function resolveSceneObjectNode<T extends { children: T[] }>(
  root: T,
  record: Pick<ScenePackSceneObjectV2, "nodePath">,
): T | null {
  let current: T | undefined = root;
  for (const index of record.nodePath) {
    current = current?.children[index];
    if (!current) return null;
  }
  return current ?? null;
}


export interface SceneObjectRestoreSummary {
  hiddenBakedTerrain: number;
  visibleObjects: number;
  hiddenExtractedWater: number;
  unresolvedObjects: number;
}

/**
 * Applies persisted per-mesh actions to a freshly parsed GLB scene.
 * Baked terrain meshes are hidden to prevent drawing the source terrain twice;
 * all other roles remain visible until their dedicated runtime systems take over.
 */
export function applySceneObjectActions<T extends { children: T[]; visible?: boolean }>(
  root: T,
  records: ScenePackSceneObjectV2[] = [],
): SceneObjectRestoreSummary {
  const summary: SceneObjectRestoreSummary = {
    hiddenBakedTerrain: 0,
    visibleObjects: 0,
    hiddenExtractedWater: 0,
    unresolvedObjects: 0,
  };
  for (const record of records) {
    const node = resolveSceneObjectNode(root, record);
    if (!node) {
      summary.unresolvedObjects++;
      continue;
    }
    if (record.action === "bake-terrain") {
      node.visible = false;
      summary.hiddenBakedTerrain++;
    } else if (record.action === "extract-water" && record.waterExtracted) {
      node.visible = false;
      summary.hiddenExtractedWater++;
    } else {
      node.visible = true;
      summary.visibleObjects++;
    }
  }
  return summary;
}

/** Decode and validate the lossless little-endian Float32 heightmap payload. */
export async function decodeScenePackHeightmapFloat32(
  blob: Blob,
  expectedResolution: number,
): Promise<Float32Array> {
  if (!Number.isInteger(expectedResolution) || expectedResolution < 2) {
    throw new Error("高度图分辨率无效");
  }
  const buffer = await blob.arrayBuffer();
  const sampleCount = expectedResolution * expectedResolution;
  if (buffer.byteLength !== sampleCount * 4) {
    throw new Error("Float32 高度图字节长度与分辨率不匹配");
  }
  const view = new DataView(buffer);
  const heights = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const value = view.getFloat32(i * 4, true);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`Float32 高度图样本无效：索引 ${i} 不在 [0,1] 范围内`);
    }
    heights[i] = value;
  }
  return heights;
}

/** Converts decoded RGBA pixels into normalized interleaved beach/grass/rock weights. */
export function decodeScenePackSplatmapPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  expectedResolution: number,
): Float32Array {
  if (width !== expectedResolution || height !== expectedResolution ||
      pixels.length !== width * height * 4) {
    throw new Error("材质权重图尺寸不匹配");
  }
  const weights = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const pixel = i * 4;
    const weight = i * 3;
    const r = pixels[pixel] / 255;
    const g = pixels[pixel + 1] / 255;
    const b = pixels[pixel + 2] / 255;
    const total = r + g + b;
    if (total <= 1e-8) {
      weights[weight] = 0;
      weights[weight + 1] = 1;
      weights[weight + 2] = 0;
    } else {
      weights[weight] = r / total;
      weights[weight + 1] = g / total;
      weights[weight + 2] = b / total;
    }
  }
  return weights;
}

/** Decode RGB splatmap PNG into normalized interleaved beach/grass/rock weights. */
export async function decodeScenePackSplatmap(
  blob: Blob,
  expectedResolution: number,
): Promise<Float32Array> {
  if (typeof createImageBitmap === "undefined") {
    throw new Error("当前浏览器不支持 Scene Pack PNG 解码");
  }
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width !== expectedResolution || bitmap.height !== expectedResolution) {
      throw new Error(`材质权重图尺寸不匹配：预期 ${expectedResolution}×${expectedResolution}，实际 ${bitmap.width}×${bitmap.height}`);
    }
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(bitmap.width, bitmap.height)
      : Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建材质权重图解码上下文");
    context.drawImage(bitmap, 0, 0);
    return decodeScenePackSplatmapPixels(
      context.getImageData(0, 0, bitmap.width, bitmap.height).data,
      bitmap.width,
      bitmap.height,
      expectedResolution,
    );
  } finally {
    bitmap.close();
  }
}

/** Decode the grayscale heightmap PNG into normalized [0,1] samples. */
export async function decodeScenePackHeightmap(
  blob: Blob,
  expectedResolution: number,
): Promise<Float32Array> {
  if (typeof createImageBitmap === "undefined") {
    throw new Error("当前浏览器不支持 Scene Pack PNG 解码");
  }
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width !== expectedResolution || bitmap.height !== expectedResolution) {
      throw new Error(`高度图尺寸不匹配：预期 ${expectedResolution}×${expectedResolution}，实际 ${bitmap.width}×${bitmap.height}`);
    }
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(bitmap.width, bitmap.height)
      : Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建高度图解码上下文");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const heights = new Float32Array(expectedResolution * expectedResolution);
    for (let i = 0; i < heights.length; i++) heights[i] = pixels[i * 4] / 255;
    return heights;
  } finally {
    bitmap.close();
  }
}
