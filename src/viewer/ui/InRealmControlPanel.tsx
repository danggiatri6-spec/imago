import { t } from "../../i18n";
import { useState } from "react";
import type { EnvironmentSettings, WeatherMode, WorldFilterId } from "../environment/environmentConfig";

export type InRealmControlTab = "sky" | "ocean" | "filter" | "scene";

export interface InRealmControlPanelProps {
  open: boolean;
  onClose: () => void;
  inRealmActive: boolean;
  onSetInRealmActive: (active: boolean) => void;
  envSettings: EnvironmentSettings;
  onChangeEnv: (updater: (prev: EnvironmentSettings) => EnvironmentSettings) => void;
  foamScale: number;
  onChangeFoamScale: (val: number) => void;
  sceneOffset: { x: number; y: number; z: number };
  onAdjustSceneOffset: (axis: "x" | "y" | "z", delta: number) => void;
  streamUrl: string;
  onChangeStreamUrl: (url: string) => void;
  streamPlaying: boolean;
  onPlayStream: () => void;
  onStopStream: () => void;
  streamVolume: number;
  onChangeStreamVolume: (vol: number) => void;
  onSaveToScene: () => void;
  creatorModeEnabled?: boolean;
  onOpenCreatorGlbPanel?: () => void;
  onOpenBuildFloater?: () => void;
  onOpenLandEditor?: () => void;
  onTogglePanorama?: () => void;
  panoramaActive?: boolean;
  onOpenObjectCatalog?: () => void;
  onExportEntireSkyboxGlb?: (includeTerrain: boolean) => Promise<string | void> | void;
}

const SL_FILTER_BUTTONS: Array<{ label: string; id: WorldFilterId }> = [
  { label: "None", id: "none" },
  { label: "Manga", id: "manga-color" },
  { label: "InkBW", id: "manga" },
  { label: "Anime", id: "anime-clear" },
  { label: "Semi", id: "semi-realistic" },
  { label: "Cyber", id: "cyberpunk" },
  { label: "Dream", id: "dreamcore" },
  { label: "Dark", id: "dark-fantasy" },
];

function degToNormAngle(deg: number, minNorm: number, maxNorm: number): number {
  const norm = Math.sin((deg * Math.PI) / 180);
  return Math.max(minNorm, Math.min(maxNorm, Number(norm.toFixed(2))));
}

function normAngleToDeg(norm: number): number {
  const clamped = Math.max(-0.99, Math.min(0.99, norm));
  return Math.round((Math.asin(clamped) * 180) / Math.PI);
}

export function InRealmControlPanel({
  open,
  onClose,
  inRealmActive,
  onSetInRealmActive,
  envSettings,
  onChangeEnv,
  foamScale,
  onChangeFoamScale,
  sceneOffset,
  onAdjustSceneOffset,
  streamUrl,
  onChangeStreamUrl,
  streamPlaying,
  onPlayStream,
  onStopStream,
  streamVolume,
  onChangeStreamVolume,
  onSaveToScene,
  creatorModeEnabled = true,
  onOpenCreatorGlbPanel,
  onOpenBuildFloater,
  onOpenLandEditor,
  onTogglePanorama,
  panoramaActive = false,
  onOpenObjectCatalog,
  onExportEntireSkyboxGlb,
}: InRealmControlPanelProps) {
  const [activeTab, setActiveTab] = useState<InRealmControlTab>("sky");
  const [exportIncludeTerrain, setExportIncludeTerrain] = useState(true);

  if (!open) return null;

  const sunNorm = degToNormAngle(envSettings.sunElevation, -0.3, 0.98);
  const moonNorm = degToNormAngle(envSettings.moonElevation ?? 25, 0.05, 0.92);

  const applyTimePreset = (preset: "morning" | "noon" | "evening" | "night") => {
    onChangeEnv((prev) => {
      if (preset === "morning") {
        return {
          ...prev,
          mood: "sl-annan-golden",
          sunEnabled: true,
          moonEnabled: false,
          sunElevation: 16,
          sunAzimuth: 72,
          sunIntensity: 1.35,
          ambientIntensity: 0.72,
          starDensity: 0.15,
          auroraIntensity: 0,
        };
      }
      if (preset === "noon") {
        return {
          ...prev,
          mood: "sunny",
          sunEnabled: true,
          moonEnabled: false,
          sunElevation: 64,
          sunAzimuth: 145,
          sunIntensity: 1.75,
          ambientIntensity: 0.9,
          starDensity: 0.05,
          auroraIntensity: 0,
        };
      }
      if (preset === "evening") {
        return {
          ...prev,
          mood: "sunset",
          sunEnabled: true,
          moonEnabled: true,
          sunElevation: 7,
          sunAzimuth: 255,
          moonElevation: 18,
          moonAzimuth: 48,
          sunIntensity: 1.25,
          ambientIntensity: 0.6,
          starDensity: 0.45,
          auroraIntensity: 0.25,
        };
      }
      return {
        ...prev,
        mood: "moonlit",
        sunEnabled: false,
        moonEnabled: true,
        sunElevation: -12,
        moonElevation: 26,
        moonAzimuth: 48,
        sunIntensity: 0.12,
        ambientIntensity: 0.42,
        starDensity: 1.15,
        auroraIntensity: prev.auroraIntensity ?? 0.65,
      };
    });
  };

  const applyWeatherPreset = (w: "clear" | "overcast" | "rain" | "snow" | "storm") => {
    const mapped: WeatherMode =
      w === "rain" ? "light-rain" : w === "storm" ? "heavy-rain" : w;
    onChangeEnv((prev) => ({
      ...prev,
      weather: mapped,
      cloudDensity:
        w === "clear" ? 0.35 : w === "overcast" ? 1.45 : w === "storm" ? 2.35 : 1.15,
      waveHeight:
        w === "storm" ? Math.max(prev.waveHeight, 1.05) : w === "clear" ? Math.min(prev.waveHeight, 0.48) : prev.waveHeight,
    }));
  };

  const weatherActiveKey =
    envSettings.weather === "light-rain"
      ? "rain"
      : envSettings.weather === "heavy-rain"
        ? "storm"
        : envSettings.weather;

  return (
    <aside
      className="inrealm-sl-floater"
      aria-label={t("InRealm Controls")}
      style={{
        position: "fixed",
        top: 66,
        right: 16,
        zIndex: 62,
        width: 344,
        maxWidth: "calc(100vw - 32px)",
        background: "rgba(22, 24, 30, 0.94)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
        border: "1px solid rgba(255, 255, 255, 0.16)",
        borderRadius: 14,
        boxShadow: "0 18px 44px rgba(0, 0, 0, 0.55)",
        color: "#f1f5f9",
        fontFamily: "system-ui, -apple-system, sans-serif",
        overflow: "hidden",
        pointerEvents: "auto",
      }}
    >
      {/* Titlebar (matches SL floater header) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "9px 12px",
          background: "rgba(255, 255, 255, 0.05)",
          borderBottom: "1px solid rgba(255, 255, 255, 0.09)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              background: inRealmActive ? "#10b981" : "#64748b",
              boxShadow: inRealmActive ? "0 0 8px #10b981" : "none",
            }}
          />
          <strong style={{ fontSize: 13, letterSpacing: "0.01em" }}>
            InRealm Controls {creatorModeEnabled ? `· ${t("Creator Mode")}` : ""}
          </strong>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close InRealm Controls")}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.08)",
            color: "#f8fafc",
            fontSize: 14,
            lineHeight: 1,
            cursor: "pointer",
            display: "grid",
            placeItems: "center",
          }}
        >
          ×
        </button>
      </div>

      {/* Always-visible ON / OFF header */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: "10px 12px 8px" }}>
        <button
          type="button"
          onClick={() => onSetInRealmActive(true)}
          style={{
            height: 28,
            borderRadius: 7,
            border: inRealmActive ? "1px solid #22d3ee" : "1px solid rgba(255,255,255,0.15)",
            background: inRealmActive ? "rgb(15, 173, 184)" : "rgba(255,255,255,0.06)",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          {t("InRealm: ON")}
        </button>
        <button
          type="button"
          onClick={() => onSetInRealmActive(false)}
          style={{
            height: 28,
            borderRadius: 7,
            border: !inRealmActive ? "1px solid #f43f5e" : "1px solid rgba(255,255,255,0.15)",
            background: !inRealmActive ? "rgba(244, 63, 94, 0.25)" : "rgba(255,255,255,0.06)",
            color: "#ffffff",
            fontWeight: 600,
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          {t("InRealm: OFF")}
        </button>
      </div>

      {/* 4-Tab Bar (Sky | Ocean | Filter | Scene&Stream) */}
      <div
        role="tablist"
        aria-label={t("InRealm Control Tabs")}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 4,
          padding: "0 12px",
        }}
      >
        {(
          [
            { id: "sky", label: "Sky" },
            { id: "ocean", label: "Ocean" },
            { id: "filter", label: "Filter" },
            { id: "scene", label: "Scene&Stream" },
          ] as Array<{ id: InRealmControlTab; label: string }>
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              style={{
                height: 28,
                borderRadius: "7px 7px 0 0",
                border: "1px solid rgba(255,255,255,0.12)",
                borderBottom: isActive ? "2px solid #22d3ee" : "1px solid rgba(255,255,255,0.12)",
                background: isActive ? "rgba(40, 44, 54, 0.96)" : "rgba(255,255,255,0.04)",
                color: isActive ? "#67e8f9" : "#cbd5e1",
                fontSize: 11,
                fontWeight: isActive ? 700 : 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {t(tab.label)}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div
        style={{
          margin: "0 12px",
          padding: "10px 10px 12px",
          background: "rgba(40, 44, 54, 0.72)",
          border: "1px solid rgba(255,255,255,0.1)",
          borderTop: "none",
          borderRadius: "0 0 8px 8px",
          maxHeight: 332,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {activeTab === "sky" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>{t("Time of Day")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
              {(["morning", "noon", "evening", "night"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => applyTimePreset(t)}
                  style={slMiniBtnStyle(
                    (t === "morning" && envSettings.mood === "sl-annan-golden") ||
                      (t === "noon" && envSettings.mood === "sunny") ||
                      (t === "evening" && envSettings.mood === "sunset") ||
                      (t === "night" && envSettings.mood === "moonlit"),
                  )}
                >
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0", marginTop: 2 }}>{t("Weather System")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
              {(
                [
                  { k: "clear", label: "Clear" },
                  { k: "overcast", label: "Cloudy" },
                  { k: "rain", label: "Rain" },
                  { k: "snow", label: "Snow" },
                  { k: "storm", label: "Storm" },
                ] as const
              ).map((w) => (
                <button
                  key={w.k}
                  type="button"
                  onClick={() => applyWeatherPreset(w.k)}
                  style={slMiniBtnStyle(weatherActiveKey === w.k)}
                >
                  {t(w.label)}
                </button>
              ))}
            </div>

            <SlSliderRow
              label="Sun Angle"
              value={sunNorm}
              min={-0.3}
              max={0.98}
              step={0.02}
              decimals={2}
              onChange={(v) =>
                onChangeEnv((p) => ({
                  ...p,
                  sunEnabled: true,
                  sunElevation: normAngleToDeg(v),
                }))
              }
            />
            <SlSliderRow
              label="Sun Azimuth"
              value={envSettings.sunAzimuth}
              min={0}
              max={360}
              step={5}
              decimals={0}
              onChange={(v) => onChangeEnv((p) => ({ ...p, sunAzimuth: v }))}
            />
            <SlSliderRow
              label="Moon Angle"
              value={moonNorm}
              min={0.05}
              max={0.92}
              step={0.02}
              decimals={2}
              onChange={(v) =>
                onChangeEnv((p) => ({
                  ...p,
                  moonEnabled: true,
                  moonElevation: normAngleToDeg(v),
                }))
              }
            />
            <SlSliderRow
              label="Moon Azimuth"
              value={envSettings.moonAzimuth ?? 48}
              min={0}
              max={360}
              step={5}
              decimals={0}
              onChange={(v) => onChangeEnv((p) => ({ ...p, moonAzimuth: v }))}
            />
            <SlSliderRow
              label="Moon Phase"
              value={envSettings.moonPhase ?? 0.5}
              min={0}
              max={1}
              step={0.02}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, moonPhase: v }))}
            />
            <SlSliderRow
              label="Star Density"
              value={envSettings.starDensity ?? 0.85}
              min={0}
              max={2}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, starDensity: v }))}
            />
            <SlSliderRow
              label="Cloud Density"
              value={envSettings.cloudDensity}
              min={0}
              max={2.5}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, cloudDensity: v }))}
            />
            <SlSliderRow
              label="Aurora"
              value={envSettings.auroraIntensity ?? 0}
              min={0}
              max={1.5}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, auroraIntensity: v }))}
            />
          </>
        )}

        {activeTab === "ocean" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>{t("Ocean Tuning (Live)")}</div>
            <SlSliderRow
              label="Wave Height"
              value={envSettings.waveHeight}
              min={0}
              max={2}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waveHeight: v }))}
            />
            <SlSliderRow
              label="Wave Speed"
              value={envSettings.waveSpeed}
              min={0}
              max={4}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waveSpeed: v }))}
            />
            <SlSliderRow
              label="Foam Scale"
              value={foamScale}
              min={0}
              max={3}
              step={0.05}
              decimals={2}
              onChange={onChangeFoamScale}
            />
            <SlSliderRow
              label="Shore Foam"
              value={envSettings.coastalFoam}
              min={0}
              max={3}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, coastalFoam: v }))}
            />
            <SlSliderRow
              label="Opacity"
              value={envSettings.waterOpacity}
              min={0.15}
              max={1}
              step={0.02}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waterOpacity: v }))}
            />
            <SlSliderRow
              label="Reflectivity"
              value={envSettings.waterReflectivity}
              min={0}
              max={1.5}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waterReflectivity: v }))}
            />
            <SlSliderRow
              label="Water Color"
              value={envSettings.waterHue ?? 0.25}
              min={0}
              max={1}
              step={0.02}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waterHue: v }))}
            />
            <SlSliderRow
              label="Sky Color Sync"
              value={envSettings.waterSkySync ?? 0.45}
              min={0}
              max={1}
              step={0.05}
              decimals={2}
              onChange={(v) => onChangeEnv((p) => ({ ...p, waterSkySync: v }))}
            />
          </>
        )}

        {activeTab === "filter" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>{t("Fullscreen World Filters")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {SL_FILTER_BUTTONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChangeEnv((p) => ({ ...p, worldFilter: f.id }))}
                  style={{
                    ...slMiniBtnStyle((envSettings.worldFilter ?? "none") === f.id),
                    height: 28,
                    fontSize: 12,
                  }}
                >
                  {t(f.label)}
                </button>
              ))}
            </div>
            <div style={{ marginTop: 6 }}>
              <SlSliderRow
                label="Filter Strength"
                value={envSettings.worldFilterStrength ?? 0.78}
                min={0}
                max={1}
                step={0.02}
                decimals={2}
                onChange={(v) => onChangeEnv((p) => ({ ...p, worldFilterStrength: v }))}
              />
            </div>
          </>
        )}

        {activeTab === "scene" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>
              Move Scene ({sceneOffset.x.toFixed(1)}, {sceneOffset.y.toFixed(1)}, {sceneOffset.z.toFixed(1)}m)
            </div>
            <div style={{ fontSize: 10, color: "#94a3b8" }}>{t("Height (Z)")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("z", -1.5)}>-1.5m</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("z", -0.5)}>-0.5m</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("z", 0.5)}>+0.5m</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("z", 1.5)}>+1.5m</button>
            </div>
            <div style={{ fontSize: 10, color: "#94a3b8" }}>{t("Forward / Back (Y)")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("y", -2)}>Back 2m</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("y", -0.5)}>Back .5</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("y", 0.5)}>Fwd .5</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("y", 2)}>Fwd 2m</button>
            </div>
            <div style={{ fontSize: 10, color: "#94a3b8" }}>{t("Left / Right (X)")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("x", -2)}>Left 2m</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("x", -0.5)}>Left .5</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("x", 0.5)}>Rgt .5</button>
              <button type="button" style={slMiniBtnStyle(false)} onClick={() => onAdjustSceneOffset("x", 2)}>Rgt 2m</button>
            </div>

            <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0", marginTop: 4 }}>
              {t("Floor Radio Stream URL (±30m band)")}
            </div>
            <input
              type="url"
              value={streamUrl}
              onChange={(e) => onChangeStreamUrl(e.target.value)}
              placeholder="https://stream.example.com/radio.mp3"
              style={{
                width: "100%",
                height: 28,
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(15, 23, 42, 0.78)",
                color: "#f8fafc",
                fontSize: 11,
                padding: "0 8px",
                boxSizing: "border-box",
              }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button
                type="button"
                onClick={onPlayStream}
                style={{
                  height: 26,
                  borderRadius: 6,
                  border: "1px solid rgba(16,185,129,0.5)",
                  background: streamPlaying ? "rgb(16, 150, 112)" : "rgba(25, 148, 112, 0.85)",
                  color: "#ffffff",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {streamPlaying ? "Playing..." : "Play Stream"}
              </button>
              <button
                type="button"
                onClick={onStopStream}
                style={{
                  height: 26,
                  borderRadius: 6,
                  border: "1px solid rgba(255,255,255,0.16)",
                  background: "rgba(255,255,255,0.08)",
                  color: "#e2e8f0",
                  fontSize: 11,
                  cursor: "pointer",
                }}
              >
                {t("Stop Stream")}
              </button>
            </div>
            <SlSliderRow
              label="Stream Volume"
              value={streamVolume}
              min={0}
              max={3}
              step={0.05}
              decimals={2}
              onChange={onChangeStreamVolume}
            />

            {/* Creator Build Tools integration */}
            <div
              style={{
                marginTop: 4,
                paddingTop: 8,
                borderTop: "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#67e8f9" }}>{t("Creator Build Tools")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {onOpenBuildFloater && (
                  <button type="button" style={slMiniBtnStyle(true)} onClick={onOpenBuildFloater}>
                    {t("✏️ SL Edit / Build")}
                  </button>
                )}
                {onOpenCreatorGlbPanel && (
                  <button type="button" style={slMiniBtnStyle(false)} onClick={onOpenCreatorGlbPanel}>
                    {t("📦 GLB / SL XML")}
                  </button>
                )}
                {onOpenObjectCatalog && (
                  <button type="button" style={slMiniBtnStyle(false)} onClick={onOpenObjectCatalog}>
                    {t("🧱 Objects & Furniture")}
                  </button>
                )}
                {onOpenLandEditor && (
                  <button type="button" style={slMiniBtnStyle(false)} onClick={onOpenLandEditor}>
                    {t("🏔️ Terrain Sculpting")}
                  </button>
                )}
                {onTogglePanorama && (
                  <button type="button" style={slMiniBtnStyle(panoramaActive)} onClick={onTogglePanorama}>
                    {t("🌐 360° Panorama")}
                  </button>
                )}
              </div>
              {onExportEntireSkyboxGlb && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={exportIncludeTerrain}
                      onChange={(e) => setExportIncludeTerrain(e.target.checked)}
                    />
                    <span>{t("Export Ground (only above 0 elevation)")}</span>
                  </label>
                  <button
                    type="button"
                    style={{ ...slMiniBtnStyle(false), width: "100%", height: 28, fontWeight: 600 }}
                    onClick={() => void onExportEntireSkyboxGlb(exportIncludeTerrain)}
                  >
                    {t("☁️ Export Entire Skybox as .glb")}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Always-visible Save to Scene footer */}
      <div style={{ padding: "8px 12px 12px" }}>
        <button
          type="button"
          onClick={onSaveToScene}
          style={{
            width: "100%",
            height: 30,
            borderRadius: 7,
            border: "1px solid rgba(34, 211, 238, 0.55)",
            background: "rgb(15, 173, 184)",
            color: "#ffffff",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {t("Save to Scene (Sync All Visitors)")}
        </button>
      </div>
    </aside>
  );
}

function slMiniBtnStyle(active: boolean): React.CSSProperties {
  return {
    height: 24,
    borderRadius: 5,
    border: active ? "1px solid #22d3ee" : "1px solid rgba(255,255,255,0.14)",
    background: active ? "rgba(15, 173, 184, 0.35)" : "rgba(255,255,255,0.07)",
    color: active ? "#67e8f9" : "#e2e8f0",
    fontSize: 11,
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
    padding: "0 4px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
}

function SlSliderRow({
  label,
  value,
  min,
  max,
  step,
  decimals,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals: number;
  onChange: (val: number) => void;
}) {
  return (
    <label
      style={{
        display: "grid",
        gridTemplateColumns: "92px 1fr 40px",
        alignItems: "center",
        gap: 6,
        fontSize: 11,
        color: "#cbd5e1",
      }}
    >
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: "#22d3ee", cursor: "pointer" }}
      />
      <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "#94a3b8", fontSize: 10 }}>
        {value.toFixed(decimals)}
      </span>
    </label>
  );
}
