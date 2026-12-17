export type ShapeModelFormat = "obj" | "dae" | "glb";

export interface ShapeModelStats {
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
}

export interface ShapeAsset extends ShapeModelStats {
  id: string;
  ownerUserId: string;
  name: string;
  format: ShapeModelFormat;
  fileName: string;
  contentType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

function apiOrigin(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
  return configured.trim().replace(/\/+$/, "");
}

function apiUrl(path: string): string {
  const origin = apiOrigin();
  if (!origin) throw new Error("Imago 云端 API 尚未配置，Shape 不能保存到云端。");
  return `${origin}${path}`;
}

async function parseError(response: Response, fallback: string): Promise<Error> {
  try {
    const payload = await response.json() as { error?: string; message?: string };
    return new Error(payload.error || payload.message || fallback);
  } catch {
    return new Error(fallback);
  }
}

export function getShapeModelFormat(fileName: string): ShapeModelFormat {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "obj" || extension === "dae" || extension === "glb") return extension;
  throw new Error("Shape 仅支持 OBJ、DAE 和 GLB 文件。");
}

export function validateShapeModelFile(file: File): ShapeModelFormat {
  const format = getShapeModelFormat(file.name);
  if (file.size < 1 || file.size > 100 * 1024 * 1024) {
    throw new Error("模型文件必须大于 0 且不超过 100 MB。");
  }
  return format;
}

export async function listShapeAssets(): Promise<ShapeAsset[]> {
  const response = await fetch(apiUrl("/api/shapes"), { credentials: "include", headers: { Accept: "application/json" } });
  if (!response.ok) throw await parseError(response, "无法读取云端 My Shapes。");
  const payload = await response.json() as { shapes?: ShapeAsset[] };
  return Array.isArray(payload.shapes) ? payload.shapes : [];
}

export async function saveShapeAsset(file: File, name: string, stats: ShapeModelStats): Promise<ShapeAsset> {
  const format = validateShapeModelFile(file);
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 120) throw new Error("Shape 名称必须为 1–120 个字符。");
  if (!Number.isFinite(stats.meshCount) || stats.meshCount < 1 || !Number.isFinite(stats.vertexCount) || stats.vertexCount < 1) {
    throw new Error("模型没有可保存的网格数据。");
  }
  const form = new FormData();
  form.set("file", file, file.name);
  form.set("name", trimmedName);
  form.set("format", format);
  form.set("stats", JSON.stringify(stats));
  const response = await fetch(apiUrl("/api/shapes"), { method: "POST", credentials: "include", body: form });
  if (!response.ok) throw await parseError(response, "Shape 云端保存失败。");
  return await response.json() as ShapeAsset;
}

export async function downloadShapeAsset(shape: ShapeAsset): Promise<void> {
  const response = await fetch(apiUrl(`/api/shapes/${encodeURIComponent(shape.id)}/file`), { credentials: "include" });
  if (!response.ok) throw await parseError(response, "无法从云端下载 Shape。");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = shape.fileName;
    anchor.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function deleteShapeAsset(id: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/shapes/${encodeURIComponent(id)}`), { method: "DELETE", credentials: "include" });
  if (!response.ok) throw await parseError(response, "无法删除云端 Shape。");
}
