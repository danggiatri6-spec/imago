export interface InRealmSpatialPlacement {
  spaceId?: string;
  regionName: string;
  parcelUuid?: string;
  anchorPosition: [number, number, number]; // SL Z-up region coordinates (x: 0..256, y: 0..256, z: 0..4096)
  yawDegrees: number;
  footprintMeters: [number, number];
  allowRelativeFallback: boolean;
  previewEnabled: boolean;
  shareUrl?: string;
  slurl?: string;
  scenePackManifest?: InRealmScenePackV1;
  updatedAt?: string;
}

export interface InRealmScenePackModel {
  id: string;
  name: string;
  asset: string;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
}

export interface InRealmScenePackV1 {
  format: "inrealm-scene-pack";
  formatVersion: 1;
  scene: {
    id: string;
    slug: string;
    title: string;
    description?: string;
    updatedAt: string;
  };
  placement: {
    regionName: string;
    parcelUuid?: string;
    anchorPosition: [number, number, number];
    yawDegrees: number;
    footprintMeters: [number, number];
    allowRelativeFallback: boolean;
  };
  content: {
    environment?: {
      type: "equirectangular";
      image: string;
      rotationDegrees: number;
      exposure: number;
    };
    models: InRealmScenePackModel[];
    thumbnail?: string;
  };
}

export interface ThreeSceneModelInput {
  id: string;
  name: string;
  assetPath: string;
  position: [number, number, number]; // Three.js Y-up
  rotationQuat?: [number, number, number, number]; // Three.js Y-up [x, y, z, w]
  scale?: [number, number, number]; // Three.js Y-up
}

export interface EphemeralPreviewSession {
  sessionId: string;
  token: string;
  ttlSeconds: number;
  expiresAt: string;
  scene: {
    id: string;
    slug: string;
    title: string;
    shareUrl: string;
    slurl: string;
  };
  placement: InRealmSpatialPlacement;
  manifest: InRealmScenePackV1;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Convert Three.js Y-up position [x, y, z] to Second Life Z-up [x, -z, y].
 */
export function threeToSlPosition(pos: [number, number, number]): [number, number, number] {
  return [pos[0], -pos[2], pos[1]];
}

/**
 * Convert Three.js Y-up scale [sx, sy, sz] to Second Life Z-up [sx, sz, sy].
 */
export function threeToSlScale(scale: [number, number, number]): [number, number, number] {
  return [scale[0], scale[2], scale[1]];
}

/**
 * Convert Three.js Y-up quaternion [x, y, z, w] into Second Life Z-up basis.
 * Basis change is a +90deg rotation around X: q_sl = q_basis * q_three * q_basis^-1
 * which maps quaternion vector components (x, y, z) -> (x, -z, y).
 */
export function threeToSlQuaternion(
  q: [number, number, number, number],
): [number, number, number, number] {
  const [x, y, z, w] = q;
  return [x, -z, y, w];
}

export function buildSlurl(
  regionName: string,
  anchorPosition: [number, number, number],
  baseUrl = "https://inrealm.cc",
  yaw?: number,
): string {
  const clean = regionName.trim();
  if (!clean) return "";
  const [x, y, z] = anchorPosition;
  const origin = baseUrl.replace(/\/+$/, "");
  const params = new URLSearchParams({
    region: clean,
    x: x.toFixed(1),
    y: y.toFixed(1),
    z: z.toFixed(1),
  });
  if (typeof yaw === "number" && Number.isFinite(yaw)) {
    params.set("yaw", yaw.toFixed(3));
  }
  return `${origin}/?${params.toString()}`;
}

export function parseInRealmLocationParams(search: string): {
  region: string;
  x: number;
  y: number;
  z: number;
  yaw?: number;
} | null {
  const params = new URLSearchParams(search);
  const region = (params.get("region") ?? "").trim();
  const x = Number(params.get("x"));
  const y = Number(params.get("y"));
  const z = Number(params.get("z"));
  if (!region || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }
  const rawYaw = params.get("yaw");
  if (rawYaw !== null && rawYaw.trim() !== "") {
    const yaw = Number(rawYaw);
    if (Number.isFinite(yaw)) {
      return { region, x, y, z, yaw };
    }
  }
  return { region, x, y, z };
}

export function buildInRealmShareUrl(slug: string, baseUrl = "https://inrealm.cc"): string {
  return `${baseUrl.replace(/\/+$/, "")}/s/${encodeURIComponent(slug.trim().toLowerCase())}`;
}

export function parseInRealmSceneRef(raw: string): { slug: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (!trimmed.includes("://") && !trimmed.includes("/")) {
    const slug = trimmed.toLowerCase();
    return SLUG_RE.test(slug) && slug.length <= 80 ? { slug } : null;
  }
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(normalized);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (host !== "inrealm.cc" && host !== "www.inrealm.cc") return null;
    const parts = u.pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
    let slug = "";
    if (parts.length === 2 && (parts[0] === "s" || parts[0] === "scene" || parts[0] === "scenes")) {
      slug = parts[1].toLowerCase();
    } else if (parts.length === 1) {
      slug = parts[0].toLowerCase();
    }
    return SLUG_RE.test(slug) && slug.length <= 80 ? { slug } : null;
  } catch {
    return null;
  }
}

export function buildInRealmScenePackManifest(input: {
  spaceId: string;
  slug: string;
  title: string;
  description?: string;
  placement: InRealmSpatialPlacement;
  models: ThreeSceneModelInput[];
  environmentImage?: string;
  thumbnail?: string;
}): InRealmScenePackV1 {
  return {
    format: "inrealm-scene-pack",
    formatVersion: 1,
    scene: {
      id: input.spaceId,
      slug: input.slug,
      title: input.title,
      description: input.description,
      updatedAt: new Date().toISOString(),
    },
    placement: {
      regionName: input.placement.regionName.trim(),
      parcelUuid: input.placement.parcelUuid?.trim() || undefined,
      anchorPosition: input.placement.anchorPosition,
      yawDegrees: input.placement.yawDegrees,
      footprintMeters: input.placement.footprintMeters,
      allowRelativeFallback: input.placement.allowRelativeFallback,
    },
    content: {
      environment: input.environmentImage
        ? {
            type: "equirectangular",
            image: input.environmentImage,
            rotationDegrees: input.placement.yawDegrees,
            exposure: 1,
          }
        : undefined,
      models: input.models.map((m) => ({
        id: m.id,
        name: m.name,
        asset: m.assetPath,
        position: threeToSlPosition(m.position),
        rotation: threeToSlQuaternion(m.rotationQuat ?? [0, 0, 0, 1]),
        scale: threeToSlScale(m.scale ?? [1, 1, 1]),
      })),
      thumbnail: input.thumbnail,
    },
  };
}

function apiBase(override?: string): string {
  if (override !== undefined) return override.replace(/\/+$/, "");
  const envBase = (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_API_BASE_URL ?? "";
  return envBase.replace(/\/+$/, "");
}

export async function getSpaceInRealmPlacement(
  spaceId: string,
  baseUrl?: string,
): Promise<InRealmSpatialPlacement> {
  const res = await fetch(`${apiBase(baseUrl)}/api/v1/spaces/${encodeURIComponent(spaceId)}/inrealm-placement`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Failed to load InRealm placement (${res.status})`);
  return (await res.json()) as InRealmSpatialPlacement;
}

export async function saveSpaceInRealmPlacement(
  spaceId: string,
  placement: InRealmSpatialPlacement,
  baseUrl?: string,
): Promise<InRealmSpatialPlacement> {
  const res = await fetch(`${apiBase(baseUrl)}/api/v1/spaces/${encodeURIComponent(spaceId)}/inrealm-placement`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      regionName: placement.regionName,
      parcelUuid: placement.parcelUuid ?? "",
      anchorPosition: placement.anchorPosition,
      yawDegrees: placement.yawDegrees,
      footprintMeters: placement.footprintMeters,
      allowRelativeFallback: placement.allowRelativeFallback,
      previewEnabled: placement.previewEnabled,
      scenePackManifest: placement.scenePackManifest ?? {},
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Failed to save InRealm placement (${res.status}): ${body}`);
  }
  return (await res.json()) as InRealmSpatialPlacement;
}

export async function requestEphemeralPreviewSession(
  sceneRef: string,
  avatarUuid: string,
  baseUrl?: string,
): Promise<EphemeralPreviewSession> {
  const parsed = parseInRealmSceneRef(sceneRef);
  if (!parsed) {
    throw new Error("Only valid inrealm.cc scene URLs or slugs are allowed");
  }
  const res = await fetch(`${apiBase(baseUrl)}/api/v1/inrealm/preview-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sceneRef, avatarUuid }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Preview session rejected (${res.status}): ${body}`);
  }
  return (await res.json()) as EphemeralPreviewSession;
}
