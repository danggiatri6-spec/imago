import { MAKEHUMAN_UV_STANDARD, type MakeHumanAssetEntry } from "./makehumanCatalogue";
import { createImSkinPackage, readImSkinPackage } from "./imSkinPackage";
import { deleteCloudSkin, downloadCloudSkin, listCloudSkins, uploadCloudSkin } from "../../services/skinCloudApi";

const urls = new Map<string, string>();
const packages = new Map<string, Blob>();

export interface CustomMakeHumanSkin {
  id: string;
  name: string;
  mimeType: string;
  createdAt: number;
}

function registerSkinBlob(id: string, blob: Blob, packageBlob: Blob = blob): void {
  const previous = urls.get(id);
  if (previous) URL.revokeObjectURL(previous);
  urls.set(id, URL.createObjectURL(blob));
  packages.set(id, packageBlob);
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
  await uploadCloudSkin(id, displayName, file.type, packageBlob);
  registerSkinBlob(id, file);
  return { id, name: displayName, mimeType: file.type, createdAt };
}

export async function importCustomMakeHumanSkinPackage(file: File): Promise<CustomMakeHumanSkin> {
  const { manifest, texture } = await readImSkinPackage(file);
  return saveCustomMakeHumanSkin(texture, manifest.name);
}

/** Register an administrator-published .imskin without copying it into the user's legacy skin bucket. */
export async function registerPlatformMakeHumanSkinAsset(
  platformAssetId: string,
  name: string,
  packageBlob: Blob,
): Promise<CustomMakeHumanSkin> {
  if (!/^[0-9a-f-]{36}$/i.test(platformAssetId)) throw new Error("平台 Skin 资产 ID 无效。");
  const packageFile = new File([packageBlob], name.replace(/[\\/]/g, "_") + ".imskin", { type: "application/vnd.imago.skin+zip" });
  const { manifest, texture } = await readImSkinPackage(packageFile);
  if (manifest.name !== name) throw new Error("平台 Skin 名称与 .imskin manifest 不一致。");
  const id = "mh-custom-skin-platform-" + platformAssetId;
  registerSkinBlob(id, texture, packageBlob);
  return { id, name, mimeType: texture.type, createdAt: Date.now() };
}

export async function exportCustomMakeHumanSkin(id: string): Promise<Blob | null> {
  const cached = packages.get(id);
  if (cached) return cached;
  const blob = await downloadCloudSkin(id);
  packages.set(id, blob);
  return blob;
}

export async function listCustomMakeHumanSkins(): Promise<CustomMakeHumanSkin[]> {
  const records = await listCloudSkins();
  return records.map((record) => ({ id: record.id, name: record.name, mimeType: record.mimeType, createdAt: new Date(record.createdAt).getTime() }));
}

export async function hydrateCustomMakeHumanSkinUrls(): Promise<CustomMakeHumanSkin[]> {
  const records = await listCloudSkins();
  const hydrated: CustomMakeHumanSkin[] = [];
  for (const record of records) {
    const packageBlob = await downloadCloudSkin(record.id);
    const packageFile = new File([packageBlob], record.name + ".imskin", { type: "application/vnd.imago.skin+zip" });
    const { manifest, texture } = await readImSkinPackage(packageFile);
    if (manifest.id !== record.id || manifest.name !== record.name) throw new Error("云端 Skin 元数据与 .imskin 包不一致：" + record.name);
    registerSkinBlob(record.id, texture);
    hydrated.push({ id: record.id, name: record.name, mimeType: texture.type, createdAt: new Date(record.createdAt).getTime() });
  }
  return hydrated;
}

export async function removeCustomMakeHumanSkin(id: string): Promise<void> {
  await deleteCloudSkin(id);
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
  packages.delete(id);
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
