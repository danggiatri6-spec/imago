import { useEffect, useMemo, useState } from "react";
import { t } from "../i18n";
import type { CustomSimRecord } from "../services/customSimsStore";
import { isSuperAdminRole, type TrustedSessionUser } from "../services/platformSession";
import {
  aggregateUserMonthlyBills,
  exportMonthlyBillingCsv,
  getCurrencySymbol,
  getCurrentBillingMonth,
  loadBillingRates,
  syncDeployedSimsBillingUsage,
  updateBillingRatesAsSuperAdmin,
  updateSceneBillStatus,
  upsertSceneMonthlyUsage,
  type BillingCurrency,
  type BillingRateConfig,
  type SceneBillStatus,
  type SceneMonthlyUsageRecord,
} from "../services/sceneBillingStore";

export interface AdminBillingPanelProps {
  currentAdmin: TrustedSessionUser;
  customSims: CustomSimRecord[];
  onNotice: (msg: string) => void;
}

const STATUS_LABELS: Record<SceneBillStatus, { label: string; bg: string; color: string }> = {
  open: { label: "计费中", bg: "rgba(56, 189, 248, 0.18)", color: "#7dd3fc" },
  invoiced: { label: "已出账", bg: "rgba(245, 158, 11, 0.2)", color: "#fcd34d" },
  paid: { label: "已结算", bg: "rgba(16, 185, 129, 0.2)", color: "#6ee7b7" },
  overdue: { label: "已逾期", bg: "rgba(239, 68, 68, 0.22)", color: "#fca5a5" },
};

export function AdminBillingPanel({
  currentAdmin,
  customSims,
  onNotice,
}: AdminBillingPanelProps) {
  const canEditRates = isSuperAdminRole(currentAdmin.role);
  const [billingMonth, setBillingMonth] = useState<string>(() => getCurrentBillingMonth());
  const [rates, setRates] = useState<BillingRateConfig>(() => loadBillingRates());
  const [usages, setUsages] = useState<SceneMonthlyUsageRecord[]>(() =>
    syncDeployedSimsBillingUsage(customSims, getCurrentBillingMonth()),
  );

  // Rate editor form state (editable only by super_admin)
  const [currencyDraft, setCurrencyDraft] = useState<BillingCurrency>(rates.currency);
  const [storageRateDraft, setStorageRateDraft] = useState<string>(String(rates.storageRatePerGbMonth));
  const [trafficRateDraft, setTrafficRateDraft] = useState<string>(String(rates.trafficRatePerGb));
  const [freeStorageDraft, setFreeStorageDraft] = useState<string>(String(rates.freeStorageQuotaMb));
  const [freeTrafficDraft, setFreeTrafficDraft] = useState<string>(String(rates.freeTrafficQuotaGb));
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editStorageMb, setEditStorageMb] = useState<string>("");
  const [editTrafficGb, setEditTrafficGb] = useState<string>("");
  const [editVisits, setEditVisits] = useState<string>("");

  useEffect(() => {
    setUsages(syncDeployedSimsBillingUsage(customSims, billingMonth));
  }, [customSims, billingMonth]);

  const userSummaries = useMemo(
    () => aggregateUserMonthlyBills(usages, rates),
    [usages, rates],
  );

  const filteredSummaries = useMemo(() => {
    if (ownerFilter === "all") return userSummaries;
    return userSummaries.filter((u) => u.ownerUserId === ownerFilter);
  }, [userSummaries, ownerFilter]);

  const totals = useMemo(() => {
    let storageMb = 0;
    let trafficGb = 0;
    let storageFee = 0;
    let trafficFee = 0;
    let totalFee = 0;
    let sceneCount = 0;
    for (const u of filteredSummaries) {
      storageMb += u.totalStorageMb;
      trafficGb += u.totalTrafficGb;
      storageFee += u.totalStorageFee;
      trafficFee += u.totalTrafficFee;
      totalFee += u.totalFee;
      sceneCount += u.sceneCount;
    }
    return {
      storageGb: storageMb / 1024,
      trafficGb,
      storageFee,
      trafficFee,
      totalFee,
      sceneCount,
    };
  }, [filteredSummaries]);

  const sym = getCurrencySymbol(rates.currency);

  const handleSaveRates = () => {
    const res = updateBillingRatesAsSuperAdmin(currentAdmin, {
      currency: currencyDraft,
      storageRatePerGbMonth: Number(storageRateDraft),
      trafficRatePerGb: Number(trafficRateDraft),
      freeStorageQuotaMb: Number(freeStorageDraft),
      freeTrafficQuotaGb: Number(freeTrafficDraft),
    });
    if (!res.ok || !res.rates) {
      onNotice(`❌ ${res.error ?? "保存费率失败"}`);
      return;
    }
    setRates(res.rates);
    onNotice(
      `✅ 超级管理员已更新计费费率：空间 ${getCurrencySymbol(res.rates.currency)}${res.rates.storageRatePerGbMonth}/GB/月 · 流量 ${getCurrencySymbol(res.rates.currency)}${res.rates.trafficRatePerGb}/GB`,
    );
  };

  const handleExportCsv = () => {
    const csv = exportMonthlyBillingCsv(billingMonth, filteredSummaries, rates);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scene-billing-${billingMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotice(`📊 已导出 ${billingMonth} 月度场景空间与流量账单 CSV。`);
  };

  const handleBeginCalibrate = (u: SceneMonthlyUsageRecord) => {
    setEditingKey(`${u.billingMonth}::${u.simId}`);
    setEditStorageMb(String(u.storageMb));
    setEditTrafficGb(String(u.trafficGb));
    setEditVisits(String(u.visitCount));
  };

  const handleSaveCalibration = (u: SceneMonthlyUsageRecord) => {
    const nextStorage = Number(editStorageMb);
    const nextTraffic = Number(editTrafficGb);
    const nextVisits = Number(editVisits);
    if (!Number.isFinite(nextStorage) || nextStorage < 0 || !Number.isFinite(nextTraffic) || nextTraffic < 0) {
      onNotice("❌ 请输入有效的非负空间 (MB) 与流量 (GB) 数值。");
      return;
    }
    const updated = upsertSceneMonthlyUsage({
      ...u,
      storageMb: nextStorage,
      trafficGb: nextTraffic,
      visitCount: Number.isFinite(nextVisits) && nextVisits >= 0 ? nextVisits : u.visitCount,
    });
    setUsages(updated);
    setEditingKey(null);
    onNotice(`✅ 已校准场景「${u.simTitle}」${u.billingMonth} 月度用量。`);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* 1. Super Admin Rate Configuration Panel */}
      <section
        style={{
          padding: 18,
          borderRadius: 14,
          background: "rgba(15, 23, 42, 0.86)",
          border: canEditRates
            ? "1px solid rgba(245, 158, 11, 0.45)"
            : "1px solid rgba(148, 163, 184, 0.24)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, color: "#f8fafc" }}>
              👑 空间费率与流量费率设置（超级管理员专属）
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
              按用户部署的场景每月统计服务空间占用（GB·月）与下行访问流量（GB）。当前生效更新人：
              <strong style={{ color: "#e2e8f0" }}> {rates.updatedByName}</strong>（
              {new Date(rates.updatedAtIso).toLocaleString()}）
            </p>
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: 999,
              background: canEditRates ? "rgba(245, 158, 11, 0.22)" : "rgba(100, 116, 139, 0.25)",
              border: canEditRates
                ? "1px solid rgba(245, 158, 11, 0.55)"
                : "1px solid rgba(148, 163, 184, 0.35)",
              color: canEditRates ? "#fcd34d" : "#cbd5e1",
            }}
          >
            {canEditRates ? "👑 SUPER ADMIN · 可编辑费率" : "🔒 普通管理员 · 仅可查看费率"}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
              结算币种
            </label>
            <select
              className="auth-input"
              disabled={!canEditRates}
              value={currencyDraft}
              onChange={(e) => setCurrencyDraft(e.target.value as BillingCurrency)}
            >
              <option value="CNY">人民币 (CNY ¥)</option>
              <option value="USD">美元 (USD $)</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
              空间费率 ({getCurrencySymbol(currencyDraft)} / GB / 月)
            </label>
            <input
              type="number"
              min={0}
              step={0.01}
              className="auth-input"
              disabled={!canEditRates}
              value={storageRateDraft}
              onChange={(e) => setStorageRateDraft(e.target.value)}
              aria-label="空间费率"
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
              流量费率 ({getCurrencySymbol(currencyDraft)} / GB)
            </label>
            <input
              type="number"
              min={0}
              step={0.01}
              className="auth-input"
              disabled={!canEditRates}
              value={trafficRateDraft}
              onChange={(e) => setTrafficRateDraft(e.target.value)}
              aria-label="流量费率"
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
              单场景免费空间额度 (MB/月)
            </label>
            <input
              type="number"
              min={0}
              step={10}
              className="auth-input"
              disabled={!canEditRates}
              value={freeStorageDraft}
              onChange={(e) => setFreeStorageDraft(e.target.value)}
              aria-label="单场景免费空间额度"
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
              单场景免费流量额度 (GB/月)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              className="auth-input"
              disabled={!canEditRates}
              value={freeTrafficDraft}
              onChange={(e) => setFreeTrafficDraft(e.target.value)}
              aria-label="单场景免费流量额度"
            />
          </div>
          <button
            type="button"
            className="primary"
            disabled={!canEditRates}
            style={{ opacity: canEditRates ? 1 : 0.45, cursor: canEditRates ? "pointer" : "not-allowed" }}
            onClick={handleSaveRates}
          >
            💾 保存费率设置
          </button>
        </div>

        {rates.rateHistory.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(148, 163, 184, 0.16)" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>{t("最近费率变更审计记录：")}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: "#cbd5e1" }}>
              {rates.rateHistory.slice(0, 3).map((h, idx) => (
                <div key={`${h.changedAtIso}-${idx}`}>
                  {new Date(h.changedAtIso).toLocaleString()} · <strong>{h.changedByName}</strong> 将费率设为：空间{" "}
                  {getCurrencySymbol(h.currency)}
                  {h.storageRatePerGbMonth}/GB/月、流量 {getCurrencySymbol(h.currency)}
                  {h.trafficRatePerGb}/GB（免额 {h.freeStorageQuotaMb}MB / {h.freeTrafficQuotaGb}GB）
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Monthly Summary KPIs & Toolbar */}
      <section
        style={{
          padding: 18,
          borderRadius: 14,
          background: "rgba(15, 23, 42, 0.84)",
          border: "1px solid rgba(148, 163, 184, 0.22)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>{t("📊 月度用户场景计费明细")}</h2>
            <input
              type="month"
              className="auth-input"
              style={{ width: 150, padding: "4px 8px" }}
              value={billingMonth}
              onChange={(e) => setBillingMonth(e.target.value || getCurrentBillingMonth())}
              aria-label="计费月份"
            />
            <select
              className="auth-input"
              style={{ width: 180, padding: "5px 8px" }}
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              aria-label="按部署用户筛选"
            >
              <option value="all">全部部署用户 ({userSummaries.length})</option>
              {userSummaries.map((u) => (
                <option key={u.ownerUserId} value={u.ownerUserId}>
                  {u.ownerName} ({u.sceneCount} 场景)
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="filter"
              onClick={() => {
                setUsages(syncDeployedSimsBillingUsage(customSims, billingMonth));
                onNotice(`🔄 已同步 ${billingMonth} 全部已部署场景的存储与流量数据。`);
              }}
            >
              🔄 刷新用量
            </button>
            <button type="button" className="primary" onClick={handleExportCsv}>
              📥 导出月度账单 CSV
            </button>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
            gap: 10,
            marginBottom: 16,
          }}
        >
          <div style={{ padding: 12, borderRadius: 10, background: "rgba(30, 41, 59, 0.75)" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{t("计费场景总数")}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{totals.sceneCount}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 10, background: "rgba(30, 41, 59, 0.75)" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{t("总服务空间占用")}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: "#7dd3fc" }}>
              {totals.storageGb.toFixed(2)} GB
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              空间费：{sym}
              {totals.storageFee.toFixed(2)}
            </div>
          </div>
          <div style={{ padding: 12, borderRadius: 10, background: "rgba(30, 41, 59, 0.75)" }}>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{t("本月总流量消耗")}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: "#a7f3d0" }}>
              {totals.trafficGb.toFixed(2)} GB
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              流量费：{sym}
              {totals.trafficFee.toFixed(2)}
            </div>
          </div>
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: "rgba(245, 158, 11, 0.14)",
              border: "1px solid rgba(245, 158, 11, 0.35)",
            }}
          >
            <div style={{ fontSize: 11, color: "#fcd34d" }}>{billingMonth} 月度应收总额</div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: "#fde68a" }}>
              {sym}
              {totals.totalFee.toFixed(2)}
            </div>
          </div>
        </div>

        {/* 3. Per-User Monthly Breakdown */}
        {filteredSummaries.length === 0 ? (
          <p style={{ fontSize: 13, color: "#94a3b8" }}>当前月份暂无已部署场景的计费记录。</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {filteredSummaries.map((userSum) => (
              <div
                key={userSum.ownerUserId}
                style={{
                  borderRadius: 12,
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                  background: "rgba(15, 23, 42, 0.65)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    padding: "10px 14px",
                    background: "rgba(30, 41, 59, 0.85)",
                    borderBottom: "1px solid rgba(148, 163, 184, 0.16)",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 14, color: "#f8fafc" }}>👤 {userSum.ownerName}</strong>
                    <span style={{ marginLeft: 8, fontSize: 11, color: "#94a3b8" }}>
                      UID: {userSum.ownerUserId} · 部署 {userSum.sceneCount} 个场景 · 访问 {userSum.totalVisits} 次
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 14, fontSize: 12, alignItems: "center" }}>
                    <span style={{ color: "#7dd3fc" }}>
                      空间 {userSum.totalStorageMb.toFixed(1)} MB ({sym}
                      {userSum.totalStorageFee.toFixed(2)})
                    </span>
                    <span style={{ color: "#6ee7b7" }}>
                      流量 {userSum.totalTrafficGb.toFixed(2)} GB ({sym}
                      {userSum.totalTrafficFee.toFixed(2)})
                    </span>
                    <strong style={{ fontSize: 14, color: "#fde68a" }}>
                      小计 {sym}
                      {userSum.totalFee.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ textAlign: "left", color: "#94a3b8", borderBottom: "1px solid rgba(148,163,184,0.14)" }}>
                        <th style={{ padding: "8px 12px" }}>部署场景</th>
                        <th style={{ padding: "8px 10px" }}>空间占用 (MB)</th>
                        <th style={{ padding: "8px 10px" }}>空间费</th>
                        <th style={{ padding: "8px 10px" }}>月流量 (GB)</th>
                        <th style={{ padding: "8px 10px" }}>流量费</th>
                        <th style={{ padding: "8px 10px" }}>月度总计</th>
                        <th style={{ padding: "8px 10px" }}>账单状态</th>
                        <th style={{ padding: "8px 12px", textAlign: "right" }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userSum.scenes.map((line) => {
                        const rowKey = `${line.usage.billingMonth}::${line.usage.simId}`;
                        const isEditing = editingKey === rowKey;
                        const statusMeta = STATUS_LABELS[line.usage.billStatus];
                        return (
                          <tr
                            key={rowKey}
                            style={{ borderBottom: "1px solid rgba(148, 163, 184, 0.1)" }}
                          >
                            <td style={{ padding: "8px 12px" }}>
                              <div style={{ fontWeight: 600, color: "#f1f5f9" }}>{line.usage.simTitle}</div>
                              <div style={{ fontSize: 10, color: "#64748b" }}>
                                {line.usage.simKind === "skybox" ? "SKYBOX" : "SIM"} · {line.usage.simId} ·{" "}
                                {line.usage.assetFileCount} 资产 · {line.usage.visitCount} 访问
                              </div>
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  className="auth-input"
                                  style={{ width: 82, padding: "2px 6px", fontSize: 11 }}
                                  value={editStorageMb}
                                  onChange={(e) => setEditStorageMb(e.target.value)}
                                />
                              ) : (
                                <>
                                  {line.usage.storageMb.toFixed(1)} MB
                                  <div style={{ fontSize: 10, color: "#64748b" }}>
                                    计费 {line.billableStorageGb.toFixed(3)} GB
                                  </div>
                                </>
                              )}
                            </td>
                            <td style={{ padding: "8px 10px", color: "#7dd3fc" }}>
                              {sym}
                              {line.storageFee.toFixed(2)}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  min={0}
                                  step={0.1}
                                  className="auth-input"
                                  style={{ width: 78, padding: "2px 6px", fontSize: 11 }}
                                  value={editTrafficGb}
                                  onChange={(e) => setEditTrafficGb(e.target.value)}
                                />
                              ) : (
                                <>
                                  {line.usage.trafficGb.toFixed(2)} GB
                                  <div style={{ fontSize: 10, color: "#64748b" }}>
                                    计费 {line.billableTrafficGb.toFixed(2)} GB
                                  </div>
                                </>
                              )}
                            </td>
                            <td style={{ padding: "8px 10px", color: "#6ee7b7" }}>
                              {sym}
                              {line.trafficFee.toFixed(2)}
                            </td>
                            <td style={{ padding: "8px 10px", fontWeight: 700, color: "#fde68a" }}>
                              {sym}
                              {line.totalFee.toFixed(2)}
                            </td>
                            <td style={{ padding: "8px 10px" }}>
                              <select
                                value={line.usage.billStatus}
                                onChange={(e) => {
                                  const nextStatus = e.target.value as SceneBillStatus;
                                  setUsages(
                                    updateSceneBillStatus(
                                      line.usage.billingMonth,
                                      line.usage.simId,
                                      nextStatus,
                                    ),
                                  );
                                  onNotice(
                                    `已将「${line.usage.simTitle}」账单状态更新为：${STATUS_LABELS[nextStatus].label}`,
                                  );
                                }}
                                style={{
                                  fontSize: 11,
                                  padding: "3px 6px",
                                  borderRadius: 6,
                                  border: "1px solid rgba(148,163,184,0.28)",
                                  background: statusMeta.bg,
                                  color: statusMeta.color,
                                }}
                              >
                                <option value="open">计费中</option>
                                <option value="invoiced">已出账</option>
                                <option value="paid">已结算</option>
                                <option value="overdue">已逾期</option>
                              </select>
                            </td>
                            <td style={{ padding: "8px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                              {isEditing ? (
                                <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    className="auth-input"
                                    style={{ width: 64, padding: "2px 5px", fontSize: 11 }}
                                    value={editVisits}
                                    onChange={(e) => setEditVisits(e.target.value)}
                                    title="月度访问次数"
                                  />
                                  <button
                                    type="button"
                                    className="primary"
                                    style={{ fontSize: 11, padding: "3px 8px" }}
                                    onClick={() => handleSaveCalibration(line.usage)}
                                  >
                                    保存
                                  </button>
                                  <button
                                    type="button"
                                    className="filter"
                                    style={{ fontSize: 11, padding: "3px 7px" }}
                                    onClick={() => setEditingKey(null)}
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="filter"
                                  style={{ fontSize: 11, padding: "3px 8px" }}
                                  onClick={() => handleBeginCalibrate(line.usage)}
                                >
                                  校准用量
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
