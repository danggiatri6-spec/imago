import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  type AuthSessionUser,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  resendVerificationEmail,
} from "../services/worldApi";
import {
  buildShowroomShareUrl,
  isSafeHttpUrl,
  isValidAvatarName,
  loadSavedItems,
  saveItems,
  saveLocalModelBlob,
  STORAGE_AVATAR_KEY,
  type FashionSlot,
  type ShowroomCategory,
  type ShowroomItem,
} from "./ShowroomPage";

type AuthView = "login" | "register";

const CATEGORY_LABEL: Record<ShowroomCategory, { label: string; accent: string; subtitle: string }> = {
  fashion: { label: "Fashion", accent: "#ec4899", subtitle: "衣服 / 头发 / Avatar" },
  nature: { label: "Nature", accent: "#10b981", subtitle: "植物 / Landscaping" },
  home: { label: "Home", accent: "#38bdf8", subtitle: "房屋 / 家具 / Skybox" },
};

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
 * - Signed in: only the creator upload page is rendered, with just the
 *   username and logout button in the top-right header. No auth forms remain
 *   on that page.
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

  // Upload fields (only rendered while signed in)
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ShowroomCategory>("fashion");
  const [modelUrlInput, setModelUrlInput] = useState("");
  const [marketplaceUrlInput, setMarketplaceUrlInput] = useState("");
  const [mannequin, setMannequin] = useState<"female" | "male" | "none">("female");
  const [fashionSlot, setFashionSlot] = useState<FashionSlot>("outfit");
  const [skyboxMode, setSkyboxMode] = useState(false);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localFileName, setLocalFileName] = useState("");
  const [items, setItems] = useState<ShowroomItem[]>(() => loadSavedItems());
  const [statusMsg, setStatusMsg] = useState("");
  const [activeShareUrl, setActiveShareUrl] = useState("");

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
      setStatusMsg(`登录成功，欢迎回来，${user.displayName || user.email}。现在可以上传作品了。`);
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
    setStatusMsg("");
    setAuthView("login");
    setPassword("");
  };

  const handleLocalFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setStatusMsg("请选择 .glb 或 .gltf 格式的 3D 模型文件。");
      return;
    }
    setLocalFile(file);
    setLocalFileName(file.name);
    if (!title.trim()) setTitle(file.name.replace(/\.(glb|gltf)$/i, ""));
    setStatusMsg(`已选择本地模型：${file.name}`);
  };

  const handlePublishItem = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setStatusMsg("请输入商品名称。");
      return;
    }
    const remoteUrl = modelUrlInput.trim();
    if (remoteUrl && !isSafeHttpUrl(remoteUrl)) {
      setStatusMsg("GLB 模型地址必须是合法的 http:// 或 https:// URL。");
      return;
    }
    if (!remoteUrl && !localFile) {
      setStatusMsg("请先上传本地 .glb 模型，或填写公网 HTTPS GLB URL。");
      return;
    }

    const itemId = `sr_${Date.now().toString(36)}`;
    let localBlobKey: string | undefined;
    if (localFile) {
      localBlobKey = itemId;
      try {
        await saveLocalModelBlob(localBlobKey, localFile);
      } catch {
        setStatusMsg("保存本地模型失败（浏览器存储空间不足），请改填公网 HTTPS GLB URL。");
        return;
      }
    }

    const item: ShowroomItem = {
      id: itemId,
      title: cleanTitle,
      category,
      avatarName: (avatarName.trim() || sessionUser?.displayName || "").trim(),
      inrealmUsername: sessionUser?.inrealmUsername || normalizeInrealmUsername(inrealmUsername) || sessionUser?.displayName || "",
      modelUrl: remoteUrl || undefined,
      localBlobKey,
      localFileName: localFile?.name,
      marketplaceUrl: isSafeHttpUrl(marketplaceUrlInput.trim()) ? marketplaceUrlInput.trim() : undefined,
      mannequin: category === "fashion" ? mannequin : "none",
      fashionSlot: category === "fashion" ? fashionSlot : undefined,
      skyboxMode: category === "home" ? skyboxMode : false,
      createdAt: Date.now(),
    };

    const nextItems = [item, ...items];
    setItems(nextItems);
    saveItems(nextItems);
    localStorage.setItem(STORAGE_AVATAR_KEY, item.avatarName);

    const url = buildShowroomShareUrl(item);
    setActiveShareUrl(url);
    setTitle("");
    setLocalFile(null);
    setLocalFileName("");
    setModelUrlInput("");
    setMarketplaceUrlInput("");
    if (url) {
      setStatusMsg("已保存并生成 SL Showroom 链接，可直接贴到 SL Marketplace。");
    } else {
      setStatusMsg("已持久化保存到本机 IndexedDB（刷新不丢）。未填公网 HTTPS GLB URL 时无法生成给他人访问的链接。");
    }
  };

  const handleCopy = useCallback(async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setStatusMsg("链接已复制到剪贴板。");
    } catch {
      setStatusMsg("请手动复制链接。");
    }
  }, []);

  const accent = CATEGORY_LABEL[category].accent;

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
                使用注册邮箱和密码登录，登录后进入创作者上传页面。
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

  // ---- Signed in → creator upload page (only username + logout in header) ----
  return (
    <div style={pageShellStyle}>
      <Header
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 12, color: "#94a3b8" }}>
              {sessionUser.avatarName || sessionUser.displayName}
              {sessionUser.inrealmUsername ? ` · @${sessionUser.inrealmUsername}` : ""}
            </span>
            <span
              title="InRealm 钱包余额（Linden Dollar）"
              style={{ padding: "4px 10px", borderRadius: 999, border: "1px solid rgba(251,191,36,0.35)", background: "rgba(251,191,36,0.10)", color: "#fbbf24", fontSize: 12, fontWeight: 600 }}
            >
              L$ {(sessionUser.balanceL ?? 0).toLocaleString()}
            </span>
            <button type="button" onClick={() => void handleLogout()} style={logoutBtnStyle}>
              退出登录
            </button>
          </div>
        }
      />

      <div style={{ maxWidth: 680, width: "100%", margin: "32px auto", padding: "0 16px" }}>
        <h1 style={{ fontSize: 24, margin: 0, color: "#f8fafc" }}>创作者上传</h1>
        <p style={{ fontSize: 13, color: "#94a3b8", margin: "6px 0 24px" }}>
          上传 GLB 模型生成 SL Showroom 展示链接；发布后可在 <a href="/showroom" style={{ color: "#7c6cff" }}>/showroom</a> 查看。
        </p>

        <section style={{ display: "grid", gap: 12, padding: 20, borderRadius: 16, background: "rgba(19,22,41,0.9)", border: "1px solid rgba(255,255,255,0.10)" }}>
          <div style={{ display: "flex", gap: 8 }}>
            {(Object.keys(CATEGORY_LABEL) as ShowroomCategory[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  style={{
                    flex: 1,
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.14)",
                    background: active ? CATEGORY_LABEL[cat].accent : "transparent",
                    color: active ? "#fff" : "#cbd5e1",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {CATEGORY_LABEL[cat].label}
                </button>
              );
            })}
          </div>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>{CATEGORY_LABEL[category].subtitle}</span>

          <Field label="商品名称" placeholder="例如 Summer Silk Dress" value={title} onChange={setTitle} />

          <label style={{ fontSize: 12, color: "#cbd5e1", display: "grid", gap: 6 }}>
            导入 `.glb` 模型（保存后写入本机 IndexedDB 持久化）
            <input type="file" accept=".glb,.gltf" onChange={(e) => handleLocalFile(e.target.files?.[0])} style={{ fontSize: 12 }} />
            {localFileName && <span style={{ color: "#38bdf8" }}>已选：{localFileName}</span>}
          </label>

          <Field label="公网 HTTPS GLB URL（可选）" placeholder="用于生成 Marketplace 永久链接" value={modelUrlInput} onChange={setModelUrlInput} />
          <Field label="SL Marketplace 商品链接（可选）" placeholder="https://marketplace.secondlife.com/..." value={marketplaceUrlInput} onChange={setMarketplaceUrlInput} />

          {category === "fashion" && (
            <div style={{ display: "grid", gap: 8, fontSize: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ color: "#cbd5e1" }}>展示人台：</span>
                {(["female", "male", "none"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMannequin(m)} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", background: mannequin === m ? accent : "#0f172a", color: "#fff", fontSize: 12, cursor: "pointer" }}>
                    {m === "female" ? "女" : m === "male" ? "男" : "无"}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ color: "#cbd5e1" }}>自动适配：</span>
                {(["outfit", "hair", "avatar"] as FashionSlot[]).map((slot) => (
                  <button key={slot} type="button" onClick={() => setFashionSlot(slot)} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", background: fashionSlot === slot ? accent : "#0f172a", color: "#fff", fontSize: 12, cursor: "pointer" }}>
                    {slot === "outfit" ? "衣服" : slot === "hair" ? "头发" : "全身 Avatar"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {category === "home" && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#cbd5e1", cursor: "pointer" }}>
              <input type="checkbox" checked={skyboxMode} onChange={(e) => setSkyboxMode(e.target.checked)} />
              Skybox 模式（隐藏地面底座）
            </label>
          )}

          <button type="button" onClick={() => void handlePublishItem()} style={{ padding: "12px 14px", borderRadius: 10, border: "none", background: accent, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
            保存并生成展示链接
          </button>

          {activeShareUrl && (
            <section style={{ display: "grid", gap: 8, padding: 14, borderRadius: 12, background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)" }}>
              <strong style={{ fontSize: 13, color: "#34d399" }}>可贴入 SL Marketplace 的永久链接</strong>
              <textarea readOnly rows={3} value={activeShareUrl} style={{ width: "100%", fontSize: 11, background: "#0b1220", color: "#e2e8f0", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 8 }} />
              <button type="button" onClick={() => void handleCopy(activeShareUrl)} style={{ padding: "7px 12px", borderRadius: 8, border: "none", background: "#10b981", color: "#06281e", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                复制链接
              </button>
            </section>
          )}

          {statusMsg && <div style={{ fontSize: 12, color: "#cbd5e1", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.06)", lineHeight: 1.5 }}>{statusMsg}</div>}
        </section>

        {items.length > 0 && (
          <section style={{ marginTop: 20, display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 14, color: "#f8fafc" }}>已上传作品（{items.length}）</strong>
            {items.slice(0, 20).map((item) => {
              const url = buildShowroomShareUrl(item);
              return (
                <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.04)", fontSize: 13 }}>
                  <div style={{ display: "grid", gap: 2 }}>
                    <strong style={{ color: "#f8fafc" }}>{item.title}</strong>
                    <span style={{ fontSize: 11, color: CATEGORY_LABEL[item.category].accent }}>{CATEGORY_LABEL[item.category].label}{url ? " · 链接已就绪" : " · 仅本机缓存"}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {url && (
                      <a href={url} target="_blank" rel="noopener noreferrer" style={{ padding: "6px 10px", borderRadius: 8, background: "rgba(255,255,255,0.12)", color: "#fff", fontSize: 12, textDecoration: "none" }}>
                        预览
                      </a>
                    )}
                    {url && (
                      <button type="button" onClick={() => void handleCopy(url)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", background: "transparent", color: "#e2e8f0", fontSize: 12, cursor: "pointer" }}>
                        复制 URL
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </div>
    </div>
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

const logoutBtnStyle: CSSProperties = {
  padding: "7px 12px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.18)",
  background: "transparent",
  color: "#cbd5e1",
  fontSize: 12,
  cursor: "pointer",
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
