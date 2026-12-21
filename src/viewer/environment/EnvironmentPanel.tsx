import { t } from "../../i18n";
import { useState } from "react";
import type { WaterMode } from "../../types";
import { EEPDayCycleEditor } from "./EEPDayCycleEditor";
import type { EepEnvironmentAsset } from "./dayCycle";
import {
  ENVIRONMENT_MOOD_PRESETS,
  kelvinToSunHex,
  loadHiddenClassicPresetIds,
  saveHiddenClassicPresetIds,
  type EnvironmentMoodId,
  type EnvironmentSettings,
  type SavedCustomEnvironmentPreset,
} from "./environmentConfig";

export interface EnvironmentPanelProps {
  open: boolean;
  onClose: () => void;
  env: EnvironmentSettings;
  customPresets: SavedCustomEnvironmentPreset[];
  onSelectMood: (mood: EnvironmentMoodId) => void;
  onUpdateEnv: (patch: Partial<EnvironmentSettings>) => void;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (preset: SavedCustomEnvironmentPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  scopeKey?: string;
  onSaveSharedEnvironment?: (scope: "region" | "parcel", asset: EepEnvironmentAsset) => Promise<void>;
}

type TimeOfDayId = "morning" | "noon" | "afternoon" | "night";

const TIME_OF_DAY_PRESETS: Array<{
  id: TimeOfDayId;
  label: string;
  mood: EnvironmentMoodId;
  patch: Partial<EnvironmentSettings>;
}> = [
  {
    id: "morning",
    label: "🌅 Morning",
    mood: "sunny",
    patch: {
      sunEnabled: true,
      moonEnabled: false,
      sunElevation: 26,
      sunAzimuth: 32,
      sunIntensity: 1.95,
      ambientIntensity: 0.78,
      sunColor: "#fff3d6",
      cloudDensity: 0.4,
      starDensity: 0.08,
      moonElevation: 10,
      moonAzimuth: 15,
      moonPhase: 0.35,
      moonSize: 1.0,
    },
  },
  {
    id: "noon",
    label: "☀️ Noon",
    mood: "sunny",
    patch: {
      sunEnabled: true,
      moonEnabled: false,
      sunElevation: 68,
      sunAzimuth: 12,
      sunIntensity: 2.45,
      ambientIntensity: 0.92,
      sunColor: "#ffffff",
      cloudDensity: 0.35,
      starDensity: 0.0,
      moonElevation: 9,
      moonAzimuth: 15,
      moonPhase: 0.25,
      moonSize: 0.95,
    },
  },
  {
    id: "afternoon",
    label: "🌇 Afternoon",
    mood: "sunset",
    patch: {
      sunEnabled: true,
      moonEnabled: false,
      sunElevation: 14,
      sunAzimuth: 345,
      sunIntensity: 2.15,
      ambientIntensity: 0.68,
      sunColor: "#ffb870",
      cloudDensity: 0.5,
      starDensity: 0.42,
      moonElevation: 10,
      moonAzimuth: 16,
      moonPhase: 0.42,
      moonSize: 1.15,
    },
  },
  {
    id: "night",
    label: "🌙 Night",
    mood: "moonlit",
    patch: {
      sunEnabled: false,
      moonEnabled: true,
      sunElevation: -8,
      sunAzimuth: 180,
      sunIntensity: 1.15,
      ambientIntensity: 0.74,
      sunColor: "#9cc4ff",
      cloudDensity: 0.24,
      starDensity: 0.98,
      starSize: 1.2,
      moonElevation: 10,
      moonAzimuth: 15,
      moonPhase: 0.5,
      moonSize: 1.35,
    },
  },
];

const WATER_MODES: Array<{ id: WaterMode | "off"; label: string }> = [
  { id: "ocean", label: "Deep Ocean + Coastal Waves" },
  { id: "river", label: "Winding River" },
  { id: "lake", label: "Calm Lake Cove" },
  { id: "off", label: "Water Off" },
];

function formatMoonPhaseLabel(phase: number): string {
  if (phase < 0.08 || phase > 0.92) return "🌑 New Moon";
  if (phase < 0.22) return "🌒 Crescent Moon";
  if (phase < 0.32) return "🌓 First Quarter";
  if (phase < 0.44) return "🌔 Waxing Gibbous";
  if (phase <= 0.56) return "🌕 Full Moon";
  if (phase < 0.72) return "🌖 Waning Gibbous";
  if (phase < 0.82) return "🌗 Last Quarter";
  return "🌘 Waning Crescent";
}

function detectActiveTimeOfDay(env: EnvironmentSettings): TimeOfDayId | null {
  if (env.mood === "moonlit" || env.mood === "sl-midnight-indigo" || env.sunElevation <= 2) return "night";
  if (env.mood === "sunset" || env.sunElevation <= 18) return "afternoon";
  if (env.sunElevation >= 52) return "noon";
  return "morning";
}

export function EnvironmentPanel({
  open,
  onClose,
  env,
  customPresets,
  onSelectMood,
  onUpdateEnv,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  scopeKey = "current-world",
  onSaveSharedEnvironment,
}: EnvironmentPanelProps) {
  const [presetNameInput, setPresetNameInput] = useState("");
  const [hiddenClassicIds, setHiddenClassicIds] = useState<EnvironmentMoodId[]>(() => loadHiddenClassicPresetIds());

  const sunEnabled =
    env.sunEnabled !== undefined
      ? env.sunEnabled
      : env.moonEnabled !== undefined
        ? !env.moonEnabled
        : env.mood !== "moonlit" && env.mood !== "sl-midnight-indigo" && env.sunElevation > 0;
  const moonEnabled =
    env.moonEnabled !== undefined
      ? env.moonEnabled
      : env.sunEnabled !== undefined
        ? !env.sunEnabled
        : !sunEnabled;

  const [activeCat, setActiveCat] = useState<"daycycle" | "tod" | "sun" | "moon" | "weather" | "ocean" | "filter" | null>(null);

  if (!open) return null;

  const allPresets = Object.values(ENVIRONMENT_MOOD_PRESETS);
  const worldPresets = allPresets.filter((p) => p.category === "world");
  const slBloggerPresets = allPresets.filter((p) => p.category === "sl-blogger" && !hiddenClassicIds.includes(p.id));
  const activeMoodMeta = ENVIRONMENT_MOOD_PRESETS[env.mood];
  const activeTod = detectActiveTimeOfDay(env);

  const ringCats: Array<{
    id: "daycycle" | "tod" | "sun" | "moon" | "weather" | "ocean" | "filter";
    icon: string;
    label: string;
    angleDeg: number;
  }> = [
    { id: "daycycle", icon: "⏱️", label: "EEP Day Cycle", angleDeg: -90 },
    { id: "tod", icon: "🕒", label: "Time of Day", angleDeg: -38 },
    { id: "sun", icon: "☀️", label: "Sun", angleDeg: 14 },
    { id: "weather", icon: "🌦️", label: "Weather", angleDeg: 66 },
    { id: "ocean", icon: "🌊", label: "Water", angleDeg: 118 },
    { id: "moon", icon: "🌙", label: "Moon & Stars", angleDeg: 170 },
    { id: "filter", icon: "🎨", label: "Atmosphere", angleDeg: 222 },
  ];
  const ringRadius = 52;

  return (
    <div
      style={{
        position: "fixed",
        left: 14,
        bottom: 18,
        zIndex: 46,
        pointerEvents: "none",
      }}
      aria-label={t("Circular Environment Menu")}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* Circular Environment Wheel in Bottom-Left */}
      <div
        style={{
          position: "relative",
          width: 156,
          height: 156,
          borderRadius: "50%",
          background: "#000000",
          border: "1.5px solid rgba(255, 255, 255, 0.22)",
          boxShadow: "0 16px 42px rgba(0, 0, 0, 0.72)",
          pointerEvents: "auto",
        }}
      >
        {ringCats.map((cat) => {
          const rad = (cat.angleDeg * Math.PI) / 180;
          const tx = Math.cos(rad) * ringRadius;
          const ty = Math.sin(rad) * ringRadius;
          const isActive = activeCat === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              title={t(cat.label)}
              aria-label={t(cat.label)}
              aria-pressed={isActive}
              onClick={() => setActiveCat((prev) => (prev === cat.id ? null : cat.id))}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 38,
                height: 38,
                borderRadius: "50%",
                transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px))`,
                background: isActive ? "rgba(23, 158, 163, 0.68)" : "rgba(255, 255, 255, 0.08)",
                border: isActive ? "1.5px solid #67e8f9" : "1px solid rgba(255, 255, 255, 0.22)",
                color: "#f8fafc",
                fontSize: 17,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                padding: 0,
              }}
            >
              {cat.icon}
            </button>
          );
        })}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Environment Menu"
          title="Close"
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 42,
            height: 42,
            borderRadius: "50%",
            transform: "translate(-50%, -50%)",
            background: "rgba(255, 255, 255, 0.1)",
            border: "1.5px solid rgba(103, 232, 249, 0.55)",
            color: "#ecfeff",
            fontSize: 19,
            lineHeight: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
        >
          ×
        </button>
      </div>

      {/* Right Slide-Out Drawer for Selected Circular Category */}
      {activeCat && (
        <aside
          aria-label="Environment Options Panel"
          style={{
            position: "absolute",
            left: "calc(100% + 12px)",
            bottom: 0,
            width: "min(272px, calc(100vw - 186px))",
            maxHeight: "min(70vh, 430px)",
            overflowY: "auto",
            background: "#000000",
            border: "1px solid rgba(255, 255, 255, 0.2)",
            borderRadius: 16,
            padding: 12,
            color: "#f8fafc",
            boxShadow: "0 18px 48px rgba(0, 0, 0, 0.78)",
            pointerEvents: "auto",
            animation: "envSlideRight 180ms cubic-bezier(0.22, 1, 0.36, 1)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            fontSize: 12,
          }}
        >
          {activeCat === "daycycle" && <EEPDayCycleEditor env={env} onUpdateEnv={onUpdateEnv} scopeKey={scopeKey} onSaveSharedEnvironment={onSaveSharedEnvironment} />}

          {activeCat === "tod" && (
            <>
              <div style={{ fontWeight: 700, fontSize: 12, color: "#67e8f9" }}>{t("🕒 Time of Day")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                {TIME_OF_DAY_PRESETS.map((tod) => (
                  <button
                    key={tod.id}
                    type="button"
                    className={activeTod === tod.id ? "filter active" : "filter"}
                    aria-pressed={activeTod === tod.id}
                    onClick={() => {
                      onSelectMood(tod.mood);
                      onUpdateEnv({ mood: tod.mood, ...tod.patch });
                    }}
                  >
                    {t(tod.label)}
                  </button>
                ))}
              </div>
            </>
          )}

          {activeCat === "sun" && (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 700, fontSize: 12, color: "#fcd34d" }}>{t("☀️ Sun Settings")}</span>
                <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 11 }}>
                  <input
                    type="checkbox"
                    checked={sunEnabled}
                    aria-label="Enable Sun Settings"
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdateEnv(checked ? { sunEnabled: true, moonEnabled: false } : { sunEnabled: false });
                    }}
                  />
                  {t("Enable")}
                </label>
              </div>
              <label>
                ☀️ {t("Sun Elevation")}: {env.sunElevation.toFixed(0)}°
                <input
                  type="range"
                  min={-12}
                  max={85}
                  step={1}
                  value={env.sunElevation}
                  onChange={(e) => onUpdateEnv({ sunElevation: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ☀️ {t("Sun Azimuth")}: {env.sunAzimuth.toFixed(0)}°
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={2}
                  value={env.sunAzimuth}
                  onChange={(e) => onUpdateEnv({ sunAzimuth: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ☀️ {t("Sun Size")}: {(env.sunSize ?? 1.0).toFixed(1)}x
                <input
                  type="range"
                  min={0.5}
                  max={2.6}
                  step={0.1}
                  value={env.sunSize ?? 1.0}
                  onChange={(e) => onUpdateEnv({ sunSize: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ☀️ {t("Sun Intensity")}: {env.sunIntensity.toFixed(2)}
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.05}
                  value={env.sunIntensity}
                  onChange={(e) => onUpdateEnv({ sunIntensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ☀️ {t("Sun Color Temperature")}: {env.sunColorTemp ?? 5500}K
                <input
                  type="range"
                  min={2200}
                  max={10000}
                  step={100}
                  value={env.sunColorTemp ?? 5500}
                  onChange={(e) => {
                    const k = Number(e.target.value);
                    onUpdateEnv({ sunColorTemp: k, sunColor: kelvinToSunHex(k) });
                  }}
                  style={{ width: "100%" }}
                />
              </label>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span style={{ fontSize: 11 }}>{t("Color Temperature Presets")}</span>
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  {[
                    { label: "Warm Amber 2800K", k: 2800 },
                    { label: "Morning Light 4500K", k: 4500 },
                    { label: "Daylight 5800K", k: 5800 },
                    { label: "Cool White 8200K", k: 8200 },
                  ].map((preset) => (
                    <button
                      key={preset.k}
                      type="button"
                      className={(env.sunColorTemp ?? 5500) === preset.k ? "filter active" : "filter"}
                      style={{ width: 18, height: 18, padding: 0, background: kelvinToSunHex(preset.k), borderRadius: "50%" }}
                      title={t(preset.label)}
                      onClick={() => onUpdateEnv({ sunColorTemp: preset.k, sunColor: kelvinToSunHex(preset.k) })}
                    />
                  ))}
                  <input
                    type="color"
                    value={env.sunColor}
                    onChange={(e) => onUpdateEnv({ sunColor: e.target.value })}
                    style={{ width: 22, height: 18, padding: 0, border: "none", background: "transparent" }}
                  />
                </div>
              </div>
            </>
          )}

          {activeCat === "moon" && (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 700, fontSize: 12, color: "#a5b4fc" }}>{t("🌙 Moon & Stars Settings")}</span>
                <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 11 }}>
                  <input
                    type="checkbox"
                    checked={moonEnabled}
                    aria-label="Enable Moon Settings"
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdateEnv(checked ? { moonEnabled: true, sunEnabled: false } : { moonEnabled: false });
                    }}
                  />
                  {t("Enable Moon")}
                </label>
              </div>
              <label>
                🌙 {t("Moon Elevation")}: {(env.moonElevation ?? 10).toFixed(0)}°
                <input
                  type="range"
                  min={-12}
                  max={85}
                  step={1}
                  value={env.moonElevation ?? 10}
                  onChange={(e) => onUpdateEnv({ moonElevation: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                🌙 {t("Moon Azimuth")}: {(env.moonAzimuth ?? 16).toFixed(0)}°
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={2}
                  value={env.moonAzimuth ?? 16}
                  onChange={(e) => onUpdateEnv({ moonAzimuth: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                🌙 {t("Moon Phase")} ({t(formatMoonPhaseLabel(env.moonPhase ?? 0.38))})
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={env.moonPhase ?? 0.38}
                  onChange={(e) => onUpdateEnv({ moonPhase: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                🌙 {t("Moon Size")}: {(env.moonSize ?? 1.35).toFixed(1)}x
                <input
                  type="range"
                  min={0.6}
                  max={2.4}
                  step={0.1}
                  value={env.moonSize ?? 1.35}
                  onChange={(e) => onUpdateEnv({ moonSize: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                🌙 {t("Moonlight Intensity")}: {(env.moonIntensity ?? 1.25).toFixed(2)}
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={env.moonIntensity ?? 1.25}
                  onChange={(e) => onUpdateEnv({ moonIntensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ✨ {t("Star Density")}: {Math.round((env.starDensity ?? 0.12) * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={env.starDensity ?? 0.12}
                  onChange={(e) => onUpdateEnv({ starDensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                ✨ {t("Star Size")}: {(env.starSize ?? 1.0).toFixed(1)}x
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={env.starSize ?? 1.0}
                  onChange={(e) => onUpdateEnv({ starSize: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
            </>
          )}

          {activeCat === "weather" && (
            <>
              <div style={{ fontWeight: 700, fontSize: 12, color: "#7dd3fc" }}>{t("🌦️ Weather System")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                {(
                  [
                    { id: "clear", icon: "☀️", title: "Clear" },
                    { id: "overcast", icon: "☁️", title: "Overcast" },
                    { id: "fog", icon: "🌫️", title: "Fog" },
                    { id: "light-rain", icon: "🌦️", title: "Light Rain" },
                    { id: "heavy-rain", icon: "🌧️", title: "Heavy Rain" },
                    { id: "snow", icon: "❄️", title: "Snow" },
                  ] as const
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={(env.weather ?? "clear") === w.id ? "filter active" : "filter"}
                    aria-pressed={(env.weather ?? "clear") === w.id}
                    title={t(w.title)}
                    aria-label={t(w.title)}
                    style={{ fontSize: 16, padding: "6px 0" }}
                    onClick={() =>
                      onUpdateEnv({
                        weather: w.id,
                        ...(w.id === "overcast" || w.id === "heavy-rain" || w.id === "fog"
                          ? { cloudDensity: Math.max(env.cloudDensity, 1.55) }
                          : w.id !== "clear" && env.cloudDensity < 0.75
                            ? { cloudDensity: 0.95 }
                            : {}),
                      })
                    }
                  >
                    {w.icon}
                  </button>
                ))}
                <button
                  type="button"
                  className={env.thunderEnabled ? "filter active" : "filter"}
                  aria-pressed={Boolean(env.thunderEnabled)}
                  title="Thunder"
                  aria-label="Thunder"
                  style={{ fontSize: 16, padding: "6px 0" }}
                  onClick={() => onUpdateEnv({ thunderEnabled: !env.thunderEnabled })}
                >
                  🌩️
                </button>
                <button
                  type="button"
                  className={env.lightningEnabled ? "filter active" : "filter"}
                  aria-pressed={Boolean(env.lightningEnabled)}
                  title="Lightning"
                  aria-label="Lightning"
                  style={{ fontSize: 16, padding: "6px 0" }}
                  onClick={() => onUpdateEnv({ lightningEnabled: !env.lightningEnabled })}
                >
                  ⚡
                </button>
              </div>
              <label>
                {t("Rain Splash Intensity")}: {Math.round((env.rainSplashIntensity ?? 1.0) * 100)}%
                <input
                  type="range"
                  min={0}
                  max={2.0}
                  step={0.05}
                  value={env.rainSplashIntensity ?? 1.0}
                  onChange={(e) => onUpdateEnv({ rainSplashIntensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Rain Ground Reflectivity")}: {Math.round((env.rainGroundReflectivity ?? 0.85) * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={env.rainGroundReflectivity ?? 0.85}
                  onChange={(e) => onUpdateEnv({ rainGroundReflectivity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
            </>
          )}

          {activeCat === "ocean" && (
            <>
              <div style={{ fontWeight: 700, fontSize: 12, color: "#38bdf8" }}>{t("🌊 Water & Waves")}</div>
              <div className="avatar-chip-row">
                {WATER_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={env.waterMode === m.id ? "filter active" : "filter"}
                    aria-pressed={env.waterMode === m.id}
                    onClick={() => onUpdateEnv({ waterMode: m.id })}
                  >
                    {t(m.label)}
                  </button>
                ))}
              </div>
              <label>
                {t("Wave Height")}: {env.waveHeight.toFixed(2)} m
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.02}
                  value={env.waveHeight}
                  onChange={(e) => onUpdateEnv({ waveHeight: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Wave Speed")}: {env.waveSpeed.toFixed(2)}x
                <input
                  type="range"
                  min={0.2}
                  max={2.4}
                  step={0.05}
                  value={env.waveSpeed}
                  onChange={(e) => onUpdateEnv({ waveSpeed: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Coastal Foam")}: {Math.round(env.coastalFoam * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={env.coastalFoam}
                  onChange={(e) => onUpdateEnv({ coastalFoam: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Water Level")}: {env.waterLevelY.toFixed(2)} m
                <input
                  type="range"
                  min={-1.6}
                  max={1.8}
                  step={0.05}
                  value={env.waterLevelY}
                  onChange={(e) => onUpdateEnv({ waterLevelY: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Water Opacity")}: {Math.round(env.waterOpacity * 100)}%
                <input
                  type="range"
                  min={0.15}
                  max={1.0}
                  step={0.02}
                  value={env.waterOpacity}
                  onChange={(e) => onUpdateEnv({ waterOpacity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Water Reflectivity")}: {Math.round(env.waterReflectivity * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={env.waterReflectivity}
                  onChange={(e) => onUpdateEnv({ waterReflectivity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
            </>
          )}

          {activeCat === "filter" && (
            <>
              <div style={{ fontWeight: 700, fontSize: 12, color: "#c4b5fd" }}>{t("🎨 Atmosphere Settings")}</div>
              <label>
                {t("Ambient Intensity")}: {env.ambientIntensity.toFixed(2)}
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={env.ambientIntensity}
                  onChange={(e) => onUpdateEnv({ ambientIntensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Cloud Density")}: {Math.round(env.cloudDensity * 100)}%
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.05}
                  value={env.cloudDensity}
                  onChange={(e) => onUpdateEnv({ cloudDensity: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Cloud Speed")}: {(env.cloudSpeed ?? 1.0).toFixed(1)}x
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={0.2}
                  value={env.cloudSpeed ?? 1.0}
                  onChange={(e) => onUpdateEnv({ cloudSpeed: Number(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </label>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span style={{ fontSize: 11 }}>{t("Ambient Color Temperature")}</span>
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  {[
                    { label: "Clear White", hex: "#f8fafc" },
                    { label: "Warm Skin", hex: "#fde8dc" },
                    { label: "Ice Blue", hex: "#bae6fd" },
                    { label: "Dusk Purple", hex: "#ddd6fe" },
                  ].map((t) => (
                    <button
                      key={t.hex}
                      type="button"
                      className={env.ambientColor.toLowerCase() === t.hex ? "filter active" : "filter"}
                      style={{ width: 18, height: 18, padding: 0, background: t.hex, borderRadius: "50%" }}
                      title={t.label}
                      onClick={() => onUpdateEnv({ ambientColor: t.hex })}
                    />
                  ))}
                  <input
                    type="color"
                    value={env.ambientColor}
                    onChange={(e) => onUpdateEnv({ ambientColor: e.target.value })}
                    style={{ width: 22, height: 18, padding: 0, border: "none", background: "transparent" }}
                  />
                </div>
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>{t("Base Sky & Sea Atmosphere")}</div>
              <div className="avatar-chip-row">
                {worldPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={env.mood === preset.id ? "filter active" : "filter"}
                    aria-pressed={env.mood === preset.id}
                    onClick={() => onSelectMood(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>{t("Classic Lighting Presets")}</span>
                {hiddenClassicIds.length > 0 && (
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 10, padding: "1px 6px" }}
                    onClick={() => {
                      setHiddenClassicIds([]);
                      saveHiddenClassicPresetIds([]);
                    }}
                  >
                    {t("Restore")}
                  </button>
                )}
              </div>
              <div className="avatar-chip-row">
                {slBloggerPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className={env.mood === preset.id ? "filter active" : "filter"}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, paddingRight: 4 }}
                  >
                    <button
                      type="button"
                      aria-pressed={env.mood === preset.id}
                      onClick={() => onSelectMood(preset.id)}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        padding: 0,
                        font: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      {preset.label}
                    </button>
                    <button
                      type="button"
                      aria-label={`${t("Delete")} ${t(preset.label)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = [...hiddenClassicIds, preset.id];
                        setHiddenClassicIds(next);
                        saveHiddenClassicPresetIds(next);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        opacity: 0.72,
                        cursor: "pointer",
                        padding: "0 2px",
                        fontSize: 12,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              {activeMoodMeta && (
                <p className="muted" style={{ fontSize: 10, margin: 0 }}>
                  {activeMoodMeta.author ? `${t("Author")} ${activeMoodMeta.author}: ` : ""}
                  {t(activeMoodMeta.note)}
                </p>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <input
                  type="text"
                  className="auth-input"
                  style={{ flex: 1, padding: "4px 6px", fontSize: 11 }}
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Preset name"
                />
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 11, padding: "4px 8px", whiteSpace: "nowrap" }}
                  onClick={() => {
                    onSaveCustomPreset(presetNameInput.trim());
                    setPresetNameInput("");
                  }}
                >
                  {t("+ Save")}
                </button>
              </div>
              {customPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="avatar-panel-meta"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                >
                  <div style={{ minWidth: 0, fontSize: 11, fontWeight: 600 }}>{preset.name}</div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button type="button" className="filter" style={{ fontSize: 10 }} onClick={() => onApplyCustomPreset(preset)}>
                      {t("Apply")}
                    </button>
                    <button type="button" className="filter" style={{ fontSize: 10 }} onClick={() => onDeleteCustomPreset(preset.id)}>
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </aside>
      )}
    </div>
  );
}
