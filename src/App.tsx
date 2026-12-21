import { Component, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { ViewerRuntime } from "./viewer/ViewerRuntime";
import { InRealmLogo } from "./components/InRealmLogo";
import { loadAppLanguage, saveAppLanguage, setCurrentAppLanguage, translate, type AppLanguage } from "./i18n";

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
      return (
        <div style={{ padding: 28, color: "#f8fafc", textAlign: "center", display: "grid", gap: 12, placeItems: "center", height: "100%" }}>
          <strong>3D 场景初始化失败</strong>
          <p style={{ fontSize: 12, color: "#94a3b8", maxWidth: 360 }}>{this.state.message}</p>
          <button type="button" className="primary" onClick={this.props.onBack}>返回世界大厅</button>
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
  const t = useCallback((value: string) => translate(language, value), [language]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [spaces, setSpaces] = useState<WorldSummary[]>(apiEnabled ? [] : DEMO_WORLDS);
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => {
    purgeExpiredTrialScenes();
    return loadCustomSims();
  });
  const [createSceneOpen, setCreateSceneOpen] = useState(false);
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
    document.documentElement.lang = language;
  }, [language]);
  const handleCaptureWorldScreenshot = useCallback((worldId: string, dataUrl: string) => {
    setCapturedThumbs((prev) => ({ ...prev, [worldId]: dataUrl }));
  }, []);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [apiState, setApiState] = useState<"demo" | "loading" | "connected" | "error">(
    apiEnabled ? "loading" : "demo",
  );
  const [apiErrorMessage, setApiErrorMessage] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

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
    if (!authModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAuthModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authModalOpen]);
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
  const [enteredPreview, setEnteredPreview] = useState(false);

  const immersiveDialogRef = useRef<HTMLElement | null>(null);
  const lobbyRootRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const loadCatalogue = useCallback(async (signal?: AbortSignal) => {
    if (!apiEnabled) return;
    setApiState("loading");
    setApiErrorMessage(null);
    try {
      const [worldsResult, creatorsResult] = await Promise.all([
        fetchPublicWorlds({ limit: 12 }, { signal }),
        fetchPublicCreators({ signal }).catch(() => []),
      ]);
      setSpaces(worldsResult.data);
      setNextCursor(worldsResult.nextCursor);
      setCreators(creatorsResult);
      setApiState("connected");
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") return;
      setSpaces([]);
      setCreators([]);
      setNextCursor(null);
      setApiState("error");
      setApiErrorMessage(
        error instanceof Error ? error.message : "Could not load live worlds from the API.",
      );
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

  const handleRegister = async () => {
    if (authSubmitting) return;
    setAuthError(null);
    setAuthNotice(null);
    if (!apiEnabled) { setAuthError("账号服务尚未连接，请稍后再试。"); return; }
    if (authPassword !== authConfirmPassword) { setAuthError("两次输入的密码不一致"); return; }
    if (authPassword.length < 12) { setAuthError("密码至少需要 12 个字符"); return; }
    if (new TextEncoder().encode(authPassword).length > 72) { setAuthError("密码不能超过 72 个字节"); return; }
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
        ? `账号已创建，验证邮件已发送至 ${email}。请点击邮件中的验证链接完成验证，然后回到这里登录。`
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
    const root = lobbyRootRef.current;
    if (!root) return;
    const lobbySections = root.querySelectorAll<HTMLElement>("[data-lobby-interactive]");
    lobbySections.forEach((section) => {
      section.inert = enteredPreview;
    });
  }, [enteredPreview]);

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
    const targetSlug = readSpaceSlugFromLocation();
    if (!targetSlug) {
      initialRouteResolvedRef.current = true;
      return;
    }
    const candidates = apiEnabled ? allSpaces : [...allSpaces, ...DEMO_WORLDS];
    const matched = candidates.find(
      (space) =>
        slugifySpaceName(space.title, space.id).toLowerCase() === targetSlug ||
        space.id.toLowerCase() === targetSlug,
    );
    if (matched) {
      initialRouteResolvedRef.current = true;
      setSelectedSpace(matched);
      setEnteredPreview(true);
    }
  }, [allSpaces]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (selectedSpace) {
      const slug = slugifySpaceName(selectedSpace.title, selectedSpace.id);
      const nextPath = `/s/${encodeURIComponent(slug)}`;
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ spaceId: selectedSpace.id }, "", nextPath);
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

  return (
    <main className="shell" ref={lobbyRootRef}>
      <header className="topbar" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <a className="brand" href="/" aria-label="InRealm home">
          <InRealmLogo size={28} tone="dark" />
        </a>
        <nav aria-label={t("Main navigation")}>
          <a href="#discover">{t("Discover")}</a>
          <a href="#sellers">{t("SL Sellers")}</a>
          <a href="#creators">{t("Creators")}</a>
          <a href="#about">{t("About")}</a>
          {sessionUser?.role === "admin" && <button type="button" className="filter" onClick={() => setShowAdminPanel((value) => !value)} aria-pressed={showAdminPanel}>{t("Admin console")}</button>}
          <button
            type="button"
            className="primary"
            style={{ padding: "6px 14px", fontSize: 13, borderRadius: 999 }}
            onClick={() => {
              const target =
                spaces.find((w) => w.id === "demo-sandbox-1024") ??
                selectedSpace ??
                spaces[0] ??
                (!apiEnabled ? DEMO_WORLDS[0] : undefined);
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
        <select
          className="filter language-select"
          aria-label={t("Interface language")}
          value={language}
          onChange={(event) => { const next = event.target.value as AppLanguage; setCurrentAppLanguage(next); setLanguage(next); }}
        >
          <option value="en">English</option>
          <option value="zh-CN">简体中文</option>
        </select>
        {sessionUser ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="muted">
              {sessionUser.displayName} · {sessionUser.role === "admin" ? "Administrator" : sessionUser.role === "creator" ? "Creator" : "Player"}
            </span>
            <button type="button" className="connect" onClick={handleSignOut}>
              {t("Sign out")}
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
              {t("Sign in")}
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
              {t("Register")}
            </button>
          </div>
        )}
      </header>

      <section className="ir-hero" aria-labelledby="ir-hero-title" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <div className="ir-hero-pill">
          <span className="ir-hero-dot" aria-hidden="true" />
          {t("Second Life seller 3D showrooms · Explore products and spaces right in your browser")}
        </div>
        <h1 id="ir-hero-title" className="ir-hero-title">
          {t("Step inside Second Life seller showrooms")}
        </h1>
        <p className="ir-hero-subtitle">
          {t("Explore landscapes, architecture, skins, and apparel in 360° on desktop or mobile—no client download required. Supports Ruth/Roth rigs and interactive, script-free scene details.")}
        </p>
        <div className="ir-hero-actions">
          <button
            type="button"
            className="primary ir-hero-cta"
            disabled={apiEnabled && allSpaces.length === 0}
            onClick={() => {
              const target =
                allSpaces.find((w) => w.id === "demo-anna-island") ??
                allSpaces[0] ??
                (!apiEnabled ? DEMO_WORLDS[0] : undefined);
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(false);
                setEnteredPreview(true);
              }
            }}
          >
            {t("Explore 3D showrooms · No installation →")}
          </button>
          <a className="filter ir-hero-secondary" href="#sellers">
            {t("Browse Second Life seller showrooms")}
          </a>
        </div>
        <div className="ir-hero-metrics" aria-label={t("Platform overview")}>
          <div className="ir-metric-card">
            <span className="ir-metric-value">{t("Coming soon")}</span>
            <span className="ir-metric-label">{t("Active explorers")}</span>
          </div>
          <div className="ir-metric-card">
            <span className="ir-metric-value">{apiEnabled ? allSpaces.length : DEMO_WORLDS.length}</span>
            <span className="ir-metric-label">{t("3D worlds in catalogue")}</span>
          </div>
          <div className="ir-metric-card">
            <span className="ir-metric-value">{t("Pending measurement")}</span>
            <span className="ir-metric-label">{t("Initial load time")}</span>
          </div>
        </div>
      </section>

      {showAdminPanel && sessionUser?.role === "admin" && (
        <section className="discover" aria-labelledby="admin-panel-title" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
          <div className="section-heading">
            <div><p className="eyebrow">INREALM PLATFORM</p><h2 id="admin-panel-title">{t("User management")}</h2></div>
            <button type="button" className="filter" onClick={() => void loadAdminUsers()} disabled={adminLoading}>{t("Refresh")}</button>
          </div>
          {adminError && <div className="api-notice" role="alert">{t(adminError)}</div>}
          {adminLoading ? <p className="muted">{t("Loading users…")}</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
                <thead><tr><th style={{ padding: 10 }}>{t("User")}</th><th style={{ padding: 10 }}>{t("Role")}</th><th style={{ padding: 10 }}>{t("Status")}</th><th style={{ padding: 10 }}>{t("Trial / paid through")}</th><th style={{ padding: 10 }}>{t("Actions")}</th></tr></thead>
                <tbody>{adminUsers.map((user) => (
                  <tr key={user.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                    <td style={{ padding: 10 }}><strong>{user.displayName}</strong><br/><span className="muted">{user.email}</span></td>
                    <td style={{ padding: 10 }}>{user.accountRole} {user.accountRole === "creator" && <span className="muted">({user.effectiveRole})</span>}</td>
                    <td style={{ padding: 10 }}>{user.accountStatus}</td>
                    <td style={{ padding: 10 }}>{user.paidUntil ? new Date(user.paidUntil).toLocaleDateString() : user.trialEndsAt ? new Date(user.trialEndsAt).toLocaleDateString() : "—"}</td>
                    <td style={{ padding: 10 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {user.accountRole !== "admin" && <button type="button" className="filter" onClick={() => void handleAdminUserChange(user.id,{role:user.accountRole === "creator" ? "player" : "creator"})}>{user.accountRole === "creator" ? "Set as Player" : "Set as Creator"}</button>}
                        <button type="button" className="filter" disabled={user.accountRole === "admin" && user.accountStatus === "active"} onClick={() => void handleAdminUserChange(user.id,{status:user.accountStatus === "active" ? "suspended" : "active"})}>{user.accountStatus === "active" ? "Suspend" : "Reactivate"}</button>
                        <button type="button" className="filter" onClick={() => void handleAdminRevokeSessions(user.id)}>{t("Revoke sessions")}</button>
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              {adminUsers.length === 0 && <p className="muted">{t("No users yet.")}</p>}
            </div>
          )}
        </section>
      )}

      <section className="discover" id="discover" aria-busy={apiState === "loading"} data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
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
                  ? t("Catalogue unavailable")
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
                {item}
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
                  {t("My scenes")}
                </button>
                <button
                  type="button"
                  className="primary"
                  style={{ padding: "7px 14px", fontSize: 12 }}
                  onClick={() => setCreateSceneOpen(true)}
                >
                  {t("+ Create scene")}
                </button>
              </>
            )}
          </div>
        </div>

        {apiState === "error" && (
          <div className="api-notice" role="status">
            <span title={apiErrorMessage ?? undefined}>{t("The live world catalogue is temporarily unavailable. Demo data will not be presented as real worlds while the service is offline.")}</span>
            <button type="button" className="filter" onClick={() => void loadCatalogue()}>
              {t("Retry")}
            </button>
          </div>
        )}

        <p className="muted" role="status">
          {t("Showing")} {filteredSpaces.length} {filteredSpaces.length === 1 ? t("world") : t("worlds")}
        </p>

        <div className="space-grid" aria-live="polite">
          {filteredSpaces.map((space, index) => (
            <button
              className="space-card space-card-button"
              type="button"
              key={space.id}
              onClick={() => {
                setSelectedSpace(space);
                setEnterCreatorMode(false);
                setEnteredPreview(true);
              }}
              aria-label={`Enter ${space.title} 3D world`}
            >
              {(capturedThumbs[space.id] || space.thumbnailUrl) && !failedThumbIds[space.id] ? (
                <div className="card-art">
                  <img
                    className="card-thumb"
                    src={capturedThumbs[space.id] ?? space.thumbnailUrl}
                    alt={`${space.title} 3D scene screenshot`}
                    onError={() =>
                      setFailedThumbIds((prev) => ({ ...prev, [space.id]: true }))
                    }
                  />
                  <span className="card-shot-badge">
                    {t(capturedThumbs[space.id] ? "📸 Live screenshot" : "📸 3D preview")}
                  </span>
                </div>
              ) : (
                <div className={`card-art art-${(index % 3) + 1}`}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </div>
              )}
              <div className="card-meta">
                <div>
                  <h3>{space.title}</h3>
                  <p>{t(space.category ?? "Community")}</p>
                </div>
                <span className="coming">
                  {(() => {
                    const matchedSim = customSims.find((s) => s.id === space.id);
                    if (matchedSim && resolveEffectivePublishStatus(matchedSim) === "draft") {
                      return t("Draft · Private");
                    }
                    return space.isDemo ? t("Official world") : t("Community space");
                  })()}
                </span>
              </div>
              <p className="card-description">{space.description}</p>
              {(() => {
                const matchedSim = customSims.find((s) => s.id === space.id);
                if (!matchedSim) return null;
                const canManage = canManageScene(
                  matchedSim,
                  sessionUser?.id ?? null,
                  sessionUser?.role ?? null,
                );
                if (!canManage) return null;
                const isDraft = resolveEffectivePublishStatus(matchedSim) === "draft";
                const trialDaysLeft = getTrialRemainingDays(matchedSim);
                return (
                  <div
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 8, flexWrap: "wrap" }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {trialDaysLeft !== null && (
                      <span style={{ fontSize: 11, color: trialDaysLeft <= 3 ? "#fca5a5" : "#fbbf24" }}>
                        {t("Trial remaining")} {Math.max(0, trialDaysLeft)} {t("days")}
                      </span>
                    )}
                    <button
                      type="button"
                      className="filter"
                      style={{ padding: "4px 10px", fontSize: 11 }}
                      onClick={() => setEditingTerrainSim(matchedSim)}
                    >
                      {t("Edit land")}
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
                      {isDraft ? t("Publish") : t("Unpublish to draft")}
                    </button>
                  </div>
                );
              })()}
            </button>
          ))}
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
          <h2 style={{ margin: 0, fontSize: 22 }}>{t("This scene is still being prepared and is not publicly available.")}</h2>
          <p style={{ margin: 0, fontSize: 14, color: "#94a3b8", maxWidth: 420 }}>
            {t("This scene is a draft. Only its creator and administrators can enter the editing space.")}
          </p>
          <button type="button" className="primary" onClick={handleGoHome}>
            {t("Back to lobby")}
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
          <button
            type="button"
            onClick={handleGoHome}
            aria-label={t("Back to InRealm home")}
            style={{
              position: "fixed",
              top: 12,
              left: 12,
              zIndex: 1200,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid rgba(148, 163, 184, 0.25)",
              background: "rgba(20, 21, 24, 0.90)",
              color: "#f8fafc",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              backdropFilter: "blur(8px)",
              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.35)",
            }}
          >
            <span aria-hidden="true">⌂</span>
            <span>Home</span>
          </button>
          <div className="immersive-canvas">
            <ImmersiveFallbackBoundary onBack={handleGoHome}>
            <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>{t("Loading 3D engine…")}</div>}>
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
            />
            </Suspense>
            </ImmersiveFallbackBoundary>
          </div>
        </section>
      )}

      {selectedSpace && !enteredPreview && (
        <section
          className="world-detail"
          aria-labelledby="world-detail-title"
          aria-busy={detailState === "loading"}
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">WORLD / DETAIL</p>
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
              <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>{t("Loading 3D preview…")}</div>}>
              <ViewerRuntime
                worldId={selectedSpace.id}
                title={selectedSpace.title}
                isDemo={activeIsDemo}
                manifest={activeManifest}
                budget={worldDetail?.performanceBudget}
                allowFirstPerson={false}
                showHud
                sessionUserId={sessionUser?.id ?? null}
                scenePreset={activeCustomSim?.scenePreset}
                onSelectObject={setSelectedObject}
              />
              </Suspense>
            </div>

            <div className="world-detail-copy">
              <p>{worldDetail?.description ?? selectedSpace.description ?? t("No description provided.")}</p>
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

      <section className="creator-section" id="sellers" aria-labelledby="seller-directory-title" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">SELLER SHOWROOMS</p>
            <h2 id="seller-directory-title">{t("Seller brand showrooms")}</h2>
            <p className="muted">{t("Verified seller profiles and product listings will appear here once connected. Unverified brand names, product counts, and demo links are intentionally omitted.")}</p>
          </div>
        </div>
      </section>

      <section className="creator-section" id="creators" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t("THE PEOPLE BEHIND THE WORLDS")}</p>
            <h2>{t("Meet the creators")}</h2>
          </div>
          <span className="muted">
            {apiState === "connected" && creators.length > 0 ? t("Live creator directory") : t("Creator directory unavailable")}
          </span>
        </div>
        <div className="creator-grid">
          {creators.length === 0 && (
            <p className="empty-state" role="status">
              {t("No verified public creator profiles are available yet. Real creator profiles will appear here when the directory service is connected.")}
            </p>
          )}
          {creators.map((creator) => (
            <button
              type="button"
              className="creator-card creator-card-button"
              key={creator.id}
              onClick={() => void handleOpenCreator(creator)}
              aria-label={`View profile for ${creator.displayName}`}
            >
              <div className="creator-avatar" aria-hidden="true">
                {getInitials(creator.displayName)}
              </div>
              <div>
                <h3>{creator.displayName}</h3>
                <p>@{creator.handle}</p>
                <span>{creator.bio ?? "WORLD Creator"}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="creator-cta" id="creator-studio" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <div>
          <p className="eyebrow">{t("MAKE SOMETHING THAT LASTS")}</p>
          <h2>{t("Your world starts here.")}</h2>
          <p>
            Publish 3D scenes, upload GLB assets via signed URLs, and manage your catalog in the
            WORLD platform backend.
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
                (!apiEnabled ? DEMO_WORLDS[0] : undefined);
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(true);
                setEnteredPreview(true);
              }
            }}
          >
            {t("✨ Enter Creator Mode")} <span>→</span>
          </button>
          <a className="filter" href="#discover">
            {t("Browse Live Worlds")} <span>↗</span>
          </a>
        </div>
      </section>

      <footer id="about" data-lobby-interactive="" aria-hidden={enteredPreview || undefined}>
        <span className="brand">
          WORLD<span>.</span>
        </span>
        <span>{t("Built for imagination.")}</span>
      </footer>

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
        <div className="auth-backdrop" role="dialog" aria-modal="true" aria-label={t("Account sign in and registration")}>
          <div className="auth-modal">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>
                {t(authMode === "login" ? "Sign in to WORLD" : "Create a WORLD account")}
              </h3>
              <button type="button" className="filter" onClick={() => setAuthModalOpen(false)}>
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
                {t("Sign in")}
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
                {t("Create account")}
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (authMode === "login") void handleSignIn();
                else void handleRegister();
              }}
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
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
                      placeholder={t("Display name (2–80 characters)")}
                      aria-label={t("Display name")}
                      autoComplete="nickname"
                      maxLength={80}
                    />
                  </div>
                  <input
                    type="email"
                    className="auth-input"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder={t("Email")}
                    aria-label={t("Email")}
                    autoComplete="email"
                  />
                </>
              ) : (
                <input
                  type="email"
                  className="auth-input"
                  value={authIdentifier}
                  onChange={(e) => setAuthIdentifier(e.target.value)}
                  placeholder={t("Email")}
                  aria-label={t("Email")}
                  autoComplete="email"
                />
              )}

              <input
                type="password"
                className="auth-input"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={t("Password (at least 12 characters)")}
                aria-label={t("Password")}
                autoComplete={authMode === "login" ? "current-password" : "new-password"}
              />

              {authMode === "register" && (
                <>
                  <input
                    type="password"
                    className="auth-input"
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    placeholder={t("Confirm password")}
                    aria-label={t("Confirm password")}
                    autoComplete="new-password"
                  />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={authRole === "creator" ? "filter active" : "filter"}
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() => setAuthRole("creator")}
                    >
                      {t("✨ Creator account")}
                    </button>
                    <button
                      type="button"
                      className={authRole === "member" ? "filter active" : "filter"}
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() => setAuthRole("member")}
                    >
                      {t("🧭 Player account")}
                    </button>
                  </div>
                </>
              )}
            </div>

            {authError && (
              <p role="alert" style={{ color: "#fca5a5", fontSize: 12, margin: "10px 0 0" }}>
                {t(authError)}
              </p>
            )}
            {authNotice && (
              <p role="status" style={{ color: "#86efac", fontSize: 12, margin: "10px 0 0" }}>
                {t(authNotice)}
              </p>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button
                type="submit"
                className="primary"
                style={{ flex: 1 }}
                disabled={authSubmitting}
              >
                {authSubmitting ? t("Processing…") : t(authMode === "login" ? "Sign in now" : "Register and send verification email") }
              </button>
              <button type="button" className="filter" onClick={() => setAuthModalOpen(false)}>
                {t("Cancel")}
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
              <div style={{ fontSize: 11, color: "rgba(226, 232, 240, 0.72)", lineHeight: 1.45 }}>
                {t("Note: Browsers isolate local storage across separate paths or windows. Export and restore a backup at any time to keep your account and world settings.")}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="filter"
                  style={{ flex: 1, fontSize: 12 }}
                  onClick={handleExportAccountBackup}
                >
                  📤 导出账号备份
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ flex: 1, fontSize: 12 }}
                  onClick={() => backupInputRef.current?.click()}
                >
                  📥 恢复账号备份
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json,.worldbackup.json"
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
    </main>
  );
}
