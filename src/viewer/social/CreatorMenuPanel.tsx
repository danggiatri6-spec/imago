import { t } from "../../i18n";
import { useRef, useState } from "react";
import {
  formatGlbFileSize,
  stripMeshExtension,
  validateMeshUrl,
  type ImportedGlbAsset,
} from "./creatorGlbImport";
import { SL_PRIM_CATALOG, type PlacedWorldObject } from "./favoritesAndSearch";
import { readSlXmlOrOxpFile, type SlPrimShape } from "./slXmlObjectImport";
import type { CustomFilterPreset, WorldShaderFilterParams } from "../environment/customFilterPresets";
import { CreatorFilterStudioSection } from "./CreatorFilterStudioSection";
import { RegionEstatePanel } from "./RegionEstatePanel";

export interface CreatorMenuPanelProps {
  open: boolean;
  onClose: () => void;
  importedAssets: ImportedGlbAsset[];
  placedGlbObjects: PlacedWorldObject[];
  selectedObjectId: string | null;
  onImportGlbUrl: (url: string, customName?: string) => void;
  onPlaceImportedAsset: (asset: ImportedGlbAsset) => void;
  onRemoveImportedAsset: (assetId: string) => void;
  onSelectPlacedObject: (instanceId: string) => void;
  onRemovePlacedObject: (instanceId: string) => void;
  onOpenTopDownBuild?: () => void;
  onOpenLandEditor?: () => void;
  onOpenPublishPreflight?: () => void;
  currentUserDisplayName?: string;
  userOwnedItemCount?: number;
  onExportUserBundleGlb?: () => Promise<string | void> | void;
  onExportEntireSkyboxGlb?: (includeTerrain: boolean) => Promise<string | void> | void;
  panoramaActive?: boolean;
  onTogglePanorama?: () => void;
  onZoomPanorama?: (factor: number) => void;
  onResetPanorama?: () => void;
  creatorModeEnabled?: boolean;
  onToggleCreatorMode?: (enabled: boolean) => void;
  onCreateSlPrim?: (shape: SlPrimShape) => void;
  onImportSecondLifeXml?: (xmlText: string, sourceName?: string) => { ok: boolean; count?: number; error?: string };
  customFilterPresets?: CustomFilterPreset[];
  activeCustomWorldFilterId?: string | null;
  activeCustomPhotoFilterId?: string | null;
  onLivePreviewWorldParams?: (params: WorldShaderFilterParams | null) => void;
  onSaveCustomFilterPreset?: (preset: CustomFilterPreset) => void;
  onDeleteCustomFilterPreset?: (presetId: string) => void;
  onSelectCustomWorldFilter?: (presetId: string | null) => void;
  onSelectCustomPhotoFilter?: (presetId: string | null) => void;
  onCaptureFilterThumbnail?: () => string | undefined;
  onFilterNotice?: (msg: string) => void;
}

export function CreatorMenuPanel({
  open,
  onClose,
  importedAssets,
  placedGlbObjects,
  selectedObjectId,
  onImportGlbUrl,
  onPlaceImportedAsset,
  onRemoveImportedAsset,
  onSelectPlacedObject,
  onRemovePlacedObject,
  onOpenTopDownBuild,
  onOpenLandEditor,
  onOpenPublishPreflight,
  currentUserDisplayName = "Current User",
  userOwnedItemCount = 0,
  onExportUserBundleGlb,
  onExportEntireSkyboxGlb,
  panoramaActive = false,
  onTogglePanorama,
  onZoomPanorama,
  onResetPanorama,
  creatorModeEnabled = true,
  onToggleCreatorMode,
  onCreateSlPrim,
  onImportSecondLifeXml,
  customFilterPresets = [],
  activeCustomWorldFilterId = null,
  activeCustomPhotoFilterId = null,
  onLivePreviewWorldParams,
  onSaveCustomFilterPreset,
  onDeleteCustomFilterPreset,
  onSelectCustomWorldFilter,
  onSelectCustomPhotoFilter,
  onCaptureFilterThumbnail,
  onFilterNotice,
}: CreatorMenuPanelProps) {
  const xmlInputRef = useRef<HTMLInputElement | null>(null);
  const [slXmlText, setSlXmlText] = useState("");
  const [slXmlStatus, setSlXmlStatus] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportIncludeTerrain, setExportIncludeTerrain] = useState(true);
  const [regionEstateOpen, setRegionEstateOpen] = useState(false);

  if (!open) return null;

  const handleUrlImport = () => {
    const check = validateMeshUrl(urlInput);
    if (!check.valid) {
      setErrorMsg(check.reason ?? t("Please enter a valid 3D mesh URL"));
      return;
    }
    setErrorMsg(null);
    const trimmedUrl = urlInput.trim();
    const fallbackName = stripMeshExtension(trimmedUrl.split("/").pop()?.split("?")[0] ?? t("Remote GLB Model"));
    onImportGlbUrl(trimmedUrl, nameInput.trim() || fallbackName);
    setUrlInput("");
    setNameInput("");
  };

  return (
    <aside className="avatar-panel" aria-label="Creator Menu">
      <div className="avatar-panel-header">
        <div>
          <p className="avatar-panel-kicker">{t("CREATOR STUDIO · ALL MESH")}</p>
          <h2>{t("✨ Creator Menu")}</h2>
        </div>
        <button
          type="button"
          className="avatar-panel-close"
          onClick={onClose}
          aria-label="Close Creator Menu"
        >
          ×
        </button>
      </div>



      <div className="avatar-panel-section">
        <button type="button" className="filter" style={{ width: "100%", textAlign: "left", padding: "8px 10px" }} onClick={() => setRegionEstateOpen(true)}>
          {t("🏛️ Region & Estate Management")}
        </button>
        <p className="muted" style={{ fontSize: 10, margin: "5px 0 0" }}>{t("Manage region rules, four-layer terrain settings, estate managers, ban lists, and restart requests for deployed Spaces.")}</p>
      </div>
      <RegionEstatePanel open={regionEstateOpen} onClose={() => setRegionEstateOpen(false)} />

      {/* Creator Mode Switch */}
      {onToggleCreatorMode && (
        <div
          className="avatar-panel-section"
          style={{
            background: creatorModeEnabled ? "rgba(56, 189, 248, 0.12)" : "rgba(15, 23, 42, 0.45)",
            border: creatorModeEnabled ? "1px solid rgba(56, 189, 248, 0.45)" : "1px solid rgba(148, 163, 184, 0.2)",
            borderRadius: 10,
            padding: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc" }}>
                {t("✨ Creator Mode")}
              </div>
              <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>
                {creatorModeEnabled
                  ? t("Enabled: panorama zoom, multi-format mesh, and SL XML imports are available")
                  : t("Disabled: enable to use panorama, mesh, and Second Life XML imports")}
              </div>
            </div>
            <button
              type="button"
              className={creatorModeEnabled ? "primary" : "filter"}
              style={{ fontSize: 11, padding: "5px 10px", flexShrink: 0 }}
              onClick={() => onToggleCreatorMode(!creatorModeEnabled)}
            >
              {creatorModeEnabled ? t("Enabled") : t("Enable")}
            </button>
          </div>
        </div>
      )}

      {creatorModeEnabled && (<>
      {/* Creator 360° Panorama Mode & Zoom */}
      {onTogglePanorama && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🌐 Creator Panorama & Zoom")}</p>
          <button
            type="button"
            className={panoramaActive ? "primary" : "filter"}
            style={{ width: "100%", fontSize: 12 }}
            onClick={onTogglePanorama}
          >
            {t(panoramaActive ? "🌐 Exit Panorama (Return to Follow)" : "🌐 Enable 360° Panorama View")}
          </button>
          {panoramaActive && (
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onZoomPanorama?.(0.75)}
              >
                {t("🔍 Zoom In +")}
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onZoomPanorama?.(1.33)}
              >
                {t("🔎 Zoom Out −")}
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onResetPanorama?.()}
              >
                {t("🔄 Reset")}
              </button>
            </div>
          )}
          <p className="muted" style={{ fontSize: 10, margin: "4px 0 0" }}>
            {t("Tip: In panorama mode, drag with the left mouse button to look around 360°. Use the scroll wheel or Alt+scroll to zoom.")}
          </p>
        </div>
      )}

      {/* SL Prim Creation (Box / Sphere / Cylinder / Cone / Torus / Prism) */}
      {onCreateSlPrim && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🧱 SL Primitives (Create Basic Shapes)")}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
            {SL_PRIM_CATALOG.map((prim) => (
              <button
                key={prim.shape}
                type="button"
                className="filter"
                style={{ fontSize: 11, padding: "6px 4px", textAlign: "center" }}
                onClick={() => onCreateSlPrim(prim.shape)}
              >
                {prim.icon} {prim.label.split(" ")[0]}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 10, margin: "5px 0 0" }}>
            {t("Click to create and select an object in front of your avatar. Use the edit panel to link or unlink it with other objects.")}
          </p>
        </div>
      )}

      {/* Second Life XML Object Import */}
      {onImportSecondLifeXml && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🧱 Import Second Life Objects (XML)")}</p>
          <input
            ref={xmlInputRef}
            type="file"
            accept=".xml,.oxp,text/xml,application/xml"
            style={{ display: "none" }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const text = await readSlXmlOrOxpFile(file);
              const res = onImportSecondLifeXml(text, file.name);
              setSlXmlStatus(
                res.ok
                  ? `${t("✅ Imported")} ${file.name} · ${res.count ?? 1} ${t("SL objects")}`
                  : `❌ ${res.error ?? t("XML parsing failed")}`,
              );
            }}
          />
          <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            <button
              type="button"
              className="filter"
              style={{ flex: 1, fontSize: 11 }}
              onClick={() => xmlInputRef.current?.click()}
            >
              {t("📄 Choose an SL .xml file to import")}
            </button>
          </div>
          <textarea
            className="auth-input"
            rows={3}
            style={{ width: "100%", padding: "6px 8px", fontSize: 11, resize: "vertical" }}
            value={slXmlText}
            onChange={(e) => setSlXmlText(e.target.value)}
            placeholder="Or paste Second Life <llsd> / <SceneObjectGroup> XML..."
          />
          <button
            type="button"
            className="primary"
            style={{ width: "100%", fontSize: 11, marginTop: 6 }}
            onClick={() => {
              const res = onImportSecondLifeXml(slXmlText, "Pasted XML");
              if (res.ok) {
                setSlXmlStatus(`${t("✅ Imported")} ${res.count ?? 1} ${t("Second Life objects")}`);
                setSlXmlText("");
              } else {
                setSlXmlStatus(`❌ ${res.error ?? t("XML parsing failed")}`);
              }
            }}
          >
            {t("Parse and Import SL Objects")}
          </button>
          {slXmlStatus && (
            <p className="muted" style={{ fontSize: 11, margin: "6px 0 0", color: "#93c5fd" }}>
              {slXmlStatus}
            </p>
          )}
        </div>
      )}

      {/* Remote GLB URL Import */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("🔗 Import from 3D Mesh URL")}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input
            type="text"
            className="auth-input"
            style={{ width: "100%", padding: "6px 8px", fontSize: 12 }}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Model name (optional, e.g. Modern Sofa)"
          />
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="url"
              className="auth-input"
              style={{ flex: 1, padding: "6px 8px", fontSize: 12 }}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleUrlImport();
              }}
              placeholder="https://example.com/model.glb / .obj / .fbx"
            />
            <button
              type="button"
              className="primary"
              style={{ fontSize: 11, padding: "6px 10px", flexShrink: 0 }}
              onClick={handleUrlImport}
            >
              {t("Import")}
            </button>
          </div>
        </div>
        {errorMsg && (
          <p style={{ color: "#fca5a5", fontSize: 11, margin: "6px 0 0" }}>{errorMsg}</p>
        )}
      </div>

      {/* Imported GLB Assets Library */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("🗂️ Imported 3D Mesh Assets")} ({importedAssets.length})</p>
        {importedAssets.length === 0 ? (
          <p className="muted" style={{ fontSize: 11, margin: "2px 0" }}>
            {t("No .glb assets imported yet. Use the button above to import and place an asset in the current world.")}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 170, overflowY: "auto" }}>
            {importedAssets.map((asset) => (
              <div
                key={asset.id}
                className="avatar-panel-meta"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    🧩 {asset.name}
                  </div>
                  <div className="muted" style={{ fontSize: 10 }}>
                    {asset.fileName} · {formatGlbFileSize(asset.sizeBytes)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="primary"
                    style={{ fontSize: 11, padding: "4px 8px" }}
                    onClick={() => onPlaceImportedAsset(asset)}
                  >
                    {t("Place")}
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11, padding: "4px 7px" }}
                    onClick={() => onRemoveImportedAsset(asset.id)}
                    title="Remove this asset"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Placed GLB Instances in Scene */}
      {placedGlbObjects.length > 0 && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("📍 Custom Meshes Placed in Scene")} ({placedGlbObjects.length})</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 140, overflowY: "auto" }}>
            {placedGlbObjects.map((obj) => (
              <div
                key={obj.instanceId}
                className="avatar-panel-meta"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 6,
                  border:
                    selectedObjectId === obj.instanceId
                      ? "1px solid rgba(56, 189, 248, 0.7)"
                      : undefined,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {obj.name}
                </span>
                <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={selectedObjectId === obj.instanceId ? "filter active" : "filter"}
                    style={{ fontSize: 11, padding: "3px 7px" }}
                    onClick={() => onSelectPlacedObject(obj.instanceId)}
                  >
                    {t("Edit")}
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11, padding: "3px 7px" }}
                    onClick={() => onRemovePlacedObject(obj.instanceId)}
                  >
                    {t("Remove")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}


      {/* Export Same-User Objects & Textures as GLB */}
      {onExportUserBundleGlb && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("📤 Export User Items & Textures (.glb)")}</p>
          <button
            type="button"
            className="primary"
            disabled={exporting || userOwnedItemCount === 0}
            style={{ width: "100%", fontSize: 12 }}
            onClick={async () => {
              setExporting(true);
              setExportStatus(null);
              try {
                const msg = await onExportUserBundleGlb();
                setExportStatus(msg || "GLB file exported");
              } catch (err) {
                setExportStatus(err instanceof Error ? err.message : "GLB export failed");
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting
              ? "Packing items and textures..."
              : `📦 ${t("Export")} ${t(currentUserDisplayName)} ${t("all items and textures")} (${userOwnedItemCount})`}
          </button>
          {onExportEntireSkyboxGlb && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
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
                className="filter"
                disabled={exporting}
                style={{ width: "100%", fontSize: 12 }}
                onClick={async () => {
                  setExporting(true);
                  setExportStatus(null);
                  try {
                    const msg = await onExportEntireSkyboxGlb(exportIncludeTerrain);
                    setExportStatus(msg || "Entire Skybox exported (.glb)");
                  } catch (err) {
                    setExportStatus(err instanceof Error ? err.message : "Failed to export entire Skybox");
                  } finally {
                    setExporting(false);
                  }
                }}
              >
                {exporting ? "Exporting entire Skybox..." : "☁️ Export Entire Skybox as .glb"}
              </button>
            </div>
          )}
          {exportStatus && (
            <p className="muted" style={{ fontSize: 11, margin: "6px 0 0", color: "#93c5fd" }}>
              {exportStatus}
            </p>
          )}
        </div>
      )}

      </>)}

      {onSaveCustomFilterPreset && (
        <CreatorFilterStudioSection
          creatorDisplayName={currentUserDisplayName}
          presets={customFilterPresets}
          activeWorldPresetId={activeCustomWorldFilterId}
          activePhotoPresetId={activeCustomPhotoFilterId}
          onLivePreviewWorldParams={onLivePreviewWorldParams ?? (() => {})}
          onSavePreset={onSaveCustomFilterPreset}
          onDeletePreset={onDeleteCustomFilterPreset ?? (() => {})}
          onSelectWorldPreset={onSelectCustomWorldFilter ?? (() => {})}
          onSelectPhotoPreset={onSelectCustomPhotoFilter ?? (() => {})}
          onCaptureThumbnail={onCaptureFilterThumbnail}
          onNotice={onFilterNotice}
        />
      )}

      {/* Creator Tools Shortcuts */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("🛠️ Creator Tool Shortcuts")}</p>
        <div className="hud-more-grid">
          {onOpenTopDownBuild && (
            <button type="button" className="filter" onClick={onOpenTopDownBuild}>
              {t("🧱 90° Top-Down Editing")}
            </button>
          )}
          {onOpenLandEditor && (
            <button type="button" className="filter" onClick={onOpenLandEditor}>
              {t("🏔️ Terrain Sculpting")}
            </button>
          )}
          {onOpenPublishPreflight && (
            <button type="button" className="filter" onClick={onOpenPublishPreflight}>
              {t("🚀 Publish Performance Check")}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
