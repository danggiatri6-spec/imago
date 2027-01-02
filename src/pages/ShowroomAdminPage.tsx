import { useEffect, useState, type CSSProperties } from "react";
import { fetchCurrentUser, loginAccount, logoutAccount, type AuthSessionUser } from "../services/worldApi";

interface ShowroomSettings {
  freeDays: number;
  weeklyFeeL: number;
  graceDays: number;
  updatedAt?: string;
}

interface CreatorBillingSummary {
  userId: string;
  email: string;
  displayName: string;
  avatarName: string;
  inrealmUsername: string;
  balanceL: number;
  totalItems: number;
  freeItems: number;
  activeItems: number;
  graceItems: number;
  billableItems: number;
  weeklyCostL: number;
  lastUploadAt?: string | null;
}

const API_BASE = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");

export function ShowroomAdminPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [ready, setReady] = useState(false);

  // Login form (when signed out)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  // Settings form
  const [freeDays, setFreeDays] = useState("14");
  const [weeklyFeeL, setWeeklyFeeL] = useState("5");
  const [graceDays, setGraceDays] = useState("14");
  const [updatedAt, setUpdatedAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgKind, setMsgKind] = useState<"ok" | "err" | "info">("info");

  // Creators billing table
  const [creators, setCreators] = useState<CreatorBillingSummary[]>([]);
  const [loadingCreators, setLoadingCreators] = useState(false);

  const loadSettings = async () => {
    try {
      const r = await fetch(`${API_BASE}/api/admin/showroom/settings`, { credentials: "include" });
      if (r.status === 403) {
        setMsgKind("err");
        setMsg("当前账号没有管理员权限，请使用超级管理员账号登录。");
        return;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as ShowroomSettings;
      setFreeDays(String(data.freeDays));
      setWeeklyFeeL(String(data.weeklyFeeL));
      setGraceDays(String(data.graceDays));
      setUpdatedAt(data.updatedAt || "");
    } catch (e) {
      setMsgKind("err");
      setMsg(`读取设置失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const loadCreators = async () => {
    setLoadingCreators(true);
    try {
      const r = await fetch(`${API_BASE}/api/admin/showroom/creators`, { credentials: "include" });
      if (!r.ok) return;
      const data = (await r.json()) as { creators?: CreatorBillingSummary[] };
      setCreators(Array.isArray(data.creators) ? data.creators : []);
    } catch {
      // Keep existing list on transient error
    } finally {
      setLoadingCreators(false);
    }
  };

  useEffect(() => {
    void fetchCurrentUser()
      .then(async (u) => {
        setUser(u);
        await Promise.all([loadSettings(), loadCreators()]);
      })
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setMsgKind("err");
      setMsg("请输入管理员邮箱和密码。");
      return;
    }
    setAuthBusy(true);
    setMsg("");
    try {
      const u = await loginAccount(email.trim(), password);
      setUser(u);
      await Promise.all([loadSettings(), loadCreators()]);
    } catch (e) {
      setMsgKind("err");
      setMsg(e instanceof Error ? e.message : "登录失败");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSave = async () => {
    const fd = Number.parseInt(freeDays, 10);
    const fee = Number.parseInt(weeklyFeeL, 10);
    const gd = Number.parseInt(graceDays, 10);
    if (!Number.isInteger(fd) || fd < 0 || fd > 365) {
      setMsgKind("err");
      setMsg("免费天数必须是 0 到 365 之间的整数。");
      return;
    }
    if (!Number.isInteger(fee) || fee < 0 || fee > 100000) {
      setMsgKind("err");
      setMsg("每周费用必须是 0 到 100000 之间的整数（L$）。");
      return;
    }
    if (!Number.isInteger(gd) || gd < 0 || gd > 365) {
      setMsgKind("err");
      setMsg("自动清除保留天数必须是 0 到 365 之间的整数。");
      return;
    }

    setSaving(true);
    setMsg("");
    try {
      const r = await fetch(`${API_BASE}/api/admin/showroom/settings`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeDays: fd, weeklyFeeL: fee, graceDays: gd }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error((data as { error?: string }).error || `HTTP ${r.status}`);
      }
      const saved = data as ShowroomSettings;
      setFreeDays(String(saved.freeDays));
      setWeeklyFeeL(String(saved.weeklyFeeL));
      setGraceDays(String(saved.graceDays));
      setUpdatedAt(saved.updatedAt || "");
      setMsgKind("ok");
      setMsg(`已保存生效：每件前 ${saved.freeDays} 天免费，期满后每周 ${saved.weeklyFeeL} L$，欠费保留 ${saved.graceDays} 天后自动清除。`);
      void loadCreators();
    } catch (e) {
      setMsgKind("err");
      setMsg(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const totalItemsAll = creators.reduce((sum, c) => sum + c.totalItems, 0);
  const totalBillableAll = creators.reduce((sum, c) => sum + c.billableItems, 0);
  const totalWeeklyL = creators.reduce((sum, c) => sum + c.weeklyCostL, 0);

  if (!ready) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#0b1020", color: "#94a3b8", fontSize: 13 }}>
        正在加载 Showroom 管理后台…
      </div>
    );
  }

  return (
    <div style={embedded ? { color: "#f8fafc" } : pageStyle}>
      {!embedded && (
        <header style={headerStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <a href="/admin" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 13 }}>← 总管理控制台</a>
            <strong style={{ fontSize: 15 }}>SL Showroom 管理后台</strong>
          </div>
          {user && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, color: "#94a3b8" }}>{user.email}</span>
              <button
                type="button"
                onClick={() => void logoutAccount().catch(() => {}).finally(() => setUser(null))}
                style={ghostBtnStyle}
              >
                退出登录
              </button>
            </div>
          )}
        </header>
      )}

      <main style={{ maxWidth: "none", width: "100%", padding: "12px 16px", boxSizing: "border-box", display: "grid", gap: 20 }}>
        {!user ? (
          <section style={{ ...cardStyle, maxWidth: 460, margin: "20px auto", width: "100%" }}>
            <h1 style={{ fontSize: 20, margin: 0 }}>管理员登录</h1>
            <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 18px" }}>
              使用超级管理员账号登录，修改 Showroom 收费与自动清除策略，并查看各创作者商品数与费用。
            </p>
            <div style={{ display: "grid", gap: 12 }}>
              <label style={labelStyle}>
                邮箱
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="admin@inrealm.cc" />
              </label>
              <label style={labelStyle}>
                密码
                <div style={{ position: "relative" }}>
                  <input
                    type={showPwd ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ ...inputStyle, paddingRight: 42 }}
                    placeholder="管理员密码"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
                  >
                    {showPwd ? "🙈" : "👁"}
                  </button>
                </div>
              </label>
              <button type="button" disabled={authBusy} onClick={() => void handleLogin()} style={primaryBtnStyle}>
                {authBusy ? "登录中…" : "登录"}
              </button>
              {msg && <div style={msgStyle(msgKind)}>{msg}</div>}
            </div>
          </section>
        ) : (
          <>
            {/* Top summary KPIs */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
              <div style={kpiCardStyle}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>创作者数</span>
                <strong style={{ fontSize: 26, color: "#f8fafc" }}>{creators.length}</strong>
              </div>
              <div style={kpiCardStyle}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>总上传商品数</span>
                <strong style={{ fontSize: 26, color: "#38bdf8" }}>{totalItemsAll}</strong>
              </div>
              <div style={kpiCardStyle}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>已过免费期商品</span>
                <strong style={{ fontSize: 26, color: "#fbbf24" }}>{totalBillableAll}</strong>
              </div>
              <div style={kpiCardStyle}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>预计每周总费用</span>
                <strong style={{ fontSize: 26, color: "#34d399" }}>L$ {totalWeeklyL.toLocaleString()}</strong>
              </div>
            </div>

            {/* Settings card */}
            <section style={cardStyle}>
              <h1 style={{ fontSize: 18, margin: 0 }}>Showroom 收费与自动清除设置</h1>
              <p style={{ fontSize: 12, color: "#94a3b8", margin: "6px 0 16px", lineHeight: 1.55 }}>
                与 InRealm 场景（粉色 ATM）独立计算。保存后立即在 <a href="/showroom/creator" style={{ color: "#7c6cff" }}>/showroom/creator</a> 生效，并同步驱动后端每小时的自动扣费与清理任务。
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                <label style={labelStyle}>
                  每件商品免费天数（天）
                  <input type="number" min={0} max={365} value={freeDays} onChange={(e) => setFreeDays(e.target.value)} style={inputStyle} />
                  <span style={{ fontSize: 11, color: "#64748b" }}>默认 14 天（2 周免费展示期）</span>
                </label>

                <label style={labelStyle}>
                  期满后每件每周费用（L$）
                  <input type="number" min={0} max={100000} value={weeklyFeeL} onChange={(e) => setWeeklyFeeL(e.target.value)} style={inputStyle} />
                  <span style={{ fontSize: 11, color: "#64748b" }}>默认 5 L$ / 件 / 周（设 0 表示永久免费）</span>
                </label>

                <label style={labelStyle}>
                  欠费后自动清除保留天数（天）
                  <input type="number" min={0} max={365} value={graceDays} onChange={(e) => setGraceDays(e.target.value)} style={inputStyle} />
                  <span style={{ fontSize: 11, color: "#64748b" }}>默认 14 天；超期未续费自动清除</span>
                </label>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16, flexWrap: "wrap" }}>
                <button type="button" disabled={saving} onClick={() => void handleSave()} style={primaryBtnStyle}>
                  {saving ? "保存中…" : "保存设置并立即生效"}
                </button>
                {updatedAt && (
                  <span style={{ fontSize: 11, color: "#64748b" }}>
                    上次更新：{new Date(updatedAt).toLocaleString()}
                  </span>
                )}
              </div>

              {msg && <div style={{ ...msgStyle(msgKind), marginTop: 12 }}>{msg}</div>}
            </section>

            {/* Creators billing table */}
            <section style={cardStyle}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
                <h2 style={{ fontSize: 17, margin: 0 }}>创作者费用与上传件数</h2>
                <button type="button" disabled={loadingCreators} onClick={() => void loadCreators()} style={ghostBtnStyle}>
                  {loadingCreators ? "刷新中…" : "刷新列表"}
                </button>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: "#94a3b8", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
                      <th style={thStyle}>Creator</th>
                      <th style={thStyle}>邮箱</th>
                      <th style={thStyle}>余额 (L$)</th>
                      <th style={thStyle}>上传件数</th>
                      <th style={thStyle}>免费期内</th>
                      <th style={thStyle}>计费中</th>
                      <th style={thStyle}>待清除</th>
                      <th style={thStyle}>每周费用</th>
                      <th style={thStyle}>最近上传</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creators.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ padding: "20px 10px", textAlign: "center", color: "#64748b" }}>
                          暂无创作者上传记录
                        </td>
                      </tr>
                    ) : (
                      creators.map((c) => (
                        <tr key={c.userId} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                          <td style={tdStyle}>
                            <strong style={{ color: "#f8fafc" }}>{c.avatarName || c.displayName || "-"}</strong>
                            {c.inrealmUsername && (
                              <div style={{ fontSize: 11, color: "#64748b" }}>@{c.inrealmUsername}</div>
                            )}
                          </td>
                          <td style={{ ...tdStyle, color: "#cbd5e1" }}>{c.email}</td>
                          <td style={{ ...tdStyle, color: "#fbbf24", fontWeight: 600 }}>L$ {c.balanceL.toLocaleString()}</td>
                          <td style={{ ...tdStyle, color: "#38bdf8", fontWeight: 600 }}>{c.totalItems}</td>
                          <td style={{ ...tdStyle, color: "#94a3b8" }}>{c.freeItems}</td>
                          <td style={{ ...tdStyle, color: "#e2e8f0" }}>{c.billableItems}</td>
                          <td style={{ ...tdStyle, color: c.graceItems > 0 ? "#fca5a5" : "#64748b" }}>{c.graceItems}</td>
                          <td style={{ ...tdStyle, color: c.weeklyCostL > 0 ? "#34d399" : "#94a3b8", fontWeight: 600 }}>
                            L$ {c.weeklyCostL.toLocaleString()} / 周
                          </td>
                          <td style={{ ...tdStyle, color: "#94a3b8", fontSize: 11 }}>
                            {c.lastUploadAt ? new Date(c.lastUploadAt).toLocaleString() : "-"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default ShowroomAdminPage;

const pageStyle: CSSProperties = {
  minHeight: "100vh",
  background: "linear-gradient(180deg, #12121f 0%, #1a1530 100%)",
  color: "#f8fafc",
  fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const headerStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "14px 22px",
  borderBottom: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(10,14,24,0.6)",
  backdropFilter: "blur(8px)",
};

const cardStyle: CSSProperties = {
  padding: 22,
  borderRadius: 16,
  background: "rgba(19,22,41,0.9)",
  border: "1px solid rgba(124,108,255,0.3)",
};

const kpiCardStyle: CSSProperties = {
  display: "grid",
  gap: 4,
  padding: "14px 16px",
  borderRadius: 14,
  background: "rgba(19,22,41,0.9)",
  border: "1px solid rgba(255,255,255,0.08)",
};

const labelStyle: CSSProperties = {
  display: "grid",
  gap: 6,
  fontSize: 12,
  color: "#cbd5e1",
};

const inputStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.14)",
  background: "#0f172a",
  color: "#f8fafc",
  fontSize: 14,
};

const primaryBtnStyle: CSSProperties = {
  padding: "10px 18px",
  borderRadius: 10,
  border: "none",
  background: "#7c6cff",
  color: "#fff",
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
};

const ghostBtnStyle: CSSProperties = {
  padding: "6px 12px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.18)",
  background: "transparent",
  color: "#cbd5e1",
  fontSize: 12,
  cursor: "pointer",
};

const thStyle: CSSProperties = {
  padding: "8px 10px",
  fontWeight: 600,
  whiteSpace: "nowrap",
};

const tdStyle: CSSProperties = {
  padding: "10px 10px",
  verticalAlign: "middle",
  whiteSpace: "nowrap",
};

function msgStyle(kind: "ok" | "err" | "info"): CSSProperties {
  return {
    fontSize: 12,
    lineHeight: 1.5,
    padding: "10px 12px",
    borderRadius: 10,
    background: kind === "ok" ? "rgba(16,185,129,0.14)" : kind === "err" ? "rgba(239,68,68,0.14)" : "rgba(255,255,255,0.06)",
    border: kind === "ok" ? "1px solid rgba(16,185,129,0.4)" : kind === "err" ? "1px solid rgba(239,68,68,0.4)" : "1px solid rgba(255,255,255,0.1)",
    color: kind === "ok" ? "#6ee7b7" : kind === "err" ? "#fca5a5" : "#cbd5e1",
  };
}
