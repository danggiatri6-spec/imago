import { Component, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_DEMO_SCENE, DEMO_WORLDS } from "./features/discovery/demoCatalogue";
import { filterWorlds, WORLD_CATEGORIES } from "./features/discovery/filterWorlds";
import {
  type AuthSessionUser,
  devSignIn,
  fetchCurrentUser,
  fetchMyAvatar,
  fetchPublicCreator,
  fetchPublicCreators,
  fetchPublicWorlds,
  fetchWorldDetail,
  getStoredSessionToken,
  isApiConfigured,
  setStoredSessionToken,
} from "./services/worldApi";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
  isUsernameTaken,
  loginLocalAccount,
  logoutLocalAccount,
  registerLocalAccount,
} from "./services/localAuthStore";
import { loadTrustedSession } from "./services/platformSession";
import { hydrateVaultFromIndexedDb, hydrateVaultSyncFromWindowName } from "./services/localVaultSync";
import type { CreatorPublicSummary, ScenePrimitiveSpec, WorldDetail, WorldSummary } from "./types";
import {
  customSimToWorldDetail,
  customSimToWorldSummary,
  loadCustomSims,
  type CustomSimRecord,
} from "./services/customSimsStore";
import { ViewerRuntime } from "./viewer/ViewerRuntime";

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

export default function App() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [spaces, setSpaces] = useState<WorldSummary[]>(apiEnabled ? [] : DEMO_WORLDS);
  const [customSims, setCustomSims] = useState<CustomSimRecord[]>(() => loadCustomSims());
  const [creators, setCreators] = useState<CreatorPublicSummary[]>(apiEnabled ? [] : DEMO_CREATORS);
  const [selectedCreator, setSelectedCreator] = useState<CreatorPublicSummary | null>(null);
  const [creatorLoading, setCreatorLoading] = useState(false);
  const [enterCreatorMode, setEnterCreatorMode] = useState(false);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [capturedThumbs, setCapturedThumbs] = useState<Record<string, string>>({});
  const handleCaptureWorldScreenshot = useCallback((worldId: string, dataUrl: string) => {
    setCapturedThumbs((prev) => ({ ...prev, [worldId]: dataUrl }));
  }, []);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [apiState, setApiState] = useState<"demo" | "loading" | "connected" | "error">(
    apiEnabled ? "loading" : "demo",
  );
  const [apiErrorMessage, setApiErrorMessage] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(() => {
    hydrateVaultSyncFromWindowName();
    const local = loadTrustedSession();
    if (!local) return null;
    return {
      id: local.userId,
      email: `${local.handle.replace(/^@/, "")}@world.local`,
      displayName: local.displayName,
      role: local.role === "creator" ? "creator" : (local.role === "admin" || local.role === "super_admin") ? "admin" : "visitor",
    };
  });
  const [boundVrmUrl, setBoundVrmUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void hydrateVaultFromIndexedDb().then((count) => {
      if (!active || count <= 0) return;
      const local = loadTrustedSession();
      setCustomSims(loadCustomSims());
      if (local) {
        setSessionUser((prev) =>
          prev ?? {
            id: local.userId,
            email: `${local.handle.replace(/^@/, "")}@world.local`,
            displayName: local.displayName,
            role: local.role === "creator" ? "creator" : (local.role === "admin" || local.role === "super_admin") ? "admin" : "visitor",
          },
        );
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const [authModalOpen, setAuthModalOpen] = useState(false);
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
      if (res.user) {
        setSessionUser({
          id: res.user.userId,
          email: `${res.user.handle.replace(/^@/, "")}@world.local`,
          displayName: res.user.displayName,
          role: res.user.role === "creator" ? "creator" : (res.user.role === "admin" || res.user.role === "super_admin") ? "admin" : "visitor",
        });
      }
      setCustomSims(loadCustomSims());
      setAuthError(null);
      setBackupNotice(
        `恢复成功：导入 ${res.importedAccounts} 个账号、${res.importedSettings} 份设置。${res.user ? `当前已登录 ${res.user.displayName}。` : ""}`,
      );
    } catch {
      setAuthError("读取备份文件失败");
    }
  }, []);
  const [authError, setAuthError] = useState<string | null>(null);

  const [selectedSpace, setSelectedSpace] = useState<WorldSummary | null>(null);
  const [worldDetail, setWorldDetail] = useState<WorldDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [selectedObject, setSelectedObject] = useState<ScenePrimitiveSpec | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [enteredPreview, setEnteredPreview] = useState(false);

  const immersiveDialogRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const loadCatalogue = useCallback(async (signal?: AbortSignal) => {
    if (!apiEnabled) return;
    setApiState("loading");
    setApiErrorMessage(null);
    try {
      const [worldsResult, creatorsResult] = await Promise.all([
        fetchPublicWorlds({ limit: 12 }, { signal }),
        fetchPublicCreators({ signal }).catch(() => DEMO_CREATORS),
      ]);
      setSpaces(worldsResult.data);
      setNextCursor(worldsResult.nextCursor);
      setCreators(creatorsResult.length > 0 ? creatorsResult : DEMO_CREATORS);
      setApiState("connected");
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") return;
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
    if (getStoredSessionToken()) {
      fetchCurrentUser({ signal: controller.signal })
        .then((user) => {
          setSessionUser(user);
          return fetchMyAvatar({ signal: controller.signal })
            .then((av) => setBoundVrmUrl(av?.vrmUrl ?? null))
            .catch(() => setBoundVrmUrl(null));
        })
        .catch(() => {
          setStoredSessionToken(null);
          setSessionUser(null);
          setBoundVrmUrl(null);
        });
    }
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
    setAuthError(null);
    if (apiEnabled) {
      try {
        const result = await devSignIn(authIdentifier);
        setStoredSessionToken(result.accessToken);
        setSessionUser(result.user);
        fetchMyAvatar()
          .then((av) => setBoundVrmUrl(av?.vrmUrl ?? null))
          .catch(() => setBoundVrmUrl(null));
        setAuthModalOpen(false);
        return;
      } catch (error: unknown) {
        setAuthError(error instanceof Error ? error.message : "登录失败，请重试");
        return;
      }
    }
    const res = loginLocalAccount(authIdentifier, authPassword);
    if (!res.ok || !res.user) {
      setAuthError(res.error ?? "登录失败");
      return;
    }
    setSessionUser({
      id: res.user.userId,
      email: res.user.handle,
      displayName: res.user.displayName,
      role: res.user.role === "creator" ? "creator" : (res.user.role === "admin" || res.user.role === "super_admin") ? "admin" : "visitor",
    });
    setAuthPassword("");
    setAuthModalOpen(false);
  };

  const handleRegister = () => {
    setAuthError(null);
    const res = registerLocalAccount({
      username: authUsername,
      email: authEmail,
      password: authPassword,
      confirmPassword: authConfirmPassword,
      role: authRole,
    });
    if (!res.ok || !res.user) {
      setAuthError(res.error ?? "注册失败");
      return;
    }
    setSessionUser({
      id: res.user.userId,
      email: authEmail.trim().toLowerCase() || res.user.handle,
      displayName: res.user.displayName,
      role: res.user.role === "creator" ? "creator" : (res.user.role === "admin" || res.user.role === "super_admin") ? "admin" : "visitor",
    });
    setAuthPassword("");
    setAuthConfirmPassword("");
    setAuthModalOpen(false);
  };

  const handleSignOut = () => {
    setStoredSessionToken(null);
    logoutLocalAccount();
    setSessionUser(null);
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
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.pointerLockElement) {
        setEnteredPreview(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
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

  const allSpaces = useMemo(
    () => [...customSims.map(customSimToWorldSummary), ...spaces],
    [customSims, spaces],
  );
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
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="WORLD home">
          WORLD<span>.</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#discover">Discover</a>
          <a href="#creators">Creators</a>
          <a href="#about">About</a>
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
            ✨ 创造
          </button>
        </nav>
        {sessionUser ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="muted">
              {sessionUser.displayName} · {sessionUser.role === "creator" ? "创作者" : "探索者"}
            </span>
            <button type="button" className="connect" onClick={handleSignOut}>
              退出登录
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="filter"
              onClick={() => {
                setAuthError(null);
                setAuthMode("login");
                setAuthModalOpen(true);
              }}
            >
              登录
            </button>
            <button
              type="button"
              className="connect"
              onClick={() => {
                setAuthError(null);
                setAuthMode("register");
                setAuthModalOpen(true);
              }}
            >
              注册
            </button>
          </div>
        )}
      </header>

      <section className="discover" id="discover" aria-busy={apiState === "loading"}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE UNIVERSE</p>
            <h2>Places to explore</h2>
          </div>
          <span className="muted">
            {apiState === "connected"
              ? "Live world catalogue"
              : apiState === "loading"
                ? "Connecting to WORLD API…"
                : apiState === "error"
                  ? "API unavailable"
                  : "Local preview catalogue"}
          </span>
        </div>

        <div className="discovery-tools">
          <label className="search-label" htmlFor="space-search">
            Search spaces
          </label>
          <input
            id="space-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, tag, or description"
          />
          <div className="filters" aria-label="Filter by category">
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
          </div>
        </div>

        {apiState === "error" && (
          <div className="api-notice" role="alert">
            <span>{apiErrorMessage ?? "Could not load live worlds."}</span>
            <button type="button" className="filter" onClick={() => void loadCatalogue()}>
              Retry
            </button>
          </div>
        )}

        <p className="muted" role="status">
          {filteredSpaces.length} {filteredSpaces.length === 1 ? "world" : "worlds"} shown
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
                    alt={`${space.title} 3D 场景截图`}
                    onError={() =>
                      setFailedThumbIds((prev) => ({ ...prev, [space.id]: true }))
                    }
                  />
                  <span className="card-shot-badge">
                    {capturedThumbs[space.id] ? "📸 实景截图" : "📸 3D 预览"}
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
                  <p>{space.category ?? "Community"}</p>
                </div>
                <span className="coming">{space.id.startsWith("sim-") ? "SIM" : space.isDemo ? "demo" : space.status}</span>
              </div>
              <p className="card-description">{space.description}</p>
            </button>
          ))}
          {apiState !== "loading" && filteredSpaces.length === 0 && (
            <p className="empty-state">No public worlds match this search yet.</p>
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
              {loadingMore ? "Loading more worlds…" : "Load more worlds"}
            </button>
          </div>
        )}
      </section>

      {enteredPreview && selectedSpace && (
        <section
          ref={immersiveDialogRef}
          tabIndex={-1}
          className="immersive-preview"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedSpace.title} interactive viewer`}
        >
          <div className="immersive-canvas">
            <ImmersiveFallbackBoundary onBack={() => setEnteredPreview(false)}>
            <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>正在加载 3D 引擎…</div>}>
            <ViewerRuntime
              key={selectedSpace.id}
              worldId={selectedSpace.id}
              title={selectedSpace.title}
              isDemo={activeIsDemo}
              manifest={activeManifest}
              budget={worldDetail?.performanceBudget}
              allowFirstPerson
              showHud
              defaultVrmUrl={boundVrmUrl}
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
              initialCreatorMode={enterCreatorMode}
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
                Reset preview
              </button>
              <button type="button" className="filter" onClick={() => setSelectedSpace(null)}>
                Close detail ×
              </button>
            </div>
          </div>

          <div className="world-detail-layout">
            <div
              className={
                previewExpanded ? "world-detail-preview is-expanded" : "world-detail-preview"
              }
            >
              <Suspense fallback={<div className="viewer-loading" style={{ padding: 24, textAlign: "center", color: "#cbd5e1" }}>正在加载 3D 预览…</div>}>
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
              <p>{worldDetail?.description ?? selectedSpace.description ?? "No description provided."}</p>
              <div className="preview-controls">
                <button
                  type="button"
                  className="filter"
                  onClick={() => setPreviewExpanded((expanded) => !expanded)}
                  aria-pressed={previewExpanded}
                >
                  {previewExpanded ? "Compact preview" : "Expand preview"}
                </button>
              </div>
              <dl>
                <div>
                  <dt>Status</dt>
                  <dd>{worldDetail?.status ?? selectedSpace.status}</dd>
                </div>
                <div>
                  <dt>Visibility</dt>
                  <dd>{worldDetail?.visibility ?? selectedSpace.visibility}</dd>
                </div>
                <div>
                  <dt>Creator</dt>
                  <dd>
                    {worldDetail?.creator?.displayName ??
                      worldDetail?.creatorId ??
                      "Creator profile unavailable"}
                  </dd>
                </div>
                {selectedObject && (
                  <div>
                    <dt>Selected Object</dt>
                    <dd>
                      {selectedObject.label ?? selectedObject.id} ({selectedObject.type})
                    </dd>
                  </div>
                )}
              </dl>
              {detailState === "loading" && <p role="status">Loading world details…</p>}
              {detailState === "error" && (
                <p role="status">
                  Could not retrieve additional world details. Showing catalogue metadata.
                </p>
              )}
              {detailState === "loaded" && <p role="status">World details loaded from WORLD API.</p>}
              {activeIsDemo && (
                <p className="muted">
                  This is a local preview scene. Configure VITE_API_BASE_URL to connect live worlds.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="creator-section" id="creators">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE PEOPLE BEHIND THE WORLDS</p>
            <h2>Meet the creators</h2>
          </div>
          <span className="muted">
            {apiState === "connected" ? "Live creator directory" : "Featured studio partners"}
          </span>
        </div>
        <div className="creator-grid">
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

      <section className="creator-cta" id="creator-studio">
        <div>
          <p className="eyebrow">MAKE SOMETHING THAT LASTS</p>
          <h2>Your world starts here.</h2>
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
                DEMO_WORLDS[0];
              if (target) {
                setSelectedSpace(target);
                setEnterCreatorMode(true);
                setEnteredPreview(true);
              }
            }}
          >
            ✨ 进入创造模式 <span>→</span>
          </button>
          <a className="filter" href="#discover">
            Browse Live Worlds <span>↗</span>
          </a>
        </div>
      </section>

      <footer id="about">
        <span className="brand">
          WORLD<span>.</span>
        </span>
        <span>Built for imagination.</span>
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
                aria-label="Close creator profile"
              >
                ×
              </button>
            </div>
            <p style={{ margin: "14px 0" }}>
              {selectedCreator.bio ?? "Spatial creator building interactive Web3D worlds."}
            </p>
            {creatorLoading && <p className="muted">Refreshing creator profile…</p>}
            <div>
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                PUBLIC WORLDS ({creatorWorlds.length})
              </p>
              {creatorWorlds.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  No public worlds loaded for this creator yet.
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
                      <span className="muted">Open →</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {authModalOpen && (
        <div className="auth-backdrop" role="dialog" aria-modal="true" aria-label="账号登录与注册">
          <div className="auth-modal">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>
                {authMode === "login" ? "登录 WORLD" : "注册 WORLD 账号"}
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
                  setAuthMode("login");
                }}
              >
                登录
              </button>
              <button
                type="button"
                className={authMode === "register" ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                onClick={() => {
                  setAuthError(null);
                  setAuthMode("register");
                }}
              >
                注册新账号
              </button>
            </div>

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
                      placeholder="用户名（即昵称，至少 2 个字，例如 Anna）"
                      aria-label="用户名"
                    />
                    {authUsername.trim().length >= 2 && isUsernameTaken(authUsername) && (
                      <p role="alert" style={{ color: "#fbbf24", fontSize: 11, margin: "4px 0 0" }}>
                        ⚠️ 用户名“{authUsername.trim()}”已被注册，请换一个用户名
                      </p>
                    )}
                  </div>
                  <input
                    type="email"
                    className="auth-input"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="邮箱（可选，如 name@world.local）"
                    aria-label="邮箱"
                  />
                </>
              ) : (
                <input
                  type="text"
                  className="auth-input"
                  value={authIdentifier}
                  onChange={(e) => setAuthIdentifier(e.target.value)}
                  placeholder="用户名或邮箱（例如 Anna）"
                  aria-label="用户名或邮箱"
                />
              )}

              <input
                type="password"
                className="auth-input"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && authMode === "login") void handleSignIn();
                }}
                placeholder="密码（至少 6 位）"
                aria-label="密码"
              />

              {authMode === "register" && (
                <>
                  <input
                    type="password"
                    className="auth-input"
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRegister();
                    }}
                    placeholder="确认密码"
                    aria-label="确认密码"
                  />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={authRole === "creator" ? "filter active" : "filter"}
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() => setAuthRole("creator")}
                    >
                      ✨ 创作者身份
                    </button>
                    <button
                      type="button"
                      className={authRole === "member" ? "filter active" : "filter"}
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() => setAuthRole("member")}
                    >
                      🧭 普通探索者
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

            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="primary"
                style={{ flex: 1 }}
                onClick={() => (authMode === "login" ? void handleSignIn() : handleRegister())}
              >
                {authMode === "login" ? "立即登录" : "注册并登录"}
              </button>
              <button type="button" className="filter" onClick={() => setAuthModalOpen(false)}>
                取消
              </button>
            </div>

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
                提示：每次从不同路径或新窗口打开独立 HTML 时，浏览器会隔离本地存储；可随时导出/恢复备份以保留账号与世界设置。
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

    </main>
  );
}
