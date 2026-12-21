export interface OpenSimOarEntry {
  name: string;
  size: number;
  type: "file" | "directory" | "other";
}

export interface OpenSimOarPackage {
  fileName: string;
  compressedSize: number;
  uncompressedSize: number;
  entries: OpenSimOarEntry[];
  archiveXml: string | null;
  objectXmlFiles: Array<{ path: string; text: string }>;
  terrainFiles: string[];
  assetFiles: string[];
  regionName: string | null;
  warnings: string[];
}

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 1024 * 1024 * 1024;
const TAR_BLOCK = 512;

function readNullTerminated(bytes: Uint8Array, start: number, length: number): string {
  let end = start;
  while (end < start + length && bytes[end] !== 0) end++;
  return new TextDecoder().decode(bytes.subarray(start, end)).trim();
}

function readTarNumber(bytes: Uint8Array, start: number, length: number): number {
  const raw = readNullTerminated(bytes, start, length).trim();
  if (!raw) return 0;
  const value = Number.parseInt(raw.replace(/^0+/, "") || "0", 8);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("OAR/TAR 包含无效文件长度。");
  return value;
}

function parseTar(bytes: Uint8Array): Array<{ path: string; data: Uint8Array; type: string }> {
  const files: Array<{ path: string; data: Uint8Array; type: string }> = [];
  let offset = 0;
  while (offset + TAR_BLOCK <= bytes.length) {
    const header = bytes.subarray(offset, offset + TAR_BLOCK);
    if (header.every((b) => b === 0)) break;
    const name = readNullTerminated(header, 0, 100);
    const prefix = readNullTerminated(header, 345, 155);
    const rawPath = [prefix, name].filter(Boolean).join("/");
    const path = rawPath.replace(/^\.\//, "");
    const size = readTarNumber(header, 124, 12);
    const type = String.fromCharCode(header[156] || 48);
    const dataStart = offset + TAR_BLOCK;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) throw new Error(`OAR 文件条目长度越界：${path || "(unnamed)"}`);
    if (path && !path.startsWith("/") && !path.split("/").includes("..")) {
      files.push({ path, data: bytes.subarray(dataStart, dataEnd), type });
    }
    offset = dataStart + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  if (files.length === 0) throw new Error("无法识别 OAR/TAR 归档：未找到有效文件条目。");
  return files;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/^\uFEFF/, "");
}

function xmlAttribute(xml: string, tag: string, attribute: string): string | null {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*\\b${attribute}=["']([^"']+)["']`, "i"));
  return match?.[1]?.trim() || null;
}

/** Read and inspect a standard gzip-compressed OpenSim OAR (tar) archive. */
export async function readOpenSimOarFile(file: File): Promise<OpenSimOarPackage> {
  if (!file.name.toLowerCase().endsWith(".oar") && !file.name.toLowerCase().endsWith(".tar") && !file.name.toLowerCase().endsWith(".gz")) {
    throw new Error("请选择 OpenSim OAR 文件（.oar / .tar.gz）。");
  }
  if (file.size <= 0 || file.size > MAX_ARCHIVE_BYTES) {
    throw new Error("OAR 文件为空或超过 512 MB 的浏览器导入上限。");
  }
  const input = new Uint8Array(await file.arrayBuffer());
  let expanded = input;
  const isGzip = input.length >= 2 && input[0] === 0x1f && input[1] === 0x8b;
  if (isGzip) {
    if (typeof DecompressionStream === "undefined") throw new Error("当前浏览器不支持 gzip 解压，请使用支持 DecompressionStream 的新版浏览器。");
    const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream("gzip"));
    const buffer = await new Response(stream).arrayBuffer();
    if (buffer.byteLength > MAX_EXPANDED_BYTES) throw new Error("解压后的 OAR 超过 1 GB 安全上限。");
    expanded = new Uint8Array(buffer);
  }
  const tarEntries = parseTar(expanded);
  const entries: OpenSimOarEntry[] = tarEntries.map((entry) => ({
    name: entry.path,
    size: entry.data.byteLength,
    type: entry.type === "5" ? "directory" : entry.type === "0" || entry.type === "\0" || entry.type === "7" ? "file" : "other",
  }));
  const archiveEntry = tarEntries.find((entry) => entry.path.toLowerCase() === "archive.xml");
  const archiveXml = archiveEntry ? decodeUtf8(archiveEntry.data) : null;
  const objectXmlFiles = tarEntries
    .filter((entry) => entry.type === "0" || entry.type === "\0" || entry.type === "7")
    .filter((entry) => /(^|\/)objects?\//i.test(entry.path) && entry.path.toLowerCase().endsWith(".xml"))
    .map((entry) => ({ path: entry.path, text: decodeUtf8(entry.data) }));
  const terrainFiles = tarEntries
    .filter((entry) => /(^|\/)terrains?\//i.test(entry.path) || /\.(r32|f32)$/i.test(entry.path))
    .map((entry) => entry.path);
  const assetFiles = tarEntries
    .filter((entry) => /(^|\/)assets?\//i.test(entry.path))
    .map((entry) => entry.path);
  const warnings: string[] = [];
  if (!archiveXml) warnings.push("未找到 archive.xml；该文件可能不是标准 OpenSim OAR 归档。");
  if (objectXmlFiles.length === 0) warnings.push("未发现 objects/*.xml 场景物体文件。");
  if (terrainFiles.length === 0) warnings.push("未发现 terrain 地形文件；导入后不会自动生成原始地形。");
  const regionName = archiveXml
    ? xmlAttribute(archiveXml, "archive", "region_name") ??
      archiveXml.match(/<region_name>\s*([^<]+)\s*<\/region_name>/i)?.[1]?.trim() ??
      null
    : null;
  return {
    fileName: file.name,
    compressedSize: file.size,
    uncompressedSize: expanded.byteLength,
    entries,
    archiveXml,
    objectXmlFiles,
    terrainFiles,
    assetFiles,
    regionName,
    warnings,
  };
}
