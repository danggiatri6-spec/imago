import { t } from "../../i18n";
import { useRef, useState } from "react";
import type { LandParcel, TerrainPreset, TerraformTool } from "./terrainEngine";
import type { MultiWaterConfig } from "../environment/multiWaterSystem";
import {
  TERRAIN_TEXTURE_PRESETS,
  type TerrainElevationRanges,
  type TerrainTextureLayer,
  type TerrainTexturePresetId,
} from "./terrainTextures";

export interface LandEditorPanelProps {
  open: boolean;
  onClose: () => void;
  onOpenAdvancedStudio: () => void;
  ownerModeOnly?: boolean;
  onExitOwnerMode?: () => void;
  editMode: boolean;
  dimmedWhileEditing?: boolean;
  onToggleEditMode: () => void;
  tool: TerraformTool;
  onChangeTool: (tool: TerraformTool) => void;
  brushRadius: number;
  onChangeBrushRadius: (radius: number) => void;
  brushStrength: number;
  onChangeBrushStrength: (strength: number) => void;
  preset: TerrainPreset;
  onGeneratePreset: (preset: TerrainPreset, randomizeSeed?: boolean) => void;
  onExportHeightmap: () => void;
  onExportRawHeightmap: () => void;
  onExportOpenSimHeightmap: () => void;
  onImportRawHeightmap: (file: File) => void;
  layers: TerrainTextureLayer[];
  elevationRanges: TerrainElevationRanges;
  onUpdateLayerPreset: (index: 0 | 1 | 2 | 3, preset: TerrainTexturePresetId) => void;
  onUploadLayerTexture: (index: 0 | 1 | 2 | 3, file: File) => void;
  onClearLayerCustomTexture: (index: 0 | 1 | 2 | 3) => void;
  onUpdateLayerScale: (index: 0 | 1 | 2 | 3, tileScale: number) => void;
  onChangeElevationRanges: (next: TerrainElevationRanges) => void;
  showParcels: boolean;
  onToggleShowParcels: () => void;
  parcels: LandParcel[];
  selectedParcelId: string | null;
  onSelectParcel: (id: string) => void;
  onUpdateParcel: (id: string, patch: Partial<LandParcel>) => void;
  onSubdivideSelectedParcel: () => void;
  onJoinSelectedParcel: () => void;
  onAddParcelAccess?: (parcelId: string, userId: string, accessType: "allow" | "ban", reason?: string) => void;
  onRemoveParcelAccess?: (parcelId: string, userId: string) => void;
  landSelectMode: boolean;
  onToggleLandSelectMode: () => void;
  multiWater?: MultiWaterConfig;
  onUpdateMultiWater?: (next: MultiWaterConfig) => void;
}

const TOOLS: Array<{ id: TerraformTool; label: string }> = [
  { id: "raise", label: "Raise" },
  { id: "lower", label: "Lower" },
  { id: "flatten", label: "Flatten" },
  { id: "smooth", label: "Smooth" },
  { id: "roughen", label: "Noise" },
  { id: "revert", label: "Reset" },
];

const PRESETS: Array<{ id: TerrainPreset; label: string }> = [
  { id: "archipelago", label: "Procedural Archipelago" },
  { id: "island", label: "Tropical Island" },
  { id: "coastal-bay", label: "Coastal Cliffs" },
  { id: "alpine-valley", label: "Alpine Valley" },
  { id: "flat-sandbox", label: "Flat Building Site" },
];

export function LandEditorPanel({
  open,
  onClose,
  onOpenAdvancedStudio,
  ownerModeOnly = false,
  onExitOwnerMode,
  editMode,
  dimmedWhileEditing = false,
  onToggleEditMode,
  tool,
  onChangeTool,
  brushRadius,
  onChangeBrushRadius,
  brushStrength,
  onChangeBrushStrength,
  preset,
  onGeneratePreset,
  onExportHeightmap,
  onExportRawHeightmap,
  onExportOpenSimHeightmap,
  onImportRawHeightmap,
  layers,
  elevationRanges,
  onUpdateLayerPreset,
  onUploadLayerTexture,
  onClearLayerCustomTexture,
  onUpdateLayerScale,
  onChangeElevationRanges,
  showParcels,
  onToggleShowParcels,
  parcels,
  selectedParcelId,
  onSelectParcel,
  onUpdateParcel,
  onSubdivideSelectedParcel,
  onJoinSelectedParcel,
  onAddParcelAccess,
  onRemoveParcelAccess,
  landSelectMode,
  onToggleLandSelectMode,
  multiWater,
  onUpdateMultiWater,
}: LandEditorPanelProps) {
  const [tab, setTab] = useState<"terrain" | "textures" | "parcel" | "water">("terrain");
  const uploadInputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const rawInputRef = useRef<HTMLInputElement | null>(null);
  const [accessUserId, setAccessUserId] = useState("");
  const [accessReason, setAccessReason] = useState("");

  if (!open) return null;

  const selectedParcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;

  return (
    <aside
      className="avatar-panel"
      style={{
        right: "auto",
        left: 14,
        width: "min(336px, calc(100vw - 28px))",
        opacity: dimmedWhileEditing ? 0.2 : 1,
        pointerEvents: dimmedWhileEditing ? "none" : "auto",
        transition: "opacity 150ms ease",
      }}
      aria-label={t("SL Land Generation, Ground Textures, and Terraforming Editor")}
    >
      <div className="avatar-panel-header">
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <strong>{t("Land Generation & Editing (SL Mode)")}</strong>
          {ownerModeOnly && <span className="muted" style={{ fontSize: 10 }}>{t("🏡 Landowner Creator Mode · Managing this land only")}</span>}
        </div>
        <div style={{ display: "flex", gap: 5 }}>
          {ownerModeOnly && onExitOwnerMode && (
            <button type="button" className="filter" onClick={onExitOwnerMode} style={{ fontSize: 10 }}>{t("Exit Landowner Mode")}</button>
          )}
          <button type="button" className="filter" onClick={onClose} aria-label={t("Close land editor")}>
            ×
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
        <button
          type="button"
          className={tab === "terrain" ? "filter active" : "filter"}
          style={{ flex: 1, fontSize: 12 }}
          onClick={() => setTab("terrain")}
        >
          {t("Terrain Sculpting")}
        </button>
        <button
          type="button"
          className={tab === "textures" ? "filter active" : "filter"}
          style={{ flex: 1, fontSize: 12 }}
          onClick={() => setTab("textures")}
        >
          {t("4 Texture Layers")}
        </button>
        <button
          type="button"
          className={tab === "parcel" ? "filter active" : "filter"}
          style={{ flex: 1, fontSize: 12 }}
          onClick={() => setTab("parcel")}
        >
          {t("Parcel Management")}
        </button>
        <button
          type="button"
          className={tab === "water" ? "filter active" : "filter"}
          style={{ flex: 1, fontSize: 12 }}
          onClick={() => setTab("water")}
        >
          {t("💧 Multiple Water Bodies")}
        </button>
      </div>

      {tab === "terrain" && (
        <>
          <div className="avatar-panel-section">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="avatar-panel-label" style={{ margin: 0 }}>
                {t("Brush Sculpt Mode")}
              </span>
              <button
                type="button"
                className={editMode ? "primary" : "filter"}
                style={{ padding: "5px 12px", fontSize: 12 }}
                onClick={onToggleEditMode}
              >
                {editMode ? t("Sculpting (drag terrain)") : t("Enable Terrain Sculpting")}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 11, margin: "4px 0 0" }}>
              {t("Hold and drag the left mouse button on the ground to raise, carve, flatten, or smooth terrain in real time.")}
            </p>
          </div>

          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("SL Terrain Brush")}</p>
            <div className="avatar-chip-row">
              {TOOLS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={tool === item.id ? "filter active" : "filter"}
                  onClick={() => onChangeTool(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="avatar-panel-section">
            <label className="avatar-panel-label" style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{t("Brush Radius")}</span>
              <span>{brushRadius.toFixed(1)}m</span>
            </label>
            <input
              type="range"
              min={2}
              max={18}
              step={0.5}
              value={brushRadius}
              onChange={(e) => onChangeBrushRadius(Number(e.target.value))}
              style={{ width: "100%" }}
            />
            <label
              className="avatar-panel-label"
              style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}
            >
              <span>{t("Brush Strength")}</span>
              <span>{Math.round(brushStrength * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.15}
              max={1.5}
              step={0.05}
              value={brushStrength}
              onChange={(e) => onChangeBrushStrength(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>

          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("Land Presets")}</p>
            <div className="avatar-chip-row">
              {PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={preset === item.id ? "filter active" : "filter"}
                  onClick={() => onGeneratePreset(item.id, false)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="primary"
              style={{ width: "100%", marginTop: 8, fontSize: 12 }}
              onClick={onOpenAdvancedStudio}
            >
              {t("Open Advanced Land Editor (Procedural Archipelago")}
            </button>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button
                type="button"
                className="filter"
                style={{ flex: 1 }}
                onClick={() => onGeneratePreset(preset, true)}
              >
                {t("Regenerate with Random Seed")}
              </button>
              <button type="button" className="filter" style={{ flex: 1 }} onClick={onExportHeightmap}>
                {t("Export Config JSON")}
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button type="button" className="filter" style={{ flex: 1 }} onClick={onExportRawHeightmap}>
                {t("Export SL RAW")}
              </button>
              <button type="button" className="filter" style={{ flex: 1 }} onClick={onExportOpenSimHeightmap}>
                {t("Export OpenSim R32")}
              </button>
              <input
                ref={rawInputRef}
                type="file"
                accept=".raw,.r32,.f32,.ter,.png,.bmp,image/png,image/bmp,application/octet-stream"
                style={{ display: "none" }}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onImportRawHeightmap(file);
                  event.currentTarget.value = "";
                }}
              />
              <button type="button" className="filter" style={{ flex: 1 }} onClick={() => rawInputRef.current?.click()}>
                {t("Import Terrain File...")}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 10, margin: "6px 0 0" }}>
              {t("Supported formats: SL RAW (256×256, 16-bit), OpenSim .r32/.f32 (little-endian float32), Terragen .ter, and grayscale PNG/BMP. Import replaces the current terrain heightmap.")}
            </p>
          </div>
        </>
      )}

      {tab === "textures" && (
        <>
          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("SL 4-Layer Elevation-Based Ground Textures")}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {layers.map((layer) => (
                <div
                  key={layer.index}
                  style={{
                    padding: "6px 8px",
                    borderRadius: 8,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.08)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 4,
                      fontSize: 11,
                    }}
                  >
                    <strong>{t(layer.name)}</strong>
                    <span className="muted">{t("Tile")} {layer.tileScale.toFixed(2)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <select
                      className="filter"
                      style={{ flex: 1, fontSize: 11, padding: "4px 6px" }}
                      value={layer.preset}
                      onChange={(e) =>
                        onUpdateLayerPreset(layer.index, e.target.value as TerrainTexturePresetId)
                      }
                      aria-label={`Layer ${layer.index + 1} texture preset`}
                    >
                      {TERRAIN_TEXTURE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {t(p.label)}
                        </option>
                      ))}
                    </select>
                    <input
                      ref={(el) => {
                        uploadInputRefs.current[layer.index] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUploadLayerTexture(layer.index, file);
                      }}
                    />
                    <button
                      type="button"
                      className={layer.customUrl ? "filter active" : "filter"}
                      style={{ fontSize: 11, padding: "4px 7px" }}
                      onClick={() => uploadInputRefs.current[layer.index]?.click()}
                    >
                      {layer.customUrl ? t("Uploaded") : t("Upload Texture")}
                    </button>
                    {layer.customUrl && (
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11, padding: "4px 6px" }}
                        onClick={() => onClearLayerCustomTexture(layer.index)}
                        title={t("Restore Preset Texture")}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.01}
                    value={layer.tileScale}
                    onChange={(e) => onUpdateLayerScale(layer.index, Number(e.target.value))}
                    style={{ width: "100%", marginTop: 4 }}
                    aria-label={`Layer ${layer.index + 1} tile scale`}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("Elevation Blend Thresholds")}</p>
            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
              <span>{t("Layer 1 → Layer 2 Height")}</span>
              <span>{elevationRanges.level1To2.toFixed(2)}m</span>
            </label>
            <input
              type="range"
              min={-1.5}
              max={3.5}
              step={0.05}
              value={elevationRanges.level1To2}
              onChange={(e) =>
                onChangeElevationRanges({ ...elevationRanges, level1To2: Number(e.target.value) })
              }
              style={{ width: "100%" }}
            />

            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4 }}>
              <span>{t("Layer 2 → Layer 3 Height")}</span>
              <span>{elevationRanges.level2To3.toFixed(2)}m</span>
            </label>
            <input
              type="range"
              min={0.5}
              max={6.5}
              step={0.05}
              value={elevationRanges.level2To3}
              onChange={(e) =>
                onChangeElevationRanges({ ...elevationRanges, level2To3: Number(e.target.value) })
              }
              style={{ width: "100%" }}
            />

            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4 }}>
              <span>{t("Layer 3 → Layer 4 Height")}</span>
              <span>{elevationRanges.level3To4.toFixed(2)}m</span>
            </label>
            <input
              type="range"
              min={2.0}
              max={10.0}
              step={0.05}
              value={elevationRanges.level3To4}
              onChange={(e) =>
                onChangeElevationRanges({ ...elevationRanges, level3To4: Number(e.target.value) })
              }
              style={{ width: "100%" }}
            />

            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4 }}>
              <span>{t("Blend Width")}</span>
              <span>{elevationRanges.blendWidth.toFixed(2)}m</span>
            </label>
            <input
              type="range"
              min={0.1}
              max={3.0}
              step={0.05}
              value={elevationRanges.blendWidth}
              onChange={(e) =>
                onChangeElevationRanges({ ...elevationRanges, blendWidth: Number(e.target.value) })
              }
              style={{ width: "100%" }}
            />
          </div>
        </>
      )}

      {tab === "parcel" && (
        <>
          <div className="avatar-panel-section">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="avatar-panel-label" style={{ margin: 0 }}>
                {t("4m × 4m Parcel Boundaries")}
              </span>
              <button
                type="button"
                className={showParcels ? "filter active" : "filter"}
                onClick={onToggleShowParcels}
              >
                {showParcels ? t("Visible") : t("Hidden")}
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button
                type="button"
                className={landSelectMode ? "primary" : "filter"}
                style={{ flex: 1, fontSize: 11 }}
                onClick={onToggleLandSelectMode}
              >
                {landSelectMode ? t("Select Land: drag to select parcels…") : t("Select Land · Parcel Selection")}
              </button>
              <button type="button" className="filter" style={{ flex: 1, fontSize: 11 }} onClick={onJoinSelectedParcel}>
                {t("Join · Merge Adjacent Parcels")}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 10, margin: "5px 0 0" }}>
              {t("Selection chooses the existing parcel with the largest overlap. Join only merges edge-adjacent parcels with matching owners, permissions, and sale rules.")}
            </p>
          </div>

          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("Region Parcels")} ({parcels.length})</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {parcels.map((p) => {
                const area = (p.maxX - p.minX) * (p.maxZ - p.minZ);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={selectedParcel?.id === p.id ? "filter active" : "filter"}
                    style={{ textAlign: "left", justifyContent: "space-between", display: "flex" }}
                    onClick={() => onSelectParcel(p.id)}
                  >
                    <span>{p.name}</span>
                    <span style={{ opacity: 0.8 }}>{area} m²</span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedParcel && (
            <div className="avatar-panel-section">
              <p className="avatar-panel-label">{t("Parcel Properties & Permissions (About Land)")}</p>
              <input
                type="text"
                className="auth-input"
                style={{ padding: "5px 8px", fontSize: 12, marginBottom: 6 }}
                value={selectedParcel.name}
                onChange={(e) => onUpdateParcel(selectedParcel.id, { name: e.target.value })}
                aria-label={t("Parcel name")}
              />
              {!ownerModeOnly && (
                <>
                  <label className="avatar-panel-label" style={{ display: "block", marginTop: 8 }}>{t("Parcel user account UUID (assignable by Region managers only)")}</label>
                  <input
                    key={"parcel-owner-" + selectedParcel.id}
                    type="text"
                    className="auth-input"
                    defaultValue={selectedParcel.ownerUserId ?? ""}
                    placeholder={t("Enter Imago user UUID; leave blank to unassign")}
                    aria-label="Parcel assigned user account UUID"
                    onBlur={(e) => {
                      const ownerUserId = e.currentTarget.value.trim();
                      if (ownerUserId !== (selectedParcel.ownerUserId ?? "")) {
                        onUpdateParcel(selectedParcel.id, { ownerUserId });
                      }
                    }}
                  />
                  <p className="muted" style={{ fontSize: 10, margin: "4px 0 8px" }}>
                    {t("The assigned account can manage this parcel's properties and access list. Region ownership and parcel subdivision rights remain with the Region creator.")}
                  </p>
                </>
              )}
              <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <button
                  type="button"
                  className={selectedParcel.forSale ? "filter active" : "filter"}
                  onClick={() =>
                    onUpdateParcel(selectedParcel.id, {
                      forSale: !selectedParcel.forSale,
                      price: selectedParcel.forSale ? 0 : Math.max(selectedParcel.price, 1000),
                    })
                  }
                >
                  {selectedParcel.forSale ? `${t("For Sale")} · ${selectedParcel.price} W$` : t("Not for Sale")}
                </button>
                <button type="button" className="filter" onClick={onSubdivideSelectedParcel}>
                  {t("Subdivide")}
                </button>
              </div>
              <label className="avatar-panel-label" style={{ display: "block", marginTop: 8 }}>{t("Auto-return objects (minutes, 0 = off)")}</label>
              <input
                type="number"
                className="auth-input"
                min={0}
                max={43200}
                step={1}
                value={selectedParcel.autoReturnMinutes ?? 0}
                onChange={(e) => onUpdateParcel(selectedParcel.id, { autoReturnMinutes: Math.max(0, Math.min(43200, Math.floor(Number(e.target.value) || 0))) })}
                aria-label="Auto-return minutes"
              />
              <label className="avatar-panel-label" style={{ display: "block", marginTop: 8 }}>{t("Parcel Media URL")}</label>
              <input
                type="url"
                className="auth-input"
                value={selectedParcel.mediaUrl ?? ""}
                onChange={(e) => onUpdateParcel(selectedParcel.id, { mediaUrl: e.target.value })}
                placeholder="https://example.com/media"
                aria-label="Parcel media URL"
              />
              <label className="avatar-panel-label" style={{ display: "block", marginTop: 8 }}>{t("Parcel Music / Audio Stream URL")}</label>
              <input
                type="url"
                className="auth-input"
                value={selectedParcel.musicUrl ?? ""}
                onChange={(e) => onUpdateParcel(selectedParcel.id, { musicUrl: e.target.value })}
                placeholder="https://example.com/stream"
                aria-label="Parcel music stream URL"
              />
              <div style={{ borderTop: "1px solid rgba(148,163,184,0.18)", marginTop: 10, paddingTop: 10 }}>
                <p className="avatar-panel-label">{t("Access Allowlist / Banlist (account UUIDs)")}</p>
                <input
                  type="text"
                  className="auth-input"
                  value={accessUserId}
                  onChange={(e) => setAccessUserId(e.target.value.trim())}
                  placeholder={t("User UUID")}
                  aria-label="Parcel access user ID"
                />
                <input
                  type="text"
                  className="auth-input"
                  style={{ marginTop: 5 }}
                  value={accessReason}
                  onChange={(e) => setAccessReason(e.target.value)}
                  placeholder={t("Note (optional, up to 500 characters)")}
                  aria-label="Parcel access reason"
                />
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button type="button" className="filter" disabled={!onAddParcelAccess || !accessUserId} onClick={() => { onAddParcelAccess?.(selectedParcel.id, accessUserId, "allow", accessReason); }}>
                    {t("Add to Allowlist")}
                  </button>
                  <button type="button" className="filter" disabled={!onAddParcelAccess || !accessUserId} onClick={() => { onAddParcelAccess?.(selectedParcel.id, accessUserId, "ban", accessReason); }}>
                    {t("Ban User")}
                  </button>
                </div>
                <div style={{ display: "grid", gap: 5, marginTop: 8 }}>
                  {(selectedParcel.accessList ?? []).map((entry) => (
                    <div key={entry.userId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, fontSize: 11 }}>
                      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <strong>{entry.accessType === "allow" ? t("Allowed") : t("Banned")}</strong> · {entry.displayName || entry.userId}
                        {entry.reason ? <span className="muted"> · {entry.reason}</span> : null}
                      </span>
                      <button type="button" className="filter" disabled={!onRemoveParcelAccess} onClick={() => onRemoveParcelAccess?.(selectedParcel.id, entry.userId)}>{t("Remove")}</button>
                    </div>
                  ))}
                  {(selectedParcel.accessList ?? []).length === 0 && <p className="muted" style={{ fontSize: 11, margin: 0 }}>{t("No allowlist or ban entries.")}</p>}
                </div>
              </div>
              <div className="avatar-chip-row">
                {(
                  [
                    ["allowBuild", "Allow Building"],
                    ["allowFly", "Allow Flying"],
                    ["allowScripts", "Allow Scripts"],
                    ["safeZone", "Safe Zone"],
                    ["publicEntry", "Public Entry"],
                  ] as const
                ).map(([flagKey, label]) => (
                  <button
                    key={flagKey}
                    type="button"
                    className={selectedParcel.flags[flagKey] ? "filter active" : "filter"}
                    onClick={() =>
                      onUpdateParcel(selectedParcel.id, {
                        flags: {
                          ...selectedParcel.flags,
                          [flagKey]: !selectedParcel.flags[flagKey],
                        },
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "water" && multiWater && onUpdateMultiWater && (
        <>
          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("Layered Water Bodies (Ocean + Lakes + Rivers)")}</p>
            <p className="muted" style={{ fontSize: 11, margin: "0 0 8px" }}>
              {t("A scene can contain a global ocean, multiple lakes at independent elevations, and spline rivers. Avatars automatically use the highest water surface at their position.")}
            </p>
            <label className="vrc-mob-toggle-row" style={{ marginBottom: 6 }}>
              <span>{t("🌊 Global Ocean")}</span>
              <input
                type="checkbox"
                checked={multiWater.oceanEnabled}
                onChange={(e) =>
                  onUpdateMultiWater({ ...multiWater, oceanEnabled: e.target.checked })
                }
              />
            </label>
          </div>

          <div className="avatar-panel-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <p className="avatar-panel-label" style={{ margin: 0 }}>{t("🏞️ Local Lakes")} ({multiWater.lakes.length})</p>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 11 }}
                onClick={() =>
                  onUpdateMultiWater({
                    ...multiWater,
                    lakes: [
                      ...multiWater.lakes,
                      {
                        id: `lake-${Date.now()}`,
                        name: `${t("Highland Lake")} #${multiWater.lakes.length + 1}`,
                        enabled: true,
                        centerX: 8,
                        centerZ: 8,
                        radiusX: 7,
                        radiusZ: 5.5,
                        levelY: 0.9,
                        shallowColor: "#2dd4bf",
                        deepColor: "#0f766e",
                        opacity: 0.86,
                      },
                    ],
                  })
                }
              >
                {t("+ Add Lake")}
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {multiWater.lakes.map((lake, idx) => (
                <div key={lake.id} className="avatar-panel-meta" style={{ fontSize: 11 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <strong>{lake.name}</strong>
                    <input
                      type="checkbox"
                      checked={lake.enabled}
                      onChange={(e) => {
                        const nextLakes = [...multiWater.lakes];
                        nextLakes[idx] = { ...lake, enabled: e.target.checked };
                        onUpdateMultiWater({ ...multiWater, lakes: nextLakes });
                      }}
                    />
                  </div>
                  <label style={{ display: "block", marginBottom: 4 }}>
                    {t("Lake Surface Elevation Y")}: {lake.levelY.toFixed(2)} m
                    <input
                      type="range"
                      min={-1.0}
                      max={4.5}
                      step={0.05}
                      value={lake.levelY}
                      onChange={(e) => {
                        const nextLakes = [...multiWater.lakes];
                        nextLakes[idx] = { ...lake, levelY: Number(e.target.value) };
                        onUpdateMultiWater({ ...multiWater, lakes: nextLakes });
                      }}
                      style={{ width: "100%" }}
                    />
                  </label>
                  <label style={{ display: "block" }}>
                    {t("Lake Radius")}: {lake.radiusX.toFixed(1)} m
                    <input
                      type="range"
                      min={3.0}
                      max={18.0}
                      step={0.5}
                      value={lake.radiusX}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        const nextLakes = [...multiWater.lakes];
                        nextLakes[idx] = { ...lake, radiusX: r, radiusZ: Math.max(3, r * 0.78) };
                        onUpdateMultiWater({ ...multiWater, lakes: nextLakes });
                      }}
                      style={{ width: "100%" }}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div className="avatar-panel-section">
            <p className="avatar-panel-label">{t("〰️ Spline Rivers")} ({multiWater.rivers.length})</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {multiWater.rivers.map((river, idx) => (
                <div key={river.id} className="avatar-panel-meta" style={{ fontSize: 11 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <strong>{river.name}</strong>
                    <input
                      type="checkbox"
                      checked={river.enabled}
                      onChange={(e) => {
                        const nextRivers = [...multiWater.rivers];
                        nextRivers[idx] = { ...river, enabled: e.target.checked };
                        onUpdateMultiWater({ ...multiWater, rivers: nextRivers });
                      }}
                    />
                  </div>
                  <label style={{ display: "block" }}>
                    {t("River Surface Elevation Y")}: {river.surfaceY.toFixed(2)} m
                    <input
                      type="range"
                      min={-0.8}
                      max={2.5}
                      step={0.05}
                      value={river.surfaceY}
                      onChange={(e) => {
                        const nextRivers = [...multiWater.rivers];
                        nextRivers[idx] = { ...river, surfaceY: Number(e.target.value) };
                        onUpdateMultiWater({ ...multiWater, rivers: nextRivers });
                      }}
                      style={{ width: "100%" }}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
