import type {
  ApiErrorPayload,
  CreatorPublicSummary,
  PaginatedWorldsResponse,
  WorldDetail,
} from "../types";

export interface AuthSessionUser {
  id: string;
  email: string;
  displayName: string;
  role: "visitor" | "creator" | "moderator" | "admin";
  creatorId?: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  user: AuthSessionUser;
}

export class WorldApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = "WorldApiError";
    this.statusCode = payload.statusCode;
    this.code = payload.code;
    this.requestId = payload.requestId;
  }
}

export interface ListPublicWorldsParams {
  cursor?: string | null;
  limit?: number;
  category?: string;
  search?: string;
}

export interface WorldApiRequestOptions {
  baseUrl?: string;
  token?: string | null;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const TOKEN_STORAGE_KEY = "world_viewer_session_token";

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted browser modes
  }
}

function normalizeBaseUrl(baseUrl?: string): string {
  const raw = baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
  return raw.trim().replace(/\/+$/, "");
}

export function isApiConfigured(baseUrl?: string): boolean {
  return normalizeBaseUrl(baseUrl).length > 0;
}

async function requestJson<T>(
  path: string,
  options: WorldApiRequestOptions & { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const origin = normalizeBaseUrl(options.baseUrl);
  if (!origin) {
    throw new WorldApiError({
      statusCode: 0,
      code: "API_NOT_CONFIGURED",
      message: "API base URL is not configured.",
    });
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const activeToken = options.token !== undefined ? options.token : getStoredSessionToken();
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  try {
    const response = await fetchImpl(`${origin}/api/v1${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      let payload: ApiErrorPayload | null = null;
      try {
        payload = (await response.json()) as ApiErrorPayload;
      } catch {
        payload = null;
      }

      const fallbackMessage =
        response.status === 401 || response.status === 403
          ? "You do not have permission to view this world."
          : response.status === 404
            ? "The requested world was not found."
            : response.status === 429
              ? "Too many requests. Please wait a moment and try again."
              : "The WORLD API returned an unexpected error.";

      throw new WorldApiError({
        statusCode: payload?.statusCode ?? response.status,
        code: payload?.code ?? `HTTP_${response.status}`,
        message: payload?.message ?? fallbackMessage,
        requestId: payload?.requestId ?? response.headers.get("x-request-id") ?? undefined,
      });
    }

    return (await response.json()) as T;
  } catch (error: unknown) {
    if (error instanceof WorldApiError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      if (options.signal?.aborted) {
        throw error;
      }
      throw new WorldApiError({
        statusCode: 408,
        code: "REQUEST_TIMEOUT",
        message: "Request timed out while contacting the WORLD API.",
      });
    }
    throw new WorldApiError({
      statusCode: 0,
      code: "NETWORK_ERROR",
      message: "Unable to reach the WORLD API. Check network or CORS settings.",
    });
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function fetchPublicWorlds(
  params: ListPublicWorldsParams = {},
  options: WorldApiRequestOptions = {},
): Promise<PaginatedWorldsResponse> {
  const qs = new URLSearchParams({ visibility: "public" });
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.category && params.category !== "All") qs.set("category", params.category);
  if (params.search && params.search.trim().length > 0) qs.set("search", params.search.trim());

  const payload = await requestJson<{ data?: PaginatedWorldsResponse["data"]; nextCursor?: string | null }>(
    `/worlds?${qs.toString()}`,
    options,
  );

  return {
    data: Array.isArray(payload.data) ? payload.data : [],
    nextCursor: payload.nextCursor ?? null,
  };
}

export function fetchWorldDetail(
  worldId: string,
  options: WorldApiRequestOptions = {},
): Promise<WorldDetail> {
  return requestJson<WorldDetail>(`/worlds/${encodeURIComponent(worldId)}`, options);
}

export async function fetchPublicCreators(
  options: WorldApiRequestOptions = {},
): Promise<CreatorPublicSummary[]> {
  const payload = await requestJson<{ data?: CreatorPublicSummary[] }>("/creators", options);
  return Array.isArray(payload.data) ? payload.data : [];
}

export function fetchPublicCreator(
  creatorId: string,
  options: WorldApiRequestOptions = {},
): Promise<CreatorPublicSummary> {
  return requestJson<CreatorPublicSummary>(`/creators/${encodeURIComponent(creatorId)}`, options);
}

export function devSignIn(
  email: string,
  options: WorldApiRequestOptions = {},
): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>("/auth/dev-login", {
    ...options,
    method: "POST",
    body: { email },
  });
}

export function fetchCurrentUser(
  options: WorldApiRequestOptions = {},
): Promise<AuthSessionUser> {
  return requestJson<AuthSessionUser>("/auth/me", options);
}

export interface BoundAvatarProfile {
  id: string;
  ownerId: string;
  name: string;
  vrmAssetId?: string;
  vrmUrl?: string;
  vrmVersion?: "0.x" | "1.0" | "unknown";
  thumbnailUrl?: string;
}

export async function fetchMyAvatar(
  options: WorldApiRequestOptions = {},
): Promise<BoundAvatarProfile | null> {
  const payload = await requestJson<{ avatar?: BoundAvatarProfile | null }>(
    "/users/me/avatar",
    options,
  );
  return payload.avatar ?? null;
}
