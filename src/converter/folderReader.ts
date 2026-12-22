/**
 * Pure-frontend folder & archive ingestion + preflight inspector for 3D model uploads.
 * Supported client-side formats:
 *   - .dae (COLLADA), .obj (+ .mtl), .fbx, .glb, .gltf (+ .bin), .stl, .ply
 *   - .zip archives (preflight Central Directory + anti-Zip-Bomb guardrails, ideal for mobile)
 * - Supports drag-and-drop folders via webkitGetAsEntry() with looped readEntries() (fixes Chrome 100-entry cap)
 * - Supports <input type="file" webkitdirectory multiple> and single-file / .zip picker
 * - Sorts multiple models by size descending (largest primary model selected by default)
 * - Parses COLLADA <library_images> -> <image> -> <init_from>, MTL texture maps, and glTF URIs to flag missing files
 */

import { readZipFileToEntries } from "./zipReader";

export type ModelFormat = "dae" | "obj" | "fbx" | "glb" | "gltf" | "stl" | "ply";
export type ExhibitCategory = "building" | "foliage" | "other";

export interface IngestedFileEntry {
  /** Normalized relative path inside the dropped/selected folder or ZIP */
  relativePath: string;
  /** Lowercase basename used for texture/buffer lookup */
  basenameLower: string;
  /** Original filename */
  name: string;
  /** File size in bytes */
  size: number;
  /** Underlying File object */
  file: File;
}

export interface FolderInspectionResult {
  allFiles: IngestedFileEntry[];
  /** Candidate primary model files sorted by priority & size descending */
  modelCandidates: IngestedFileEntry[];
  /** Default selected primary model */
  primaryModel: IngestedFileEntry | null;
  /** Detected model format of primaryModel */
  format: ModelFormat | null;
  /** Optional matching .mtl file for .obj models */
  mtlFile: IngestedFileEntry | null;
  /** Optional scene.json for interactive exhibits */
  sceneJsonFile: IngestedFileEntry | null;
  /** Texture & binary buffer companion files available in the folder/ZIP */
  textureFiles: IngestedFileEntry[];
  /** Missing texture / buffer filenames referenced by the selected model */
  missingTextures: string[];
  /** Texture / buffer filenames referenced by the model */
  referencedTextures: string[];
}

const COMPANION_EXT_RE = /\.(png|jpe?g|webp|tga|bmp|gif|avif|bin)$/i;

export function getBasename(pathOrUrl: string): string {
  const cleaned = pathOrUrl.split(/[?#]/)[0] ?? pathOrUrl;
  const normalized = cleaned.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  const raw = idx >= 0 ? normalized.slice(idx + 1) : normalized;
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export function detectModelFormat(filename: string): ModelFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".dae")) return "dae";
  if (lower.endsWith(".obj")) return "obj";
  if (lower.endsWith(".fbx")) return "fbx";
  if (lower.endsWith(".glb")) return "glb";
  if (lower.endsWith(".gltf")) return "gltf";
  if (lower.endsWith(".stl")) return "stl";
  if (lower.endsWith(".ply")) return "ply";
  return null;
}

/**
 * Extract texture filenames referenced in COLLADA XML:
 * <library_images> -> <image> -> <init_from>
 */
export function extractColladaImageRefs(daeXmlText: string): string[] {
  const refs = new Set<string>();
  const libMatch = daeXmlText.match(/<library_images\b[^>]*>([\s\S]*?)<\/library_images>/gi);
  const scope = libMatch ? libMatch.join("\n") : daeXmlText;
  const imageBlockRe = /<image\b[^>]*>([\s\S]*?)<\/image>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imageBlockRe.exec(scope)) !== null) {
    const inner = imgMatch[1] ?? "";
    const initRe = /<init_from\b[^>]*>([\s\S]*?)<\/init_from>/gi;
    let initMatch: RegExpExecArray | null;
    while ((initMatch = initRe.exec(inner)) !== null) {
      const rawText = (initMatch[1] ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
      if (!rawText || rawText.startsWith("data:")) continue;
      const base = getBasename(rawText);
      if (base) refs.add(base);
    }
  }
  return Array.from(refs);
}

/**
 * Extract texture filenames referenced in Wavefront MTL files.
 */
export function extractMtlImageRefs(mtlText: string): string[] {
  const refs = new Set<string>();
  for (const line of mtlText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:map_Kd|map_Ka|map_Ks|map_Ns|map_d|map_Bump|bump|disp|decal|refl)\s+(.+)$/i);
    if (!match) continue;
    const tokens = (match[1] ?? "").trim().split(/\s+/);
    const candidate = tokens[tokens.length - 1];
    if (candidate) {
      const base = getBasename(candidate);
      if (base) refs.add(base);
    }
  }
  return Array.from(refs);
}

/**
 * Extract external buffer & image URIs referenced in a .gltf JSON file.
 */
export function extractGltfExternalRefs(gltfJsonText: string): string[] {
  const refs = new Set<string>();
  try {
    const parsed = JSON.parse(gltfJsonText) as {
      buffers?: Array<{ uri?: string }>;
      images?: Array<{ uri?: string }>;
    };
    for (const buf of parsed.buffers ?? []) {
      if (buf.uri && !buf.uri.startsWith("data:")) {
        const base = getBasename(buf.uri);
        if (base) refs.add(base);
      }
    }
    for (const img of parsed.images ?? []) {
      if (img.uri && !img.uri.startsWith("data:")) {
        const base = getBasename(img.uri);
        if (base) refs.add(base);
      }
    }
  } catch {
    // Malformed glTF JSON handled downstream by GLTFLoader
  }
  return Array.from(refs);
}

/**
 * Compute missing textures/companions by comparing referenced filenames against available folder files.
 */
export function findMissingTextures(
  referencedTextures: string[],
  availableFiles: ReadonlyArray<Pick<IngestedFileEntry, "basenameLower">>,
): string[] {
  const availableSet = new Set(availableFiles.map((f) => f.basenameLower));
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const ref of referencedTextures) {
    const lower = getBasename(ref).toLowerCase();
    if (!lower || seen.has(lower)) continue;
    seen.add(lower);
    if (!availableSet.has(lower)) {
      missing.push(getBasename(ref));
    }
  }
  return missing;
}

interface MinimalFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
}

interface MinimalFileSystemFileEntry extends MinimalFileSystemEntry {
  isFile: true;
  file: (success: (file: File) => void, error?: (err: unknown) => void) => void;
}

interface MinimalFileSystemDirectoryReader {
  readEntries: (success: (entries: MinimalFileSystemEntry[]) => void, error?: (err: unknown) => void) => void;
}

interface MinimalFileSystemDirectoryEntry extends MinimalFileSystemEntry {
  isDirectory: true;
  createReader: () => MinimalFileSystemDirectoryReader;
}

async function readAllDirectoryEntries(dirEntry: MinimalFileSystemDirectoryEntry): Promise<MinimalFileSystemEntry[]> {
  const reader = dirEntry.createReader();
  const all: MinimalFileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<MinimalFileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function traverseEntry(entry: MinimalFileSystemEntry, parentPath = ""): Promise<IngestedFileEntry[]> {
  const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
  if (entry.isFile) {
    const fileEntry = entry as MinimalFileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    return [
      {
        relativePath: currentPath,
        basenameLower: file.name.toLowerCase(),
        name: file.name,
        size: file.size,
        file,
      },
    ];
  }
  if (entry.isDirectory) {
    const dirEntry = entry as MinimalFileSystemDirectoryEntry;
    const children = await readAllDirectoryEntries(dirEntry);
    const collected: IngestedFileEntry[] = [];
    for (const child of children) {
      const sub = await traverseEntry(child, currentPath);
      collected.push(...sub);
    }
    return collected;
  }
  return [];
}

async function expandZipEntriesIfNeeded(entries: IngestedFileEntry[]): Promise<IngestedFileEntry[]> {
  if (entries.length === 1 && entries[0]!.basenameLower.endsWith(".zip")) {
    return readZipFileToEntries(entries[0]!.file);
  }
  return entries;
}

/**
 * Read all files from a drag-and-drop DataTransfer (supporting folders via webkitGetAsEntry and .zip archives).
 */
export async function readDroppedItems(dataTransfer: DataTransfer): Promise<IngestedFileEntry[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: MinimalFileSystemEntry[] = [];
  for (const item of items) {
    const withEntry = item as DataTransferItem & { webkitGetAsEntry?: () => MinimalFileSystemEntry | null };
    if (typeof withEntry.webkitGetAsEntry === "function") {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }
  if (entries.length > 0) {
    const results: IngestedFileEntry[] = [];
    for (const entry of entries) {
      const files = await traverseEntry(entry);
      results.push(...files);
    }
    return expandZipEntriesIfNeeded(results);
  }
  return expandZipEntriesIfNeeded(readFileList(dataTransfer.files));
}

/**
 * Read all files from an <input type="file"> FileList (supports webkitdirectory and single .zip / 3D files).
 */
export function readFileList(fileList: FileList | File[]): IngestedFileEntry[] {
  const files = Array.from(fileList);
  return files.map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    return {
      relativePath: rel,
      basenameLower: file.name.toLowerCase(),
      name: file.name,
      size: file.size,
      file,
    };
  });
}

export async function readFileListWithZipSupport(fileList: FileList | File[]): Promise<IngestedFileEntry[]> {
  return expandZipEntriesIfNeeded(readFileList(fileList));
}

const FORMAT_PRIORITY: readonly ModelFormat[] = ["dae", "fbx", "obj", "gltf", "glb", "stl", "ply"];

/**
 * Inspect an ingested file list: locate candidate models (sorted by format priority & size descending),
 * pick the primary model (or explicit override), find companion .mtl / scene.json,
 * and verify referenced textures/buffers exist in the folder or ZIP.
 */
export async function inspectIngestedFolder(
  allFiles: IngestedFileEntry[],
  selectedModelPath?: string,
): Promise<FolderInspectionResult> {
  const modelCandidates: IngestedFileEntry[] = [];
  for (const fmt of FORMAT_PRIORITY) {
    const matched = allFiles
      .filter((f) => detectModelFormat(f.name) === fmt)
      .sort((a, b) => b.size - a.size);
    modelCandidates.push(...matched);
  }

  const primaryModel =
    (selectedModelPath ? modelCandidates.find((m) => m.relativePath === selectedModelPath) : null) ??
    modelCandidates[0] ??
    null;

  const format = primaryModel ? detectModelFormat(primaryModel.name) : null;

  let mtlFile: IngestedFileEntry | null = null;
  if (format === "obj" && primaryModel) {
    const stem = primaryModel.basenameLower.replace(/\.obj$/i, "");
    mtlFile =
      allFiles.find((f) => f.basenameLower === `${stem}.mtl`) ??
      allFiles.find((f) => f.basenameLower.endsWith(".mtl")) ??
      null;
  }

  const sceneJsonFile = allFiles.find((f) => f.basenameLower === "scene.json") ?? null;
  const textureFiles = allFiles.filter((f) => COMPANION_EXT_RE.test(f.basenameLower));

  let referencedTextures: string[] = [];
  if (primaryModel && format === "dae") {
    const xmlText = await primaryModel.file.text();
    referencedTextures = extractColladaImageRefs(xmlText);
  } else if (mtlFile && format === "obj") {
    const mtlText = await mtlFile.file.text();
    referencedTextures = extractMtlImageRefs(mtlText);
  } else if (primaryModel && format === "gltf") {
    const gltfText = await primaryModel.file.text();
    referencedTextures = extractGltfExternalRefs(gltfText);
  }

  const missingTextures = findMissingTextures(referencedTextures, allFiles);

  return {
    allFiles,
    modelCandidates,
    primaryModel,
    format,
    mtlFile,
    sceneJsonFile,
    textureFiles,
    missingTextures,
    referencedTextures,
  };
}
