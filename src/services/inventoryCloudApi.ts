import type { ObjectInventoryItem, ObjectScriptLanguage } from "../viewer/social/favoritesAndSearch";

export interface CloudInventoryRecord {
  id: string;
  ownerUserId: string;
  objectId: string;
  itemType: "script" | "notecard";
  scriptLanguage: ObjectScriptLanguage;
  name: string;
  content: string;
  allowCopy: boolean;
  allowModify: boolean;
  allowTransfer: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

function apiUrl(path: string, baseUrl?: string): string {
  let base = (baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim();
  while (base.endsWith("/")) base = base.slice(0, -1);
  if (!base) throw new Error("Imago 云端 API 尚未配置，物体内容无法同步到账户。");
  return base + path;
}

async function request<T>(path: string, init: RequestInit = {}, options: InventoryApiOptions = {}): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetchImpl(apiUrl(path, options.baseUrl), {
    ...init,
    credentials: "include",
    headers,
  });
  if (!response.ok) {
    let message = "Imago 云端物体库存请求失败。";
    try {
      const body = await response.json() as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch { /* retain fallback */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

function toLocalItem(record: CloudInventoryRecord): ObjectInventoryItem {
  return {
    id: record.id,
    kind: record.itemType,
    name: record.name,
    ...(record.itemType === "script"
      ? { language: record.scriptLanguage, source: record.content, running: false }
      : { body: record.content }),
    permissions: { copy: record.allowCopy, modify: record.allowModify, transfer: record.allowTransfer },
    updatedAt: Date.parse(record.updatedAt) || Date.now(),
  };
}

function toPayload(item: ObjectInventoryItem) {
  return {
    itemType: item.kind,
    scriptLanguage: item.kind === "script" ? item.language ?? "lsl" : "lsl",
    name: item.name,
    content: item.kind === "script" ? item.source ?? "" : item.body ?? "",
    allowCopy: item.permissions?.copy ?? true,
    allowModify: item.permissions?.modify ?? true,
    allowTransfer: item.permissions?.transfer ?? false,
  };
}

export async function listObjectCloudInventory(objectId: string, options: InventoryApiOptions = {}): Promise<ObjectInventoryItem[]> {
  const query = new URLSearchParams({ objectId });
  const payload = await request<{ items?: CloudInventoryRecord[] }>(`/api/inventory?${query.toString()}`, {}, options);
  return Array.isArray(payload.items) ? payload.items.map(toLocalItem) : [];
}

export async function listAccountCloudInventory(options: InventoryApiOptions = {}): Promise<ObjectInventoryItem[]> {
  const payload = await request<{ items?: CloudInventoryRecord[] }>("/api/inventory?scope=account", {}, options);
  return Array.isArray(payload.items) ? payload.items.map(toLocalItem) : [];
}

export async function attachAccountCloudInventoryItem(id: string, objectId: string, options: InventoryApiOptions = {}): Promise<ObjectInventoryItem> {
  const record = await request<CloudInventoryRecord>(`/api/inventory/${encodeURIComponent(id)}/attach`, {
    method: "POST",
    body: JSON.stringify({ objectId }),
  }, options);
  return toLocalItem(record);
}

export async function createObjectCloudInventoryItem(objectId: string, item: ObjectInventoryItem, options: InventoryApiOptions = {}): Promise<ObjectInventoryItem> {
  const record = await request<CloudInventoryRecord>("/api/inventory", {
    method: "POST",
    body: JSON.stringify({ ...toPayload(item), objectId }),
  }, options);
  return toLocalItem(record);
}

export async function updateObjectCloudInventoryItem(id: string, item: ObjectInventoryItem, options: InventoryApiOptions = {}): Promise<ObjectInventoryItem> {
  const record = await request<CloudInventoryRecord>(`/api/inventory/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      name: item.name,
      content: item.kind === "script" ? item.source ?? "" : item.body ?? "",
      allowCopy: item.permissions?.copy ?? true,
      allowModify: item.permissions?.modify ?? true,
      allowTransfer: item.permissions?.transfer ?? false,
    }),
  }, options);
  return toLocalItem(record);
}

export async function deleteObjectCloudInventoryItem(id: string, options: InventoryApiOptions = {}): Promise<void> {
  await request<void>(`/api/inventory/${encodeURIComponent(id)}`, { method: "DELETE" }, options);
}

export async function transferObjectCloudInventoryItem(id: string, recipientEmail: string, options: InventoryApiOptions = {}): Promise<{ item: ObjectInventoryItem; mode: "copy" | "move" }> {
  const result = await request<{ item: CloudInventoryRecord; mode: "copy" | "move" }>(
    `/api/inventory/${encodeURIComponent(id)}/transfer`,
    { method: "POST", body: JSON.stringify({ recipientEmail }) },
    options,
  );
  if (result.mode !== "copy" && result.mode !== "move") throw new Error("云端返回了未知的物品转移模式。");
  return { item: toLocalItem(result.item), mode: result.mode };
}


export async function uploadUnifiedInventoryAsset(
  assetType: Extract<UnifiedInventoryRecord["assetType"], "clothing" | "object" | "landmark" | "texture" | "material" | "animation" | "sound" | "gesture" | "snapshot">,
  name: string,
  file: File,
  category = "",
  options: InventoryApiOptions = {},
): Promise<UnifiedInventoryRecord> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const form = new FormData();
  form.set("assetType", assetType);
  form.set("name", name);
  form.set("category", category);
  form.set("file", file, file.name);
  const response = await fetchImpl(apiUrl("/api/inventory/assets", options.baseUrl), {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json" },
    body: form,
  });
  if (!response.ok) {
    let message = "Imago 云端资产上传失败。";
    try {
      const body = await response.json() as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch { /* retain fallback */ }
    throw new Error(message);
  }
  return await response.json() as UnifiedInventoryRecord;
}

export interface InventoryFolderRecord {
  id: string;
  parentId?: string;
  folderKey: string;
  name: string;
  isSystem: boolean;
  isDefault?: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedInventoryRecord {
  id: string;
  folderId?: string;
  assetType: "object-script" | "object-notecard" | "inrealm-decor" | "shape" | "skin" | "clothing" | "object" | "landmark" | "texture" | "material" | "animation" | "sound" | "gesture" | "snapshot";
  contentType?: string;
  format?: string;
  fileName?: string;
  size?: number;
  name: string;
  content?: string;
  assetId?: string;
  assetUrl?: string;
  thumbnailUrl?: string;
  category?: string;
  allowCopy: boolean;
  allowModify: boolean;
  allowTransfer: boolean;
  isTrashed: boolean;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listInventoryFolders(options: InventoryApiOptions = {}): Promise<InventoryFolderRecord[]> {
  const payload = await request<{ folders?: InventoryFolderRecord[] }>("/api/inventory/folders", {}, options);
  return Array.isArray(payload.folders) ? payload.folders : [];
}

export async function createInventoryFolder(
  name: string,
  parentId?: string,
  options: InventoryApiOptions = {},
): Promise<InventoryFolderRecord> {
  return request<InventoryFolderRecord>("/api/inventory/folders", {
    method: "POST",
    body: JSON.stringify({ name, ...(parentId ? { parentId } : {}) }),
  }, options);
}

export async function listUnifiedInventory(options: InventoryApiOptions = {}): Promise<UnifiedInventoryRecord[]> {
  const payload = await request<{ items?: UnifiedInventoryRecord[] }>("/api/inventory/unified", {}, options);
  return Array.isArray(payload.items) ? payload.items : [];
}

export async function downloadUnifiedInventoryAsset(
  item: UnifiedInventoryRecord,
  options: InventoryApiOptions = {},
): Promise<Blob> {
  const path = item.assetType === "shape"
    ? `/api/shapes/${encodeURIComponent(item.id)}/file`
    : item.assetType === "skin"
      ? `/api/skins/${encodeURIComponent(item.id)}/file`
      : ["clothing", "object", "landmark", "texture", "material", "animation", "sound", "gesture", "snapshot"].includes(item.assetType)
        ? `/api/inventory/assets/${encodeURIComponent(item.id)}/file`
        : null;
  if (!path) throw new Error("该库存类型不支持文件下载。");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await fetchImpl(apiUrl(path, options.baseUrl), {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/octet-stream" },
  });
  if (!response.ok) {
    let message = "无法下载云端资产。";
    try {
      const body = await response.json() as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch { /* keep fallback */ }
    throw new Error(message);
  }
  return response.blob();
}

export async function moveUnifiedInventoryItem(
  assetType: UnifiedInventoryRecord["assetType"],
  id: string,
  folderId: string,
  options: InventoryApiOptions = {},
): Promise<void> {
  await request<void>(`/api/inventory/unified/${encodeURIComponent(assetType)}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ folderId }),
  }, options);
}
