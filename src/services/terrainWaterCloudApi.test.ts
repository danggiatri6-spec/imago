import { afterEach, describe, expect, it, vi } from "vitest";
import { listInRealmCloudScenes, uploadTerrainWaterRevision } from "./terrainWaterCloudApi";

afterEach(() => vi.unstubAllGlobals());

describe("terrainWaterCloudApi", () => {
  it("loads only scenes belonging to the supplied Owner API key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { id: "scene_1", title: "Island", current_revision: 2 },
      { id: "ignored", title: "Invalid row" },
    ]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const scenes = await listInRealmCloudScenes("https://viewer.inrealm.cc/", "owner-secret");

    expect(scenes).toEqual([{ id: "scene_1", title: "Island", current_revision: 2 }]);
    expect(fetchMock).toHaveBeenCalledWith("https://viewer.inrealm.cc/api/v1/scenes", expect.objectContaining({
      method: "GET",
      headers: { "X-API-Key": "owner-secret", Accept: "application/json" },
      cache: "no-store",
    }));
  });

  it("uploads v2 JSON and PNG files as multipart without exposing the key in the URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      scene_id: "scene_1", revision_number: 3, manifest: { formatVersion: 2 }, created_at: "2026-12-25T00:00:00Z",
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadTerrainWaterRevision("https://viewer.inrealm.cc", "owner-secret", "scene_1", {
      sceneJson: JSON.stringify({ version: 2 }),
      waterJson: JSON.stringify({ ocean: {}, lakes: [], streams: [] }),
      heightmap: new Blob(["height"], { type: "image/png" }),
      splatmap: new Blob(["splat"], { type: "image/png" }),
    });

    expect(result.revision_number).toBe(3);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://viewer.inrealm.cc/api/v1/scenes/scene_1/terrain-water");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-API-Key"]).toBe("owner-secret");
    expect(init.body).toBeInstanceOf(FormData);
    const body = init.body as FormData;
    expect(body.get("scene_json")).toBeInstanceOf(File);
    expect(body.get("water_json")).toBeInstanceOf(File);
    expect(body.get("heightmap")).toBeInstanceOf(File);
    expect(body.get("splatmap")).toBeInstanceOf(File);
  });

  it("uploads declared GLB assets before creating the v2 terrain revision", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ asset_path: "assets/models/house.glb" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        scene_id: "scene_1", revision_number: 4, manifest: { formatVersion: 2 }, created_at: "2026-12-25T00:00:00Z",
      }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadTerrainWaterRevision("https://viewer.inrealm.cc", "owner-secret", "scene_1", {
      sceneJson: JSON.stringify({ version: 2, assets: [{ path: "assets/models/house.glb", contentType: "model/gltf-binary" }] }),
      waterJson: JSON.stringify({ ocean: {}, lakes: [], streams: [] }),
      heightmap: new Blob(["height"], { type: "image/png" }),
      splatmap: new Blob(["splat"], { type: "image/png" }),
      assets: [{ path: "assets/models/house.glb", file: new Blob(["glb"], { type: "model/gltf-binary" }) }],
    });

    expect(result.revision_number).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [assetUrl, assetInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(assetUrl).toBe("https://viewer.inrealm.cc/api/v1/scenes/scene_1/assets/assets/models/house.glb");
    expect(assetInit.method).toBe("PUT");
    expect((assetInit.body as FormData).get("file")).toBeInstanceOf(File);
    const [revisionUrl, revisionInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(revisionUrl).toBe("https://viewer.inrealm.cc/api/v1/scenes/scene_1/terrain-water");
    expect(revisionInit.method).toBe("POST");
  });

  it("rejects an empty API key before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(listInRealmCloudScenes("https://viewer.inrealm.cc", " ")).rejects.toThrow("Owner API Key");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
