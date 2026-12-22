import { t } from "../../i18n";
import { useEffect, useState } from "react";
import {
  formatGlbFileSize,
  stripMeshExtension,
  validateMeshUrl,
  type ImportedGlbAsset,
} from "./creatorGlbImport";
import { SL_PRIM_CATALOG, type PlacedWorldObject } from "./favoritesAndSearch";
import type { SlPrimShape } from "./slXmlObjectImport";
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
  onBakeSelectedObject?: (onProgress?: (completed: number, total: number) => void) => Promise<string | void> | string | void;
  onCancelBake?: () => void;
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
  onOpenLocalPipeline?: () => void;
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
  onBakeSelectedObject,
  onCancelBake,
  onRemovePlacedObject,
  onOpenTopDownBuild,
  onOpenLandEditor,
  onOpenPublishPreflight,
  currentUserDisplayName = "当前用户",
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
  onOpenLocalPipeline,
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
  const [urlInput, setUrlInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportIncludeTerrain, setExportIncludeTerrain] = useState(true);
  const [regionEstateOpen, setRegionEstateOpen] = useState(false);
  const [bakingLightmap, setBakingLightmap] = useState(false);
  const [bakeStatus, setBakeStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) onCancelBake?.();
  }, [open, onCancelBake]);

  if (!open) return null;

  const handleUrlImport = () => {
    const check = validateMeshUrl(urlInput);
    if (!check.valid) {
      setErrorMsg(check.reason ?? "请输入有效的 3D 网格链接");
      return;
    }
    setErrorMsg(null);
    const trimmedUrl = urlInput.trim();
    const fallbackName = stripMeshExtension(trimmedUrl.split("/").pop()?.split("?")[0] ?? "远程 GLB 模型");
    onImportGlbUrl(trimmedUrl, nameInput.trim() || fallbackName);
    setUrlInput("");
    setNameInput("");
  };

  return (
    <aside className="avatar-panel" aria-label="创造者菜单">
      <div className="avatar-panel-header">
        <div>
          <p className="avatar-panel-kicker">{t("CREATOR STUDIO · ALL MESH")}</p>
          <h2>✨ 创造者菜单</h2>
        </div>
        <button
          type="button"
          className="avatar-panel-close"
          onClick={onClose}
          aria-label="关闭创造者菜单"
        >
          ×
        </button>
      </div>



      <div className="avatar-panel-section">
        <button type="button" className="filter" style={{ width: "100%", textAlign: "left", padding: "8px 10px" }} onClick={() => setRegionEstateOpen(true)}>
          🏛️ Region & Estate 管理
        </button>
        <p className="muted" style={{ fontSize: 10, margin: "5px 0 0" }}>
          管理已部署 Space 的区域规则、四层地形配置、领地管理员、封禁名单与重启请求。
        </p>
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
                ✨ 创造者模式 (Creator Mode)
              </div>
              <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>
                {creatorModeEnabled
                  ? "已开启：支持全景缩放、多格式 Mesh 与 XML 导入"
                  : "已关闭：开启后可使用全景、Mesh 与 XML 导入"}
              </div>
            </div>
            <button
              type="button"
              className={creatorModeEnabled ? "primary" : "filter"}
              style={{ fontSize: 11, padding: "5px 10px", flexShrink: 0 }}
              onClick={() => onToggleCreatorMode(!creatorModeEnabled)}
            >
              {creatorModeEnabled ? "已开启" : "开启"}
            </button>
          </div>
        </div>
      )}

      {creatorModeEnabled && (<>
      {/* Creator 360° Panorama Mode & Zoom */}
      {onTogglePanorama && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">🌐 创造者全景模式与缩放</p>
          <button
            type="button"
            className={panoramaActive ? "primary" : "filter"}
            style={{ width: "100%", fontSize: 12 }}
            onClick={onTogglePanorama}
          >
            {t(panoramaActive ? "🌐 退出全景模式（返回跟随）" : "🌐 开启 360° 全景环视模式")}
          </button>
          {panoramaActive && (
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onZoomPanorama?.(0.75)}
              >
                🔍 放大 +
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onZoomPanorama?.(1.33)}
              >
                🔎 缩小 -
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => onResetPanorama?.()}
              >
                🔄 复位
              </button>
            </div>
          )}
          <p className="muted" style={{ fontSize: 10, margin: "4px 0 0" }}>
            {t("提示：全景模式下可左键拖放 360° 环视，鼠标滚轮 / Alt+滚轮自由缩放。")}
          </p>
        </div>
      )}

      {/* SL Prim Creation (Box / Sphere / Cylinder / Cone / Torus / Prism) */}
      {onCreateSlPrim && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🧱 SL 建造原语 (创建基础几何体)")}</p>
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
            {t("点击即可在角色前方生成并选中编辑，支持在编辑面板中与其它物体 Link 组合或解散。")}
          </p>
        </div>
      )}

      {/* Local-Compute Import & Export Pipeline */}
      {onOpenLocalPipeline && (
        <div
          className="avatar-panel-section"
          style={{
            border: "1px solid rgba(255, 255, 255, 0.22)",
            background: "rgba(10, 10, 12, 0.85)",
          }}
        >
          <p className="avatar-panel-label" style={{ color: "#ffffff", letterSpacing: "0.04em" }}>
            {t("⚡ 本地算力压缩导入 / 导出管线")}
          </p>
          <p className="muted" style={{ fontSize: 11, margin: "0 0 8px", color: "#d4d4d8", lineHeight: 1.5 }}>
            {t("100% 浏览器本地转换与 WebP 贴图压缩：支持 DAE / OBJ / FBX / GLB / GLTF / STL / PLY 及整文件夹 / .zip，可导出 GLB / USDZ / OBJ / STL / 360° 视频。")}
          </p>
          <button
            type="button"
            style={{
              width: "100%",
              padding: "8px 10px",
              fontSize: 12,
              fontWeight: 700,
              background: "#ffffff",
              color: "#09090b",
              border: "1px solid #ffffff",
              borderRadius: 4,
              cursor: "pointer",
            }}
            onClick={() => {
              onClose();
              onOpenLocalPipeline();
            }}
          >
            {t("打开本地转换与上传工作台")}
          </button>
        </div>
      )}

      {/* Remote GLB URL Import */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("🔗 通过 3D 网格链接导入")}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input
            type="text"
            className="auth-input"
            style={{ width: "100%", padding: "6px 8px", fontSize: 12 }}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="模型名称（可选，如 现代沙发）"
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
              导入
            </button>
          </div>
        </div>
        {errorMsg && (
          <p style={{ color: "#fca5a5", fontSize: 11, margin: "6px 0 0" }}>{errorMsg}</p>
        )}
      </div>

      {/* Imported GLB Assets Library */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">🗂️ 已导入 3D 网格资产 ({importedAssets.length})</p>
        {importedAssets.length === 0 ? (
          <p className="muted" style={{ fontSize: 11, margin: "2px 0" }}>
            {t("暂无已导入的 .glb 文件，点击上方按钮即可导入并放置到当前世界。")}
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
                    🧩 {t(asset.name)}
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
                    摆放
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11, padding: "4px 7px" }}
                    onClick={() => onRemoveImportedAsset(asset.id)}
                    title="移除该资产"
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
          <p className="avatar-panel-label">📍 场景中已放置的自定义网格 ({placedGlbObjects.length})</p>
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
                    编辑
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11, padding: "3px 7px" }}
                    onClick={() => onRemovePlacedObject(obj.instanceId)}
                  >
                    收回
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}


      {onBakeSelectedObject && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">☀️ 光照烘焙</p>
          <button
            type="button"
            className="primary"
            style={{ width: "100%", fontSize: 12 }}
            disabled={bakingLightmap || !selectedObjectId || !placedGlbObjects.some((obj) => obj.instanceId === selectedObjectId)}
            onClick={async () => {
              setBakingLightmap(true);
              setBakeStatus(null);
              try {
                const result = await onBakeSelectedObject((completed, total) => setBakeStatus(`烘焙进度：${completed.toFixed(1)}/${total} 个子网格`));
                setBakeStatus(result || "烘焙完成，贴图已保存到选中对象。");
              } catch (error) {
                setBakeStatus(error instanceof Error ? error.message : "光照烘焙失败");
              } finally {
                setBakingLightmap(false);
              }
            }}
          >
            {bakingLightmap ? "正在烘焙选中 GLB..." : "对选中 GLB 执行光照烘焙"}
          </button>
          <p className="muted" style={{ fontSize: 10, margin: "5px 0 0" }}>
            当前支持静态 GLB 子网格；读取场景方向光，每个子网格独立生成 UV2 与 128² 光照贴图。
          </p>
          {bakingLightmap && onCancelBake && <button type="button" className="secondary" style={{ width: "100%", fontSize: 12, marginTop: 6 }} onClick={onCancelBake}>取消当前烘焙</button>}
          {bakeStatus && <p className="muted" style={{ fontSize: 11, margin: "6px 0 0", color: "#93c5fd" }}>{bakeStatus}</p>}
        </div>
      )}

      {/* Export Same-User Objects & Textures as GLB */}
      {onExportUserBundleGlb && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("📤 打包导出用户物品与贴图 (.glb)")}</p>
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
                setExportStatus(msg || "已打包导出 .glb 文件");
              } catch (err) {
                setExportStatus(err instanceof Error ? err.message : "打包导出失败");
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting
              ? "正在打包物品与贴图..."
              : `📦 打包 ${currentUserDisplayName} 的全部物品与贴图 (${userOwnedItemCount})`}
          </button>
          {onExportEntireSkyboxGlb && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={exportIncludeTerrain}
                  onChange={(e) => setExportIncludeTerrain(e.target.checked)}
                />
                <span>导出地面（仅导出 0 标高以上部分）</span>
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
                    setExportStatus(msg || "已导出整个 Skybox (.glb)");
                  } catch (err) {
                    setExportStatus(err instanceof Error ? err.message : "导出整个 Skybox 失败");
                  } finally {
                    setExporting(false);
                  }
                }}
              >
                {exporting ? "正在导出整个 Skybox..." : "☁️ 导出整个 Skybox 为 .glb"}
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
        <p className="avatar-panel-label">🛠️ 创作工具快捷入口</p>
        <div className="hud-more-grid">
          {onOpenTopDownBuild && (
            <button type="button" className="filter" onClick={onOpenTopDownBuild}>
              🧱 90° 顶视装修
            </button>
          )}
          {onOpenLandEditor && (
            <button type="button" className="filter" onClick={onOpenLandEditor}>
              🏔️ 土地雕刻
            </button>
          )}
          {onOpenPublishPreflight && (
            <button type="button" className="filter" onClick={onOpenPublishPreflight}>
              🚀 发布性能检核
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
