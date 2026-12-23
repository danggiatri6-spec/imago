import { type AppLanguage, getCurrentAppLanguage, saveAppLanguage, setCurrentAppLanguage, t } from "../../i18n";
import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import { BottomLeftChatBar, type BottomChatMenuTab } from "./BottomLeftChatBar";
import type { AvatarRenderStyleId } from "../avatar/avatarStyleConverter";
import type { WorldFilterId } from "../environment/environmentConfig";
import { WORLD_FILTER_OPTIONS } from "../environment/WorldFilterPostProcess";
import type { SpaceTierId } from "../social/SpaceAndSafetyPanel";
import { buildHeatLeaderboard, DIRECTORY_PLACES, getPlaceHeatScore, isHeatmapEnabledTier, isWorldMapAndSearchEligibleTier, rankPlacesBySort, type DirectoryPlace, type FavoriteItem, type HeatCategory, type PlaceSortMode } from "../social/favoritesAndSearch";
import {
  CHATROOM_SUGGESTED_FRIENDS,
  type ChatroomAccessPolicy,
  type ChatroomVisibility,
} from "../social/chatroomAccess";
import type { LandParcel } from "../terrain/terrainEngine";
import {
  type ActionWheelItem,
  createInitialMobileMenuTreeState,
  DEFAULT_MOBILE_CONTROLS_CONFIG,
  expandQuickToMain,
  getActionWheelItemLabel,
  getActiveActionWheelItems,
  getMainMenuTabLabel,
  getQuickMenuTabLabel,
  MAIN_MENU_TABS,
  type MobileControlsConfig,
  type MobileMenuTreeState,
  type MobileStance,
  openActionRadial,
  QUICK_MENU_TABS,
  type QuickMenuTabId,
  toggleQuickMenu,
} from "./vrchatMobileMenuTree";

export interface MobileTouchInputState {
  /** -1 (left) to +1 (right) */
  moveX: number;
  /** -1 (backward) to +1 (forward) */
  moveZ: number;
  /** True when stick is pushed to outer sprint ring */
  sprint: boolean;
  /** Accumulated zoom delta consumed by SlCameraController */
  zoomDelta: number;
  /** VRChat Mobile posture: stand / crouch / prone */
  stance: MobileStance;
  /** Speed multiplier controlled by joystick long-press slider (0.3..2.5) */
  speedScale: number;
  jumpNonce: number;
  jumpCharging: boolean;
  flying: boolean;
  flyDown?: boolean;
}

export function createEmptyMobileTouchInput(): MobileTouchInputState {
  return { moveX: 0, moveZ: 0, sprint: false, zoomDelta: 0, stance: "stand", speedScale: 1, jumpNonce: 0, jumpCharging: false, flying: false, flyDown: false };
}

export type MobilePanelId = "space" | "favorites" | "capture" | "env" | "search" | "chat" | "camera";

export interface MobileTouchOverlayProps {
  visible: boolean;
  mobileInputRef: MutableRefObject<MobileTouchInputState>;
  placeTitle?: string;
  spaceTier: SpaceTierId;
  activePanel: MobilePanelId | null;
  voiceLive?: boolean;
  onVoiceLiveChange?: (live: boolean) => void;
  onLocalChatEmit?: (text: string) => void;
  topDownActive: boolean;
  landEditActive?: boolean;
  avatarStyle?: AvatarRenderStyleId;
  animeBeautyFilter?: boolean;
  onToggleAnimeBeautyFilter?: () => void;
  peerCount?: number;
  favorites?: FavoriteItem[];
  mirrorMode?: "off" | "low" | "high";
  onSelectPanel: (panel: MobilePanelId) => void;
  onEnterChatroom?: () => void;
  onOpenAvatarStudio?: () => void;
  parcels?: LandParcel[];
  ownerDisplayName?: string;
  chatroomPolicy?: ChatroomAccessPolicy;
  onUpdateChatroomPolicy?: (next: ChatroomAccessPolicy) => void;
  onTeleportLandParcel?: (parcel: LandParcel) => void;
  onUpdateLandParcel?: (id: string, patch: Partial<LandParcel>) => void;
  onClaimLandParcel?: (id: string) => void;
  safeModeEnabled?: boolean;
  personalSpaceBubble?: boolean;
  onTogglePersonalSpaceBubble?: (enabled: boolean) => void;
  onToggleMirror?: () => void;
  onFocusMirrorView?: () => void;
  onTeleportFavorite?: (fav: FavoriteItem) => void;
  onTeleportPlace?: (place: DirectoryPlace) => void;
  onQuickWave: () => void;
  onTriggerGesture?: (gesture: "wave" | "cheer" | "clap" | "idle") => void;
  onChangeAvatarStyle?: (style: AvatarRenderStyleId) => void;
  onBookmarkLandmark?: () => void;
  onToggleLandEdit?: () => void;
  onOpenCreatorMenu?: () => void;
  onToggleDecorate: () => void;
  onRespawn?: () => void;
  onToggleSafeMode?: (enabled: boolean) => void;
  onEnterPureChat?: () => void;
  onReturnToLobby?: () => void;
  videoJoystickOnly?: boolean;
  onOpenViewpointMenu?: () => void;
  worldFilter?: WorldFilterId;
  onChangeWorldFilter?: (filter: WorldFilterId) => void;
  worldFilterStrength?: number;
  onChangeWorldFilterStrength?: (value: number) => void;
  avatarFilterStrength?: number;
  onChangeAvatarFilterStrength?: (value: number) => void;
  autoExitRemainingSec?: number | null;
  onSetAutoExitMinutes?: (minutes: number) => void;
  onSwitchToDesktop?: () => void;
  dismissNonce?: number;
  acceptedFriends?: Array<{ userId: string; displayName: string }>;
  onOpenPeerProfile?: (peer: {
    userId: string;
    displayName: string;
    bio?: string;
    accentColor?: string;
    isAi?: boolean;
  }) => void;
}

const STICK_RADIUS = 46;
const LONG_PRESS_MS = 680;
const DOUBLE_TAP_MS = 300;

function formatClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/**
 * VRChat-Mobile Faithful 3-Tier Menu Tree & Ergonomic Touch HUD:
 * - Layer 0: Minimal HUD (Floating Thumbstick + Auto Walk, Jump/Crouch-Prone, Mic, Menu tap/hold)
 * - Layer 1: Quick Menu (Widgets, Header + Clock + Expand, Launch Pad, 6 Tabs w/ double-tap expand, Wings, Mic/SafeMode)
 * - Layer 2: Action Menu (6-Sector Radial Wheel w/ submenu memory & Back center hub)
 * - Layer 3: Main Menu (Full-screen 5 Content Tabs + Header tools)
 */
export function MobileTouchOverlay({
  visible,
  mobileInputRef,
  placeTitle = "WORLD 空间",
  spaceTier,
  activePanel,
  voiceLive = false,
  onVoiceLiveChange,
  onLocalChatEmit,
  topDownActive,
  landEditActive = false,
  avatarStyle = "realistic",
  animeBeautyFilter = false,
  onToggleAnimeBeautyFilter,
  peerCount = 1,
  favorites = [],
  mirrorMode = "off",
  onSelectPanel,
  onEnterChatroom,
  onOpenAvatarStudio,
  parcels = [],
  ownerDisplayName = "访客",
  chatroomPolicy,
  onUpdateChatroomPolicy,
  onTeleportLandParcel,
  onUpdateLandParcel,
  onClaimLandParcel,
  safeModeEnabled = false,
  personalSpaceBubble = false,
  onTogglePersonalSpaceBubble,
  onToggleMirror,
  onFocusMirrorView,
  onTeleportFavorite,
  onTeleportPlace,
  onQuickWave,
  onTriggerGesture,
  onChangeAvatarStyle,
  onBookmarkLandmark,
  onToggleLandEdit,
  onOpenCreatorMenu,
  onToggleDecorate,
  onRespawn,
  onToggleSafeMode,
  onEnterPureChat,
  onReturnToLobby,
  videoJoystickOnly = false,
  onOpenViewpointMenu,
  worldFilter = "none",
  onChangeWorldFilter,
  worldFilterStrength = 1.0,
  onChangeWorldFilterStrength,
  avatarFilterStrength = 1.0,
  onChangeAvatarFilterStrength,
  autoExitRemainingSec = null,
  onSetAutoExitMinutes,
  onSwitchToDesktop,
  dismissNonce,
  acceptedFriends,
  onOpenPeerProfile,
}: MobileTouchOverlayProps) {
  const [language, setLanguage] = useState<AppLanguage>(() => getCurrentAppLanguage());
  const isEn = language === "en";
  const L = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);
  useEffect(() => {
    const syncLang = () => setLanguage(getCurrentAppLanguage());
    window.addEventListener("imago-language-change", syncLang);
    return () => window.removeEventListener("imago-language-change", syncLang);
  }, []);
  const handleSetLanguage = useCallback((next: AppLanguage) => {
    saveAppLanguage(next);
    setCurrentAppLanguage(next);
    setLanguage(next);
  }, []);

  const [menuState, setMenuState] = useState<MobileMenuTreeState>(createInitialMobileMenuTreeState);

  useEffect(() => {
    if (!dismissNonce) return;
    setMenuState((prev) => ({ ...prev, layer: "closed" }));
  }, [dismissNonce]);
  const [controlsCfg, setControlsCfg] = useState<MobileControlsConfig>(DEFAULT_MOBILE_CONTROLS_CONFIG);
  const [stance, setStance] = useState<MobileStance>("stand");
  const [speedScale, setSpeedScale] = useState(1);
  const [speedSliderOpen, setSpeedSliderOpen] = useState(false);
  const [flyActive, setFlyActive] = useState(false);
  const [bottomChatInputOpen, setBottomChatInputOpen] = useState(false);
  const [bottomChatTab, setBottomChatTab] = useState<BottomChatMenuTab>("closed");
  const [heatLeaderboardKind, setHeatLeaderboardKind] = useState<HeatCategory>("romantic");
  const [directorySortMode, setDirectorySortMode] = useState<PlaceSortMode>("popularity");
  const [stancePickerOpen, setStancePickerOpen] = useState(false);
  const [menuHoldChooserOpen, setMenuHoldChooserOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"controls" | "env" | "timer" | "filter" | null>(null);
  const [autoWalkActive, setAutoWalkActive] = useState(false);
  const [clockText, setClockText] = useState<string>(formatClock);
  const [landmarkSubView, setLandmarkSubView] = useState<"menu" | "my-room" | "my-land" | "favorites">("menu");
  const [customChatroomVisitor, setCustomChatroomVisitor] = useState("");
  const [hoveredSectorIdx, setHoveredSectorIdx] = useState<number | null>(null);

  useEffect(() => {
    mobileInputRef.current.stance = stance;
  }, [stance, mobileInputRef]);

  const [knob, setKnob] = useState<{
    x: number;
    y: number;
    active: boolean;
    sprint: boolean;
    floatOffsetX: number;
    floatOffsetY: number;
  }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
    floatOffsetX: 0,
    floatOffsetY: 0,
  });

  const stickOriginRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastStickTapRef = useRef<number>(0);
  const lastTabTapRef = useRef<{ id: QuickMenuTabId; ts: number } | null>(null);
  const menuHoldTimerRef = useRef<number | null>(null);
  const menuLongPressedRef = useRef(false);
  const jumpHoldTimerRef = useRef<number | null>(null);
  const stickHoldTimerRef = useRef<number | null>(null);
  const stickStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const jumpLongPressedRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setClockText(formatClock()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const updateStickFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const origin = stickOriginRef.current;
      if (!origin) return;
      const dx = clientX - origin.x;
      const dy = clientY - origin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, STICK_RADIUS);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      const normX = kx / STICK_RADIUS;
      const normZ = -ky / STICK_RADIUS;
      const sprint = clamped >= STICK_RADIUS * 0.82;

      mobileInputRef.current.moveX = Math.abs(normX) < 0.08 ? 0 : normX;
      mobileInputRef.current.moveZ = Math.abs(normZ) < 0.08 ? 0 : normZ;
      mobileInputRef.current.sprint = sprint;
      setKnob((prev) => ({ ...prev, x: kx, y: ky, active: true, sprint }));
    },
    [mobileInputRef],
  );

  const resetStick = useCallback(() => {
    if (stickHoldTimerRef.current !== null) {
      window.clearTimeout(stickHoldTimerRef.current);
      stickHoldTimerRef.current = null;
    }
    stickStartPosRef.current = null;
    stickOriginRef.current = null;
    pointerIdRef.current = null;
    if (!autoWalkActive) {
      mobileInputRef.current.moveX = 0;
      mobileInputRef.current.moveZ = 0;
      mobileInputRef.current.sprint = false;
    }
    setKnob({ x: 0, y: 0, active: false, sprint: false, floatOffsetX: 0, floatOffsetY: 0 });
  }, [mobileInputRef, autoWalkActive]);

  useEffect(() => {
    if (!autoWalkActive) return;
    mobileInputRef.current.moveX = 0;
    mobileInputRef.current.moveZ = 0.85;
    mobileInputRef.current.sprint = false;
    return () => {
      mobileInputRef.current.moveZ = 0;
    };
  }, [autoWalkActive, mobileInputRef]);

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
      e.preventDefault();
      updateStickFromClient(e.clientX, e.clientY);
    };
    const handleWindowPointerUp = (e: PointerEvent) => {
      if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
      resetStick();
    };
    window.addEventListener("pointermove", handleWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerUp);
    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerUp);
    };
  }, [updateStickFromClient, resetStick]);

  useEffect(() => {
    if (!visible || activePanel) {
      setAutoWalkActive(false);
      resetStick();
      if (activePanel) {
        setMenuState((prev) => ({ ...prev, layer: "closed" }));
        setMenuHoldChooserOpen(false);
        setStancePickerOpen(false);
      }
    }
  }, [visible, activePanel, resetStick]);

  if (!visible) return null;

  const spaceBadge = spaceTier === "chatroom" || spaceTier === "room" ? L("🏠 我的房间", "🏠 My Room") : spaceTier === "town" ? "🏙️ Town" : spaceTier === "residential" ? L("🏘️ 住宅区", "🏘️ Residential") : spaceTier === "sandbox" ? "🧱 Sandbox 1024㎡" : spaceTier === "anna" ? "🏝️ Anna 512㎡" : L("🏝️ 私人岛屿", "🏝️ Private Island");

  const closeAllMenus = () => {
    setMenuState((prev) => ({ ...prev, layer: "closed" }));
    setMenuHoldChooserOpen(false);
    setStancePickerOpen(false);
  };

  const openPanelAndClose = (panel: MobilePanelId) => {
    closeAllMenus();
    onSelectPanel(panel);
  };

  const handleToggleSafeMode = () => {
    const next = !controlsCfg.safeMode;
    setControlsCfg((prev) => ({ ...prev, safeMode: next }));
    onToggleSafeMode?.(next);
  };

  const handleToggleEarmuff = () => {
    setControlsCfg((prev) => ({ ...prev, earmuffMode: !prev.earmuffMode }));
  };

  const handleQuickTabClick = (tabId: QuickMenuTabId) => {
    const now = Date.now();
    const last = lastTabTapRef.current;
    if (last && last.id === tabId && now - last.ts <= DOUBLE_TAP_MS) {
      lastTabTapRef.current = null;
      setMenuState((prev) => expandQuickToMain({ ...prev, quickTab: tabId }));
      return;
    }
    lastTabTapRef.current = { id: tabId, ts: now };
    setMenuState((prev) => ({ ...prev, quickTab: tabId }));
  };

  const executeActionWheelItem = (item: ActionWheelItem) => {
    if (item.actionType === "submenu" && item.submenuId && item.submenuId !== "mirror") {
      setMenuState((prev) => ({ ...prev, actionSubmenu: item.submenuId as Exclude<typeof item.submenuId, "mirror"> }));
      return;
    }
    switch (item.command) {
      case "gesture:wave":
        onQuickWave();
        closeAllMenus();
        break;
      case "gesture:cheer":
        onTriggerGesture ? onTriggerGesture("cheer") : onQuickWave();
        closeAllMenus();
        break;
      case "gesture:clap":
        onTriggerGesture ? onTriggerGesture("clap") : onQuickWave();
        closeAllMenus();
        break;
      case "gesture:reset":
        onTriggerGesture?.("idle");
        setStance("stand");
        closeAllMenus();
        break;
      case "stance:crouch":
        setStance("crouch");
        closeAllMenus();
        break;
      case "stance:prone":
        setStance("prone");
        closeAllMenus();
        break;
      case "style:realistic":
        onChangeAvatarStyle?.("realistic");
        closeAllMenus();
        break;
      case "style:semi-realistic":
        onChangeAvatarStyle?.("semi-realistic");
        closeAllMenus();
        break;
      case "style:comic":
        onChangeAvatarStyle?.("comic");
        closeAllMenus();
        break;
      case "panel:profile":
        setMenuState((prev) => expandQuickToMain(prev, "avatar-studio"));
        break;
      case "toggle:mirror":
        onToggleMirror?.();
        onFocusMirrorView?.();
        closeAllMenus();
        break;
      case "panel:camera":
        if (onOpenViewpointMenu) {
          closeAllMenus();
          onOpenViewpointMenu();
        } else {
          openPanelAndClose("camera");
        }
        break;
      case "panel:space":
        openPanelAndClose("space");
        break;
      case "panel:chat":
        openPanelAndClose("chat");
        break;
      case "toggle:decorate":
        closeAllMenus();
        onToggleDecorate();
        break;
      case "panel:favorites":
        openPanelAndClose("favorites");
        break;
      case "panel:capture":
        openPanelAndClose("capture");
        break;
      case "panel:env":
        openPanelAndClose("env");
        break;
      case "action:bookmark":
        closeAllMenus();
        onBookmarkLandmark?.();
        break;
      case "action:pure-chat":
        closeAllMenus();
        onEnterPureChat?.();
        break;
      case "toggle:safe-mode":
        handleToggleSafeMode();
        closeAllMenus();
        break;
      case "toggle:earmuff":
        handleToggleEarmuff();
        closeAllMenus();
        break;
      case "action:respawn":
        closeAllMenus();
        onRespawn?.();
        break;
      case "open:main-menu":
        setMenuState((prev) => expandQuickToMain(prev, "world-directory"));
        break;
      default:
        closeAllMenus();
    }
  };

  const activeWheelItems = getActiveActionWheelItems(menuState.actionSubmenu);
  const wheelRadius = 96;

  return (
    <>
      {!videoJoystickOnly && (
      <>
      {/* Layer 0: VRChat Mobile Top-Right Minimal HUD (Search + Menu Tap/Hold) */}
      <div className="vrc-mob-top-right" aria-label="VRChat Mobile HUD Bar">
        <button
          type="button"
          className={activePanel === "search" ? "vrc-mob-pill active" : "vrc-mob-pill"}
          onClick={() => openPanelAndClose("search")}
          title={L("搜索世界与地点", "Search worlds & places")}
          aria-label={t("搜索")}
        >
          🔍
        </button>
        <button
          type="button"
          className={menuState.layer !== "closed" ? "vrc-mob-pill active" : "vrc-mob-pill"}
          onPointerDown={() => {
            menuLongPressedRef.current = false;
            if (menuHoldTimerRef.current) window.clearTimeout(menuHoldTimerRef.current);
            menuHoldTimerRef.current = window.setTimeout(() => {
              menuLongPressedRef.current = true;
              setMenuHoldChooserOpen(true);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={() => {
            if (menuHoldTimerRef.current) {
              window.clearTimeout(menuHoldTimerRef.current);
              menuHoldTimerRef.current = null;
            }
            if (!menuLongPressedRef.current) {
              setMenuHoldChooserOpen(false);
              setMenuState((prev) => toggleQuickMenu(prev));
            }
          }}
          onPointerCancel={() => {
            if (menuHoldTimerRef.current) {
              window.clearTimeout(menuHoldTimerRef.current);
              menuHoldTimerRef.current = null;
            }
          }}
          aria-expanded={menuState.layer !== "closed"}
          aria-label={L("菜单", "Menu")}
          title={L("轻点打开 Quick Menu · 长按呼出 Action 轮盘 / 主菜单", "Tap for Quick Menu · Hold for Action Wheel / Main Menu")}
        >
          ☰
        </button>
      </div>

      {/* Long-Press Menu Chooser (Action Menu vs Main Menu) */}
      {menuHoldChooserOpen && !activePanel && (
        <div className="vrc-mob-hold-chooser" role="menu" aria-label={L("长按菜单切换", "Hold menu switcher")}>
          <button
            type="button"
            className="vrc-mob-pill active"
            onClick={() => {
              setMenuHoldChooserOpen(false);
              setMenuState((prev) => openActionRadial(prev));
            }}
          >
            {L("🎡 Action 轮盘", "🎡 Action Wheel")}
          </button>
          <button
            type="button"
            className="vrc-mob-pill"
            onClick={() => {
              setMenuHoldChooserOpen(false);
              setMenuState((prev) => expandQuickToMain(prev, "world-directory"));
            }}
          >
            {L("⤢ Main 主菜单", "⤢ Main Menu")}
          </button>
          <button
            type="button"
            className="vrc-mob-pill"
            onClick={() => setMenuHoldChooserOpen(false)}
          >
            ×
          </button>
        </div>
      )}

      {/* Layer 1: VRChat Quick Menu (Widgets + Header + Wings + 6 Tabs + Persistent Mic/SafeMode) */}
      {menuState.layer === "quick-menu" && !activePanel && (
        <div className="vrc-mob-quick-menu" role="dialog" aria-label={L("Quick Menu 快捷菜单", "Quick Menu")}>
          {/* Active Widgets Banner */}
          {(controlsCfg.safeMode || controlsCfg.earmuffMode || autoWalkActive) && (
            <div className="vrc-mob-widgets">
              {controlsCfg.safeMode && (
                <div className="vrc-mob-widget-pill warn">
                  <span>{L("🛡️ Safe Mode 已开启", "🛡️ Safe Mode Active")}</span>
                  <button type="button" onClick={handleToggleSafeMode}>{L("关闭", "Off")}</button>
                </div>
              )}
              {controlsCfg.earmuffMode && (
                <div className="vrc-mob-widget-pill">
                  <span>{L("🎧 耳罩专注模式", "🎧 Earmuff Focus Mode")}</span>
                  <button type="button" onClick={handleToggleEarmuff}>{L("关闭", "Off")}</button>
                </div>
              )}
              {autoWalkActive && (
                <div className="vrc-mob-widget-pill">
                  <span>{L("🚶 自动前进中", "🚶 Auto Walk Active")}</span>
                  <button type="button" onClick={() => setAutoWalkActive(false)}>{L("停止", "Stop")}</button>
                </div>
              )}
            </div>
          )}

          {/* Header: Profile + Clock + Wings + Expand to Main Menu */}
          <div className="vrc-mob-qm-header">
            <div className="vrc-mob-qm-profile">
              <span className="hud-live-indicator" />
              <strong>{placeTitle}</strong>
              <span className="vrc-mob-clock">{clockText}</span>
            </div>
            <div className="vrc-mob-qm-header-actions">
              <button
                type="button"
                className={menuState.wingsOpen ? "vrc-mob-mini-btn active" : "vrc-mob-mini-btn"}
                onClick={() => setMenuState((prev) => ({ ...prev, wingsOpen: !prev.wingsOpen }))}
                title={L("展开/收起侧翼快捷栏 (Wings)", "Toggle Wings shortcut bar")}
              >
                {menuState.wingsOpen ? L("▾ 侧翼", "▾ Wings") : L("◂ 侧翼", "◂ Wings")}
              </button>
              <button
                type="button"
                className="vrc-mob-mini-btn"
                onClick={() => handleSetLanguage(isEn ? "zh-CN" : "en")}
                title={L("切换界面语言", "Switch language")}
              >
                {isEn ? "🌐 中文" : "🌐 EN"}
              </button>
              <button
                type="button"
                className="vrc-mob-mini-btn"
                onClick={() => setMenuState((prev) => expandQuickToMain(prev))}
                title={L("展开至全屏 Main Menu", "Expand to Full Main Menu")}
              >
                {L("⤢ 主菜单", "⤢ Main")}
              </button>
              {onReturnToLobby && (
                <button
                  type="button"
                  className="vrc-mob-mini-btn"
                  onClick={() => {
                    closeAllMenus();
                    onReturnToLobby();
                  }}
                  title={L("返回 2D 竖屏大厅", "Back to 2D Lobby")}
                >
                  {L("🏠 大厅", "🏠 Lobby")}
                </button>
              )}
              <button type="button" className="sl-minimap-close" onClick={closeAllMenus}>
                ×
              </button>
            </div>
          </div>

          {/* Collapsible Wings Quick Strip */}
          {menuState.wingsOpen && (
            <div className="vrc-mob-wings-strip" aria-label="Quick Menu Wings">
              <button type="button" onClick={() => { onQuickWave(); closeAllMenus(); }}>{L("👋 招手", "👋 Wave")}</button>
              <button type="button" onClick={() => openPanelAndClose("favorites")}>{L("🎒 物品栏", "🎒 Inventory")}</button>
              <button type="button" onClick={() => openPanelAndClose("chat")}>{L("💬 聊天表情", "💬 Chat")}</button>
              <button
                type="button"
                onClick={() => {
                  const next: AvatarRenderStyleId =
                    avatarStyle === "realistic" ? "semi-realistic" : avatarStyle === "semi-realistic" ? "comic" : "realistic";
                  onChangeAvatarStyle?.(next);
                }}
              >
                {L("🎨 切画风", "🎨 Style")}
              </button>
              <button
                type="button"
                onClick={() => setMenuState((prev) => openActionRadial(prev))}
              >
                {L("🎡 轮盘", "🎡 Wheel")}
              </button>
            </div>
          )}

          {/* Quick Menu Tab Body (InRealm 6 Core Tabs: World / Avatar / Social / Inventory / Build / Settings) */}
          <div className="vrc-mob-qm-body">
            {menuState.quickTab === "world" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-info-card">
                  <div>
                    <strong>{placeTitle}</strong>
                    <div className="vrc-mob-muted">{L(`当前世界 · ${spaceBadge} · 在线 ${peerCount} 人`, `Current World · ${spaceBadge} · ${peerCount} Online`)}</div>
                  </div>
                  <button
                    type="button"
                    className="vrc-mob-mini-btn"
                    onClick={() => {
                      closeAllMenus();
                      onBookmarkLandmark?.();
                    }}
                  >
                    {L("📌 收藏地标", "📌 Save Landmark")}
                  </button>
                </div>
                <div className="vrc-mob-qm-grid">
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "world-directory"))}
                  >
                    <span>🔥</span>
                    <small>{L("探索世界", "Explore")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("favorites")}>
                    <span>★</span>
                    <small>{L("收藏世界", "Favorites")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => {
                      setLandmarkSubView("menu");
                      setMenuState((prev) => expandQuickToMain(prev, "landmarks"));
                    }}
                  >
                    <span>📍</span>
                    <small>{L("我的地点", "My Places")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("capture")}>
                    <span>📷</span>
                    <small>{L("拍照/直播", "Photo")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => {
                      if (onOpenViewpointMenu) {
                        closeAllMenus();
                        onOpenViewpointMenu();
                      } else {
                        openPanelAndClose("camera");
                      }
                    }}
                  >
                    <span>👁️</span>
                    <small>{L("视角", "Camera")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => openActionRadial(prev))}
                  >
                    <span>🎡</span>
                    <small>{L("动作轮盘", "Action Wheel")}</small>
                  </button>
                </div>
              </div>
            )}

            {menuState.quickTab === "avatar" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-qm-grid">
                  <button
                    type="button"
                    className={avatarStyle === "realistic" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => onChangeAvatarStyle?.("realistic")}
                  >
                    <span>📷</span>
                    <small>{L("写实人物", "Realistic")}</small>
                  </button>
                  <button
                    type="button"
                    className={avatarStyle === "semi-realistic" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => onChangeAvatarStyle?.("semi-realistic")}
                  >
                    <span>✨</span>
                    <small>{L("半写实", "Semi-Real")}</small>
                  </button>
                  <button
                    type="button"
                    className={avatarStyle === "comic" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => onChangeAvatarStyle?.("comic")}
                  >
                    <span>🗯️</span>
                    <small>{L("漫画风", "Comic")}</small>
                  </button>
                  {onToggleAnimeBeautyFilter && (
                    <button
                      type="button"
                      className={animeBeautyFilter ? "vrc-mob-tile active" : "vrc-mob-tile"}
                      onClick={onToggleAnimeBeautyFilter}
                    >
                      <span>✨</span>
                      <small>{animeBeautyFilter ? L("动漫美颜:开", "Anime Filter: On") : L("动漫美颜塑形", "Anime Filter")}</small>
                    </button>
                  )}
                  <button
                    type="button"
                    className={mirrorMode !== "off" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => {
                      onToggleMirror?.();
                      onFocusMirrorView?.();
                      closeAllMenus();
                    }}
                  >
                    <span>🪞</span>
                    <small>{mirrorMode !== "off" ? L("镜子已开", "Mirror: On") : L("个人镜子", "Mirror")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => openActionRadial({ ...prev, actionSubmenu: "expressions" }))}
                  >
                    <span>💃</span>
                    <small>{L("表情舞蹈", "Emotes")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => {
                      closeAllMenus();
                      onOpenAvatarStudio?.();
                    }}
                  >
                    <span>👗</span>
                    <small>{L("装扮形象", "Appearance")}</small>
                  </button>
                </div>
              </div>
            )}

            {menuState.quickTab === "social" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-qm-grid">
                  <button
                    type="button"
                    className={voiceLive ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => openPanelAndClose("chat")}
                  >
                    <span>💬</span>
                    <small>{voiceLive ? L("连麦聊天中", "Voice Live") : L("聊天与语音", "Chat & Voice")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("space")}>
                    <span>👥</span>
                    <small>{L(`房间人群 (${peerCount})`, `Nearby (${peerCount})`)}</small>
                  </button>
                  <button
                    type="button"
                    className={controlsCfg.safeMode ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={handleToggleSafeMode}
                  >
                    <span>🛡️</span>
                    <small>{controlsCfg.safeMode ? L("安全盾已开", "Shield: On") : L("安全模式", "Safe Mode")}</small>
                  </button>
                  <button
                    type="button"
                    className={controlsCfg.earmuffMode ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={handleToggleEarmuff}
                  >
                    <span>🎧</span>
                    <small>{controlsCfg.earmuffMode ? L("耳罩已开", "Earmuff: On") : L("耳罩模式", "Earmuff")}</small>
                  </button>
                </div>
                {onEnterPureChat && (
                  <button
                    type="button"
                    className="filter"
                    style={{ width: "100%", fontSize: 11, marginTop: 6 }}
                    onClick={() => {
                      closeAllMenus();
                      onEnterPureChat();
                    }}
                  >
                    {L("🔋 进入省电纯聊天模式（暂停 3D）", "🔋 Low-Power Chat Mode (Pause 3D)")}
                  </button>
                )}
              </div>
            )}

            {menuState.quickTab === "inventory" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-qm-grid">
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("favorites")}>
                    <span>🎒</span>
                    <small>{L("随身物品 & 收藏", "Inventory & Favs")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "wardrobe"))}
                  >
                    <span>👗</span>
                    <small>{L("服装管理", "Wardrobe")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "marketplace"))}
                  >
                    <span>🛍️</span>
                    <small>{L("创作者市场", "Marketplace")}</small>
                  </button>
                </div>
              </div>
            )}

            {menuState.quickTab === "build" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-info-card">
                  <span>{L("🔨 手机端私人世界建造 · 轻量布局与氛围", "🔨 Mobile Private World Build · Layout & Atmosphere")}</span>
                </div>
                <div className="vrc-mob-qm-grid">
                  <button
                    type="button"
                    className={topDownActive ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => {
                      closeAllMenus();
                      onToggleDecorate();
                    }}
                  >
                    <span>🛋️</span>
                    <small>{topDownActive ? L("退出家具摆放", "Exit Decor") : L("摆放移动家具", "Place Furniture")}</small>
                  </button>
                  <button
                    type="button"
                    className={landEditActive ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => {
                      closeAllMenus();
                      onToggleLandEdit?.();
                    }}
                  >
                    <span>⛰️</span>
                    <small>{landEditActive ? L("退出编辑地形", "Exit Terrain") : L("编辑地形", "Edit Terrain")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("space")}>
                    <span>🔐</span>
                    <small>{L("私人访问权限", "Access & Privacy")}</small>
                  </button>
                  {onOpenCreatorMenu && (
                    <button
                      type="button"
                      className="vrc-mob-tile"
                      onClick={() => {
                        closeAllMenus();
                        onOpenCreatorMenu();
                      }}
                    >
                      <span>✨</span>
                      <small>{L("创造者菜单 (GLB)", "Creator Menu (GLB)")}</small>
                    </button>
                  )}
                </div>
              </div>
            )}

            {menuState.quickTab === "settings" && (
              <div className="vrc-mob-qm-section" style={{ gap: 6 }}>
                {/* 0. Language / 语言 */}
                <div className="vrc-mob-toggle-row" style={{ marginBottom: 8 }}>
                  <span>{L("🌐 界面语言", "🌐 Language")}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={!isEn ? "vrc-mob-mini-btn active" : "vrc-mob-mini-btn"}
                      onClick={() => handleSetLanguage("zh-CN")}
                    >
                      简体中文
                    </button>
                    <button
                      type="button"
                      className={isEn ? "vrc-mob-mini-btn active" : "vrc-mob-mini-btn"}
                      onClick={() => handleSetLanguage("en")}
                    >
                      English
                    </button>
                  </div>
                </div>
                {/* 1. 操控 */}
                <button
                  type="button"
                  className="vrc-mob-action-btn"
                  aria-expanded={settingsSection === "controls"}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                  onClick={() => setSettingsSection((prev) => (prev === "controls" ? null : "controls"))}
                >
                  <span>{L("🎮 操控", "🎮 Controls")}</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "controls" ? "▲" : "▼"}</span>
                </button>
                {settingsSection === "controls" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "4px 6px 8px", background: "#000000", borderRadius: 10 }}>
                    <label className="vrc-mob-toggle-row">
                      <span>{L("悬浮随手摇杆（Floating Stick）", "Floating Thumbstick")}</span>
                      <input
                        type="checkbox"
                        checked={controlsCfg.floatingThumbstick}
                        onChange={(e) =>
                          setControlsCfg((prev) => ({ ...prev, floatingThumbstick: e.target.checked }))
                        }
                      />
                    </label>
                    <label className="vrc-mob-toggle-row">
                      <span>{L("双击摇杆自动前进（Auto Walk）", "Double-Tap Auto Walk")}</span>
                      <input
                        type="checkbox"
                        checked={controlsCfg.autoWalkEnabled}
                        onChange={(e) =>
                          setControlsCfg((prev) => ({ ...prev, autoWalkEnabled: e.target.checked }))
                        }
                      />
                    </label>
                    <label className="vrc-mob-toggle-row">
                      <span>{L("直触交互（Direct Touch）", "Direct Touch Interaction")}</span>
                      <input
                        type="checkbox"
                        checked={controlsCfg.interactionMode === "direct-touch"}
                        onChange={(e) =>
                          setControlsCfg((prev) => ({
                            ...prev,
                            interactionMode: e.target.checked ? "direct-touch" : "reticle-aim",
                          }))
                        }
                      />
                    </label>
                  </div>
                )}

                {/* 2. 环境 */}
                <button
                  type="button"
                  className="vrc-mob-action-btn"
                  aria-expanded={settingsSection === "env"}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                  onClick={() => setSettingsSection((prev) => (prev === "env" ? null : "env"))}
                >
                  <span>{L("🌤️ 环境", "🌤️ Environment")}</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "env" ? "▲" : "▼"}</span>
                </button>
                {settingsSection === "env" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px", background: "#000000", borderRadius: 10 }}>
                    <button
                      type="button"
                      className="vrc-mob-action-btn"
                      onClick={() => openPanelAndClose("env")}
                    >
                      {L("🌤️ 打开环境设置（天气 / 昼夜 / 水体）", "🌤️ Environment Settings (Weather / Sky / Water)")}
                    </button>
                  </div>
                )}

                {/* 3. 定时 */}
                {onSetAutoExitMinutes && (
                  <>
                    <button
                      type="button"
                      className="vrc-mob-action-btn"
                      aria-expanded={settingsSection === "timer"}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                      onClick={() => setSettingsSection((prev) => (prev === "timer" ? null : "timer"))}
                    >
                      <span>
                        {L("⏱️ 定时", "⏱️ Sleep Timer")}
                        {autoExitRemainingSec !== null && (
                          <span style={{ marginLeft: 8, fontSize: 11, color: "#facc15" }}>
                            ({String(Math.floor(autoExitRemainingSec / 60)).padStart(2, "0")}:
                            {String(autoExitRemainingSec % 60).padStart(2, "0")})
                          </span>
                        )}
                      </span>
                      <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "timer" ? "▲" : "▼"}</span>
                    </button>
                    {settingsSection === "timer" && (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, padding: "6px", background: "#000000", borderRadius: 10 }}>
                        {[
                          { label: L("关闭", "Off"), min: 0 },
                          { label: L("15分钟", "15m"), min: 15 },
                          { label: L("30分钟", "30m"), min: 30 },
                          { label: L("60分钟", "60m"), min: 60 },
                        ].map((preset) => {
                          const active =
                            preset.min === 0
                              ? autoExitRemainingSec === null
                              : autoExitRemainingSec !== null &&
                                Math.ceil(autoExitRemainingSec / 60) === preset.min;
                          return (
                            <button
                              key={preset.min}
                              type="button"
                              className={active ? "vrc-mob-tile active" : "vrc-mob-tile"}
                              style={{ padding: "8px 4px", fontSize: 12 }}
                              onClick={() => onSetAutoExitMinutes(preset.min)}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* 4. 世界滤镜 */}
                {onChangeWorldFilter && (
                  <>
                    <button
                      type="button"
                      className="vrc-mob-action-btn"
                      aria-expanded={settingsSection === "filter"}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                      onClick={() => setSettingsSection((prev) => (prev === "filter" ? null : "filter"))}
                    >
                      <span>{L("🎨 世界滤镜", "🎨 World Filter")}</span>
                      <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "filter" ? "▲" : "▼"}</span>
                    </button>
                    {settingsSection === "filter" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "6px", background: "#000000", borderRadius: 10 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                          {WORLD_FILTER_OPTIONS.map((wf) => {
                            const active = worldFilter === wf.id;
                            return (
                              <button
                                key={wf.id}
                                type="button"
                                className={active ? "vrc-mob-tile active" : "vrc-mob-tile"}
                                style={{ padding: "8px 4px", fontSize: 12 }}
                                onClick={() => onChangeWorldFilter(wf.id)}
                              >
                                {wf.icon} {wf.label}
                              </button>
                            );
                          })}
                        </div>
                        {onChangeWorldFilterStrength && (
                          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#cbd5e1" }}>
                            <span>{L("🌍 世界风格化强度：", "🌍 World Filter Strength: ")}{Math.round(worldFilterStrength * 100)}%</span>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={worldFilterStrength}
                              onChange={(e) => onChangeWorldFilterStrength(Number(e.target.value))}
                            />
                          </label>
                        )}
                        {onChangeAvatarFilterStrength && (
                          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#cbd5e1" }}>
                            <span>{L("🧍 人物风格化强度：", "🧍 Avatar Filter Strength: ")}{Math.round(avatarFilterStrength * 100)}%</span>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={avatarFilterStrength}
                              onChange={(e) => onChangeAvatarFilterStrength(Number(e.target.value))}
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </>
                )}

                {onSwitchToDesktop && (
                  <button
                    type="button"
                    className="vrc-mob-action-btn"
                    onClick={() => {
                      setMenuState((prev) => ({ ...prev, layer: "closed" }));
                      onSwitchToDesktop();
                    }}
                  >
                    {L("💻 切换回桌面端界面", "💻 Switch to Desktop UI")}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Menu Bottom 6 Tabs (Single tap switch, double tap expand to Main Menu) */}
          <div className="vrc-mob-qm-tabs" role="tablist" aria-label="Quick Menu Tabs">
            {QUICK_MENU_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={menuState.quickTab === tab.id}
                className={menuState.quickTab === tab.id ? "vrc-mob-qm-tab active" : "vrc-mob-qm-tab"}
                onClick={() => handleQuickTabClick(tab.id)}
                title={L(`${tab.zhLabel}（双击展开至主菜单）`, `${tab.label} (double-tap for Main Menu)`)}
              >
                <span>{tab.icon}</span>
                <small>{getQuickMenuTabLabel(tab, isEn)}</small>
              </button>
            ))}
          </div>

          {/* Persistent Bottom Safety Bar (Microphone + One-Tap Safe Mode) */}
          <div className="vrc-mob-qm-footer">
            <button
              type="button"
              className={voiceLive ? "vrc-mob-footer-btn active" : "vrc-mob-footer-btn"}
              onClick={() => openPanelAndClose("chat")}
            >
              {voiceLive ? L("🎙️ 麦克风开", "🎙️ Mic On") : L("🔇 麦克风", "🔇 Mic Off")}
            </button>
            <button
              type="button"
              className={controlsCfg.safeMode ? "vrc-mob-footer-btn warn" : "vrc-mob-footer-btn"}
              onClick={handleToggleSafeMode}
            >
              {controlsCfg.safeMode ? L("🛡️ 安全模式：开", "🛡️ Safe Mode: On") : L("🛡️ 安全模式", "🛡️ Safe Mode")}
            </button>
          </div>
        </div>
      )}

      {/* Layer 2: VRChat 6-Sector Action Radial Wheel */}
      {menuState.layer === "action-radial" && !activePanel && (
        <div
          className="vrc-mob-radial-backdrop"
          role="dialog"
          aria-label={L("Action Menu 圆形动作轮盘", "Action Radial Menu")}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAllMenus();
          }}
        >
          <div
            className="vrc-mob-radial-ring"
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const dx = e.clientX - (rect.left + rect.width * 0.5);
              const dy = e.clientY - (rect.top + rect.height * 0.5);
              const dist = Math.hypot(dx, dy);
              if (dist < 38) {
                setHoveredSectorIdx(null);
                return;
              }
              let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
              if (deg < 0) deg += 360;
              const step = 360 / activeWheelItems.length;
              const idx = Math.floor(((deg + step / 2) % 360) / step);
              setHoveredSectorIdx(idx);
            }}
            onPointerUp={() => {
              if (hoveredSectorIdx !== null && activeWheelItems[hoveredSectorIdx]) {
                const picked = activeWheelItems[hoveredSectorIdx];
                setHoveredSectorIdx(null);
                executeActionWheelItem(picked);
              }
            }}
          >
            <div className="vrc-mob-radial-title">
              {menuState.actionSubmenu ? `Action · ${menuState.actionSubmenu.toUpperCase()}` : L("Action 轮盘（滑动松手即触发）", "Action Wheel (Slide & Release)")}
            </div>
            {activeWheelItems.map((item, idx) => {
              const angle = (idx / activeWheelItems.length) * Math.PI * 2 - Math.PI / 2;
              const x = Math.cos(angle) * wheelRadius;
              const y = Math.sin(angle) * wheelRadius;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={hoveredSectorIdx === idx ? "vrc-mob-radial-sector active" : "vrc-mob-radial-sector"}
                  style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
                  onClick={() => executeActionWheelItem(item)}
                >
                  <span className="vrc-mob-radial-icon">{item.icon}</span>
                  <small>{getActionWheelItemLabel(item, isEn)}</small>
                </button>
              );
            })}
            <button
              type="button"
              className="vrc-mob-radial-center"
              onClick={() => {
                if (menuState.actionSubmenu) {
                  setMenuState((prev) => ({ ...prev, actionSubmenu: null }));
                } else {
                  closeAllMenus();
                }
              }}
            >
              {menuState.actionSubmenu ? L("← 返回", "← Back") : L("× 关闭", "× Close")}
            </button>
          </div>
        </div>
      )}

      {/* Layer 3: VRChat Full-Screen Main Menu */}
      {menuState.layer === "main-menu" && !activePanel && (
        <div className="vrc-mob-main-menu" role="dialog" aria-label={L("Main Menu 全屏主菜单", "Main Menu")}>
          <div className="vrc-mob-mm-header">
            <div className="vrc-mob-qm-profile">
              <span className="hud-live-indicator" />
              <strong>{placeTitle}</strong>
              <span className="vrc-mob-clock">{clockText}</span>
            </div>
            <div className="vrc-mob-qm-header-actions">
              <button type="button" className="vrc-mob-mini-btn" onClick={() => openPanelAndClose("search")}>
                {L("🔍 搜索", "🔍 Search")}
              </button>
              <button
                type="button"
                className="vrc-mob-mini-btn"
                onClick={() => setMenuState((prev) => ({ ...prev, layer: "quick-menu" }))}
              >
                {L("⤡ 缩小", "⤡ Minimize")}
              </button>
              <button type="button" className="sl-minimap-close" onClick={closeAllMenus}>
                ×
              </button>
            </div>
          </div>

          <div className="vrc-mob-mm-body">
            {menuState.mainTab === "world-directory" && (
              <>
                {isHeatmapEnabledTier(spaceTier) ? (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: "rgba(15, 23, 42, 0.78)",
                      border: "1px solid rgba(148, 163, 184, 0.25)",
                      marginBottom: 10,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 12, color: "#f8fafc" }}>{L("🔥 热力排行榜（含外部挂接服务器）", "🔥 Heat Leaderboard (Incl. Federated Servers)")}</strong>
                      <div style={{ display: "flex", gap: 4 }}>
                        {(
                          [
                            { id: "romantic", label: L("💘 浪漫热力", "💘 Romance") },
                            { id: "friendship", label: L("🤝 友谊热力", "🤝 Friendship") },
                            { id: "local", label: L("🏙️ 同城热力", "🏙️ Local") },
                          ] as const
                        ).map((tabItem) => (
                          <button
                            key={tabItem.id}
                            type="button"
                            className={heatLeaderboardKind === tabItem.id ? "filter active" : "filter"}
                            style={{ fontSize: 10, padding: "2px 7px" }}
                            onClick={() => setHeatLeaderboardKind(tabItem.id)}
                          >
                            {tabItem.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {buildHeatLeaderboard(heatLeaderboardKind, DIRECTORY_PLACES).map((place, idx) => (
                        <button
                          key={`lb-${place.id}`}
                          type="button"
                          onClick={() => {
                            closeAllMenus();
                            onTeleportPlace?.(place);
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "6px 9px",
                            borderRadius: 9,
                            background: idx === 0 ? "rgba(244, 63, 94, 0.16)" : "rgba(30, 41, 59, 0.72)",
                            border: idx === 0 ? "1px solid rgba(251, 113, 133, 0.45)" : "1px solid rgba(148, 163, 184, 0.2)",
                            color: "#f8fafc",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700 }}>
                              #{idx + 1} {place.name}
                            </div>
                            <div style={{ fontSize: 10, color: "#94a3b8" }}>
                              {place.serverNode ?? L("主星域节点", "Main Grid Node")} · 👥 {place.onlineCount} {L("人在线", "Online")}
                            </div>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: "#fda4af", flexShrink: 0 }}>
                            🔥 {getPlaceHeatScore(place, heatLeaderboardKind)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: "rgba(15, 23, 42, 0.72)",
                      border: "1px solid rgba(148, 163, 184, 0.24)",
                      fontSize: 12,
                      color: "#cbd5e1",
                      marginBottom: 10,
                    }}
                  >
                    {L("🔒 当前位于 Room / 私人岛屿：不进入世界地图与热力排行榜，也不进入世界搜索范围。", "🔒 Private Room / Island: excluded from world map, heat leaderboard, and public search.")}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  <span className="vrc-mob-muted">{L("🌍 世界城镇与住宅区（点击直达）", "🌍 World Towns & Districts (Tap to Teleport)")}</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className={directorySortMode === "popularity" ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setDirectorySortMode("popularity")}
                    >
                      {L("按人气排序", "By Popularity")}
                    </button>
                    <button
                      type="button"
                      className={directorySortMode === "heat" ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setDirectorySortMode("heat")}
                    >
                      {L("按热力排序", "By Heat")}
                    </button>
                  </div>
                </div>
                <div className="vrc-mob-mm-grid">
                  {rankPlacesBySort(
                    DIRECTORY_PLACES.filter((p) => isWorldMapAndSearchEligibleTier(p.spaceTier)),
                    directorySortMode,
                    heatLeaderboardKind,
                  )
                    .map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        className="vrc-mob-mm-card"
                        onClick={() => {
                          closeAllMenus();
                          onTeleportPlace?.(place);
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, width: "100%" }}>
                          <strong>
                            🔥 {place.name} · 👥 {place.onlineCount}
                          </strong>
                        </div>
                        <small>
                          [{place.privacy}] {place.subtitle}
                        </small>
                      </button>
                    ))}
                </div>
                <div className="vrc-mob-mm-grid" style={{ marginTop: 10 }}>
                  <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("favorites")}>
                    <strong>{L("★ 收藏世界与地标", "★ Favorite Worlds & Landmarks")}</strong>
                    <small>{L("快速传送至已收藏的私人世界与景点", "Quickly teleport to saved worlds and landmarks")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-mm-card"
                    onClick={() => {
                      closeAllMenus();
                      onBookmarkLandmark?.();
                    }}
                  >
                    <strong>{L("📌 收藏当前位置", "📌 Bookmark Current Location")}</strong>
                    <small>{L(`将 ${placeTitle} 保存为快捷地标`, `Save ${placeTitle} as a quick landmark`)}</small>
                  </button>
                </div>
                {favorites.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div className="vrc-mob-muted" style={{ marginBottom: 6 }}>{L("常用世界传送（点击直达）", "Quick World Teleports (Tap to Go)")}</div>
                    <div className="vrc-mob-mm-grid">
                      {favorites.slice(0, 4).map((fav) => (
                        <button
                          key={fav.id}
                          type="button"
                          className="vrc-mob-mm-card"
                          onClick={() => {
                            closeAllMenus();
                            onTeleportFavorite?.(fav);
                          }}
                        >
                          <strong>📍 {fav.name}</strong>
                          <small>{fav.subtitle || fav.category}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {menuState.mainTab === "landmarks" && (() => {
              const landmarkFavs = favorites.filter((f) => f.category === "landmark");
              const ownedParcels = parcels.filter(
                (p) =>
                  !p.forSale &&
                  p.owner !== "Available" &&
                  p.owner !== "WORLD Estates",
              );
              const availableParcels = parcels.filter(
                (p) => p.forSale || p.owner === "Available",
              );

              if (landmarkSubView === "menu") {
                return (
                  <div className="vrc-mob-mm-grid">
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => setLandmarkSubView("my-room")}
                    >
                      <strong>{L("🛋️ 我的房间", "🛋️ My Room")}</strong>
                      <small>{L("安全设置与传送", "Privacy settings & teleport")}</small>
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => setLandmarkSubView("my-land")}
                    >
                      <strong>{L(`🏝️ 我的土地 (${ownedParcels.length})`, `🏝️ My Land (${ownedParcels.length})`)}</strong>
                      <small>{L("根据名下已拥有土地进行权限设置与传送", "Configure permissions and teleport to your parcels")}</small>
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => setLandmarkSubView("favorites")}
                    >
                      <strong>{L(`★ 收藏地点 (${landmarkFavs.length})`, `★ Saved Places (${landmarkFavs.length})`)}</strong>
                      <small>{L("查看并一键传送至已收藏的地标地点", "Browse and teleport to saved landmarks")}</small>
                    </button>
                  </div>
                );
              }

              if (landmarkSubView === "my-room") {
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <button
                        type="button"
                        className="vrc-mob-mini-btn"
                        onClick={() => setLandmarkSubView("menu")}
                      >
                        {L("← 返回地标", "← Back to Landmarks")}
                      </button>
                      <strong style={{ fontSize: 13 }}>{L("🛋️ 我的房间", "🛋️ My Room")}</strong>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.72)",
                        border: "1px solid rgba(148, 163, 184, 0.25)",
                        borderRadius: 12,
                        padding: 10,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                        {L("🔐 安全设置", "🔐 Security Settings")}
                      </div>
                      {chatroomPolicy && onUpdateChatroomPolicy && (
                        <>
                          <div style={{ fontSize: 11, color: "#93c5fd", marginBottom: 6 }}>
                            {L("🚫 防传送保护已开启：其他人无法直接传送到此私有房间", "🚫 Teleport protection enabled: others cannot teleport directly to this private room")}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                            {(
                              [
                                { id: "private", label: L("🔒 仅自己", "🔒 Only Me") },
                                { id: "allowlist", label: L("👥 指定人可访问", "👥 Allowlist") },
                                { id: "public", label: L("🌐 公开", "🌐 Public") },
                              ] as Array<{ id: ChatroomVisibility; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                className={
                                  chatroomPolicy.visibility === opt.id
                                    ? "vrc-mob-mini-btn active"
                                    : "vrc-mob-mini-btn"
                                }
                                style={
                                  chatroomPolicy.visibility === opt.id
                                    ? { background: "#2563eb", color: "#fff", borderColor: "#60a5fa" }
                                    : undefined
                                }
                                onClick={() =>
                                  onUpdateChatroomPolicy({ ...chatroomPolicy, visibility: opt.id })
                                }
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          {chatroomPolicy.visibility === "allowlist" && (
                            <div style={{ marginBottom: 8 }}>
                              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
                                {CHATROOM_SUGGESTED_FRIENDS.map((friend) => {
                                  const selected = chatroomPolicy.allowedVisitors.includes(friend);
                                  return (
                                    <button
                                      key={friend}
                                      type="button"
                                      className="vrc-mob-mini-btn"
                                      style={
                                        selected
                                          ? { background: "#0f766e", color: "#fff", borderColor: "#2dd4bf" }
                                          : undefined
                                      }
                                      onClick={() => {
                                        const next = selected
                                          ? chatroomPolicy.allowedVisitors.filter((v) => v !== friend)
                                          : [...chatroomPolicy.allowedVisitors, friend];
                                        onUpdateChatroomPolicy({
                                          ...chatroomPolicy,
                                          allowedVisitors: next,
                                        });
                                      }}
                                    >
                                      {selected ? "✓ " : "+ "}
                                      {friend}
                                    </button>
                                  );
                                })}
                              </div>
                              <div style={{ display: "flex", gap: 6 }}>
                                <input
                                  type="text"
                                  value={customChatroomVisitor}
                                  onChange={(e) => setCustomChatroomVisitor(e.target.value)}
                                  placeholder={L("输入允许访问的昵称", "Enter allowed username")}
                                  style={{
                                    flex: 1,
                                    padding: "5px 8px",
                                    borderRadius: 8,
                                    border: "1px solid rgba(148,163,184,0.35)",
                                    background: "rgba(15,23,42,0.8)",
                                    color: "#f8fafc",
                                    fontSize: 12,
                                  }}
                                />
                                <button
                                  type="button"
                                  className="vrc-mob-mini-btn"
                                  onClick={() => {
                                    const clean = customChatroomVisitor.trim();
                                    if (!clean) return;
                                    if (!chatroomPolicy.allowedVisitors.includes(clean)) {
                                      onUpdateChatroomPolicy({
                                        ...chatroomPolicy,
                                        allowedVisitors: [...chatroomPolicy.allowedVisitors, clean],
                                      });
                                    }
                                    setCustomChatroomVisitor("");
                                  }}
                                >
                                  {L("添加", "Add")}
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="vrc-mob-mini-btn"
                          style={safeModeEnabled ? { background: "#b45309", color: "#fff" } : undefined}
                          onClick={() => onToggleSafeMode?.(!safeModeEnabled)}
                        >
                          {safeModeEnabled ? L("🛡️ 安全模式：开", "🛡️ Safe Mode: On") : L("🛡️ 安全模式：关", "🛡️ Safe Mode: Off")}
                        </button>
                        <button
                          type="button"
                          className="vrc-mob-mini-btn"
                          style={personalSpaceBubble ? { background: "#0369a1", color: "#fff" } : undefined}
                          onClick={() => onTogglePersonalSpaceBubble?.(!personalSpaceBubble)}
                        >
                          {personalSpaceBubble ? L("🫧 防贴脸气泡：开", "🫧 Space Bubble: On") : L("🫧 防贴脸气泡：关", "🫧 Space Bubble: Off")}
                        </button>
                        <button
                          type="button"
                          className="vrc-mob-mini-btn"
                          onClick={() => openPanelAndClose("space")}
                        >
                          {L("⚙️ 完整安全盾", "⚙️ Full Safety Shield")}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        background: "rgba(15, 23, 42, 0.72)",
                        border: "1px solid rgba(148, 163, 184, 0.25)",
                        borderRadius: 12,
                        padding: 10,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                        {L("🚀 传送", "🚀 Teleport")}
                      </div>
                      <div className="vrc-mob-mm-grid">
                        <button
                          type="button"
                          className="vrc-mob-mm-card"
                          onClick={() => {
                            closeAllMenus();
                            onEnterChatroom?.();
                          }}
                        >
                          <strong>{L("🚀 传送到我的房间", "🚀 Teleport to My Room")}</strong>
                          <small>{L("进入私有空间（沙发 · 书桌椅 · 台灯 · 防传送）", "Enter private room (sofa, desk, lamp, anti-teleport)")}</small>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              if (landmarkSubView === "my-land") {
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <button
                        type="button"
                        className="vrc-mob-mini-btn"
                        onClick={() => setLandmarkSubView("menu")}
                      >
                        {L("← 返回地标", "← Back to Landmarks")}
                      </button>
                      <strong style={{ fontSize: 13 }}>{L(`🏝️ 我的土地（${ownerDisplayName}）`, `🏝️ My Land (${ownerDisplayName})`)}</strong>
                    </div>

                    {ownedParcels.length === 0 ? (
                      <div
                        style={{
                          background: "rgba(15, 23, 42, 0.72)",
                          border: "1px solid rgba(148, 163, 184, 0.25)",
                          borderRadius: 12,
                          padding: 10,
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                          {L("当前名下暂无已拥有的土地", "You do not own any parcels yet")}
                        </div>
                        <div className="vrc-mob-muted" style={{ marginBottom: 8 }}>
                          {L("以下为可认领地块，认领后即可在此按您的土地配置建造、飞行、安全区与访问权限：", "Claim an available parcel below to configure build, fly, safe zone, and access permissions:")}
                        </div>
                        {availableParcels.map((parcel) => (
                          <div
                            key={parcel.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "8px 10px",
                              borderRadius: 10,
                              background: "rgba(30, 41, 59, 0.85)",
                              marginBottom: 6,
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 700 }}>{parcel.name}</div>
                              <div className="vrc-mob-muted">
                                {L("范围", "Bounds")} X:{parcel.minX}~{parcel.maxX} · Z:{parcel.minZ}~{parcel.maxZ} ·{" "}
                                {(parcel.maxX - parcel.minX) * (parcel.maxZ - parcel.minZ)} m²
                              </div>
                            </div>
                            <button
                              type="button"
                              className="vrc-mob-mini-btn"
                              style={{ background: "#0f766e", color: "#fff" }}
                              onClick={() => onClaimLandParcel?.(parcel.id)}
                            >
                              {L("🏷️ 认领土地", "🏷️ Claim Parcel")}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      ownedParcels.map((parcel) => {
                        const area = (parcel.maxX - parcel.minX) * (parcel.maxZ - parcel.minZ);
                        return (
                          <div
                            key={parcel.id}
                            style={{
                              background: "rgba(15, 23, 42, 0.72)",
                              border: "1px solid rgba(56, 189, 248, 0.3)",
                              borderRadius: 12,
                              padding: 10,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 700 }}>{parcel.name}</div>
                                <div className="vrc-mob-muted">
                                  {L("归属：", "Owner: ")}{parcel.owner} · {L("面积", "Area")} {area} m² · X:{parcel.minX}~{parcel.maxX}, Z:{parcel.minZ}~{parcel.maxZ}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                              {(
                                [
                                  { key: "allowBuild", label: L("允许建造", "Allow Build") },
                                  { key: "allowFly", label: L("允许飞行", "Allow Fly") },
                                  { key: "safeZone", label: L("安全区", "Safe Zone") },
                                  { key: "publicEntry", label: L("公开进入", "Public Entry") },
                                ] as const
                              ).map((flagItem) => {
                                const enabled = parcel.flags[flagItem.key];
                                return (
                                  <button
                                    key={flagItem.key}
                                    type="button"
                                    className="vrc-mob-mini-btn"
                                    style={
                                      enabled
                                        ? { background: "#0369a1", color: "#fff", borderColor: "#38bdf8" }
                                        : undefined
                                    }
                                    onClick={() =>
                                      onUpdateLandParcel?.(parcel.id, {
                                        flags: { ...parcel.flags, [flagItem.key]: !enabled },
                                      })
                                    }
                                  >
                                    {enabled ? "✓ " : "○ "}
                                    {flagItem.label}
                                  </button>
                                );
                              })}
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="vrc-mob-mini-btn"
                                style={{ background: "#2563eb", color: "#fff" }}
                                onClick={() => {
                                  closeAllMenus();
                                  onTeleportLandParcel?.(parcel);
                                }}
                              >
                                {L("🚀 传送到此土地", "🚀 Teleport to Parcel")}
                              </button>
                              <button
                                type="button"
                                className="vrc-mob-mini-btn"
                                onClick={() => {
                                  closeAllMenus();
                                  onToggleLandEdit?.();
                                }}
                              >
                                {L("🔨 打开土地编辑", "🔨 Edit Parcel")}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                );
              }

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <button
                      type="button"
                      className="vrc-mob-mini-btn"
                      onClick={() => setLandmarkSubView("menu")}
                    >
                      {L("← 返回地标", "← Back to Landmarks")}
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mini-btn"
                      onClick={() => {
                        closeAllMenus();
                        onBookmarkLandmark?.();
                      }}
                    >
                      {L("📌 收藏当前位置", "📌 Bookmark Here")}
                    </button>
                  </div>
                  <div className="vrc-mob-mm-grid">
                    {landmarkFavs.map((fav) => (
                      <button
                        key={fav.id}
                        type="button"
                        className="vrc-mob-mm-card"
                        onClick={() => {
                          closeAllMenus();
                          onTeleportFavorite?.(fav);
                        }}
                      >
                        <strong>📍 {fav.name}</strong>
                        <small>{fav.subtitle}</small>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {menuState.mainTab === "my-worlds" && (
              <div className="vrc-mob-mm-grid">
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    closeAllMenus();
                    onToggleDecorate();
                  }}
                >
                  <strong>{L("🛋️ 家具摆放与移动", "🛋️ Place & Move Furniture")}</strong>
                  <small>{L("90° 顶视装修，单指拖拽家具与装饰物", "90° top-down layout with single-finger drag")}</small>
                </button>
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    closeAllMenus();
                    onToggleLandEdit?.();
                  }}
                >
                  <strong>{L("🧱 地面 / 墙壁与地块装饰", "🧱 Terrain, Walls & Parcel Decor")}</strong>
                  <small>{L("切换地貌贴图、水体与空间边界", "Customize terrain textures, water, and boundaries")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("env")}>
                  <strong>{L("🌤️ 灯光、季节与天光背景", "🌤️ Lighting, Seasons & Sky")}</strong>
                  <small>{L("调整日夜、星月、天气与氛围预设", "Adjust time of day, weather, and atmosphere presets")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>{L("🔐 私人世界访问权限", "🔐 Private World Access")}</strong>
                  <small>{L("管理好友拜访、安全盾与房间成员", "Manage visitor permissions, safety shield, and members")}</small>
                </button>
                {onOpenCreatorMenu && (
                  <button
                    type="button"
                    className="vrc-mob-mm-card"
                    onClick={() => {
                      closeAllMenus();
                      onOpenCreatorMenu();
                    }}
                  >
                    <strong>{L("✨ 创造者菜单（导入 GLB）", "✨ Creator Menu (Import GLB)")}</strong>
                    <small>{L("导入本地或在线 .glb 模型并摆放到当前世界", "Import local or online .glb models into the current world")}</small>
                  </button>
                )}
              </div>
            )}

            {menuState.mainTab === "avatar-studio" && (
              <div className="vrc-mob-mm-grid">
                {(
                  [
                    { id: "realistic", title: L("📷 写实皮肤", "📷 Realistic PBR"), desc: L("标准 PBR 质感与真实光影", "Standard PBR materials and natural lighting") },
                    { id: "semi-realistic", title: L("✨ 半写实风格", "✨ Semi-Realistic"), desc: L("柔和次表面散射与温润肤色", "Soft subsurface scattering and warm skin tones") },
                    { id: "comic", title: L("🗯️ 漫画卡通风", "🗯️ Comic Toon"), desc: L("三阶赛璐珞色阶 + 漫画描边", "3-step cel shading with ink outlines") },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={avatarStyle === item.id ? "vrc-mob-mm-card active" : "vrc-mob-mm-card"}
                    onClick={() => onChangeAvatarStyle?.(item.id)}
                  >
                    <strong>{item.title}</strong>
                    <small>{item.desc}</small>
                  </button>
                ))}
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => setMenuState((prev) => openActionRadial({ ...prev, actionSubmenu: "expressions" }))}
                >
                  <strong>{L("💃 表情、舞蹈与姿态", "💃 Emotes, Dance & Poses")}</strong>
                  <small>{L("招手、舞蹈、坐下/躺下与动作轮盘", "Wave, dance, sit/lie down, and Action Wheel")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "wardrobe" && (
              <div className="vrc-mob-mm-grid">
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    onToggleMirror?.();
                    onFocusMirrorView?.();
                    closeAllMenus();
                  }}
                >
                  <strong>{L("🪞 打开个人试衣镜", "🪞 Personal Mirror")}</strong>
                  <small>{L("实时预览当前穿搭、发型与渲染画风", "Live preview of your outfit, hair, and render style")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("capture")}>
                  <strong>{L("📷 穿搭拍照留念", "📷 Outfit Snapshot")}</strong>
                  <small>{L("多滤镜自拍、景深与实况输出", "Multi-filter selfie, depth of field, and live capture")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "friends" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("chat")}>
                  <strong>{L("💬 好友聊天 · 语音 · 表情包", "💬 Friends Chat · Voice · Emotes")}</strong>
                  <small>{L("同地块面对面聊天与按住做表情", "Nearby chat and hold-to-emote")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>{L("👥 在线好友 & 房间用户", "👥 Online Friends & Nearby Users")}</strong>
                  <small>{L("查看当前世界成员、静音屏蔽与安全盾", "View users in world, mute/block, and safety shield")}</small>
                </button>
                {onEnterPureChat && (
                  <button
                    type="button"
                    className="vrc-mob-mm-card"
                    onClick={() => {
                      closeAllMenus();
                      onEnterPureChat();
                    }}
                  >
                    <strong>{L("🔋 省电纯聊天模式", "🔋 Low-Power Chat Mode")}</strong>
                    <small>{L("暂停 3D 渲染，专注好友文字与语音", "Pause 3D rendering for lightweight text & voice chat")}</small>
                  </button>
                )}
              </div>
            )}

            {menuState.mainTab === "groups" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>{L("🏛️ 探索兴趣社群", "🏛️ Explore Groups")}</strong>
                  <small>{L("查找创作者社群、聚会空间与群组房间", "Discover creator communities and group hangouts")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>{L("🛡️ 社群房间权限管理", "🛡️ Group Room Permissions")}</strong>
                  <small>{L("设置成员准入、语音规则与安全等级", "Manage member access, voice rules, and safety levels")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "marketplace" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>{L("🛍️ 创作者资产市场", "🛍️ Creator Marketplace")}</strong>
                  <small>{L("浏览角色服装、家居摆件与世界模板", "Browse outfits, furniture, and world templates")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("favorites")}>
                  <strong>{L("🎒 物品栏 My Inventory", "🎒 My Inventory")}</strong>
                  <small>{L("身体、服装、物体、地标、贴图与云端资产", "Bodies, clothing, objects, landmarks, textures and cloud assets")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "inventory" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("favorites")}>
                  <strong>{L("🎒 个人仓库 & 随身物品", "🎒 Inventory & Items")}</strong>
                  <small>{L("管理已拥有的家具、道具与地标书签", "Manage owned furniture, props, and landmarks")}</small>
                </button>
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    closeAllMenus();
                    onToggleDecorate();
                  }}
                >
                  <strong>{L("🛋️ 一键摆放入当前世界", "🛋️ Rez into Current World")}</strong>
                  <small>{L("切换顶视装修模式直接放置仓库物品", "Switch to top-down mode to place inventory items")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "events" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>{L("📅 正在进行的社区活动", "📅 Live Community Events")}</strong>
                  <small>{L("音乐演出、创作者聚会与主题派对入口", "Concerts, creator meetups, and themed parties")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("capture")}>
                  <strong>{L("📺 活动拍摄与直播", "📺 Event Capture & Live Stream")}</strong>
                  <small>{L("多机位记录现场活动并分享", "Multi-camera capture and live sharing")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "account" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-toggle-row" style={{ marginBottom: 8 }}>
                  <span>{L("🌐 界面语言", "🌐 Language")}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={!isEn ? "vrc-mob-mini-btn active" : "vrc-mob-mini-btn"}
                      onClick={() => handleSetLanguage("zh-CN")}
                    >
                      简体中文
                    </button>
                    <button
                      type="button"
                      className={isEn ? "vrc-mob-mini-btn active" : "vrc-mob-mini-btn"}
                      onClick={() => handleSetLanguage("en")}
                    >
                      English
                    </button>
                  </div>
                </div>
                <label className="vrc-mob-toggle-row">
                  <span>{L("悬浮随手摇杆（Floating Thumbstick）", "Floating Thumbstick")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.floatingThumbstick}
                    onChange={(e) =>
                      setControlsCfg((prev) => ({ ...prev, floatingThumbstick: e.target.checked }))
                    }
                  />
                </label>
                <label className="vrc-mob-toggle-row">
                  <span>{L("双击摇杆自动前进（Auto Walk）", "Double-Tap Auto Walk")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.autoWalkEnabled}
                    onChange={(e) =>
                      setControlsCfg((prev) => ({ ...prev, autoWalkEnabled: e.target.checked }))
                    }
                  />
                </label>
                <label className="vrc-mob-toggle-row">
                  <span>{L("交互方式：", "Interaction: ")}{controlsCfg.interactionMode === "direct-touch" ? L("直触 Direct Touch", "Direct Touch") : L("准星 Reticle Aim", "Reticle Aim")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.interactionMode === "direct-touch"}
                    onChange={(e) =>
                      setControlsCfg((prev) => ({
                        ...prev,
                        interactionMode: e.target.checked ? "direct-touch" : "reticle-aim",
                      }))
                    }
                  />
                </label>
                <label className="vrc-mob-toggle-row">
                  <span>{L("🛡️ 一键安全模式（Safe Mode）", "🛡️ One-Tap Safe Mode")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.safeMode}
                    onChange={handleToggleSafeMode}
                  />
                </label>
                <div className="vrc-mob-mm-grid" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="vrc-mob-mm-card"
                    onClick={() => {
                      if (onOpenViewpointMenu) {
                        closeAllMenus();
                        onOpenViewpointMenu();
                      } else {
                        openPanelAndClose("camera");
                      }
                    }}
                  >
                    <strong>{L("👁️ 视角切换", "👁️ Camera Viewpoint")}</strong>
                    <small>{L("后视、侧视、正视、自由视角与第一人称", "Rear, side, front, free orbit, and first-person views")}</small>
                  </button>
                  {onReturnToLobby && (
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => {
                        closeAllMenus();
                        onReturnToLobby();
                      }}
                    >
                      <strong>{L("🏠 返回 2D 竖屏大厅", "🏠 Back to 2D Lobby")}</strong>
                      <small>{L("切换至账户主页与世界大厅", "Switch to account home and world lobby")}</small>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div
            className="vrc-mob-mm-tabs"
            role="tablist"
            aria-label="InRealm Main Menu Tabs"
            style={{ overflowX: "auto", display: "flex", gap: 4 }}
          >
            {MAIN_MENU_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={menuState.mainTab === tab.id}
                className={menuState.mainTab === tab.id ? "vrc-mob-qm-tab active" : "vrc-mob-qm-tab"}
                style={{ minWidth: 66, flex: "0 0 auto" }}
                onClick={() => {
                  if (tab.id === "landmarks") setLandmarkSubView("menu");
                  setMenuState((prev) => ({ ...prev, mainTab: tab.id }));
                }}
                title={getMainMenuTabLabel(tab, isEn)}
              >
                <span>{tab.icon}</span>
                <small>{getMainMenuTabLabel(tab, isEn)}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Joystick Long-Press Speed Slider */}
      {!activePanel && menuState.layer === "closed" && speedSliderOpen && (
        <div
          role="dialog"
          aria-label={L("移动速度调节", "Movement Speed")}
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: 14,
            bottom: 148,
            zIndex: 48,
            width: 210,
            padding: "10px 12px",
            borderRadius: 14,
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(56, 189, 248, 0.45)",
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.48)",
            color: "#f8fafc",
            backdropFilter: "blur(10px)",
            pointerEvents: "auto",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>
              {L("⚡ 移动速度", "⚡ Move Speed")} {speedScale.toFixed(1)}x
            </span>
            <button
              type="button"
              onClick={() => setSpeedSliderOpen(false)}
              style={{
                border: "none",
                background: "rgba(148, 163, 184, 0.2)",
                color: "#e2e8f0",
                borderRadius: 999,
                width: 22,
                height: 22,
                fontSize: 12,
                cursor: "pointer",
              }}
              aria-label={L("关闭速度调节", "Close speed slider")}
            >
              ×
            </button>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.5}
            step={0.1}
            value={speedScale}
            onChange={(e) => {
              const next = Number(e.target.value);
              setSpeedScale(next);
              mobileInputRef.current.speedScale = next;
            }}
            style={{ width: "100%", accentColor: "#38bdf8", marginBottom: 6 }}
          />
          <div style={{ display: "flex", gap: 4 }}>
            {[
              { label: L("0.5x 慢走", "0.5x Slow"), val: 0.5 },
              { label: L("1.0x 标准", "1.0x Normal"), val: 1.0 },
              { label: L("2.0x 疾跑", "2.0x Sprint"), val: 2.0 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => {
                  setSpeedScale(preset.val);
                  mobileInputRef.current.speedScale = preset.val;
                }}
                style={{
                  flex: 1,
                  padding: "4px 2px",
                  fontSize: 10,
                  borderRadius: 8,
                  border: "1px solid rgba(148,163,184,0.3)",
                  background: Math.abs(speedScale - preset.val) < 0.05 ? "#0284c7" : "rgba(30,41,59,0.85)",
                  color: "#f8fafc",
                  cursor: "pointer",
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      </>
      )}

      {/* Layer 0: Left Floating Virtual Movement Thumbstick (Hidden when bottom-left chat input is open) */}
      {(!activePanel || videoJoystickOnly) && menuState.layer === "closed" && !bottomChatInputOpen && (
        <div
          className="mobile-joystick-zone vrc-mob-stick"
          aria-label="Mobile virtual movement joystick"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const now = Date.now();
            if (controlsCfg.autoWalkEnabled && now - lastStickTapRef.current <= DOUBLE_TAP_MS) {
              setAutoWalkActive((v) => !v);
              lastStickTapRef.current = 0;
              return;
            }
            lastStickTapRef.current = now;
            setAutoWalkActive(false);

            const rect = e.currentTarget.getBoundingClientRect();
            const centerX = rect.left + rect.width * 0.5;
            const centerY = rect.top + rect.height * 0.5;
            const floatX = controlsCfg.floatingThumbstick
              ? Math.max(-28, Math.min(28, e.clientX - centerX))
              : 0;
            const floatY = controlsCfg.floatingThumbstick
              ? Math.max(-28, Math.min(28, e.clientY - centerY))
              : 0;

            stickOriginRef.current = {
              x: centerX + floatX,
              y: centerY + floatY,
            };
            stickStartPosRef.current = { x: e.clientX, y: e.clientY };
            if (stickHoldTimerRef.current !== null) {
              window.clearTimeout(stickHoldTimerRef.current);
            }
            stickHoldTimerRef.current = window.setTimeout(() => {
              stickHoldTimerRef.current = null;
              setSpeedSliderOpen(true);
            }, LONG_PRESS_MS);
            pointerIdRef.current = e.pointerId;
            setKnob((prev) => ({ ...prev, floatOffsetX: floatX, floatOffsetY: floatY }));
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Window listeners handle fallback
            }
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            e.stopPropagation();
            if (stickStartPosRef.current && stickHoldTimerRef.current !== null) {
              const moveDist = Math.hypot(
                e.clientX - stickStartPosRef.current.x,
                e.clientY - stickStartPosRef.current.y,
              );
              if (moveDist > 10) {
                window.clearTimeout(stickHoldTimerRef.current);
                stickHoldTimerRef.current = null;
              }
            }
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            resetStick();
          }}
          onPointerCancel={resetStick}
        >
          <div
            className={knob.sprint || autoWalkActive ? "mobile-joystick-base sprint" : "mobile-joystick-base"}
            style={{ transform: `translate(${knob.floatOffsetX}px, ${knob.floatOffsetY}px)` }}
          >
            <div
              className="mobile-joystick-knob"
              style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
            />
            <span className="mobile-joystick-hint">
              {autoWalkActive ? L("自动走", "Auto") : knob.sprint ? L("冲刺", "Sprint") : knob.active ? L("行走", "Walk") : L("移动", "Move")}
            </span>
          </div>
        </div>
      )}

      {/* Layer 0: Bottom-Right Chat Menu (本地 / 朋友 / 群聊) & Input Bar */}
      {!activePanel && menuState.layer === "closed" && (
        <BottomLeftChatBar
          tab={bottomChatTab}
          dismissNonce={dismissNonce}
          acceptedFriends={acceptedFriends}
          onOpenPeerProfile={onOpenPeerProfile}
          onTabChange={setBottomChatTab}
          hiddenWhileMoving={knob.active || autoWalkActive || flyActive}
          voiceLive={voiceLive}
          onVoiceLiveChange={onVoiceLiveChange}
          onLocalChatEmit={onLocalChatEmit}
          onOpenChange={setBottomChatInputOpen}
        />
      )}

      {/* Layer 0: Right Thumb Ergonomic Controls — Moving or Joystick Mode: Jump + Fly; Stationary: Radial + Stance + Chat */}
      {(!activePanel || videoJoystickOnly) && menuState.layer === "closed" && bottomChatTab === "closed" && (() => {
        const isMovingNow = knob.active || autoWalkActive || flyActive || videoJoystickOnly;
        return (
          <div
            className="vrc-mob-thumb-cluster"
            aria-label="Right thumb quick controls"
            style={{
              bottom: videoJoystickOnly ? 18 : isMovingNow ? 22 : 66,
              right: videoJoystickOnly ? 12 : 14,
              zIndex: videoJoystickOnly ? 42 : 20,
            }}
          >
            {isMovingNow ? (
              <div
                className="vrc-mob-arc-row"
                style={{
                  gap: 8,
                  flexDirection: videoJoystickOnly ? "column" : "row",
                }}
              >
                <button
                  type="button"
                  className={flyActive ? "mobile-fab-round active" : "mobile-fab-round"}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    const next = !flyActive;
                    setFlyActive(next);
                    mobileInputRef.current.flying = next;
                  }}
                  title={flyActive ? L("降落", "Land") : L("飞翔", "Fly")}
                  aria-label={flyActive ? L("降落", "Land") : L("飞翔", "Fly")}
                  style={{ width: videoJoystickOnly ? 44 : 50, height: videoJoystickOnly ? 44 : 50, fontSize: 20 }}
                >
                  🪽
                </button>
                <button
                  type="button"
                  className="mobile-fab-round"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    mobileInputRef.current.jumpCharging = true;
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    mobileInputRef.current.jumpCharging = false;
                  }}
                  onPointerCancel={() => {
                    mobileInputRef.current.jumpCharging = false;
                  }}
                  onPointerLeave={() => {
                    if (mobileInputRef.current.jumpCharging) {
                      mobileInputRef.current.jumpCharging = false;
                    }
                  }}
                  title={flyActive ? L("按住攀升", "Hold to Ascend") : L("跳跃", "Jump")}
                  aria-label={flyActive ? L("攀升", "Ascend") : L("跳跃", "Jump")}
                  style={{ width: videoJoystickOnly ? 44 : 52, height: videoJoystickOnly ? 44 : 52, fontSize: 20 }}
                >
                  {flyActive ? "⬆️" : "🦘"}
                </button>
              </div>
            ) : (
              <>
                {stancePickerOpen && (
                  <div className="vrc-mob-stance-bar" role="menu" aria-label={L("姿势切换", "Stance Switcher")}>
                    {(
                      [
                        { id: "stand", label: L("🧍 站立", "🧍 Stand") },
                        { id: "crouch", label: L("🧎 蹲下", "🧎 Crouch") },
                        { id: "prone", label: L("🛌 趴下", "🛌 Prone") },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={stance === s.id ? "vrc-mob-pill active" : "vrc-mob-pill"}
                        onClick={() => {
                          setStance(s.id);
                          setStancePickerOpen(false);
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="vrc-mob-arc-row">
                  <button
                    type="button"
                    className="mobile-fab-round"
                    onClick={() => setMenuState((prev) => openActionRadial(prev))}
                    title={L("Action 圆形动作轮盘", "Action Radial Wheel")}
                  >
                    🎡
                  </button>
                  <button
                    type="button"
                    className={stance !== "stand" ? "mobile-fab-round active" : "mobile-fab-round"}
                    onPointerDown={() => {
                      jumpLongPressedRef.current = false;
                      if (jumpHoldTimerRef.current) window.clearTimeout(jumpHoldTimerRef.current);
                      jumpHoldTimerRef.current = window.setTimeout(() => {
                        jumpLongPressedRef.current = true;
                        setStancePickerOpen((v) => !v);
                      }, LONG_PRESS_MS);
                    }}
                    onPointerUp={() => {
                      if (jumpHoldTimerRef.current) {
                        window.clearTimeout(jumpHoldTimerRef.current);
                        jumpHoldTimerRef.current = null;
                      }
                      if (!jumpLongPressedRef.current) {
                        if (stance !== "stand") {
                          setStance("stand");
                        } else {
                          onQuickWave();
                        }
                      }
                    }}
                    onPointerCancel={() => {
                      if (jumpHoldTimerRef.current) {
                        window.clearTimeout(jumpHoldTimerRef.current);
                        jumpHoldTimerRef.current = null;
                      }
                    }}
                    title={L("轻点互动/起身 · 长按切换蹲下/趴下", "Tap to interact/stand · Hold for crouch/prone")}
                  >
                    {stance === "crouch" ? "🧎" : stance === "prone" ? "🛌" : "⬆"}
                  </button>
                </div>

              </>
            )}
          </div>
        );
      })()}
    </>
  );
}
