import { describe, expect, it, vi } from "vitest";
import { fetchPublicWorlds, fetchWorldDetail, WorldApiError, registerAccount, loginAccount, fetchCurrentUser, logoutAccount } from "./worldApi";

describe("worldApi service", () => {
  it("requests public worlds with visibility=public and cursor", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [{ id: "world_1", creatorId: "creator_1", title: "Obsidian Atrium", visibility: "public", status: "published", updatedAt: "2026-12-10T00:00:00.000Z" }], nextCursor: "world_1" }) });
    const result = await fetchPublicWorlds({ cursor: "prev_0", limit: 6, search: "obsidian" }, { baseUrl: "http://localhost:3001/", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result.data).toHaveLength(1); expect(result.nextCursor).toBe("world_1");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:3001/api/v1/worlds?visibility=public&cursor=prev_0&limit=6&search=obsidian");
    expect(init.credentials).toBe("include");
  });
  it("maps 404 responses to structured WorldApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404, headers: new Headers({ "x-request-id": "req_404" }), json: async () => ({ statusCode: 404, code: "WORLD_NOT_FOUND", message: "World not found", requestId: "req_404" }) });
    await expect(fetchWorldDetail("missing", { baseUrl: "http://localhost:3001", fetchImpl: fetchMock as unknown as typeof fetch })).rejects.toMatchObject({ name: "WorldApiError", statusCode: 404, code: "WORLD_NOT_FOUND", requestId: "req_404" } satisfies Partial<WorldApiError>);
  });
  it("registers against the backend auth route and maps the effective server role", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: "u1", email: "a@example.com", displayName: "Anna", accountRole: "creator", effectiveRole: "creator" }) });
    const user = await registerAccount({ email: "a@example.com", password: "correct horse battery staple", displayName: "Anna", role: "creator" }, { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(user).toMatchObject({ id: "u1", displayName: "Anna", role: "creator" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/auth/register"); expect(init.credentials).toBe("include");
    expect(JSON.parse(String(init.body))).toMatchObject({ role: "creator", displayName: "Anna" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });
  it("logs in with a cookie then loads the authenticated profile", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: "authenticated" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "u2", email: "b@example.com", displayName: "Bob", accountRole: "creator", effectiveRole: "player" }) });
    const user = await loginAccount("b@example.com", "correct horse battery staple", { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(user.role).toBe("visitor");
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[0]).toBe("https://api.example.com/api/auth/login");
    expect((fetchMock.mock.calls[1] as [string, RequestInit])[0]).toBe("https://api.example.com/api/auth/me");
  });
  it("logs out through the server cookie endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: "signed_out" }) });
    await logoutAccount({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/auth/logout"); expect(init.credentials).toBe("include");
  });
  it("does not pretend an unconfigured API is authenticated", async () => {
    await expect(fetchCurrentUser({ baseUrl: "" })).rejects.toMatchObject({ code: "API_NOT_CONFIGURED" });
  });
});
