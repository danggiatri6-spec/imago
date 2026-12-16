import type { WorldDetail, WorldSummary } from "../types";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";
import type { SpaceTierId } from "../viewer/social/SpaceAndSafetyPanel";
import { safeLocalStorageSetItem } from "./userPreferencesStore";
import { DEFAULT_DEMO_SCENE } from "../features/discovery/demoCatalogue";

export const CUSTOM_SIMS_STORAGE_KEY = "world_custom_sims_v1";
const DELETED_SEED_SIMS_KEY = "world_deleted_seed_sims_v1";

export type CustomSimSizeMeters = 256 | 512 | 1024;
export type CustomSimScenePreset = "default" | "ponlai" | "ultrawater" | "skybox-golden" | "skybox-aurora" | "skybox-cloud";

export interface CustomSimRecord {
  id: string;
  kind?: "sim" | "skybox";
  title: string;
  description: string;
  spaceTier: Extract<SpaceTierId, "anna" | "sandbox" | "private-land">;
  terrainPreset: TerrainPreset;
  scenePreset?: CustomSimScenePreset;
  oceanEnabled?: boolean;
  skyboxAnchorZ?: number;
  modelAssetUrl?: string;
  sizeMeters: CustomSimSizeMeters;
  createdAtIso: string;
  createdByUserId: string;
  createdByName: string;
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
  createdByUserId: string;
  createdByName: string;
}): CustomSimRecord {
  const existing = loadCustomSims();
  const kind = params.kind ?? (params.scenePreset?.startsWith("skybox-") ? "skybox" : "sim");
  const title = params.title.trim() || `${kind === "skybox" ? "Skybox" : "Sim"} #${existing.length + 1}`;
  const spaceTier = resolveTierForSimSize(params.sizeMeters);
  const scenePreset: CustomSimScenePreset = params.scenePreset ?? (kind === "skybox" ? "skybox-golden" : "default");
  const oceanEnabled = params.oceanEnabled ?? (kind === "skybox" ? false : true);
  const record: CustomSimRecord = {
    id: `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    title,
    description:
      params.description?.trim() ||
      (kind === "skybox"
        ? `${params.sizeMeters}×${params.sizeMeters}㎡ 空中 Skybox 场景（高度 ${params.skyboxAnchorZ ?? 500}m · ${oceanEnabled ? "含海洋" : "纯天空无海洋"}）。`
        : scenePreset === "ponlai"
          ? `${params.sizeMeters}×${params.sizeMeters}㎡ Ponlai 蓬莱海岛风貌 Sim（风动竹林、草甸、体积云与碧海）。`
          : scenePreset === "ultrawater"
            ? `${params.sizeMeters}×${params.sizeMeters}㎡ Ultra-Water 独立海洋 Sim（4 级联 FFT 海浪、碎浪、水下焦散与浮力物理）。`
            : `${params.sizeMeters}×${params.sizeMeters}㎡ 独立 Sim 区域（${params.terrainPreset}），拥有完全独立的物体与环境存档。`),
    spaceTier,
    terrainPreset: params.terrainPreset,
    scenePreset,
    oceanEnabled,
    skyboxAnchorZ: kind === "skybox" ? (params.skyboxAnchorZ ?? 500) : undefined,
    modelAssetUrl: params.modelAssetUrl?.trim() || undefined,
    sizeMeters: params.sizeMeters,
    createdAtIso: new Date().toISOString(),
    createdByUserId: params.createdByUserId,
    createdByName: params.createdByName,
  };
  saveCustomSims([record, ...existing]);
  return record;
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
