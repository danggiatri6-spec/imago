import type { PlacedWorldObject } from "./favoritesAndSearch";

export interface ImportedGlbAsset {
  id: string;
  name: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  isBlobUrl: boolean;
  importedAtIso: string;
}

export interface GlbValidationResult {
  valid: boolean;
  reason?: string;
}

export const SUPPORTED_MESH_EXTENSIONS = [
  ".glb",
  ".gltf",
  ".obj",
  ".fbx",
  ".stl",
  ".ply",
  ".dae",
  ".3ds",
  ".usdz",
  ".3mf",
  ".amf",
  ".wrl",
] as const;

export const SUPPORTED_MESH_ACCEPT = [
  ...SUPPORTED_MESH_EXTENSIONS,
  "model/gltf-binary",
  "model/gltf+json",
  "model/obj",
  "model/stl",
  "model/vnd.usdz+zip",
].join(",");

export function detectMeshExtension(fileNameOrUrl: string): string | null {
  const clean = fileNameOrUrl.split("?")[0].split("#")[0].trim().toLowerCase();
  for (const ext of SUPPORTED_MESH_EXTENSIONS) {
    if (clean.endsWith(ext)) return ext;
  }
  return null;
}

export function validateMeshFile(fileName: string, sizeBytes: number): GlbValidationResult {
  const ext = detectMeshExtension(fileName);
  if (!ext) {
    return {
      valid: false,
      reason: `不支持的网格格式，支持：${SUPPORTED_MESH_EXTENSIONS.join(" / ")}`,
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      valid: false,
      reason: "所选网格文件为空，无法导入",
    };
  }
  return { valid: true };
}

export function validateMeshUrl(rawUrl: string): GlbValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "请输入有效的 3D 网格模型链接" };
  }
  if (trimmed.toLowerCase().startsWith("blob:")) {
    return { valid: true };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, reason: "模型链接必须以 https:// 或 http:// 开头" };
    }
    if (!detectMeshExtension(parsed.pathname)) {
      return {
        valid: false,
        reason: `链接路径需以支持的网格格式结尾 (${SUPPORTED_MESH_EXTENSIONS.slice(0, 6).join(", ")} 等)`,
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: "模型链接格式不正确" };
  }
}

export function stripMeshExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const ext = detectMeshExtension(trimmed);
  if (!ext) return trimmed || "自定义 3D 模型";
  return trimmed.slice(0, -ext.length) || "自定义 3D 模型";
}

export function validateGlbFile(fileName: string, sizeBytes: number): GlbValidationResult {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith(".glb")) {
    return {
      valid: false,
      reason: "仅支持导入 .glb 格式的 3D 模型文件",
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      valid: false,
      reason: "所选 .glb 文件为空，无法导入",
    };
  }
  return { valid: true };
}

export function validateGlbUrl(rawUrl: string): GlbValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "请输入有效的 .glb 模型链接" };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("blob:")) {
    return { valid: true };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, reason: "模型链接必须以 https:// 或 http:// 开头" };
    }
    if (!parsed.pathname.toLowerCase().endsWith(".glb")) {
      return { valid: false, reason: "链接路径需以 .glb 结尾" };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: "模型链接格式不正确" };
  }
}

export function formatGlbFileSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "远程 GLB";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function stripGlbExtension(fileName: string): string {
  return fileName.trim().replace(/\.glb$/i, "") || "自定义 GLB 模型";
}

export function createPlacedGlbObject(
  asset: ImportedGlbAsset,
  position: { x: number; y: number; z: number },
  instanceSuffix?: string,
): PlacedWorldObject {
  const suffix = instanceSuffix ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    instanceId: `obj-glb-${suffix}`,
    favoriteId: asset.id,
    name: asset.name,
    objectKind: "custom-glb",
    accentHex: "#38bdf8",
    glbUrl: asset.url,
    glbFileName: asset.fileName,
    x: position.x,
    y: position.y,
    z: position.z,
    rotationY: 0,
    scale: 1,
    elevationOffset: 0,
    glow: 0.2,
    walkable: true,
    scriptId: "none",
    description: `创造者导入 GLB 模型 (${asset.fileName})`,
    perms: { modify: true, copy: true, transfer: true },
  };
}
