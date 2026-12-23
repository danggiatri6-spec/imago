import type { WorldDetail, WorldSummary } from "../types";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";
import type { SpaceTierId } from "../viewer/social/SpaceAndSafetyPanel";
import { safeLocalStorageSetItem } from "./userPreferencesStore";
import { DEFAULT_DEMO_SCENE } from "../features/discovery/demoCatalogue";

export const CUSTOM_SIMS_STORAGE_KEY = "world_custom_sims_v1";
const DELETED_SEED_SIMS_KEY = "world_deleted_seed_sims_v1";
const TRIAL_POLICY_DAYS_KEY = "inrealm_default_trial_days_v1";
const CLEANUP_AUDIT_LOGS_KEY = "inrealm_cleanup_audit_logs_v1";

export type CustomSimSizeMeters = 64 | 128 | 256 | 512 | 1024;
export type CustomSimScenePreset = "default" | "ponlai" | "tidewater" | "ultrawater" | "skybox-golden" | "skybox-aurora" | "skybox-cloud";
export type ScenePublishStatus = "draft" | "published";
export type SceneBillingTier = "trial" | "paid" | "admin_exempt";

export interface CleanupAuditLogEntry {
  id: string;
  simId: string;
  simTitle: string;
  slug: string;
  creatorUserId: string;
  creatorName: string;
  cleanedAtIso: string;
  reason: string;
}

export interface CustomSimRecord {
  id: string;
  kind?: "sim" | "skybox";
  title: string;
  slug?: string;
  description: string;
  spaceTier: Extract<SpaceTierId, "anna" | "sandbox" | "private-land">;
  terrainPreset: TerrainPreset;
  scenePreset?: CustomSimScenePreset;
  oceanEnabled?: boolean;
  skyboxAnchorZ?: number;
  modelAssetUrl?: string;
  sizeMeters: CustomSimSizeMeters;
  publishStatus?: ScenePublishStatus;
  publishedAtIso?: string | null;
  scheduledPublishAtIso?: string | null;
  estateGroupId?: string;
  billingTier?: SceneBillingTier;
  trialExpiresAtIso?: string | null;
  createdAtIso: string;
  createdByUserId: string;
  createdByName: string;
  /** Personal land granted to every registered Player on signup. */
  isHomestead?: boolean;
}

export const SIM_SIZE_QUOTA_TABLE: Record<CustomSimSizeMeters, { label: string; liQuota: number; hint: string }> = {
  64: { label: "64×64㎡", liQuota: 500, hint: "精品小展厅 / 单品花房" },
  128: { label: "128×128㎡", liQuota: 1500, hint: "中型花园 / 独栋住宅展区" },
  256: { label: "256×256㎡", liQuota: 5000, hint: "标准 256×256 区域尺寸" },
  512: { label: "512×512㎡", liQuota: 15000, hint: "大型庄园 / 多建筑展区" },
  1024: { label: "1024×1024㎡", liQuota: 30000, hint: "超大沙盒 / 公共广场" },
};

export function slugifyCustomSimTitle(title: string, fallbackId = "scene"): string {
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || fallbackId;
}

export function getDefaultTrialDays(): number {
  if (typeof window === "undefined") return 14;
  try {
    const raw = Number(window.localStorage.getItem(TRIAL_POLICY_DAYS_KEY));
    return Number.isFinite(raw) && raw >= 1 && raw <= 365 ? Math.round(raw) : 14;
  } catch {
    return 14;
  }
}

export function setDefaultTrialDays(days: number): number {
  const clamped = Math.max(1, Math.min(365, Math.round(days)));
  safeLocalStorageSetItem(TRIAL_POLICY_DAYS_KEY, String(clamped));
  return clamped;
}

export function loadCleanupAuditLogs(): CleanupAuditLogEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CLEANUP_AUDIT_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CleanupAuditLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function isAdminRoleString(role: string | null | undefined): boolean {
  const r = (role ?? "").toLowerCase();
  return r === "admin" || r === "super_admin" || r === "superadmin";
}

/**
 * Land ownership grants full Creator permissions on one's own parcel/sim,
 * even if the user's global platform role is "player" / "member".
 */
export function canManageScene(
  sim: Pick<CustomSimRecord, "createdByUserId">,
  viewerUserId: string | null,
  viewerRole: string | null,
): boolean {
  if (isAdminRoleString(viewerRole)) return true;
  if (viewerUserId && viewerUserId === sim.createdByUserId) return true;
  return false;
}

export function resolveEffectivePublishStatus(
  sim: Pick<CustomSimRecord, "publishStatus" | "scheduledPublishAtIso">,
  nowMs = Date.now(),
): ScenePublishStatus {
  // Backward compatibility: historical records without publishStatus default to "published"
  if (!sim.publishStatus) return "published";
  if (sim.publishStatus === "published") return "published";
  if (sim.scheduledPublishAtIso) {
    const ts = Date.parse(sim.scheduledPublishAtIso);
    if (Number.isFinite(ts) && ts <= nowMs) return "published";
  }
  return "draft";
}

export function isSceneVisibleToUser(
  sim: CustomSimRecord,
  viewerUserId: string | null,
  viewerRole: string | null,
  nowMs = Date.now(),
): boolean {
  if (resolveEffectivePublishStatus(sim, nowMs) === "published") return true;
  if (isAdminRoleString(viewerRole)) return true;
  if (viewerUserId && viewerUserId === sim.createdByUserId) return true;
  return false;
}

export function getTrialRemainingDays(sim: CustomSimRecord, nowMs = Date.now()): number | null {
  if (sim.billingTier === "paid" || sim.billingTier === "admin_exempt" || !sim.trialExpiresAtIso) {
    return null;
  }
  const expiresMs = Date.parse(sim.trialExpiresAtIso);
  if (!Number.isFinite(expiresMs)) return null;
  return Math.ceil((expiresMs - nowMs) / (24 * 60 * 60 * 1000));
}

export const DEFAULT_ADMIN_SEED_SIMS: CustomSimRecord[] = [
  {
    id: "sim-ponlai",
    title: "ponlai",
    description:
      "基于 GitHub HuberyLL/ponlai 视觉管线打造的蓬莱海岛 Sim：清澈碧海、风动竹林与草甸、海岸浪沫、体积云雾与昼夜星穹（WebGL 全端适配版）。",
    spaceTier: "anna",
    terrainPreset: "island",
    scenePreset: "ponlai",
    sizeMeters: 512,
    createdAtIso: "2026-12-14T00:00:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
  {
    id: "sim-ultrawater",
    title: "ultrawater",
    description:
      "基于 GitHub IanCadle/Ultra-Water（MIT）打造的纯 WebGL2 独立海洋 Sim：4 级联 Tessendorf FFT 真实海浪、海岸碎浪与浪花喷雾、水下焦散与深海散射、平面反射、浮力漂浮物及 AgX 电影级后处理。",
    spaceTier: "sandbox",
    terrainPreset: "island",
    scenePreset: "ultrawater",
    sizeMeters: 1024,
    createdAtIso: "2026-12-14T00:05:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
  {
    id: "sim-skybox-golden",
    title: "Golden Horizon Skybox",
    description:
      "InRealm 自动化部署 Skybox Scene：360° 日落云海全景天穹、悬浮轻奢大理石无边露台、空中镜面泳池与玻璃观景廊（支持后台挂载自定义 GLB）。",
    spaceTier: "private-land",
    terrainPreset: "island",
    scenePreset: "skybox-golden",
    sizeMeters: 256,
    createdAtIso: "2026-12-14T00:10:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
  {
    id: "sim-skybox-aurora",
    title: "Aurora Glass Skybox",
    description:
      "InRealm 自动化部署 Skybox Scene：360° 极光银河星穹全景、悬浮曜石冰晶观景台、极光星池与星环穹顶。",
    spaceTier: "private-land",
    terrainPreset: "island",
    scenePreset: "skybox-aurora",
    sizeMeters: 256,
    createdAtIso: "2026-12-14T00:12:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
  {
    id: "sim-skybox-cloud",
    title: "Celestial Cloud Skybox",
    description:
      "InRealm 自动化部署 Skybox Scene：360° 晴空蓬莱云海全景、悬浮白玉石空中庭院与浅水莲池。",
    spaceTier: "private-land",
    terrainPreset: "island",
    scenePreset: "skybox-cloud",
    sizeMeters: 256,
    createdAtIso: "2026-12-14T00:14:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
  {
    id: "sim-tidewater",
    title: "Tidewater 热带渔村",
    description: "基于 Tidewater 开源项目改编的可行走热带海岛：海湾沙滩、木栈桥、渔村、礁盘与棕榈林。",
    spaceTier: "anna",
    terrainPreset: "island",
    scenePreset: "tidewater",
    sizeMeters: 512,
    createdAtIso: "2026-12-23T00:00:00.000Z",
    createdByUserId: "system-admin",
    createdByName: "System Admin",
  },
];

function loadDeletedSeedIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(DELETED_SEED_SIMS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function markSeedDeleted(simId: string): void {
  if (typeof window === "undefined") return;
  const set = loadDeletedSeedIds();
  set.add(simId);
  safeLocalStorageSetItem(DELETED_SEED_SIMS_KEY, JSON.stringify(Array.from(set)));
}

export function loadCustomSims(): CustomSimRecord[] {
  if (typeof window === "undefined") return [...DEFAULT_ADMIN_SEED_SIMS];
  let stored: CustomSimRecord[] = [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SIMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) stored = parsed as CustomSimRecord[];
    }
  } catch {
    stored = [];
  }

  const deletedSeeds = loadDeletedSeedIds();
  const existingIds = new Set(stored.map((s) => s.id));
  const missingSeeds = DEFAULT_ADMIN_SEED_SIMS.filter(
    (seed) => !existingIds.has(seed.id) && !deletedSeeds.has(seed.id),
  );
  if (missingSeeds.length > 0) {
    const merged = [...stored, ...missingSeeds];
    saveCustomSims(merged);
    return merged;
  }
  return stored;
}

export function saveCustomSims(sims: CustomSimRecord[]): boolean {
  if (typeof window === "undefined") return false;
  return safeLocalStorageSetItem(CUSTOM_SIMS_STORAGE_KEY, JSON.stringify(sims));
}

export function resolveTierForSimSize(sizeMeters: CustomSimSizeMeters): CustomSimRecord["spaceTier"] {
  if (sizeMeters === 1024) return "sandbox";
  if (sizeMeters === 512) return "anna";
  return "private-land";
}

export function createCustomSim(params: {
  kind?: "sim" | "skybox";
  title: string;
  description?: string;
  sizeMeters: CustomSimSizeMeters;
  terrainPreset: TerrainPreset;
  scenePreset?: CustomSimScenePreset;
  oceanEnabled?: boolean;
  skyboxAnchorZ?: number;
  modelAssetUrl?: string;
  publishStatus?: ScenePublishStatus;
  scheduledPublishAtIso?: string | null;
  estateGroupId?: string;
  billingTier?: SceneBillingTier;
  trialDays?: number;
  createdByUserId: string;
  createdByName: string;
  isHomestead?: boolean;
}): CustomSimRecord {
  const existing = loadCustomSims();
  const kind = params.kind ?? (params.scenePreset?.startsWith("skybox-") ? "skybox" : "sim");
  const title = params.title.trim() || `${kind === "skybox" ? "Skybox" : "Sim"} #${existing.length + 1}`;
  const baseSlug = slugifyCustomSimTitle(title, `${kind}-${existing.length + 1}`);
  const takenSlugs = new Set(existing.map((s) => (s.slug || slugifyCustomSimTitle(s.title, s.id)).toLowerCase()));
  let uniqueSlug = baseSlug;
  let suffix = 2;
  while (takenSlugs.has(uniqueSlug.toLowerCase())) {
    uniqueSlug = `${baseSlug}-${suffix++}`;
  }

  const spaceTier = resolveTierForSimSize(params.sizeMeters);
  const scenePreset: CustomSimScenePreset = params.scenePreset ?? (kind === "skybox" ? "skybox-golden" : "default");
  const oceanEnabled = params.oceanEnabled ?? (kind === "skybox" ? false : true);
  const publishStatus: ScenePublishStatus = params.publishStatus ?? "draft";
  const nowIso = new Date().toISOString();
  const billingTier: SceneBillingTier = params.billingTier ?? "trial";
  const trialDays = params.trialDays ?? getDefaultTrialDays();
  const trialExpiresAtIso =
    billingTier === "trial"
      ? new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

  const record: CustomSimRecord = {
    id: `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    title,
    slug: uniqueSlug,
    description:
      params.description?.trim() ||
      (kind === "skybox"
        ? `${params.sizeMeters}×${params.sizeMeters}㎡ 空中 Skybox 场景（高度 ${params.skyboxAnchorZ ?? 500}m · ${oceanEnabled ? "含海洋" : "纯天空无海洋"}）。`
        : scenePreset === "ponlai"
          ? `${params.sizeMeters}×${params.sizeMeters}㎡ Ponlai 蓬莱海岛风貌 Sim（风动竹林、草甸、体积云与碧海）。`
          : scenePreset === "ultrawater"
            ? `${params.sizeMeters}×${params.sizeMeters}㎡ Ultra-Water 独立海洋 Sim（4 级联 FFT 海浪、碎浪、水下焦散与浮力物理）。`
            : `${params.sizeMeters}×${params.sizeMeters}㎡ 独立 Sim 区域（${params.terrainPreset} · ${oceanEnabled ? "海洋环绕" : "纯陆地无海洋"}）。`),
    spaceTier,
    terrainPreset: params.terrainPreset,
    scenePreset,
    oceanEnabled,
    skyboxAnchorZ: kind === "skybox" ? (params.skyboxAnchorZ ?? 500) : undefined,
    modelAssetUrl: params.modelAssetUrl?.trim() || undefined,
    sizeMeters: params.sizeMeters,
    publishStatus,
    publishedAtIso: publishStatus === "published" ? nowIso : null,
    scheduledPublishAtIso: params.scheduledPublishAtIso ?? null,
    estateGroupId: params.estateGroupId?.trim() || undefined,
    billingTier,
    trialExpiresAtIso,
    createdAtIso: nowIso,
    createdByUserId: params.createdByUserId,
    createdByName: params.createdByName,
    isHomestead: params.isHomestead,
  };
  saveCustomSims([record, ...existing]);
  return record;
}

/** Every registered Player receives one personal land parcel where they hold Creator rights. */
export function ensurePlayerHomestead(userId: string, displayName: string): CustomSimRecord {
  const existing = loadCustomSims();
  const own = existing.find((sim) => sim.createdByUserId === userId && sim.isHomestead);
  if (own) return own;
  return createCustomSim({
    title: `${displayName || "我的"} 的家园`,
    description: "注册玩家获赠的个人土地：在自己的土地上拥有 Creator 建造、地形与环境权限。",
    sizeMeters: 128,
    terrainPreset: "flat-sandbox",
    scenePreset: "default",
    oceanEnabled: true,
    publishStatus: "draft",
    billingTier: "admin_exempt",
    createdByUserId: userId,
    createdByName: displayName || userId,
    isHomestead: true,
  });
}

export function updateCustomSimPublishStatus(
  simId: string,
  status: ScenePublishStatus,
  scheduledPublishAtIso?: string | null,
): CustomSimRecord[] {
  const nowIso = new Date().toISOString();
  const next = loadCustomSims().map((s) => {
    if (s.id !== simId) return s;
    return {
      ...s,
      publishStatus: status,
      publishedAtIso: status === "published" ? (s.publishedAtIso ?? nowIso) : null,
      scheduledPublishAtIso: scheduledPublishAtIso !== undefined ? scheduledPublishAtIso : s.scheduledPublishAtIso ?? null,
    };
  });
  saveCustomSims(next);
  return next;
}

export function updateCustomSimBillingTier(
  simId: string,
  billingTier: SceneBillingTier,
  extendDays?: number,
): CustomSimRecord[] {
  const next = loadCustomSims().map((s) => {
    if (s.id !== simId) return s;
    if (billingTier !== "trial") {
      return { ...s, billingTier, trialExpiresAtIso: null };
    }
    const baseMs = s.trialExpiresAtIso ? Math.max(Date.now(), Date.parse(s.trialExpiresAtIso)) : Date.now();
    const days = extendDays ?? getDefaultTrialDays();
    return {
      ...s,
      billingTier: "trial" as const,
      trialExpiresAtIso: new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString(),
    };
  });
  saveCustomSims(next);
  return next;
}

export function purgeExpiredTrialScenes(nowMs = Date.now()): {
  remaining: CustomSimRecord[];
  cleaned: CleanupAuditLogEntry[];
} {
  const all = loadCustomSims();
  const remaining: CustomSimRecord[] = [];
  const cleaned: CleanupAuditLogEntry[] = [];

  for (const sim of all) {
    const isExempt =
      sim.billingTier === "paid" ||
      sim.billingTier === "admin_exempt" ||
      sim.createdByUserId === "system-admin" ||
      DEFAULT_ADMIN_SEED_SIMS.some((seed) => seed.id === sim.id);
    const expiresMs = sim.trialExpiresAtIso ? Date.parse(sim.trialExpiresAtIso) : NaN;

    if (!isExempt && Number.isFinite(expiresMs) && expiresMs <= nowMs) {
      cleaned.push({
        id: `cleanup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        simId: sim.id,
        simTitle: sim.title,
        slug: sim.slug || slugifyCustomSimTitle(sim.title, sim.id),
        creatorUserId: sim.createdByUserId,
        creatorName: sim.createdByName,
        cleanedAtIso: new Date(nowMs).toISOString(),
        reason: "trial_expired",
      });
    } else {
      remaining.push(sim);
    }
  }

  if (cleaned.length > 0) {
    saveCustomSims(remaining);
    const prevLogs = loadCleanupAuditLogs();
    safeLocalStorageSetItem(CLEANUP_AUDIT_LOGS_KEY, JSON.stringify([...cleaned, ...prevLogs].slice(0, 200)));
  }

  return { remaining, cleaned };
}

export function updateCustomSimOcean(simId: string, oceanEnabled: boolean): CustomSimRecord[] {
  const next = loadCustomSims().map((s) => (s.id === simId ? { ...s, oceanEnabled } : s));
  saveCustomSims(next);
  return next;
}

export function deleteCustomSim(simId: string): CustomSimRecord[] {
  if (DEFAULT_ADMIN_SEED_SIMS.some((s) => s.id === simId)) {
    markSeedDeleted(simId);
  }
  const next = loadCustomSims().filter((s) => s.id !== simId);
  saveCustomSims(next);
  return next;
}

export function customSimToWorldDetail(sim: CustomSimRecord): WorldDetail {
  const isSkybox = sim.kind === "skybox" || Boolean(sim.scenePreset?.startsWith("skybox-"));
  const oceanEnabled = sim.oceanEnabled ?? !isSkybox;
  const baseWater =
    sim.scenePreset === "ponlai"
      ? {
          enabled: oceanEnabled,
          mode: "ocean" as const,
          size: 512,
          levelY: -0.05,
          waveHeight: 0.42,
          waveSpeed: 1.15,
          deepColor: "#0b4f6c",
          shallowColor: "#2dd4bf",
          opacity: 0.86,
        }
      : sim.scenePreset === "ultrawater"
        ? {
            enabled: oceanEnabled,
            mode: "ocean" as const,
            size: 2400,
            levelY: 0,
            waveHeight: 0.55,
            waveSpeed: 1.2,
            deepColor: "#062b46",
            shallowColor: "#14b8a6",
            opacity: 0.9,
          }
        : {
            ...(DEFAULT_DEMO_SCENE.water ?? {
              enabled: oceanEnabled,
              mode: "ocean" as const,
              size: 256,
              levelY: -0.22,
              waveHeight: 0.42,
              waveSpeed: 1.0,
              deepColor: "#0c4b85",
              shallowColor: "#1995ad",
              opacity: 0.88,
            }),
            enabled: oceanEnabled,
          };

  return {
    id: sim.id,
    creatorId: sim.createdByUserId,
    title: sim.title,
    category: isSkybox ? "Skybox" : "Sim",
    description: sim.description,
    tags: [
      isSkybox ? "custom-skybox" : "custom-sim",
      `${sim.sizeMeters}x${sim.sizeMeters}`,
      sim.terrainPreset,
      sim.spaceTier,
      oceanEnabled ? "ocean-on" : "ocean-off",
      ...(sim.scenePreset === "ponlai" ? ["ponlai", "bamboo", "ocean", "clouds"] : []),
      ...(sim.scenePreset === "ultrawater" ? ["ultrawater", "fft-ocean", "caustics", "webgl2"] : []),
    ],
    status: "published",
    visibility: "public",
    updatedAt: sim.createdAtIso,
    isDemo: true,
    creator: {
      id: sim.createdByUserId,
      displayName: sim.createdByName,
      handle: "admin",
      bio: "System Administrator",
    },
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      modelAssetUrl: sim.modelAssetUrl || DEFAULT_DEMO_SCENE.modelAssetUrl,
      spawnPoint:
        sim.scenePreset === "ultrawater"
          ? { x: 148, y: 1.3, z: -256.3 }
          : DEFAULT_DEMO_SCENE.spawnPoint,
      water: baseWater,
      primitives: [],
    },
  };
}

export function customSimToWorldSummary(sim: CustomSimRecord): WorldSummary {
  const detail = customSimToWorldDetail(sim);
  return {
    id: detail.id,
    creatorId: detail.creatorId,
    title: detail.title,
    category: detail.category,
    description: detail.description,
    tags: detail.tags,
    status: detail.status,
    visibility: detail.visibility,
    updatedAt: detail.updatedAt,
    isDemo: true,
    creator: detail.creator,
  };
}
