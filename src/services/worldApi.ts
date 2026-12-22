import type { ApiErrorPayload, CreatorPublicSummary, PaginatedWorldsResponse, WorldDetail } from "../types";
export interface AuthSessionUser { id: string; email: string; displayName: string; role: "visitor" | "creator" | "moderator" | "admin"; creatorId?: string; }
export class WorldApiError extends Error {
  readonly statusCode: number; readonly code: string; readonly requestId?: string;
  constructor(payload: ApiErrorPayload) { super(payload.message); this.name = "WorldApiError"; this.statusCode = payload.statusCode; this.code = payload.code; this.requestId = payload.requestId; }
}
export interface ListPublicWorldsParams { cursor?: string | null; limit?: number; category?: string; search?: string; }
export interface WorldApiRequestOptions { baseUrl?: string; signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch; }
const DEFAULT_TIMEOUT_MS = 10_000;
function normalizeBaseUrl(baseUrl?: string): string { const raw = baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ""; return raw.trim().replace(/\/+$/, ""); }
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
interface BackendUser { id: string; email: string; displayName: string; accountRole: "admin" | "creator" | "player"; effectiveRole: "admin" | "creator" | "player"; }
function toSessionUser(user: BackendUser): AuthSessionUser { return { id: user.id, email: user.email, displayName: user.displayName || (user.email ?? "").split("@")[0] || "Imago user", role: user.effectiveRole === "admin" ? "admin" : user.effectiveRole === "creator" ? "creator" : "visitor" }; }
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
export async function registerAccount(input: { email: string; password: string; displayName: string; role: "player" | "creator" }, options: WorldApiRequestOptions = {}): Promise<RegisterAccountResult> {
  const payload = await authRequest<{ status?: string; message?: string }>("register", input, options);
  if (payload && typeof payload === "object" && payload.status === "verification_required") {
    return { verificationRequired: true, message: payload.message || "Check your email to verify your account before signing in." };
  }
  throw new WorldApiError({ statusCode: 0, code: "AUTH_UNEXPECTED_RESPONSE", message: "服务器返回了无法识别的注册响应，请稍后重试。" });
}
export async function loginAccount(email: string, password: string, options: WorldApiRequestOptions = {}): Promise<AuthSessionUser> { await authRequest<{ status: string }>("login", { email, password }, options); return fetchCurrentUser(options); }
export async function logoutAccount(options: WorldApiRequestOptions = {}): Promise<void> { await authRequest<{ status: string }>("logout", {}, options); }
export async function fetchCurrentUser(options: WorldApiRequestOptions = {}): Promise<AuthSessionUser> { return toSessionUser(await authRequest<BackendUser>("me", undefined, options)); }
// Public discovery is backed by the published-space projection. It deliberately
// excludes private owner identifiers and scene manifests; those are separate contracts.
function unavailableCatalogueApi<T>(code: string, message: string): Promise<T> {
  return Promise.reject(new WorldApiError({ statusCode: 501, code, message }));
}

interface PublicSpaceRecord {
  id: string; slug: string; name: string; sellerName: string;
  liUsed: number; liCapacity: number; updatedAt: string;
}
interface PublicSpacesResponse { spaces: PublicSpaceRecord[]; nextCursor: string; }

export async function fetchPublicWorlds(params: ListPublicWorldsParams = {}, options: WorldApiRequestOptions = {}): Promise<PaginatedWorldsResponse> {
  if (params.category) {
    throw new WorldApiError({ statusCode: 501, code: "WORLD_CATEGORY_FILTER_NOT_IMPLEMENTED", message: "The public catalogue does not yet support category filtering." });
  }
  const query = new URLSearchParams();
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  if (params.search?.trim()) query.set("q", params.search.trim());
  const suffix = query.size ? `?${query.toString()}` : "";
  const payload = await requestJson<PublicSpacesResponse>(`/public/spaces${suffix}`, options);
  if (!payload || !Array.isArray(payload.spaces) || typeof payload.nextCursor !== "string") {
    throw new WorldApiError({ statusCode: 502, code: "WORLD_CATALOGUE_INVALID_RESPONSE", message: "The public catalogue returned an invalid response." });
  }
  return {
    data: payload.spaces.map((space) => ({
      id: space.id, slug: space.slug, creatorId: "", title: space.name,
      summary: `Published by ${space.sellerName || "Imago creator"} · ${space.liUsed.toLocaleString()} / ${space.liCapacity.toLocaleString()} LI`,
      visibility: "public", status: "published", updatedAt: space.updatedAt,
    })),
    nextCursor: payload.nextCursor || null,
  };
}

export function fetchWorldDetail(_id: string, _options: WorldApiRequestOptions = {}): Promise<WorldDetail> {
  return unavailableCatalogueApi("WORLD_DETAIL_NOT_IMPLEMENTED", "The server does not yet expose the world scene-detail contract required by the viewer.");
}
export function fetchPublicCreators(_options: WorldApiRequestOptions = {}): Promise<CreatorPublicSummary[]> {
  return unavailableCatalogueApi("CREATOR_DIRECTORY_NOT_IMPLEMENTED", "The server does not yet expose a public creator directory.");
}
export function fetchPublicCreator(_id: string, _options: WorldApiRequestOptions = {}): Promise<CreatorPublicSummary> {
  return unavailableCatalogueApi("CREATOR_PROFILE_NOT_IMPLEMENTED", "The server does not yet expose a public creator-profile endpoint.");
}
export interface BoundAvatarProfile { id: string; ownerId: string; name: string; vrmAssetId?: string; vrmUrl?: string; vrmVersion?: "0.x" | "1.0" | "unknown"; thumbnailUrl?: string; }
export function fetchMyAvatar(_options: WorldApiRequestOptions = {}): Promise<BoundAvatarProfile | null> {
  return unavailableCatalogueApi("AVATAR_PROFILE_NOT_IMPLEMENTED", "The server does not yet expose the current user's avatar-profile endpoint.");
}

export interface AdminUserSummary {
  id: string; email: string; displayName: string; accountRole: "admin" | "creator" | "player";
  effectiveRole: "admin" | "creator" | "player" | "suspended"; accountStatus: "active" | "suspended";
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
export function updateAdminUser(id: string, changes: { role?: "creator" | "player"; status?: "active" | "suspended" }, options: WorldApiRequestOptions = {}): Promise<void> {
  return adminRequest<void>(`/users/${encodeURIComponent(id)}`, "PATCH", changes, options);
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
