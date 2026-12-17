import { useEffect, useMemo, useState } from "react";\nimport type { CSSProperties } from "react";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import type { StudioLightingSettings } from "../social/CameraCapturePanel";
import type { AvatarStyleConfig } from "./avatarStyleConverter";
import type { CustomMakeHumanSkin } from "./customMakehumanSkinStore";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./freeAvatarCatalogue";
import { listSkinTextures, saveSkinTexture, type SkinTextureAsset } from "./skinTextureGalleryStore";
import { MAKEHUMAN_UV_STANDARD } from "./makehumanCatalogue";

export type AvatarStudioTabId = "style" | "outfit" | "accessory" | "expression";

export interface AvatarStudioCaptureOverlayProps {
  open: boolean;
  onClose: () => void;
  avatarStyle: AvatarStyleConfig;
  onChangeAvatarStyle: (next: AvatarStyleConfig) => void;
  activeOutfitTheme: OutfitThemeId;
  equippedMakehumanIds: string[];
  bodyShape: { heightScale: number; widthScale: number };
  onChangeOutfitTheme: (theme: OutfitThemeId) => void;
  baseOutfitEquipped: boolean;
  onToggleBaseOutfit: () => void;
  equippedAccessories: AvatarAccessoryId[];
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  nativeWearables: VrmNativeWearableMesh[];
  hiddenVrmMeshIds: string[];
  onToggleNativeWearable: (id: string) => void;
  onUnequipAll: () => void;
  expression: AvatarExpressionPreset;
  onChangeExpression: (expr: AvatarExpressionPreset) => void;
  gesture: AvatarGesturePreset;
  onChangeGesture: (gesture: AvatarGesturePreset) => void;
  activeVrmUrl: string | null;
  onSelectVrmUrl: (url: string, label: string) => void;
  mirrorMode: MirrorQualityMode;
  onToggleMirror: () => void;
  studioLighting: StudioLightingSettings;
  onChangeStudioLighting: (next: StudioLightingSettings) => void;
  onStatusNotice?: (msg: string) => void;
  onUploadMakeHumanSkin?: (file: File) => void;
  onExportMakeHumanSkin?: (id: string) => void;
  onImportMakeHumanSkin?: (file: File) => void;
  savedCustomMakeHumanSkins?: CustomMakeHumanSkin[];
  onWearMakeHumanSkin?: (id: string) => void;
  onSaveSkin?: (file: File, name: string) => void;
  requestedTab?: AvatarStudioTabId;
  requestedTabNonce?: number;
}

const panelStyle: CSSProperties = {
  border: "1px solid rgba(255,255,255,.13)",
  borderRadius: 12,
  background: "rgba(15,23,42,.72)",
  padding: 14,
};

export function AvatarStudioCaptureOverlay(props: AvatarStudioCaptureOverlayProps) {
  const [textures, setTextures] = useState<SkinTextureAsset[]>([]);
  const [selectedTextureId, setSelectedTextureId] = useState("");
  const [skinName, setSkinName] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});

  const refreshTextures = async () => {
    const records = await listSkinTextures();
    setTextures(records);
    setSelectedTextureId((current) => current && records.some((item) => item.id === current) ? current : records[0]?.id ?? "");
  };

  useEffect(() => {
    if (!props.open) return;
    void refreshTextures().catch((error: unknown) => props.onStatusNotice?.(error instanceof Error ? error.message : "无法读取贴图库。"));
  }, [props.open]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const item of textures) next[item.id] = URL.createObjectURL(item.blob);
    setPreviewUrls(next);
    return () => Object.values(next).forEach((url) => URL.revokeObjectURL(url));
  }, [textures]);

  const selectedTexture = useMemo(
    () => textures.find((item) => item.id === selectedTextureId) ?? null,
    [textures, selectedTextureId],
  );

  if (!props.open) return null;

  const uploadTexture = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      await saveSkinTexture(file);
      await refreshTextures();
      props.onStatusNotice?.("贴图已保存到 Textures 贴图库；尚未创建或穿戴 Skin。");
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : "贴图上传失败。");
    } finally {
      setBusy(false);
    }
  };

  const createSkin = () => {
    if (!selectedTexture) {
      props.onStatusNotice?.("请先从 Textures 贴图库选择一张贴图。");
      return;
    }
    const name = skinName.trim();
    if (!name || name.length > 120) {
      props.onStatusNotice?.("请输入 Skin 名称（1–120 个字符）。");
      return;
    }
    const extension = selectedTexture.mimeType === "image/png" ? "png" : selectedTexture.mimeType === "image/jpeg" ? "jpg" : "webp";
    const file = new File([selectedTexture.blob], `skin-texture.${extension}`, { type: selectedTexture.mimeType });
    props.onSaveSkin?.(file, name);
    setSkinName("");
  };

  const skins = props.savedCustomMakeHumanSkins ?? [];

  return (
    <div className="avatar-studio-overlay" role="region" aria-label="外观" style={{ position: "fixed", inset: 0, zIndex: 42, pointerEvents: "none" }}>
      <button type="button" onClick={props.onClose} onPointerDown={(event) => event.stopPropagation()} style={{ position: "fixed", top: "calc(12px + env(safe-area-inset-top, 0px))", left: 12, pointerEvents: "auto", padding: "8px 14px", borderRadius: 999, border: "1px solid rgba(255,255,255,.22)", background: "rgba(15,23,42,.92)", color: "#f8fafc", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>← 返回</button>
      <section aria-label="Skin 与 Shape 编辑器" style={{ position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "min(920px,calc(100vw - 28px))", maxHeight: "min(86vh,900px)", overflowY: "auto", padding: 20, borderRadius: 16, border: "1px solid rgba(255,255,255,.16)", background: "rgba(8,15,30,.96)", color: "#f8fafc", pointerEvents: "auto", boxShadow: "0 24px 80px rgba(0,0,0,.45)" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Skin / Shape</h2>
        <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: 12 }}>上传原始贴图与创建 Skin 是两个独立步骤。贴图可以重复用于不同 Skin。</p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14 }}>
          <div style={panelStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Textures · 贴图库</h3>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: busy ? "wait" : "pointer", fontSize: 13, fontWeight: 700 }}>
              {busy ? "正在上传…" : "上传贴图"}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { void uploadTexture(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
            </label>
            <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 12px" }}>PNG / JPG / WEBP，256–8192 px，最大 20 MB。上传不会自动生成 Skin 或穿戴。</p>
            {textures.length === 0 ? <p style={{ color: "#94a3b8", fontSize: 13 }}>贴图库为空。先上传一张皮肤贴图。</p> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(92px,1fr))", gap: 8 }}>
                {textures.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedTextureId(item.id)} aria-pressed={selectedTextureId === item.id} style={{ padding: 5, borderRadius: 9, border: selectedTextureId === item.id ? "2px solid #60a5fa" : "1px solid rgba(255,255,255,.15)", background: selectedTextureId === item.id ? "rgba(37,99,235,.2)" : "rgba(255,255,255,.04)", color: "#e2e8f0", textAlign: "left", cursor: "pointer" }}>
                    {previewUrls[item.id] ? <img src={previewUrls[item.id]} alt={item.name} style={{ display: "block", width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 5 }} /> : null}
                    <span style={{ display: "block", marginTop: 5, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                    <span style={{ display: "block", color: "#94a3b8", fontSize: 10 }}>{item.width}×{item.height}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={panelStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>创建 Skin</h3>
            {selectedTexture ? <>
              {previewUrls[selectedTexture.id] ? <img src={previewUrls[selectedTexture.id]} alt="已选贴图预览" style={{ width: "100%", maxHeight: 190, objectFit: "contain", background: "#0b1220", borderRadius: 8 }} /> : null}
              <p style={{ fontSize: 12, color: "#cbd5e1" }}>已选：{selectedTexture.name}（{selectedTexture.width}×{selectedTexture.height}）</p>
              <label style={{ display: "block", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>Skin 名称</label>
              <input value={skinName} onChange={(event) => setSkinName(event.currentTarget.value)} maxLength={120} placeholder="输入 Skin 名称" style={{ boxSizing: "border-box", width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "#0f172a", color: "white" }} />
              <div style={{ margin: "12px 0", padding: 10, borderRadius: 8, background: "rgba(16,185,129,.1)", color: "#a7f3d0", fontSize: 12 }}>
                UV 检查：将写入 <strong>{MAKEHUMAN_UV_STANDARD}</strong>，与当前 MakeHuman Base Body 采用精确 UV 标准匹配。此检查确认标准声明一致，不会自动修复贴图接缝或重映射 UV。
              </div>
              <button type="button" onClick={createSkin} disabled={!skinName.trim()} style={{ width: "100%", padding: "10px 14px", border: 0, borderRadius: 8, background: skinName.trim() ? "#059669" : "#475569", color: "white", fontWeight: 700, cursor: skinName.trim() ? "pointer" : "not-allowed" }}>保存为 .imskin</button>
            </> : <p style={{ color: "#94a3b8", fontSize: 13 }}>请先从左侧贴图库选择一张贴图。</p>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>My Skins · 已保存的 Skin</h3>
          {skins.length === 0 ? <p style={{ margin: 0, color: "#94a3b8", fontSize: 13 }}>还没有保存的 Skin。保存 .imskin 后会显示在这里。</p> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 8 }}>
              {skins.map((skin) => <div key={skin.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 9, borderRadius: 8, background: "rgba(255,255,255,.05)" }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{skin.name}</div><div style={{ color: "#94a3b8", fontSize: 10 }}>保存的 .imskin 文件</div></div>
                <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                  <button type="button" onClick={() => props.onWearMakeHumanSkin?.(skin.id)} style={{ padding: "6px 9px", border: 0, borderRadius: 6, background: "#2563eb", color: "white", fontSize: 11 }}>Wear</button>
                  <button type="button" onClick={() => props.onExportMakeHumanSkin?.(skin.id)} style={{ padding: "6px 9px", border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", color: "white", fontSize: 11 }}>导出</button>
                </div>
              </div>)}
            </div>
          )}
        </div>
        <div style={{ ...panelStyle, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>Shape</h3>
          <p style={{ margin: 0, color: "#94a3b8", fontSize: 12 }}>Shape 编辑器将在下一阶段接入；本阶段不修改当前身体模型或体型参数。</p>
        </div>
      </section>
    </div>
  );
}
