import { useEffect, useRef, useState } from "react";
import {
  createCustomSim,
  deleteCustomSim,
  loadCustomSims,
  updateCustomSimOcean,
  type CustomSimRecord,
  type CustomSimScenePreset,
  type CustomSimSizeMeters,
} from "../services/customSimsStore";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
  loadRegisteredAccounts,
  loginLocalAccount,
  logoutLocalAccount,
  registerLocalAccount,
  updateLocalAccountRole,
  type RegisteredAccountRecord,
} from "../services/localAuthStore";
import { isAdminRole, isSuperAdminRole, loadTrustedSession, type TrustedSessionUser } from "../services/platformSession";
import {
  hydrateVaultFromIndexedDb,
  hydrateVaultSyncFromWindowName,
} from "../services/localVaultSync";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";
import { getLiBudgetForSpaceTier } from "../viewer/social/sceneLandImpact";
import { AdminPipelineAssetPanel } from "./AdminPipelineAssetPanel";
import { AdminBillingPanel } from "./AdminBillingPanel";

type AdminTab = "sims" | "billing" | "pipeline" | "accounts" | "backup";

export function AdminConsoleApp() {
  const [adminUser, setAdminUser] = useState<TrustedSessionUser | null>(() => {
    hydrateVaultSyncFromWindowName();
    const s = loadTrustedSession();
    return s && isAdminRole(s.role) ? s : null;
  });
  const [accounts, setAccounts] = useState<RegisteredAccountRecord[]>(() => loadRegisteredAccounts());
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => loadCustomSims());
  const [activeTab, setActiveTab] = useState<AdminTab>("sims");

  // Auth form state
  const hasAnyAdmin = accounts.some((a) => isAdminRole(a.role));
  const [authMode, setAuthMode] = useState<"login" | "init-admin">(hasAnyAdmin ? "login" : "init-admin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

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

  const refreshAll = () => {
    setAccounts(loadRegisteredAccounts());
    setCustomSims(loadCustomSims());
    const s = loadTrustedSession();
    setAdminUser(s && isAdminRole(s.role) ? s : null);
  };

  useEffect(() => {
    let alive = true;
    void hydrateVaultFromIndexedDb().then((count) => {
      if (!alive || count <= 0) return;
      refreshAll();
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleAdminLogin = () => {
    setAuthError(null);
    const res = loginLocalAccount(identifier, password);
    if (!res.ok || !res.user) {
      setAuthError(res.error ?? "登录失败");
      return;
    }
    if (!isAdminRole(res.user.role)) {
      logoutLocalAccount();
      setAuthError("权限不足：该账号不是系统管理员，无法进入管理后台。");
      return;
    }
    setAdminUser(res.user);
    setPassword("");
    refreshAll();
  };

  const handleInitAdmin = () => {
    setAuthError(null);
    const res = registerLocalAccount({
      username: identifier,
      password,
      confirmPassword,
      role: accounts.some((a) => a.role === "super_admin") ? "admin" : "super_admin",
    });
    if (!res.ok || !res.user) {
      setAuthError(res.error ?? "创建管理员失败");
      return;
    }
    setAdminUser(res.user);
    setPassword("");
    setConfirmPassword("");
    refreshAll();
    setNotice(`✅ 已初始化${res.user.role === "super_admin" ? "超级管理员 (Super Admin)" : "系统管理员"}账号「${res.user.displayName}」`);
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
        background: "linear-gradient(160deg, #070b14 0%, #0f172a 55%, #090d16 100%)",
        color: "#e2e8f0",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        padding: "24px 16px 48px",
      }}
    >
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            paddingBottom: 16,
            marginBottom: 24,
            borderBottom: "1px solid rgba(148, 163, 184, 0.2)",
          }}
        >
          <div>
            <div style={{ fontSize: 11, letterSpacing: "0.14em", color: "#38bdf8", fontWeight: 700 }}>
              IMAGO · ISOLATED ADMIN CONSOLE
            </div>
            <h1 style={{ margin: "4px 0 0", fontSize: 22, color: "#f8fafc" }}>
              🛡️ Imago 系统管理后台
            </h1>
          </div>
          {adminUser && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontSize: 12,
                  padding: "5px 10px",
                  borderRadius: 999,
                  background: "rgba(56, 189, 248, 0.16)",
                  border: "1px solid rgba(56, 189, 248, 0.4)",
                  color: "#7dd3fc",
                }}
              >
                {isSuperAdminRole(adminUser.role) ? "👑 超级管理员" : "🛡️ 管理员"} · {adminUser.displayName} ({adminUser.handle})
              </span>
              <button
                type="button"
                className="filter"
                onClick={() => {
                  logoutLocalAccount();
                  setAdminUser(null);
                }}
              >
                退出管理后台
              </button>
            </div>
          )}
        </header>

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

        {!adminUser ? (
          <section
            style={{
              maxWidth: 440,
              margin: "36px auto 0",
              padding: 24,
              borderRadius: 16,
              background: "rgba(15, 23, 42, 0.85)",
              border: "1px solid rgba(148, 163, 184, 0.25)",
            }}
          >
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>
              {authMode === "login" ? "系统管理员登录" : "初始化系统管理员"}
            </h2>
            <p style={{ margin: "0 0 16px", fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
              此管理页与玩家入口完全物理隔离，仅允许具备 <strong>admin</strong> 权限的系统管理员登录操作 Sim 与账号权限。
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
                管理员登录
              </button>
              <button
                type="button"
                className={authMode === "init-admin" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => {
                  setAuthError(null);
                  setAuthMode("init-admin");
                }}
              >
                创建管理员账号
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                type="text"
                className="auth-input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="管理员用户名（例如 Admin）"
                aria-label="管理员用户名"
              />
              <input
                type="password"
                className="auth-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && authMode === "login") handleAdminLogin();
                }}
                placeholder="密码（至少 6 位）"
                aria-label="管理员密码"
              />
              {authMode === "init-admin" && (
                <input
                  type="password"
                  className="auth-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleInitAdmin();
                  }}
                  placeholder="确认管理员密码"
                  aria-label="确认管理员密码"
                />
              )}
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
              onClick={authMode === "login" ? handleAdminLogin : handleInitAdmin}
            >
              {authMode === "login" ? "进入系统管理后台" : "初始化并进入管理后台"}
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
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>创建类型</div>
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
                        归属部署用户（用于月度空间与流量计费）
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
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>海洋开关 (Ocean)</div>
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
                        <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Skybox 高度锚点 (m)</div>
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
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>区域尺寸</div>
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
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>初始地形</div>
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
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>场景渲染模板</div>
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
                              className="filter"
                              style={{ color: "#fca5a5", flexShrink: 0, fontSize: 12 }}
                              onClick={() => {
                                setCustomSims(deleteCustomSim(sim.id));
                                setNotice(`🗑️ 已删除「${sim.title}」`);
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
                <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>账号与角色权限管理</h2>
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
                <h2 style={{ margin: "0 0 8px", fontSize: 16 }}>全站数据备份与跨文件同步</h2>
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
    </div>
  );
}
