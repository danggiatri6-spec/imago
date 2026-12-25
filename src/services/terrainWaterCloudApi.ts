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

export interface ScenePackCloudAsset {
  path: string;
  file: Blob;
  filename?: string;
}

export async function uploadTerrainWaterRevision(
  base: string,
  ownerApiKey: string,
  sceneId: string,
  files: { sceneJson: string; waterJson: string; heightmap: Blob; splatmap: Blob; assets?: ScenePackCloudAsset[] },
): Promise<TerrainWaterRevisionResult> {
  if (!ownerApiKey.trim()) throw new Error("请填写 Owner API Key");
  if (!sceneId.trim()) throw new Error("请选择目标 Scene");

  // Validate the complete sceneDocument asset manifest before uploading any
  // bytes, so a mismatched declaration cannot leave orphaned cloud assets.
  let sceneDocument: { version?: unknown; assets?: unknown };
  try {
    sceneDocument = JSON.parse(files.sceneJson) as { version?: unknown; assets?: unknown };
  } catch {
    throw new Error("Scene Pack v2 scene.json 不是有效 JSON");
  }
  if (!sceneDocument || sceneDocument.version !== 2) {
    throw new Error("scene.json 必须是 Scene Pack v2 文档");
  }
  const declaredAssets = sceneDocument.assets ?? [];
  if (!Array.isArray(declaredAssets)) throw new Error("scene.json assets 必须是数组");
  const suppliedAssets = files.assets ?? [];
  if (declaredAssets.length !== suppliedAssets.length) {
    throw new Error("scene.json 资产声明与上传文件数量不一致");
  }
  const declaredByPath = new Map<string, string>();
  for (const item of declaredAssets) {
    if (!item || typeof item !== "object" ||
        typeof (item as { path?: unknown }).path !== "string" ||
        typeof (item as { contentType?: unknown }).contentType !== "string") {
      throw new Error("scene.json 中存在无效资产声明");
    }
    const row = item as { path: string; contentType: string };
    if (declaredByPath.has(row.path)) throw new Error(`scene.json 资产路径重复：${row.path}`);
    declaredByPath.set(row.path, row.contentType);
  }

  // Scene Pack v2 declares optional model assets in sceneDocument.assets.
  // Upload them first: Cloud validates their ownership/storage presence while
  // creating the immutable revision in the terrain-water request below.
  const seenAssetPaths = new Set<string>();
  for (const asset of files.assets ?? []) {
    const path = asset.path.trim();
    const segments = path.split("/");
    if (!path || path.startsWith("/") || path.includes("\\") ||
        segments.some((part) => !part || part === "." || part === "..") ||
        !path.startsWith("assets/models/") || !/\.(glb|gltf)$/i.test(path)) {
      throw new Error(`Scene Pack 资产路径无效：${asset.path}`);
    }
    if (seenAssetPaths.has(path)) throw new Error(`Scene Pack 资产路径重复：${path}`);
    seenAssetPaths.add(path);
    if (!declaredByPath.has(path)) throw new Error(`上传文件未在 scene.json 中声明：${path}`);
    if (declaredByPath.get(path) !== (asset.file.type || declaredByPath.get(path))) {
      throw new Error(`scene.json 资产类型与文件不匹配：${path}`);
    }
    const encodedPath = segments.map(encodeURIComponent).join("/");
    const assetBody = new FormData();
    const filename = asset.filename || segments[segments.length - 1];
    assetBody.append("file", asset.file, filename);
    const assetResponse = await fetch(
      apiUrl(base, `/api/v1/scenes/${encodeURIComponent(sceneId)}/assets/${encodedPath}`),
      {
        method: "PUT",
        headers: { "X-API-Key": ownerApiKey.trim(), Accept: "application/json" },
        body: assetBody,
      },
    );
    if (!assetResponse.ok) throw new Error(await readError(assetResponse));
  }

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
