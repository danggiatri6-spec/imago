import type { LandParcel } from "../viewer/terrain/terrainEngine";

export interface SpaceParcelsResponse {
  regionSizeM: number;
  parcels: LandParcel[];
}
export interface LandParcelApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}
export class LandParcelApiError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = "LandParcelApiError";
  }
}
function apiBase(baseUrl?: string): string {
  return (baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");
}
async function request<T>(path: string, options: LandParcelApiOptions & { method?: string; body?: unknown } = {}): Promise<T> {
  const base = apiBase(options.baseUrl);
  if (!base) throw new LandParcelApiError("尚未配置 Imago API 地址。", 0);
  const response = await (options.fetchImpl ?? globalThis.fetch.bind(globalThis))(`${base}/api/v1${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    signal: options.signal,
    headers: { Accept: "application/json", ...(options.body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    let message = `地块 API 请求失败（HTTP ${response.status}）`;
    try { const payload = await response.json() as { error?: string }; message = payload.error || message; } catch { /* use status */ }
    throw new LandParcelApiError(message, response.status);
  }
  return await response.json() as T;
}
export function isCloudSpaceId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
export function listSpaceParcels(spaceId: string, options: LandParcelApiOptions = {}): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels`, options);
}
export function bootstrapSpaceParcels(spaceId: string, regionSizeM: number, parcels: LandParcel[], options: LandParcelApiOptions = {}): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels/bootstrap`, { ...options, method: "POST", body: { regionSizeM, parcels } });
}
export function updateSpaceParcel(spaceId: string, parcelId: string, changes: Partial<Pick<LandParcel, "name" | "owner" | "ownerUserId" | "forSale" | "price" | "flags" | "autoReturnMinutes" | "mediaUrl" | "musicUrl" | "environment">>, options: LandParcelApiOptions = {}): Promise<LandParcel> {
  return request<LandParcel>(`/spaces/${encodeURIComponent(spaceId)}/parcels/${encodeURIComponent(parcelId)}`, { ...options, method: "PATCH", body: changes });
}
export function subdivideSpaceParcel(spaceId: string, parcelId: string, options: LandParcelApiOptions = {}): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels/${encodeURIComponent(parcelId)}/subdivide`, { ...options, method: "POST", body: {} });
}
export function joinSpaceParcels(spaceId: string, parcelId: string, otherParcelId: string, options: LandParcelApiOptions = {}): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels/${encodeURIComponent(parcelId)}/join`, { ...options, method: "POST", body: { otherParcelId } });
}

export function addParcelAccessEntry(
  spaceId: string,
  parcelId: string,
  userId: string,
  accessType: "allow" | "ban",
  reason = "",
  options: LandParcelApiOptions = {},
): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels/${encodeURIComponent(parcelId)}/access`, {
    ...options, method: "POST", body: { userId, accessType, reason },
  });
}
export function removeParcelAccessEntry(
  spaceId: string,
  parcelId: string,
  userId: string,
  options: LandParcelApiOptions = {},
): Promise<SpaceParcelsResponse> {
  return request<SpaceParcelsResponse>(`/spaces/${encodeURIComponent(spaceId)}/parcels/${encodeURIComponent(parcelId)}/access/${encodeURIComponent(userId)}`, {
    ...options, method: "DELETE",
  });
}
