export const IMSKIN_FORMAT = "imago.skin";
export const IMSKIN_VERSION = 2;
export const SL_AVATAR_UV_STANDARD = "sl-avatar-uv-v1" as const;
export const SL_SKIN_ZONES = ["head", "upper", "lower"] as const;
export type SlSkinZone = typeof SL_SKIN_ZONES[number];

export interface ImSkinTextureManifest {
  path: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
}

export interface ImSkinManifest {
  format: typeof IMSKIN_FORMAT;
  version: typeof IMSKIN_VERSION;
  id: string;
  name: string;
  assetType: "skin";
  bodyCompatibility: {
    standard: "secondlife";
    uvStandard: typeof SL_AVATAR_UV_STANDARD;
    zones: typeof SL_SKIN_ZONES[number][];
    policy: "exact-uv-match";
  };
  textures: Record<SlSkinZone, ImSkinTextureManifest>;
  createdAt: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function put16(view: DataView, offset: number, value: number): void { view.setUint16(offset, value, true); }
function put32(view: DataView, offset: number, value: number): void { view.setUint32(offset, value >>> 0, true); }

function zipStored(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    put32(lv, 0, 0x04034b50); put16(lv, 4, 20); put16(lv, 6, 0x0800);
    put16(lv, 8, 0); put16(lv, 10, 0); put16(lv, 12, 0);
    put32(lv, 14, crc); put32(lv, 18, entry.data.length); put32(lv, 22, entry.data.length);
    put16(lv, 26, name.length); put16(lv, 28, 0); local.set(name, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    put32(cv, 0, 0x02014b50); put16(cv, 4, 20); put16(cv, 6, 20);
    put16(cv, 8, 0x0800); put16(cv, 10, 0); put16(cv, 12, 0); put16(cv, 14, 0);
    put32(cv, 16, crc); put32(cv, 20, entry.data.length); put32(cv, 24, entry.data.length);
    put16(cv, 28, name.length); put16(cv, 30, 0); put16(cv, 32, 0);
    put16(cv, 34, 0); put16(cv, 36, 0); put32(cv, 38, 0); put32(cv, 42, offset);
    central.set(name, 46); centralParts.push(central);
    offset += local.length + entry.data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  put32(ev, 0, 0x06054b50); put16(ev, 4, 0); put16(ev, 6, 0);
  put16(ev, 8, entries.length); put16(ev, 10, entries.length);
  put32(ev, 12, centralSize); put32(ev, 16, offset); put16(ev, 20, 0);
  const chunks = [...localParts, ...centralParts, end];
  const blobParts = chunks.map((part) =>
    part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) as ArrayBuffer,
  );
  return new Blob(blobParts, { type: "application/vnd.imago.skin+zip" });
}

export async function createImSkinPackage(
  input: File | Record<SlSkinZone, File>,
  details: { id: string; name: string; width: number; height: number; createdAt: number },
): Promise<Blob> {
  if (!details.name.trim() || details.name.length > 120) throw new Error("Skin name must be 1-120 characters.");
  const sharedInput = typeof File !== "undefined" && input instanceof File;
  const files = sharedInput
    ? { head: input as File, upper: input as File, lower: input as File }
    : input as Record<SlSkinZone, File>;
  const textureEntries = new Map<string, Uint8Array>();
  const textures = {} as Record<SlSkinZone, ImSkinTextureManifest>;
  let totalBytes = 0;

  for (const zone of SL_SKIN_ZONES) {
    const file = files[zone];
    if (!(file instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error(`Unsupported or missing ${zone} Skin texture format.`);
    }
    if (file.size < 1 || file.size > 20 * 1024 * 1024) throw new Error("Each Skin texture must be between 1 byte and 20 MB.");
    const width = sharedInput ? details.width : await getImageWidth(file);
    const height = sharedInput ? details.height : await getImageHeight(file);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 256 || height < 256 || width > 8192 || height > 8192) {
      throw new Error(`${zone} Skin texture dimensions are outside the supported range.`);
    }
    const extension = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : "webp";
    const texturePath = sharedInput ? `textures/albedo.${extension}` : `textures/${zone}.${extension}`;
    if (!textureEntries.has(texturePath)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      textureEntries.set(texturePath, bytes);
      totalBytes += bytes.byteLength;
    }
    textures[zone] = { path: texturePath, mimeType: file.type, width, height, byteSize: file.size };
  }
  if (totalBytes > 20 * 1024 * 1024) throw new Error("Combined Skin textures must not exceed 20 MB.");

  const manifest: ImSkinManifest = {
    format: IMSKIN_FORMAT,
    version: IMSKIN_VERSION,
    id: details.id,
    name: details.name,
    assetType: "skin",
    bodyCompatibility: {
      standard: "secondlife",
      uvStandard: SL_AVATAR_UV_STANDARD,
      zones: [...SL_SKIN_ZONES],
      policy: "exact-uv-match",
    },
    textures,
    createdAt: new Date(details.createdAt).toISOString(),
  };
  const encoder = new TextEncoder();
  return zipStored([
    { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
    ...Array.from(textureEntries, ([name, data]) => ({ name, data })),
  ]);
}

async function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const dimensions = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return dimensions;
}

async function getImageWidth(file: File): Promise<number> {
  return (await getImageDimensions(file)).width;
}

async function getImageHeight(file: File): Promise<number> {
  return (await getImageDimensions(file)).height;
}

function read16(view: DataView, offset: number): number { return view.getUint16(offset, true); }
function read32(view: DataView, offset: number): number { return view.getUint32(offset, true); }

export async function readImSkinPackage(file: File): Promise<{ manifest: ImSkinManifest; texture: File; textures: Record<SlSkinZone, File> }> {
  if (!file.name.toLowerCase().endsWith(".imskin")) throw new Error("请选择 .imskin Skin 文件。");
  if (file.size > 22 * 1024 * 1024) throw new Error("Skin 文件不能超过 22 MB。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, Uint8Array>();
  let offset = 0;
  while (offset + 30 <= bytes.length && read32(view, offset) === 0x04034b50) {
    const flags = read16(view, offset + 6);
    const method = read16(view, offset + 8);
    const expectedCrc = read32(view, offset + 14);
    const compressedSize = read32(view, offset + 18);
    const uncompressedSize = read32(view, offset + 22);
    const nameLength = read16(view, offset + 26);
    const extraLength = read16(view, offset + 28);
    if ((flags & 0x0008) !== 0 || method !== 0 || compressedSize !== uncompressedSize) {
      throw new Error("不支持此压缩方式或不完整的 Skin 文件。");
    }
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new Error("Skin 文件内容不完整。");
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (name.startsWith("/") || name.split("/").includes("..")) throw new Error("Skin 文件包含非法路径。");
    if (entries.has(name)) throw new Error("Skin 文件包含重复路径。");
    const entryBytes = bytes.slice(dataStart, dataEnd);
    if (crc32(entryBytes) !== expectedCrc) throw new Error("Skin 文件校验失败，内容可能已损坏。");
    entries.set(name, entryBytes);
    offset = dataEnd;
  }
  const manifestBytes = entries.get("manifest.json");
  if (!manifestBytes) throw new Error("Skin 文件缺少 manifest.json。");
  let manifest: ImSkinManifest;
  try { manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as ImSkinManifest; }
  catch { throw new Error("Skin 文件的 manifest 无法读取。"); }
  if (manifest.format !== IMSKIN_FORMAT || manifest.version !== IMSKIN_VERSION || manifest.assetType !== "skin" ||
      typeof manifest.name !== "string" || manifest.name.trim().length < 1 || manifest.name.length > 120) {
    throw new Error("不支持的 Skin 文件格式、名称或版本。");
  }
  if (manifest.bodyCompatibility?.standard !== "secondlife" ||
      manifest.bodyCompatibility.uvStandard !== SL_AVATAR_UV_STANDARD ||
      !Array.isArray(manifest.bodyCompatibility.zones) ||
      SL_SKIN_ZONES.some((zone) => !manifest.bodyCompatibility.zones.includes(zone)) ||
      manifest.bodyCompatibility.policy !== "exact-uv-match") {
    throw new Error("此 Skin 不是兼容的 Second Life Head/Upper/Lower UV 格式。");
  }
  if (!manifest.textures || SL_SKIN_ZONES.some((zone) => !manifest.textures[zone])) {
    throw new Error("Skin 文件必须分别声明 Head、Upper、Lower 贴图。");
  }

  const textures = {} as Record<SlSkinZone, File>;
  const referencedPaths = new Set<string>(["manifest.json"]);
  let totalBytes = 0;
  for (const zone of SL_SKIN_ZONES) {
    const metadata = manifest.textures[zone];
    const textureBytes = entries.get(metadata.path);
    const validPath = /^textures\/(?:albedo|head|upper|lower)\.(?:png|jpg|webp)$/.test(metadata.path);
    if (!validPath || !["image/png", "image/jpeg", "image/webp"].includes(metadata.mimeType) ||
        !Number.isInteger(metadata.width) || !Number.isInteger(metadata.height) ||
        metadata.width < 256 || metadata.height < 256 || metadata.width > 8192 || metadata.height > 8192 ||
        !textureBytes || textureBytes.length !== metadata.byteSize) {
      throw new Error(`${zone} Skin 贴图缺失或元数据不正确。`);
    }
    const extension = metadata.mimeType === "image/png" ? "png" : metadata.mimeType === "image/jpeg" ? "jpg" : "webp";
    if (!metadata.path.endsWith(`.${extension}`)) throw new Error(`${zone} Skin 贴图格式与路径不一致。`);
    referencedPaths.add(metadata.path);
    totalBytes += textureBytes.length;
    textures[zone] = new File([
      textureBytes.buffer.slice(textureBytes.byteOffset, textureBytes.byteOffset + textureBytes.byteLength) as ArrayBuffer,
    ], `${zone}.${extension}`, { type: metadata.mimeType });
  }
  if (totalBytes > 60 * 1024 * 1024 || entries.size !== referencedPaths.size) {
    throw new Error("Skin 文件包含未引用贴图或超过大小限制。");
  }
  return { manifest, texture: textures.head, textures };
}
