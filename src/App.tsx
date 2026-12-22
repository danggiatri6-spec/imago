import { Component, lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_DEMO_SCENE, DEMO_WORLDS } from "./features/discovery/demoCatalogue";
import { filterWorlds, WORLD_CATEGORIES } from "./features/discovery/filterWorlds";
import {
  type AuthSessionUser,
  type AdminUserSummary,
  fetchAdminUsers,
  updateAdminUser,
  revokeAdminUserSessions,
  fetchCurrentUser,
  fetchMyAvatar,
  fetchPublicCreator,
  fetchPublicCreators,
  fetchPublicWorlds,
  fetchWorldDetail,
  isApiConfigured,
  registerAccount,
  loginAccount,
  logoutAccount,
  requestPasswordReset,
} from "./services/worldApi";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
} from "./services/localAuthStore";
import { hydrateVaultFromIndexedDb } from "./services/localVaultSync";
import type { CreatorPublicSummary, ScenePrimitiveSpec, WorldDetail, WorldSummary } from "./types";
import {
  canManageScene,
  customSimToWorldDetail,
  customSimToWorldSummary,
  getTrialRemainingDays,
  isAdminRoleString,
  isSceneVisibleToUser,
  loadCustomSims,
  purgeExpiredTrialScenes,
  resolveEffectivePublishStatus,
  updateCustomSimPublishStatus,
  type CustomSimRecord,
} from "./services/customSimsStore";
import { CreateSceneModal } from "./components/CreateSceneModal";
import { TerrainStudioModal } from "./viewer/terrain/TerrainStudioModal";
import { InRealmLogo } from "./components/InRealmLogo";
import { SlSellersSection } from "./features/sellers/SlSellersSection";
import { resolveExhibitAssetUrls } from "./api/r2Upload";
import type { ExhibitCategory } from "./converter/folderReader";

const UploadModal = lazy(() => import("./pages/UploadModal"));
const ViewerRuntime = lazy(() =>
  import("./viewer/ViewerRuntime").then((module) => ({ default: module.ViewerRuntime })),
);
import { getCurrentAppLanguage, loadAppLanguage, saveAppLanguage, setCurrentAppLanguage, t as tGlobal, translate, type AppLanguage } from "./i18n";

class ImmersiveFallbackBoundary extends Component<
  { children: ReactNode; onBack: () => void },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || String(error) };
  }
  render() {
    if (this.state.hasError) {
      const isMinifiedReactError = /Minified React error/i.test(this.state.message);
      return (
        <div
          role="alert"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: "var(--z-modal)" as unknown as number,
            display: "grid",
            placeItems: "center",
            padding: 24,
            background: "rgba(9, 13, 22, 0.96)",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 420,
              background: "#111827",
              border: "1px solid rgba(148, 163, 184, 0.24)",
              borderRadius: 16,
              padding: "28px 24px",
              color: "#f8fafc",
              textAlign: "center",
              display: "grid",
              gap: 14,
              justifyItems: "center",
              boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
            }}
          >
            <strong style={{ fontSize: 18 }}>{tGlobal("3D 场景初始化失败")}</strong>
            <p style={{ fontSize: 13, color: "#94a3b8", margin: 0, lineHeight: 1.6 }}>
              {isMinifiedReactError
                ? tGlobal("当前环境未能完成 3D 视图切换，请重试或返回世界大厅。")
                : this.state.message}
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
              <button
                type="button"
                className="filter"
                onClick={() => this.setState({ hasError: false, message: "" })}
              >
                {tGlobal("重试")}
              </button>
              <button type="button" className="primary" onClick={this.props.onBack}>
                {tGlobal("返回世界大厅")}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEMO_CREATORS: CreatorPublicSummary[] = [
  { id: "demo-studio-north", displayName: "Studio North", handle: "studionorth", bio: "Spatial design & architectural Web3D" },
  { id: "demo-forma-lab", displayName: "Forma Lab", handle: "formalab", bio: "3D interactive experiences" },
  { id: "demo-mira-works", displayName: "Mira Works", handle: "miraworks", bio: "Digital art & procedural galleries" },
];

const apiEnabled = isApiConfigured();

const WORLD_CACHE_KEY = "inrealm_public_worlds_cache_v1";
const WORLD_CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;

function readCachedWorlds(): WorldSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WORLD_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: WorldSummary[] };
    if (!parsed || !Array.isArray(parsed.data)) return [];
    if (typeof parsed.savedAt === "number" && Date.now() - parsed.savedAt > WORLD_CACHE_MAX_AGE_MS) return [];
    return parsed.data;
  } catch {
    return [];
  }
}

function writeCachedWorlds(data: WorldSummary[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      WORLD_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: data.slice(0, 60) }),
    );
  } catch {
    // Ignore storage quota / private-mode errors.
  }
}

function buildFallbackWorldCover(space: WorldSummary, index: number): string {
  const palettes = [
    ["#1e293b", "#0ea5e9", "#334155", "#38bdf8"],
    ["#1f2937", "#10b981", "#374151", "#6ee7b7"],
    ["#2e1065", "#7c6cff", "#1e1b4b", "#c4b5fd"],
    ["#3b1d0f", "#f59e0b", "#1c1917", "#fcd34d"],
    ["#0f172a", "#22d3ee", "#1e3a5f", "#67e8f9"],
  ];
  const [sky, accent, ground, glow] = palettes[index % palettes.length];
  const safeTitle = space.title.replace(/[<>&"]/g, "").slice(0, 28);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${sky}"/>
        <stop offset="100%" stop-color="${ground}"/>
      </linearGradient>
      <radialGradient id="sun" cx="78%" cy="20%" r="42%">
        <stop offset="0%" stop-color="${glow}" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="${glow}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="400" fill="url(#bg)"/>
    <rect width="640" height="400" fill="url(#sun)"/>
    <path d="M0 286 Q160 238 320 272 T640 250 L640 400 L0 400 Z" fill="${ground}"/>
    <path d="M0 326 Q190 288 360 318 T640 300 L640 400 L0 400 Z" fill="${accent}" fill-opacity="0.45"/>
    <rect x="256" y="132" width="128" height="160" rx="10" fill="${sky}" stroke="${accent}" stroke-width="4"/>
    <rect x="282" y="168" width="76" height="52" rx="4" fill="${glow}" fill-opacity="0.55"/>
    <rect x="290" y="236" width="24" height="56" rx="3" fill="${glow}" fill-opacity="0.82"/>
    <text x="32" y="48" fill="#f8fafc" font-family="sans-serif" font-size="22" font-weight="700">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "W"
  );
}

function slugifySpaceName(title: string, fallbackId: string): string {
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || fallbackId;
}

function readSpaceSlugFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const rawPath = decodeURIComponent(window.location.pathname || "/");
  const match = rawPath.match(/^\/s\/([^/]+)\/?$/i);
  if (!match) return null;
  return match[1]?.trim().toLowerCase() || null;
}

export default function App() {
  const [language, setLanguage] = useState<AppLanguage>(() => { const saved = loadAppLanguage(); setCurrentAppLanguage(saved); return saved; });
  useEffect(() => {
    const syncLang = () => setLanguage(getCurrentAppLanguage());
    window.addEventListener("imago-language-change", syncLang);
    return () => window.removeEventListener("imago-language-change", syncLang);
  }, []);
  const t = useCallback((value: string) => translate(language, value), [language]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [spaces, setSpaces] = useState<WorldSummary[]>(apiEnabled ? [] : DEMO_WORLDS);
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => {
    purgeExpiredTrialScenes();
    return loadCustomSims();
  });
  const [createSceneOpen, setCreateSceneOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [activeExhibit, setActiveExhibit] = useState<{
    modelUrl: string;
    category: ExhibitCategory;
    title: string;
    sceneJsonUrl?: string | null;
    itemId?: string;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    const itemId = new URLSearchParams(window.location.search).get("item")?.trim();
    if (!itemId) return null;
    const assets = resolveExhibitAssetUrls(itemId);
    return {
      modelUrl: assets.modelUrl,
      sceneJsonUrl: assets.sceneJsonUrl,
      category: "other",
      title: `Exhibit ${itemId}`,
      itemId,
    };
  });
  const [myScenesOnly, setMyScenesOnly] = useState(false);
  const [editingTerrainSim, setEditingTerrainSim] = useState<CustomSimRecord | null>(null);
  const [creators, setCreators] = useState<CreatorPublicSummary[]>(apiEnabled ? [] : DEMO_CREATORS);
  const [selectedCreator, setSelectedCreator] = useState<CreatorPublicSummary | null>(null);
  const [creatorLoading, setCreatorLoading] = useState(false);
  const [enterCreatorMode, setEnterCreatorMode] = useState(false);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [capturedThumbs, setCapturedThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    setCurrentAppLanguage(language);
    saveAppLanguage(language);
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  }, [language]);
  const handleCaptureWorldScreenshot = useCallback((worldId: string, dataUrl: string) => {
    setCapturedThumbs((prev) => ({ ...prev, [worldId]: dataUrl }));
  }, []);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [apiState, setApiState] = useState<"demo" | "loading" | "connected" | "error">(
    apiEnabled ? "loading" : "demo",
  );
  const [apiErrorMessage, setApiErrorMessage] = useState<string | null>(null);
  const [usingCachedWorlds, setUsingCachedWorlds] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [thumbLoadedIds, setThumbLoadedIds] = useState<Record<string, boolean>>({});
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const backupModalReturnFocusRef = useRef<HTMLElement | null>(null);

  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [boundVrmUrl, setBoundVrmUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void hydrateVaultFromIndexedDb().then((count) => {
      if (!active || count <= 0) return;
      setCustomSims(loadCustomSims());
    });
    return () => {
      active = false;
    };
  }, []);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    if (!authModalOpen && !backupModalOpen && !selectedCreator) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (backupModalOpen) setBackupModalOpen(false);
      else if (authModalOpen) setAuthModalOpen(false);
      else if (selectedCreator) setSelectedCreator(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authModalOpen, backupModalOpen, selectedCreator]);

  useEffect(() => {
    if (!backupModalOpen) return;
    return () => backupModalReturnFocusRef.current?.focus();
  }, [backupModalOpen]);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authIdentifier, setAuthIdentifier] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [authUsername, setAuthUsername] = useState("");
  const [authRole, setAuthRole] = useState<"member" | "creator">("creator");
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportAccountBackup = useCallback(() => {
    const json = exportAccountAndWorldBackupJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `world-account-backup-${new Date().toISOString().slice(0, 10)}.worldbackup.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBackupNotice("已导出账号与设置备份文件，可在新版 HTML 或其他浏览器中一键恢复。");
  }, []);

  const handleImportAccountBackup = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const res = importAccountAndWorldBackupJson(text);
      if (!res.ok) {
        setAuthError(res.error ?? "备份恢复失败");
        return;
      }
      setCustomSims(loadCustomSims());
      setAuthError(null);
      setBackupNotice(
        `恢复成功：导入 ${res.importedAccounts} 个本地账号备份、${res.importedSettings} 份设置。账号备份不会恢复服务器登录状态，请使用邮箱和密码重新登录。`,
      );
    } catch {
      setAuthError("读取备份文件失败");
    }
  }, []);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [selectedSpace, setSelectedSpace] = useState<WorldSummary | null>(null);
  const [worldDetail, setWorldDetail] = useState<WorldDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [selectedObject, setSelectedObject] = useState<ScenePrimitiveSpec | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [enteredPreview, setEnteredPreview] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return Boolean(new URLSearchParams(window.location.search).get("item")?.trim());
  });

  const immersiveDialogRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const loadCatalogue = useCallback(async (signal?: AbortSignal) => {
    if (!apiEnabled) return;
    setApiState("loading");
    setApiErrorMessage(null);
    let lastError: unknown = null;
    // Retry once with a shorter per-request timeout so users are not stuck on the
    // "Connecting…" state for a long time during transient gateway hiccups.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const [worldsResult, creatorsResult] = await Promise.all([
          fetchPublicWorlds({ limit: 12 }, { signal, timeoutMs: 6000 }),
          fetchPublicCreators({ signal, timeoutMs: 6000 }).catch(() => DEMO_CREATORS),
        ]);
        setSpaces(worldsResult.data);
        setNextCursor(worldsResult.nextCursor);
        setCreators(creatorsResult.length > 0 ? creatorsResult : DEMO_CREATORS);
        setUsingCachedWorlds(false);
        setApiState("connected");
        writeCachedWorlds(worldsResult.data);
        return;
      } catch (error: unknown) {
        if (error instanceof Error && error.name === "AbortError") return;
        lastError = error;
        if (attempt === 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 700));
          if (signal?.aborted) return;
        }
      }
    }
    setApiState("error");
    setApiErrorMessage(
      lastError instanceof Error ? lastError.message : "Could not load live worlds from the API.",
    );
    const cached = readCachedWorlds();
    if (cached.length > 0) {
      setSpaces((prev) => (prev.length > 0 ? prev : cached));
      setUsingCachedWorlds(true);
    }
  }, []);

  useEffect(() => {
    if (!apiEnabled) return;
    const controller = new AbortController();
    void loadCatalogue(controller.signal);
    fetchCurrentUser({ signal: controller.signal })
        .then((user) => {
          setSessionUser(user);
          return fetchMyAvatar({ signal: controller.signal })
            .then((av) => setBoundVrmUrl(av?.vrmUrl ?? null))
            .catch(() => setBoundVrmUrl(null));
        })
        .catch(() => { setSessionUser(null); setBoundVrmUrl(null); });
    return () => controller.abort();
  }, [loadCatalogue]);

  const handleOpenCreator = async (creator: CreatorPublicSummary) => {
    setSelectedCreator(creator);
    if (!apiEnabled || creator.id.startsWith("demo-")) return;
    setCreatorLoading(true);
    try {
      const fresh = await fetchPublicCreator(creator.id);
      setSelectedCreator(fresh);
    } catch {
      // Keep summary card data on network fallback
    } finally {
      setCreatorLoading(false);
    }
  };

  const handleSignIn = async () => {
    if (authSubmitting) return;
    setAuthError(null);
    setAuthNotice(null);
    if (!apiEnabled) { setAuthError("账号服务尚未连接，请稍后再试。"); return; }
    if (!authIdentifier.trim() || !authPassword) { setAuthError("请输入邮箱和密码。"); return; }
    setAuthSubmitting(true);
    try {
      const user = await loginAccount(authIdentifier.trim(), authPassword);
      setSessionUser(user);
      setAuthPassword("");
      setAuthIdentifier("");
      setAuthModalOpen(false);
      fetchMyAvatar().then((av) => setBoundVrmUrl(av?.vrmUrl ?? null)).catch(() => setBoundVrmUrl(null));
    } catch (error: unknown) { setAuthError(error instanceof Error ? error.message : "登录失败，请重试"); }
    finally { setAuthSubmitting(false); }
  };

  const getPasswordChecks = (pw: string) => ({
    minLen: pw.length >= 10,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasDigit: /[0-9]/.test(pw),
    hasSpecial: /[^A-Za-z0-9\s]/.test(pw),
    maxBytes: new TextEncoder().encode(pw).length <= 72,
  });

  const handleRequestPasswordReset = async () => {
    if (authSubmitting) return;
    setAuthError(null);
    setAuthNotice(null);
    if (!apiEnabled) { setAuthError("账号服务尚未连接，请稍后再试。"); return; }
    const email = authIdentifier.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      setAuthError("请先在上方输入您的注册邮箱，再点击“忘记密码”。");
      return;
    }
    setAuthSubmitting(true);
    try {
      await requestPasswordReset(email);
      setAuthNotice(`若 ${email} 已注册，重置密码邮件已发送至该邮箱（请同时检查垃圾箱）。`);
    } catch (error: unknown) {
      setAuthError(error instanceof Error ? error.message : "发送重置邮件失败，请稍后重试");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRegister = async () => {
    if (authSubmitting) return;
    setAuthError(null);
    setAuthNotice(null);
    if (!apiEnabled) { setAuthError("账号服务尚未连接，请稍后再试。"); return; }
    if (authPassword !== authConfirmPassword) { setAuthError("两次输入的密码不一致"); return; }
    const checks = getPasswordChecks(authPassword);
    if (!checks.minLen || !checks.hasUpper || !checks.hasLower || !checks.hasDigit || !checks.hasSpecial) {
      setAuthError("密码至少需要 10 个字符，且必须包含大写字母、小写字母、数字和特殊字符");
      return;
    }
    if (!checks.maxBytes) { setAuthError("密码不能超过 72 个字节"); return; }
    if (authUsername.trim().length < 2 || authUsername.trim().length > 80) { setAuthError("昵称长度需要为 2–80 个字符"); return; }
    if (!authEmail.trim()) { setAuthError("请填写邮箱"); return; }
    setAuthSubmitting(true);
    try {
      const email = authEmail.trim().toLowerCase();
      const result = await registerAccount({ email, password: authPassword, displayName: authUsername.trim(), role: authRole === "creator" ? "creator" : "player" });
      setAuthPassword(""); setAuthConfirmPassword(""); setAuthEmail(""); setAuthUsername("");
      // Registration only creates the account; sign-in is possible after the email link is confirmed.
      setAuthIdentifier(email);
      setAuthMode("login");
      setAuthNotice(result.verificationRequired
        ? `若该邮箱尚未注册，验证邮件已发送至 ${email}（请同时检查垃圾箱）。如您已拥有账号，请直接登录或点击“忘记密码”重置。`
        : result.message);
    } catch (error: unknown) { setAuthError(error instanceof Error ? error.message : "注册失败，请重试"); }
    finally { setAuthSubmitting(false); }
  };

  const handleSignOut = async () => {
    try { if (apiEnabled) await logoutAccount(); } catch { /* Clear UI even if the server is unreachable. */ }
    setSessionUser(null);
    setShowAdminPanel(false);
    setAdminUsers([]);
    setBoundVrmUrl(null);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await fetchPublicWorlds({ cursor: nextCursor, limit: 12 });
      setSpaces((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of result.data) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setNextCursor(result.nextCursor);
    } catch {
      setApiErrorMessage("Failed to load additional worlds. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!enteredPreview) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    immersiveDialogRef.current?.focus();
    return () => {
      previousFocusRef.current?.focus();
    };
  }, [enteredPreview]);

  useEffect(() => {
    setSelectedObject(null);
    if (!selectedSpace) {
      setWorldDetail(null);
      setDetailState("idle");
      return;
    }

    if (!apiEnabled || selectedSpace.isDemo || selectedSpace.id.startsWith("demo-") || selectedSpace.id.startsWith("sim-")) {
      const customMatch = customSims.find((item) => item.id === selectedSpace.id);
      const demo = customMatch
        ? customSimToWorldDetail(customMatch)
        : (DEMO_WORLDS.find((item) => item.id === selectedSpace.id) ?? null);
      setWorldDetail(demo);
      setDetailState("idle");
      return;
    }

    const controller = new AbortController();
    setDetailState("loading");
    fetchWorldDetail(selectedSpace.id, { signal: controller.signal })
      .then((detail) => {
        setWorldDetail(detail);
        setDetailState("loaded");
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setDetailState("error");
      });

    return () => controller.abort();
  }, [selectedSpace]);

  const loadAdminUsers = useCallback(async () => {
    setAdminLoading(true); setAdminError(null);
    try { setAdminUsers(await fetchAdminUsers()); }
    catch (error: unknown) { setAdminError(error instanceof Error ? error.message : "无法加载用户列表"); }
    finally { setAdminLoading(false); }
  }, []);

  useEffect(() => {
    if (showAdminPanel && sessionUser?.role === "admin") void loadAdminUsers();
  }, [showAdminPanel, sessionUser?.role, loadAdminUsers]);

  const handleAdminUserChange = async (id: string, changes: { role?: "creator" | "player"; status?: "active" | "suspended" }) => {
    setAdminError(null);
    try { await updateAdminUser(id, changes); await loadAdminUsers(); }
    catch (error: unknown) { setAdminError(error instanceof Error ? error.message : "用户更新失败"); }
  };

  const handleAdminRevokeSessions = async (id: string) => {
    setAdminError(null);
    try { await revokeAdminUserSessions(id); await loadAdminUsers(); }
    catch (error: unknown) { setAdminError(error instanceof Error ? error.message : "Session 撤销失败"); }
  };

  const visibleCustomSims = useMemo(
    () =>
      customSims.filter((sim) =>
        isSceneVisibleToUser(sim, sessionUser?.id ?? null, sessionUser?.role ?? null),
      ),
    [customSims, sessionUser],
  );
  const allSpaces = useMemo(
    () => {
      const customSummaries = visibleCustomSims
        .filter((sim) => (!myScenesOnly || sim.createdByUserId === sessionUser?.id))
        .map(customSimToWorldSummary);
      return myScenesOnly ? customSummaries : [...customSummaries, ...spaces];
    },
    [visibleCustomSims, spaces, myScenesOnly, sessionUser],
  );
  const ownsAnyLand = useMemo(
    () => Boolean(sessionUser?.id && customSims.some((s) => s.createdByUserId === sessionUser.id)),
    [customSims, sessionUser],
  );
  const isCreatorOrAdmin = Boolean(
    sessionUser && (sessionUser.role === "creator" || isAdminRoleString(sessionUser.role) || ownsAnyLand),
  );
  const handleGoHome = useCallback(() => {
    setEnteredPreview(false);
    setSelectedSpace(null);
    setPreviewExpanded(false);
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
  }, []);

  const initialRouteResolvedRef = useRef(false);
  useEffect(() => {
    if (initialRouteResolvedRef.current) return;
    const urlRegion =
      typeof window !== "undefined"
        ? (new URLSearchParams(window.location.search).get("region") ?? "").trim().toLowerCase()
        : "";
    const targetSlug = readSpaceSlugFromLocation() || urlRegion;
    if (!targetSlug) {
      initialRouteResolvedRef.current = true;
      return;
    }
    const candidates = [...allSpaces, ...DEMO_WORLDS];
    const matched = candidates.find(
      (space) =>
        slugifySpaceName(space.title, space.id).toLowerCase() === targetSlug ||
        space.id.toLowerCase() === targetSlug ||
        space.title.trim().toLowerCase() === targetSlug,
    );
    if (matched) {
      initialRouteResolvedRef.current = true;
      setSelectedSpace(matched);
      setEnteredPreview(true);
    }
  }, [allSpaces]);

  // Lock underlying page scroll while a full-screen world view or fallback overlay is active.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (enteredPreview && selectedSpace) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [enteredPreview, selectedSpace]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (selectedSpace) {
      const slug = slugifySpaceName(selectedSpace.title, selectedSpace.id);
      const nextPath = `/s/${encodeURIComponent(slug)}`;
      if (window.location.pathname !== nextPath) {
        // Preserve ?region=&x=&y=&z=&yaw= query parameters when normalizing the space URL.
        window.history.replaceState({ spaceId: selectedSpace.id }, "", `${nextPath}${window.location.search}`);
      }
      document.title = `${selectedSpace.title} — InRealm`;
    } else {
      document.title = "InRealm — 3D Virtual World & Showroom Viewer";
      if (window.location.pathname !== "/" && initialRouteResolvedRef.current) {
        window.history.replaceState({}, "", "/");
      }
    }
  }, [selectedSpace]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      const slug = readSpaceSlugFromLocation();
      if (!slug) {
        setEnteredPreview(false);
        setSelectedSpace(null);
        return;
      }
      const candidates = [...allSpaces, ...DEMO_WORLDS];
      const matched = candidates.find(
        (space) =>
          slugifySpaceName(space.title, space.id).toLowerCase() === slug ||
          space.id.toLowerCase() === slug,
      );
      if (matched) {
        setSelectedSpace(matched);
        setEnteredPreview(true);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [allSpaces]);
  const filteredSpaces = useMemo(
    () => filterWorlds(allSpaces, query, category),
    [allSpaces, query, category],
  );
  const activeCustomSim = useMemo(
    () => (selectedSpace ? customSims.find((s) => s.id === selectedSpace.id) ?? null : null),
    [selectedSpace, customSims],
  );

  const creatorWorlds = useMemo(() => {
    if (!selectedCreator) return [];
    return spaces.filter((space) => space.creatorId === selectedCreator.id);
  }, [selectedCreator, spaces]);

  const activeManifest = worldDetail?.sceneManifest ?? DEFAULT_DEMO_SCENE;
  const activeIsDemo = Boolean(
    selectedSpace?.isDemo || selectedSpace?.id.startsWith("demo-") || !worldDetail?.sceneManifest,
  );

  const immersiveActive = Boolean(enteredPreview && selectedSpace);
  const offlineCatalogue = usingCachedWorlds || (apiState === "error" && allSpaces.length > 0);

  return (
    <main className={immersiveActive ? "shell shell-immersive" : "shell"}>
      {!immersiveActive && (
        <>
      <header className="topbar">
        <a className="brand" href="/" aria-label="InRealm home">
          <InRealmLogo size={28} tone="dark" />
        </a>
        <nav aria-label={t("Main navigation")}>
          <a href="#discover">{t("Discover")}</a>
          <a href="#sellers">{t("SL Sellers")}</a>
          <a href="#creators">{t("Creators")}</a>
          <a href="#about">{t("About")}</a>
          {sessionUser?.role === "admin" && <button type="button" className="filter" onClick={() => setShowAdminPanel((value) => !value)} aria-pressed={showAdminPanel}>{t("Admin Console")}</button>}
          <button
            type="button"
            className="primary"
            style={{ padding: "6px 14px", fontSize: 13, borderRadius: 999 }}
            onClick={() => {
              const target =
                spaces.find((w) => w.id === "demo-sandbox-1024") ??
                selectedSpace ??
                spaces[0] ??
                DEMO_WORLDS[0];
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(true);
                setEnteredPreview(true);
              }
            }}
          >
            {t("✨ Create")}
          </button>
        </nav>
        <button
          type="button"
          onClick={() => setUploadModalOpen(true)}
          style={{
            padding: "7px 12px",
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#09090b",
            color: "#ffffff",
            fontWeight: 600,
            fontSize: 12,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          {language === "en" ? "+ Upload Exhibit" : "+ 上传展品"}
        </button>
        <button
          type="button"
          className="filter"
          onClick={() => {
            backupModalReturnFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setBackupNotice(null);
            setBackupModalOpen(true);
          }}
        >
          {t("Account Backup")}
        </button>
        <select
          className="filter language-select"
          aria-label={t("Interface language")}
          value={language}
          onChange={(event) => { const next = event.target.value as AppLanguage; setCurrentAppLanguage(next); setLanguage(next); }}
        >
          <option value="zh-CN">简体中文</option>
          <option value="en">English</option>
        </select>
        {sessionUser ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="muted">
              {sessionUser.displayName} · {sessionUser.role === "admin" ? t("Admin") : sessionUser.role === "creator" ? t("Creators") : t("Explorer")}
            </span>
            <button type="button" className="connect" onClick={handleSignOut}>
              {t("Log out")}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="filter"
              onClick={() => {
                setAuthError(null);
                setAuthNotice(null);
                setAuthMode("login");
                setAuthModalOpen(true);
              }}
            >
              {t("登录")}
            </button>
            <button
              type="button"
              className="connect"
              onClick={() => {
                setAuthError(null);
                setAuthNotice(null);
                setAuthMode("register");
                setAuthModalOpen(true);
              }}
            >
              {t("注册")}
            </button>
          </div>
        )}
      </header>

      <section className="ir-hero" aria-labelledby="ir-hero-title">
        <div className="ir-hero-pill">
          <span className="ir-hero-dot" aria-hidden="true" />
          {t("Second Life 卖家 3D 品牌展厅开放入驻 · 网页 4 秒直达试穿与实景看货")}
        </div>
        <h1 id="ir-hero-title" className="ir-hero-title">
          {t("打开网页，直接走进 Second Life 卖家的 3D 品牌展厅")}
        </h1>
        <p className="ir-hero-subtitle">
          {t("免下载客户端，手机 / 电脑浏览器 360° 逛花草树木、房子建筑、皮肤与服饰；原生兼容 Roth/Ruth 骨骼与零脚本门窗、微风、四季换色交互。")}
        </p>
        <div className="ir-hero-actions">
          <button
            type="button"
            className="primary ir-hero-cta"
            onClick={() => {
              const target =
                allSpaces.find((w) => w.id === "demo-anna-island") ??
                allSpaces[0] ??
                DEMO_WORLDS[0];
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(false);
                setEnteredPreview(true);
              }
            }}
          >
            {t("立即逛 3D 展厅 · 免安装 →")}
          </button>
          <a className="filter ir-hero-secondary" href="#sellers">
            {t("查看 Second Life 卖家展厅")}
          </a>
        </div>
        <div className="ir-hero-metrics" aria-label={t("平台概览数据")}>
          <div className={offlineCatalogue ? "ir-metric-card is-offline" : "ir-metric-card"}>
            <span className="ir-metric-value">1,280+</span>
            <span className="ir-metric-label">{t("活跃探索者")}</span>
            {offlineCatalogue && <span className="ir-metric-offline">{t("离线缓存")}</span>}
          </div>
          <div className={offlineCatalogue ? "ir-metric-card is-offline" : "ir-metric-card"}>
            <span className="ir-metric-value">{Math.max(allSpaces.length, DEMO_WORLDS.length)}</span>
            <span className="ir-metric-label">{t("可直达 3D 世界")}</span>
            {offlineCatalogue && <span className="ir-metric-offline">{t("离线缓存")}</span>}
          </div>
          <div className={offlineCatalogue ? "ir-metric-card is-offline" : "ir-metric-card"}>
            <span className="ir-metric-value">4s</span>
            <span className="ir-metric-label">{t("平均进入耗时")}</span>
            {offlineCatalogue && <span className="ir-metric-offline">{t("离线缓存")}</span>}
          </div>
        </div>
      </section>

      {showAdminPanel && sessionUser?.role === "admin" && (
        <section className="discover" aria-labelledby="admin-panel-title">
          <div className="section-heading">
            <div><p className="eyebrow">{t("INREALM PLATFORM")}</p><h2 id="admin-panel-title">{t("用户管理")}</h2></div>
            <button type="button" className="filter" onClick={() => void loadAdminUsers()} disabled={adminLoading}>{t("刷新")}</button>
          </div>
          {adminError && <div className="api-notice" role="alert">{adminError}</div>}
          {adminLoading ? <p className="muted">{t("正在加载用户…")}</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                <thead><tr><th style={{ padding: 10 }}>{t("用户")}</th><th style={{ padding: 10 }}>{t("角色")}</th><th style={{ padding: 10 }}>{t("状态")}</th><th style={{ padding: 10 }}>{t("试用 / 付费到期")}</th><th style={{ padding: 10 }}>{t("操作")}</th></tr></thead>
                <tbody>{adminUsers.map((user) => (
                  <tr key={user.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                    <td style={{ padding: 10 }}><strong>{user.displayName}</strong><br/><span className="muted">{user.email}</span></td>
                    <td style={{ padding: 10 }}>{user.accountRole} {user.accountRole === "creator" && <span className="muted">({user.effectiveRole})</span>}</td>
                    <td style={{ padding: 10 }}>{user.accountStatus}</td>
                    <td style={{ padding: 10 }}>{user.paidUntil ? new Date(user.paidUntil).toLocaleDateString() : user.trialEndsAt ? new Date(user.trialEndsAt).toLocaleDateString() : "—"}</td>
                    <td style={{ padding: 10 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {user.accountRole !== "admin" && <button type="button" className="filter" onClick={() => void handleAdminUserChange(user.id,{role:user.accountRole === "creator" ? "player" : "creator"})}>{user.accountRole === "creator" ? "设为 Player" : "设为 Creator"}</button>}
                        <button type="button" className="filter" disabled={user.accountRole === "admin" && user.accountStatus === "active"} onClick={() => void handleAdminUserChange(user.id,{status:user.accountStatus === "active" ? "suspended" : "active"})}>{user.accountStatus === "active" ? "冻结" : "解冻"}</button>
                        <button type="button" className="filter" onClick={() => void handleAdminRevokeSessions(user.id)}>撤销会话</button>
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              {adminUsers.length === 0 && <p className="muted">暂时没有用户。</p>}
            </div>
          )}
        </section>
      )}

      <section className="discover" id="discover" aria-busy={apiState === "loading"}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t("THE UNIVERSE")}</p>
            <h2>{t("Places to explore")}</h2>
          </div>
          <span className="muted">
            {apiState === "connected"
              ? t("Live world catalogue")
              : apiState === "loading"
                ? t("Connecting to WORLD API…")
                : apiState === "error"
                  ? allSpaces.length > 0
                    ? t("离线缓存")
                    : t("API unavailable")
                  : t("Local preview catalogue")}
          </span>
        </div>

        <div className="discovery-tools">
          <label className="search-label" htmlFor="space-search">
            {t("Search spaces")}
          </label>
          <input
            id="space-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search by name, tag, or description")}
          />
          <div className="filters" aria-label={t("Filter by category")}>
            {WORLD_CATEGORIES.map((item) => (
              <button
                type="button"
                key={item}
                className={category === item ? "filter active" : "filter"}
                onClick={() => setCategory(item)}
                aria-pressed={category === item}
              >
                {t(item)}
              </button>
            ))}
            {isCreatorOrAdmin && (
              <>
                <button
                  type="button"
                  className={myScenesOnly ? "filter active" : "filter"}
                  onClick={() => setMyScenesOnly((v) => !v)}
                  aria-pressed={myScenesOnly}
                >
                  {t("My Scenes")}
                </button>
                <button
                  type="button"
                  className="primary"
                  style={{ padding: "7px 14px", fontSize: 12 }}
                  onClick={() => setCreateSceneOpen(true)}
                >
                  + {t("Create New Scene")}
                </button>
              </>
            )}
          </div>
        </div>

        {apiState === "error" && (
          <div className="api-notice" role="alert">
            <span>
              {allSpaces.length > 0
                ? t("Showing cached worlds; live directory status is temporarily unavailable.")
                : apiErrorMessage ?? t("Could not load live worlds.")}
            </span>
            <button type="button" className="filter" onClick={() => void loadCatalogue()}>
              {t("Retry")}
            </button>
          </div>
        )}

        <p className="muted" role="status">
          {language === "zh-CN" ? `显示 ${filteredSpaces.length} 个世界` : `${filteredSpaces.length} ${filteredSpaces.length === 1 ? "world" : "worlds"} shown`}
        </p>

        <div className="space-grid" aria-live="polite">
          {filteredSpaces.map((space, index) => {
            const fallbackCover = buildFallbackWorldCover(space, index);
            const hasRealThumb = Boolean(capturedThumbs[space.id] || (space.thumbnailUrl && !failedThumbIds[space.id]));
            const thumbSrc = failedThumbIds[space.id]
              ? fallbackCover
              : (capturedThumbs[space.id] ?? space.thumbnailUrl ?? fallbackCover);
            const slug = slugifySpaceName(space.title, space.id);
            const matchedSim = customSims.find((s) => s.id === space.id);
            const canManage = Boolean(
              matchedSim &&
                canManageScene(matchedSim, sessionUser?.id ?? null, sessionUser?.role ?? null),
            );
            const isDraft = Boolean(
              matchedSim && resolveEffectivePublishStatus(matchedSim) === "draft",
            );
            const trialDaysLeft = matchedSim ? getTrialRemainingDays(matchedSim) : null;
            return (
              <article className="space-card" key={space.id}>
                <a
                  className="space-card-link"
                  href={`/s/${encodeURIComponent(slug)}`}
                  onClick={(event) => {
                    event.preventDefault();
                    setSelectedSpace(space);
                    setEnterCreatorMode(false);
                    setEnteredPreview(true);
                  }}
                  aria-label={
                    language === "zh-CN"
                      ? `进入 ${space.title} 3D 世界`
                      : `Enter ${space.title} 3D world`
                  }
                >
                  <div className="card-art">
                    <div className="card-thumb-wrap">
                      {thumbSrc && !thumbLoadedIds[space.id] && (
                        <div className="card-thumb-skeleton" aria-hidden="true" />
                      )}
                      <img
                        className="card-thumb"
                        src={thumbSrc}
                        alt={`${space.title} 3D 场景封面`}
                        loading="lazy"
                        onLoad={() =>
                          setThumbLoadedIds((prev) =>
                            prev[space.id] ? prev : { ...prev, [space.id]: true },
                          )
                        }
                        onError={() => {
                          if (!failedThumbIds[space.id]) {
                            setFailedThumbIds((prev) => ({ ...prev, [space.id]: true }));
                          }
                        }}
                      />
                      <span className="card-thumb-veil" aria-hidden="true" />
                    </div>
                    <span className="card-shot-badge">
                      {t(
                        capturedThumbs[space.id]
                          ? "📸 实景截图"
                          : hasRealThumb
                            ? "📸 3D 预览"
                            : "示意封面",
                      )}
                    </span>
                  </div>
                  <div className="card-meta">
                    <div>
                      <h3>{space.title}</h3>
                      <p>{t(space.category ?? "Community")}</p>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                      <span className="coming">
                        {matchedSim && isDraft
                          ? t("草稿 · 仅自己可见")
                          : t(space.isDemo ? "官方世界" : "社区空间")}
                      </span>
                      {offlineCatalogue && <span className="card-offline-badge">{t("离线缓存")}</span>}
                    </div>
                  </div>
                  <p className="card-description">{space.description ? t(space.description) : ""}</p>
                </a>
                {matchedSim && canManage && (
                  <div
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 8, padding: "0 18px", flexWrap: "wrap" }}
                  >
                    {trialDaysLeft !== null && (
                      <span style={{ fontSize: 11, color: trialDaysLeft <= 3 ? "#fca5a5" : "#fbbf24" }}>
                        {language === "zh-CN" ? `试用剩余 ${Math.max(0, trialDaysLeft)} 天` : `${Math.max(0, trialDaysLeft)}d trial left`}
                      </span>
                    )}
                    <button
                      type="button"
                      className="filter"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                      onClick={() => setEditingTerrainSim(matchedSim)}
                    >
                      {t("编辑土地")}
                    </button>
                    <button
                      type="button"
                      className={isDraft ? "primary" : "filter"}
                      style={{ padding: "4px 10px", fontSize: 11 }}
                      onClick={() => {
                        setCustomSims(
                          updateCustomSimPublishStatus(matchedSim.id, isDraft ? "published" : "draft"),
                        );
                      }}
                    >
                      {t(isDraft ? "发布上线" : "下架回草稿")}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
          {apiState !== "loading" && filteredSpaces.length === 0 && (
            <p className="empty-state">{t("No public worlds match this search yet.")}</p>
          )}
        </div>

        {nextCursor && (
          <div className="load-more-row">
            <button
              type="button"
              className="filter"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? t("Loading more worlds…") : t("Load more worlds")}
            </button>
          </div>
        )}
      </section>

      {selectedSpace && !enteredPreview && (
        <section
          className="world-detail"
          aria-labelledby="world-detail-title"
          aria-busy={detailState === "loading"}
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t("INREALM / WORLD DETAIL")}</p>
              <h2 id="world-detail-title">{selectedSpace.title}</h2>
            </div>
            <div className="detail-actions">
              <button type="button" className="filter" onClick={() => setPreviewExpanded(false)}>
                {t("Reset preview")}
              </button>
              <button type="button" className="filter" onClick={() => setSelectedSpace(null)}>
                {t("Close detail ×")}
              </button>
            </div>
          </div>

          <div className="world-detail-layout">
            <div
              className={
                previewExpanded ? "world-detail-preview is-expanded" : "world-detail-preview"
              }
            >
              <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>{t("正在加载 3D 预览…")}</div>}>
              <ViewerRuntime
                worldId={selectedSpace.id}
                title={selectedSpace.title}
                isDemo={activeIsDemo}
                manifest={activeManifest}
                budget={worldDetail?.performanceBudget}
                allowFirstPerson={false}
                showHud
                sessionUserId={sessionUser?.id ?? null}
                sessionRole={sessionUser?.role ?? null}
                scenePreset={activeCustomSim?.scenePreset}
                onSelectObject={setSelectedObject}
              />
              </Suspense>
            </div>

            <div className="world-detail-copy">
              <p>{t(worldDetail?.description ?? selectedSpace.description ?? "No description provided.")}</p>
              <div className="preview-controls">
                <button
                  type="button"
                  className="filter"
                  onClick={() => setPreviewExpanded((expanded) => !expanded)}
                  aria-pressed={previewExpanded}
                >
                  {t(previewExpanded ? "Compact preview" : "Expand preview")}
                </button>
              </div>
              <dl>
                <div>
                  <dt>{t("Status")}</dt>
                  <dd>{worldDetail?.status ?? selectedSpace.status}</dd>
                </div>
                <div>
                  <dt>{t("Visibility")}</dt>
                  <dd>{worldDetail?.visibility ?? selectedSpace.visibility}</dd>
                </div>
                <div>
                  <dt>{t("Creator")}</dt>
                  <dd>
                    {worldDetail?.creator?.displayName ??
                      worldDetail?.creatorId ??
                      t("Creator profile unavailable")}
                  </dd>
                </div>
                {selectedObject && (
                  <div>
                    <dt>{t("Selected Object")}</dt>
                    <dd>
                      {selectedObject.label ?? selectedObject.id} ({selectedObject.type})
                    </dd>
                  </div>
                )}
              </dl>
              {detailState === "loading" && <p role="status">{t("Loading world details…")}</p>}
              {detailState === "error" && (
                <p role="status">
                  {t("Could not retrieve additional world details. Showing catalogue metadata.")}
                </p>
              )}
              {detailState === "loaded" && <p role="status">{t("World details loaded from WORLD API.")}</p>}
              {activeIsDemo && (
                <p className="muted">
                  {t("This is a local preview scene. Configure VITE_API_BASE_URL to connect live worlds.")}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <SlSellersSection
        onEnterShowroom={(worldId) => {
          const target =
            allSpaces.find((w) => w.id === worldId) ??
            DEMO_WORLDS.find((w) => w.id === worldId) ??
            DEMO_WORLDS[0];
          if (target) {
            setSelectedSpace(target);
            setEnterCreatorMode(false);
            setEnteredPreview(true);
          }
        }}
        onTryCreatorSandbox={(worldId) => {
          const target =
            allSpaces.find((w) => w.id === worldId) ??
            DEMO_WORLDS.find((w) => w.id === worldId) ??
            DEMO_WORLDS[0];
          if (target) {
            setSelectedSpace(target);
            setEnterCreatorMode(true);
            setEnteredPreview(true);
          }
        }}
      />

      <section className="creator-section" id="creators">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t("THE PEOPLE BEHIND THE WORLDS")}</p>
            <h2>{t("Meet the creators")}</h2>
          </div>
          <span className="muted">
            {apiState === "connected" ? t("Live creator directory") : t("Featured studio partners")}
          </span>
        </div>
        <div className="creator-grid">
          {creators.map((creator) => (
            <button
              type="button"
              className="creator-card creator-card-button"
              key={creator.id}
              onClick={() => void handleOpenCreator(creator)}
              aria-label={language === "zh-CN" ? `查看 ${creator.displayName} 的主页` : `View profile for ${creator.displayName}`}
            >
              <div className="creator-avatar" aria-hidden="true">
                {getInitials(creator.displayName)}
              </div>
              <div>
                <h3>{creator.displayName}</h3>
                <p>@{creator.handle}</p>
                <span>{creator.bio ?? t("InRealm Creator")}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="creator-cta" id="creator-studio">
        <div>
          <p className="eyebrow">{t("MAKE SOMETHING THAT LASTS")}</p>
          <h2>{t("Your world starts here.")}</h2>
          <p>
            {t("Publish 3D scenes, upload GLB assets via signed URLs, and manage your catalog in the WORLD platform backend.")}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const target =
                spaces.find((w) => w.id === "demo-sandbox-1024") ??
                selectedSpace ??
                spaces[0] ??
                DEMO_WORLDS[0];
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(true);
                setEnteredPreview(true);
              }
            }}
          >
            {t("✨ 进入创造模式")} <span>→</span>
          </button>
          <a className="filter" href="#discover">
            {t("Browse Live Worlds")} <span>↗</span>
          </a>
        </div>
      </section>

      <footer id="about">
        <span className="brand">
          InRealm<span>.</span>
        </span>
        <span>{t("Built for imagination.")}</span>
      </footer>
        </>
      )}

      {enteredPreview && selectedSpace && activeCustomSim && !isSceneVisibleToUser(activeCustomSim, sessionUser?.id ?? null, sessionUser?.role ?? null) ? (
        <section
          className="immersive-preview"
          role="dialog"
          aria-modal="true"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            padding: 32,
            background: "#090a14",
            color: "#f8fafc",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 40 }} aria-hidden="true">🚧</div>
          <h2 style={{ margin: 0, fontSize: 22 }}>{t("该场景正在布展中，暂未对外发布")}</h2>
          <p style={{ margin: 0, fontSize: 14, color: "#94a3b8", maxWidth: 420 }}>
            {t("当前页面处于草稿状态，仅场景创建者本人与管理员可进入布展。")}
          </p>
          <button type="button" className="primary" onClick={handleGoHome}>
            {t("返回大厅")}
          </button>
        </section>
      ) : enteredPreview && selectedSpace && (
        <section
          ref={immersiveDialogRef}
          tabIndex={-1}
          className="immersive-preview"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedSpace.title} interactive viewer`}
        >
          <div className="immersive-canvas">
            <ImmersiveFallbackBoundary onBack={handleGoHome}>
            <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>{t("正在加载 3D 引擎…")}</div>}>
            <ViewerRuntime
              key={selectedSpace.id}
              worldId={selectedSpace.id}
              title={selectedSpace.title}
              isDemo={activeIsDemo}
              manifest={activeManifest}
              budget={worldDetail?.performanceBudget}
              allowFirstPerson
              showHud
              defaultVrmUrl={boundVrmUrl ?? undefined}
              sessionUserId={sessionUser?.id ?? null}
              sessionRole={sessionUser?.role ?? null}
              exhibitModelUrl={activeExhibit?.modelUrl ?? null}
              exhibitCategory={activeExhibit?.category ?? "other"}
              exhibitSceneJsonUrl={activeExhibit?.sceneJsonUrl ?? null}
              onOpenLocalPipeline={() => setUploadModalOpen(true)}
              initialSpaceTier={
                activeCustomSim
                  ? activeCustomSim.spaceTier
                  : selectedSpace.id === "demo-anna-island"
                    ? "anna"
                    : selectedSpace.id === "demo-sandbox-1024"
                      ? "sandbox"
                      : undefined
              }
              initialTerrainPreset={activeCustomSim?.terrainPreset}
              scenePreset={activeCustomSim?.scenePreset}
              initialCreatorMode={
                enterCreatorMode ||
                Boolean(
                  activeCustomSim &&
                    canManageScene(activeCustomSim, sessionUser?.id ?? null, sessionUser?.role ?? null),
                )
              }
              onCaptureWorldScreenshot={handleCaptureWorldScreenshot}
              onSelectObject={setSelectedObject}
              onGoHome={handleGoHome}
            />
            </Suspense>
            </ImmersiveFallbackBoundary>
          </div>
        </section>
      )}

      {selectedCreator && (
        <div
          className="auth-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedCreator.displayName} creator profile`}
          onClick={() => setSelectedCreator(null)}
        >
          <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div className="creator-avatar" aria-hidden="true">
                  {getInitials(selectedCreator.displayName)}
                </div>
                <div>
                  <h3 style={{ margin: 0 }}>{selectedCreator.displayName}</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    @{selectedCreator.handle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="filter"
                onClick={() => setSelectedCreator(null)}
                aria-label={t("Close creator profile")}
              >
                ×
              </button>
            </div>
            <p style={{ margin: "14px 0" }}>
              {selectedCreator.bio ?? t("Spatial creator building interactive Web3D worlds.")}
            </p>
            {creatorLoading && <p className="muted">{t("Refreshing creator profile…")}</p>}
            <div>
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                {t("PUBLIC WORLDS")} ({creatorWorlds.length})
              </p>
              {creatorWorlds.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  {t("No public worlds loaded for this creator yet.")}
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {creatorWorlds.map((world) => (
                    <button
                      key={world.id}
                      type="button"
                      className="filter"
                      style={{ textAlign: "left", justifyContent: "space-between", display: "flex" }}
                      onClick={() => {
                        setSelectedSpace(world);
                        setSelectedCreator(null);
                      }}
                    >
                      <span>{world.title}</span>
                      <span className="muted">{t("Open →")}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {authModalOpen && (
        <div
          className="auth-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={() => setAuthModalOpen(false)}
        >
          <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 id="auth-modal-title" style={{ margin: 0 }}>
                {t(authMode === "login" ? "登录 InRealm" : "注册 InRealm 账号")}
              </h3>
              <button
                type="button"
                className="filter"
                onClick={() => setAuthModalOpen(false)}
                aria-label={t("关闭登录弹窗")}
                style={{ minWidth: 32, minHeight: 32, padding: "4px 10px" }}
              >
                ×
              </button>
            </div>

            <div style={{ display: "flex", gap: 6, marginTop: 12, marginBottom: 12 }}>
              <button
                type="button"
                className={authMode === "login" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                onClick={() => {
                  setAuthError(null);
                  setAuthNotice(null);
                  setAuthMode("login");
                }}
              >
                {t("登录")}
              </button>
              <button
                type="button"
                className={authMode === "register" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                onClick={() => {
                  setAuthError(null);
                  setAuthNotice(null);
                  setAuthMode("register");
                }}
              >
                {t("注册新账号")}
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (authMode === "login") void handleSignIn();
                else void handleRegister();
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {authMode === "register" ? (
                  <>
                    <div>
                      <input
                        type="text"
                        className="auth-input"
                        style={{ width: "100%" }}
                        value={authUsername}
                        onChange={(e) => {
                          setAuthUsername(e.target.value);
                          if (authError) setAuthError(null);
                        }}
                        placeholder={t("昵称（2–80 个字符）")}
                        aria-label={t("昵称")}
                        autoComplete="nickname"
                        required
                        minLength={2}
                        maxLength={80}
                      />
                    </div>
                    <input
                      type="email"
                      className="auth-input"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder={t("邮箱")}
                      aria-label={t("邮箱")}
                      autoComplete="email"
                      required
                    />
                  </>
                ) : (
                  <input
                    type="email"
                    className="auth-input"
                    value={authIdentifier}
                    onChange={(e) => setAuthIdentifier(e.target.value)}
                    placeholder={t("邮箱")}
                    aria-label={t("邮箱")}
                    autoComplete="email"
                    required
                  />
                )}

                <input
                  type="password"
                  className="auth-input"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={authMode === "register" ? t("密码（≥10位，含大小写/数字/特殊字符）") : t("密码")}
                  aria-label={t("密码")}
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                  minLength={authMode === "register" ? 10 : undefined}
                  maxLength={72}
                />

                {authMode === "login" && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -4 }}>
                    <button
                      type="button"
                      onClick={() => void handleRequestPasswordReset()}
                      disabled={authSubmitting}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        fontSize: 12,
                        color: "#93c5fd",
                        cursor: "pointer",
                        textDecoration: "underline",
                      }}
                    >
                      {t("忘记密码？发送重置邮件")}
                    </button>
                  </div>
                )}

                {authMode === "register" && (
                  <>
                    {(() => {
                      const checks = getPasswordChecks(authPassword);
                      const items = [
                        { ok: checks.minLen, label: "≥10位" },
                        { ok: checks.hasUpper, label: "大写" },
                        { ok: checks.hasLower, label: "小写" },
                        { ok: checks.hasDigit, label: "数字" },
                        { ok: checks.hasSpecial, label: "特殊字符" },
                      ];
                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", fontSize: 11, marginTop: -4 }}>
                          {items.map((item) => (
                            <span key={item.label} style={{ color: item.ok ? "#86efac" : "rgba(148, 163, 184, 0.85)" }}>
                              {item.ok ? "✓" : "○"} {item.label}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                    <input
                      type="password"
                      className="auth-input"
                      value={authConfirmPassword}
                      onChange={(e) => setAuthConfirmPassword(e.target.value)}
                      placeholder={t("确认密码")}
                      aria-label={t("确认密码")}
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={72}
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={authRole === "creator" ? "filter active" : "filter"}
                        style={{ flex: 1, fontSize: 12 }}
                        aria-pressed={authRole === "creator"}
                        onClick={() => setAuthRole("creator")}
                      >
                        {t("✨ 创作者身份")}
                      </button>
                      <button
                        type="button"
                        className={authRole === "member" ? "filter active" : "filter"}
                        style={{ flex: 1, fontSize: 12 }}
                        aria-pressed={authRole === "member"}
                        onClick={() => setAuthRole("member")}
                      >
                        {t("🧭 普通探索者")}
                      </button>
                    </div>
                  </>
                )}
              </div>

              {authError && (
                <p role="alert" style={{ color: "#fca5a5", fontSize: 12, margin: "10px 0 0" }}>
                  {authError}
                </p>
              )}
              {authNotice && (
                <p role="status" style={{ color: "#86efac", fontSize: 12, margin: "10px 0 0" }}>
                  {authNotice}
                </p>
              )}

              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button
                  type="submit"
                  className="primary"
                  style={{ flex: 1 }}
                  disabled={authSubmitting}
                >
                  {authSubmitting ? t("正在处理…") : t(authMode === "login" ? "立即登录" : "注册并发送验证邮件") }
                </button>
                <button type="button" className="filter" onClick={() => setAuthModalOpen(false)}>
                  {t("取消")}
                </button>
              </div>
            </form>

            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: "1px solid rgba(148, 163, 184, 0.22)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, color: "rgba(226, 232, 240, 0.78)", lineHeight: 1.45 }}>
                {t("账号备份包含本地偏好设置与场景草稿，不包含密码或登录会话；恢复后请使用邮箱和密码重新登录。未登录时也可随时导出或恢复。")}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="filter"
                  style={{ flex: 1, fontSize: 12 }}
                  onClick={handleExportAccountBackup}
                >
                  {t("📤 导出账号备份")}
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ flex: 1, fontSize: 12 }}
                  onClick={() => backupInputRef.current?.click()}
                >
                  {t("📥 恢复账号备份")}
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json,.worldbackup.json"
                  aria-label={t("选择账号备份文件")}
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImportAccountBackup(file);
                    e.target.value = "";
                  }}
                />
              </div>
              {backupNotice && (
                <p style={{ color: "#86efac", fontSize: 11, margin: 0 }}>{backupNotice}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {backupModalOpen && (
        <div
          className="auth-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-modal-title"
          onClick={() => setBackupModalOpen(false)}
        >
          <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 id="backup-modal-title" style={{ margin: 0 }}>{t("账号备份")}</h3>
              <button
                type="button"
                className="filter"
                onClick={() => setBackupModalOpen(false)}
                aria-label={t("关闭备份弹窗")}
                style={{ minWidth: 32, minHeight: 32, padding: "4px 10px" }}
              >
                ×
              </button>
            </div>
            <p className="muted" style={{ lineHeight: 1.6, margin: "12px 0" }}>
              {t("未登录也可导出或恢复本地偏好与场景草稿。备份不包含密码或登录会话；恢复后请使用邮箱和密码重新登录。")}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="filter" style={{ flex: 1, fontSize: 12 }} onClick={handleExportAccountBackup}>
                {t("📤 导出账号备份")}
              </button>
              <button type="button" className="filter" style={{ flex: 1, fontSize: 12 }} onClick={() => backupInputRef.current?.click()}>
                {t("📥 恢复账号备份")}
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,.worldbackup.json"
                aria-label={t("选择账号备份文件")}
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportAccountBackup(file);
                  e.target.value = "";
                }}
              />
            </div>
            {backupNotice && <p style={{ color: "#86efac", fontSize: 11, margin: "10px 0 0" }}>{backupNotice}</p>}
          </div>
        </div>
      )}

      <CreateSceneModal
        open={createSceneOpen}
        onClose={() => setCreateSceneOpen(false)}
        onCreated={(record) => {
          setCustomSims(loadCustomSims());
          setSelectedSpace(customSimToWorldSummary(record));
          setEnterCreatorMode(true);
          setEnteredPreview(true);
        }}
        currentUserId={sessionUser?.id ?? "creator-local"}
        currentUserName={sessionUser?.displayName ?? "Creator"}
        isAdmin={isAdminRoleString(sessionUser?.role ?? null)}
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
        />
      )}
          {uploadModalOpen && (
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              style={{
                position: "fixed",
                inset: 0,
                zIndex: "var(--z-modal)" as unknown as number,
                display: "grid",
                placeItems: "center",
                background: "rgba(5, 8, 16, 0.72)",
                color: "#e2e8f0",
                fontSize: 13,
              }}
            >
              <div style={{ padding: "18px 24px", borderRadius: 14, border: "1px solid rgba(124,108,255,0.4)", background: "rgba(19,22,41,0.96)" }}>
                {t("正在打开上传展品面板…")}
              </div>
            </div>
          }
        >
          <UploadModal
            open={uploadModalOpen}
            onClose={() => setUploadModalOpen(false)}
            onOpenInMainViewer={(exhibit) => {
              setActiveExhibit(exhibit);
              if (!selectedSpace && spaces[0]) {
                setSelectedSpace(spaces[0]);
              }
              setEnteredPreview(true);
            }}
          />
        </Suspense>
      )}
    </main>
  );
}
