import { describe, expect, it, vi } from "vitest";
import { fetchPublicWorlds, fetchWorldDetail, WorldApiError, registerAccount, loginAccount, fetchCurrentUser, logoutAccount } from "./worldApi";

describe("worldApi service", () => {
  it("loads the public world catalogue from published spaces with search and cursor pagination", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ spaces: [{ id: "s1", slug: "obsidian", name: "Obsidian Isle", sellerName: "Anna", liUsed: 1200, liCapacity: 5000, updatedAt: "2026-12-20T12:00:00Z" }], nextCursor: "obsidian" }),
      headers: new Headers(),
    });
    const result = await fetchPublicWorlds({ cursor: "prev-world", limit: 6, search: "obsidian" }, { baseUrl: "http://localhost:3001/", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result.data).toMatchObject([{ id: "s1", slug: "obsidian", title: "Obsidian Isle", status: "published", visibility: "public" }]);
    expect(result.nextCursor).toBe("obsidian");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:3001/api/v1/public/spaces?cursor=prev-world&limit=6&q=obsidian");
    expect(init.credentials).toBe("include");
  });
  it("does not silently ignore unsupported public world category filters", async () => {
    const fetchMock = vi.fn();
    await expect(fetchPublicWorlds({ category: "nature" }, { baseUrl: "http://localhost:3001", fetchImpl: fetchMock as unknown as typeof fetch }))
      .rejects.toMatchObject({ statusCode: 501, code: "WORLD_CATEGORY_FILTER_NOT_IMPLEMENTED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed when the backend has no world scene-detail route", async () => {
    const fetchMock = vi.fn();
    await expect(fetchWorldDetail("missing", { baseUrl: "http://localhost:3001", fetchImpl: fetchMock as unknown as typeof fetch }))
      .rejects.toMatchObject({ name: "WorldApiError", statusCode: 501, code: "WORLD_DETAIL_NOT_IMPLEMENTED" } satisfies Partial<WorldApiError>);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed for missing creator and avatar endpoints", async () => {
    const fetchMock = vi.fn();
    const { fetchPublicCreators, fetchPublicCreator, fetchMyAvatar } = await import("./worldApi");
    await expect(fetchPublicCreators({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch }))
      .rejects.toMatchObject({ code: "CREATOR_DIRECTORY_NOT_IMPLEMENTED", statusCode: 501 });
    await expect(fetchPublicCreator("creator-1", { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch }))
      .rejects.toMatchObject({ code: "CREATOR_PROFILE_NOT_IMPLEMENTED", statusCode: 501 });
    await expect(fetchMyAvatar({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch }))
      .rejects.toMatchObject({ code: "AVATAR_PROFILE_NOT_IMPLEMENTED", statusCode: 501 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("registers against the backend auth route and reports that email verification is required", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202, json: async () => ({ status: "verification_required", message: "Check your email to verify your account before signing in." }) });
    const result = await registerAccount({ email: "a@example.com", password: "correct horse battery staple", displayName: "Anna", role: "creator" }, { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result).toEqual({ verificationRequired: true, message: "Check your email to verify your account before signing in." });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/auth/register"); expect(init.credentials).toBe("include");
    expect(JSON.parse(String(init.body))).toMatchObject({ role: "creator", displayName: "Anna" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });
  it("does not treat an unexpected registration response as a signed-in session", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: "ok" }) });
    await expect(registerAccount({ email: "a@example.com", password: "correct horse battery staple", displayName: "Anna", role: "player" }, { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch })).rejects.toMatchObject({ code: "AUTH_UNEXPECTED_RESPONSE" });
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
  it("maps server-confirmed administrator role from the authenticated profile", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "admin-1", email: "root@example.com", displayName: "Root", accountRole: "admin", effectiveRole: "admin" }),
    });
    const { fetchCurrentUser } = await import("./worldApi");
    const user = await fetchCurrentUser({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(user).toMatchObject({ id: "admin-1", role: "admin", email: "root@example.com" });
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

describe("Imago admin API", () => {
  it("loads users through the cookie-authenticated admin endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ users: [{ id: "u1", email: "a@example.com", displayName: "Anna", accountRole: "creator", effectiveRole: "creator", accountStatus: "active", createdAt: "2026-12-16T00:00:00Z", trialEndsAt: "2026-12-23T00:00:00Z", paidUntil: null }] }) });
    const { fetchAdminUsers } = await import("./worldApi");
    const users = await fetchAdminUsers({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(users[0]?.effectiveRole).toBe("creator");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/admin/users");
    expect(init.credentials).toBe("include");
  });
  it("sends role and suspension changes to the admin API", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
    const { updateAdminUser } = await import("./worldApi");
    await updateAdminUser("user/1", { role: "player", status: "suspended" }, { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/admin/users/user%2F1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ role: "player", status: "suspended" });
  });
  it("revokes a user's active sessions", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ revoked: 3 }) });
    const { revokeAdminUserSessions } = await import("./worldApi");
    const result = await revokeAdminUserSessions("u1", { baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result.revoked).toBe(3);
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe("POST");
  });
});
