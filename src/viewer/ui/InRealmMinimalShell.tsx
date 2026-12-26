import { useCallback, useEffect, useState } from "react";
import { getCurrentAppLanguage, saveAppLanguage, setCurrentAppLanguage, t, type AppLanguage } from "../../i18n";
import { showroomStore, useShowroomSelector, type NearbyChatEntry, type UserRole } from "../store/useShowroomStore";
import { resolveParcelPermissions } from "../store/useShowroomStore";
import { getIrPanelSide, getVisibleIrRailItems, toggleIrPanel, type IrRailPanelId } from "./inrealmPcLayout";
import { InRealmRailIcon } from "./InRealmIcons";
import { InRealmChatCapsule } from "./InRealmChatCapsule";
import { InRealmMenuSheet } from "./InRealmMenuSheet";
import { AvatarOutfitsFloater } from "./AvatarOutfitsFloater";
import { InRealmSidePanels } from "./InRealmSidePanels";
import { SlDialogModal } from "./SlDialogModal";
import { SlPieMenu } from "./SlPieMenu";
import type { PieActionId } from "./slMenuSchema";
import type { FavoriteBodyItem } from "../social/favoritesAndSearch";
import type { InRealmMinimalProps, SlDesktopShellProps } from "./SlDesktopShell";

const LAYOUT_KEY = "inrealm.pc.layout";
const FILTER_KEY = "inrealm.pc.envFilter";

type MinimalShellProps = InRealmMinimalProps &
  Pick<
    SlDesktopShellProps,
    | "worldTitle"
    | "avatarCoords"
    | "landImpactUsed"
    | "landImpactBudget"
    | "fps"
    | "drawCalls"
    | "triangles"
    | "textures"
    | "isFlying"
    | "isSitting"
    | "slGizmoMode"
    | "slGridSnap"
    | "onCycleGridSnap"
    | "onDispatchMenuAction"
    | "onGoHome"
    | "onTeleportBooth"
    | "onPieAction"
    | "onDialogButton"
    | "onSubmitNearbyChat"
    | "onApplyHudSwatch"
    | "onPersonalLightingChange"
    | "landOwnerModeAvailable"
    | "landOwnerModeActive"
    | "isSignedIn"
    | "onApplyForCreator"
  > & {
    role: UserRole;
    nearbyChatHistory: readonly NearbyChatEntry[];
  };

/**
 * Default InRealm PC layout:
 * - 44px left rail with 7 unique entries (no persistent top menu or bottom toolbar)
 * - at most two side-docked panels: first left beside rail, second right
 * - single bottom chat capsule with fade-in message popover
 * - hover-only top-right space/coordinate/notification chip
 */
export function InRealmMinimalShell({
  worldTitle,
  avatarCoords,
  fps,
  drawCalls,
  triangles,
  landImpactUsed,
  landImpactBudget,
  isFlying,
  isSignedIn,
  role,
  landOwnerModeAvailable,
  landOwnerModeActive,
  onApplyForCreator,
  nearbyChatHistory,
  onSubmitNearbyChat,
  onDispatchMenuAction,
  onTeleportBooth,
  onGoHome,
  onPieAction,
  onDialogButton,
  onApplyHudSwatch,
  onPersonalLightingChange,
  ...minimalProps
}: MinimalShellProps) {
  const [uiLanguage, setUiLanguage] = useState<AppLanguage>(() => getCurrentAppLanguage());
  const [openPanels, setOpenPanels] = useState<IrRailPanelId[]>([]);
  const [topVisible, setTopVisible] = useState(false);
  const [envFilter, setEnvFilter] = useState<string>(() => {
    try {
      return window.localStorage.getItem(FILTER_KEY) || "anime-clear";
    } catch {
      return "anime-clear";
    }
  });
  const [layoutMode, setLayoutMode] = useState<"minimal" | "classic">(() => {
    try {
      return window.localStorage.getItem(LAYOUT_KEY) === "classic" ? "classic" : "minimal";
    } catch {
      return "minimal";
    }
  });
  const drawDistance = useShowroomSelector((s) => s.drawDistance);
  const lodFactor = useShowroomSelector((s) => s.lodFactor);
  const quickPrefsOpen = useShowroomSelector((s) => s.quickPrefsOpen);
  const statsBarOpen = useShowroomSelector((s) => s.statsBarOpen);
  const aboutLandOpen = useShowroomSelector((s) => s.aboutLandOpen);
  const activeCreatorHud = useShowroomSelector((s) => s.activeCreatorHud);
  const activeDialog = useShowroomSelector((s) => s.activeDialog);
  const personalLightEnabled = useShowroomSelector((s) => s.personalLightEnabled);
  const personalLightIntensity = useShowroomSelector((s) => s.personalLightIntensity);
  const personalLightAzimuth = useShowroomSelector((s) => s.personalLightAzimuth);
  useEffect(() => {
    const syncLang = () => setUiLanguage(getCurrentAppLanguage());
    window.addEventListener("imago-language-change", syncLang);
    return () => window.removeEventListener("imago-language-change", syncLang);
  }, []);

  // Alt+I / menu "My Inventory" opens the same docked rail panel, not a second window.
  useEffect(() => {
    const onOpenRailPanel = (event: Event) => {
      const detail = (event as CustomEvent<IrRailPanelId | { id: IrRailPanelId; avatarTab?: "presets" | "outfits" } | undefined>).detail;
      if (!detail) return;
      const id = typeof detail === "string" ? detail : detail.id;
      if (typeof detail === "object" && detail.avatarTab) {
        setAvatarTab(detail.avatarTab);
        setOpenPanels((cur) => cur.includes("avatar") ? cur : toggleIrPanel(cur, "avatar"));
        return;
      }
      setOpenPanels((cur) => toggleIrPanel(cur.filter((item) => item !== id), id));
    };
    window.addEventListener("inrealm:open-rail-panel", onOpenRailPanel);
    return () => window.removeEventListener("inrealm:open-rail-panel", onOpenRailPanel);
  }, []);

  const setLanguage = useCallback((next: AppLanguage) => {
    setUiLanguage(next);
    setCurrentAppLanguage(next);
    saveAppLanguage(next);
  }, []);

  const [avatarTab, setAvatarTab] = useState<"presets" | "outfits">("presets");

  const togglePanel = useCallback((id: IrRailPanelId) => {
    setOpenPanels((cur) => toggleIrPanel(cur, id));
  }, []);

  const closePanel = useCallback((id: IrRailPanelId) => {
    setOpenPanels((cur) => cur.filter((item) => item !== id));
  }, []);

  const changeFilter = useCallback((id: string) => {
    setEnvFilter(id);
    try {
      window.localStorage.setItem(FILTER_KEY, id);
    } catch {
      // ignore
    }
  }, []);

  const changeLayoutMode = useCallback((mode: "minimal" | "classic") => {
    setLayoutMode(mode);
    try {
      window.localStorage.setItem(LAYOUT_KEY, mode);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent("inrealm:layout-change", { detail: mode }));
  }, []);

  const signedIn = Boolean(isSignedIn);
  const permissions = resolveParcelPermissions(role);
  const railItems = getVisibleIrRailItems(signedIn);
  const fpsColor = fps >= 45 ? "#9ecbff" : fps >= 25 ? "#e2e8f0" : "#fca5a5";
  const unreadCount = nearbyChatHistory.filter((m) => !m.isSystem).length;

  const renderPanel = (id: IrRailPanelId) => {
    const side = getIrPanelSide(openPanels, id);
    const title =
      id === "avatar" ? t("Avatar & Outfits")
      : id === "inventory" ? t("My Inventory")
      : id === "places" ? t("Places & People")
      : id === "camera" ? t("Camera & Live")
      : id === "move" ? t("Move & View")
      : id === "build" ? t("Build Inspector")
      : t("Menu");
    return (
      <aside
        key={id}
        className={`ir-docked-panel ${side}`}
        data-imago-window={`ir-panel-${id}`}
        role="complementary"
        aria-label={title}
      >
        <div className="ir-docked-titlebar" data-imago-window-header>
          {id === "avatar" ? (
            <div className="ir-title-tabs" role="tablist" aria-label={title}>
              <button
                type="button"
                role="tab"
                aria-selected={avatarTab === "presets"}
                className={avatarTab === "presets" ? "ir-tab active" : "ir-tab"}
                onClick={() => setAvatarTab("presets")}
              >
                {t("Presets")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={avatarTab === "outfits"}
                className={avatarTab === "outfits" ? "ir-tab active" : "ir-tab"}
                onClick={() => setAvatarTab("outfits")}
              >
                {t("My Outfits")}
              </button>
            </div>
          ) : (
            <span className="ir-docked-title">{title}</span>
          )}
          <button
            type="button"
            data-imago-window-close
            className="ir-panel-x"
            aria-label={t("Close")}
            onClick={() => closePanel(id)}
          >
            ✕
          </button>
        </div>
        <div className="ir-docked-content">
          {id === "avatar" ? (
            <AvatarOutfitsFloater
              tab={avatarTab}
              isSignedIn={signedIn}
              uiLanguage={uiLanguage}
              activeVrmUrl={minimalProps.activeVrmUrl}
              baseOutfitEquipped={minimalProps.baseOutfitEquipped}
              outfitTheme={minimalProps.outfitTheme}
              accessories={minimalProps.accessories}
              makehumanIds={minimalProps.makehumanIds}
              favorites={minimalProps.favorites.filter((f) => f.category === "body") as FavoriteBodyItem[]}
              onApplyBody={minimalProps.onApplyBody}
              onApplyOutfitPreset={minimalProps.onApplyOutfitPreset}
              onToggleBaseOutfit={minimalProps.onToggleBaseOutfit}
              onChangeOutfitTheme={minimalProps.onChangeOutfitTheme}
              onToggleAccessory={minimalProps.onToggleAccessory}
              onCaptureOutfitPreview={minimalProps.onCaptureOutfitPreview}
              onDispatchMenuAction={onDispatchMenuAction}
            />
          ) : id === "menu" ? (
            <InRealmMenuSheet
              isSignedIn={signedIn}
              uiLanguage={uiLanguage}
              onSetLanguage={setLanguage}
              onDispatchMenuAction={onDispatchMenuAction}
              onClose={() => closePanel("menu")}
              envFilter={envFilter}
              onEnvFilterChange={changeFilter}
              layoutMode={layoutMode}
              onLayoutModeChange={changeLayoutMode}
              fps={fps}
              drawDistance={drawDistance}
              lodFactor={lodFactor}
              onDrawDistanceChange={(v) => showroomStore.setDrawDistance(v)}
              onLodFactorChange={(v) => showroomStore.setLodFactor(v)}
              onApplyForCreator={onApplyForCreator}
            />
          ) : (
            <InRealmSidePanels
              panel={id}
              uiLanguage={uiLanguage}
              isSignedIn={signedIn}
              role={role}
              landOwnerModeAvailable={Boolean(landOwnerModeAvailable)}
              favorites={minimalProps.favorites}
              placedObjects={minimalProps.placedObjects}
              selectedObjectId={minimalProps.selectedObjectId}
              onSelectObject={minimalProps.onSelectObject}
              onUpdatePlacedObject={minimalProps.onUpdatePlacedObject}
              onApplyBody={minimalProps.onApplyBody}
              onApplyClothing={minimalProps.onApplyClothing}
              onRezObject={minimalProps.onRezObject}
              onRezDecor={minimalProps.onRezDecor}
              onTeleportToLandmark={minimalProps.onTeleportToLandmark}
              onCaptureLandmarkPreview={minimalProps.onCaptureLandmarkPreview}
              onSaveCurrentLandmark={minimalProps.onSaveCurrentLandmark}
              onApplyTexture={minimalProps.onApplyTexture}
              onUnequipAll={minimalProps.onUnequipAll}
              onRemoveFavorite={minimalProps.onRemoveFavorite}
              onApplyOutfitPreset={minimalProps.onApplyOutfitPreset}
              onCaptureOutfitPreview={minimalProps.onCaptureOutfitPreview}
              onToggleBaseOutfit={minimalProps.onToggleBaseOutfit}
              activeVrmUrl={minimalProps.activeVrmUrl}
              baseOutfitEquipped={minimalProps.baseOutfitEquipped}
              activeOutfitTheme={minimalProps.outfitTheme}
              equippedAccessories={minimalProps.accessories}
              equippedMakehumanIds={minimalProps.makehumanIds}
              requestedKindFilter={minimalProps.requestedFavCategory === "body"
                ? "bodypart"
                : minimalProps.requestedFavCategory === "object" ||
                    minimalProps.requestedFavCategory === "landmark" ||
                    minimalProps.requestedFavCategory === "clothing" ||
                    minimalProps.requestedFavCategory === "texture"
                  ? minimalProps.requestedFavCategory
                  : null}
              onTeleportBooth={onTeleportBooth}
              onDispatchMenuAction={onDispatchMenuAction}
              cameraMode={minimalProps.cameraMode}
              onSetCameraMode={minimalProps.onSetCameraMode}
              isFlying={isFlying}
            />
          )}
        </div>
      </aside>
    );
  };

  return (
    <div className={`ir-minimal-shell ir-env-${envFilter}`}>
      {/* Hover-only top-right overlay: no persistent top menu tree */}
      <div
        className="ir-top-hover-zone"
        onMouseEnter={() => setTopVisible(true)}
        onMouseLeave={() => setTopVisible(false)}
      >
        {topVisible && (
          <div className="ir-top-overlay" role="status">
            <button type="button" className="ir-top-space" onClick={() => onGoHome?.()} title={t("Return to home")}>
              <span>{worldTitle}</span>
              <small>
                {Math.round(avatarCoords.x + 128)}, {Math.round(avatarCoords.y + 24)}, {Math.round(avatarCoords.z + 128)}
              </small>
            </button>
            <span className="ir-top-status" title={`${fps} FPS · ${drawCalls} DC · LI ${landImpactUsed}/${landImpactBudget}`}>
              {fps > 0 ? `${fps} FPS` : "—"} · LI {landImpactUsed}
            </span>
            {activeDialog && <span className="ir-top-alert" title={activeDialog.objectName}>●</span>}
            <button
              type="button"
              className="ir-top-notify"
              aria-label={t("Notifications")}
              onClick={() => togglePanel("places")}
            >
              ◉{unreadCount > 0 && <span className="ir-top-badge">{unreadCount}</span>}
            </button>
          </div>
        )}
      </div>

      {/* Only permanent HUD entry: 44px linear-icon rail */}
      <nav className="ir-rail" aria-label={t("InRealm Navigation Rail")}>
        <div className="ir-rail-top">
          {railItems.filter((item) => !item.atBottom).map((item) => {
            const active = openPanels.includes(item.id);
            const label = uiLanguage === "en" ? item.labelEn : item.labelZh;
            const desc = uiLanguage === "en" ? item.descEn : item.descZh;
            return (
              <button
                key={item.id}
                type="button"
                className={active ? "ir-rail-btn active" : "ir-rail-btn"}
                aria-pressed={active}
                aria-label={label}
                title={`${label} — ${desc}`}
                onClick={() => togglePanel(item.id)}
              >
                <InRealmRailIcon name={item.icon} />
              </button>
            );
          })}
        </div>
        <div className="ir-rail-spacer" />
        {railItems.filter((item) => item.atBottom).map((item) => {
          const active = openPanels.includes(item.id);
          const label = uiLanguage === "en" ? item.labelEn : item.labelZh;
          const desc = uiLanguage === "en" ? item.descEn : item.descZh;
          return (
            <button
              key={item.id}
              type="button"
              className={active ? "ir-rail-btn active" : "ir-rail-btn"}
              aria-pressed={active}
              aria-label={label}
              title={`${label} — ${desc}`}
              onClick={() => togglePanel(item.id)}
            >
              <InRealmRailIcon name={item.icon} />
            </button>
          );
        })}
      </nav>

      {openPanels.map(renderPanel)}

      <InRealmChatCapsule
        messages={nearbyChatHistory}
        onSubmit={onSubmitNearbyChat}
        onOpenHistory={() => togglePanel("places")}
      />

      {/* Existing SL contextual windows, opened only by explicit actions */}
      <SlDialogModal onSelectButton={onDialogButton} />
      <SlPieMenu
        onAction={onPieAction as (action: PieActionId, ctx: { targetType: string; targetId?: string; targetName?: string; worldPoint?: { x: number; y: number; z: number }; isSitting?: boolean }) => void}
        landOwnerModeActive={Boolean(landOwnerModeActive)}
        isSignedIn={signedIn}
      />
      {activeCreatorHud && (
        <aside className="sl-floater sl-creator-hud" data-imago-window="sl-creator-hud" aria-label={t("Creator Texture HUD")}>
          <div className="sl-floater-header">
            <span>HUD · {activeCreatorHud.title}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setActiveCreatorHud(null)}>✕</button>
          </div>
          <div className="sl-hud-swatches">
            {activeCreatorHud.swatches.map((sw) => (
              <button
                key={sw.id}
                type="button"
                className="sl-hud-swatch-btn"
                onClick={() => onApplyHudSwatch(activeCreatorHud.objectId, sw.id, sw.label, sw.colorHex)}
              >
                {sw.colorHex && <span className="sl-hud-swatch-dot" style={{ backgroundColor: sw.colorHex }} />}
                <span>{sw.label}</span>
              </button>
            ))}
          </div>
        </aside>
      )}
      {statsBarOpen && (
        <aside className="sl-floater sl-stats-floater" data-imago-window="sl-stats" aria-label={t("Statistics Bar")}>
          <div className="sl-floater-header">
            <span>{t("Statistics Bar")}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setStatsBarOpen(false)}>✕</button>
          </div>
          <div className="sl-stats-rows">
            <div><span>FPS</span><strong style={{ color: fpsColor }}>{fps}</strong></div>
            <div><span>{t("Draw Calls")}</span><strong>{drawCalls}</strong></div>
            <div><span>{t("Triangles")}</span><strong>{triangles.toLocaleString()}</strong></div>
            <div><span>{t("Land Impact")}</span><strong>{landImpactUsed} / {landImpactBudget}</strong></div>
          </div>
        </aside>
      )}
      {aboutLandOpen && (
        <aside className="sl-floater sl-about-land" data-imago-window="sl-about-land" aria-label={t("About Land")}>
          <div className="sl-floater-header">
            <span>About Land — {worldTitle}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setAboutLandOpen(false)}>✕</button>
          </div>
          <div className="sl-floater-body">
            <div className="sl-kv"><span>{t("Current Role")}</span><strong>{role.toUpperCase()}</strong></div>
            <div className="sl-kv"><span>{t("Create Objects")}</span><strong>{permissions.allowCreateObjects ? "Allowed" : "Locked"}</strong></div>
            <div className="sl-kv"><span>{t("Land Impact")}</span><strong>{landImpactUsed} / {landImpactBudget} LI</strong></div>
          </div>
        </aside>
      )}
      {quickPrefsOpen && (
        <aside className="sl-floater sl-quickprefs" data-imago-window="sl-quickprefs" aria-label={t("Quick Preferences")}>
          <div className="sl-floater-header">
            <span>{t("Quick Preferences")}</span>
            <button type="button" data-imago-window-close onClick={() => showroomStore.setQuickPrefsOpen(false)}>✕</button>
          </div>
          <div className="sl-floater-body">
            <label className="ir-check-row">
              <span>{t("Personal Lighting")}</span>
              <input
                type="checkbox"
                checked={personalLightEnabled}
                onChange={(e) => {
                  showroomStore.updatePersonalLighting({ personalLightEnabled: e.target.checked });
                  onPersonalLightingChange(e.target.checked, personalLightIntensity, personalLightAzimuth);
                }}
              />
            </label>
          </div>
        </aside>
      )}
    </div>
  );
}
