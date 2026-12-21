export interface ManagedSpace {
  id: string;
  ownerUserId: string;
  name: string;
  slug: string;
  status: "draft" | "published" | "suspended" | "deletion_pending";
  liUsed: number;
  liCapacity: number;
}
export interface EstateManager {
  userId: string;
  displayName: string;
  createdAt: string;
}
export interface EstateBan {
  userId: string;
  displayName: string;
  reason: string;
  createdAt: string;
}
export interface RegionSettings {
  spaceId: string;
  disableFlying: boolean;
  disableScripts: boolean;
  disablePhysics: boolean;
  allowDamage: boolean;
  terrainLayers: Array<Record<string, unknown>>;
  terrainHeightRanges: Record<string, unknown>;
  covenantText: string;
  covenantUrl: string;
  environment: Record<string, unknown>;
  updatedAt: string;
  managers: EstateManager[];
  bans: EstateBan[];
}
export interface RegionRestartJob {
  id: string;
  status: "pending" | "running" | "completed" | "failed";
  requestedAt: string;
}
export interface RegionSettingsResponse {
  settings: RegionSettings;
  restart?: RegionRestartJob;
}
export interface RegionApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}
export class RegionEstateApiError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = "RegionEstateApiError";
  }
}
function apiBase(baseUrl?: string): string {
  return (baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");
}
async function request<T>(path: string, options: RegionApiOptions & { method?: string; body?: unknown } = {}): Promise<T> {
  const base = apiBase(options.baseUrl);
  if (!base) throw new RegionEstateApiError("尚未配置 Imago API 地址。", 0);
  const response = await (options.fetchImpl ?? globalThis.fetch.bind(globalThis))(`${base}/api/v1${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    signal: options.signal,
    headers: { Accept: "application/json", ...(options.body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    let message = `Region API 请求失败（HTTP ${response.status}）`;
    try { const payload = await response.json() as { error?: string }; message = payload.error || message; } catch { /* use status */ }
    throw new RegionEstateApiError(message, response.status);
  }
  return await response.json() as T;
}
export async function listManagedSpaces(options: RegionApiOptions = {}): Promise<ManagedSpace[]> {
  const payload = await request<{ spaces?: ManagedSpace[] }>("/spaces", options);
  return Array.isArray(payload.spaces) ? payload.spaces : [];
}
export async function fetchRegionSettings(spaceId: string, options: RegionApiOptions = {}): Promise<RegionSettingsResponse> {
  return request<RegionSettingsResponse>(`/spaces/${encodeURIComponent(spaceId)}/region`, options);
}
export async function fetchRegionEnvironment(spaceId: string, options: RegionApiOptions = {}): Promise<Record<string, unknown>> {
  const payload = await request<{ environment?: Record<string, unknown> }>(`/spaces/${encodeURIComponent(spaceId)}/environment`, options);
  return payload.environment && typeof payload.environment === "object" ? payload.environment : {};
}
export function updateRegionSettings(spaceId: string, changes: Partial<Pick<RegionSettings,
  "disableFlying" | "disableScripts" | "disablePhysics" | "allowDamage" |
  "terrainLayers" | "terrainHeightRanges" | "covenantText" | "covenantUrl" | "environment">>, options: RegionApiOptions = {}): Promise<RegionSettingsResponse> {
  return request<RegionSettingsResponse>(`/spaces/${encodeURIComponent(spaceId)}/region`, { ...options, method: "PATCH", body: changes });
}
export function addEstateManager(spaceId: string, userId: string, options: RegionApiOptions = {}): Promise<RegionSettingsResponse> {
  return request<RegionSettingsResponse>(`/spaces/${encodeURIComponent(spaceId)}/region/managers`, { ...options, method: "POST", body: { userId } });
}
export function removeEstateManager(spaceId: string, userId: string, options: RegionApiOptions = {}): Promise<void> {
  return request<void>(`/spaces/${encodeURIComponent(spaceId)}/region/managers/${encodeURIComponent(userId)}`, { ...options, method: "DELETE" });
}
export function addEstateBan(spaceId: string, userId: string, reason: string, options: RegionApiOptions = {}): Promise<RegionSettingsResponse> {
  return request<RegionSettingsResponse>(`/spaces/${encodeURIComponent(spaceId)}/region/bans`, { ...options, method: "POST", body: { userId, reason } });
}
export function removeEstateBan(spaceId: string, userId: string, options: RegionApiOptions = {}): Promise<void> {
  return request<void>(`/spaces/${encodeURIComponent(spaceId)}/region/bans/${encodeURIComponent(userId)}`, { ...options, method: "DELETE" });
}
export function requestRegionRestart(spaceId: string, options: RegionApiOptions = {}): Promise<{ job: RegionRestartJob; message: string }> {
  return request<{ job: RegionRestartJob; message: string }>(`/spaces/${encodeURIComponent(spaceId)}/region/restart`, { ...options, method: "POST", body: {} });
}
