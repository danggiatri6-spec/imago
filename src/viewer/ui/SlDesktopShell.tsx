import { getCurrentAppLanguage, saveAppLanguage, setCurrentAppLanguage, t, type AppLanguage } from "../../i18n";
import { Fragment, useEffect, useRef, useState } from "react";
import { InRealmLogo } from "../../components/InRealmLogo";
import {
  SHOWROOM_BOOTHS,
  resolveParcelPermissions,
  showroomStore,
  useShowroomSelector,
  type ShowroomBooth,
} from "../store/useShowroomStore";
import { getRoleBadgeLabel, isApprovedCreator } from "../store/rolePolicy";
import { AVATAR_RIG_CAPABILITIES } from "../avatar/core/avatarDriver";
import {
  getExplorerActionIds,
  getExplorerMenuTree,
  getMenuItemDisabledReason,
  getMenuLabel,
  SL_ACTION_REGISTRY,
  SL_TOP_MENU_TREE,
  type PieActionId,
  type SlActionId,
  type SlMenuItemNode,
} from "./slMenuSchema";
import { findMatchingMenuShortcut, getEffectiveViewerShortcuts, SHORTCUTS_CHANGED_EVENT, type ViewerShortcut } from "./viewerShortcuts";
import { SlPieMenu } from "./SlPieMenu";
import { SlDialogModal } from "./SlDialogModal";
import { SlSideFloaterPanels } from "./SlSideFloaterPanels";
import {
  getSideFloaterButtonClass,
  getSideFloaterItem,
  getVisibleSideFloaterItems,
  type SlSideFloaterId,
} from "./slSideFloater";
import { InRealmMinimalShell } from "./InRealmMinimalShell";
import type { IrCameraMode } from "./InRealmSidePanels";
import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { FavoriteBodyItem, FavoriteCategory, FavoriteClothingItem, FavoriteItem, FavoriteObjectItem, PlacedWorldObject } from "../social/favoritesAndSearch";
import type { UnifiedInventoryRecord } from "../../services/inventoryCloudApi";
import type { TerrainPreset } from "../terrain/terrainEngine";
import type { TerrainTexturePresetId } from "../terrain/terrainTextures";
import { DesktopRightJoystick } from "../controls/DesktopRightJoystick";
import type { MobileTouchInputState } from "../controls/MobileTouchOverlay";
import type { CSSProperties, MutableRefObject } from "react";

export interface InRealmMinimalProps {
  favorites: readonly FavoriteItem[];
  placedObjects: readonly PlacedWorldObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onUpdatePlacedObject: (id: string, patch: Partial<PlacedWorldObject>) => void;
  onApplyBody: (item: FavoriteBodyItem) => void;
  onApplyClothing: (item: FavoriteClothingItem) => void;
  onApplyOutfitPreset: (preset: import("../social/outfitPresetsStore").SavedOutfitPreset) => void;
  onRezObject: (item: FavoriteObjectItem, dropPos?: { x: number; y: number; z: number }) => void;
  onRezDecor?: (item: UnifiedInventoryRecord) => void;
  onTeleportToLandmark?: (
    x: number,
    z: number,
    label: string,
    terrainPreset?: TerrainPreset,
    spaceTier?: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox",
  ) => void;
  onCaptureLandmarkPreview?: () => string | null;
  onSaveCurrentLandmark?: (name: string) => void;
  onApplyTexture?: (layerIndex: 0 | 1 | 2 | 3, presetId: TerrainTexturePresetId, label: string) => void;
  onUnequipAll?: () => void;
  onRemoveFavorite?: (id: string) => void;
  requestedFavCategory?: FavoriteCategory | null;
  activeVrmUrl: string | null;
  baseOutfitEquipped: boolean;
  outfitTheme: OutfitThemeId;
  accessories: AvatarAccessoryId[];
  makehumanIds: string[];
  onToggleBaseOutfit: () => void;
  onChangeOutfitTheme: (theme: OutfitThemeId) => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  onCaptureOutfitPreview: () => string | null;
  cameraMode: IrCameraMode;
  onSetCameraMode: (mode: IrCameraMode) => void;
}

export interface SlDesktopShellProps {
  worldTitle: string;
  mobileInputRef: MutableRefObject<MobileTouchInputState>;
  avatarCoords: { x: number; y: number; z: number };
  landImpactUsed: number;
  landImpactBudget: number;
  fps: number;
  drawCalls: number;
  triangles: number;
  textures: number;
  isFlying: boolean;
  isSitting?: boolean;
  slGizmoMode?: "translate" | "rotate" | "scale";
  slGridSnap?: number | null;
  onCycleGridSnap?: () => void;
  onDispatchMenuAction: (actionId: SlActionId) => void;
  onGoHome?: () => void;
  onTeleportBooth: (booth: ShowroomBooth) => void;
  onPieAction: (
    action: PieActionId,
    ctx: { targetType: string; targetId?: string; targetName?: string; worldPoint?: { x: number; y: number; z: number }; isSitting?: boolean },
  ) => void;
  onDialogButton: (dialogId: string, objectId: string, channel: number, buttonLabel: string) => void;
  onSubmitNearbyChat: (rawText: string) => void;
  onApplyHudSwatch: (objectId: string, swatchId: string, label: string, colorHex?: string) => void;
  onPersonalLightingChange: (enabled: boolean, intensity: number, azimuth: number) => void;
  landOwnerModeAvailable?: boolean;
  landOwnerModeActive?: boolean;
  /** Signed-out visitors are Explorers: creation, inventory and InRealm menus are hidden. */
  isSignedIn?: boolean;
  /** Opens the admin-approval Creator promotion request form. */
  onApplyForCreator?: () => void;
  /** Data & callbacks for the default InRealm PC minimal layout. */
  minimal?: InRealmMinimalProps;
}

function formatClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function SlDesktopShell({
  worldTitle,
  mobileInputRef,
  avatarCoords,
  landImpactUsed,
  landImpactBudget,
  fps,
  drawCalls,
  triangles,
  textures,
  isFlying,
  isSitting = false,
  slGizmoMode = "translate",
  slGridSnap = null,
  onCycleGridSnap,
  onDispatchMenuAction,
  onGoHome,
  onTeleportBooth,
  onPieAction,
  onDialogButton,
  onSubmitNearbyChat,
  onApplyHudSwatch,
  onPersonalLightingChange,
  landOwnerModeAvailable = false,
  landOwnerModeActive = false,
  isSignedIn = true,
  onApplyForCreator,
  minimal,
}: SlDesktopShellProps) {
  const [uiLanguage, setUiLanguage] = useState<AppLanguage>(() => getCurrentAppLanguage());
  const role = useShowroomSelector((s) => s.role);
  const creatorModeActive = useShowroomSelector((s) => s.creatorModeActive);
  // Single source of truth: every badge, toggle and edit button derives from `role`.
  const permissions = resolveParcelPermissions(role);
  const activeRig = useShowroomSelector((s) => s.activeRig);
  const activeBoothId = useShowroomSelector((s) => s.activeBooth);
  const boothHistory = useShowroomSelector((s) => s.boothHistory);
  const boothHistoryIndex = useShowroomSelector((s) => s.boothHistoryIndex);
  const barPrefs = useShowroomSelector((s) => s.barPrefs);
  const poseStandActive = useShowroomSelector((s) => s.poseStandActive);
  const usePieMenu = useShowroomSelector((s) => s.usePieMenu);
  const quickPrefsOpen = useShowroomSelector((s) => s.quickPrefsOpen);
  const aboutLandOpen = useShowroomSelector((s) => s.aboutLandOpen);
  const statsBarOpen = useShowroomSelector((s) => s.statsBarOpen);
  const activeSideFloater = useShowroomSelector((s) => s.activeSideFloater);
  const nearbyChatOpen = useShowroomSelector((s) => s.nearbyChatOpen);
  const miniMapOpen = useShowroomSelector((s) => s.miniMapOpen);
  const derenderedObjectIds = useShowroomSelector((s) => s.derenderedObjectIds);
  const hoverHeight = useShowroomSelector((s) => s.hoverHeight);
  const lodFactor = useShowroomSelector((s) => s.lodFactor);
  const drawDistance = useShowroomSelector((s) => s.drawDistance);
  const personalLightEnabled = useShowroomSelector((s) => s.personalLightEnabled);
  const personalLightAzimuth = useShowroomSelector((s) => s.personalLightAzimuth);
  const personalLightIntensity = useShowroomSelector((s) => s.personalLightIntensity);
  const activeDialog = useShowroomSelector((s) => s.activeDialog);
  const activeCreatorHud = useShowroomSelector((s) => s.activeCreatorHud);
  const nearbyChatHistory = useShowroomSelector((s) => s.nearbyChatHistory);

  // Signed-out Explorers only get the browsing menu tree; signed-in accounts keep the full tree.
  const menuTree = isSignedIn ? SL_TOP_MENU_TREE : getExplorerMenuTree();
  const explorerActionIds = getExplorerActionIds();
  const isActionVisible = (actionId?: SlActionId) => !actionId || isSignedIn || explorerActionIds.has(actionId);

  const [openTopMenu, setOpenTopMenu] = useState<string | null>(null);
  const [movementControlsOpen, setMovementControlsOpen] = useState(false);
  const [topBarCtxMenu, setTopBarCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [chatDraft, setChatDraft] = useState("");
  const [selectedConversation, setSelectedConversation] = useState("__nearby__");
  const [navSearchDraft, setNavSearchDraft] = useState("");
  const [clockText, setClockText] = useState<string>(formatClock);
  const [menuMode, setMenuMode] = useState<"compact" | "classic">(() => {
    try {
      const saved = window.localStorage.getItem("inrealm.menuMode");
      return saved === "classic" ? "classic" : "compact";
    } catch {
      return "compact";
    }
  });
  const [creatorMenusExpanded, setCreatorMenusExpanded] = useState(false);
  const [effectiveShortcuts, setEffectiveShortcuts] = useState<ViewerShortcut[]>(() => getEffectiveViewerShortcuts());

  useEffect(() => {
    const syncShortcuts = () => setEffectiveShortcuts(getEffectiveViewerShortcuts());
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, syncShortcuts);
    return () => window.removeEventListener(SHORTCUTS_CHANGED_EVENT, syncShortcuts);
  }, []);
  const navSearchInputRef = useRef<HTMLInputElement | null>(null);

  const toggleMenuMode = (next: "compact" | "classic") => {
    setMenuMode(next);
    try {
      window.localStorage.setItem("inrealm.menuMode", next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setClockText(formatClock()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const openMovementControls = () => setMovementControlsOpen(true);
    window.addEventListener("imago:open-movement-controls", openMovementControls);
    return () => window.removeEventListener("imago:open-movement-controls", openMovementControls);
  }, []);

  const showPermissionGuide = (feature: string) => {
    showroomStore.appendNearbyChat(
      "InRealm",
      `${feature}: ${t("需要 Creator 权限。可在自己拥有的土地上编辑，或点击角色徽章提交提权申请等待管理员审批，不能自行切换身份。")}`,
      true,
    );
  };

  const closeSideFloaterIf = (id: SlSideFloaterId, closeStorePanel?: () => void) => {
    closeStorePanel?.();
    if (activeSideFloater === id) showroomStore.setActiveSideFloater(null);
  };

  const closeSideFloater = () => {
    const current = getSideFloaterItem(activeSideFloater);
    if (current?.id === "quickPrefs") showroomStore.setQuickPrefsOpen(false);
    if (current?.id === "stats") showroomStore.setStatsBarOpen(false);
    showroomStore.setActiveSideFloater(null);
  };

  const handleSideFloaterClick = (id: SlSideFloaterId) => {
    const item = getSideFloaterItem(id);
    if (!item) return;
    if (!isSignedIn && item.requiresSignIn) {
      showroomStore.appendNearbyChat("InRealm", t("该功能需要登录账号。"), true);
      return;
    }
    if (activeSideFloater === id) {
      closeSideFloater();
      return;
    }
    // SL sidetoolbar keeps only one pressed button highlighted at a time.
    if (activeSideFloater === "quickPrefs") showroomStore.setQuickPrefsOpen(false);
    if (activeSideFloater === "stats") showroomStore.setStatsBarOpen(false);
    showroomStore.setActiveSideFloater(id);
    if (id === "quickPrefs") showroomStore.setQuickPrefsOpen(true);
    else if (id === "stats") showroomStore.setStatsBarOpen(true);
    else if (item.actionId) onDispatchMenuAction(item.actionId);
  };

  // Unified Firestorm / SL PC menu keyboard shortcuts (single source of truth in viewerShortcuts.ts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenTopMenu(null);
        setTopBarCtxMenu(null);
        showroomStore.closePieMenu();
        return;
      }

      const matched = findMatchingMenuShortcut(e, effectiveShortcuts);
      if (!matched) return;
      e.preventDefault();

      const actionId = matched.actionId;
      if (actionId === "comm.friends" && navSearchInputRef.current) {
        navSearchInputRef.current.focus();
        return;
      }

      const state = showroomStore.getState();
      const reg = SL_ACTION_REGISTRY[actionId];
      if (!isSignedIn && !explorerActionIds.has(actionId)) {
        showroomStore.appendNearbyChat("InRealm", t("该功能需要登录账号。"), true);
        return;
      }
      if (reg.status === "unimplemented") {
        showroomStore.appendNearbyChat("InRealm", reg.disabledReason ?? "This command is not yet implemented.", true);
        return;
      }
      const approvedCreator = state.role === "creator" || state.role === "admin";
      const scopedCreator = approvedCreator || landOwnerModeAvailable;
      if (reg.permission === "globalCreator" && !approvedCreator) {
        showroomStore.appendNearbyChat("InRealm", t("该操作需要管理员审批通过的 Creator 身份，请在角色徽章中申请提权。"), true);
        return;
      }
      if (reg.permission === "creator" && !scopedCreator) {
        showroomStore.appendNearbyChat("InRealm", t("该操作需要 Creator 权限：可在自己的土地上编辑，或提交申请由管理员提权。"), true);
        return;
      }
      if (reg.permission === "creatorOrLandOwner" && !scopedCreator) {
        showroomStore.appendNearbyChat("InRealm", t("创作者模式或土地编辑需要创作者权限或土地所有权。"), true);
        return;
      }

      onDispatchMenuAction(actionId);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDispatchMenuAction, landOwnerModeAvailable, effectiveShortcuts, isSignedIn, explorerActionIds]);

  const isMenuActionActive = (actionId?: SlActionId): boolean => {
    switch (actionId) {
      case "me.movement.fly": return isFlying;
      case "me.movement.sitOrStand": return isSitting;
      case "me.appearance.poseStand": return poseStandActive;
      case "build.creatorMode": return isApprovedCreator(role) ? creatorModeActive : landOwnerModeActive;
      case "world.aboutLand": return aboutLandOpen;
      case "world.miniMap": return miniMapOpen;
      case "comm.nearbyChat": return nearbyChatOpen;
      case "me.preferences": return quickPrefsOpen;
      case "adv.stats": return statsBarOpen;
      default: return false;
    }
  };

  const renderMenuList = (items: readonly SlMenuItemNode[]) => (
    <div className="sl-dropdown-panel" role="menu">
      {items.map((item) => {
        const disabledReason = getMenuItemDisabledReason(item, role, landOwnerModeAvailable);
        const enabled = disabledReason === null;
        const active = enabled && isMenuActionActive(item.actionId);
        const hasChildren = Boolean(item.children && item.children.length > 0);
        return (
          <Fragment key={item.id}>
            <div className="sl-dropdown-item-wrap">
              <button
                type="button"
                role="menuitem"
                aria-checked={active || undefined}
                disabled={!enabled}
                aria-disabled={!enabled}
                title={disabledReason ? t(disabledReason) : undefined}
                className={enabled ? "sl-menu-row" : "sl-menu-row disabled"}
                onClick={() => {
                  if (!enabled || hasChildren || !item.actionId) return;
                  setOpenTopMenu(null);
                  onDispatchMenuAction(item.actionId);
                }}
              >
                <span className="sl-menu-row-label">
                  {active ? "✓ " : ""}
                  {getMenuLabel(item, uiLanguage)}
                  {!enabled && (
                    <span className="sl-lock-badge" title={t(disabledReason ?? "Creator Only")}>
                      🔒
                    </span>
                  )}
                </span>
                <span className="sl-menu-row-right">
                  {hasChildren
                    ? "▶"
                    : (item.actionId
                        ? effectiveShortcuts.find((s) => s.actionId === item.actionId)?.displayKeys
                        : undefined) ?? item.shortcut ?? ""}
                </span>
              </button>
              {hasChildren && enabled && item.children && (
                <div className="sl-submenu-flyout">{renderMenuList(item.children)}</div>
              )}
            </div>
            {item.dividerAfter && <div className="sl-menu-divider" />}
          </Fragment>
        );
      })}
    </div>
  );

  const rigInfo = AVATAR_RIG_CAPABILITIES[activeRig];
  const fpsColor = fps >= 45 ? "#9ecbff" : fps >= 25 ? "#e2e8f0" : "#fca5a5";
  const topStackOffset =
    30 +
    (barPrefs.showNavBar ? 40 : 0) +
    (isApprovedCreator(role) && creatorModeActive ? 34 : 0);

  const [pcLayoutMode, setPcLayoutMode] = useState<"minimal" | "classic">(() => {
    try {
      return window.localStorage.getItem("inrealm.pc.layout") === "classic" ? "classic" : "minimal";
    } catch {
      return "minimal";
    }
  });
  useEffect(() => {
    const syncLayout = (e: Event) => {
      const mode = (e as CustomEvent<"minimal" | "classic">).detail;
      setPcLayoutMode(mode === "classic" ? "classic" : "minimal");
    };
    window.addEventListener("inrealm:layout-change", syncLayout);
    return () => window.removeEventListener("inrealm:layout-change", syncLayout);
  }, []);

  const useMinimalLayout = pcLayoutMode === "minimal" && minimal !== undefined;
  const minimalShellNode = pcLayoutMode === "minimal" && minimal ? (
      <InRealmMinimalShell
        {...minimal}
        worldTitle={worldTitle}
        avatarCoords={avatarCoords}
        landImpactUsed={landImpactUsed}
        landImpactBudget={landImpactBudget}
        fps={fps}
        drawCalls={drawCalls}
        triangles={triangles}
        textures={textures}
        isFlying={isFlying}
        isSitting={isSitting}
        slGizmoMode={slGizmoMode}
        slGridSnap={slGridSnap}
        onCycleGridSnap={onCycleGridSnap}
        onDispatchMenuAction={onDispatchMenuAction}
        onGoHome={onGoHome}
        onTeleportBooth={onTeleportBooth}
        onPieAction={onPieAction}
        onDialogButton={onDialogButton}
        onSubmitNearbyChat={onSubmitNearbyChat}
        onApplyHudSwatch={onApplyHudSwatch}
        onPersonalLightingChange={onPersonalLightingChange}
        landOwnerModeAvailable={landOwnerModeAvailable}
        landOwnerModeActive={landOwnerModeActive}
        isSignedIn={isSignedIn}
        role={role}
        nearbyChatHistory={nearbyChatHistory}
      />
    ) : null;

  return (
    <div
      className={`sl-desktop-shell${useMinimalLayout ? " ir-with-classic-top" : ""}`}
      style={{ "--ir-top-offset": `${topStackOffset}px` } as CSSProperties}
    >
      {movementControlsOpen && <div style={{ position: "fixed", right: 12, bottom: 12, zIndex: "var(--z-floater)" as unknown as number }}>
        <button type="button" onClick={() => setMovementControlsOpen(false)} aria-label={t("关闭移动控制")} style={{ position: "absolute", right: 0, top: -28, background: "#1e293b", color: "#e2e8f0", border: "1px solid #475569", borderRadius: 8, padding: "3px 8px", cursor: "pointer" }}>{t("✕ 关闭")}</button>
        <DesktopRightJoystick mobileInputRef={mobileInputRef} />
      </div>}
      {/* ================= FIRESTORM TOP STACK (Row 1 + Row 2 Nav + Row 3 Favorites + Creator Mode) ================= */}
      <div className="fs-top-stack">
        {/* Row 1: Authentic Firestorm Menu Bar + Right Status Bar */}
        <header
          className="sl-menubar"
          role="menubar"
          aria-label={t("InRealm Main Menu")}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenTopMenu(null);
            setTopBarCtxMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          <div className="sl-menubar-left">
            <button
              type="button"
              className="fs-brand-mark"
              title={t("返回 InRealm 首页")}
              aria-label={t("返回 InRealm 首页")}
              onClick={() => onGoHome?.()}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <InRealmLogo size={18} showWordmark={false} />
              <span>InRealm</span>
            </button>
            {menuTree.filter((top) =>
              !isSignedIn || menuMode === "classic" || creatorMenusExpanded || (top.id !== "build" && top.id !== "content" && top.id !== "inrealm"),
            ).map((top) => (
              <div key={top.id} className="sl-top-menu-slot">
                <button
                  type="button"
                  className={openTopMenu === top.id ? "sl-top-menu-btn active" : "sl-top-menu-btn"}
                  onClick={() => {
                    setTopBarCtxMenu(null);
                    setOpenTopMenu((cur) => (cur === top.id ? null : top.id));
                  }}
                  onMouseEnter={() => {
                    if (openTopMenu) setOpenTopMenu(top.id);
                  }}
                >
                  {getMenuLabel(top, uiLanguage)}
                </button>
                {openTopMenu === top.id && top.children && (
                  <div className="sl-top-dropdown-anchor">{renderMenuList(top.children)}</div>
                )}
              </div>
            ))}
            {isSignedIn && menuMode === "compact" && (
              <button
                type="button"
                className={creatorMenusExpanded ? "sl-top-menu-btn active" : "sl-top-menu-btn"}
                onClick={() => setCreatorMenusExpanded((v) => !v)}
                style={{ color: "#c4b5fd" }}
              >
                {t(creatorMenusExpanded ? "✦ 收起创作" : "✦ 创作 ▸")}
              </button>
            )}
          </div>

          {/* Right Status Bar: Parcel Permission Flags, FPS Color Indicator, Clock, Creator Mode, Role */}
          <div className="sl-parcel-bar">
            <div className="sl-parcel-icons" aria-label={t("Parcel Permission Flags")}>
              <span
                title={
                  t(permissions.allowCreateObjects
                    ? "Build & Terraform Allowed (Creator)"
                    : "No Build / No Terraform (Player Visitor)")
                }
              >
                {permissions.allowCreateObjects ? "🛠️" : "🚫"}
              </span>
              <span
                title={
                  t(permissions.allowEditEnvironment
                    ? "Sky & Ocean Environment Editable (Creator)"
                    : "Sky & Ocean Locked by Parcel Owner")
                }
              >
                {permissions.allowEditEnvironment ? "🌤️" : "🔒"}
              </span>
              <span title={t("LSL Furniture & Rezzer Scripts Running")}>📜</span>
            </div>

            {barPrefs.showFpsIndicator && (
              <button
                type="button"
                className="fs-status-chip"
                onClick={() => showroomStore.setStatsBarOpen(!statsBarOpen)}
                title={t("Click to toggle Firestorm Statistics Bar (Ctrl+Shift+1)")}
              >
                <span className="fs-fps-dot" style={{ backgroundColor: fpsColor }} />
                <span>{fps <= 0 ? "— FPS" : `${fps} FPS`}</span>
              </button>
            )}

            <span className="fs-clock-chip" title={t("InRealm Local Time")}>
              {clockText}
            </span>
            <select
              className="fs-status-chip"
              aria-label={t("Interface language")}
              title={t("Interface language")}
              value={uiLanguage}
              onChange={(event) => {
                const next = event.target.value as AppLanguage;
                setUiLanguage(next);
                setCurrentAppLanguage(next);
                saveAppLanguage(next);
              }}
              style={{ maxWidth: 160, padding: "3px 5px", background: "#17212b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 5 }}
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English</option>
            </select>

            {(isApprovedCreator(role) || landOwnerModeAvailable) && (
              <button
                type="button"
                className={(isApprovedCreator(role) ? creatorModeActive : landOwnerModeActive) ? "sl-creator-mode-pill active" : "sl-creator-mode-pill"}
                onClick={() => onDispatchMenuAction("build.creatorMode")}
                title={t("Toggle Creator Mode (Alt+Shift+C)")}
              >
                {isApprovedCreator(role)
                  ? t(creatorModeActive ? "⚡ Creator Mode: ON" : "🛠️ Creator Mode")
                  : t(landOwnerModeActive ? "🏡 Land Owner Mode: ON" : "🏡 Land Owner Creator Mode")}
              </button>
            )}

            <button
              type="button"
              className={isApprovedCreator(role) ? "sl-role-badge creator" : "sl-role-badge player"}
              onClick={() => {
                if (!isSignedIn) {
                  showroomStore.appendNearbyChat("InRealm", t("未登录访客为 Explorer 探索者，注册登录后可成为 Player 并申请 Creator 提权。"), true);
                  return;
                }
                if (isApprovedCreator(role)) {
                  showroomStore.appendNearbyChat("InRealm", t("当前身份由管理员审批授予，无法自行切换。"), true);
                  return;
                }
                if (onApplyForCreator) {
                  onApplyForCreator();
                } else {
                  showroomStore.appendNearbyChat("InRealm", t("Creator 身份需提交申请并由管理员审批，不能自行更改。"), true);
                }
              }}
              title={
                !isSignedIn
                  ? t("未登录访客为 Explorer 探索者；注册后成为 Player 并获赠个人土地")
                  : isApprovedCreator(role)
                    ? t("Creator 身份由管理员审批授予，不可自行更改")
                    : t("Player：在自己的土地上拥有 Creator 权限；点击申请全局 Creator 提权（需管理员审批）")
              }
            >
              {t(getRoleBadgeLabel(role))}
            </button>
          </div>
        </header>

        {/* Row 2: Authentic Firestorm Navigation & Location Bar */}
        {barPrefs.showNavBar && (
          <div className="fs-navbar" aria-label={t("Firestorm Navigation Bar")}>
            <div className="fs-nav-group">
              <button
                type="button"
                className="fs-nav-icon-btn"
                disabled={boothHistoryIndex <= 0}
                onClick={() => {
                  const prev = showroomStore.navigateBoothHistory(-1);
                  if (prev) onTeleportBooth(prev);
                }}
                title={t("Back to previous location")}
              >
                ◀
              </button>
              <button
                type="button"
                className="fs-nav-icon-btn"
                disabled={boothHistoryIndex >= boothHistory.length - 1}
                onClick={() => {
                  const next = showroomStore.navigateBoothHistory(1);
                  if (next) onTeleportBooth(next);
                }}
                title={t("Forward to next location")}
              >
                ▶
              </button>
              <button
                type="button"
                className="fs-nav-icon-btn"
                onClick={() => onDispatchMenuAction("world.teleportHome")}
                title={t("Teleport Home (Ctrl+Shift+H)")}
              >
                🏠
              </button>
              <button
                type="button"
                className={aboutLandOpen ? "fs-nav-btn active" : "fs-nav-btn"}
                onClick={() => showroomStore.setAboutLandOpen(!aboutLandOpen)}
                title={t("Parcel Details (About Land)")}
              >
                {t("Land")}
              </button>
              <button
                type="button"
                className={personalLightEnabled ? "fs-nav-btn active" : "fs-nav-btn"}
                onClick={() => showroomStore.setQuickPrefsOpen(true)}
                title={t("Personal Lighting (Local Only)")}
              >
                {t("Lighting")}
              </button>
            </div>

            {/* Firestorm Location / Imago SLURL Bar */}
            <div className="fs-location-bar">
              <span className="fs-maturity-badge" title={t("General Maturity Rating")}>
                G
              </span>
              <select
                aria-label={t("Current InRealm Location URL")}
                className="fs-location-select"
                value={activeBoothId}
                onChange={(e) => {
                  const booth = SHOWROOM_BOOTHS.find((b) => b.id === e.target.value);
                  if (booth) onTeleportBooth(booth);
                }}
              >
                {SHOWROOM_BOOTHS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {worldTitle} / {b.name}
                    {barPrefs.showCoordinates
                      ? ` (${Math.round(avatarCoords.x + 128)}, ${Math.round(avatarCoords.z + 128)}, ${Math.round(avatarCoords.y + 24)})`
                      : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={isSignedIn ? "fs-nav-icon-btn" : "fs-nav-icon-btn disabled"}
                disabled={!isSignedIn}
                aria-disabled={!isSignedIn}
                style={!isSignedIn ? { opacity: 0.4, cursor: "not-allowed" } : undefined}
                onClick={() => onDispatchMenuAction("world.landmark")}
                title={isSignedIn ? t("Landmark This Place") : t("探索者模式无法收藏地标，请先登录")}
              >
                ★
              </button>
              <button
                type="button"
                className="fs-nav-icon-btn"
                onClick={() => onDispatchMenuAction("world.copySlurl")}
                title={t("Copy Location URL")}
              >
                🔗
              </button>
            </div>

            {barPrefs.showSearchInNav && (
              <form
                className="fs-nav-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  onDispatchMenuAction("comm.friends");
                }}
              >
                <input
                  ref={navSearchInputRef}
                  type="search"
                  value={navSearchDraft}
                  onChange={(e) => setNavSearchDraft(e.target.value)}
                  placeholder={t("Search InRealm...")}
                  aria-label={t("Search InRealm")}
                />
              </form>
            )}
          </div>
        )}

        {role === "player" && landOwnerModeActive && (
          <div className="sl-creator-workspace-bar" role="toolbar" aria-label={t("Land Owner Creator Mode")}>
            <span className="sl-creator-ws-tag">{t("🏡 LAND OWNER MODE")}</span>
            <div className="sl-creator-ws-group">
              <button type="button" className="sl-ws-btn" onClick={() => onDispatchMenuAction("build.terrain")}>
                {t("Land / Terrain Editor")}
              </button>
            </div>
            <div className="sl-creator-ws-right">
              <button type="button" className="sl-ws-exit" onClick={() => onDispatchMenuAction("build.creatorMode")}>
                {t("Exit Land Owner Mode")}
              </button>
            </div>
          </div>
        )}
        {/* Dedicated Creator Mode Workspace Strip (Creator Only) */}
        {isApprovedCreator(role) && creatorModeActive && (
          <div className="sl-creator-workspace-bar" role="toolbar" aria-label={t("Imago Creator Mode Workspace")}>
            <span className="sl-creator-ws-tag">{t("⚡ CREATOR MODE")}</span>
            <div className="sl-creator-ws-group">
              <button
                type="button"
                className="sl-ws-btn"
                onClick={() => onDispatchMenuAction("build.tool.focus")}
                title={t("Focus Tool (Alt+1)")}
              >
                {t("Focus")}
              </button>
              <button
                type="button"
                className={slGizmoMode === "translate" ? "sl-ws-btn active" : "sl-ws-btn"}
                onClick={() => onDispatchMenuAction("build.tool.move")}
                title={t("Move Tool (Alt+2)")}
              >
                {t("Move")}
              </button>
              <button
                type="button"
                className={slGizmoMode === "rotate" ? "sl-ws-btn active" : "sl-ws-btn"}
                onClick={() => onDispatchMenuAction("build.tool.rotate")}
                title={t("Rotate Tool (Alt+3)")}
              >
                {t("Rotate")}
              </button>
              <button
                type="button"
                className={slGizmoMode === "scale" ? "sl-ws-btn active" : "sl-ws-btn"}
                onClick={() => onDispatchMenuAction("build.tool.scale")}
                title={t("Stretch / Scale Tool")}
              >
                {t("Scale")}
              </button>
              {onCycleGridSnap && (
                <button
                  type="button"
                  className={slGridSnap ? "sl-ws-btn active" : "sl-ws-btn"}
                  onClick={onCycleGridSnap}
                  title={t("Cycle Grid Snap Step")}
                >
                  {t("Snap")}: {slGridSnap ? `${slGridSnap}m` : t("Off")}
                </button>
              )}
            </div>
            <div className="sl-creator-ws-group">
              <button type="button" className="sl-ws-btn" onClick={() => onDispatchMenuAction("build.open")}>
                {t("5-Tab Build")}
              </button>
              <button type="button" className="sl-ws-btn" onClick={() => onDispatchMenuAction("build.upload.glb")}>
                {t("Upload GLB/XML")}
              </button>
              <button type="button" className="sl-ws-btn" onClick={() => onDispatchMenuAction("build.terrain")}>
                {t("Terrain")}
              </button>
              <button
                type="button"
                className="sl-ws-btn"
                onClick={() => onDispatchMenuAction("world.env.regionEditor")}
              >
                {t("Sky & Ocean")}
              </button>
              <button
                type="button"
                className="sl-ws-btn"
                onClick={() => onDispatchMenuAction("world.env.inRealmPanel")}
              >
                {t("Imago Sky/Water")}
              </button>
            </div>
            <div className="sl-creator-ws-right">
              <span className="sl-ws-li">
                LI {landImpactUsed}/{landImpactBudget}
              </span>
              <button
                type="button"
                className="sl-ws-exit"
                onClick={() => onDispatchMenuAction("build.creatorMode")}
              >
                {t("Exit Creator Mode")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Top Menu Bar Right-Click Context Menu (Authentic Firestorm Top Bar Config) */}
      {topBarCtxMenu && (
        <>
          <div className="sl-menu-clickaway" onClick={() => setTopBarCtxMenu(null)} />
          <div
            className="sl-context-list"
            style={{ left: Math.min(topBarCtxMenu.x, window.innerWidth - 220), top: topBarCtxMenu.y + 4, width: 215 }}
          >
            <div className="sl-context-list-title">{t("Top Bar Options")}</div>
            <button
              type="button"
              className="sl-menu-row"
              onClick={() => {
                showroomStore.updateBarPrefs({ showNavBar: !barPrefs.showNavBar });
                setTopBarCtxMenu(null);
              }}
            >
              <span>{t("Show Navigation & Search Bar")}</span>
              <span>{barPrefs.showNavBar ? "✓" : ""}</span>
            </button>
            <button
              type="button"
              className="sl-menu-row"
              onClick={() => {
                showroomStore.updateBarPrefs({ showCoordinates: !barPrefs.showCoordinates });
                setTopBarCtxMenu(null);
              }}
            >
              <span>{t("Show Coordinates")}</span>
              <span>{barPrefs.showCoordinates ? "✓" : ""}</span>
            </button>
            <button
              type="button"
              className="sl-menu-row"
              onClick={() => {
                showroomStore.updateBarPrefs({ showFpsIndicator: !barPrefs.showFpsIndicator });
                setTopBarCtxMenu(null);
              }}
            >
              <span>{t("Show Frames per Second")}</span>
              <span>{barPrefs.showFpsIndicator ? "✓" : ""}</span>
            </button>
          </div>
        </>
      )}

      {openTopMenu && <div className="sl-menu-clickaway" onClick={() => setOpenTopMenu(null)} />}

      {/* ================= FIRESTORM TOP-RIGHT CHICLET BAR ================= */}
      <div className="fs-chiclet-bar" style={{ top: topStackOffset + 8 }} aria-label="Firestorm Chiclet Bar">
        <span className="sl-rig-chip" title={`Active Avatar Driver: ${t(rigInfo.label)}`}>
          {rigInfo.label}
        </span>
        <button
          type="button"
          className={nearbyChatOpen ? "fs-chiclet active" : "fs-chiclet"}
          onClick={() => showroomStore.setNearbyChatOpen(!nearbyChatOpen)}
          title={t("Nearby Chat & Conversations")}
        >
          💬 <span>{nearbyChatHistory.length}</span>
        </button>
        {activeDialog && (
          <span className="fs-chiclet active" title={`Active LSL Dialog: ${activeDialog.objectName}`}>
            📜 1
          </span>
        )}
      </div>

      {/* ================= SL LEFT SIDETOOLBAR (pressed button = blue accent) ================= */}
      {!useMinimalLayout && (
      <nav className="sl-side-floater-bar" aria-label={t("InRealm Side Floater Bar")}>
        {getVisibleSideFloaterItems(isSignedIn).map((item) => {
          const active = activeSideFloater === item.id;
          const label = uiLanguage === "en" ? item.labelEn : item.labelZh;
          const desc = uiLanguage === "en" ? item.descEn : item.descZh;
          return (
            <button
              key={item.id}
              type="button"
              className={getSideFloaterButtonClass(active)}
              aria-pressed={active}
              aria-label={label}
              title={`${label} — ${desc}`}
              onClick={() => handleSideFloaterClick(item.id)}
            >
              <span className="sl-side-floater-icon" aria-hidden="true">{item.icon}</span>
              {active && <span className="sl-side-floater-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>
      )}

      {(activeSideFloater === "people" || activeSideFloater === "conversations") && (
        <SlSideFloaterPanels
          kind={activeSideFloater}
          history={nearbyChatHistory}
          selectedConversation={selectedConversation}
          onSelectConversation={setSelectedConversation}
          chatDraft={chatDraft}
          onChatDraftChange={setChatDraft}
          onSubmitNearbyChat={onSubmitNearbyChat}
          onOpenPeople={() => showroomStore.setActiveSideFloater("people")}
          onOpenConversations={() => showroomStore.setActiveSideFloater("conversations")}
          onClose={closeSideFloater}
        />
      )}

      {minimalShellNode}
      {!useMinimalLayout && (
        <>
      {/* ================= FLOATING FIRESTORM WINDOWS ================= */}
      <SlDialogModal onSelectButton={onDialogButton} />
      <SlPieMenu onAction={onPieAction} landOwnerModeActive={landOwnerModeActive} landOwnerModeAvailable={landOwnerModeAvailable} isSignedIn={isSignedIn} />

      {statsBarOpen && (
        <aside
          className="sl-floater sl-stats-floater"
          data-imago-window="sl-stats"
          style={{ top: topStackOffset + 42 }}
          aria-label={t("Firestorm Statistics Bar")}
        >
          <div className="sl-floater-header">
            <span>{t("Statistics Bar")}</span>
            <button
              type="button"
              data-imago-window-close
              onClick={() => closeSideFloaterIf("stats", () => showroomStore.setStatsBarOpen(false))}
            >
              ✕
            </button>
          </div>
          <div className="sl-stats-rows">
            <div>
              <span>{t("FPS")}</span>
              <strong style={{ color: fpsColor }}>{fps}</strong>
            </div>
            <div>
              <span>{t("Draw Distance")}</span>
              <strong>{drawDistance} m</strong>
            </div>
            <div>
              <span>{t("LOD Factor")}</span>
              <strong>{lodFactor.toFixed(1)}</strong>
            </div>
            <div>
              <span>{t("Draw Calls")}</span>
              <strong>{drawCalls}</strong>
            </div>
            <div>
              <span>{t("Triangles")}</span>
              <strong>{triangles.toLocaleString()}</strong>
            </div>
            <div>
              <span>{t("Textures")}</span>
              <strong>{textures}</strong>
            </div>
            <div>
              <span>{t("Land Impact")}</span>
              <strong>
                {landImpactUsed} / {landImpactBudget}
              </strong>
            </div>
            <div>
              <span>{t("Avatar Rig")}</span>
              <strong>{rigInfo.label}</strong>
            </div>
          </div>
        </aside>
      )}

      {aboutLandOpen && (
        <aside
          className="sl-floater sl-about-land"
          data-imago-window="sl-about-land"
          style={{ top: topStackOffset + 10 }}
          aria-label={t("About Land")}
        >
          <div className="sl-floater-header">
            <span>About Land — {worldTitle}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setAboutLandOpen(false)}>
              ✕
            </button>
          </div>
          <div className="sl-floater-body">
            <div className="sl-slider-row" style={{ marginBottom: 6 }}>
              <div>
                <span>{t("菜单模式")}</span>
                <span>{t(menuMode === "compact" ? "精简" : "经典")}</span>
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className={menuMode === "compact" ? "filter active" : "filter"}
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => toggleMenuMode("compact")}
                >
                  {t("精简（创作折叠）")}
                </button>
                <button
                  type="button"
                  className={menuMode === "classic" ? "filter active" : "filter"}
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => toggleMenuMode("classic")}
                >
                  {t("Firestorm 经典")}
                </button>
              </div>
            </div>
            <div className="sl-kv">
              <span>{t("Parcel Owner")}</span>
              <strong>{t("Imago Showroom Creator")}</strong>
            </div>
            <div className="sl-kv">
              <span>{t("Current Role")}</span>
              <strong>{role.toUpperCase()}</strong>
            </div>
            <div className="sl-kv">
              <span>{t("Land Impact")}</span>
              <strong>
                {landImpactUsed} / {landImpactBudget} LI
              </strong>
            </div>
            <div className="sl-kv">
              <span>{t("Create Objects")}</span>
              <strong>{permissions.allowCreateObjects ? "Allowed" : "Locked 🚫"}</strong>
            </div>
            <div className="sl-kv">
              <span>{t("Edit Terrain")}</span>
              <strong>{permissions.allowTerraform ? "Allowed" : "Locked 🚫"}</strong>
            </div>
            <div className="sl-kv">
              <span>{t("Sky & Ocean")}</span>
              <strong>{permissions.allowEditEnvironment ? "Creator Editable" : "Locked 🔒"}</strong>
            </div>
            <div className="sl-kv">
              <span>{t("Scripts & Sit")}</span>
              <strong>{t("Enabled 📜")}</strong>
            </div>
          </div>
        </aside>
      )}

      {/* Authentic Firestorm Quick Preferences Panel (floater_quickprefs.xml) */}
      {quickPrefsOpen && (
        <aside className="sl-floater sl-quickprefs" data-imago-window="sl-quickprefs" aria-label={t("Imago Quick Preferences")}>
          <div className="sl-floater-header">
            <span>{t("🔥 Quick Preferences")}</span>
            <button
              type="button"
              data-imago-window-close
              onClick={() => closeSideFloaterIf("quickPrefs", () => showroomStore.setQuickPrefsOpen(false))}
            >
              ✕
            </button>
          </div>
          <div className="sl-floater-body">
            <div className="sl-slider-row" style={{ marginBottom: 6 }}>
              <div>
                <span>{t("菜单模式")}</span>
                <span>{t(menuMode === "compact" ? "精简" : "经典")}</span>
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className={menuMode === "compact" ? "filter active" : "filter"}
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => toggleMenuMode("compact")}
                >
                  {t("精简（创作折叠）")}
                </button>
                <button
                  type="button"
                  className={menuMode === "classic" ? "filter active" : "filter"}
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => toggleMenuMode("classic")}
                >
                  {t("Firestorm 经典")}
                </button>
              </div>
            </div>
            <div className="sl-slider-row">
              <div>
                <span>{t("Draw Distance")}</span>
                <span>{drawDistance} m</span>
              </div>
              <input
                type="range"
                min={32}
                max={512}
                step={16}
                value={drawDistance}
                onChange={(e) => showroomStore.setDrawDistance(Number(e.target.value))}
              />
            </div>

            <div className="sl-slider-row">
              <div>
                <span>{t("LOD Factor")}</span>
                <span>{lodFactor.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={1.0}
                max={4.0}
                step={0.1}
                value={lodFactor}
                onChange={(e) => showroomStore.setLodFactor(Number(e.target.value))}
              />
            </div>

            <div className="sl-slider-row">
              <div>
                <span>{t("Hover Height (FS 7.2+)")}</span>
                <span>{hoverHeight.toFixed(2)} m</span>
              </div>
              <input
                type="range"
                min={-3.0}
                max={3.0}
                step={0.02}
                value={hoverHeight}
                onChange={(e) => showroomStore.setHoverHeight(Number(e.target.value))}
              />
            </div>

            <div className="sl-menu-divider" />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <label className="sl-check-row" style={{ flex: 1 }}>
                <span>{t("Personal Lighting (Local)")}</span>
                <input
                  type="checkbox"
                  checked={personalLightEnabled}
                  onChange={(e) => {
                    showroomStore.updatePersonalLighting({ personalLightEnabled: e.target.checked });
                    onPersonalLightingChange(e.target.checked, personalLightIntensity, personalLightAzimuth);
                  }}
                />
              </label>
              <button
                type="button"
                className="fs-nav-icon-btn"
                title={t("Reset to Shared Environment")}
                onClick={() => {
                  showroomStore.updatePersonalLighting({
                    personalLightEnabled: false,
                    personalLightIntensity: 1.15,
                    personalLightAzimuth: 35,
                  });
                  onPersonalLightingChange(false, 1.15, 35);
                }}
              >
                ✕
              </button>
            </div>

            <div className="sl-slider-row">
              <div>
                <span>{t("Light Intensity")}</span>
                <span>{personalLightIntensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.0}
                step={0.05}
                value={personalLightIntensity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  showroomStore.updatePersonalLighting({ personalLightEnabled: true, personalLightIntensity: val });
                  onPersonalLightingChange(true, val, personalLightAzimuth);
                }}
              />
            </div>

            <div className="sl-slider-row">
              <div>
                <span>{t("Light Azimuth")}</span>
                <span>{Math.round(personalLightAzimuth)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={personalLightAzimuth}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  showroomStore.updatePersonalLighting({ personalLightEnabled: true, personalLightAzimuth: val });
                  onPersonalLightingChange(true, personalLightIntensity, val);
                }}
              />
            </div>

            <div className="sl-menu-divider" />

            <label className="sl-check-row">
              <span>{t("Use Radial Pie Menu (Right-Click)")}</span>
              <input
                type="checkbox"
                checked={usePieMenu}
                onChange={(e) => showroomStore.setUsePieMenu(e.target.checked)}
              />
            </label>
            <label className="sl-check-row">
              <span>{t("Pose Stand (Freeze for Skin/Shape)")}</span>
              <input
                type="checkbox"
                checked={poseStandActive}
                onChange={() => {
                  onDispatchMenuAction("me.appearance.poseStand");
                }}
              />
            </label>
            {derenderedObjectIds.length > 0 && (
              <button
                type="button"
                className="filter"
                style={{ width: "100%", marginTop: 6, fontSize: 11 }}
                onClick={() => showroomStore.restoreDerenderedObjects()}
              >
                {t("恢复本地隐藏物体")} ({derenderedObjectIds.length})
              </button>
            )}
          </div>
        </aside>
      )}

      {/* Right-Side Creator Texture/Applier HUD Attachment Slot */}
      {activeCreatorHud && (
        <aside className="sl-floater sl-creator-hud" data-imago-window="sl-creator-hud" aria-label={t("Creator Texture HUD")}>
          <div className="sl-floater-header">
            <span>HUD · {activeCreatorHud.title}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setActiveCreatorHud(null)}>
              ✕
            </button>
          </div>
          <div className="sl-hud-swatches">
            {activeCreatorHud.swatches.map((sw) => (
              <button
                key={sw.id}
                type="button"
                className="sl-hud-swatch-btn"
                onClick={() => onApplyHudSwatch(activeCreatorHud.objectId, sw.id, sw.label, sw.colorHex)}
              >
                {sw.colorHex && (
                  <span className="sl-hud-swatch-dot" style={{ backgroundColor: sw.colorHex }} />
                )}
                <span>{sw.label}</span>
              </button>
            ))}
          </div>
        </aside>
      )}

      {/* ================= AUTHENTIC FIRESTORM BOTTOM TOOLBAR ================= */}
      <footer className="sl-bottom-dock" aria-label={t("Firestorm Bottom Toolbar")}>
        <div className="sl-nearby-chat-box">
          {nearbyChatOpen && (
            <div className="sl-nearby-chat-log" role="log" aria-live="polite">
              {nearbyChatHistory.map((m) => (
                <div key={m.id} className={m.isSystem ? "sl-chat-line sys" : "sl-chat-line"}>
                  <span className="sl-chat-time">[{m.time}]</span>{" "}
                  <strong>{m.sender}:</strong> {m.text}
                </div>
              ))}
            </div>
          )}
          <form
            className="sl-nearby-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatDraft.trim()) return;
              onSubmitNearbyChat(chatDraft);
              setChatDraft("");
            }}
          >
            <button
              type="button"
              className={nearbyChatOpen ? "sl-dock-chip active" : "sl-dock-chip"}
              onClick={() => showroomStore.setNearbyChatOpen(!nearbyChatOpen)}
              title={t("Toggle Local Chat History (Alt+H)")}
            >
              💬
            </button>
            <input
              type="text"
              className="sl-nearby-chat-input"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder={t("To Nearby Chat (or /1 command)...")}
            />
          </form>
        </div>

        {/* Unified Firestorm Bottom Toolbar Buttons (same layout for Player & Creator, permission-gated) */}
        <div className="sl-dock-actions">
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("comm.conversations")}
            title={t("Conversations & Voice")}
          >
            {t("Chat")}
          </button>
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("comm.voice")}
            title={t("Speak / Voice Controls")}
          >
            {t("Speak")}
          </button>
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("world.map")}
            title={t("World Map & Destinations (Alt+M)")}
          >
            {t("Map")}
          </button>
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("me.profile")}
            title={t("Avatar Profile")}
          >
            {t("Profile")}
          </button>
          <button
            type="button"
            className={isFlying ? "sl-dock-chip active" : "sl-dock-chip"}
            onClick={() => onDispatchMenuAction("me.movement.fly")}
            title={t("Walk / Run / Fly (F)")}
          >
            {t(isFlying ? "Stop Fly" : "Move")}
          </button>
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("me.camera")}
            title={t("Camera Controls")}
          >
            {t("Camera")}
          </button>
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("me.appearance.outfit")}
            title={t("Appearance & RuthAndRoth/Max Outfit")}
          >
            {t("Appearance")}
          </button>
          {isActionVisible("content.inventory") && (
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("content.inventory")}
            title={t("Inventory (Alt+I)")}
          >
            {t("Inventory")}
          </button>
          )}
          {isActionVisible("adv.snapshot") && (
          <button
            type="button"
            className="sl-dock-chip"
            onClick={() => onDispatchMenuAction("adv.snapshot")}
            title={t("Snapshot (Alt+S)")}
          >
            {t("Snapshot")}
          </button>
          )}

          {/* Creator-gated tools at fixed Firestorm positions */}
          {isActionVisible("build.open") && (
          <button
            type="button"
            aria-disabled={!permissions.allowCreateObjects}
            className={permissions.allowCreateObjects ? "sl-dock-chip creator" : "sl-dock-chip locked"}
            onClick={() => {
              if (!permissions.allowCreateObjects) {
                showPermissionGuide(t("建造"));
                return;
              }
              onDispatchMenuAction("build.open");
            }}
            title={
              permissions.allowCreateObjects
                ? `${t("Build Floater")} (Ctrl+B) · LI ${landImpactUsed}/${landImpactBudget}`
                : t("Build locked: edit on your own land or apply for Creator promotion (top-right badge)")
            }
          >
            {permissions.allowCreateObjects ? `${t("Build")} · LI ${landImpactUsed}` : `${t("Build")} 🔒`}
          </button>
          )}
          {isActionVisible("build.terrain") && (
          <button
            type="button"
            aria-disabled={!permissions.allowTerraform && !landOwnerModeAvailable}
            className={permissions.allowTerraform || landOwnerModeAvailable ? "sl-dock-chip creator" : "sl-dock-chip locked"}
            onClick={() => {
              if (!permissions.allowTerraform && !landOwnerModeAvailable) {
                showPermissionGuide(t("土地"));
                return;
              }
              onDispatchMenuAction(role === "player" && !landOwnerModeActive ? "build.creatorMode" : "build.terrain");
            }}
            title={
              permissions.allowTerraform
                ? t("Land / Terrain Editor (Ctrl+5)")
                : landOwnerModeAvailable
                  ? t("Enter Land Owner Creator Mode to edit this land")
                  : t("Land locked: edit your own land or apply for Creator promotion (top-right badge)")
            }
          >
            {permissions.allowTerraform ? t("Land") : landOwnerModeAvailable ? t(landOwnerModeActive ? "Land" : "Land Owner") : `${t("Land")} 🔒`}
          </button>
          )}
          {isActionVisible("world.env.regionEditor") && (
          <button
            type="button"
            aria-disabled={!permissions.allowEditEnvironment}
            className={permissions.allowEditEnvironment ? "sl-dock-chip creator" : "sl-dock-chip locked"}
            onClick={() => {
              if (!permissions.allowEditEnvironment) {
                showPermissionGuide(t("环境"));
                return;
              }
              onDispatchMenuAction("world.env.regionEditor");
            }}
            title={
              permissions.allowEditEnvironment
                ? t("Region Sky & Ocean Environment Editor")
                : t("Env locked: edit your own land or apply for Creator promotion (top-right badge)")
            }
          >
            {permissions.allowEditEnvironment ? t("Env") : `${t("Env")} 🔒`}
          </button>
          )}
        </div>

        {/* Iconic Far-Right Firestorm Quick Preferences Button */}
        <button
          type="button"
          className={quickPrefsOpen ? "fs-quickprefs-btn active" : "fs-quickprefs-btn"}
          onClick={() => {
            if (quickPrefsOpen) closeSideFloaterIf("quickPrefs", () => showroomStore.setQuickPrefsOpen(false));
            else handleSideFloaterClick("quickPrefs");
          }}
          title={t("Firestorm Quick Preferences (Alt+P)")}
        >
          {t("🔥 Quick Prefs")}
        </button>
      </footer>
        </>
      )}
    </div>
  );
}
