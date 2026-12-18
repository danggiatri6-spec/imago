import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import type { StudioLightingSettings } from "../social/CameraCapturePanel";
import type { AvatarStyleConfig } from "./avatarStyleConverter";
import type { CustomMakeHumanSkin } from "./customMakehumanSkinStore";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./freeAvatarCatalogue";
import { listSkinTextures, saveSkinTexture, type SkinTextureAsset } from "./skinTextureGalleryStore";
import { MAKEHUMAN_UV_STANDARD } from "./makehumanCatalogue";
import { EYESHADOW_MAKEUP_PRESETS, type DualUvCapabilities, type DualUvZoneKey, type SLDualUvController } from "./slDualUvSystem";

function downloadDualUvTemplate(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}



type DualUvUiParams = {
  opacity: number;
  roughness: number;
  metalness: number;
  pearlIntensity: number;
  shimmerIntensity: number;
  shimmerScale: number;
  shimmerColor: string;
};

const createDefaultDualUvUiParams = (zone: DualUvZoneKey): DualUvUiParams => ({
  opacity: 1,
  roughness: zone === "head" ? 0.34 : 0.45,
  metalness: 0,
  pearlIntensity: 0,
  shimmerIntensity: 0,
  shimmerScale: 260,
  shimmerColor: "#fff3de",
});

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
  dualUvController?: SLDualUvController | null;
  dualUvCapabilities?: DualUvCapabilities | null;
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
  const [selectedDualUvZone, setSelectedDualUvZone] = useState<DualUvZoneKey>("head");
  const [dualUvTemplatePreview, setDualUvTemplatePreview] = useState<{ outline: string; mask: string } | null>(null);
  const [dualUvTemplateLoading, setDualUvTemplateLoading] = useState(false);
  const [dualUvUiParams, setDualUvUiParams] = useState<Record<DualUvZoneKey, DualUvUiParams>>({
    head: createDefaultDualUvUiParams("head"),
    chest: createDefaultDualUvUiParams("chest"),
    pelvis: createDefaultDualUvUiParams("pelvis"),
  });
  const activeDualUvUiParams = dualUvUiParams[selectedDualUvZone];
  useEffect(() => {
    setDualUvUiParams({
      head: createDefaultDualUvUiParams("head"),
      chest: createDefaultDualUvUiParams("chest"),
      pelvis: createDefaultDualUvUiParams("pelvis"),
    });
  }, [props.dualUvController]);

  useEffect(() => {
    let cancelled = false;
    let createdUrls: string[] = [];
    setDualUvTemplatePreview(null);
    if (!props.open || !props.dualUvController || !props.dualUvCapabilities?.zones[selectedDualUvZone]) {
      setDualUvTemplateLoading(false);
      return;
    }
    setDualUvTemplateLoading(true);
    void Promise.all([
      props.dualUvController.exportUvTemplate(selectedDualUvZone, "outline", 1024),
      props.dualUvController.exportUvTemplate(selectedDualUvZone, "mask", 1024),
    ]).then(([outlineBlob, maskBlob]) => {
      if (cancelled) return;
      if (!outlineBlob || !maskBlob) {
        props.onStatusNotice?.("无法生成当前区域 UV 预览；请确认身体模型含有效 UV0。");
        return;
      }
      createdUrls = [URL.createObjectURL(outlineBlob), URL.createObjectURL(maskBlob)];
      setDualUvTemplatePreview({ outline: createdUrls[0], mask: createdUrls[1] });
    }).catch((error: unknown) => {
      if (!cancelled) props.onStatusNotice?.(error instanceof Error ? error.message : "UV 预览生成失败。");
    }).finally(() => {
      if (!cancelled) setDualUvTemplateLoading(false);
    });
    return () => {
      cancelled = true;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [props.open, props.dualUvController, props.dualUvCapabilities, props.onStatusNotice, selectedDualUvZone]);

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
          <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>SLUV 局部贴图 · Local Overlay</h3>
          <p style={{ margin: "0 0 12px", color: "#94a3b8", fontSize: 12 }}>
            在 SLUV 身体材质上叠加透明 PNG；底层 Skin 颜色/纹理保持不变，不替换 Skin，不修改网格或骨骼。
          </p>
          {!props.dualUvCapabilities ? (
            <p style={{ margin: 0, color: "#fbbf24", fontSize: 12 }}>正在等待 SL Bento / RuthMax 身体加载，局部贴图控制暂不可用。</p>
          ) : !props.dualUvCapabilities.supported ? (
            <p style={{ margin: 0, color: "#fbbf24", fontSize: 12 }}>
              {props.dualUvCapabilities.reason ?? "当前身体没有检测到受支持的 SLUV 材质槽。"}
            </p>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 12 }}>
                {([
                  ["head", "头部 / 眉眼"],
                  ["chest", "胸部 / 上身"],
                  ["pelvis", "骨盆 / 下身"],
                ] as Array<[DualUvZoneKey, string]>).map(([zone, label]) => {
                  const supported = props.dualUvCapabilities?.zones[zone] ?? false;
                  return (
                    <button key={zone} type="button" disabled={!supported} onClick={() => setSelectedDualUvZone(zone)}
                      aria-pressed={selectedDualUvZone === zone}
                      style={{ padding: "9px 6px", borderRadius: 8, border: selectedDualUvZone === zone ? "1px solid #60a5fa" : "1px solid rgba(255,255,255,.14)", background: selectedDualUvZone === zone ? "rgba(37,99,235,.2)" : "rgba(255,255,255,.04)", color: supported ? "#f8fafc" : "#64748b", cursor: supported ? "pointer" : "not-allowed", fontSize: 12 }}>
                      {label}<span style={{ display: "block", marginTop: 3, fontSize: 10 }}>{supported ? "已检测" : "未检测到槽位"}</span>
                    </button>
                  );
                })}
              </div>
              {props.dualUvCapabilities.detectedSlots.some((slot) => slot.material === "3tank" || slot.material === "6shorts") && (
                <p style={{ margin: "0 0 12px", color: "#fbbf24", fontSize: 11 }}>
                  当前 Maxine 资源的 3tank / 6shorts 是服装材质，不是裸露身体皮肤；胸部与骨盆局部皮肤层因此保持禁用。
                </p>
              )}
              {props.dualUvCapabilities.zones[selectedDualUvZone] ? (
                <div key={selectedDualUvZone} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12 }}>
                  <div style={{ border: "1px solid rgba(255,255,255,.1)", borderRadius: 9, padding: 12 }}>
                    <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>Creator UV 创作模板</strong>
                    <p style={{ color: "#94a3b8", fontSize: 11, margin: "0 0 9px" }}>从当前身体真实 UV0 和对应材质组生成。预览为 1024×1024；下载文件为 2048×2048 透明 PNG。线稿用于定位，Mask 用于限制绘制范围。</p>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 8, marginBottom: 10 }}>
                      <div>
                        <span style={{ display: "block", color: "#cbd5e1", fontSize: 10, marginBottom: 5 }}>UV 线稿预览</span>
                        <div style={{ aspectRatio: "1", display: "grid", placeItems: "center", overflow: "hidden", borderRadius: 7, border: "1px solid rgba(255,255,255,.12)", background: "#e2e8f0" }}>
                          {dualUvTemplatePreview?.outline ? <img src={dualUvTemplatePreview.outline} alt={selectedDualUvZone + " UV 线稿"} style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={{ color: "#475569", fontSize: 11 }}>{dualUvTemplateLoading ? "正在生成…" : "预览不可用"}</span>}
                        </div>
                      </div>
                      <div>
                        <span style={{ display: "block", color: "#cbd5e1", fontSize: 10, marginBottom: 5 }}>UV 区域 Mask</span>
                        <div style={{ aspectRatio: "1", display: "grid", placeItems: "center", overflow: "hidden", borderRadius: 7, border: "1px solid rgba(255,255,255,.12)", background: "#334155" }}>
                          {dualUvTemplatePreview?.mask ? <img src={dualUvTemplatePreview.mask} alt={selectedDualUvZone + " UV Mask"} style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={{ color: "#e2e8f0", fontSize: 11 }}>{dualUvTemplateLoading ? "正在生成…" : "预览不可用"}</span>}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
                      <button type="button" onClick={async () => {
                        const blob = await props.dualUvController?.exportUvTemplate(selectedDualUvZone, "outline", 2048);
                        if (!blob) { props.onStatusNotice?.("无法生成 UV 线稿：请确认当前身体已加载 UV0。"); return; }
                        downloadDualUvTemplate(blob, `Ruth2v4-${selectedDualUvZone}-UV-template-2048.png`);
                      }} style={{ padding: "8px 10px", borderRadius: 7, border: "1px solid rgba(96,165,250,.5)", background: "rgba(37,99,235,.2)", color: "#dbeafe", fontSize: 11 }}>下载 UV 线稿 PNG</button>
                      <button type="button" onClick={async () => {
                        const blob = await props.dualUvController?.exportUvTemplate(selectedDualUvZone, "mask", 2048);
                        if (!blob) { props.onStatusNotice?.("无法生成 UV Mask：请确认当前身体已加载 UV0。"); return; }
                        downloadDualUvTemplate(blob, `Ruth2v4-${selectedDualUvZone}-UV-mask-2048.png`);
                      }} style={{ padding: "8px 10px", borderRadius: 7, border: "1px solid rgba(16,185,129,.5)", background: "rgba(5,150,105,.16)", color: "#a7f3d0", fontSize: 11 }}>下载 UV 区域 Mask</button>
                    </div>
                    <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>透明 PNG 叠加贴图</strong>
                    <label style={{ display: "inline-flex", padding: "8px 11px", borderRadius: 7, background: "#2563eb", color: "white", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      上传 PNG
                      <input type="file" accept="image/png,.png" style={{ display: "none" }} onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (!file) return;
                        if (file.type !== "image/png" && !(file.type === "" && file.name.toLowerCase().endsWith(".png"))) {
                          props.onStatusNotice?.("局部叠加层只接受 PNG 文件，以保留透明通道。");
                          return;
                        }
                        props.dualUvController?.setTexture(selectedDualUvZone, "overlay", file);
                        props.onStatusNotice?.("已载入局部 PNG；如果没有显示，请检查该身体区域的材质槽与 UV 投影。");
                      }} />
                    </label>
                    <button type="button" onClick={() => props.dualUvController?.setTexture(selectedDualUvZone, "overlay", null)}
                      style={{ marginLeft: 8, padding: "8px 10px", borderRadius: 7, border: "1px solid rgba(255,255,255,.18)", background: "transparent", color: "#e2e8f0", fontSize: 12 }}>清除叠加层</button>
                    <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 0" }}>透明区域保留原皮肤；不透明区域显示 PNG 颜色。</p>
                    <strong style={{ display: "block", fontSize: 12, margin: "14px 0 8px" }}>Shimmer Mask（可选）</strong>
                    <label style={{ display: "inline-flex", padding: "7px 10px", borderRadius: 7, background: "#475569", color: "white", fontSize: 11, cursor: "pointer" }}>
                      上传黑白 Mask
                      <input type="file" accept="image/png,.png" style={{ display: "none" }} onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (!file) return;
                        if (file.type !== "image/png" && !file.name.toLowerCase().endsWith(".png")) {
                          props.onStatusNotice?.("Shimmer Mask 只接受 PNG 文件。");
                          return;
                        }
                        props.dualUvController?.setTexture(selectedDualUvZone, "shimmer", file);
                      }} />
                    </label>
                    <button type="button" onClick={() => props.dualUvController?.setTexture(selectedDualUvZone, "shimmer", null)}
                      style={{ marginLeft: 8, padding: "7px 9px", borderRadius: 7, border: "1px solid rgba(255,255,255,.18)", background: "transparent", color: "#e2e8f0", fontSize: 11 }}>清除 Mask</button>
                    <p style={{ color: "#94a3b8", fontSize: 10, margin: "7px 0 0" }}>Mask 灰度控制闪点强度；白色更明显，黑色不闪。</p>
                  </div>
                  <div style={{ border: "1px solid rgba(255,255,255,.1)", borderRadius: 9, padding: 12 }}>
                    <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>材质效果</strong>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                      {EYESHADOW_MAKEUP_PRESETS.map((preset) => (
                        <button key={preset.id} type="button" onClick={() => { props.dualUvController?.applyPreset(selectedDualUvZone, preset.id); setDualUvUiParams((current) => ({ ...current, [selectedDualUvZone]: { ...current[selectedDualUvZone], roughness: preset.params.roughness, metalness: preset.params.metalness, pearlIntensity: preset.params.pearlIntensity, shimmerIntensity: preset.params.shimmerIntensity, shimmerScale: preset.params.shimmerScale, shimmerColor: String(preset.params.shimmerColor) } })); }}
                          style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid rgba(255,255,255,.16)", background: "rgba(255,255,255,.06)", color: "#e2e8f0", fontSize: 10 }}>{preset.label}</button>
                      ))}
                    </div>
                    {([
                      ["透明度", "opacity", 0, 1, 0.01],
                      ["粗糙度", "roughness", 0.04, 1, 0.01],
                      ["金属度", "metalness", 0, 0.45, 0.01],
                      ["珠光强度", "pearlIntensity", 0, 1, 0.01],
                      ["细闪强度", "shimmerIntensity", 0, 1.5, 0.01],
                      ["细闪密度", "shimmerScale", 40, 600, 1],
                    ] as Array<[string, "opacity" | "roughness" | "metalness" | "pearlIntensity" | "shimmerIntensity" | "shimmerScale", number, number, number]>).map(([label, key, min, max, step]) => (
                      <label key={key} style={{ display: "grid", gridTemplateColumns: "76px 1fr 42px", alignItems: "center", gap: 8, margin: "9px 0", fontSize: 11, color: "#cbd5e1" }}>
                        <span>{label}</span>
                        <input type="range" min={min} max={max} step={step} value={activeDualUvUiParams[key]}
                          onChange={(event) => { const next = Number(event.currentTarget.value); setDualUvUiParams((current) => ({ ...current, [selectedDualUvZone]: { ...current[selectedDualUvZone], [key]: next } })); props.dualUvController?.setParams(selectedDualUvZone, { [key]: next }); }} />
                        <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{activeDualUvUiParams[key]}</span>
                      </label>
                    ))}
                    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10, fontSize: 11, color: "#cbd5e1" }}>
                      Shimmer 颜色
                      <input type="color" value={activeDualUvUiParams.shimmerColor} onChange={(event) => { const shimmerColor = event.currentTarget.value; setDualUvUiParams((current) => ({ ...current, [selectedDualUvZone]: { ...current[selectedDualUvZone], shimmerColor } })); props.dualUvController?.setParams(selectedDualUvZone, { shimmerColor }); }} />
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 11, color: "#cbd5e1" }}>
                      <input type="checkbox" onChange={(event) => props.dualUvController?.setParams(selectedDualUvZone, { debugZone: event.currentTarget.checked })} />
                      显示 UV 投影调试色
                    </label>
                  </div>
                </div>
              ) : <p style={{ color: "#94a3b8", fontSize: 12 }}>当前素体未检测到此区域的精确材质槽，已禁用编辑，避免误贴到其他身体部位。</p>}
              <details style={{ marginTop: 12, color: "#94a3b8", fontSize: 11 }}>
                <summary style={{ cursor: "pointer" }}>检测到的 Mesh / Material 槽</summary>
                <ul style={{ margin: "8px 0", paddingLeft: 20 }}>
                  {props.dualUvCapabilities.detectedSlots.map((slot, index) => (
                    <li key={index}>{slot.mesh} → {slot.material}：{slot.assignedZone ?? "未映射"}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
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
