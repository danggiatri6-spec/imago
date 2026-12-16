import { beforeEach, describe, expect, it } from "vitest";
import {
  aggregateUserMonthlyBills,
  calculateSceneMonthlyBill,
  DEFAULT_BILLING_RATE_CONFIG,
  exportMonthlyBillingCsv,
  loadBillingRates,
  updateBillingRatesAsSuperAdmin,
  upsertSceneMonthlyUsage,
  type SceneMonthlyUsageRecord,
} from "./sceneBillingStore";

describe("sceneBillingStore", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          get length() {
            return store.size;
          },
          key: (idx: number) => Array.from(store.keys())[idx] ?? null,
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
          removeItem: (key: string) => store.delete(key),
        },
      },
      configurable: true,
    });
  });

  it("allows only super_admin to configure storage and traffic rates", () => {
    const denied = updateBillingRatesAsSuperAdmin(
      { userId: "adm-1", displayName: "Regular Admin", role: "admin" },
      { storageRatePerGbMonth: 5.0, trafficRatePerGb: 1.5 },
    );
    expect(denied.ok).toBe(false);
    expect(loadBillingRates().storageRatePerGbMonth).toBe(
      DEFAULT_BILLING_RATE_CONFIG.storageRatePerGbMonth,
    );

    const allowed = updateBillingRatesAsSuperAdmin(
      { userId: "sa-1", displayName: "Super Boss", role: "super_admin" },
      {
        currency: "CNY",
        storageRatePerGbMonth: 4.0,
        trafficRatePerGb: 1.2,
        freeStorageQuotaMb: 256,
        freeTrafficQuotaGb: 2,
      },
    );
    expect(allowed.ok).toBe(true);
    expect(allowed.rates?.storageRatePerGbMonth).toBe(4.0);
    expect(allowed.rates?.trafficRatePerGb).toBe(1.2);
    expect(allowed.rates?.rateHistory).toHaveLength(1);
    expect(loadBillingRates().freeStorageQuotaMb).toBe(256);
  });

  it("calculates monthly storage + traffic fees per scene and aggregates by deploying user", () => {
    const rateRes = updateBillingRatesAsSuperAdmin(
      { userId: "sa-1", displayName: "Super Boss", role: "super_admin" },
      {
        currency: "CNY",
        storageRatePerGbMonth: 10,
        trafficRatePerGb: 2,
        freeStorageQuotaMb: 512,
        freeTrafficQuotaGb: 1,
      },
    );
    const rates = rateRes.rates!;

    const s1: SceneMonthlyUsageRecord = {
      billingMonth: "2026-12",
      simId: "sim-a",
      simTitle: "Alice Villa",
      simKind: "sim",
      ownerUserId: "u-alice",
      ownerName: "Alice",
      storageMb: 1536,
      trafficGb: 6,
      visitCount: 120,
      assetFileCount: 4,
      billStatus: "open",
      updatedAtIso: "2026-12-15T00:00:00.000Z",
    };
    const s2: SceneMonthlyUsageRecord = {
      billingMonth: "2026-12",
      simId: "sim-b",
      simTitle: "Alice Skybox",
      simKind: "skybox",
      ownerUserId: "u-alice",
      ownerName: "Alice",
      storageMb: 1024,
      trafficGb: 3,
      visitCount: 55,
      assetFileCount: 2,
      billStatus: "invoiced",
      updatedAtIso: "2026-12-15T00:00:00.000Z",
    };

    upsertSceneMonthlyUsage(s1);
    const monthRows = upsertSceneMonthlyUsage(s2);
    const bill1 = calculateSceneMonthlyBill(s1, rates);
    expect(bill1.storageFee).toBe(10);
    expect(bill1.trafficFee).toBe(10);
    expect(bill1.totalFee).toBe(20);

    const summaries = aggregateUserMonthlyBills(monthRows, rates);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].ownerName).toBe("Alice");
    expect(summaries[0].sceneCount).toBe(2);
    expect(summaries[0].totalStorageFee).toBe(15);
    expect(summaries[0].totalTrafficFee).toBe(14);
    expect(summaries[0].totalFee).toBe(29);

    const csv = exportMonthlyBillingCsv("2026-12", summaries, rates);
    expect(csv).toContain("Alice Villa");
    expect(csv).toContain("20.00");
  });
});
