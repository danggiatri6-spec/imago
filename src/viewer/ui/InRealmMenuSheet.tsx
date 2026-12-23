import { useShowroomSelector } from "../store/useShowroomStore";
import { getRoleBadgeLabel, isApprovedCreator } from "../store/rolePolicy";
import { t, type AppLanguage } from "../../i18n";
import { IR_ENV_FILTERS } from "./inrealmPcLayout";
import type { SlActionId } from "./slMenuSchema";

export interface InRealmMenuSheetProps {
  isSignedIn: boolean;
  uiLanguage: AppLanguage;
  onSetLanguage: (next: AppLanguage) => void;
  onDispatchMenuAction: (actionId: SlActionId) => void;
  onClose: () => void;
  envFilter: string;
  onEnvFilterChange: (id: string) => void;
  layoutMode: "minimal" | "classic";
  onLayoutModeChange: (mode: "minimal" | "classic") => void;
  fps: number;
  drawDistance: number;
  lodFactor: number;
  onDrawDistanceChange: (value: number) => void;
  onLodFactorChange: (value: number) => void;
  onApplyForCreator?: () => void;
}

/**
 * Menu ≡ drawer: account, preferences, environment filter capsules, shortcuts,
 * OBS / live control and workspace mode. Never opens on its own.
 */
export function InRealmMenuSheet({
  isSignedIn,
  uiLanguage,
  onSetLanguage,
  onDispatchMenuAction,
  onClose,
  envFilter,
  onEnvFilterChange,
  layoutMode,
  onLayoutModeChange,
  fps,
  drawDistance,
  lodFactor,
  onDrawDistanceChange,
  onLodFactorChange,
  onApplyForCreator,
}: InRealmMenuSheetProps) {
  const role = useShowroomSelector((s) => s.role);
  const onOwnLand = useShowroomSelector((s) => s.onOwnLand);
  const personalLightEnabled = useShowroomSelector((s) => s.personalLightEnabled);

  const run = (actionId: SlActionId) => {
    onDispatchMenuAction(actionId);
    onClose();
  };

  return (
    <div className="ir-panel-body ir-menu-sheet">
      <div className="ir-section-title">{t("Account")}</div>
      <div className="ir-menu-account-row">
        <span className="ir-account-avatar" aria-hidden="true">◉</span>
        <div className="ir-account-meta">
          <strong>{isSignedIn ? t("Signed in") : t("Explorer (signed out)")}</strong>
          <span>{t(isSignedIn ? `Role: ${getRoleBadgeLabel(role)}` : "Sign in to unlock avatar, assets and building")}</span>
        </div>
      </div>
      <div className="ir-menu-action-grid">
        <button type="button" className="ir-menu-action" onClick={() => run("me.profile")}>
          {t("Profile")}
        </button>
        <button
          type="button"
          className={isApprovedCreator(role) || onOwnLand ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => run("build.creatorMode")}
          title={isSignedIn ? t("Toggle Creator Mode") : t("Creator mode requires sign-in")}
        >
          {t("Creator Workspace")}
        </button>
        {isSignedIn && !isApprovedCreator(role) && onApplyForCreator && (
          <button type="button" className="ir-menu-action" onClick={() => { onApplyForCreator(); onClose(); }}>
            {t("申请 Creator 提权")}
          </button>
        )}
        <button type="button" className="ir-menu-action" onClick={() => {
          if (isSignedIn && !isApprovedCreator(role) && onApplyForCreator) {
            onApplyForCreator();
            onClose();
            return;
          }
          run("build.upload.exhibit");
        }}>
          {t("Upload Exhibit")}
        </button>
        <button type="button" className="ir-menu-action" onClick={() => run("world.aboutLand")}>
          {t("Land Info")}
        </button>
      </div>

      <div className="ir-section-title">{t("Environment Filters")}</div>
      <div className="ir-filter-capsules" role="group" aria-label={t("Environment Filters")}>
        {IR_ENV_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className={envFilter === filter.id ? "ir-filter-capsule active" : "ir-filter-capsule"}
            aria-pressed={envFilter === filter.id}
            onClick={() => {
              onEnvFilterChange(filter.id);
              onDispatchMenuAction("world.env.inRealmPanel");
            }}
          >
            <span className="ir-filter-swatch" style={{ background: filter.swatch }} aria-hidden="true" />
            <span>{uiLanguage === "en" ? filter.labelEn : filter.labelZh}</span>
          </button>
        ))}
      </div>
      <div className="ir-menu-action-grid">
        <button type="button" className="ir-menu-action" onClick={() => run("world.env.regionEditor")}>
          {t("Weather & Sky")}
        </button>
        <button
          type="button"
          className={personalLightEnabled ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => run("world.env.personalLighting")}
        >
          {t("Personal Lighting")}
        </button>
      </div>

      <div className="ir-section-title">{t("Preferences")}</div>
      <label className="ir-range-row">
        <span>{t("Draw Distance")}</span>
        <strong>{drawDistance} m</strong>
        <input
          type="range"
          min={32}
          max={512}
          step={16}
          value={drawDistance}
          onChange={(e) => onDrawDistanceChange(Number(e.target.value))}
        />
      </label>
      <label className="ir-range-row">
        <span>{t("LOD Factor")}</span>
        <strong>{lodFactor.toFixed(1)}</strong>
        <input
          type="range"
          min={1}
          max={4}
          step={0.1}
          value={lodFactor}
          onChange={(e) => onLodFactorChange(Number(e.target.value))}
        />
      </label>
      <div className="ir-menu-action-grid">
        <button type="button" className="ir-menu-action" onClick={() => run("me.preferences")}>
          {t("All Preferences")}
        </button>
        <button type="button" className="ir-menu-action" onClick={() => run("adv.stats")}>
          {t("Statistics")} · {fps > 0 ? `${fps} FPS` : "—"}
        </button>
        <button type="button" className="ir-menu-action" onClick={() => run("help.shortcuts")}>
          {t("Keyboard Shortcuts")}
        </button>
        <button type="button" className="ir-menu-action" onClick={() => run("adv.liveStream")}>
          {t("OBS / Live")}
        </button>
      </div>

      <div className="ir-section-title">{t("Language & Layout")}</div>
      <div className="ir-menu-action-grid">
        <button
          type="button"
          className={uiLanguage === "zh-CN" ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => onSetLanguage("zh-CN")}
        >
          简体中文
        </button>
        <button
          type="button"
          className={uiLanguage === "en" ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => onSetLanguage("en")}
        >
          English
        </button>
        <button
          type="button"
          className={layoutMode === "minimal" ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => {
            onLayoutModeChange("minimal");
            onClose();
          }}
        >
          {t("InRealm Minimal")}
        </button>
        <button
          type="button"
          className={layoutMode === "classic" ? "ir-menu-action active" : "ir-menu-action"}
          onClick={() => {
            onLayoutModeChange("classic");
            onClose();
          }}
        >
          {t("Firestorm Classic")}
        </button>
      </div>
    </div>
  );
}
