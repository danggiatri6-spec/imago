import { MAKEHUMAN_UV_STANDARD, type MakeHumanAssetEntry } from "./makehumanCatalogue";
import { createImSkinPackage, readImSkinPackage } from "./imSkinPackage";

const DB_NAME = "imago-makehuman-skins";
const STORE_NAME = "skins";
const urls = new Map<string, string>();

export interface CustomMakeHumanSkin {
  id: string;
  name: string;
  mimeType: string;
  createdAt: number;
}

interface StoredSkin extends CustomMakeHumanSkin {
  blob: Blob;
  packageBlob: Blob;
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
  const bitmap = await createImageBitmap(file);
  const width = bitmap.width;
  const height = bitmap.height;
  bitmap.close();
  const id = `mh-custom-skin-${crypto.randomUUID()}`;
  const createdAt = Date.now();
  const displayName = name.trim() || file.name.replace(/\.[^.]+$/, "") || "MakeHuman Skin";
  const packageBlob = await createImSkinPackage(file, { id, name: displayName, width, height, createdAt });
  const record: StoredSkin = {
    id, name: displayName, mimeType: file.type, createdAt,
    blob: file, packageBlob,
  };
  await withStore("readwrite", (store) => store.put(record));
  registerCustomMakeHumanSkinUrl(id, URL.createObjectURL(file));
  return { id, name: displayName, mimeType: file.type, createdAt };
}

export async function importCustomMakeHumanSkinPackage(file: File): Promise<CustomMakeHumanSkin> {
  const { manifest, texture } = await readImSkinPackage(file);
  return saveCustomMakeHumanSkin(texture, manifest.name);
}

export async function exportCustomMakeHumanSkin(id: string): Promise<Blob | null> {
  const record = await withStore<StoredSkin | undefined>("readonly", (store) => store.get(id));
  return record?.packageBlob ?? null;
}

export async function listCustomMakeHumanSkins(): Promise<CustomMakeHumanSkin[]> {
  const records = await withStore<StoredSkin[]>("readonly", (store) => store.getAll());
  return records.map(({ id, name, mimeType, createdAt }) => ({ id, name, mimeType, createdAt }));
}

export async function hydrateCustomMakeHumanSkinUrls(): Promise<CustomMakeHumanSkin[]> {
  const db = await openDb();
  const records = await new Promise<StoredSkin[]>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as StoredSkin[]);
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
  return { id, name, category: "skins", diffusePath: `custom://${id}`, uvStandard: MAKEHUMAN_UV_STANDARD, license: "User uploaded" };
}
