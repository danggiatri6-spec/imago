export interface CloudSkinRecord {
  id: string;
  ownerUserId: string;
  name: string;
  mimeType: string;
  packageSize: number;
  createdAt: string;
  updatedAt: string;
}

function apiUrl(path: string): string {
  let base = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim();
  while (base.endsWith("/")) base = base.slice(0, -1);
  if (!base) throw new Error("Imago 云端 API 尚未配置，Skin 无法保存到账户。");
  return base + path;
}

async function responseError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await response.json() as { error?: string; message?: string };
    return new Error(body.error || body.message || fallback);
  } catch { return new Error(fallback); }
}

export async function listCloudSkins(): Promise<CloudSkinRecord[]> {
  const response = await fetch(apiUrl("/api/skins"), { credentials: "include", headers: { Accept: "application/json" } });
  if (!response.ok) throw await responseError(response, "读取云端 My Skins 失败。");
  const payload = await response.json() as { skins?: CloudSkinRecord[] };
  return Array.isArray(payload.skins) ? payload.skins : [];
}

export async function uploadCloudSkin(id: string, name: string, mimeType: string, packageBlob: Blob): Promise<CloudSkinRecord> {
  const form = new FormData();
  form.set("id", id);
  form.set("name", name);
  form.set("mimeType", mimeType);
  form.set("file", new File([packageBlob], name.replace(/[\\/:*?"<>|]/g, "_") + ".imskin", { type: "application/vnd.imago.skin+zip" }));
  const response = await fetch(apiUrl("/api/skins"), { method: "POST", credentials: "include", body: form });
  if (!response.ok) throw await responseError(response, "Skin 云端保存失败。");
  return await response.json() as CloudSkinRecord;
}

export async function downloadCloudSkin(id: string): Promise<Blob> {
  const response = await fetch(apiUrl("/api/skins/" + encodeURIComponent(id) + "/file"), { credentials: "include" });
  if (!response.ok) throw await responseError(response, "下载云端 Skin 失败。");
  return await response.blob();
}

export async function deleteCloudSkin(id: string): Promise<void> {
  const response = await fetch(apiUrl("/api/skins/" + encodeURIComponent(id)), { method: "DELETE", credentials: "include" });
  if (!response.ok) throw await responseError(response, "删除云端 Skin 失败。");
}
