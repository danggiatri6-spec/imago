import { t } from "../../i18n";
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
  getActiveActionWheelItems,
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
  placeTitle = "WORLD Space",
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
  ownerDisplayName = "Guest",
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

  const spaceBadge = spaceTier === "chatroom" || spaceTier === "room" ? `🏠 ${t("My Room")}` : spaceTier === "town" ? "🏙️ Town" : spaceTier === "residential" ? `🏘️ ${t("Residential Area")}` : spaceTier === "sandbox" ? "🧱 Sandbox 1024㎡" : spaceTier === "anna" ? "🏝️ Anna 512㎡" : `🏝️ ${t("Private Island")}`;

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
      <div className="vrc-mob-top-right" aria-label={t("Mobile HUD Bar")}>
        <button
          type="button"
          className={activePanel === "search" ? "vrc-mob-pill active" : "vrc-mob-pill"}
          onClick={() => openPanelAndClose("search")}
          title={t("Search worlds and places")}
          aria-label={t("Search")}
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
          aria-label={t("Menu")}
          title={t("Tap to open Quick Menu · Long-press for Action Wheel / Main Menu")}
        >
          ☰
        </button>
      </div>

      {/* Long-Press Menu Chooser (Action Menu vs Main Menu) */}
      {menuHoldChooserOpen && !activePanel && (
        <div className="vrc-mob-hold-chooser" role="menu" aria-label={t("Menu chooser")}>
          <button
            type="button"
            className="vrc-mob-pill active"
            onClick={() => {
              setMenuHoldChooserOpen(false);
              setMenuState((prev) => openActionRadial(prev));
            }}
          >
            {t("🎡 Action Wheel")}
          </button>
          <button
            type="button"
            className="vrc-mob-pill"
            onClick={() => {
              setMenuHoldChooserOpen(false);
              setMenuState((prev) => expandQuickToMain(prev, "world-directory"));
            }}
          >
            {t("⤢ Main Menu")}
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
        <div className="vrc-mob-quick-menu" role="dialog" aria-label={t("Quick Menu")}>
          {/* Active Widgets Banner */}
          {(controlsCfg.safeMode || controlsCfg.earmuffMode || autoWalkActive) && (
            <div className="vrc-mob-widgets">
              {controlsCfg.safeMode && (
                <div className="vrc-mob-widget-pill warn">
                  <span>{t("🛡️ Safe Mode is on")}</span>
                  <button type="button" onClick={handleToggleSafeMode}>{t("Close")}</button>
                </div>
              )}
              {controlsCfg.earmuffMode && (
                <div className="vrc-mob-widget-pill">
                  <span>{t("🎧 Earmuff mode")}</span>
                  <button type="button" onClick={handleToggleEarmuff}>{t("Close")}</button>
                </div>
              )}
              {autoWalkActive && (
                <div className="vrc-mob-widget-pill">
                  <span>{t("🚶 Auto-walking")}</span>
                  <button type="button" onClick={() => setAutoWalkActive(false)}>{t("Stop")}</button>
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
                title={t("Expand/collapse quick shortcuts (Wings)")}
              >
                {menuState.wingsOpen ? `▾ ${t("Wings")}` : `◂ ${t("Wings")}`}
              </button>
              <button
                type="button"
                className="vrc-mob-mini-btn"
                onClick={() => setMenuState((prev) => expandQuickToMain(prev))}
                title={t("Expand to full-screen Main Menu")}
              >
                {t("⤢ Main Menu")}
              </button>
              {onReturnToLobby && (
                <button
                  type="button"
                  className="vrc-mob-mini-btn"
                  onClick={() => {
                    closeAllMenus();
                    onReturnToLobby();
                  }}
                  title={t("Return to 2D portrait lobby")}
                >
                  {t("🏠 Lobby")}
                </button>
              )}
              <button type="button" className="sl-minimap-close" onClick={closeAllMenus}>
                ×
              </button>
            </div>
          </div>

          {/* Collapsible Wings Quick Strip */}
          {menuState.wingsOpen && (
            <div className="vrc-mob-wings-strip" aria-label={t("Quick Menu Wings")}>
              <button type="button" onClick={() => { onQuickWave(); closeAllMenus(); }}>{t("👋 Wave")}</button>
              <button type="button" onClick={() => openPanelAndClose("favorites")}>{t("★ Favorites")}</button>
              <button type="button" onClick={() => openPanelAndClose("chat")}>{t("💬 Chat & Expressions")}</button>
              <button
                type="button"
                onClick={() => {
                  const next: AvatarRenderStyleId =
                    avatarStyle === "realistic" ? "semi-realistic" : avatarStyle === "semi-realistic" ? "comic" : "realistic";
                  onChangeAvatarStyle?.(next);
                }}
              >
                {t("🎨 Change Style")}
              </button>
              <button
                type="button"
                onClick={() => setMenuState((prev) => openActionRadial(prev))}
              >
                {t("🎡 Wheel")}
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
                    <div className="vrc-mob-muted">{t("Current world")} · {spaceBadge} · {peerCount} {t("Online")}</div>
                  </div>
                  <button
                    type="button"
                    className="vrc-mob-mini-btn"
                    onClick={() => {
                      closeAllMenus();
                      onBookmarkLandmark?.();
                    }}
                  >
                    {t("📌 Bookmark Landmark")}
                  </button>
                </div>
                <div className="vrc-mob-qm-grid">
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "world-directory"))}
                  >
                    <span>🔥</span>
                    <small>{t("Explore Worlds")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("favorites")}>
                    <span>★</span>
                    <small>{t("Favorite Worlds")}</small>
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
                    <small>{t("My Places")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("capture")}>
                    <span>📷</span>
                    <small>{t("Photo / Live")}</small>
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
                    <small>{t("Camera")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => openActionRadial(prev))}
                  >
                    <span>🎡</span>
                    <small>{t("Action Wheel")}</small>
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
                    <small>{t("Realistic Avatar")}</small>
                  </button>
                  <button
                    type="button"
                    className={avatarStyle === "semi-realistic" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => onChangeAvatarStyle?.("semi-realistic")}
                  >
                    <span>✨</span>
                    <small>{t("Semi-realistic")}</small>
                  </button>
                  <button
                    type="button"
                    className={avatarStyle === "comic" ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={() => onChangeAvatarStyle?.("comic")}
                  >
                    <span>🗯️</span>
                    <small>{t("Comic Style")}</small>
                  </button>
                  {onToggleAnimeBeautyFilter && (
                    <button
                      type="button"
                      className={animeBeautyFilter ? "vrc-mob-tile active" : "vrc-mob-tile"}
                      onClick={onToggleAnimeBeautyFilter}
                    >
                      <span>✨</span>
                      <small>{animeBeautyFilter ? t("Anime Beauty: On") : t("Anime Beauty")}</small>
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
                    <small>{mirrorMode !== "off" ? t("Mirror is on") : t("Personal Mirror")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => openActionRadial({ ...prev, actionSubmenu: "expressions" }))}
                  >
                    <span>💃</span>
                    <small>{t("Expressions & Dance")}</small>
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
                    <small>{t("Customize Avatar")}</small>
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
                    <small>{voiceLive ? t("Voice chat active") : t("Chat & Voice")}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("space")}>
                    <span>👥</span>
                    <small>{t("Room Members")} ({peerCount})</small>
                  </button>
                  <button
                    type="button"
                    className={controlsCfg.safeMode ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={handleToggleSafeMode}
                  >
                    <span>🛡️</span>
                    <small>{controlsCfg.safeMode ? t("Safety Shield is on") : t("Safety Mode")}</small>
                  </button>
                  <button
                    type="button"
                    className={controlsCfg.earmuffMode ? "vrc-mob-tile active" : "vrc-mob-tile"}
                    onClick={handleToggleEarmuff}
                  >
                    <span>🎧</span>
                    <small>{controlsCfg.earmuffMode ? t("Earmuff is on") : t("Earmuff Mode")}</small>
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
                    {t("🔋 Enter low-power text chat (pause 3D)")}
                  </button>
                )}
              </div>
            )}

            {menuState.quickTab === "inventory" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-qm-grid">
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("favorites")}>
                    <span>🎒</span>
                    <small>{t("Inventory & Favorites")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "wardrobe"))}
                  >
                    <span>👗</span>
                    <small>{t("Wardrobe")}</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-tile"
                    onClick={() => setMenuState((prev) => expandQuickToMain(prev, "marketplace"))}
                  >
                    <span>🛍️</span>
                    <small>{t("Creator Marketplace")}</small>
                  </button>
                </div>
              </div>
            )}

            {menuState.quickTab === "build" && (
              <div className="vrc-mob-qm-section">
                <div className="vrc-mob-info-card">
                  <span>{t("🔨 Mobile private-world building · Lightweight layout and ambience")}</span>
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
                    <small>{topDownActive ? "Exit furniture placement" : "Place and move furniture"}</small>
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
                    <small>{landEditActive ? "Exit terrain editing" : "Edit Terrain"}</small>
                  </button>
                  <button type="button" className="vrc-mob-tile" onClick={() => openPanelAndClose("space")}>
                    <span>🔐</span>
                    <small>{t("Private Access")}</small>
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
                      <small>{t("Creator Menu (GLB)")}</small>
                    </button>
                  )}
                </div>
              </div>
            )}

            {menuState.quickTab === "settings" && (
              <div className="vrc-mob-qm-section" style={{ gap: 6 }}>
                {/* 1. 操控 */}
                <button
                  type="button"
                  className="vrc-mob-action-btn"
                  aria-expanded={settingsSection === "controls"}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                  onClick={() => setSettingsSection((prev) => (prev === "controls" ? null : "controls"))}
                >
                  <span>{t("🎮 Controls")}</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "controls" ? "▲" : "▼"}</span>
                </button>
                {settingsSection === "controls" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "4px 6px 8px", background: "#000000", borderRadius: 10 }}>
                    <label className="vrc-mob-toggle-row">
                      <span>{t("Floating thumbstick")}</span>
                      <input
                        type="checkbox"
                        checked={controlsCfg.floatingThumbstick}
                        onChange={(e) =>
                          setControlsCfg((prev) => ({ ...prev, floatingThumbstick: e.target.checked }))
                        }
                      />
                    </label>
                    <label className="vrc-mob-toggle-row">
                      <span>{t("Double-tap thumbstick to auto-walk")}</span>
                      <input
                        type="checkbox"
                        checked={controlsCfg.autoWalkEnabled}
                        onChange={(e) =>
                          setControlsCfg((prev) => ({ ...prev, autoWalkEnabled: e.target.checked }))
                        }
                      />
                    </label>
                    <label className="vrc-mob-toggle-row">
                      <span>{t("Direct-touch interaction")}</span>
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
                  <span>{t("🌤️ Environment")}</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{settingsSection === "env" ? "▲" : "▼"}</span>
                </button>
                {settingsSection === "env" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px", background: "#000000", borderRadius: 10 }}>
                    <button
                      type="button"
                      className="vrc-mob-action-btn"
                      onClick={() => openPanelAndClose("env")}
                    >
                      {t("🌤️ Open environment settings (weather / day-night / water)")}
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
                        {t("⏱️ Timer")}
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
                          { label: "Close", min: 0 },
                          { label: "15 min", min: 15 },
                          { label: "30 min", min: 30 },
                          { label: "60 min", min: 60 },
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
                              {t(preset.label)}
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
                      <span>🎨 World Filters</span>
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
                            <span>🌍 World stylization strength: {Math.round(worldFilterStrength * 100)}%</span>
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
                            <span>🧍 Avatar stylization strength: {Math.round(avatarFilterStrength * 100)}%</span>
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
                    💻 Switch to desktop interface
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
                title={`${t(tab.label)} (double-tap to open Main Menu)`}
              >
                <span>{tab.icon}</span>
                <small>{t(tab.label)}</small>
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
              {voiceLive ? "🎙️ Microphone on" : "🔇 Microphone"}
            </button>
            <button
              type="button"
              className={controlsCfg.safeMode ? "vrc-mob-footer-btn warn" : "vrc-mob-footer-btn"}
              onClick={handleToggleSafeMode}
            >
              {controlsCfg.safeMode ? "🛡️ Safety Mode: On" : "🛡️ Safe Mode"}
            </button>
          </div>
        </div>
      )}

      {/* Layer 2: VRChat 6-Sector Action Radial Wheel */}
      {menuState.layer === "action-radial" && !activePanel && (
        <div
          className="vrc-mob-radial-backdrop"
          role="dialog"
          aria-label={t("Action Menu radial wheel")}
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
              {menuState.actionSubmenu ? `Action · ${menuState.actionSubmenu.toUpperCase()}` : t("Action Wheel (swipe and release to activate)")}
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
                  <small>{t(item.label)}</small>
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
              {menuState.actionSubmenu ? "← Back" : "× Close"}
            </button>
          </div>
        </div>
      )}

      {/* Layer 3: VRChat Full-Screen Main Menu */}
      {menuState.layer === "main-menu" && !activePanel && (
        <div className="vrc-mob-main-menu" role="dialog" aria-label={t("Main Menu")}>
          <div className="vrc-mob-mm-header">
            <div className="vrc-mob-qm-profile">
              <span className="hud-live-indicator" />
              <strong>{placeTitle}</strong>
              <span className="vrc-mob-clock">{clockText}</span>
            </div>
            <div className="vrc-mob-qm-header-actions">
              <button type="button" className="vrc-mob-mini-btn" onClick={() => openPanelAndClose("search")}>
                🔍 Search
              </button>
              <button
                type="button"
                className="vrc-mob-mini-btn"
                onClick={() => setMenuState((prev) => ({ ...prev, layer: "quick-menu" }))}
              >
                ⤡ Minimize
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
                      <strong style={{ fontSize: 12, color: "#f8fafc" }}>🔥 Heat Leaderboard (including external servers)</strong>
                      <div style={{ display: "flex", gap: 4 }}>
                        {(
                          [
                            { id: "romantic", label: "💘 Romance Heat" },
                            { id: "friendship", label: "🤝 Friendship Heat" },
                            { id: "local", label: "🏙️ Local Heat" },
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
                              {place.serverNode ?? t("Main Region Node")} · 👥 {place.onlineCount} {t("Online")}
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
                    🔒 Private rooms and islands are excluded from the world map, heat leaderboard, and world search.
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  <span className="vrc-mob-muted">🌍 Towns & Residential Areas (select to visit)</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className={directorySortMode === "popularity" ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setDirectorySortMode("popularity")}
                    >
                      Sort by popularity
                    </button>
                    <button
                      type="button"
                      className={directorySortMode === "heat" ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setDirectorySortMode("heat")}
                    >
                      Sort by heat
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
                    <strong>★ Favorite Worlds & Landmarks</strong>
                    <small>Quickly teleport to saved private worlds and landmarks</small>
                  </button>
                  <button
                    type="button"
                    className="vrc-mob-mm-card"
                    onClick={() => {
                      closeAllMenus();
                      onBookmarkLandmark?.();
                    }}
                  >
                    <strong>📌 Bookmark Current Location</strong>
                    <small>Save {placeTitle} as a quick landmark</small>
                  </button>
                </div>
                {favorites.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div className="vrc-mob-muted" style={{ marginBottom: 6 }}>Frequent Destinations (select to visit)</div>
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
                      <strong>{t("🛋️ My Room")}</strong>
                      <small>{t("Safety settings and teleport")}</small>
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => setLandmarkSubView("my-land")}
                    >
                      <strong>{t("🏝️ My Land")} ({ownedParcels.length})</strong>
                      <small>{t("Manage access and teleport to land you own")}</small>
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mm-card"
                      onClick={() => setLandmarkSubView("favorites")}
                    >
                      <strong>{t("★ Favorite Locations")} ({landmarkFavs.length})</strong>
                      <small>{t("View and teleport to saved landmarks")}</small>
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
                        {t("← Back to Landmarks")}
                      </button>
                      <strong style={{ fontSize: 13 }}>{t("🛋️ My Room")}</strong>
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
                        🔐 Security Settings
                      </div>
                      {chatroomPolicy && onUpdateChatroomPolicy && (
                        <>
                          <div style={{ fontSize: 11, color: "#93c5fd", marginBottom: 6 }}>
                            🚫 Teleport protection is on: others cannot teleport directly into this private room
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                            {(
                              [
                                { id: "private", label: "🔒 Only Me" },
                                { id: "allowlist", label: "👥 Invited Visitors" },
                                { id: "public", label: "🌐 Public" },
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
                                  placeholder="Enter an allowed visitor's name"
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
                                  {t("Add")}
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
                          {safeModeEnabled ? t("🛡️ Safety Mode: On") : t("🛡️ Safety Mode: Off")}
                        </button>
                        <button
                          type="button"
                          className="vrc-mob-mini-btn"
                          style={personalSpaceBubble ? { background: "#0369a1", color: "#fff" } : undefined}
                          onClick={() => onTogglePersonalSpaceBubble?.(!personalSpaceBubble)}
                        >
                          {personalSpaceBubble ? t("🫧 Personal Space Bubble: On") : t("🫧 Personal Space Bubble: Off")}
                        </button>
                        <button
                          type="button"
                          className="vrc-mob-mini-btn"
                          onClick={() => openPanelAndClose("space")}
                        >
                          ⚙️ Full Safety Shield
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
                        🚀 Teleport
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
                          <strong>{t("🚀 Teleport to My Room")}</strong>
                          <small>{t("Enter your private space (sofa · desk chair · lamp · teleport protection)")}</small>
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
                        {t("← Back to Landmarks")}
                      </button>
                      <strong style={{ fontSize: 13 }}>🏝️ My Land（{ownerDisplayName}）</strong>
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
                          {t("You do not own any land yet")}
                        </div>
                        <div className="vrc-mob-muted" style={{ marginBottom: 8 }}>
                          {t("Claim an available parcel to configure building, flying, safety zones, and access permissions:")}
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
                                {t("Bounds")} X:{parcel.minX}~{parcel.maxX} · Z:{parcel.minZ}~{parcel.maxZ} ·{" "}
                                {(parcel.maxX - parcel.minX) * (parcel.maxZ - parcel.minZ)} m²
                              </div>
                            </div>
                            <button
                              type="button"
                              className="vrc-mob-mini-btn"
                              style={{ background: "#0f766e", color: "#fff" }}
                              onClick={() => onClaimLandParcel?.(parcel.id)}
                            >
                              🏷️ Claim Land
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
                                  {t("Owner:")} {parcel.owner} · {t("Area")} {area} m² · X:{parcel.minX}~{parcel.maxX}, Z:{parcel.minZ}~{parcel.maxZ}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                              {(
                                [
                                  { key: "allowBuild", label: "Allow Building" },
                                  { key: "allowFly", label: "Allow Flying" },
                                  { key: "safeZone", label: "Safe Zone" },
                                  { key: "publicEntry", label: "Public Entry" },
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
                                    {t(flagItem.label)}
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
                                {t("🚀 Teleport to this Land")}
                              </button>
                              <button
                                type="button"
                                className="vrc-mob-mini-btn"
                                onClick={() => {
                                  closeAllMenus();
                                  onToggleLandEdit?.();
                                }}
                              >
                                🔨 Open Land Editor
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
                      {t("← Back to Landmarks")}
                    </button>
                    <button
                      type="button"
                      className="vrc-mob-mini-btn"
                      onClick={() => {
                        closeAllMenus();
                        onBookmarkLandmark?.();
                      }}
                    >
                      📌 Bookmark Current Location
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
                  <strong>🛋️ Furniture Placement & Moving</strong>
                  <small>{t("90° top-down editing; drag furniture and decor with one finger")}</small>
                </button>
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    closeAllMenus();
                    onToggleLandEdit?.();
                  }}
                >
                  <strong>🧱 Ground, Walls & Parcel Decor</strong>
                  <small>{t("Switch terrain textures, water, and space boundaries")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("env")}>
                  <strong>🌤️ Lighting, Seasons & Sky</strong>
                  <small>{t("Adjust day/night, sun and moon, weather, and ambience presets")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>🔐 Private World Access</strong>
                  <small>{t("Manage friend visits, safety shield, and room members")}</small>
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
                    <strong>✨ Creator Menu (Import GLB)</strong>
                    <small>{t("Import local or online .glb models and place them in the current world")}</small>
                  </button>
                )}
              </div>
            )}

            {menuState.mainTab === "avatar-studio" && (
              <div className="vrc-mob-mm-grid">
                {(
                  [
                    { id: "realistic", title: "📷 Realistic Skin", desc: "Standard PBR materials and realistic lighting" },
                    { id: "semi-realistic", title: "✨ Semi-realistic Style", desc: "Soft subsurface scattering and warm skin tones" },
                    { id: "comic", title: "🗯️ Comic Toon Style", desc: "Three-step cel shading with comic outlines" },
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
                  <strong>💃 Expressions, Dance & Poses</strong>
                  <small>{t("Wave, dance, sit, lie down, and use the action wheel")}</small>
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
                  <strong>🪞 Open Personal Mirror</strong>
                  <small>{t("Preview your outfit, hairstyle, and render style in real time")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("capture")}>
                  <strong>📷 Capture Outfit Photos</strong>
                  <small>{t("Selfies with filters, depth of field, and live output")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "friends" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("chat")}>
                  <strong>💬 Friends, Voice & Stickers</strong>
                  <small>{t("Chat face-to-face on the same parcel and press-and-hold for expressions")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>👥 Online Friends & Room Members</strong>
                  <small>{t("View world members, mute or block users, and manage safety shield")}</small>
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
                    <strong>🔋 Low-power Text Chat</strong>
                    <small>{t("Pause 3D rendering and focus on text and voice with friends")}</small>
                  </button>
                )}
              </div>
            )}

            {menuState.mainTab === "groups" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>🏛️ Explore Communities</strong>
                  <small>{t("Find creator communities, hangout spaces, and group rooms")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("space")}>
                  <strong>🛡️ Community Room Permissions</strong>
                  <small>{t("Configure member access, voice rules, and safety levels")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "marketplace" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>🛍️ Creator Asset Marketplace</strong>
                  <small>{t("Browse avatar clothing, home decor, and world templates")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("favorites")}>
                  <strong>★ Wishlist & Saved Assets</strong>
                  <small>{t("View saved furniture and creator products")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "inventory" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("favorites")}>
                  <strong>🎒 Personal Inventory & Items</strong>
                  <small>{t("Manage owned furniture, props, and landmark bookmarks")}</small>
                </button>
                <button
                  type="button"
                  className="vrc-mob-mm-card"
                  onClick={() => {
                    closeAllMenus();
                    onToggleDecorate();
                  }}
                >
                  <strong>🛋️ Place in Current World</strong>
                  <small>{t("Switch to top-down edit mode to place inventory items")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "events" && (
              <div className="vrc-mob-mm-grid">
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("search")}>
                  <strong>📅 Ongoing Community Events</strong>
                  <small>{t("Music shows, creator meetups, and themed parties")}</small>
                </button>
                <button type="button" className="vrc-mob-mm-card" onClick={() => openPanelAndClose("capture")}>
                  <strong>📺 Event Capture & Live Streaming</strong>
                  <small>{t("Record and share live events from multiple cameras")}</small>
                </button>
              </div>
            )}

            {menuState.mainTab === "account" && (
              <div className="vrc-mob-qm-section">
                <label className="vrc-mob-toggle-row">
                  <span>{t("Floating thumbstick")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.floatingThumbstick}
                    onChange={(e) =>
                      setControlsCfg((prev) => ({ ...prev, floatingThumbstick: e.target.checked }))
                    }
                  />
                </label>
                <label className="vrc-mob-toggle-row">
                  <span>{t("Double-tap thumbstick to auto-walk")}</span>
                  <input
                    type="checkbox"
                    checked={controlsCfg.autoWalkEnabled}
                    onChange={(e) =>
                      setControlsCfg((prev) => ({ ...prev, autoWalkEnabled: e.target.checked }))
                    }
                  />
                </label>
                <label className="vrc-mob-toggle-row">
                  <span>Interaction mode: {controlsCfg.interactionMode === "direct-touch" ? "Direct Touch" : "Reticle Aim"}</span>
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
                  <span>🛡️ One-tap Safety Mode</span>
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
                    <strong>👁️ Camera Views</strong>
                    <small>{t("Rear, side, front, free, and first-person views")}</small>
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
                      <strong>🏠 Return to 2D portrait lobby</strong>
                      <small>{t("Return to your account home and world lobby")}</small>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div
            className="vrc-mob-mm-tabs"
            role="tablist"
            aria-label={t("InRealm Main Menu Tabs")}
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
                title={tab.englishLabel}
              >
                <span>{tab.icon}</span>
                <small>{t(tab.englishLabel)}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Joystick Long-Press Speed Slider */}
      {!activePanel && menuState.layer === "closed" && speedSliderOpen && (
        <div
          role="dialog"
          aria-label={t("Movement Speed")}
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
              ⚡ Movement Speed {speedScale.toFixed(1)}x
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
              aria-label="Close speed control"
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
              { label: "0.5x Slow Walk", val: 0.5 },
              { label: "1.0x Normal", val: 1.0 },
              { label: "2.0x Sprint", val: 2.0 },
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
                {t(preset.label)}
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
              {autoWalkActive ? t("Auto Walk") : knob.sprint ? t("Sprint") : knob.active ? t("Walk") : t("Move")}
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
            aria-label={t("Right thumb quick controls")}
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
                  title={flyActive ? "Land" : "Fly"}
                  aria-label={flyActive ? "Land" : "Fly"}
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
                  title={flyActive ? "Hold to ascend" : "Jump"}
                  aria-label={flyActive ? "Ascend" : "Jump"}
                  style={{ width: videoJoystickOnly ? 44 : 52, height: videoJoystickOnly ? 44 : 52, fontSize: 20 }}
                >
                  {flyActive ? "⬆️" : "🦘"}
                </button>
              </div>
            ) : (
              <>
                {stancePickerOpen && (
                  <div className="vrc-mob-stance-bar" role="menu" aria-label="Stance Selector">
                    {(
                      [
                        { id: "stand", label: "🧍 Stand" },
                        { id: "crouch", label: "🧎 Crouch" },
                        { id: "prone", label: "🛌 Prone" },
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
                    title="Action radial wheel"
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
                    title="Tap to interact or stand · Long-press to crouch or lie down"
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
