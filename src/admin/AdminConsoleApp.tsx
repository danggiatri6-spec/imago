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
  type RegisteredAccountRecord,
} from "../services/localAuthStore";
import {
  fetchAdminUsers,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  updateAdminUser,
  type AdminUserSummary,
} from "../services/worldApi";
import { isAdminRole, isSuperAdminRole, type TrustedSessionUser } from "../services/platformSession";
import {
  hydrateVaultFromIndexedDb,
  hydrateVaultSyncFromWindowName,
} from "../services/localVaultSync";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";
import { getLiBudgetForSpaceTier } from "../viewer/social/sceneLandImpact";
import { AdminPipelineAssetPanel } from "./AdminPipelineAssetPanel";
import { AdminBillingPanel } from "./AdminBillingPanel";
import { InRealmLogo } from "../components/InRealmLogo";
import { t } from "../i18n";

type AdminTab = "sims" | "billing" | "pipeline" | "accounts" | "backup";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");
const API_CONFIGURED = API_BASE.length > 0;
// The client-side account store is a local prototype. It must never ship as a
// usable admin authentication path: without a configured API the console is
// disabled unless the build explicitly opts in (local development only).
const LOCAL_ADMIN_ENABLED =
  (import.meta.env.VITE_ENABLE_LOCAL_ADMIN as string | undefined) === "true";

/**
 * Entry point: refuses to render the console when neither a backend session
 * source nor an explicit local-development opt-in is available.
 */
export function AdminConsoleApp() {
  if (!API_CONFIGURED && !LOCAL_ADMIN_ENABLED) {
    return (
      <div style={{ padding: 32, color: "#e2e8f0", background: "#0b1020", minHeight: "100vh", fontSize: 14, lineHeight: 1.7 }}>
        <h1 style={{ fontSize: 20, marginBottom: 12 }}>管理控制台未启用</h1>
        <p>
          本页面需要配置 <code>VITE_API_BASE_URL</code> 并通过服务端会话（<code>/api/auth/me</code> +
          <code>/api/admin/*</code>）登录管理员账号。
        </p>
        <p>
          客户端本地账号存储属于开发期原型，已在生产构建中停用。如需本地调试，请使用
          <code>VITE_ENABLE_LOCAL_ADMIN=true</code> 重新构建。
        </p>
      </div>
    );
  }
  return <AdminConsoleInner />;
}

function backendUserToAccount(user: AdminUserSummary): RegisteredAccountRecord {
  const role =
    user.accountRole === "admin" ? "admin" : user.accountRole === "creator" ? "creator" : "member";
  return {
    userId: user.id,
    username: user.displayName,
    email: user.email,
    handle: `@${(user.displayName || user.email.split("@")[0] || "user").replace(/\s+/g, "")}`,
    displayName: user.displayName,
    role,
    passwordHash: "",
    createdAtIso: user.createdAt,
  };
}

function AdminConsoleInner() {
  // Never trust localStorage for admin identity. When the API is configured,
  // the server session (/api/auth/me) is the only authentication source.
  const [adminUser, setAdminUser] = useState<TrustedSessionUser | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [serverUsers, setServerUsers] = useState<AdminUserSummary[]>([]);
  const [accounts, setAccounts] = useState<RegisteredAccountRecord[]>(() =>
    API_CONFIGURED ? [] : loadRegisteredAccounts(),
  );
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => loadCustomSims());
  const [activeTab, setActiveTab] = useState<AdminTab>("sims");

  // Auth form state
  const [authMode, setAuthMode] = useState<"login" | "reset-password">("login");
  const [identifier, setIdentifier] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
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

  const refreshAll = async () => {
    setCustomSims(loadCustomSims());
    if (API_CONFIGURED) {
      try {
        const me = await fetchCurrentUser();
        if (me.role === "admin") {
          setAdminUser({
            userId: me.id,
            handle: `@${(me.displayName || me.email.split("@")[0] || "admin").replace(/\s+/g, "")}`,
            displayName: me.displayName,
            role: "admin",
            friendIds: [],
            authenticatedAtIso: new Date().toISOString(),
          });
          const users = await fetchAdminUsers();
          setServerUsers(users);
          setAccounts(users.map(backendUserToAccount));
        } else {
          setAdminUser(null);
          setServerUsers([]);
          setAccounts([]);
        }
      } catch {
        setAdminUser(null);
        setServerUsers([]);
        setAccounts([]);
      }
      return;
    }
    setAccounts(loadRegisteredAccounts());
  };

  useEffect(() => {
    if (!API_CONFIGURED) {
      hydrateVaultSyncFromWindowName();
      let alive = true;
      void hydrateVaultFromIndexedDb().then((count) => {
        if (!alive || count <= 0) return;
        setAccounts(loadRegisteredAccounts());
      });
      return () => {
        alive = false;
      };
    }
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdminLogin = async () => {
    setAuthError(null);
    if (!API_CONFIGURED) {
      setAuthError("未配置 VITE_API_BASE_URL：管理员登录已禁用。可在下方进入仅限本机浏览器的演示模式。");
      return;
    }
    try {
      const user = await loginAccount(identifier.trim(), password);
      if (user.role !== "admin") {
        await logoutAccount().catch(() => undefined);
        setAuthError("权限不足：该账号不是系统管理员，无法进入管理后台。");
        return;
      }
      setAdminUser({
        userId: user.id,
        handle: `@${(user.displayName || user.email.split("@")[0] || "admin").replace(/\s+/g, "")}`,
        displayName: user.displayName,
        role: "admin",
        friendIds: [],
        authenticatedAtIso: new Date().toISOString(),
      });
      setPassword("");
      await refreshAll();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "登录失败");
    }
  };

  const handleEnterDemoMode = () => {
    if (API_CONFIGURED) return;
    hydrateVaultSyncFromWindowName();
    setAccounts(loadRegisteredAccounts());
    setDemoMode(true);
    setAdminUser({
      userId: "local-demo-admin",
      handle: "@local_demo",
      displayName: "本地演示管理员",
      role: "admin",
      friendIds: [],
      authenticatedAtIso: new Date().toISOString(),
    });
    setNotice("⚠️ 当前为本地演示模式：数据仅保存在此浏览器，不代表真实服务器权限。");
  };

  const handleAdminLogout = async () => {
    if (API_CONFIGURED) {
      await logoutAccount().catch(() => undefined);
    }
    setAdminUser(null);
    setDemoMode(false);
    setServerUsers([]);
    setAccounts(API_CONFIGURED ? [] : loadRegisteredAccounts());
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
            <InRealmLogo size={28} tone="light" subtitle={t("ADMIN CONSOLE")} />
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
                {isSuperAdminRole(adminUser.role) ? "超级管理员" : "管理员"} · {adminUser.displayName}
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
                  void handleAdminLogout();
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
              { label: "管理员账号", value: accounts.filter((a) => isAdminRole(a.role)).length, dot: "#f59e0b" },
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

        {adminUser && demoMode && (
          <div
            role="status"
            style={{
              marginBottom: 18,
              padding: "10px 14px",
              borderRadius: 10,
              background: "#fef3c7",
              border: "1px solid #f59e0b",
              color: "#92400e",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            ⚠️ 本地演示模式：所有数据仅保存在当前浏览器，不代表真实服务器权限。线上管理请配置 VITE_API_BASE_URL 并使用后端管理员账号登录。
          </div>
        )}

        {!adminUser ? (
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
              {authMode === "login" ? t("系统管理员登录") : t("邮箱重置密码")}
            </h2>
            <p style={{ margin: "0 0 16px", fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
              管理台使用 Imago 后端 <code>/api/auth/*</code> 会话登录，并根据服务端 <strong>effectiveRole</strong> 判定管理员权限，不再信任浏览器本地身份。
            </p>

            <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
              <button
                type="button"
                className={authMode === "login" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => {
                  setAuthError(null);
                  setAuthMode("login");
                }}
              >
                {t("管理员登录")}
              </button>
              <button
                type="button"
                className={authMode === "reset-password" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => {
                  setAuthError(null);
                  setResetNotice(null);
                  setAuthMode("reset-password");
                }}
              >
                {t("邮箱重置密码")}
              </button>
            </div>

            {authMode === "reset-password" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.5 }}>
                  输入管理员账号绑定邮箱，系统将发送一次性密码重置链接（1 小时内有效）。重置成功后所有现有会话会被撤销。
                </p>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => {
                    setResetEmail(e.target.value);
                    setAuthError(null);
                    setResetNotice(null);
                  }}
                  placeholder="管理员绑定邮箱"
                  aria-label="重置密码邮箱"
                  style={{
                    minHeight: 42,
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#0f172a",
                  }}
                />
                <button
                  type="button"
                  disabled={resetLoading}
                  className="primary"
                  style={{ minHeight: 42 }}
                  onClick={async () => {
                    const email = resetEmail.trim();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                      setAuthError("请输入有效的邮箱地址");
                      return;
                    }
                    setAuthError(null);
                    setResetLoading(true);
                    try {
                      if (!API_CONFIGURED) {
                        setResetNotice("未配置 VITE_API_BASE_URL，无法连接线上密码重置接口。");
                        return;
                      }
                      const res = await fetch(`${API_BASE}/api/auth/password-reset/request`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email }),
                      });
                      if (res.ok) {
                        setResetNotice(`已提交 ${email} 的密码重置请求。如果该邮箱对应有效账号，将收到重置邮件。`);
                      } else {
                        setResetNotice(`密码重置请求失败（HTTP ${res.status}）。请检查后端邮件服务（Resend）配置与发件域名。`);
                      }
                    } catch {
                      setResetNotice("无法连接密码重置接口，请检查网络或 API 服务状态。");
                    } finally {
                      setResetLoading(false);
                    }
                  }}
                >
                  {resetLoading ? "发送中…" : "发送重置密码邮件"}
                </button>
                {resetNotice && (
                  <div style={{ fontSize: 12, color: "#0369a1", background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 8, padding: "8px 10px", lineHeight: 1.5 }}>
                    {resetNotice}
                  </div>
                )}
              </div>
            ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                type={API_CONFIGURED ? "email" : "text"}
                className="auth-input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={API_CONFIGURED ? "管理员邮箱（例如 admin@inrealm.cc）" : "未配置线上 API，请使用本地演示模式"}
                aria-label="管理员邮箱"
                autoComplete="username"
              />
              <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleAdminLogin();
                    }}
                    placeholder="密码（至少 12 位）"
                    aria-label="管理员密码"
                    autoComplete="current-password"
                    style={{
                      flex: 1,
                      minHeight: 42,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                      color: "#0f172a",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    style={{
                      minHeight: 42,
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
                    {showPassword ? "隐藏" : "显示"}
                  </button>
                </div>
                <span style={{ fontSize: 11, color: password.length >= 12 ? "#059669" : "#64748b" }}>
                  {password.length >= 12 ? "密码长度已符合要求（≥ 12 位）" : `当前 ${password.length} 位，至少需要 12 位`}
                </span>
              </div>
            </div>
            )}

            {authError && (
              <p role="alert" style={{ color: "#dc2626", fontSize: 12, margin: "10px 0 0" }}>
                {authError}
              </p>
            )}

            {authMode !== "reset-password" && (
              <button
                type="button"
                className="primary"
                style={{ width: "100%", marginTop: 14 }}
                onClick={() => void handleAdminLogin()}
                disabled={!API_CONFIGURED}
              >
                {API_CONFIGURED ? "登录系统管理后台" : "管理员登录已禁用（未配置 API）"}
              </button>
            )}

            {!API_CONFIGURED && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px dashed #cbd5e1" }}>
                <p style={{ margin: "0 0 8px", fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
                  未配置 <code>VITE_API_BASE_URL</code>。本地演示模式仅操作浏览器本地数据，不提供任何安全边界，且不会授予线上权限。
                </p>
                <button
                  type="button"
                  className="filter"
                  style={{ width: "100%", fontSize: 12 }}
                  onClick={handleEnterDemoMode}
                >
                  进入本地演示模式（仅本机数据）
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            <nav style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
              {(
                [
                  { id: "sims", label: `🗺️ Sim / Skybox 管理 (${customSims.length})` },
                  { id: "billing", label: "💰 空间与流量计费" },
                  { id: "pipeline", label: "🚀 渲染管线与高模资产 (GLB/KTX2)" },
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
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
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
                          className={simScenePreset === "tidewater" ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => setSimScenePreset("tidewater")}
                        >
                          🛶 Tidewater 渔村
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
                                {sim.sizeMeters}×{sim.sizeMeters}㎡ · 配额 {getLiBudgetForSpaceTier(sim.spaceTier, sim.sizeMeters)} LI · {sim.terrainPreset}{sim.scenePreset === "ponlai" ? " · 🌿 Ponlai 场景" : sim.scenePreset === "tidewater" ? " · 🛶 Tidewater 渔村" : sim.scenePreset === "ultrawater" ? " · 🌊 Ultra-Water 海洋" : sim.scenePreset?.startsWith("skybox-") ? ` · ☁️ ${sim.skyboxAnchorZ ?? 500}m Skybox` : ""}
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
                  <p style={{ fontSize: 13, color: "#94a3b8" }}>
                    {API_CONFIGURED ? "暂无账号或尚未加载完成。" : "本地演示模式暂无本地账号记录。"}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {accounts.map((acc) => {
                      const remote = serverUsers.find((u) => u.id === acc.userId);
                      const isRemoteAdmin = remote?.accountRole === "admin";
                      const isRemoteSuperAdmin = Boolean(remote?.isSuperAdmin);
                      const actorIsSuperAdmin = serverUsers.some(
                        (u) => u.id === adminUser?.userId && u.isSuperAdmin,
                      );
                      return (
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
                          {isRemoteSuperAdmin && (
                            <span
                              style={{
                                marginLeft: 6,
                                fontSize: 10,
                                padding: "1px 6px",
                                borderRadius: 999,
                                background: "rgba(250,204,21,0.18)",
                                color: "#fde047",
                                border: "1px solid rgba(250,204,21,0.4)",
                              }}
                            >
                              超级管理员
                            </span>
                          )}
                          <span style={{ marginLeft: 8, fontSize: 12, color: "#94a3b8" }}>
                            {acc.handle} {acc.email ? `· ${acc.email}` : ""}
                            {remote
                              ? ` · ${isRemoteSuperAdmin ? "super_admin" : remote.accountRole} / ${remote.effectiveRole} / ${remote.accountStatus}`
                              : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {!API_CONFIGURED ? (
                            <span style={{ fontSize: 11, color: "#94a3b8" }}>本地演示（只读）</span>
                          ) : isRemoteSuperAdmin ? (
                            <span style={{ fontSize: 11, color: "#fde047" }}>超级管理员受保护</span>
                          ) : isRemoteAdmin && !actorIsSuperAdmin ? (
                            <span style={{ fontSize: 11, color: "#94a3b8" }}>仅超级管理员可修改管理员账号</span>
                          ) : (
                            <>
                              {(["creator", "player"] as const).map((remoteRole) => {
                                const active = remote?.accountRole === remoteRole;
                                return (
                                  <button
                                    key={remoteRole}
                                    type="button"
                                    className={active ? "filter active" : "filter"}
                                    style={{ fontSize: 11, padding: "4px 8px" }}
                                    onClick={() => {
                                      void updateAdminUser(acc.userId, { role: remoteRole })
                                        .then(() => refreshAll())
                                        .then(() => setNotice(`已将「${acc.displayName}」的角色更新为 ${remoteRole}`))
                                        .catch((error: unknown) =>
                                          setNotice(`❌ 角色更新失败：${error instanceof Error ? error.message : "未知错误"}`),
                                        );
                                    }}
                                  >
                                    {remoteRole === "creator" ? "✨ 创作者" : "🎮 玩家"}
                                  </button>
                                );
                              })}
                              {actorIsSuperAdmin && (
                                <button
                                  type="button"
                                  className={isRemoteAdmin ? "filter active" : "filter"}
                                  style={{ fontSize: 11, padding: "4px 8px" }}
                                  onClick={() => {
                                    const nextRole = isRemoteAdmin ? "player" : "admin";
                                    void updateAdminUser(acc.userId, { role: nextRole })
                                      .then(() => refreshAll())
                                      .then(() => setNotice(`已将「${acc.displayName}」的角色更新为 ${nextRole}`))
                                      .catch((error: unknown) =>
                                        setNotice(`❌ 角色更新失败：${error instanceof Error ? error.message : "未知错误"}`),
                                      );
                                  }}
                                >
                                  {isRemoteAdmin ? "撤销 Admin" : "🛡️ 设为 Admin"}
                                </button>
                              )}
                              <button
                                type="button"
                                className="filter"
                                style={{ fontSize: 11, padding: "4px 8px" }}
                                onClick={() => {
                                  const nextStatus = remote?.accountStatus === "active" ? "suspended" : "active";
                                  void updateAdminUser(acc.userId, { status: nextStatus })
                                    .then(() => refreshAll())
                                    .then(() => setNotice(`已将「${acc.displayName}」设为 ${nextStatus}`))
                                    .catch((error: unknown) =>
                                      setNotice(`❌ 状态更新失败：${error instanceof Error ? error.message : "未知错误"}`),
                                    );
                                }}
                              >
                                {remote?.accountStatus === "active" ? "⛔ 冻结账号" : "✅ 恢复账号"}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      );
                    })}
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
            zIndex: "var(--z-modal)" as unknown as number,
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
