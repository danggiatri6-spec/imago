import { getApiBaseUrl } from "./worldApi";

export interface SaveImagoSceneInput {
  sourceSceneId: string;
  title: string;
  description?: string;
  visibility?: "private" | "unlisted" | "public";
  sourceRevision?: string;
  sceneManifest: Record<string, unknown>;
  glb: Blob;
  fileName: string;
}

export interface SaveImagoSceneResult {
  sceneId: string;
  ownerId: string;
  sourceSceneId: string;
  revisionNumber: number;
  status: string;
  visibility: string;
  created: boolean;
  assetPath: string;
  sha256: string;
  message: string;
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = await response.json() as { detail?: string; error?: string; message?: string };
    return payload.detail || payload.error || payload.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

/**
 * Save the current Imago world into InRealm Cloud. The browser never receives
 * either service's shared signing secret or a long-lived owner API key.
 */
export async function saveImagoSceneToInRealm(input: SaveImagoSceneInput): Promise<SaveImagoSceneResult> {
  const imagoApi = getApiBaseUrl();
  const tokenResponse = await fetch(`${imagoApi}/api/inrealm/export-token`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ sourceSceneId: input.sourceSceneId }),
  });
  if (!tokenResponse.ok) {
    throw new Error(`Imago authorization failed: ${await readError(tokenResponse)}`);
  }
  const tokenPayload = await tokenResponse.json() as { token?: string; tokenType?: string };
  if (!tokenPayload.token || tokenPayload.tokenType !== "Bearer") {
    throw new Error("Imago API returned an invalid InRealm export authorization.");
  }

  const metadata = {
    sourceSceneId: input.sourceSceneId,
    sourceRevision: input.sourceRevision ?? "current",
    title: input.title,
    description: input.description ?? "",
    visibility: input.visibility ?? "private",
    sceneManifest: input.sceneManifest,
  };
  const form = new FormData();
  form.append("metadata_json", JSON.stringify(metadata));
  form.append("file", input.glb, input.fileName || "imago-scene.glb");

  const viewerApi = (
    (import.meta.env.VITE_INREALM_VIEWER_API_BASE_URL as string | undefined) ??
    "https://viewer.inrealm.cc"
  ).trim().replace(/\/+$/, "");
  const response = await fetch(`${viewerApi}/api/v1/integrations/imago/scenes`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenPayload.token}`, Accept: "application/json" },
    body: form,
  });
  if (!response.ok) {
    throw new Error(`InRealm scene save failed: ${await readError(response)}`);
  }
  return await response.json() as SaveImagoSceneResult;
}
