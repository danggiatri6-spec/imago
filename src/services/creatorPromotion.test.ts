import { describe, expect, it, vi } from "vitest";
import {
  decideAdminCreatorRequest,
  fetchAdminCreatorRequests,
  fetchMyCreatorPromotionRequests,
  submitCreatorPromotionRequest,
} from "./worldApi";

describe("Creator promotion request API", () => {
  it("submits a promotion application without changing the account role", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: "req-1", status: "pending", message: "submitted" }),
    });
    const result = await submitCreatorPromotionRequest("I want to build a public art gallery", {
      baseUrl: "https://api.example.com",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.status).toBe("pending");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/auth/creator-requests");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ reason: "I want to build a public art gallery" });
  });

  it("reads my applications and admin review queue", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ requests: [{ id: "r1", status: "pending", reason: "gallery plan" }] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ requests: [{ id: "r1", userId: "u1", status: "pending", reason: "gallery plan" }] }) });
    const mine = await fetchMyCreatorPromotionRequests({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(mine[0]?.status).toBe("pending");
    const admin = await fetchAdminCreatorRequests({ baseUrl: "https://api.example.com", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(admin[0]?.userId).toBe("u1");
  });

  it("routes admin approval decisions to the admin endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: "r1", status: "approved" }) });
    const result = await decideAdminCreatorRequest("r1", true, "", {
      baseUrl: "https://api.example.com",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.status).toBe("approved");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/admin/creator-requests/r1/decision");
    expect(JSON.parse(String(init.body))).toEqual({ approve: true, note: "" });
  });
});
