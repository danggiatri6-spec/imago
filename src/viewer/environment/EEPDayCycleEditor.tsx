import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { EnvironmentSettings } from "./environmentConfig";
import {
  createEepAsset,
  DEFAULT_DAY_CYCLE,
  interpolateDayCycle,
  parseEepAsset,
  validateDayCycle,
  type EepEnvironmentAsset,
  type EnvironmentKeyframe,
} from "./dayCycle";
import { exportEepLlsdXml, importEepLlsdXml } from "./eepLlsd";

const LIBRARY_KEY = "imago.eep.library.v1";
const CYCLE_KEY = "imago.eep.daycycle.v1";
type Scope = "personal" | "region" | "parcel";

function loadLibrary(): EepEnvironmentAsset[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.map(parseEepAsset) : [];
  } catch { return []; }
}

function saveLibrary(items: EepEnvironmentAsset[]) {
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(items)); } catch { /* storage can be unavailable */ }
}

function downloadJson(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function formatTime(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function currentMinute() {
  const now = new Date();
  return now.getUTCHours() * 60 + now.getUTCMinutes();
}

export interface EEPDayCycleEditorProps {
  env: EnvironmentSettings;
  onUpdateEnv: (patch: Partial<EnvironmentSettings>) => void;
  scopeKey: string;
  onSaveSharedEnvironment?: (scope: "region" | "parcel", asset: EepEnvironmentAsset) => Promise<void>;
}

export function EEPDayCycleEditor({ env, onUpdateEnv, scopeKey, onSaveSharedEnvironment }: EEPDayCycleEditorProps) {
  const [frames, setFrames] = useState<EnvironmentKeyframe[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(`${CYCLE_KEY}.${scopeKey}`) || "null");
      return parsed ? validateDayCycle(parsed) : DEFAULT_DAY_CYCLE;
    } catch { return DEFAULT_DAY_CYCLE; }
  });
  const [minute, setMinute] = useState(currentMinute);
  const [playing, setPlaying] = useState(false);
  const [assetName, setAssetName] = useState(() => t("My EEP Environment"));
  const [library, setLibrary] = useState<EepEnvironmentAsset[]>(loadLibrary);
  const [selectedAsset, setSelectedAsset] = useState("");
  const [scope, setScope] = useState<Scope>("personal");
  const [message, setMessage] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);

  const selectedFrame = useMemo(() => frames.find((frame) => frame.id === selectedFrameId) ?? null, [frames, selectedFrameId]);
  useEffect(() => {
    try { localStorage.setItem(`${CYCLE_KEY}.${scopeKey}`, JSON.stringify(frames)); } catch { /* storage can be unavailable */ }
  }, [frames, scopeKey]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setMinute((value) => (value + 1) % 1440);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    if (!playing) return;
    onUpdateEnv(interpolateDayCycle(frames, minute));
  }, [frames, minute, onUpdateEnv, playing]);

  const updateFrame = (id: string, patch: Partial<EnvironmentKeyframe>) => {
    if (patch.minute !== undefined && frames.some((frame) => frame.id !== id && frame.minute === patch.minute)) {
      setMessage(t("A keyframe already exists at this time. Choose another time."));
      return;
    }
    setFrames((prev) => prev.map((frame) => frame.id === id ? { ...frame, ...patch, settings: { ...frame.settings, ...(patch.settings ?? {}) } } : frame));
  };

  const addFrame = () => {
    const id = `key-${Date.now().toString(36)}`;
    const frame: EnvironmentKeyframe = { id, minute, label: t("New Keyframe"), settings: { ...env } };
    try {
      const next = validateDayCycle([...frames, frame]);
      setFrames(next);
      setSelectedFrameId(id);
      setMessage(t("Keyframe added."));
    } catch (error) { setMessage(error instanceof Error ? error.message : t("Unable to add keyframe.")); }
  };

  const saveAsset = () => {
    try {
      const asset = createEepAsset(assetName, env, frames);
      const next = [asset, ...library.filter((item) => item.name !== asset.name)].slice(0, 40);
      setLibrary(next);
      saveLibrary(next);
      setMessage(`${t("Saved EEP asset:")} ${asset.name}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("Save failed")); }
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const imported: EepEnvironmentAsset[] = [];
    const errors: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        imported.push(file.name.toLowerCase().endsWith(".xml") ? importEepLlsdXml(text) : parseEepAsset(JSON.parse(text)));
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : t("Invalid format")}`);
      }
    }
    if (imported.length) {
      const next = [...imported, ...library].slice(0, 40);
      setLibrary(next);
      saveLibrary(next);
      setSelectedAsset(imported[0].name);
      setMessage(`${t("Imported")} ${imported.length} ${t("EEP assets")}${errors.length ? `; ${t("failed")} ${errors.length}` : ""}`);
    } else setMessage(errors.join("；") || t("No files to import"));
  };

  const applyAsset = (asset: EepEnvironmentAsset) => {
    setFrames(asset.dayCycle);
    onUpdateEnv({ ...asset.sky, ...asset.water });
    setMessage(`${t("Applied:")} ${asset.name}`);
  };

  const publishSharedEnvironment = async () => {
    if (scope === "personal") {
      setMessage(t("Personal environments do not need publishing. Choose Region or Parcel scope."));
      return;
    }
    if (!onSaveSharedEnvironment) {
      setMessage(t("This Space is not connected to the shared environment service."));
      return;
    }
    setPublishing(true);
    try {
      const asset = createEepAsset(assetName, env, frames);
      await onSaveSharedEnvironment(scope, asset);
      setMessage(scope === "region" ? t("Saved shared Region environment.") : t("Saved the environment override for the current Parcel."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Failed to save shared environment"));
    } finally {
      setPublishing(false);
    }
  };

  const applyAtCurrentTime = () => {
    onUpdateEnv(interpolateDayCycle(frames, minute));
    setMessage(`${t("Applied environment at")} ${formatTime(minute)}`);
  };

  const fieldStyle: CSSProperties = { width: "100%", accentColor: "#67e8f9" };
  const buttonStyle: React.CSSProperties = { border: "1px solid rgba(148,163,184,.35)", borderRadius: 7, padding: "6px 9px", background: "rgba(30,41,59,.8)", color: "#e2e8f0", cursor: "pointer", fontSize: 11 };

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 9, color: "#e2e8f0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ color: "#67e8f9" }}>{t("🌅 EEP / Windlight Day Cycle")}</strong>
        <button type="button" style={buttonStyle} onClick={() => setPlaying((value) => !value)}>{playing ? t("Pause Cycle") : t("▶ Auto Cycle")}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
        <input aria-label={t("Day Cycle Timeline")} type="range" min={0} max={1439} step={1} value={minute} onChange={(event) => setMinute(Number(event.target.value))} style={fieldStyle} />
        <strong style={{ fontVariantNumeric: "tabular-nums" }}>{formatTime(minute)}</strong>
      </div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        {frames.map((frame) => (
          <button key={frame.id} type="button" style={{ ...buttonStyle, borderColor: selectedFrameId === frame.id ? "#67e8f9" : undefined }} onClick={() => { setSelectedFrameId(frame.id); setMinute(frame.minute); }}>
            {frame.label} · {formatTime(frame.minute)}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={buttonStyle} onClick={addFrame}>{t("＋ Add Current Keyframe")}</button>
        <button type="button" style={buttonStyle} onClick={applyAtCurrentTime}>{t("Apply Current Time")}</button>
        <button type="button" style={buttonStyle} onClick={() => { setFrames(DEFAULT_DAY_CYCLE); setMessage(t("Restored default day cycle")); }}>{t("Restore Default")}</button>
      </div>
      {selectedFrame && (
        <div style={{ border: "1px solid rgba(148,163,184,.25)", borderRadius: 8, padding: 8, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input aria-label={t("Keyframe Name")} value={selectedFrame.label} onChange={(event) => updateFrame(selectedFrame.id, { label: event.target.value })} style={{ minWidth: 0, flex: 1 }} />
            <button type="button" style={buttonStyle} onClick={() => setFrames((prev) => prev.filter((frame) => frame.id !== selectedFrame.id))} disabled={frames.length <= 2}>{t("Delete")}</button>
          </div>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Time")}
            <input type="range" min={0} max={1439} value={selectedFrame.minute} onChange={(event) => updateFrame(selectedFrame.id, { minute: Number(event.target.value) })} style={fieldStyle} />
            <span>{formatTime(selectedFrame.minute)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Sun Elevation")}
            <input type="range" min={-12} max={85} value={Number(selectedFrame.settings.sunElevation ?? env.sunElevation)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunElevation: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.sunElevation ?? env.sunElevation).toFixed(0)}°</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Sun Intensity")}
            <input type="range" min={0} max={4} step={0.05} value={Number(selectedFrame.settings.sunIntensity ?? env.sunIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.sunIntensity ?? env.sunIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Ambient Light")}
            <input type="range" min={0} max={2} step={0.05} value={Number(selectedFrame.settings.ambientIntensity ?? env.ambientIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { ambientIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.ambientIntensity ?? env.ambientIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Cloud Density")}
            <input type="range" min={0} max={1} step={0.01} value={Number(selectedFrame.settings.cloudDensity ?? env.cloudDensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { cloudDensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.cloudDensity ?? env.cloudDensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Star Density")}
            <input type="range" min={0} max={1} step={0.01} value={Number(selectedFrame.settings.starDensity ?? env.starDensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { starDensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.starDensity ?? env.starDensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Moon Elevation")}
            <input type="range" min={-20} max={90} step={1} value={Number(selectedFrame.settings.moonElevation ?? env.moonElevation)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonElevation: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.moonElevation ?? env.moonElevation).toFixed(0)}°</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Moon Intensity")}
            <input type="range" min={0} max={2} step={0.05} value={Number(selectedFrame.settings.moonIntensity ?? env.moonIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.moonIntensity ?? env.moonIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Wave Height")}
            <input type="range" min={0} max={2} step={0.02} value={Number(selectedFrame.settings.waveHeight ?? env.waveHeight)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waveHeight: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waveHeight ?? env.waveHeight).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Wave Speed")}
            <input type="range" min={0} max={3} step={0.05} value={Number(selectedFrame.settings.waveSpeed ?? env.waveSpeed)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waveSpeed: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waveSpeed ?? env.waveSpeed).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            {t("Water Level")}
            <input type="range" min={-10} max={10} step={0.05} value={Number(selectedFrame.settings.waterLevelY ?? env.waterLevelY)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waterLevelY: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waterLevelY ?? env.waterLevelY).toFixed(2)}</span>
          </label>
          <label style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11 }}>
            <span><input type="checkbox" checked={Boolean(selectedFrame.settings.sunEnabled ?? env.sunEnabled)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunEnabled: event.target.checked } })} /> {t("Enable Sun")}</span>
            <span><input type="checkbox" checked={Boolean(selectedFrame.settings.moonEnabled ?? env.moonEnabled)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonEnabled: event.target.checked } })} /> {t("Enable Moon")}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr", gap: 6, alignItems: "center", fontSize: 11 }}>
            {t("Sun Color")}
            <input type="color" value={String(selectedFrame.settings.sunColor ?? env.sunColor)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunColor: event.target.value } })} />
          </label>
          <button type="button" style={buttonStyle} onClick={() => updateFrame(selectedFrame.id, { settings: { ...env } })}>{t("Apply Current Environment to This Keyframe")}</button>
        </div>
      )}
      <div style={{ borderTop: "1px solid rgba(148,163,184,.2)", paddingTop: 8, display: "grid", gap: 7 }}>
        <strong>{t("☁️ Separate Sky / Water Asset")}</strong>
        <input aria-label={t("EEP Asset Name")} value={assetName} onChange={(event) => setAssetName(event.target.value)} placeholder={t("Asset Name")} />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" style={buttonStyle} onClick={saveAsset}>{t("Save EEP Asset")}</button>
          <button type="button" style={buttonStyle} onClick={() => downloadJson(`${assetName || "environment"}.eep.json`, createEepAsset(assetName, env, frames))}>{t("Export EEP")}</button>
          <button type="button" style={buttonStyle} onClick={() => { const blob = new Blob([exportEepLlsdXml(createEepAsset(assetName, env, frames))], { type: "application/xml" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `${assetName || "environment"}.llsd.xml`; link.click(); URL.revokeObjectURL(url); }}>{t("Export LLSD XML")}</button>
          <label style={{ ...buttonStyle, display: "inline-flex", alignItems: "center", gap: 4 }}>
            {t("Batch Import")}
            <input type="file" accept=".json,.eep,.eep.json,.xml,application/json,application/xml,text/xml" multiple onChange={(event) => { void importFiles(event.target.files); event.currentTarget.value = ""; }} style={{ display: "none" }} />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
          <select aria-label={t("EEP Asset Library")} value={selectedAsset} onChange={(event) => setSelectedAsset(event.target.value)} style={{ minWidth: 0 }}>
            <option value="">{t("Select a saved asset…")}</option>
            {library.map((asset, index) => <option key={`${asset.name}-${index}`} value={asset.name}>{asset.name}</option>)}
          </select>
          <button type="button" style={buttonStyle} disabled={!library.some((asset) => asset.name === selectedAsset)} onClick={() => { const asset = library.find((item) => item.name === selectedAsset); if (asset) applyAsset(asset); }}>{t("Apply")}</button>
        </div>
        <div style={{ fontSize: 10, color: "#94a3b8" }}>{t("Sky, Water, and Day Cycle settings are stored separately in the EEP asset structure. Imago .eep.json and LLSD XML exchange files are supported; LLSD XML is not the same as Firestorm native packaged EEP binary assets.")}</div>
      </div>
      <div style={{ borderTop: "1px solid rgba(148,163,184,.2)", paddingTop: 8, display: "grid", gap: 6 }}>
        <strong>{t("Environment Override Scope")}</strong>
        <select aria-label={t("Environment Override Scope")} value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
          <option value="personal">{t("Personal Environment (Only You)")}</option>
          <option value="region">{t("Shared Region Environment")}</option>
          <option value="parcel">{t("Parcel Environment Override")}</option>
        </select>
        <span style={{ fontSize: 10, color: "#94a3b8" }}>{t("Target:")} {scopeKey} · {t("Region is managed by the Estate Owner / Manager; Parcel access is controlled by parcel permissions.")}</span>
        <button type="button" style={buttonStyle} onClick={() => void publishSharedEnvironment()} disabled={scope === "personal" || !onSaveSharedEnvironment || publishing}>
          {publishing ? t("Syncing…") : scope === "region" ? t("Publish as Shared Region Environment") : t("Publish to Current Parcel")}
        </button>
      </div>
      {message && <div role="status" style={{ fontSize: 10, color: "#a5f3fc" }}>{message}</div>}
    </section>
  );
}
