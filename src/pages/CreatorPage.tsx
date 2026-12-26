import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  type AuthSessionUser,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  resendVerificationEmail,
} from "../services/worldApi";
import {
  isValidAvatarName,
  ShowroomPage,
  STORAGE_AVATAR_KEY,
} from "./ShowroomPage";

type AuthView = "login" | "register";

function normalizeInrealmUsername(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return "";
  const parts = s.split(/\s+/);
  if (parts.length >= 2) return `${parts[0]}.${parts[1]}`;
  return s.includes(".") ? s : `${s}.resident`;
}

/**
 * Gated creator studio at /showroom/creator.
 * - Not signed in: lands on the creator login page first; registration is a
 *   separate view (SL Avatar name + InRealm username + email + password, with
 *   email verification required), reachable from the login page.
 * - Signed in: renders the full 3D Showroom Studio (same live 3D canvas +
 *   upload panel + URL generator + saved items list with delete).
 */
export function CreatorPage() {
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Login / register page state (only rendered while signed out)
  const [authView, setAuthView] = useState<AuthView>("login");
  const [avatarName, setAvatarName] = useState(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
  const [inrealmUsername, setInrealmUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [authMsg, setAuthMsg] = useState("");

  useEffect(() => {
    void fetchCurrentUser()
      .then((user) => {
        setSessionUser(user);
        if (!avatarName && user.displayName) setAvatarName(user.displayName);
      })
      .catch(() => setSessionUser(null))
      .finally(() => setAuthReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchAuthView = (view: AuthView) => {
    setAuthView(view);
    setAuthMsg("");
    setConfirmPassword("");
    if (view === "login") setVerificationSent(false);
  };

  const handleRegister = async () => {
    const cleanAvatar = avatarName.trim();
    const cleanUser = inrealmUsername.trim();
    if (!isValidAvatarName(cleanAvatar)) {
      setAuthMsg("请输入有效的 SL Avatar 名字（2–63 位字母、数字、空格或 . - _）。");
      return;
    }
    if (!/^[A-Za-z0-9._\-\s]+$/.test(cleanUser) || cleanUser.length < 2) {
      setAuthMsg("请输入有效的 InRealm 用户名（如 fashiona.resident，仅字母、数字、空格或 . - _）。");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthMsg("请输入有效的邮箱地址（用于接收验证邮件）。");
      return;
    }
    if (password.length < 10) {
      setAuthMsg("密码至少需要 10 个字符。");
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setAuthMsg("密码必须包含至少 1 个大写字母。");
      return;
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      setAuthMsg("密码必须包含至少 1 个特殊符号（如 ! @ # $ %）。");
      return;
    }
    if (password !== confirmPassword) {
      setAuthMsg("两次输入的密码不一致。");
      return;
    }
    setAuthBusy(true);
    setAuthMsg("");
    try {
      const res = await registerAccount({
        email: email.trim(),
        password,
        displayName: cleanAvatar,
        avatarName: cleanAvatar,
        inrealmUsername: normalizeInrealmUsername(cleanUser),
      });
      localStorage.setItem(STORAGE_AVATAR_KEY, cleanAvatar);
      setVerificationSent(true);
      setAuthMsg(res.message || "验证邮件已发送，请到邮箱点击验证链接后再登录。");
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : "注册失败，请稍后重试。");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setAuthMsg("请输入邮箱和密码登录。");
      return;
    }
    setAuthBusy(true);
    setAuthMsg("");
    try {
      const user = await loginAccount(email.trim(), password);
      setSessionUser(user);
      if (user.displayName) {
        setAvatarName((prev) => prev || user.displayName || "");
        localStorage.setItem(STORAGE_AVATAR_KEY, user.displayName);
      }
      setVerificationSent(false);
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : "登录失败，请确认已完成邮箱验证且密码正确。");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim()) {
      setAuthMsg("请先在上方填写注册邮箱，再重发验证邮件。");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await resendVerificationEmail(email.trim());
      setAuthMsg(res.message || "验证邮件已重新发送，请查收邮箱。");
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : "重发失败，请稍后重试。");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await logoutAccount().catch(() => {});
    setSessionUser(null);
    setAuthView("login");
    setPassword("");
  };

  if (!authReady) {
    return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#0b1020", color: "#94a3b8", fontSize: 13 }}>正在检查登录状态…</div>;
  }

  // ---- Signed out → dedicated login page (register is a separate view) ----
  if (!sessionUser) {
    return (
      <div style={pageShellStyle}>
        <Header />
        <div style={authCardStyle}>
          {authView === "login" ? (
            <>
              <h1 style={{ fontSize: 22, margin: 0, color: "#f8fafc" }}>Creator 登录</h1>
              <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 0", lineHeight: 1.6 }}>
                使用注册邮箱和密码登录，登录后进入 3D Showroom 创作者上传页面。
              </p>

              <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
                <Field
                  label="邮箱"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                />
                <Field
                  label="密码"
                  type="password"
                  placeholder="你的密码"
                  value={password}
                  onChange={setPassword}
                />

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleLogin()}
                  style={primaryBtnStyle}
                >
                  {authBusy ? "处理中…" : "登录"}
                </button>

                {authMsg && <div style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.5 }}>{authMsg}</div>}

                <div style={{ fontSize: 12, color: "#94a3b8", textAlign: "center", marginTop: 4 }}>
                  还没有账号？{" "}
                  <button type="button" onClick={() => switchAuthView("register")} style={linkBtnStyle}>
                    注册 Creator 账号
                  </button>
                </div>
              </div>
            </>
          ) : verificationSent ? (
            <>
              <h1 style={{ fontSize: 22, margin: 0, color: "#f8fafc" }}>验证邮件已发送</h1>
              <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 0", lineHeight: 1.6 }}>
                请到 <strong style={{ color: "#e2e8f0" }}>{email.trim()}</strong> 查收验证邮件，点击验证链接完成验证后，再登录进入创作者页面。
              </p>

              <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => switchAuthView("login")}
                  style={primaryBtnStyle}
                >
                  前往登录
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleResendVerification()}
                  style={ghostBtnStyle}
                >
                  重发验证邮件
                </button>
                {authMsg && <div style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.5 }}>{authMsg}</div>}
              </div>
            </>
          ) : (
            <>
              <h1 style={{ fontSize: 22, margin: 0, color: "#f8fafc" }}>注册 Creator 账号</h1>
              <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 0", lineHeight: 1.6 }}>
                填写 SL Avatar 名字、InRealm 用户名、邮箱和密码，注册后需完成邮箱验证才能登录。
              </p>

              <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
                <Field
                  label="SL Avatar 名字"
                  placeholder="例如 fashiona"
                  value={avatarName}
                  onChange={setAvatarName}
                />
                <Field
                  label="InRealm 用户名"
                  placeholder="例如 fashiona.resident"
                  value={inrealmUsername}
                  onChange={setInrealmUsername}
                  hint="SL 风格用户名，自动转为 firstname.lastname 小写格式"
                />
                <Field
                  label="邮箱"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  hint="用于接收验证邮件"
                />
                <Field
                  label="密码"
                  type="password"
                  placeholder="至少 10 个字符，含大写字母和特殊符号"
                  value={password}
                  onChange={setPassword}
                  hint="至少 10 个字符，包含至少 1 个大写字母（A-Z）和 1 个特殊符号（如 ! @ # $ %）"
                />
                <Field
                  label="确认密码"
                  type="password"
                  placeholder="再次输入密码"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                />

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleRegister()}
                  style={primaryBtnStyle}
                >
                  {authBusy ? "处理中…" : "注册并发送验证邮件"}
                </button>

                {authMsg && <div style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.5 }}>{authMsg}</div>}

                <div style={{ fontSize: 12, color: "#94a3b8", textAlign: "center", marginTop: 4 }}>
                  已有账号？{" "}
                  <button type="button" onClick={() => switchAuthView("login")} style={linkBtnStyle}>
                    返回登录
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---- Signed in → full 3D Showroom Studio (same layout as Fashion / Nature / Home) ----
  return (
    <ShowroomPage
      creatorMode
      creatorAccount={{
        avatarName: sessionUser.avatarName || sessionUser.displayName || avatarName || "",
        inrealmUsername: sessionUser.inrealmUsername || "",
        balanceL: sessionUser.balanceL ?? 0,
        onLogout: () => void handleLogout(),
      }}
    />
  );
}

export default CreatorPage;

const pageShellStyle: CSSProperties = {
  minHeight: "100vh",
  background: "linear-gradient(180deg, #12121f 0%, #1a1530 100%)",
  color: "#f8fafc",
  fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const authCardStyle: CSSProperties = {
  maxWidth: 460,
  width: "100%",
  margin: "40px auto",
  padding: 24,
  borderRadius: 16,
  background: "rgba(19,22,41,0.9)",
  border: "1px solid rgba(124,108,255,0.35)",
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

const linkBtnStyle: CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  color: "#7c6cff",
  fontSize: 12,
  cursor: "pointer",
  textDecoration: "underline",
};

const ghostBtnStyle: CSSProperties = {
  padding: "7px 12px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.18)",
  background: "transparent",
  color: "#cbd5e1",
  fontSize: 12,
  cursor: "pointer",
};

function Header({ right }: { right?: ReactNode }) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "14px 22px",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(10,14,24,0.6)",
        backdropFilter: "blur(8px)",
        position: "sticky",
        top: 0,
        zIndex: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <a href="/showroom" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 13 }}>← Showroom</a>
        <strong style={{ fontSize: 15 }}>Imago Creator</strong>
      </div>
      {right}
    </header>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  hint?: string;
}) {
  const isPassword = props.type === "password";
  const [showPassword, setShowPassword] = useState(false);
  const inputType = isPassword ? (showPassword ? "text" : "password") : (props.type ?? "text");

  return (
    <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#cbd5e1" }}>
      {props.label}
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          type={inputType}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder={props.placeholder}
          style={{
            width: "100%",
            padding: isPassword ? "10px 42px 10px 12px" : "10px 12px",
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,0.14)",
            background: "#0f172a",
            color: "#f8fafc",
            fontSize: 13,
          }}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={showPassword ? "隐藏密码" : "显示密码"}
            onClick={() => setShowPassword((v) => !v)}
            style={{
              position: "absolute",
              right: 8,
              background: "transparent",
              border: "none",
              color: "#94a3b8",
              cursor: "pointer",
              padding: "4px 6px",
              fontSize: 14,
              lineHeight: 1,
            }}
          >
            {showPassword ? "🙈" : "👁"}
          </button>
        )}
      </div>
      {props.hint && <span style={{ fontSize: 11, color: "#64748b" }}>{props.hint}</span>}
    </label>
  );
}
