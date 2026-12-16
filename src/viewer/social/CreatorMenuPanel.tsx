import { t } from "../../i18n";
import { useRef, useState } from "react";
import {
  formatGlbFileSize,
  stripMeshExtension,
  SUPPORTED_MESH_ACCEPT,
  validateMeshFile,
  validateMeshUrl,
  type ImportedGlbAsset,
} from "./creatorGlbImport";
import { SL_PRIM_CATALOG, type PlacedWorldObject } from "./favoritesAndSearch";
import { readSlXmlOrOxpFile, type SlPrimShape } from "./slXmlObjectImport";
import type { ObjCompanionAssets } from "../assets/UniversalMeshModel";
import type { CustomFilterPreset, WorldShaderFilterParams } from "../environment/customFilterPresets";
import { CreatorFilterStudioSection } from "./CreatorFilterStudioSection";

export interface CreatorMenuPanelProps {
  open: boolean;
  onClose: () => void;
  importedAssets: ImportedGlbAsset[];
  placedGlbObjects: PlacedWorldObject[];
  selectedObjectId: string | null;
  onImportLocalGlb: (file: File, companions?: ObjCompanionAssets) => void;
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
  onImportLocalGlb,
  onImportGlbUrl,
  onPlaceImportedAsset,
  onRemoveImportedAsset,
  onSelectPlacedObject,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const xmlInputRef = useRef<HTMLInputElement | null>(null);
  const [slXmlText, setSlXmlText] = useState("");
  const [slXmlStatus, setSlXmlStatus] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportIncludeTerrain, setExportIncludeTerrain] = useState(true);

  if (!open) return null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const mtlFiles = list.filter((file) => file.name.trim().toLowerCase().endsWith(".mtl"));
    const textureFiles = list.filter((file) => /\.(png|jpe?g|webp|bmp|tga)$/i.test(file.name.trim()));
    const xmlFiles = list.filter((file) => /\.(xml|oxp)$/i.test(file.name.trim()));
    const meshFiles = list.filter(
      (file) => !mtlFiles.includes(file) && !textureFiles.includes(file) && !xmlFiles.includes(file),
    );
    const validMeshFiles: File[] = [];
    const rejectedFiles: string[] = [];

    for (const file of meshFiles) {
      const check = validateMeshFile(file.name, file.size);
      if (check.valid) validMeshFiles.push(file);
      else rejectedFiles.push(file.name);
    }

    // GLB embeds its own materials/textures. OBJ receives its matching MTL and referenced textures.
    for (const file of validMeshFiles) {
      const extension = file.name.trim().toLowerCase().split(".").pop();
      let companions: ObjCompanionAssets | undefined;

      if (extension === "obj") {
        const objText = await file.text();
        const objMtlNames = objText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => /^mtllib\s+/i.test(line))
          .flatMap((line) => line.replace(/^mtllib\s+/i, "").split(/\s+/))
          .map((name) => name.split(/[\\/]/).pop()?.toLowerCase() ?? "");

        const stem = file.name.replace(/\.[^.]+$/, "").toLowerCase();
        const matchingMtl = mtlFiles.filter((mtl) => {
          const lowerName = mtl.name.toLowerCase();
          const mtlStem = lowerName.replace(/\.mtl$/i, "");
          return objMtlNames.includes(lowerName) || mtlStem === stem;
        });
        const objCount = validMeshFiles.filter((mesh) => mesh.name.toLowerCase().endsWith(".obj")).length;
        const selectedMtlFiles = matchingMtl.length > 0
          ? matchingMtl
          : objCount === 1 && mtlFiles.length === 1
            ? mtlFiles
            : [];

        const referencedTextures = new Set<string>();
        for (const mtl of selectedMtlFiles) {
          const mtlText = await mtl.text();
          for (const line of mtlText.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!/^(map_\w+|bump|norm|disp|decal|refl)\s+/i.test(trimmed)) continue;
            const textureName = trimmed.split(/\s+/).pop()?.replace(/^["']|["']$/g, "");
            if (textureName) referencedTextures.add(textureName.split(/[\\/]/).pop()!.toLowerCase());
          }
        }
        const selectedTextures = textureFiles.filter((texture) => {
          const lowerName = texture.name.toLowerCase();
          const textureStem = lowerName.replace(/\.[^.]+$/, "");
          return referencedTextures.has(lowerName) ||
            [...referencedTextures].some((name) => name.replace(/\.[^.]+$/, "") === textureStem) ||
            (referencedTextures.size === 0 && textureStem.startsWith(stem));
        });
        companions = { mtlFiles: selectedMtlFiles, textureFiles: selectedTextures };
      } else if (extension === "dae") {
        companions = { mtlFiles: [], textureFiles };
      }

      onImportLocalGlb(file, companions);
    }

    for (const file of xmlFiles) {
      if (!onImportSecondLifeXml) continue;
      try {
        const xmlText = await readSlXmlOrOxpFile(file);
        const result = onImportSecondLifeXml(xmlText, file.name);
        setSlXmlStatus(
          result.ok
            ? "✅ 已从 " + file.name + " 导入 " + (result.count ?? 1) + " 个 SL 物体"
            : "❌ " + (result.error ?? "XML 解析失败"),
        );
      } catch {
        setSlXmlStatus("❌ " + file.name + " 读取失败");
      }
    }

    setErrorMsg(
      rejectedFiles.length > 0
        ? "已跳过不支持的文件：" + rejectedFiles.join("、")
        : null,
    );
  };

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
                  ? "已开启：支持全景缩放、多格式 Mesh 与 SL XML 导入"
                  : "已关闭：开启后可使用全景、Mesh 与 Second Life XML 导入"}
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

      {/* Local GLB Import + Dropzone */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("📦 批量导入 SL Mesh / 3D 模型与贴图")}</p>
        <input
          ref={fileInputRef}
          type="file"
          accept={`${SUPPORTED_MESH_ACCEPT},.mtl,.png,.jpg,.jpeg,.webp,.bmp,.tga,.xml,.oxp,text/xml,application/xml`}
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFiles(e.dataTransfer.files);
          }}
          style={{
            border: dragActive
              ? "1.5px dashed #38bdf8"
              : "1.5px dashed rgba(148, 163, 184, 0.45)",
            borderRadius: 10,
            padding: "12px 10px",
            textAlign: "center",
            cursor: "pointer",
            background: dragActive ? "rgba(56, 189, 248, 0.14)" : "rgba(15, 23, 42, 0.45)",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: "#e2e8f0" }}>
            {t("点击选择或拖拽 3D 网格文件到此处")}
          </div>
          <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
            支持一次批量选择多个 .glb 和 .obj；GLB 保留内嵌材质与贴图，OBJ 可同时选择对应 .mtl 和贴图（按模型 / 材质引用自动匹配）。也支持 .dae（Second Life Mesh）及其它列出的网格格式。每个模型会分别导入并加入场景。
          </div>
        </div>
      </div>


      {/* Second Life XML Object Import */}
      {onImportSecondLifeXml && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🧱 Second Life 物体 XML 导入 (.xml)")}</p>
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
                  ? `✅ 已从 ${file.name} 导入 ${res.count ?? 1} 个 SL 物体`
                  : `❌ ${res.error ?? "XML 解析失败"}`,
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
              📄 选择 SL .xml 文件导入
            </button>
          </div>
          <textarea
            className="auth-input"
            rows={3}
            style={{ width: "100%", padding: "6px 8px", fontSize: 11, resize: "vertical" }}
            value={slXmlText}
            onChange={(e) => setSlXmlText(e.target.value)}
            placeholder="或直接粘贴 Second Life <llsd> / <SceneObjectGroup> XML..."
          />
          <button
            type="button"
            className="primary"
            style={{ width: "100%", fontSize: 11, marginTop: 6 }}
            onClick={() => {
              const res = onImportSecondLifeXml(slXmlText, "粘贴 XML");
              if (res.ok) {
                setSlXmlStatus(`✅ 已导入 ${res.count ?? 1} 个 Second Life 物体`);
                setSlXmlText("");
              } else {
                setSlXmlStatus(`❌ ${res.error ?? "XML 解析失败"}`);
              }
            }}
          >
            解析并导入 SL 物体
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
