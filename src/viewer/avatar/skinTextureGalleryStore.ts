const DB_NAME = "imago-texture-gallery";
const STORE_NAME = "textures";

export interface SkinTextureAsset {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
  blob: Blob;
}

async function openTextureDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") throw new Error("当前浏览器不支持本地贴图库。");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开贴图库。"));
  });
}

export async function saveSkinTexture(file: File): Promise<SkinTextureAsset> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("仅支持 PNG、JPG 或 WEBP 图片。");
  }
  if (file.size < 1 || file.size > 20 * 1024 * 1024) throw new Error("图片大小必须在 1 byte 到 20 MB 之间。");
  const bitmap = await createImageBitmap(file);
  const width = bitmap.width;
  const height = bitmap.height;
  bitmap.close();
  if (width < 256 || height < 256 || width > 8192 || height > 8192) {
    throw new Error("贴图尺寸需在 256 × 256 至 8192 × 8192 范围内。");
  }
  const record: SkinTextureAsset = {
    id: `texture-${crypto.randomUUID()}`,
    name: file.name.replace(/\\.[^.]+$/, "") || "Untitled texture",
    mimeType: file.type,
    width,
    height,
    createdAt: Date.now(),
    blob: file,
  };
  const db = await openTextureDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("保存贴图失败。"));
      tx.onabort = () => reject(tx.error ?? new Error("保存贴图失败。"));
    });
  } finally {
    db.close();
  }
  return record;
}

export async function listSkinTextures(): Promise<SkinTextureAsset[]> {
  const db = await openTextureDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as SkinTextureAsset[]).sort((a, b) => b.createdAt - a.createdAt));
      request.onerror = () => reject(request.error ?? new Error("读取贴图库失败。"));
    });
  } finally {
    db.close();
  }
}
