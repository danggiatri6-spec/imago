export interface InRealmOwnedItem {
  id: string;
  ownerUserId?: string;
  slAvatarUuid?: string;
  slUsername?: string;
  assetId: string;
  assetUrl: string;
  assetSha256?: string;
  thumbnailUrl?: string;
  name: string;
  category: "decor" | "foliage" | "furniture" | "structure" | "lighting";
  allowCopy: boolean;
  allowModify: boolean;
  allowTransfer: boolean;
  deployedCount: number;
  createdAt: string;
}

export interface InRealmParcelInstance {
  id: string;
  parcelUuid: string;
  regionName: string;
  ownedItemId: string;
  ownerUserId?: string;
  ownerSlAvatarUuid?: string;
  itemName: string;
  category: string;
  assetId: string;
  assetUrl: string;
  assetSha256?: string;
  allowCopy: boolean;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
  revision: number;
  siblingIndex: number;
  siblingTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface SiblingDropdownOption {
  instanceId: string;
  label: string;
  index: number;
  position: [number, number, number];
}

function apiBase(override?: string): string {
  if (override !== undefined) return override.replace(/\/+$/, "");
  const envBase = (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_API_BASE_URL ?? "";
  return envBase.replace(/\/+$/, "");
}

async function parseApiError(res: Response, fallback: string): Promise<Error> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    const msg = body.error || body.message;
    if (msg) return new Error(`${msg} (${res.status})`);
  } catch {
    // ignore non-JSON body
  }
  return new Error(`${fallback} (${res.status})`);
}

/**
 * Filter and label all sibling instances of the same owned item on a parcel
 * for the Edit/Move panel's "same-item dropdown menu".
 */
export function groupSiblingInstances(
  instances: InRealmParcelInstance[],
  ownedItemId: string,
): SiblingDropdownOption[] {
  const same = instances.filter((i) => i.ownedItemId === ownedItemId);
  return same.map((inst, idx) => {
    const num = idx + 1;
    const [x, y, z] = inst.position;
    return {
      instanceId: inst.id,
      index: num,
      position: inst.position,
      label: `${inst.itemName} #${num} (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`,
    };
  });
}

export async function listInRealmInventory(
  params?: { category?: string; q?: string },
  baseUrl?: string,
): Promise<InRealmOwnedItem[]> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set("category", params.category);
  if (params?.q) qs.set("q", params.q);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${apiBase(baseUrl)}/api/v1/inrealm/inventory${query}`, { credentials: "include" });
  if (!res.ok) throw await parseApiError(res, "Failed to list InRealm inventory");
  const data = (await res.json()) as { items: InRealmOwnedItem[] };
  return data.items ?? [];
}

export async function listParcelDecorInstances(
  parcelUuid: string,
  ownedItemId?: string,
  baseUrl?: string,
): Promise<InRealmParcelInstance[]> {
  const query = ownedItemId ? `?ownedItemId=${encodeURIComponent(ownedItemId)}` : "";
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances${query}`,
    { credentials: "include" },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to list parcel instances");
  const data = (await res.json()) as { instances: InRealmParcelInstance[] };
  return data.instances ?? [];
}

export async function rezInRealmItem(
  parcelUuid: string,
  input: {
    ownedItemId: string;
    regionName?: string;
    position: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  },
  baseUrl?: string,
): Promise<InRealmParcelInstance> {
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to rez InRealm item");
  return (await res.json()) as InRealmParcelInstance;
}

export async function copyParcelDecorInstance(
  parcelUuid: string,
  instanceId: string,
  offset: [number, number, number] = [0.5, 0, 0],
  baseUrl?: string,
): Promise<InRealmParcelInstance> {
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances/${encodeURIComponent(instanceId)}/copy`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offset }),
    },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to copy instance");
  return (await res.json()) as InRealmParcelInstance;
}

export async function updateParcelDecorInstance(
  parcelUuid: string,
  instanceId: string,
  patch: {
    position?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
    expectedRevision?: number;
  },
  baseUrl?: string,
): Promise<InRealmParcelInstance> {
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances/${encodeURIComponent(instanceId)}`,
    {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to update instance");
  return (await res.json()) as InRealmParcelInstance;
}

export async function removeParcelDecorInstance(
  parcelUuid: string,
  instanceId: string,
  baseUrl?: string,
): Promise<void> {
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances/${encodeURIComponent(instanceId)}`,
    { method: "DELETE", credentials: "include" },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to remove instance");
}

export async function removeAllSameItemCopies(
  parcelUuid: string,
  ownedItemId: string,
  baseUrl?: string,
): Promise<number> {
  const res = await fetch(
    `${apiBase(baseUrl)}/api/v1/inrealm/parcels/${encodeURIComponent(parcelUuid)}/instances?ownedItemId=${encodeURIComponent(ownedItemId)}`,
    { method: "DELETE", credentials: "include" },
  );
  if (!res.ok) throw await parseApiError(res, "Failed to remove item copies");
  const data = (await res.json()) as { removed: number };
  return data.removed ?? 0;
}

export interface GuestPurchaseInput {
  slUsername?: string;
  slAvatarUuid?: string;
  assetId: string;
  assetUrl: string;
  assetSha256?: string;
  thumbnailUrl?: string;
  name: string;
  category?: "decor" | "foliage" | "furniture" | "structure" | "lighting";
  allowCopy?: boolean;
  allowModify?: boolean;
  allowTransfer?: boolean;
}

/**
 * Zero-registration purchase: deliver a 0-LI Imago item directly to an SL player
 * using their SL Username (web checkout) and/or SL Avatar UUID (InRealm SL Viewer).
 */
export async function purchaseInRealmGuestItem(
  input: GuestPurchaseInput,
  baseUrl?: string,
): Promise<InRealmOwnedItem> {
  const res = await fetch(`${apiBase(baseUrl)}/api/v1/inrealm/guest-purchase`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await parseApiError(res, "Guest purchase failed");
  return (await res.json()) as InRealmOwnedItem;
}
