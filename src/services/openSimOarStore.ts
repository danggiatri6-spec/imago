export interface StoredOpenSimOarSummary {
  simId: string;
  fileName: string;
  sizeBytes: number;
  importedAt: string;
  regionName: string | null;
  objectXmlCount: number;
  terrainFileCount: number;
  assetFileCount: number;
}

interface StoredOpenSimOar extends StoredOpenSimOarSummary {
  blob: Blob;
}

const DB_NAME = "imago-opensim-oar-library";
const STORE_NAME = "archives";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器不支持 IndexedDB，无法保存 OAR 归档。"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "simId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开 OAR 档案库。"));
  });
}

export async function saveOpenSimOarForSim(
  simId: string,
  file: File,
  summary: Omit<StoredOpenSimOarSummary, "simId" | "fileName" | "sizeBytes" | "importedAt">,
): Promise<StoredOpenSimOarSummary> {
  const db = await openDb();
  const record: StoredOpenSimOar = {
    simId,
    fileName: file.name,
    sizeBytes: file.size,
    importedAt: new Date().toISOString(),
    ...summary,
    blob: file.slice(0, file.size, "application/gzip"),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("无法保存 OAR 归档。"));
    tx.onabort = () => reject(tx.error ?? new Error("OAR 保存已取消。"));
  });
  db.close();
  const { blob: _blob, ...publicRecord } = record;
  return publicRecord;
}

export async function listStoredOpenSimOars(): Promise<StoredOpenSimOarSummary[]> {
  const db = await openDb();
  const records = await new Promise<StoredOpenSimOarSummary[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      resolve((request.result as StoredOpenSimOar[]).map(({ blob: _blob, ...summary }) => summary));
    };
    request.onerror = () => reject(request.error ?? new Error("无法读取 OAR 档案库。"));
  });
  db.close();
  return records.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
}

export async function deleteStoredOpenSimOar(simId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(simId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("无法删除 OAR 归档。"));
  });
  db.close();
}

export async function downloadStoredOpenSimOar(simId: string): Promise<{ blob: Blob; fileName: string } | null> {
  const db = await openDb();
  const record = await new Promise<StoredOpenSimOar | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(simId);
    request.onsuccess = () => resolve(request.result as StoredOpenSimOar | undefined);
    request.onerror = () => reject(request.error ?? new Error("无法读取 OAR 归档。"));
  });
  db.close();
  return record ? { blob: record.blob, fileName: record.fileName } : null;
}
