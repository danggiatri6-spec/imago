import { describe, expect, it, vi } from "vitest";
import { fetchPublicWorlds, fetchWorldDetail, WorldApiError } from "./worldApi";

describe("worldApi service", () => {
  it("requests public worlds with visibility=public and cursor", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          {
            id: "world_1",
            creatorId: "creator_1",
            title: "Obsidian Atrium",
            visibility: "public",
            status: "published",
            updatedAt: "2026-12-10T00:00:00.000Z",
          },
        ],
        nextCursor: "world_1",
      }),
    });

    const result = await fetchPublicWorlds(
      { cursor: "prev_0", limit: 6, search: "obsidian" },
      { baseUrl: "http://localhost:3001/", fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(result.data).toHaveLength(1);
    expect(result.nextCursor).toBe("world_1");
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(
      "http://localhost:3001/api/v1/worlds?visibility=public&cursor=prev_0&limit=6&search=obsidian",
    );
  });

  it("maps 404 responses to structured WorldApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers({ "x-request-id": "req_404" }),
      json: async () => ({
        statusCode: 404,
        code: "WORLD_NOT_FOUND",
        message: "World not found",
        requestId: "req_404",
      }),
    });

    await expect(
      fetchWorldDetail("missing", {
        baseUrl: "http://localhost:3001",
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      name: "WorldApiError",
      statusCode: 404,
      code: "WORLD_NOT_FOUND",
      requestId: "req_404",
    } satisfies Partial<WorldApiError>);
  });
});
