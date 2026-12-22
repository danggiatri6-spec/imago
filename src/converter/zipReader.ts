/**
 * Zero-dependency browser-native ZIP reader with Central Directory preflight & anti-Zip-Bomb guardrails.
 * Uses DecompressionStream("deflate-raw") so users can drop a single .zip (ideal on mobile where
 * webkitdirectory is unavailable) and feed extracted 3D models & textures straight into the local Worker pipeline.
 */

import type { IngestedFileEntry } from "./folderReader";

export interface ZipGuardrailConfig {
  maxArchiveBytes?: number;
  maxUncompressedBytes?: number;
  maxFileCount?: number;
}

export const ZIP_LIMITS_DESKTOP: Required<ZipGuardrailConfig> = {
  maxArchiveBytes: 200 * 1024 * 1024, // 200 MB
  maxUncompressedBytes: 500 * 1024 * 1024, // 500 MB
  maxFileCount: 500,
};

export const ZIP_LIMITS_MOBILE: Required<ZipGuardrailConfig> = {
  maxArchiveBytes: 80 * 1024 * 1024, // 80 MB
  maxUncompressedBytes: 250 * 1024 * 1024, // 250 MB
  maxFileCount: 300,
};

const ALLOWED_EXT_RE = /\.(dae|obj|mtl|fbx|glb|gltf|bin|stl|ply|png|jpe?g|webp|tga|bmp|gif|avif|json)$/i;
const IGNORED_PATH_RE = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;

interface ZipCentralEntry {
  filename: string;
  compressionMethod: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function isLikelyMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function sanitizeZipPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.endsWith("/")) return null;
  if (IGNORED_PATH_RE.test(normalized)) return null;
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === ".." || seg === ".")) return null;
  return normalized;
}

/**
 * Parse ZIP Central Directory headers without decompressing file payloads.
 */
export function parseZipCentralDirectory(bytes: Uint8Array): ZipCentralEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from end (max comment 65535 + 22)
  const searchStart = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("无效的 ZIP 文件：未找到中央目录表（EOCD）。");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdOffset + cdSize > bytes.length) {
    throw new Error("ZIP 目录表长度越界，文件可能已损坏。");
  }

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: ZipCentralEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }
    const flags = view.getUint16(cursor + 8, true);
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const filename = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    entries.push({
      filename,
      compressionMethod,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor = nameStart + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function inflateRaw(compressed: Uint8Array, maxOutputBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器不支持原生 deflate-raw 解压，请升级浏览器或直接拖入文件夹。");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  // Attach handlers so a stream error (including our abort below) never becomes
  // an unhandled rejection on the writer promises.
  const writePromise = writer.write(copy);
  const closePromise = writer.close();
  writePromise.catch(() => undefined);
  closePromise.catch(() => undefined);

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxOutputBytes) {
        throw new Error(
          `ZIP 解压后体积超过安全上限（${Math.round(maxOutputBytes / (1024 * 1024))} MB），已拦截以防浏览器内存溢出。`,
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Inspect and safely extract supported 3D model & texture files from a .zip File.
 */
export async function readZipFileToEntries(
  zipFile: File,
  config?: ZipGuardrailConfig,
): Promise<IngestedFileEntry[]> {
  const defaults = isLikelyMobileDevice() ? ZIP_LIMITS_MOBILE : ZIP_LIMITS_DESKTOP;
  const maxArchiveBytes = config?.maxArchiveBytes ?? defaults.maxArchiveBytes;
  const maxUncompressedBytes = config?.maxUncompressedBytes ?? defaults.maxUncompressedBytes;
  const maxFileCount = config?.maxFileCount ?? defaults.maxFileCount;

  if (zipFile.size <= 0) {
    throw new Error("ZIP 文件为空。");
  }
  if (zipFile.size > maxArchiveBytes) {
    throw new Error(`ZIP 文件超过限制（当前上限 ${Math.round(maxArchiveBytes / (1024 * 1024))} MB）。`);
  }

  const buf = await zipFile.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = parseZipCentralDirectory(bytes);

  if (entries.length > maxFileCount) {
    throw new Error(`ZIP 内文件数量过多（${entries.length} 个，上限 ${maxFileCount} 个）。`);
  }

  let totalUncompressed = 0;
  const validEntries: Array<{ entry: ZipCentralEntry; cleanPath: string }> = [];

  for (const entry of entries) {
    if (entry.flags & 0x0001) {
      throw new Error(`不支持加密 ZIP：${entry.filename} 已加密，请先本地解密后再上传。`);
    }
    const cleanPath = sanitizeZipPath(entry.filename);
    if (!cleanPath) continue;
    if (!ALLOWED_EXT_RE.test(cleanPath)) continue;

    totalUncompressed += entry.uncompressedSize;
    if (totalUncompressed > maxUncompressedBytes) {
      throw new Error(
        `ZIP 解压后体积超过安全上限（${Math.round(maxUncompressedBytes / (1024 * 1024))} MB），已拦截以防浏览器内存溢出。`,
      );
    }
    validEntries.push({ entry, cleanPath });
  }

  const results: IngestedFileEntry[] = [];
  let extractedBytes = 0;

  for (const { entry, cleanPath } of validEntries) {
    const lhOffset = entry.localHeaderOffset;
    if (lhOffset + 30 > bytes.length || view.getUint32(lhOffset, true) !== 0x04034b50) {
      continue;
    }
    const localNameLen = view.getUint16(lhOffset + 26, true);
    const localExtraLen = view.getUint16(lhOffset + 28, true);
    const dataStart = lhOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > bytes.length) continue;

    const payload = bytes.subarray(dataStart, dataEnd);
    let fileBytes: Uint8Array;

    const remainingBudget = maxUncompressedBytes - extractedBytes;
    if (remainingBudget <= 0) {
      throw new Error(
        `ZIP 解压后体积超过安全上限（${Math.round(maxUncompressedBytes / (1024 * 1024))} MB），已拦截以防浏览器内存溢出。`,
      );
    }

    if (entry.compressionMethod === 0) {
      if (payload.byteLength > remainingBudget) {
        throw new Error(
          `ZIP 解压后体积超过安全上限（${Math.round(maxUncompressedBytes / (1024 * 1024))} MB），已拦截以防浏览器内存溢出。`,
        );
      }
      fileBytes = payload.slice();
    } else if (entry.compressionMethod === 8) {
      // Count actual decompressed bytes while streaming instead of trusting the
      // central-directory uncompressedSize field, which a malicious archive can forge.
      fileBytes = await inflateRaw(payload, remainingBudget);
    } else {
      // Unsupported compression method (e.g. Deflate64 / LZMA); skip safely
      continue;
    }
    extractedBytes += fileBytes.byteLength;

    const parts = cleanPath.split("/");
    const name = parts[parts.length - 1] || cleanPath;
    const outArray = new Uint8Array(fileBytes.byteLength);
    outArray.set(fileBytes);
    const file =
      typeof File !== "undefined"
        ? new File([outArray], name)
        : (Object.assign(new Blob([outArray]), { name, lastModified: Date.now() }) as unknown as File);

    results.push({
      relativePath: cleanPath,
      basenameLower: name.toLowerCase(),
      name,
      size: file.size,
      file,
    });
  }

  return results;
}
