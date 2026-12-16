import { safeLocalStorageSetItem } from "./userPreferencesStore";
import { isSuperAdminRole, type TrustedSessionUser } from "./platformSession";
import type { CustomSimRecord } from "./customSimsStore";
import { loadSimAssetPack } from "../viewer/assets/ponlaiAssetPack";

export const BILLING_RATES_STORAGE_KEY = "world_billing_rates_v1";
export const SCENE_MONTHLY_USAGE_STORAGE_KEY = "world_scene_monthly_usage_v1";

export type BillingCurrency = "CNY" | "USD";
export type SceneBillStatus = "open" | "invoiced" | "paid" | "overdue";

export interface BillingRateAuditEntry {
  changedAtIso: string;
  changedByUserId: string;
  changedByName: string;
  storageRatePerGbMonth: number;
  trafficRatePerGb: number;
  freeStorageQuotaMb: number;
  freeTrafficQuotaGb: number;
  currency: BillingCurrency;
}

export interface BillingRateConfig {
  currency: BillingCurrency;
  storageRatePerGbMonth: number;
  trafficRatePerGb: number;
  freeStorageQuotaMb: number;
  freeTrafficQuotaGb: number;
  updatedAtIso: string;
  updatedByUserId: string;
  updatedByName: string;
  rateHistory: BillingRateAuditEntry[];
}

export interface SceneMonthlyUsageRecord {
  billingMonth: string;
  simId: string;
  simTitle: string;
  simKind: "sim" | "skybox";
  ownerUserId: string;
  ownerName: string;
  storageMb: number;
  trafficGb: number;
  visitCount: number;
  assetFileCount: number;
  billStatus: SceneBillStatus;
  updatedAtIso: string;
  notes?: string;
}

export interface SceneMonthlyBillLine {
  usage: SceneMonthlyUsageRecord;
  storageGb: number;
  billableStorageGb: number;
  storageFee: number;
  billableTrafficGb: number;
  trafficFee: number;
  totalFee: number;
}

export interface UserMonthlyBillingSummary {
  billingMonth: string;
  ownerUserId: string;
  ownerName: string;
  sceneCount: number;
  totalStorageMb: number;
  totalStorageGb: number;
  totalTrafficGb: number;
  totalVisits: number;
  totalStorageFee: number;
  totalTrafficFee: number;
  totalFee: number;
  scenes: SceneMonthlyBillLine[];
}

export const DEFAULT_BILLING_RATE_CONFIG: BillingRateConfig = {
  currency: "CNY",
  storageRatePerGbMonth: 2.5,
  trafficRatePerGb: 0.8,
  freeStorageQuotaMb: 0,
  freeTrafficQuotaGb: 0,
  updatedAtIso: "2026-12-01T00:00:00.000Z",
  updatedByUserId: "system-super-admin",
  updatedByName: "System Super Admin",
  rateHistory: [],
};

export function getCurrentBillingMonth(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getCurrencySymbol(currency: BillingCurrency): string {
  return currency === "USD" ? "$" : "¥";
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function roundMetric(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round((Number.isFinite(value) ? Math.max(0, value) : 0) * factor) / factor;
}

function clampNonNegative(v: number): number {
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

export function loadBillingRates(): BillingRateConfig {
  if (typeof window === "undefined") return { ...DEFAULT_BILLING_RATE_CONFIG };
  try {
    const raw = window.localStorage.getItem(BILLING_RATES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BILLING_RATE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<BillingRateConfig>;
    return {
      currency: parsed.currency === "USD" ? "USD" : "CNY",
      storageRatePerGbMonth: clampNonNegative(
        typeof parsed.storageRatePerGbMonth === "number"
          ? parsed.storageRatePerGbMonth
          : DEFAULT_BILLING_RATE_CONFIG.storageRatePerGbMonth,
      ),
      trafficRatePerGb: clampNonNegative(
        typeof parsed.trafficRatePerGb === "number"
          ? parsed.trafficRatePerGb
          : DEFAULT_BILLING_RATE_CONFIG.trafficRatePerGb,
      ),
      freeStorageQuotaMb: clampNonNegative(
        typeof parsed.freeStorageQuotaMb === "number"
          ? parsed.freeStorageQuotaMb
          : DEFAULT_BILLING_RATE_CONFIG.freeStorageQuotaMb,
      ),
      freeTrafficQuotaGb: clampNonNegative(
        typeof parsed.freeTrafficQuotaGb === "number"
          ? parsed.freeTrafficQuotaGb
          : DEFAULT_BILLING_RATE_CONFIG.freeTrafficQuotaGb,
      ),
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : DEFAULT_BILLING_RATE_CONFIG.updatedAtIso,
      updatedByUserId:
        typeof parsed.updatedByUserId === "string"
          ? parsed.updatedByUserId
          : DEFAULT_BILLING_RATE_CONFIG.updatedByUserId,
      updatedByName:
        typeof parsed.updatedByName === "string"
          ? parsed.updatedByName
          : DEFAULT_BILLING_RATE_CONFIG.updatedByName,
      rateHistory: Array.isArray(parsed.rateHistory) ? parsed.rateHistory.slice(0, 30) : [],
    };
  } catch {
    return { ...DEFAULT_BILLING_RATE_CONFIG };
  }
}

export function updateBillingRatesAsSuperAdmin(
  actor: Pick<TrustedSessionUser, "userId" | "displayName" | "role"> | null | undefined,
  patch: {
    currency?: BillingCurrency;
    storageRatePerGbMonth: number;
    trafficRatePerGb: number;
    freeStorageQuotaMb?: number;
    freeTrafficQuotaGb?: number;
  },
): { ok: boolean; rates?: BillingRateConfig; error?: string } {
  if (!actor || !isSuperAdminRole(actor.role)) {
    return {
      ok: false,
      error: "权限拒绝：仅超级管理员（Super Admin）可以修改空间费率与流量费率。",
    };
  }
  if (!Number.isFinite(patch.storageRatePerGbMonth) || patch.storageRatePerGbMonth < 0) {
    return { ok: false, error: "空间费率必须为大于或等于 0 的有效数字。" };
  }
  if (!Number.isFinite(patch.trafficRatePerGb) || patch.trafficRatePerGb < 0) {
    return { ok: false, error: "流量费率必须为大于或等于 0 的有效数字。" };
  }

  const prev = loadBillingRates();
  const nowIso = new Date().toISOString();
  const currency: BillingCurrency = patch.currency ?? prev.currency;
  const freeStorageQuotaMb = clampNonNegative(patch.freeStorageQuotaMb ?? prev.freeStorageQuotaMb);
  const freeTrafficQuotaGb = clampNonNegative(patch.freeTrafficQuotaGb ?? prev.freeTrafficQuotaGb);
  const storageRatePerGbMonth = roundMetric(patch.storageRatePerGbMonth, 4);
  const trafficRatePerGb = roundMetric(patch.trafficRatePerGb, 4);

  const auditEntry: BillingRateAuditEntry = {
    changedAtIso: nowIso,
    changedByUserId: actor.userId,
    changedByName: actor.displayName,
    storageRatePerGbMonth,
    trafficRatePerGb,
    freeStorageQuotaMb,
    freeTrafficQuotaGb,
    currency,
  };

  const next: BillingRateConfig = {
    currency,
    storageRatePerGbMonth,
    trafficRatePerGb,
    freeStorageQuotaMb,
    freeTrafficQuotaGb,
    updatedAtIso: nowIso,
    updatedByUserId: actor.userId,
    updatedByName: actor.displayName,
    rateHistory: [auditEntry, ...prev.rateHistory].slice(0, 30),
  };

  if (typeof window !== "undefined") {
    safeLocalStorageSetItem(BILLING_RATES_STORAGE_KEY, JSON.stringify(next));
  }
  return { ok: true, rates: next };
}

export function loadAllSceneMonthlyUsages(): SceneMonthlyUsageRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SCENE_MONTHLY_USAGE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SceneMonthlyUsageRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveAllSceneMonthlyUsages(records: SceneMonthlyUsageRecord[]): boolean {
  if (typeof window === "undefined") return false;
  return safeLocalStorageSetItem(SCENE_MONTHLY_USAGE_STORAGE_KEY, JSON.stringify(records));
}

export function estimateSimStorageMetrics(sim: CustomSimRecord): {
  storageMb: number;
  assetFileCount: number;
} {
  const baseMb =
    sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-")
      ? 68
      : sim.sizeMeters >= 1024
        ? 320
        : sim.sizeMeters >= 512
          ? 185
          : 96;

  let uploadedBytes = 0;
  let slotCount = 0;
  try {
    const pack = loadSimAssetPack(sim.id);
    if (pack && pack.slots) {
      for (const slot of Object.values(pack.slots)) {
        if (!slot) continue;
        slotCount += 1;
        uploadedBytes += typeof slot.sizeBytes === "number" && slot.sizeBytes > 0 ? slot.sizeBytes : 12 * 1024 * 1024;
      }
    }
  } catch {
    // ignore in non-browser tests
  }

  const extraModelMb = sim.modelAssetUrl ? 28 : 0;
  const totalMb = baseMb + uploadedBytes / (1024 * 1024) + extraModelMb;
  return {
    storageMb: roundMetric(totalMb, 2),
    assetFileCount: 1 + slotCount + (sim.modelAssetUrl ? 1 : 0),
  };
}

export function syncDeployedSimsBillingUsage(
  sims: readonly CustomSimRecord[],
  billingMonth = getCurrentBillingMonth(),
): SceneMonthlyUsageRecord[] {
  const all = loadAllSceneMonthlyUsages();
  const byKey = new Map<string, SceneMonthlyUsageRecord>();
  for (const r of all) {
    byKey.set(`${r.billingMonth}::${r.simId}`, r);
  }

  let changed = false;
  const nowIso = new Date().toISOString();

  for (const sim of sims) {
    const key = `${billingMonth}::${sim.id}`;
    const existing = byKey.get(key);
    const kind: "sim" | "skybox" =
      sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-") ? "skybox" : "sim";
    const est = estimateSimStorageMetrics(sim);

    if (!existing) {
      const seedTrafficGb =
        sim.scenePreset === "ultrawater"
          ? 18.6
          : sim.scenePreset === "ponlai"
            ? 14.2
            : kind === "skybox"
              ? 6.4
              : 8.5;
      const seedVisits = Math.max(12, Math.round((seedTrafficGb * 1024) / Math.max(20, est.storageMb * 0.45)));
      byKey.set(key, {
        billingMonth,
        simId: sim.id,
        simTitle: sim.title,
        simKind: kind,
        ownerUserId: sim.createdByUserId || "system-admin",
        ownerName: sim.createdByName || "System Admin",
        storageMb: est.storageMb,
        trafficGb: seedTrafficGb,
        visitCount: seedVisits,
        assetFileCount: est.assetFileCount,
        billStatus: "open",
        updatedAtIso: nowIso,
      });
      changed = true;
    } else if (
      existing.simTitle !== sim.title ||
      existing.ownerUserId !== (sim.createdByUserId || existing.ownerUserId) ||
      existing.ownerName !== (sim.createdByName || existing.ownerName) ||
      est.storageMb > existing.storageMb + 0.5
    ) {
      byKey.set(key, {
        ...existing,
        simTitle: sim.title,
        simKind: kind,
        ownerUserId: sim.createdByUserId || existing.ownerUserId,
        ownerName: sim.createdByName || existing.ownerName,
        storageMb: Math.max(existing.storageMb, est.storageMb),
        assetFileCount: Math.max(existing.assetFileCount, est.assetFileCount),
        updatedAtIso: nowIso,
      });
      changed = true;
    }
  }

  const nextAll = Array.from(byKey.values());
  if (changed) {
    saveAllSceneMonthlyUsages(nextAll);
  }
  return nextAll.filter((r) => r.billingMonth === billingMonth);
}

export function upsertSceneMonthlyUsage(
  record: Omit<SceneMonthlyUsageRecord, "updatedAtIso">,
): SceneMonthlyUsageRecord[] {
  const all = loadAllSceneMonthlyUsages();
  const nextRec: SceneMonthlyUsageRecord = {
    ...record,
    storageMb: roundMetric(record.storageMb, 2),
    trafficGb: roundMetric(record.trafficGb, 3),
    visitCount: Math.max(0, Math.round(record.visitCount)),
    assetFileCount: Math.max(0, Math.round(record.assetFileCount)),
    updatedAtIso: new Date().toISOString(),
  };

  const idx = all.findIndex(
    (r) => r.billingMonth === nextRec.billingMonth && r.simId === nextRec.simId,
  );
  const nextAll =
    idx >= 0
      ? all.map((r, i) => (i === idx ? nextRec : r))
      : [nextRec, ...all];
  saveAllSceneMonthlyUsages(nextAll);
  return nextAll.filter((r) => r.billingMonth === nextRec.billingMonth);
}

export function updateSceneBillStatus(
  billingMonth: string,
  simId: string,
  billStatus: SceneBillStatus,
): SceneMonthlyUsageRecord[] {
  const all = loadAllSceneMonthlyUsages();
  const nextAll = all.map((r) =>
    r.billingMonth === billingMonth && r.simId === simId
      ? { ...r, billStatus, updatedAtIso: new Date().toISOString() }
      : r,
  );
  saveAllSceneMonthlyUsages(nextAll);
  return nextAll.filter((r) => r.billingMonth === billingMonth);
}

export function recordSceneTrafficBytes(simId: string, bytes: number): void {
  if (!simId || !Number.isFinite(bytes) || bytes <= 0 || typeof window === "undefined") return;
  const billingMonth = getCurrentBillingMonth();
  const all = loadAllSceneMonthlyUsages();
  const deltaGb = bytes / (1024 * 1024 * 1024);
  const idx = all.findIndex((r) => r.billingMonth === billingMonth && r.simId === simId);
  if (idx >= 0) {
    const cur = all[idx];
    all[idx] = {
      ...cur,
      trafficGb: roundMetric(cur.trafficGb + deltaGb, 4),
      visitCount: cur.visitCount + 1,
      updatedAtIso: new Date().toISOString(),
    };
    saveAllSceneMonthlyUsages(all);
  }
}

export function recordSceneStorageUploadBytes(simId: string, bytes: number): void {
  if (!simId || !Number.isFinite(bytes) || bytes <= 0 || typeof window === "undefined") return;
  const billingMonth = getCurrentBillingMonth();
  const all = loadAllSceneMonthlyUsages();
  const deltaMb = bytes / (1024 * 1024);
  const idx = all.findIndex((r) => r.billingMonth === billingMonth && r.simId === simId);
  if (idx >= 0) {
    const cur = all[idx];
    all[idx] = {
      ...cur,
      storageMb: roundMetric(cur.storageMb + deltaMb, 2),
      assetFileCount: cur.assetFileCount + 1,
      updatedAtIso: new Date().toISOString(),
    };
    saveAllSceneMonthlyUsages(all);
  }
}

export function calculateSceneMonthlyBill(
  usage: SceneMonthlyUsageRecord,
  rates: BillingRateConfig,
): SceneMonthlyBillLine {
  const storageGb = usage.storageMb / 1024;
  const freeStorageGb = rates.freeStorageQuotaMb / 1024;
  const billableStorageGb = Math.max(0, storageGb - freeStorageGb);
  const storageFee = roundMoney(billableStorageGb * rates.storageRatePerGbMonth);

  const billableTrafficGb = Math.max(0, usage.trafficGb - rates.freeTrafficQuotaGb);
  const trafficFee = roundMoney(billableTrafficGb * rates.trafficRatePerGb);
  const totalFee = roundMoney(storageFee + trafficFee);

  return {
    usage,
    storageGb: roundMetric(storageGb, 3),
    billableStorageGb: roundMetric(billableStorageGb, 3),
    storageFee,
    billableTrafficGb: roundMetric(billableTrafficGb, 3),
    trafficFee,
    totalFee,
  };
}

export function aggregateUserMonthlyBills(
  usages: readonly SceneMonthlyUsageRecord[],
  rates: BillingRateConfig,
): UserMonthlyBillingSummary[] {
  const groups = new Map<string, UserMonthlyBillingSummary>();

  for (const usage of usages) {
    const line = calculateSceneMonthlyBill(usage, rates);
    const key = usage.ownerUserId || "unknown-owner";
    let group = groups.get(key);
    if (!group) {
      group = {
        billingMonth: usage.billingMonth,
        ownerUserId: key,
        ownerName: usage.ownerName || key,
        sceneCount: 0,
        totalStorageMb: 0,
        totalStorageGb: 0,
        totalTrafficGb: 0,
        totalVisits: 0,
        totalStorageFee: 0,
        totalTrafficFee: 0,
        totalFee: 0,
        scenes: [],
      };
      groups.set(key, group);
    }
    group.sceneCount += 1;
    group.totalStorageMb = roundMetric(group.totalStorageMb + usage.storageMb, 2);
    group.totalStorageGb = roundMetric(group.totalStorageMb / 1024, 3);
    group.totalTrafficGb = roundMetric(group.totalTrafficGb + usage.trafficGb, 3);
    group.totalVisits += usage.visitCount;
    group.totalStorageFee = roundMoney(group.totalStorageFee + line.storageFee);
    group.totalTrafficFee = roundMoney(group.totalTrafficFee + line.trafficFee);
    group.totalFee = roundMoney(group.totalFee + line.totalFee);
    group.scenes.push(line);
  }

  return Array.from(groups.values()).sort((a, b) => b.totalFee - a.totalFee);
}

export function exportMonthlyBillingCsv(
  billingMonth: string,
  summaries: readonly UserMonthlyBillingSummary[],
  rates: BillingRateConfig,
): string {
  const sym = getCurrencySymbol(rates.currency);
  const headers = [
    "计费月份",
    "部署用户ID",
    "部署用户名称",
    "场景ID",
    "场景名称",
    "场景类型",
    "空间占用(MB)",
    "计费空间(GB)",
    `空间费率(${sym}/GB/月)`,
    `空间费用(${sym})`,
    "月度流量(GB)",
    "计费流量(GB)",
    `流量费率(${sym}/GB)`,
    `流量费用(${sym})`,
    `月度总费用(${sym})`,
    "访问次数",
    "账单状态",
  ];

  const escapeCsv = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows: string[] = [headers.map(escapeCsv).join(",")];
  for (const user of summaries) {
    for (const line of user.scenes) {
      rows.push(
        [
          billingMonth,
          user.ownerUserId,
          user.ownerName,
          line.usage.simId,
          line.usage.simTitle,
          line.usage.simKind === "skybox" ? "Skybox" : "Sim",
          line.usage.storageMb.toFixed(2),
          line.billableStorageGb.toFixed(3),
          rates.storageRatePerGbMonth.toFixed(4),
          line.storageFee.toFixed(2),
          line.usage.trafficGb.toFixed(3),
          line.billableTrafficGb.toFixed(3),
          rates.trafficRatePerGb.toFixed(4),
          line.trafficFee.toFixed(2),
          line.totalFee.toFixed(2),
          line.usage.visitCount,
          line.usage.billStatus,
        ]
          .map(escapeCsv)
          .join(","),
      );
    }
  }
  return `\uFEFF${rows.join("\n")}`;
}
