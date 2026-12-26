import { useEffect, useState, type CSSProperties } from "react";
import { fetchCurrentUser, loginAccount, logoutAccount, type AuthSessionUser } from "../services/worldApi";

interface ShowroomSettings {
  freeDays: number;
  weeklyFeeL: number;
  graceDays: number;
  updatedAt?: string;
}

const API_BASE = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");

export function ShowroomAdminPage() {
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

  useEffect(() => {
    void fetchCurrentUser()
      .then((u) => {
        setUser(u);
        return loadSettings();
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
      await loadSettings();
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
        method: "PUT",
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
    } catch (e) {
      setMsgKind("err");
      setMsg(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  if (!ready) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#0b1020", color: "#94a3b8", fontSize: 13 }}>
        正在加载 Showroom 管理后台…
      </div>
    );
  }

  return (
    <div style={pageStyle}>
      <header style={headerStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <a href="/showroom/creator" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 13 }}>← Creator Studio</a>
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

      <main style={cardStyle}>
        {!user ? (
          <>
            <h1 style={{ fontSize: 20, margin: 0 }}>管理员登录</h1>
            <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 18px" }}>
              使用超级管理员账号登录，修改 Showroom 收费与自动清除策略。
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
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 20, margin: 0 }}>Showroom 收费与自动清除设置</h1>
            <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 20px", lineHeight: 1.55 }}>
              与 InRealm 场景（粉色 ATM）独立计算。保存后立即在 <a href="/showroom/creator" style={{ color: "#7c6cff" }}>/showroom/creator</a> 生效，并同步驱动后端每小时的自动扣费与清理任务。
            </p>

            <div style={{ display: "grid", gap: 14 }}>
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
                <span style={{ fontSize: 11, color: "#64748b" }}>默认 14 天；到期未续费进入宽限期，超期后自动清除商品</span>
              </label>

              <button type="button" disabled={saving} onClick={() => void handleSave()} style={primaryBtnStyle}>
                {saving ? "保存中…" : "保存设置并立即生效"}
              </button>

              {updatedAt && (
                <div style={{ fontSize: 11, color: "#64748b" }}>
                  上次更新：{new Date(updatedAt).toLocaleString()}
                </div>
              )}

              {msg && <div style={msgStyle(msgKind)}>{msg}</div>}
            </div>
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
  maxWidth: 520,
  width: "calc(100% - 32px)",
  margin: "40px auto",
  padding: 24,
  borderRadius: 16,
  background: "rgba(19,22,41,0.9)",
  border: "1px solid rgba(124,108,255,0.35)",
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
  padding: "11px 14px",
  borderRadius: 10,
  border: "none",
  background: "#7c6cff",
  color: "#fff",
  fontSize: 14,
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
