import { sanitizeOutfitPreset, type SavedOutfitPreset } from "./outfitPresetsStore";

interface CloudOutfitRow {
  id: string;
  name: string;
  description?: string;
  manifest: unknown;
  screenshotUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

function apiBase(): string {
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/+$/, "");
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json() as { error?: string };
    return body.error || `Outfit API returned HTTP ${response.status}`;
  } catch {
    return `Outfit API returned HTTP ${response.status}`;
  }
}

function fromCloud(row: CloudOutfitRow): SavedOutfitPreset | null {
  const manifest = row.manifest && typeof row.manifest === "object"
    ? row.manifest as Record<string, unknown>
    : {};
  const preset = sanitizeOutfitPreset({
    ...manifest,
    id: row.id,
    name: row.name,
    savedAtMs: row.updatedAt ? Date.parse(row.updatedAt) : Date.now(),
  });
  if (!preset) return null;
  return { ...preset, ...(row.screenshotUrl ? { thumbnailUrl: apiBase() + row.screenshotUrl } : {}) };
}

export async function loadCloudOutfits(): Promise<SavedOutfitPreset[]> {
  const response = await fetch(apiBase() + "/api/avatar-outfits", { credentials: "include" });
  if (!response.ok) throw new Error(await readError(response));
  const payload = await response.json() as { outfits?: CloudOutfitRow[] };
  return (payload.outfits ?? []).map(fromCloud).filter((item): item is SavedOutfitPreset => item !== null);
}

export async function saveCloudOutfit(preset: Omit<SavedOutfitPreset, "id" | "savedAtMs"> & { id?: string }): Promise<SavedOutfitPreset> {
  const form = new FormData();
  form.set("name", preset.name);
  form.set("description", "");
  const { thumbnailDataUrl, ...manifest } = preset;
  delete manifest.thumbnailUrl;
  const overlayLayers = Object.values(preset.skinUvOverlays ?? {}).flat();
  if (overlayLayers.some((layer) => layer.assetId.startsWith("local-uv-") || layer.url?.startsWith("data:"))) {
    throw new Error("该穿搭包含本机 UV Overlay 图片；云端 Overlay 资产上传尚未接通，已由调用方保留本机副本。");
  }
  const manifestJson = JSON.stringify({ version: 1, ...manifest });
  if (new TextEncoder().encode(manifestJson).byteLength > 64 * 1024) {
    throw new Error("穿搭数据超过云端 64 KB 限制；请先将贴图保存为云端资产引用。");
  }
  form.set("manifest", manifestJson);
  if (thumbnailDataUrl) {
    const blob = await (await fetch(thumbnailDataUrl)).blob();
    form.set("screenshot", blob, "outfit-preview.jpg");
  }
  const url = preset.id ? `${apiBase()}/api/avatar-outfits/${encodeURIComponent(preset.id)}` : apiBase() + "/api/avatar-outfits";
  const response = await fetch(url, { method: preset.id ? "PUT" : "POST", credentials: "include", body: form });
  if (!response.ok) throw new Error(await readError(response));
  const row = await response.json() as CloudOutfitRow;
  return fromCloud(row) ?? { ...preset, id: row.id, savedAtMs: Date.now() };
}

export async function deleteCloudOutfit(id: string): Promise<void> {
  const response = await fetch(apiBase() + "/api/avatar-outfits/" + encodeURIComponent(id), { method: "DELETE", credentials: "include" });
  if (!response.ok) throw new Error(await readError(response));
}
