import type { ApiErrorPayload, CreatorPublicSummary, PaginatedWorldsResponse, WorldDetail } from "../types";
export interface AuthSessionUser { id: string; email: string; displayName: string; avatarName?: string; inrealmUsername?: string; balanceL?: number; role: "player" | "creator" | "moderator" | "admin"; creatorId?: string; homesteadSpaceId?: string; homesteadSlug?: string; creatorRequestStatus?: string; }
export class WorldApiError extends Error {
  readonly statusCode: number; readonly code: string; readonly requestId?: string;
  constructor(payload: ApiErrorPayload) { super(payload.message); this.name = "WorldApiError"; this.statusCode = payload.statusCode; this.code = payload.code; this.requestId = payload.requestId; }
}
export interface ListPublicWorldsParams { cursor?: string | null; limit?: number; category?: string; search?: string; }
export interface WorldApiRequestOptions { baseUrl?: string; signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch; }
const DEFAULT_TIMEOUT_MS = 10_000;
function normalizeBaseUrl(baseUrl?: string): string { const raw = baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ""; return raw.trim().replace(/\/+$/, ""); }
/** Canonical API origin shared by all Viewer services. */
export function getApiBaseUrl(): string {
  return normalizeBaseUrl() || "https://api.inrealm.cc";
}
export function isApiConfigured(baseUrl?: string): boolean { return normalizeBaseUrl(baseUrl).length > 0; }
async function requestJson<T>(path: string, options: WorldApiRequestOptions & { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T> {
  const origin = normalizeBaseUrl(options.baseUrl);
  if (!origin) throw new WorldApiError({ statusCode: 0, code: "API_NOT_CONFIGURED", message: "API base URL is not configured." });
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (options.signal) { if (options.signal.aborted) controller.abort(); else options.signal.addEventListener("abort", onExternalAbort, { once: true }); }
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const response = await fetchImpl(`${origin}/api/v1${path}`, { method: options.method ?? "GET", headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: controller.signal, credentials: "include" });
    if (!response.ok) {
      let payload: ApiErrorPayload | null = null; try { payload = await response.json() as ApiErrorPayload; } catch { payload = null; }
      const fallback = response.status === 401 || response.status === 403 ? "You do not have permission to view this world." : response.status === 404 ? "The requested world was not found." : response.status === 429 ? "Too many requests. Please wait a moment and try again." : "The WORLD API returned an unexpected error.";
      throw new WorldApiError({ statusCode: payload?.statusCode ?? response.status, code: payload?.code ?? `HTTP_${response.status}`, message: payload?.message ?? fallback, requestId: payload?.requestId ?? response.headers.get("x-request-id") ?? undefined });
    }
    return await response.json() as T;
  } catch (error: unknown) {
    if (error instanceof WorldApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") { if (options.signal?.aborted) throw error; throw new WorldApiError({ statusCode: 408, code: "REQUEST_TIMEOUT", message: "Request timed out while contacting the WORLD API." }); }
    throw new WorldApiError({ statusCode: 0, code: "NETWORK_ERROR", message: "Unable to reach the WORLD API. Check network or CORS settings." });
  } finally { clearTimeout(timeoutId); options.signal?.removeEventListener("abort", onExternalAbort); }
}
interface BackendUser { id: string; email: string; displayName: string; avatarName?: string; inrealmUsername?: string; balanceL?: number; accountRole: "admin" | "creator" | "player"; effectiveRole: "admin" | "creator" | "player"; homesteadSpaceId?: string; homesteadSlug?: string; creatorRequestStatus?: string; }
function toSessionUser(user: BackendUser): AuthSessionUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName || (user.email ?? "").split("@")[0] || "Imago user",
    avatarName: user.avatarName || user.displayName || "",
    inrealmUsername: user.inrealmUsername || "",
    balanceL: Number.isFinite(Number(user.balanceL)) ? Math.max(0, Math.trunc(Number(user.balanceL ?? 0))) : 0,
    role: user.effectiveRole === "admin" ? "admin" : user.effectiveRole === "creator" ? "creator" : "player",
    homesteadSpaceId: user.homesteadSpaceId,
    homesteadSlug: user.homesteadSlug,
    creatorRequestStatus: user.creatorRequestStatus,
  };
}
async function authRequest<T>(path: string, body?: unknown, options: WorldApiRequestOptions = {}): Promise<T> {
  const origin = normalizeBaseUrl(options.baseUrl);
  if (!origin) throw new WorldApiError({ statusCode: 0, code: "API_NOT_CONFIGURED", message: "线上账号服务尚未配置，当前不能登录或注册。" });
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await fetchImpl(`${origin}/api/auth/${path}`, { method: body === undefined ? "GET" : "POST", headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), credentials: "include", signal: options.signal });
  if (!response.ok) {
    let message = `认证请求失败（HTTP ${response.status}）`;
    try { const payload = await response.json() as { error?: string; message?: string }; message = payload.error || payload.message || message; } catch { /* status fallback */ }
    throw new WorldApiError({ statusCode: response.status, code: `AUTH_HTTP_${response.status}`, message });
  }
  return await response.json() as T;
}
export interface RegisterAccountResult {
  verificationRequired: boolean;
  message: string;
}
// The Imago API creates the account and replies 202 {status:"verification_required"}
// because new registrations must confirm their email address before they can sign in.
// The account is NOT authenticated at this point, so the caller must not treat
// the response as a signed-in session.
export async function registerAccount(input: { email: string; password: string; displayName: string; avatarName?: string; inrealmUsername?: string; role?: "player" }, options: WorldApiRequestOptions = {}): Promise<RegisterAccountResult> {
  // Public registration never accepts a self-selected role; the API always creates a Player.
  const payload = await authRequest<{ status?: string; message?: string }>("register", { ...input, role: "player" }, options);
  if (payload && typeof payload === "object" && payload.status === "verification_required") {
    return { verificationRequired: true, message: payload.message || "Check your email to verify your account before signing in." };
  }
  throw new WorldApiError({ statusCode: 0, code: "AUTH_UNEXPECTED_RESPONSE", message: "服务器返回了无法识别的注册响应，请稍后重试。" });
}
export async function loginAccount(email: string, password: string, options: WorldApiRequestOptions = {}): Promise<AuthSessionUser> { await authRequest<{ status: string }>("login", { email, password }, options); return fetchCurrentUser(options); }
export async function resendVerificationEmail(email: string, options: WorldApiRequestOptions = {}): Promise<{ status: string; message: string }> {
  return authRequest<{ status: string; message: string }>("resend-verification", { email }, options);
}
export async function logoutAccount(options: WorldApiRequestOptions = {}): Promise<void> { await authRequest<{ status: string }>("logout", {}, options); }
export async function requestPasswordReset(email: string, options: WorldApiRequestOptions = {}): Promise<{ status: string; message: string }> {
  return authRequest<{ status: string; message: string }>("password-reset/request", { email }, options);
}
export async function fetchCurrentUser(options: WorldApiRequestOptions = {}): Promise<AuthSessionUser> { return toSessionUser(await authRequest<BackendUser>("me", undefined, options)); }
export async function fetchPublicWorlds(params: ListPublicWorldsParams = {}, options: WorldApiRequestOptions = {}): Promise<PaginatedWorldsResponse> {
  const qs = new URLSearchParams({ visibility: "public" });
  if (params.cursor) qs.set("cursor", params.cursor); if (params.limit) qs.set("limit", String(params.limit));
  if (params.category && params.category !== "All") qs.set("category", params.category); if (params.search?.trim()) qs.set("search", params.search.trim());
  const payload = await requestJson<{ data?: PaginatedWorldsResponse["data"]; nextCursor?: string | null }>(`/worlds?${qs.toString()}`, options);
  return { data: Array.isArray(payload.data) ? payload.data : [], nextCursor: payload.nextCursor ?? null };
}
export function fetchWorldDetail(id: string, options: WorldApiRequestOptions = {}): Promise<WorldDetail> { return requestJson<WorldDetail>(`/worlds/${encodeURIComponent(id)}`, options); }
export async function fetchPublicCreators(options: WorldApiRequestOptions = {}): Promise<CreatorPublicSummary[]> { const payload = await requestJson<{ data?: CreatorPublicSummary[] }>("/creators", options); return Array.isArray(payload.data) ? payload.data : []; }
export function fetchPublicCreator(id: string, options: WorldApiRequestOptions = {}): Promise<CreatorPublicSummary> { return requestJson<CreatorPublicSummary>(`/creators/${encodeURIComponent(id)}`, options); }
export interface BoundAvatarProfile { id: string; ownerId: string; name: string; vrmAssetId?: string; vrmUrl?: string; vrmVersion?: "0.x" | "1.0" | "unknown"; thumbnailUrl?: string; }
export async function fetchMyAvatar(options: WorldApiRequestOptions = {}): Promise<BoundAvatarProfile | null> { const payload = await requestJson<{ avatar?: BoundAvatarProfile | null }>("/users/me/avatar", options); return payload.avatar ?? null; }

export interface AdminUserSummary {
  id: string; email: string; displayName: string; accountRole: "admin" | "creator" | "player";
  effectiveRole: "admin" | "creator" | "player" | "suspended"; accountStatus: "active" | "suspended";
  isSuperAdmin?: boolean;
  createdAt: string; trialEndsAt: string | null; paidUntil: string | null;
}
async function adminRequest<T>(path: string, method: "GET" | "POST" | "PATCH", body?: unknown, options: WorldApiRequestOptions = {}): Promise<T> {
  const origin = normalizeBaseUrl(options.baseUrl);
  if (!origin) throw new WorldApiError({ statusCode: 0, code: "API_NOT_CONFIGURED", message: "Admin API is not configured." });
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await fetchImpl(`${origin}/api/admin${path}`, { method, headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), credentials: "include", signal: options.signal });
  if (!response.ok) {
    let message = `Admin request failed (HTTP ${response.status})`;
    try { const payload = await response.json() as { error?: string; message?: string }; message = payload.error || payload.message || message; } catch { /* status fallback */ }
    throw new WorldApiError({ statusCode: response.status, code: `ADMIN_HTTP_${response.status}`, message });
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}
export async function fetchAdminUsers(options: WorldApiRequestOptions = {}): Promise<AdminUserSummary[]> {
  const payload = await adminRequest<{ users: AdminUserSummary[] }>("/users", "GET", undefined, options);
  return payload.users;
}
export function updateAdminUser(id: string, changes: { role?: "admin" | "creator" | "player"; status?: "active" | "suspended" }, options: WorldApiRequestOptions = {}): Promise<void> {
  return adminRequest<void>(`/users/${encodeURIComponent(id)}`, "PATCH", changes, options);
}

export interface CreatorPromotionRequest {
  id: string;
  userId?: string;
  email?: string;
  displayName?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export function submitCreatorPromotionRequest(reason: string, options: WorldApiRequestOptions = {}): Promise<{ id: string; status: string; message: string }> {
  return authRequest<{ id: string; status: string; message: string }>("creator-requests", { reason }, options);
}

export async function fetchMyCreatorPromotionRequests(options: WorldApiRequestOptions = {}): Promise<CreatorPromotionRequest[]> {
  const payload = await authRequest<{ requests: CreatorPromotionRequest[] }>("creator-requests", undefined, options);
  return Array.isArray(payload.requests) ? payload.requests : [];
}

export async function fetchAdminCreatorRequests(options: WorldApiRequestOptions = {}): Promise<CreatorPromotionRequest[]> {
  const payload = await adminRequest<{ requests: CreatorPromotionRequest[] }>("/creator-requests", "GET", undefined, options);
  return Array.isArray(payload.requests) ? payload.requests : [];
}

export function decideAdminCreatorRequest(id: string, approve: boolean, note = "", options: WorldApiRequestOptions = {}): Promise<{ id: string; status: string }> {
  return adminRequest<{ id: string; status: string }>(`/creator-requests/${encodeURIComponent(id)}/decision`, "POST", { approve, note }, options);
}

export async function fetchDeletedInventoryIds(options: WorldApiRequestOptions = {}): Promise<string[]> {
  if (!isApiConfigured(options.baseUrl)) return [];
  const payload = await requestJson<{ deletedIds?: string[] }>("/users/me/inventory/deleted", options);
  return Array.isArray(payload.deletedIds) ? payload.deletedIds.filter((x): x is string => typeof x === "string") : [];
}

export async function deleteInventoryItemOnBackend(itemId: string, options: WorldApiRequestOptions = {}): Promise<void> {
  if (!isApiConfigured(options.baseUrl)) return;
  await requestJson<{ deletedIds?: string[] }>("/users/me/inventory/deleted", {
    ...options,
    method: "POST",
    body: { itemId },
  });
}
export function revokeAdminUserSessions(id: string, options: WorldApiRequestOptions = {}): Promise<{ revoked: number }> {
  return adminRequest<{ revoked: number }>(`/users/${encodeURIComponent(id)}/sessions/revoke`, "POST", {}, options);
}
