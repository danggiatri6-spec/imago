import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addParcelAccessEntry,
  bootstrapSpaceParcels,
  isCloudSpaceId,
  joinSpaceParcels,
  listSpaceParcels,
  removeParcelAccessEntry,
  subdivideSpaceParcel,
  updateSpaceParcel,
} from "./landParcelApi";

const spaceId = "123e4567-e89b-42d3-a456-426614174000";
const parcel = {
  id: "123e4567-e89b-42d3-a456-426614174001",
  name: "Main",
  owner: "owner",
  minX: -16, maxX: 16, minZ: -16, maxZ: 16,
  forSale: false, price: 0,
  flags: { allowBuild: true, allowFly: true, allowScripts: true, safeZone: false, publicEntry: true },
};

describe("land parcel API", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("recognizes UUID-backed cloud Spaces only", () => {
    expect(isCloudSpaceId(spaceId)).toBe(true);
    expect(isCloudSpaceId("demo-sandbox-1024")).toBe(false);
    expect(isCloudSpaceId("123e4567-e89b-02d3-a456-426614174000")).toBe(false);
  });

  it("lists persistent parcels with cookie credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ regionSizeM: 32, parcels: [parcel] }) });
    const result = await listSpaceParcels(spaceId, { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result.parcels).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`https://api.example.test/api/v1/spaces/${spaceId}/parcels`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "include", method: "GET" });
  });

  it("bootstraps, edits, subdivides and joins parcels using the API", async () => {
    const list = { regionSizeM: 32, parcels: [parcel] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => list })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => parcel })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => list })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => list });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    await bootstrapSpaceParcels(spaceId, 32, [parcel], options);
    await updateSpaceParcel(spaceId, parcel.id, { name: "Renamed", autoReturnMinutes: 60, mediaUrl: "https://media.example.test", musicUrl: "https://stream.example.test", environment: { format: "imago-eep", version: 1 } }, options);
    await subdivideSpaceParcel(spaceId, parcel.id, options);
    await joinSpaceParcels(spaceId, parcel.id, "123e4567-e89b-42d3-a456-426614174002", options);
    expect(fetchMock.mock.calls.map(call => (call[1] as RequestInit).method)).toEqual(["POST", "PATCH", "POST", "POST"]);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ name: "Renamed", autoReturnMinutes: 60, mediaUrl: "https://media.example.test", musicUrl: "https://stream.example.test", environment: { format: "imago-eep", version: 1 } });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ regionSizeM: 32, parcels: [parcel] });
    expect(JSON.parse(String(fetchMock.mock.calls[3][1]?.body))).toEqual({ otherParcelId: "123e4567-e89b-42d3-a456-426614174002" });
  });

  it("surfaces server validation errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "parcels cannot merge" }) });
    await expect(joinSpaceParcels(spaceId, parcel.id, "123e4567-e89b-42d3-a456-426614174002", { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch })).rejects.toThrow("parcels cannot merge");
  });
});

  describe("parcel access lists", () => {
    it("adds allow/ban entries and removes entries", async () => {
      const response = { regionSizeM: 32, parcels: [parcel] };
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => response })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => response });
      const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
      await addParcelAccessEntry(spaceId, parcel.id, "123e4567-e89b-42d3-a456-426614174003", "ban", "abuse", options);
      await removeParcelAccessEntry(spaceId, parcel.id, "123e4567-e89b-42d3-a456-426614174003", options);
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", credentials: "include" });
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ userId: "123e4567-e89b-42d3-a456-426614174003", accessType: "ban", reason: "abuse" });
      expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "DELETE", credentials: "include" });
    });
  });
