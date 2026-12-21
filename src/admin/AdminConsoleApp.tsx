import { useEffect, useRef, useState } from "react";
import {
  createCustomSim,
  deleteCustomSim,
  getDefaultTrialDays,
  loadCleanupAuditLogs,
  loadCustomSims,
  purgeExpiredTrialScenes,
  resolveEffectivePublishStatus,
  setDefaultTrialDays,
  updateCustomSimOcean,
  updateCustomSimPublishStatus,
  type CustomSimRecord,
  type CustomSimScenePreset,
  type CustomSimSizeMeters,
} from "../services/customSimsStore";
import { CreateSceneModal } from "../components/CreateSceneModal";
import { TerrainStudioModal } from "../viewer/terrain/TerrainStudioModal";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
  loadRegisteredAccounts,
  updateLocalAccountRole,
  type RegisteredAccountRecord,
} from "../services/localAuthStore";
import { isAdminRole, isSuperAdminRole, type TrustedSessionUser } from "../services/platformSession";
import { fetchCurrentUser, loginAccount, logoutAccount } from "../services/worldApi";
import { hydrateVaultFromIndexedDb } from "../services/localVaultSync";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";
import { getLiBudgetForSpaceTier } from "../viewer/social/sceneLandImpact";
import { AdminPipelineAssetPanel } from "./AdminPipelineAssetPanel";
import { AdminBillingPanel } from "./AdminBillingPanel";
import { InRealmLogo } from "../components/InRealmLogo";
import { t } from "../i18n";
import { OpenSimOarImportPanel } from "../components/OpenSimOarImportPanel";
import { deleteStoredOpenSimOar, downloadStoredOpenSimOar, listStoredOpenSimOars, saveOpenSimOarForSim, type StoredOpenSimOarSummary } from "../services/openSimOarStore";

type AdminTab = "sims" | "billing" | "pipeline" | "oar" | "accounts" | "backup";

export function AdminConsoleApp() {
  const [adminUser, setAdminUser] = useState<TrustedSessionUser | null>(null);
  const [accounts, setAccounts] = useState<RegisteredAccountRecord[]>(() => loadRegisteredAccounts());
  const [authChecking, setAuthChecking] = useState(true);
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => loadCustomSims());
  const [activeTab, setActiveTab] = useState<AdminTab>("sims");
  const [oarTargetSimId, setOarTargetSimId] = useState<string>(() => loadCustomSims()[0]?.id ?? "");
  const [storedOarArchives, setStoredOarArchives] = useState<StoredOpenSimOarSummary[]>([]);

  // Auth form state
  const [authMode] = useState<"login">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [deleteTargetSim, setDeleteTargetSim] = useState<CustomSimRecord | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingTerrainSim, setEditingTerrainSim] = useState<CustomSimRecord | null>(null);
  const [defaultTrialDays, setDefaultTrialDaysState] = useState<number>(() => getDefaultTrialDays());
  const [cleanupLogs, setCleanupLogs] = useState(() => loadCleanupAuditLogs());

  useEffect(() => {
    if (!deleteTargetSim) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDeleteTargetSim(null);
        setDeleteConfirmText("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteTargetSim]);

  // Create Sim / Skybox form state
  const [simKind, setSimKind] = useState<"sim" | "skybox">("sim");
  const [simTitle, setSimTitle] = useState("");
  const [simDesc, setSimDesc] = useState("");
  const [simSize, setSimSize] = useState<CustomSimSizeMeters>(512);
  const [simTerrain, setSimTerrain] = useState<TerrainPreset>("island");
  const [simScenePreset, setSimScenePreset] = useState<CustomSimScenePreset>("ponlai");
  const [simOceanEnabled, setSimOceanEnabled] = useState<boolean>(true);
  const [skyboxAnchorZ, setSkyboxAnchorZ] = useState<number>(500);
  const [simModelUrl, setSimModelUrl] = useState("");
  const [simOwnerUserId, setSimOwnerUserId] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const refreshOarArchives = async () => {
    try {
      setStoredOarArchives(await listStoredOpenSimOars());
    } catch (error) {
      setNotice(`❌ 无法读取本机 OAR 档案库：${error instanceof Error ? error.message : "未知错误"}`);
    }
  };

  useEffect(() => {
    if (activeTab !== "oar") return;
    void refreshOarArchives();
  }, [activeTab]);

  const refreshAll = () => {
    // Legacy browser records are backup metadata only, never an auth source.
    setAccounts(loadRegisteredAccounts());
    setCustomSims(loadCustomSims());
  };

  useEffect(() => {
    let alive = true;
    void fetchCurrentUser().then((user) => {
      if (!alive) return;
      if (user.role !== "admin") {
        setAdminUser(null);
        setAuthError("当前登录账号不是服务器管理员。");
        return;
      }
      setAdminUser({
        userId: user.id,
        handle: user.email,
        displayName: user.displayName,
        role: "admin",
        friendIds: [],
        authenticatedAtIso: new Date().toISOString(),
      });
    }).catch(() => {
      if (alive) setAdminUser(null);
    }).finally(() => {
      if (alive) setAuthChecking(false);
    });
    return () => { alive = false; };
  }, []);

  const handleAdminLogin = async () => {
    setAuthError(null);
    try {
      const user = await loginAccount(identifier.trim(), password);
      if (user.role !== "admin") {
        await logoutAccount();
        setAdminUser(null);
        setAuthError("权限不足：该账号不是服务器管理员。");
        return;
      }
      setAdminUser({
        userId: user.id,
        handle: user.email,
        displayName: user.displayName,
        role: "admin",
        friendIds: [],
        authenticatedAtIso: new Date().toISOString(),
      });
      setPassword("");
      refreshAll();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "管理员登录失败");
    }
  };

  const handleCreateSim = () => {
    if (!adminUser) return;
    const created = createCustomSim({
      kind: simKind,
      title: simTitle,
      description: simDesc,
      sizeMeters: simSize,
      terrainPreset: simTerrain,
      scenePreset: simScenePreset,
      oceanEnabled: simOceanEnabled,
      skyboxAnchorZ: simKind === "skybox" ? skyboxAnchorZ : undefined,
      modelAssetUrl: simModelUrl,
      createdByUserId:
        accounts.find((a) => a.userId === simOwnerUserId)?.userId ?? adminUser.userId,
      createdByName:
        accounts.find((a) => a.userId === simOwnerUserId)?.displayName ?? adminUser.displayName,
    });
    setSimTitle("");
    setSimDesc("");
    setSimModelUrl("");
    setCustomSims(loadCustomSims());
    setNotice(
      `✅ 已创建${created.kind === "skybox" ? "空中 Skybox" : "独立 Sim"}「${created.title}」（ID: ${created.id} · ${created.oceanEnabled ? "含海洋" : "无海洋"}），玩家端刷新大厅即可进入。`,
    );
  };

  const handleExportBackup = () => {
    const json = exportAccountAndWorldBackupJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `world-admin-backup-${new Date().toISOString().slice(0, 10)}.worldbackup.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice("📤 已导出全站 Sim、账号与世界设置备份文件。");
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const res = importAccountAndWorldBackupJson(text);
      if (!res.ok) {
        setNotice(`❌ 恢复失败：${res.error ?? "格式无效"}`);
        return;
      }
      refreshAll();
      setNotice(`📥 备份已导入：${res.importedAccounts} 个账号、${res.importedSettings} 份配置及全部自定义 Sim。`);
    } catch {
      setNotice("❌ 无法读取备份文件");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f7f8fa",
        color: "#0f172a",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        padding: "20px 16px 48px",
      }}
    >
      <div style={{ maxWidth: 1020, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            paddingBottom: 16,
            marginBottom: 20,
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {adminUser && (
              <button
                type="button"
                aria-label="切换导航菜单"
                onClick={() => setMobileMenuOpen((v) => !v)}
                style={{
                  minHeight: 40,
                  minWidth: 40,
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  color: "#0f172a",
                  cursor: "pointer",
                  fontSize: 16,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ☰
              </button>
            )}
            <InRealmLogo size={28} tone="light" subtitle="ADMIN CONSOLE" />
          </div>
          {adminUser && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontSize: 12,
                  padding: "6px 12px",
                  borderRadius: 999,
                  background: "#eef2ff",
                  border: "1px solid #c7d2fe",
                  color: "#3730a3",
                  fontWeight: 600,
                }}
              >
                服务器管理员 · {adminUser.displayName}
              </span>
              <button
                type="button"
                style={{
                  minHeight: 40,
                  padding: "0 14px",
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  color: "#334155",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                onClick={() => {
                  void logoutAccount().finally(() => setAdminUser(null));
                }}
              >
                {t("退出管理台")}
              </button>
            </div>
          )}
        </header>

        {adminUser && (
          <section
            aria-label="平台概览指标"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: 12,
              marginBottom: 20,
            }}
          >
            {[
              { label: "已部署 Sim / Skybox", value: customSims.length, dot: "#4f46e5" },
              { label: "注册账号总数", value: accounts.length, dot: "#10b981" },
              { label: "管理员账号", value: "服务器控制", dot: "#f59e0b" },
              { label: "创作者账号", value: accounts.filter((a) => a.role === "creator").length, dot: "#64748b" },
            ].map((kpi) => (
              <div
                key={kpi.label}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  padding: "14px 16px",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: kpi.dot }} />
                  <span>{kpi.label}</span>
                </div>
                <div style={{ marginTop: 6, fontSize: 26, fontWeight: 800, color: "#0f172a", letterSpacing: "-0.02em" }}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </section>
        )}

        {adminUser && mobileMenuOpen && (
          <nav
            aria-label={t("管理台快速导航")}
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              padding: 12,
              marginBottom: 16,
              borderRadius: 12,
              background: "#ffffff",
              border: "1px solid #e2e8f0",
            }}
          >
            {(
              [
                { id: "sims", label: "Sim / Skybox" },
                { id: "billing", label: t("计费") },
                { id: "pipeline", label: t("资产管线") },
                { id: "oar", label: "OpenSim OAR 导入 / Import" },
                { id: "accounts", label: t("账号权限") },
                { id: "backup", label: t("备份恢复") },
              ] as Array<{ id: AdminTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                style={{
                  minHeight: 40,
                  padding: "0 14px",
                  borderRadius: 8,
                  border: activeTab === item.id ? "1px solid #4f46e5" : "1px solid #e2e8f0",
                  background: activeTab === item.id ? "#4f46e5" : "#ffffff",
                  color: activeTab === item.id ? "#ffffff" : "#334155",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        {notice && (
          <div
            role="status"
            style={{
              marginBottom: 18,
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(16, 185, 129, 0.4)",
              color: "#a7f3d0",
              fontSize: 13,
            }}
          >
            {notice}
          </div>
        )}

        {authChecking ? (
          <p role="status" style={{ textAlign: "center", color: "#64748b", padding: 32 }}>正在验证服务器管理员会话…</p>
        ) : !adminUser ? (
          <section
            style={{
              maxWidth: 440,
              margin: "36px auto 0",
              padding: 24,
              borderRadius: 16,
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.06)",
            }}
          >
            <h2 style={{ margin: "0 0 6px", fontSize: 18, color: "#0f172a" }}>
              系统管理员登录
            </h2>
            <p style={{ margin: "0 0 16px", fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
              请使用 Imago 平台已验证邮箱登录。管理员身份由服务器会话确认；浏览器本地角色、备份数据或 localStorage 均不授予管理权限。
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                type="email"
                className="auth-input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="管理员邮箱"
                aria-label="管理员邮箱"
                autoComplete="username"
              />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void handleAdminLogin(); }}
                placeholder="密码"
                aria-label="管理员密码"
                autoComplete="current-password"
                style={{ minHeight: 42, padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#ffffff", color: "#0f172a" }}
              />
            </div>

            {authError && (
              <p role="alert" style={{ color: "#fca5a5", fontSize: 12, margin: "10px 0 0" }}>
                {authError}
              </p>
            )}

            <button
              type="button"
              className="primary"
              style={{ width: "100%", marginTop: 14 }}
              onClick={() => void handleAdminLogin()}
            >
              进入系统管理后台
            </button>
          </section>
        ) : (
          <>
            <nav style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
              {(
                [
                  { id: "sims", label: `🗺️ Sim / Skybox 管理 (${customSims.length})` },
                  { id: "billing", label: "💰 空间与流量计费" },
                  { id: "pipeline", label: "🚀 渲染管线与高模资产 (GLB/KTX2)" },
                  { id: "oar", label: "🗺️ OpenSim OAR 导入 / Import" },
                  { id: "accounts", label: `👥 账号与权限 (${accounts.length})` },
                  { id: "backup", label: "💾 备份与跨文件同步" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={activeTab === tab.id ? "primary" : "filter"}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {activeTab === "sims" && (
              <>
                <section
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 14,
                    padding: "16px 18px",
                    marginBottom: 16,
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{t("免费试用期策略（未付费 Creator）")}</div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                      管理员与付费 Creator 场景永不清理；已累计清理 {cleanupLogs.length} 个到期试用场景。
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setDefaultTrialDaysState(setDefaultTrialDays(d));
                          setNotice(`已设置默认免费试用期为 ${d} 天`);
                        }}
                        style={{
                          minHeight: 36,
                          padding: "0 12px",
                          borderRadius: 8,
                          border: defaultTrialDays === d ? "1px solid #4f46e5" : "1px solid #cbd5e1",
                          background: defaultTrialDays === d ? "#4f46e5" : "#ffffff",
                          color: defaultTrialDays === d ? "#ffffff" : "#334155",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {d} 天
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const res = purgeExpiredTrialScenes();
                        setCustomSims(res.remaining);
                        setCleanupLogs(loadCleanupAuditLogs());
                        setNotice(
                          res.cleaned.length > 0
                            ? `已清理 ${res.cleaned.length} 个到期试用场景`
                            : "当前无到期未付费试用场景",
                        );
                      }}
                      style={{
                        minHeight: 36,
                        padding: "0 12px",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        color: "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {t("立即扫描清理")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(true)}
                      style={{
                        minHeight: 36,
                        padding: "0 14px",
                        borderRadius: 8,
                        border: "none",
                        background: "#4f46e5",
                        color: "#ffffff",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      + {t("创建新场景")}
                    </button>
                  </div>
                </section>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 360px) 1fr", gap: 20 }}>
                <section
                  style={{
                    padding: 18,
                    borderRadius: 14,
                    background: "rgba(15, 23, 42, 0.82)",
                    border: "1px solid rgba(148, 163, 184, 0.22)",
                    height: "fit-content",
                  }}
                >
                  <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>
                    ➕ 新增 {simKind === "skybox" ? "空中 Skybox" : "独立 Sim"}
                  </h2>
                  <p style={{ margin: "0 0 12px", fontSize: 12, color: "#94a3b8" }}>
                    支持创建独立地面 Sim 或高空 Skybox 场景，可配置是否开启海洋、渲染模板与 GLB 场景模型。
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("创建类型")}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <button
                          type="button"
                          className={simKind === "sim" ? "filter active" : "filter"}
                          style={{ fontSize: 12 }}
                          onClick={() => {
                            setSimKind("sim");
                            setSimOceanEnabled(true);
                            if (simScenePreset.startsWith("skybox-")) setSimScenePreset("ponlai");
                          }}
                        >
                          🏝️ 独立 Sim
                        </button>
                        <button
                          type="button"
                          className={simKind === "skybox" ? "filter active" : "filter"}
                          style={{ fontSize: 12 }}
                          onClick={() => {
                            setSimKind("skybox");
                            setSimSize(256);
                            setSimOceanEnabled(false);
                            if (!simScenePreset.startsWith("skybox-")) setSimScenePreset("skybox-golden");
                          }}
                        >
                          ☁️ 空中 Skybox
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      className="auth-input"
                      value={simTitle}
                      onChange={(e) => setSimTitle(e.target.value)}
                      placeholder={simKind === "skybox" ? "Skybox 名称（例如：云端极光 Skybox）" : "Sim 名称（例如：蓬莱岛 Sim）"}
                      aria-label="名称"
                    />
                    <input
                      type="text"
                      className="auth-input"
                      value={simDesc}
                      onChange={(e) => setSimDesc(e.target.value)}
                      placeholder="场景简介（可选）"
                      aria-label="场景简介"
                    />
                    <input
                      type="url"
                      className="auth-input"
                      value={simModelUrl}
                      onChange={(e) => setSimModelUrl(e.target.value)}
                      placeholder="自定义 GLB 场景模型 URL（可选，支持 CDN/R2）"
                      aria-label="GLB 场景模型 URL"
                    />
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
                        {t("归属部署用户（用于月度空间与流量计费）")}
                      </div>
                      <select
                        className="auth-input"
                        value={simOwnerUserId}
                        onChange={(e) => setSimOwnerUserId(e.target.value)}
                        aria-label="归属部署用户"
                      >
                        <option value="">当前管理员 ({adminUser.displayName})</option>
                        {accounts.map((acc) => (
                          <option key={acc.userId} value={acc.userId}>
                            {acc.displayName} ({acc.handle} · {acc.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("海洋开关 (Ocean)")}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <button
                          type="button"
                          className={simOceanEnabled ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimOceanEnabled(true)}
                        >
                          🌊 开启海洋
                        </button>
                        <button
                          type="button"
                          className={!simOceanEnabled ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimOceanEnabled(false)}
                        >
                          🚫 关闭海洋（纯地面/高空）
                        </button>
                      </div>
                    </div>
                    {simKind === "skybox" && (
                      <div>
                        <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("Skybox 高度锚点 (m)")}</div>
                        <div style={{ display: "flex", gap: 6 }}>
                          {([300, 500, 1000] as const).map((h) => (
                            <button
                              key={h}
                              type="button"
                              className={skyboxAnchorZ === h ? "filter active" : "filter"}
                              style={{ flex: 1, fontSize: 11 }}
                              onClick={() => setSkyboxAnchorZ(h)}
                            >
                              {h}m
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("区域尺寸")}</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {([256, 512, 1024] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            className={simSize === sz ? "filter active" : "filter"}
                            style={{ flex: 1, fontSize: 11 }}
                            onClick={() => setSimSize(sz)}
                          >
                            {sz}×{sz}㎡
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("初始地形")}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        {(
                          [
                            { id: "island", label: "🏝️ 海岛 Island" },
                            { id: "coastal-bay", label: "⛰️ 海岸港湾" },
                            { id: "flat-sandbox", label: "🧱 平坦沙盒" },
                            { id: "alpine-valley", label: "🏔️ 高山峡谷" },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className={simTerrain === t.id ? "filter active" : "filter"}
                            style={{ fontSize: 11 }}
                            onClick={() => setSimTerrain(t.id)}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{t("场景渲染模板")}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                        <button
                          type="button"
                          className={simScenePreset === "ponlai" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("ponlai")}
                        >
                          🌿 Ponlai 蓬莱
                        </button>
                        <button
                          type="button"
                          className={simScenePreset === "ultrawater" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("ultrawater")}
                        >
                          🌊 Ultra-Water
                        </button>
                        <button
                          type="button"
                          className={simScenePreset === "default" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("default")}
                        >
                          🌐 标准世界
                        </button>
                        <button
                          type="button"
                          className={simScenePreset === "skybox-golden" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("skybox-golden")}
                        >
                          🌅 日落 Skybox
                        </button>
                        <button
                          type="button"
                          className={simScenePreset === "skybox-aurora" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("skybox-aurora")}
                        >
                          🌌 极光 Skybox
                        </button>
                        <button
                          type="button"
                          className={simScenePreset === "skybox-cloud" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("skybox-cloud")}
                        >
                          ☁️ 云海 Skybox
                        </button>
                      </div>
                    </div>
                    <button type="button" className="primary" style={{ marginTop: 4 }} onClick={handleCreateSim}>
                      {simKind === "skybox" ? "立即创建 Skybox" : "立即创建 Sim"}
                    </button>
                  </div>
                </section>

                <section
                  style={{
                    padding: 18,
                    borderRadius: 14,
                    background: "rgba(15, 23, 42, 0.82)",
                    border: "1px solid rgba(148, 163, 184, 0.22)",
                  }}
                >
                  <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
                    已部署的 Sim 与 Skybox 列表 ({customSims.length})
                  </h2>
                  {customSims.length === 0 ? (
                    <p style={{ fontSize: 13, color: "#94a3b8" }}>
                      暂无自定义 Sim。请在左侧新建，创建后玩家端大厅即可看到并进入该 Sim。
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {customSims.map((sim) => (
                        <div
                          key={sim.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            background: "rgba(30, 41, 59, 0.72)",
                            border: "1px solid rgba(148, 163, 184, 0.2)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>{sim.title}</span>
                              <span
                                style={{
                                  fontSize: 10,
                                  padding: "2px 6px",
                                  borderRadius: 999,
                                  background:
                                    sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-")
                                      ? "rgba(139, 92, 246, 0.28)"
                                      : "rgba(14, 165, 233, 0.25)",
                                  color:
                                    sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-")
                                      ? "#ddd6fe"
                                      : "#7dd3fc",
                                }}
                              >
                                {sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-") ? "SKYBOX" : "SIM"}
                              </span>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 500,
                                  color: "#7dd3fc",
                                }}
                              >
                                {sim.sizeMeters}×{sim.sizeMeters}㎡ · 配额 {getLiBudgetForSpaceTier(sim.spaceTier, sim.sizeMeters)} LI · {sim.terrainPreset}{sim.scenePreset === "ponlai" ? " · 🌿 Ponlai 场景" : sim.scenePreset === "ultrawater" ? " · 🌊 Ultra-Water 海洋" : sim.scenePreset?.startsWith("skybox-") ? ` · ☁️ ${sim.skyboxAnchorZ ?? 500}m Skybox` : ""}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>
                              {sim.description}
                            </div>
                            <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                              创建者：{sim.createdByName} · {new Date(sim.createdAtIso).toLocaleString()}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="filter"
                              style={{ fontSize: 11 }}
                              onClick={() => {
                                const currentOcean =
                                  sim.oceanEnabled ?? !(sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-"));
                                setCustomSims(updateCustomSimOcean(sim.id, !currentOcean));
                                setNotice(`🌊 已将「${sim.title}」设为${!currentOcean ? "开启海洋" : "关闭海洋"}`);
                              }}
                            >
                              {(sim.oceanEnabled ?? !(sim.kind === "skybox" || sim.scenePreset?.startsWith("skybox-")))
                                ? "🌊 有海洋"
                                : "🚫 无海洋"}
                            </button>
                            <button
                              type="button"
                              style={{
                                minHeight: 40,
                                padding: "0 12px",
                                borderRadius: 8,
                                border: "1px solid #c7d2fe",
                                background: "#eef2ff",
                                color: "#3730a3",
                                fontWeight: 600,
                                cursor: "pointer",
                                flexShrink: 0,
                                fontSize: 12,
                              }}
                              onClick={() => setEditingTerrainSim(sim)}
                            >
                              编辑土地
                            </button>
                            <button
                              type="button"
                              style={{
                                minHeight: 40,
                                padding: "0 12px",
                                borderRadius: 8,
                                border:
                                  resolveEffectivePublishStatus(sim) === "published"
                                    ? "1px solid #cbd5e1"
                                    : "1px solid #10b981",
                                background:
                                  resolveEffectivePublishStatus(sim) === "published"
                                    ? "#f8fafc"
                                    : "#ecfdf5",
                                color:
                                  resolveEffectivePublishStatus(sim) === "published"
                                    ? "#334155"
                                    : "#047857",
                                fontWeight: 600,
                                cursor: "pointer",
                                flexShrink: 0,
                                fontSize: 12,
                              }}
                              onClick={() => {
                                const isPub = resolveEffectivePublishStatus(sim) === "published";
                                setCustomSims(updateCustomSimPublishStatus(sim.id, isPub ? "draft" : "published"));
                                setNotice(
                                  isPub
                                    ? `已将「${sim.title}」下架回草稿`
                                    : `已将「${sim.title}」发布上线`,
                                );
                              }}
                            >
                              {resolveEffectivePublishStatus(sim) === "published" ? "下架回草稿" : "发布上线"}
                            </button>
                            <button
                              type="button"
                              style={{
                                minHeight: 40,
                                padding: "0 12px",
                                borderRadius: 8,
                                border: "1px solid #fecaca",
                                background: "#fef2f2",
                                color: "#dc2626",
                                fontWeight: 600,
                                cursor: "pointer",
                                flexShrink: 0,
                                fontSize: 12,
                              }}
                              onClick={() => {
                                setDeleteTargetSim(sim);
                                setDeleteConfirmText("");
                              }}
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
              </>
            )}

            {activeTab === "billing" && (
              <AdminBillingPanel
                currentAdmin={adminUser}
                customSims={customSims}
                onNotice={(msg) => setNotice(msg)}
              />
            )}

            {activeTab === "pipeline" && (
              <AdminPipelineAssetPanel
                customSims={customSims}
                onNotice={(msg) => setNotice(msg)}
              />
            )}

            {activeTab === "oar" && (
              <section style={{ padding: 18, borderRadius: 14, background: "rgba(15, 23, 42, 0.82)", border: "1px solid rgba(148, 163, 184, 0.22)", display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <h2 style={{ margin: "0 0 6px", fontSize: 16, color: "#f8fafc" }}>{"OpenSim OAR 区域归档导入 / Region Archive Import"}</h2>
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "#94a3b8" }}>
                    {"管理员可检查 OAR 归档并暂存到所选 Sim 的本机档案库 / Inspect and stage an OAR for the selected Sim in this browser。不会上传服务器或覆盖线上区域 / No cloud upload or live-region replacement。"}
                  </p>
                </div>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 520, color: "#cbd5e1", fontSize: 12 }}>
                  {"目标 Sim / Target region"}
                  <select value={oarTargetSimId} onChange={(event) => setOarTargetSimId(event.target.value)} disabled={customSims.length === 0}
                    style={{ minHeight: 40, borderRadius: 8, padding: "8px 10px", background: "#0f172a", color: "#f8fafc", border: "1px solid #475569" }}>
                    {customSims.length === 0 && <option value="">暂无可选 Sim</option>}
                    {customSims.map((sim) => <option key={sim.id} value={sim.id}>{sim.title} · {sim.id}</option>)}
                  </select>
                </label>
                {customSims.length > 0 && oarTargetSimId ? (
                  <OpenSimOarImportPanel
                    mode="admin"
                    targetLabel={customSims.find((sim) => sim.id === oarTargetSimId)?.title ?? oarTargetSimId}
                    onImport={async (archive, file) => {
                      if (storedOarArchives.some((item) => item.simId === oarTargetSimId) &&
                          !window.confirm("该 Sim 已有暂存的 OAR 归档。继续将替换原归档，是否继续？")) {
                        throw new Error("已取消：保留现有 OAR 归档。");
                      }
                      const saved = await saveOpenSimOarForSim(oarTargetSimId, file, {
                        regionName: archive.regionName,
                        objectXmlCount: archive.objectXmlFiles.length,
                        terrainFileCount: archive.terrainFiles.length,
                        assetFileCount: archive.assetFiles.length,
                      });
                      await refreshOarArchives();
                      setNotice(`📦 已将 ${saved.fileName} 暂存到 ${saved.simId} 的本机 OAR 档案库。此归档尚未部署到云端区域。`);
                    }}
                  />
                ) : (
                  <p style={{ color: "#fbbf24", fontSize: 12 }}>{"请先创建至少一个 Sim / Create a Sim before choosing an OAR import target。"}</p>
                )}
                {oarTargetSimId && (
                  <div style={{ borderTop: "1px solid rgba(148,163,184,.22)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 13, color: "#e2e8f0" }}>已暂存 OAR 归档 / Staged OAR archive</h3>
                    {storedOarArchives.filter((item) => item.simId === oarTargetSimId).length === 0 ? (
                      <p style={{ margin: 0, color: "#94a3b8", fontSize: 11 }}>当前 Sim 尚无本机暂存归档 / No staged archive for this Sim.</p>
                    ) : storedOarArchives.filter((item) => item.simId === oarTargetSimId).map((item) => (
                      <div key={item.simId} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 10, borderRadius: 9, background: "rgba(30,41,59,.72)" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ color: "#f8fafc", fontSize: 12, fontWeight: 700, overflowWrap: "anywhere" }}>{item.fileName}</div>
                          <div style={{ color: "#94a3b8", fontSize: 10, marginTop: 3 }}>
                            {item.regionName || "Region name unavailable"} · {item.objectXmlCount} objects · {item.terrainFileCount} terrain files · {item.assetFileCount} assets
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={async () => {
                            const stored = await downloadStoredOpenSimOar(item.simId);
                            if (!stored) return;
                            const url = URL.createObjectURL(stored.blob);
                            const link = document.createElement("a");
                            link.href = url;
                            link.download = stored.fileName;
                            link.click();
                            URL.revokeObjectURL(url);
                          }}>下载 / Download</button>
                          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={async () => {
                            if (!window.confirm("删除本机暂存的 OAR 归档？此操作不会影响线上 Sim。")) return;
                            await deleteStoredOpenSimOar(item.simId);
                            await refreshOarArchives();
                          }}>删除 / Delete</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === "accounts" && (
              <section
                style={{
                  padding: 18,
                  borderRadius: 14,
                  background: "rgba(15, 23, 42, 0.82)",
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                }}
              >
                <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>{t("账号与角色权限管理")}</h2>
                {accounts.length === 0 ? (
                  <p style={{ fontSize: 13, color: "#94a3b8" }}>当前本地暂无已注册账号。</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {accounts.map((acc) => (
                      <div
                        key={acc.userId}
                        style={{
                          padding: "10px 12px",
                          borderRadius: 10,
                          background: "rgba(30, 41, 59, 0.72)",
                          border: "1px solid rgba(148, 163, 184, 0.18)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <div>
                          <strong style={{ color: "#f8fafc" }}>{acc.displayName}</strong>
                          <span style={{ marginLeft: 8, fontSize: 12, color: "#94a3b8" }}>
                            {acc.handle} {acc.email ? `· ${acc.email}` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          {(["member", "creator", "admin", "super_admin"] as const).map((r) => {
                            const hasSuper = accounts.some((a) => a.role === "super_admin");
                            const canAssignSuper = isSuperAdminRole(adminUser.role) || !hasSuper;
                            const disabled = r === "super_admin" && !canAssignSuper;
                            return (
                              <button
                                key={r}
                                type="button"
                                disabled={disabled}
                                className={acc.role === r ? "filter active" : "filter"}
                                style={{ fontSize: 11, padding: "4px 8px", opacity: disabled ? 0.45 : 1 }}
                                onClick={() => {
                                  const nextAccounts = updateLocalAccountRole(acc.userId, r);
                                  setAccounts(nextAccounts);
                                  if (acc.userId === adminUser.userId) {
                                    const refreshed = loadTrustedSession();
                                    setAdminUser(refreshed && isAdminRole(refreshed.role) ? refreshed : null);
                                  }
                                  setNotice(`已将「${acc.displayName}」的角色更新为 ${r}`);
                                }}
                              >
                                {r === "super_admin"
                                  ? "👑 超级管理员"
                                  : r === "admin"
                                    ? "🛡️ 管理员"
                                    : r === "creator"
                                      ? "✨ 创作者"
                                      : "🧭 探索者"}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === "backup" && (
              <section
                style={{
                  padding: 18,
                  borderRadius: 14,
                  background: "rgba(15, 23, 42, 0.82)",
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                }}
              >
                <h2 style={{ margin: "0 0 8px", fontSize: 16 }}>{t("全站数据备份与跨文件同步")}</h2>
                <p style={{ margin: "0 0 14px", fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
                  同域名部署下（例如 <code>/admin.html</code> 与 <code>/index.html</code>），管理后台创建的 Sim 会自动实时同步到玩家大厅。
                  如果是在本地打开两个独立单文件 HTML（<code>world-admin-console.html</code> 与 <code>world-viewer-live-debug.html</code>），请在此导出 <code>.worldbackup.json</code> 并在玩家端登录弹窗中一键恢复。
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button type="button" className="primary" onClick={handleExportBackup}>
                    📤 导出全站 Sim 与账号备份
                  </button>
                  <button
                    type="button"
                    className="filter"
                    onClick={() => backupInputRef.current?.click()}
                  >
                    📥 导入全站备份
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".json,.worldbackup.json"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportBackup(file);
                      e.target.value = "";
                    }}
                  />
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {deleteTargetSim && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-sim-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 440,
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: 14,
              border: "1px solid #e2e8f0",
              padding: 22,
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.22)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <h3 id="delete-sim-modal-title" style={{ margin: 0, fontSize: 17, color: "#dc2626" }}>
              确认永久删除 Sim / Skybox？
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: "#475569", lineHeight: 1.55 }}>
              此操作不可撤销。请输入目标名称 <strong>{deleteTargetSim.title}</strong> 以确认删除。
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={`输入 ${deleteTargetSim.title}`}
              autoFocus
              style={{
                minHeight: 42,
                padding: "8px 12px",
                borderRadius: 8,
                border: "1px solid #cbd5e1",
                color: "#0f172a",
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetSim(null);
                  setDeleteConfirmText("");
                }}
                style={{
                  minHeight: 40,
                  padding: "0 14px",
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  color: "#334155",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleteConfirmText.trim() !== deleteTargetSim.title.trim()}
                onClick={() => {
                  setCustomSims(deleteCustomSim(deleteTargetSim.id));
                  setNotice(`已删除「${deleteTargetSim.title}」`);
                  setDeleteTargetSim(null);
                  setDeleteConfirmText("");
                }}
                style={{
                  minHeight: 40,
                  padding: "0 16px",
                  borderRadius: 8,
                  border: "none",
                  background: deleteConfirmText.trim() === deleteTargetSim.title.trim() ? "#dc2626" : "#fecaca",
                  color: "#ffffff",
                  fontWeight: 600,
                  cursor: deleteConfirmText.trim() === deleteTargetSim.title.trim() ? "pointer" : "not-allowed",
                }}
              >
                确认永久删除
              </button>
            </div>
          </div>
        </div>
      )}
      <CreateSceneModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(record) => {
          setCustomSims(loadCustomSims());
          setNotice(`已创建场景「${record.title}」（/s/${record.slug ?? record.id}）`);
        }}
        currentUserId={adminUser?.userId ?? "system-admin"}
        currentUserName={adminUser?.displayName ?? "Admin"}
        isAdmin
        ownerOptions={accounts.map((a) => ({
          id: a.userId,
          label: `${a.displayName} (${a.role})`,
        }))}
      />
      {editingTerrainSim && (
        <TerrainStudioModal
          open
          onClose={() => setEditingTerrainSim(null)}
          simId={editingTerrainSim.id}
          simTitle={editingTerrainSim.title}
          terrainSize={editingTerrainSim.sizeMeters}
          initialPreset={editingTerrainSim.terrainPreset}
          initialOceanEnabled={editingTerrainSim.oceanEnabled ?? true}
          onSave={() => setNotice(`已保存「${editingTerrainSim.title}」的 Terrain Studio 地形数据`)}
        />
      )}
    </div>
  );
}
