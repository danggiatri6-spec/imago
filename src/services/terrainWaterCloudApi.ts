export interface InRealmCloudScene {
  id: string;
  title: string;
  current_revision: number;
  approved_revision?: number;
}

export interface TerrainWaterRevisionResult {
  scene_id: string;
  revision_number: number;
  manifest: Record<string, unknown>;
  created_at: string;
}

function apiUrl(base: string, path: string): string {
  const normalized = base.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error("Cloud API Base 必须以 http:// 或 https:// 开头");
  }
  return normalized + path;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json() as { detail?: unknown; message?: unknown };
    if (typeof body.detail === "string") return body.detail;
    if (typeof body.message === "string") return body.message;
  } catch {
    // Fall through to a stable status message.
  }
  return `Cloud API 请求失败（HTTP ${response.status}）`;
}

export async function listInRealmCloudScenes(base: string, ownerApiKey: string): Promise<InRealmCloudScene[]> {
  if (!ownerApiKey.trim()) throw new Error("请填写 Owner API Key");
  const response = await fetch(apiUrl(base, "/api/v1/scenes"), {
    method: "GET",
    headers: { "X-API-Key": ownerApiKey.trim(), Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error("Cloud API 返回的场景列表格式无效");
  return payload.filter((item): item is InRealmCloudScene =>
    Boolean(item && typeof item === "object" &&
      typeof (item as InRealmCloudScene).id === "string" &&
      typeof (item as InRealmCloudScene).title === "string" &&
      typeof (item as InRealmCloudScene).current_revision === "number"),
  );
}

export async function uploadTerrainWaterRevision(
  base: string,
  ownerApiKey: string,
  sceneId: string,
  files: { sceneJson: string; waterJson: string; heightmap: Blob; splatmap: Blob },
): Promise<TerrainWaterRevisionResult> {
  if (!ownerApiKey.trim()) throw new Error("请填写 Owner API Key");
  if (!sceneId.trim()) throw new Error("请选择目标 Scene");
  const body = new FormData();
  body.append("scene_json", new Blob([files.sceneJson], { type: "application/json" }), "scene.json");
  body.append("water_json", new Blob([files.waterJson], { type: "application/json" }), "water.json");
  body.append("heightmap", files.heightmap, "heightmap.png");
  body.append("splatmap", files.splatmap, "splatmap.png");
  const response = await fetch(apiUrl(base, `/api/v1/scenes/${encodeURIComponent(sceneId)}/terrain-water`), {
    method: "POST",
    headers: { "X-API-Key": ownerApiKey.trim(), Accept: "application/json" },
    body,
  });
  if (!response.ok) throw new Error(await readError(response));
  return await response.json() as TerrainWaterRevisionResult;
}
