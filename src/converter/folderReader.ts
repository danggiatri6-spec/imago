/**
 * Pure-frontend folder ingestion & preflight inspector for Second Life DAE / OBJ / GLB uploads.
 * - Supports drag-and-drop folders via webkitGetAsEntry() with looped readEntries() (fixes Chrome 100-entry cap)
 * - Supports <input type="file" webkitdirectory multiple>
 * - Sorts multiple .dae files by size descending (largest primary model selected by default)
 * - Parses COLLADA <library_images> -> <image> -> <init_from> to detect missing textures before conversion
 */

export type ModelFormat = "dae" | "obj" | "glb";
export type ExhibitCategory = "building" | "foliage" | "other";

export interface IngestedFileEntry {
  /** Normalized relative path inside the dropped/selected folder */
  relativePath: string;
  /** Lowercase basename used for texture lookup */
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
  /** Candidate primary model files sorted by size descending */
  modelCandidates: IngestedFileEntry[];
  /** Default selected primary model (largest .dae > .obj > .glb) */
  primaryModel: IngestedFileEntry | null;
  /** Detected model format of primaryModel */
  format: ModelFormat | null;
  /** Optional matching .mtl file for .obj models */
  mtlFile: IngestedFileEntry | null;
  /** Optional scene.json for interactive exhibits */
  sceneJsonFile: IngestedFileEntry | null;
  /** Texture / image files available in the folder */
  textureFiles: IngestedFileEntry[];
  /** Missing texture filenames referenced by the selected .dae (or .mtl) */
  missingTextures: string[];
  /** Texture filenames referenced by the model */
  referencedTextures: string[];
}

const TEXTURE_EXT_RE = /\.(png|jpe?g|webp|tga|bmp|gif|avif)$/i;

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
  if (lower.endsWith(".glb")) return "glb";
  return null;
}

/**
 * Extract texture filenames referenced in COLLADA XML:
 * <library_images> -> <image> -> <init_from>
 * Uses a resilient regex + XML-safe extraction so it works identically in browser & Node tests.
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
      if (!rawText) continue;
      // Ignore data URIs
      if (rawText.startsWith("data:")) continue;
      const base = getBasename(rawText);
      if (base) refs.add(base);
    }
  }
  return Array.from(refs);
}

/**
 * Extract texture filenames referenced in Wavefront MTL files (map_Kd, map_Bump, map_d, etc.).
 */
export function extractMtlImageRefs(mtlText: string): string[] {
  const refs = new Set<string>();
  for (const line of mtlText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:map_Kd|map_Ka|map_Ks|map_Ns|map_d|map_Bump|bump|disp|decal|refl)\s+(.+)$/i);
    if (!match) continue;
    // Strip optional MTL flags like -s 1 1 1 or -bm 0.5 by taking the last token or path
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
 * Compute missing textures by comparing referenced filenames against available folder files (case-insensitive basename).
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

/**
 * Exhaustively read all entries in a FileSystemDirectoryEntry.
 * Loops readEntries() until an empty batch is returned (fixes Chrome's 100-entry limit per call).
 */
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

/**
 * Read all files from a drag-and-drop DataTransfer (supporting entire folders via webkitGetAsEntry).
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
    return results;
  }
  // Fallback when webkitGetAsEntry is unavailable
  return readFileList(dataTransfer.files);
}

/**
 * Read all files from an <input type="file" webkitdirectory multiple> FileList.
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

/**
 * Inspect an ingested file list: locate candidate models (sorted largest first),
 * pick the primary model (or explicit override), find companion .mtl / scene.json,
 * and verify referenced textures exist in the folder.
 */
export async function inspectIngestedFolder(
  allFiles: IngestedFileEntry[],
  selectedModelPath?: string,
): Promise<FolderInspectionResult> {
  const daeFiles = allFiles.filter((f) => f.basenameLower.endsWith(".dae")).sort((a, b) => b.size - a.size);
  const objFiles = allFiles.filter((f) => f.basenameLower.endsWith(".obj")).sort((a, b) => b.size - a.size);
  const glbFiles = allFiles.filter((f) => f.basenameLower.endsWith(".glb")).sort((a, b) => b.size - a.size);

  // Preserve format priority (.dae > .obj > .glb) while sorting largest-first within each group
  const modelCandidates = [...daeFiles, ...objFiles, ...glbFiles];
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
  const textureFiles = allFiles.filter((f) => TEXTURE_EXT_RE.test(f.basenameLower));

  let referencedTextures: string[] = [];
  if (primaryModel && format === "dae") {
    const xmlText = await primaryModel.file.text();
    referencedTextures = extractColladaImageRefs(xmlText);
  } else if (mtlFile && format === "obj") {
    const mtlText = await mtlFile.file.text();
    referencedTextures = extractMtlImageRefs(mtlText);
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
