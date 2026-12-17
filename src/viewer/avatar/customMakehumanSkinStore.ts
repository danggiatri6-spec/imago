import type { MakeHumanAssetEntry } from "./makehumanCatalogue";

const DB_NAME = "imago-makehuman-skins";
const STORE_NAME = "skins";
const urls = new Map<string, string>();

export interface CustomMakeHumanSkin {
  id: string;
  name: string;
  mimeType: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser does not support local skin storage.")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open skin storage."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const request = action(tx.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Skin storage request failed."));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Skin storage transaction failed.")); };
  });
}

export async function saveCustomMakeHumanSkin(file: File, name: string): Promise<CustomMakeHumanSkin> {
  const id = `mh-custom-skin-${crypto.randomUUID()}`;
  const record = { id, name: name.trim() || file.name.replace(/\\.[^.]+$/, ""), mimeType: file.type, createdAt: Date.now(), blob: file };
  await withStore("readwrite", (store) => store.put(record));
  registerCustomMakeHumanSkinUrl(id, URL.createObjectURL(file));
  return { id, name: record.name, mimeType: record.mimeType, createdAt: record.createdAt };
}

export async function listCustomMakeHumanSkins(): Promise<CustomMakeHumanSkin[]> {
  const records = await withStore<Array<{ id: string; name: string; mimeType: string; createdAt: number }>>("readonly", (store) => store.getAll());
  return records.map(({ id, name, mimeType, createdAt }) => ({ id, name, mimeType, createdAt }));
}

export async function hydrateCustomMakeHumanSkinUrls(): Promise<CustomMakeHumanSkin[]> {
  const db = await openDb();
  const records = await new Promise<Array<{ id: string; name: string; mimeType: string; createdAt: number; blob: Blob }>>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  for (const record of records) registerCustomMakeHumanSkinUrl(record.id, URL.createObjectURL(record.blob));
  return records.map(({ id, name, mimeType, createdAt }) => ({ id, name, mimeType, createdAt }));
}

export function registerCustomMakeHumanSkinUrl(id: string, url: string): void {
  const previous = urls.get(id);
  if (previous && previous !== url) URL.revokeObjectURL(previous);
  urls.set(id, url);
}

export function getCustomMakeHumanSkinUrl(id: string): string | undefined { return urls.get(id); }

export function createCustomMakeHumanSkinEntry(id: string, name: string): MakeHumanAssetEntry {
  return { id, name, category: "skins", diffusePath: `custom://${id}`, license: "User uploaded" };
}
