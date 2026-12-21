import { useState } from "react";
import { t } from "../../i18n";
import {
  buildPhotoFilterCss,
  createDefaultPhotoFilterPreset,
  createDefaultWorldFilterPreset,
  decodeFilterShareCode,
  encodeFilterShareCode,
  getWorldFilterTemplateParams,
  type CustomFilterKind,
  type CustomFilterPreset,
  type PhotoGradeFilterParams,
  type WorldShaderFilterParams,
} from "../environment/customFilterPresets";
import { WORLD_FILTER_OPTIONS } from "../environment/WorldFilterPostProcess";
import type { WorldFilterId } from "../environment/environmentConfig";

export interface CreatorFilterStudioSectionProps {
  creatorDisplayName: string;
  presets: CustomFilterPreset[];
  activeWorldPresetId: string | null;
  activePhotoPresetId: string | null;
  onLivePreviewWorldParams: (params: WorldShaderFilterParams | null) => void;
  onSavePreset: (preset: CustomFilterPreset) => void;
  onDeletePreset: (presetId: string) => void;
  onSelectWorldPreset: (presetId: string | null) => void;
  onSelectPhotoPreset: (presetId: string | null) => void;
  onCaptureThumbnail?: () => string | undefined;
  onNotice?: (msg: string) => void;
}

export function CreatorFilterStudioSection({
  creatorDisplayName,
  presets,
  activeWorldPresetId,
  activePhotoPresetId,
  onLivePreviewWorldParams,
  onSavePreset,
  onDeletePreset,
  onSelectWorldPreset,
  onSelectPhotoPreset,
  onCaptureThumbnail,
  onNotice,
}: CreatorFilterStudioSectionProps) {
  const [studioOpen, setStudioOpen] = useState(false);
  const [kind, setKind] = useState<CustomFilterKind>("world-shader");
  const [name, setName] = useState(() => t("My Anime Airy Color Grade"));
  const [price, setPrice] = useState(0);
  const [worldParams, setWorldParams] = useState<WorldShaderFilterParams>(() =>
    getWorldFilterTemplateParams("anime-clear"),
  );
  const [photoParams, setPhotoParams] = useState<PhotoGradeFilterParams>({
    brightness: 1.06,
    contrast: 1.08,
    saturate: 1.18,
    sepia: 0.06,
    hueRotateDeg: 0,
  });
  const [shareCodeInput, setShareCodeInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const updateWorldParam = <K extends keyof WorldShaderFilterParams>(
    key: K,
    val: WorldShaderFilterParams[K],
  ) => {
    setWorldParams((prev) => {
      const next = { ...prev, [key]: val };
      onLivePreviewWorldParams(next);
      return next;
    });
  };

  const handleSave = () => {
    const thumb = onCaptureThumbnail?.();
    const base =
      kind === "world-shader"
        ? createDefaultWorldFilterPreset(name, worldParams.templateId, creatorDisplayName)
        : createDefaultPhotoFilterPreset(name, creatorDisplayName);
    const preset: CustomFilterPreset = {
      ...base,
      price: Math.max(0, Number.isFinite(price) ? price : 0),
      thumbnailDataUrl: thumb,
      worldParams: kind === "world-shader" ? { ...worldParams } : undefined,
      photoParams: kind === "photo-grade" ? { ...photoParams } : undefined,
    };
    onSavePreset(preset);
    if (kind === "world-shader") {
      onSelectWorldPreset(preset.id);
      onLivePreviewWorldParams(null);
    } else {
      onSelectPhotoPreset(preset.id);
    }
    const msg = `✅ ${t("Saved")} ${kind === "world-shader" ? t("World Filter") : t("Photo Filter")} “${preset.name}”`;
    setStatusMsg(msg);
    onNotice?.(msg);
  };

  const handleCopyShareCode = async (preset: CustomFilterPreset) => {
    const code = encodeFilterShareCode(preset);
    try {
      await navigator.clipboard?.writeText(code);
      setStatusMsg(`${t("📋 Copied share code for")} “${preset.name}” (WF1:...)`);
    } catch {
      setShareCodeInput(code);
      setStatusMsg(t("📋 Share code generated. Copy it from the field below."));
    }
  };

  const handleExportJson = (preset: CustomFilterPreset) => {
    const blob = new Blob([JSON.stringify(preset, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${preset.name.replace(/[^\w\u4e00-\u9fa5-]+/g, "_") || "filter"}.worldfilter.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatusMsg(`${t("📦 Exported")} ${a.download}`);
  };

  const handleImportCode = () => {
    const decoded = decodeFilterShareCode(shareCodeInput);
    if (!decoded) {
      setStatusMsg(t("⚠️ Invalid share code or JSON. Check it and try again."));
      return;
    }
    onSavePreset(decoded);
    if (decoded.kind === "world-shader") {
      onSelectWorldPreset(decoded.id);
      onLivePreviewWorldParams(null);
    } else {
      onSelectPhotoPreset(decoded.id);
    }
    setShareCodeInput("");
    const msg = `📥 ${t("Imported")} ${decoded.kind === "world-shader" ? t("World Filter") : t("Photo Filter")} “${decoded.name}” (${t("by")} ${decoded.creatorName})`;
    setStatusMsg(msg);
    onNotice?.(msg);
  };

  return (
    <div className="avatar-panel-section">
      <button
        type="button"
        className={studioOpen ? "primary" : "filter"}
        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}
        onClick={() => {
          const nextOpen = !studioOpen;
          setStudioOpen(nextOpen);
          if (!nextOpen) {
            onLivePreviewWorldParams(null);
          } else if (kind === "world-shader") {
            onLivePreviewWorldParams(worldParams);
          }
        }}
      >
        <span>{t("🎨 Photo & World Filter Studio")} ({presets.length})</span>
        <span>{studioOpen ? "▲" : "▼"}</span>
      </button>

      {studioOpen && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className={kind === "world-shader" ? "primary" : "filter"}
              style={{ flex: 1, fontSize: 11, padding: "5px 6px" }}
              onClick={() => {
                setKind("world-shader");
                onLivePreviewWorldParams(worldParams);
              }}
            >
              {t("🌍 World Filter")}
            </button>
            <button
              type="button"
              className={kind === "photo-grade" ? "primary" : "filter"}
              style={{ flex: 1, fontSize: 11, padding: "5px 6px" }}
              onClick={() => {
                setKind("photo-grade");
                onLivePreviewWorldParams(null);
              }}
            >
              {t("📸 Photo Filter")}
            </button>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="text"
              className="auth-input"
              style={{ flex: 1, padding: "5px 8px", fontSize: 12 }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Filter Name"
            />
            <input
              type="number"
              min={0}
              max={9999}
              className="auth-input"
              style={{ width: 82, padding: "5px 6px", fontSize: 11 }}
              value={price}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
              title="Price (0 = free sharing; >0 reserved for store pricing)"
              placeholder="Price (¥)"
            />
          </div>

          {kind === "world-shader" ? (
            <>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#cbd5e1" }}>
                <span>{t("Start from a built-in preset")}</span>
                <select
                  className="auth-input"
                  style={{ fontSize: 11, padding: "4px 6px" }}
                  value={worldParams.templateId}
                  onChange={(e) => {
                    const tpl = getWorldFilterTemplateParams(e.target.value as WorldFilterId);
                    setWorldParams(tpl);
                    onLivePreviewWorldParams(tpl);
                  }}
                >
                  {WORLD_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.icon} {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
                <label>
                  {t("Saturation")} {worldParams.saturation.toFixed(2)}
                  <input type="range" min={0} max={2} step={0.02} value={worldParams.saturation} onChange={(e) => updateWorldParam("saturation", Number(e.target.value))} />
                </label>
                <label>
                  {t("Contrast")} {worldParams.contrast.toFixed(2)}
                  <input type="range" min={0.6} max={1.8} step={0.02} value={worldParams.contrast} onChange={(e) => updateWorldParam("contrast", Number(e.target.value))} />
                </label>
                <label>
                  {t("Brightness Gamma")} {worldParams.gamma.toFixed(2)}
                  <input type="range" min={0.65} max={1.45} step={0.02} value={worldParams.gamma} onChange={(e) => updateWorldParam("gamma", Number(e.target.value))} />
                </label>
                <label>
                  {t("Bloom Intensity")} {worldParams.bloomIntensity.toFixed(2)}
                  <input type="range" min={0} max={1.4} step={0.02} value={worldParams.bloomIntensity} onChange={(e) => updateWorldParam("bloomIntensity", Number(e.target.value))} />
                </label>
                <label>
                  {t("Edge Strength")} {worldParams.edgeStrength.toFixed(2)}
                  <input type="range" min={0} max={1} step={0.02} value={worldParams.edgeStrength} onChange={(e) => updateWorldParam("edgeStrength", Number(e.target.value))} />
                </label>
                <label>
                  {t("Chromatic Aberration")} {worldParams.chromaticAberration.toFixed(2)}
                  <input type="range" min={0} max={1} step={0.02} value={worldParams.chromaticAberration} onChange={(e) => updateWorldParam("chromaticAberration", Number(e.target.value))} />
                </label>
                <label>
                  {t("Vignette")} {worldParams.vignette.toFixed(2)}
                  <input type="range" min={0} max={0.8} step={0.02} value={worldParams.vignette} onChange={(e) => updateWorldParam("vignette", Number(e.target.value))} />
                </label>
                <label>
                  {t("Film Grain")} {worldParams.grain.toFixed(2)}
                  <input type="range" min={0} max={0.15} step={0.01} value={worldParams.grain} onChange={(e) => updateWorldParam("grain", Number(e.target.value))} />
                </label>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                  <span>{t("Shadow Tint")} ({Math.round(worldParams.shadowTintMix * 100)}%)</span>
                  <input type="color" value={worldParams.shadowTint} onChange={(e) => updateWorldParam("shadowTint", e.target.value)} />
                </label>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                  <span>{t("Highlight Tint")} ({Math.round(worldParams.highlightTintMix * 100)}%)</span>
                  <input type="color" value={worldParams.highlightTint} onChange={(e) => updateWorldParam("highlightTint", e.target.value)} />
                </label>
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  height: 34,
                  borderRadius: 6,
                  background: "linear-gradient(120deg, #38bdf8, #f472b6, #fde047)",
                  filter: buildPhotoFilterCss(photoParams),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#0f172a",
                }}
              >
                {t("Live Photo Filter Grade Preview")}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, color: "#cbd5e1" }}>
                <label>
                  {t("Brightness")} {photoParams.brightness.toFixed(2)}
                  <input type="range" min={0.6} max={1.5} step={0.02} value={photoParams.brightness} onChange={(e) => setPhotoParams((p) => ({ ...p, brightness: Number(e.target.value) }))} />
                </label>
                <label>
                  {t("Contrast")} {photoParams.contrast.toFixed(2)}
                  <input type="range" min={0.6} max={1.6} step={0.02} value={photoParams.contrast} onChange={(e) => setPhotoParams((p) => ({ ...p, contrast: Number(e.target.value) }))} />
                </label>
                <label>
                  {t("Saturation")} {photoParams.saturate.toFixed(2)}
                  <input type="range" min={0} max={2} step={0.02} value={photoParams.saturate} onChange={(e) => setPhotoParams((p) => ({ ...p, saturate: Number(e.target.value) }))} />
                </label>
                <label>
                  {t("Sepia")} {photoParams.sepia.toFixed(2)}
                  <input type="range" min={0} max={0.6} step={0.02} value={photoParams.sepia} onChange={(e) => setPhotoParams((p) => ({ ...p, sepia: Number(e.target.value) }))} />
                </label>
              </div>
            </>
          )}

          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="primary" style={{ flex: 1, fontSize: 11, padding: "6px 8px" }} onClick={handleSave}>
              {t("💾 Save & Apply")}
            </button>
            <button
              type="button"
              className="filter"
              style={{ fontSize: 11, padding: "6px 8px" }}
              onClick={() => {
                onLivePreviewWorldParams(null);
                setStatusMsg("Restored the current world's default appearance");
              }}
            >
              {t("End Preview")}
            </button>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="text"
              className="auth-input"
              style={{ flex: 1, fontSize: 11, padding: "5px 8px" }}
              value={shareCodeInput}
              onChange={(e) => setShareCodeInput(e.target.value)}
              placeholder="Paste a WF1:... share code or JSON to import"
            />
            <button type="button" className="filter" style={{ fontSize: 11, padding: "5px 8px" }} onClick={handleImportCode}>
              {t("📥 Import")}
            </button>
          </div>

          {statusMsg && (
            <p className="muted" style={{ fontSize: 11, margin: 0, color: "#93c5fd" }}>
              {statusMsg}
            </p>
          )}

          {presets.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 150, overflowY: "auto" }}>
              {presets.map((p) => {
                const isActive =
                  p.kind === "world-shader" ? activeWorldPresetId === p.id : activePhotoPresetId === p.id;
                return (
                  <div
                    key={p.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.kind === "world-shader" ? "🌍" : "📸"} {p.name}
                      </div>
                      <div className="muted" style={{ fontSize: 10 }}>
                        {p.price > 0 ? `¥${p.price}` : "Free Share"} · {p.creatorName}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={isActive ? "primary" : "filter"}
                        style={{ fontSize: 10, padding: "3px 6px" }}
                        onClick={() => {
                          if (p.kind === "world-shader") {
                            onLivePreviewWorldParams(null);
                            onSelectWorldPreset(isActive ? null : p.id);
                          } else {
                            onSelectPhotoPreset(isActive ? null : p.id);
                          }
                        }}
                      >
                        {isActive ? "In Use" : "Apply"}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 10, padding: "3px 6px" }}
                        onClick={() => void handleCopyShareCode(p)}
                        title="Copy Share Code"
                      >
                        {t("Share")}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 10, padding: "3px 6px" }}
                        onClick={() => handleExportJson(p)}
                        title="Export .worldfilter.json"
                      >
                        JSON
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 10, padding: "3px 6px" }}
                        onClick={() => onDeletePreset(p.id)}
                        title="Delete"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
