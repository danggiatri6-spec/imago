import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addEstateManager,
  fetchRegionEnvironment,
  fetchRegionSettings,
  listManagedSpaces,
  requestRegionRestart,
  updateRegionSettings,
} from "./regionEstateApi";

describe("Region and Estate API", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("lists authenticated Creator spaces", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ spaces: [{ id: "space-1", ownerUserId: "user-1", name: "Island", slug: "island", status: "published", liUsed: 10, liCapacity: 5000 }] }),
    });
    const spaces = await listManagedSpaces({ baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(spaces).toHaveLength(1);
    expect(spaces[0].id).toBe("space-1");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/api/v1/spaces");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "include" });
  });

  it("loads and updates persistent region settings", async () => {
    const settings = { spaceId: "space-1", disableFlying: true, disableScripts: false, disablePhysics: false, allowDamage: false, terrainLayers: [{}, {}, {}, {}], terrainHeightRanges: {}, covenantText: "", covenantUrl: "", updatedAt: "2026-12-21T00:00:00Z", managers: [], bans: [] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ settings }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ settings }) });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    expect((await fetchRegionSettings("space-1", options)).settings.disableFlying).toBe(true);
    await updateRegionSettings("space-1", { disableFlying: true }, options);
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.example.test/api/v1/spaces/space-1/region");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "PATCH", credentials: "include" });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ disableFlying: true });
  });

  it("posts estate manager and queues restart requests", async () => {
    const settings = { spaceId: "space-1", disableFlying: false, disableScripts: false, disablePhysics: false, allowDamage: false, terrainLayers: [{}, {}, {}, {}], terrainHeightRanges: {}, covenantText: "", covenantUrl: "", updatedAt: "2026-12-21T00:00:00Z", managers: [], bans: [] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ settings }) })
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ job: { id: "job-1", status: "pending", requestedAt: "2026-12-21T00:00:00Z" }, message: "restart queued" }) });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    await addEstateManager("space-1", "user-2", options);
    const managerCall = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(managerCall[1].method).toBe("POST");
    expect(JSON.parse(String(managerCall[1].body))).toEqual({ userId: "user-2" });
    const restart = await requestRegionRestart("space-1", options);
    expect(restart.job.status).toBe("pending");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "POST", credentials: "include" });
  });

  it("loads and publishes shared Region EEP assets", async () => {
    const asset = { format: "imago-eep", version: 1, name: "Shared sky", sky: {}, water: {}, dayCycle: [{ id: "a" }, { id: "b" }] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ environment: asset }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ settings: { environment: asset } }) });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    expect(await fetchRegionEnvironment("space-1", options)).toEqual(asset);
    await updateRegionSettings("space-1", { environment: asset }, options);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/api/v1/spaces/space-1/environment");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ environment: asset });
  });
});
