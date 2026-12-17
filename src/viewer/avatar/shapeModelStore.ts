export type ShapeModelFormat = "obj" | "dae" | "glb";

export interface ShapeModelStats {
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
}

export interface ShapeAsset extends ShapeModelStats {
  id: string;
  name: string;
  format: ShapeModelFormat;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: number;
  blob: Blob;
}

const DB_NAME = "imago-shape-library";
const STORE_NAME = "shapes";
const MAX_SHAPE_BYTES = 100 * 1024 * 1024;

async function openShapeDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") throw new Error("当前浏览器不支持本地 Shape 库。");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开 Shape 库。"));
  });
}

export function getShapeModelFormat(fileName: string): ShapeModelFormat {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "obj" || extension === "dae" || extension === "glb") return extension;
  throw new Error("Shape 仅支持 OBJ、DAE 和 GLB 文件。");
}

export function validateShapeModelFile(file: File): ShapeModelFormat {
  const format = getShapeModelFormat(file.name);
  if (file.size < 1 || file.size > MAX_SHAPE_BYTES) {
    throw new Error("模型文件必须大于 0 且不超过 100 MB。");
  }
  return format;
}

export async function saveShapeAsset(file: File, name: string, stats: ShapeModelStats): Promise<ShapeAsset> {
  const format = validateShapeModelFile(file);
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 120) throw new Error("Shape 名称必须为 1–120 个字符。");
  if (!Number.isFinite(stats.meshCount) || stats.meshCount < 1 || !Number.isFinite(stats.vertexCount) || stats.vertexCount < 1) {
    throw new Error("模型没有可保存的网格数据。");
  }
  const record: ShapeAsset = {
    id: `shape-${crypto.randomUUID()}`,
    name: trimmedName,
    format,
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    createdAt: Date.now(),
    meshCount: stats.meshCount,
    vertexCount: stats.vertexCount,
    triangleCount: stats.triangleCount,
    blob: file,
  };
  const db = await openShapeDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("保存 Shape 失败。"));
      tx.onabort = () => reject(tx.error ?? new Error("保存 Shape 失败。"));
    });
  } finally {
    db.close();
  }
  return record;
}

export async function listShapeAssets(): Promise<ShapeAsset[]> {
  const db = await openShapeDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as ShapeAsset[]).sort((a, b) => b.createdAt - a.createdAt));
      request.onerror = () => reject(request.error ?? new Error("读取 Shape 库失败。"));
    });
  } finally {
    db.close();
  }
}

export async function deleteShapeAsset(id: string): Promise<void> {
  const db = await openShapeDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("删除 Shape 失败。"));
      tx.onabort = () => reject(tx.error ?? new Error("删除 Shape 失败。"));
    });
  } finally {
    db.close();
  }
}
