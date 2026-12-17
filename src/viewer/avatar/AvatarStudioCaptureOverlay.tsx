import { useEffect, useState } from "react";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import { STUDIO_LIGHTING_PRESETS, type StudioLightingPresetId, type StudioLightingSettings } from "../social/CameraCapturePanel";
import {
  AVATAR_STYLE_SPECS,
  SKIN_TONE_HEX,
  type AvatarRenderStyleId,
  type AvatarSkinToneId,
  type AvatarStyleConfig,
} from "./avatarStyleConverter";
import { RUTH_MAX_PRESETS } from "./ruthMaxAvatarLoader";
import { getMakeHumanEntryById } from "./makehumanLoader";
import type { CustomMakeHumanSkin } from "./customMakehumanSkinStore";
import {
  AVATAR_ACCESSORIES,
  FREE_VRM_AVATARS,
  OUTFIT_THEMES,
  type AvatarAccessoryId,
  type OutfitThemeId,
  type VrmNativeWearableMesh,
} from "./freeAvatarCatalogue";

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
  requestedTab?: AvatarStudioTabId;
  requestedTabNonce?: number;
}

const STUDIO_TABS: Array<{ id: AvatarStudioTabId; label: string }> = [
  { id: "style", label: "画风" },
  { id: "outfit", label: "服装" },
  { id: "accessory", label: "配饰" },
  { id: "expression", label: "表情" },
];

const EXPRESSION_CHIPS: Array<{ id: AvatarExpressionPreset; label: string }> = [
  { id: "neutral", label: "😐 自然" },
  { id: "happy", label: "😊 开心" },
  { id: "relaxed", label: "😌 放松" },
  { id: "surprised", label: "😮 惊讶" },
  { id: "angry", label: "😤 傲娇" },
  { id: "sad", label: "🥺 委屈" },
];

const GESTURE_CHIPS: Array<{ id: AvatarGesturePreset; label: string }> = [
  { id: "idle", label: "🧍 站姿" },
  { id: "wave", label: "👋 招手" },
  { id: "cheer", label: "🙌 欢呼" },
  { id: "dance", label: "💃 舞蹈" },
  { id: "shy", label: "🙈 害羞" },
  { id: "bow", label: "🙇 鞠躬" },
];

/**
 * Immersive Douyin/Camera-Capture-Style Avatar Dressing & Styling Overlay:
 * - Hides joystick & regular HUD so the 3D avatar stays front and center
 * - Top-left: ← 返回 3D
 * - Right vertical translucent rail: 镜子 / 补光 / 复位 / 专家模式
 * - Bottom horizontal option strip + 4-mode switcher (画风 | 服装 | 配饰 | 表情) + 完成装扮
 */
export function AvatarStudioCaptureOverlay({
  open,
  onClose,
  avatarStyle,
  onChangeAvatarStyle,
  activeOutfitTheme,
  equippedMakehumanIds,
  bodyShape,
  onChangeOutfitTheme,
  baseOutfitEquipped,
  onToggleBaseOutfit,
  equippedAccessories,
  onToggleAccessory,
  nativeWearables,
  hiddenVrmMeshIds,
  onToggleNativeWearable,
  onUnequipAll,
  expression,
  onChangeExpression,
  gesture,
  onChangeGesture,
  activeVrmUrl,
  onSelectVrmUrl,
  mirrorMode,
  onToggleMirror,
  studioLighting,
  onChangeStudioLighting,
  onStatusNotice,
  onUploadMakeHumanSkin,
  onExportMakeHumanSkin,
  onImportMakeHumanSkin,
  savedCustomMakeHumanSkins = [],
  onWearMakeHumanSkin,
  requestedTab,
  requestedTabNonce,
}: AvatarStudioCaptureOverlayProps) {
  const [activeTab, setActiveTab] = useState<AvatarStudioTabId>(requestedTab ?? "outfit");

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab, requestedTabNonce]);
  const [expertOpen, setExpertOpen] = useState(false);

  if (!open) return null;

  const lightingActive = studioLighting.preset !== "off";

  const equippedMakehuman = equippedMakehumanIds
    .map((id) => getMakeHumanEntryById(id))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  const makeHumanGroups = [
    { label: "Skin / 皮肤", items: equippedMakehuman.filter((entry) => entry.category === "skins") },
    { label: "Hair / 头发", items: equippedMakehuman.filter((entry) => entry.category === "hair") },
    { label: "Clothes / 衣服", items: equippedMakehuman.filter((entry) => entry.category === "clothes" && !/shoe|boot|sandal/i.test(entry.id + " " + entry.name)) },
    { label: "Shoes / 鞋", items: equippedMakehuman.filter((entry) => entry.category === "clothes" && /shoe|boot|sandal/i.test(entry.id + " " + entry.name)) },
    { label: "Eyes / 眼部", items: equippedMakehuman.filter((entry) => entry.category === "eyes") },
  ];
  const wornAccessories = AVATAR_ACCESSORIES.filter((item) => equippedAccessories.includes(item.id));

  const handleCycleLighting = () => {
    const order = Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPresetId[];
    const idx = order.indexOf(studioLighting.preset);
    const nextId = order[(idx + 1) % order.length] ?? order[0];
    const found = STUDIO_LIGHTING_PRESETS[nextId];
    if (found) {
      onChangeStudioLighting({ ...found.settings });
      onStatusNotice?.(`💡 装扮补光：${found.label}`);
    }
  };

  return (
    <div
      className="avatar-studio-overlay"
      role="region"
      aria-label="装扮形象模式"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 42,
        pointerEvents: "none",
      }}
    >
      {/* Top-Left Return Pill (Unified with Camera & Chat Modes) */}
      <button
        type="button"
        onClick={onClose}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          top: "calc(12px + env(safe-area-inset-top, 0px))",
          left: 12,
          pointerEvents: "auto",
          padding: "8px 14px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.22)",
          background: "rgba(15, 23, 42, 0.72)",
          color: "#f8fafc",
          fontSize: 13,
          fontWeight: 700,
          backdropFilter: "blur(10px)",
          cursor: "pointer",
        }}
      >
        ← 返回
      </button>

      {activeTab === "outfit" && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: 12,
            top: 58,
            width: "min(270px, calc(100vw - 96px))",
            maxHeight: "42vh",
            overflowY: "auto",
            padding: 12,
            borderRadius: 14,
            background: "rgba(15, 23, 42, 0.86)",
            border: "1px solid rgba(255,255,255,0.18)",
            color: "#f8fafc",
            backdropFilter: "blur(12px)",
            pointerEvents: "auto",
            fontSize: 11,
          }}
        >
          <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>My Outfit（我的装扮）</strong>
          <div style={{ display: "grid", gridTemplateColumns: "74px 1fr", gap: "5px 8px" }}>
            <span style={{ color: "#94a3b8" }}>Shape / 体型</span>
            <span>身高 {(bodyShape.heightScale * 100).toFixed(0)}% · 体宽 {(bodyShape.widthScale * 100).toFixed(0)}%</span>
            <span style={{ color: "#94a3b8" }}>Skin / 肤色</span>
            <span>{SKIN_TONE_HEX[avatarStyle.skinTone]?.label ?? avatarStyle.skinTone}</span>
            <span style={{ color: "#94a3b8" }}>Texture / 贴图</span>
            <span>{equippedMakehuman.find((entry) => entry.category === "skins")?.diffusePath?.split("/").pop() ?? "当前肤色程序贴图"}</span>
            <span style={{ color: "#94a3b8" }}>Style / 画风</span>
            <span>{AVATAR_STYLE_SPECS[avatarStyle.style].label}</span>
            <span style={{ color: "#94a3b8" }}>Base Outfit</span>
            <span>{baseOutfitEquipped ? "已穿戴" : "未穿戴"}</span>
            <span style={{ color: "#94a3b8" }}>配色</span>
            <span>{OUTFIT_THEMES.find((item) => item.id === activeOutfitTheme)?.label ?? "原始"}</span>
            <span style={{ color: "#94a3b8" }}>配饰</span>
            <span>{wornAccessories.map((item) => item.label).join("、") || "无"}</span>
            <span style={{ color: "#94a3b8" }}>VRM 部件</span>
            <span>{nativeWearables.filter((mesh) => !hiddenVrmMeshIds.includes(mesh.id)).map((mesh) => mesh.name).join("、") || "无"}</span>
          </div>
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.14)" }}>
            <strong style={{ display: "block", marginBottom: 6 }}>MakeHuman Skin / 皮肤贴图</strong>
            <label style={{ display: "inline-flex", alignItems: "center", padding: "7px 10px", borderRadius: 8, background: "rgba(37,99,235,0.82)", color: "#fff", cursor: "pointer", fontSize: 11 }}>
              上传已制作的皮肤贴图
              <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" style={{ display: "none" }} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onUploadMakeHumanSkin?.(file); event.currentTarget.value = ""; }} />
            </label>
            <div style={{ color: "#94a3b8", marginTop: 5, lineHeight: 1.4 }}>导入后自动生成 .imskin 穿戴资产；贴图原样保留。当前 Imago 身体预设共用 Base UV，其他 UV 布局会被拒绝。</div>
            <label style={{ display: "inline-flex", alignItems: "center", marginTop: 7, marginLeft: 6, padding: "7px 10px", borderRadius: 8, background: "rgba(71,85,105,0.9)", color: "#fff", cursor: "pointer", fontSize: 11 }}>
              导入 .imskin
              <input type="file" accept=".imskin,application/vnd.imago.skin+zip" style={{ display: "none" }} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onImportMakeHumanSkin?.(file); event.currentTarget.value = ""; }} />
            </label>
            {savedCustomMakeHumanSkins.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                <strong style={{ display: "block", marginBottom: 6 }}>我的 Skin / My Skins</strong>
                {savedCustomMakeHumanSkins.map((skin) => {
                  const worn = equippedMakehumanIds.includes(skin.id);
                  return (
                    <div key={skin.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 5 }}>
                      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#e2e8f0", fontSize: 11 }}>{skin.name}</span>
                      <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                        <button type="button" disabled={worn} onClick={() => onWearMakeHumanSkin?.(skin.id)} style={{ padding: "5px 8px", borderRadius: 7, border: "1px solid rgba(148,163,184,0.35)", background: worn ? "rgba(22,101,52,0.55)" : "rgba(30,41,59,0.9)", color: "#f8fafc", cursor: worn ? "default" : "pointer", fontSize: 10 }}>
                          {worn ? "已穿戴" : "Wear"}
                        </button>
                        <button type="button" onClick={() => onExportMakeHumanSkin?.(skin.id)} style={{ padding: "5px 8px", borderRadius: 7, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(30,41,59,0.9)", color: "#f8fafc", cursor: "pointer", fontSize: 10 }}>
                          Export
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {equippedMakehuman.find((entry) => entry.category === "skins" && entry.id.startsWith("mh-custom-skin-")) && (
              <button
                type="button"
                onClick={() => {
                  const skin = equippedMakehuman.find((entry) => entry.category === "skins" && entry.id.startsWith("mh-custom-skin-"));
                  if (skin) onExportMakeHumanSkin?.(skin.id);
                }}
                style={{ marginTop: 7, padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(30,41,59,0.9)", color: "#f8fafc", cursor: "pointer", fontSize: 11 }}
              >
                导出当前 Skin（.imskin）
              </button>
            )}
          </div>
          {makeHumanGroups.filter((group) => group.items.length > 0).map((group) => (
            <div key={group.label} style={{ marginTop: 8 }}>
              <span style={{ color: "#94a3b8" }}>{group.label}：</span>
              <span>{group.items.map((item) => item.name).join("、")}</span>
            </div>
          ))}
          {equippedMakehuman.length === 0 && wornAccessories.length === 0 && !baseOutfitEquipped && (
            <div style={{ marginTop: 8, color: "#94a3b8" }}>当前没有穿戴额外的 MakeHuman 服装或配饰。</div>
          )}
        </div>
      )}

      {/* Right Vertical Translucent Tool Rail */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          right: 12,
          top: "50%",
          transform: "translateY(-58%)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          pointerEvents: "auto",
        }}
      >
        {[
          {
            icon: "🪞",
            label: mirrorMode === "off" ? "开镜子" : "镜子中",
            active: mirrorMode !== "off",
            onClick: onToggleMirror,
          },
          {
            icon: "💡",
            label: lightingActive ? "补光开" : "补光",
            active: lightingActive,
            onClick: handleCycleLighting,
          },
          {
            icon: "🎭",
            label: "复位",
            active: false,
            onClick: () => {
              onChangeExpression("neutral");
              onChangeGesture("idle");
              onStatusNotice?.("🎭 已复位角色表情与站姿");
            },
          },
          {
            icon: "⚙️",
            label: "专家",
            active: expertOpen,
            onClick: () => setExpertOpen((v) => !v),
          },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              width: 52,
              height: 52,
              borderRadius: 16,
              border: item.active
                ? "1px solid rgba(56, 189, 248, 0.8)"
                : "1px solid rgba(255, 255, 255, 0.18)",
              background: item.active
                ? "rgba(2, 132, 199, 0.72)"
                : "rgba(15, 23, 42, 0.58)",
              color: "#f8fafc",
              backdropFilter: "blur(10px)",
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 18, lineHeight: 1 }}>{item.icon}</span>
            <span style={{ fontSize: 10, fontWeight: 600 }}>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Collapsible Expert Mode Drawer (Skin Tone, VRM Model, Native Meshes) */}
      {expertOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            right: 74,
            top: "50%",
            transform: "translateY(-58%)",
            width: 248,
            maxHeight: "62vh",
            overflowY: "auto",
            padding: 12,
            borderRadius: 16,
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(148, 163, 184, 0.3)",
            color: "#f8fafc",
            backdropFilter: "blur(14px)",
            pointerEvents: "auto",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ fontSize: 12 }}>⚙️ 形象专家微调</strong>
            <button
              type="button"
              onClick={() => setExpertOpen(false)}
              style={{
                border: "none",
                background: "rgba(148,163,184,0.2)",
                color: "#f8fafc",
                borderRadius: 999,
                width: 22,
                height: 22,
                cursor: "pointer",
              }}
            >
              ×
            </button>
          </div>

          <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>肤色微调</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {(Object.keys(SKIN_TONE_HEX) as AvatarSkinToneId[]).map((tid) => (
              <button
                key={tid}
                type="button"
                onClick={() => onChangeAvatarStyle({ ...avatarStyle, skinTone: tid })}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  background: SKIN_TONE_HEX[tid].hex,
                  border:
                    avatarStyle.skinTone === tid
                      ? "2px solid #38bdf8"
                      : "1px solid rgba(255,255,255,0.3)",
                  cursor: "pointer",
                }}
                title={SKIN_TONE_HEX[tid].label}
              />
            ))}
          </div>

          <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>切换基础模型（默认 RuthAndRoth/Max）</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
            {RUTH_MAX_PRESETS.map((preset) => {
              const isSelected = activeVrmUrl === preset.uri || (!activeVrmUrl && preset.id === "max");
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectVrmUrl(preset.uri, preset.name)}
                  style={{
                    textAlign: "left",
                    padding: "6px 8px",
                    borderRadius: 8,
                    border: isSelected ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: isSelected ? "rgba(2, 132, 199, 0.45)" : "rgba(30, 41, 59, 0.75)",
                    color: "#f8fafc",
                    fontSize: 11,
                    cursor: "pointer",
                  }}
                >
                  {preset.labelZh}
                </button>
              );
            })}
            {FREE_VRM_AVATARS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectVrmUrl(preset.url, preset.name)}
                style={{
                  textAlign: "left",
                  padding: "6px 8px",
                  borderRadius: 8,
                  border:
                    activeVrmUrl === preset.url
                      ? "1px solid #38bdf8"
                      : "1px solid rgba(148,163,184,0.25)",
                  background:
                    activeVrmUrl === preset.url
                      ? "rgba(2, 132, 199, 0.45)"
                      : "rgba(30, 41, 59, 0.75)",
                  color: "#f8fafc",
                  fontSize: 11,
                  cursor: "pointer",
                }}
              >
                {preset.labelZh}
              </button>
            ))}
          </div>

          {nativeWearables.length > 0 && (
            <>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>VRM 原生部件显隐</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 10 }}>
                {nativeWearables.slice(0, 8).map((mesh) => {
                  const hidden = hiddenVrmMeshIds.includes(mesh.id);
                  return (
                    <button
                      key={mesh.id}
                      type="button"
                      onClick={() => onToggleNativeWearable(mesh.id)}
                      style={{
                        padding: "4px 7px",
                        borderRadius: 8,
                        fontSize: 10,
                        border: "1px solid rgba(148,163,184,0.3)",
                        background: hidden ? "rgba(15,23,42,0.7)" : "rgba(15,118,110,0.65)",
                        color: hidden ? "#94a3b8" : "#f8fafc",
                        cursor: "pointer",
                      }}
                    >
                      {hidden ? "隐藏 " : "显示 "}
                      {mesh.name}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onUnequipAll}
            style={{
              width: "100%",
              padding: "6px 8px",
              borderRadius: 8,
              border: "1px solid rgba(248,113,113,0.45)",
              background: "rgba(127,29,29,0.5)",
              color: "#fecaca",
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            🧹 一键卸下全部配饰
          </button>
        </div>
      )}

      {/* Bottom Action Tray + Horizontal Mode Strip (Matches Camera Capture Layout) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          padding: "10px 12px calc(14px + env(safe-area-inset-bottom, 0px))",
          background: "linear-gradient(180deg, rgba(2,6,23,0) 0%, rgba(2,6,23,0.78) 28%, rgba(2,6,23,0.92) 100%)",
          pointerEvents: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {/* Scrollable Quick Option Strip for Active Tab */}
        <div
          style={{
            display: "flex",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 2,
            scrollbarWidth: "none",
          }}
        >
          {activeTab === "style" && (
            <>
              {(["realistic", "semi-realistic", "comic"] as AvatarRenderStyleId[]).map((sid) => {
                const spec = AVATAR_STYLE_SPECS[sid];
                const active = avatarStyle.style === sid;
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => onChangeAvatarStyle({ ...avatarStyle, style: sid })}
                    style={{
                      flex: "0 0 auto",
                      padding: "8px 14px",
                      borderRadius: 999,
                      border: active ? "1px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)",
                      background: active ? "rgba(2,132,199,0.75)" : "rgba(15,23,42,0.72)",
                      color: "#f8fafc",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {spec.label}
                  </button>
                );
              })}
              {(Object.keys(SKIN_TONE_HEX) as AvatarSkinToneId[]).map((tid) => {
                const active = avatarStyle.skinTone === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => onChangeAvatarStyle({ ...avatarStyle, skinTone: tid })}
                    style={{
                      flex: "0 0 auto",
                      padding: "7px 12px",
                      borderRadius: 999,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)",
                      background: active ? "rgba(2,132,199,0.55)" : "rgba(15,23,42,0.72)",
                      color: "#f8fafc",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 999,
                        background: SKIN_TONE_HEX[tid].hex,
                        border: "1px solid rgba(255,255,255,0.45)",
                      }}
                    />
                    {SKIN_TONE_HEX[tid].label}
                  </button>
                );
              })}
            </>
          )}

          {activeTab === "outfit" && (
            <>
              <button
                type="button"
                onClick={onToggleBaseOutfit}
                style={{
                  flex: "0 0 auto",
                  padding: "8px 12px",
                  borderRadius: 999,
                  border: baseOutfitEquipped ? "1px solid #34d399" : "1px solid rgba(255,255,255,0.2)",
                  background: baseOutfitEquipped ? "rgba(15,118,110,0.72)" : "rgba(15,23,42,0.72)",
                  color: "#f8fafc",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {baseOutfitEquipped ? "✓ 基础服装" : "○ 基础服装"}
              </button>
              {OUTFIT_THEMES.map((theme) => {
                const active = activeOutfitTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onChangeOutfitTheme(theme.id)}
                    style={{
                      flex: "0 0 auto",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 12px",
                      borderRadius: 999,
                      border: active ? "1px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)",
                      background: active ? "rgba(2,132,199,0.75)" : "rgba(15,23,42,0.72)",
                      color: "#f8fafc",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 999,
                        background: theme.primaryColor,
                        border: `2px solid ${theme.accentColor}`,
                      }}
                    />
                    {theme.label}
                  </button>
                );
              })}
            </>
          )}

          {activeTab === "accessory" &&
            AVATAR_ACCESSORIES.map((acc) => {
              const equipped = equippedAccessories.includes(acc.id);
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => onToggleAccessory(acc.id)}
                  style={{
                    flex: "0 0 auto",
                    padding: "8px 12px",
                    borderRadius: 999,
                    border: equipped ? "1px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)",
                    background: equipped ? "rgba(2,132,199,0.75)" : "rgba(15,23,42,0.72)",
                    color: "#f8fafc",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {equipped ? "✓ " : "+ "}
                  {acc.label}
                </button>
              );
            })}

          {activeTab === "expression" && (
            <>
              {EXPRESSION_CHIPS.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => onChangeExpression(ex.id)}
                  style={{
                    flex: "0 0 auto",
                    padding: "8px 12px",
                    borderRadius: 999,
                    border: expression === ex.id ? "1px solid #38bdf8" : "1px solid rgba(255,255,255,0.2)",
                    background: expression === ex.id ? "rgba(2,132,199,0.75)" : "rgba(15,23,42,0.72)",
                    color: "#f8fafc",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {ex.label}
                </button>
              ))}
              {GESTURE_CHIPS.map((gs) => (
                <button
                  key={gs.id}
                  type="button"
                  onClick={() => onChangeGesture(gs.id)}
                  style={{
                    flex: "0 0 auto",
                    padding: "8px 12px",
                    borderRadius: 999,
                    border: gesture === gs.id ? "1px solid #a855f7" : "1px solid rgba(255,255,255,0.2)",
                    background: gesture === gs.id ? "rgba(126,34,206,0.75)" : "rgba(15,23,42,0.72)",
                    color: "#f8fafc",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {gs.label}
                </button>
              ))}
            </>
          )}
        </div>

        {/* Center Primary Action + Mode Switcher Bar (Douyin-style) */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
          {STUDIO_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: active ? "#ffffff" : "rgba(226, 232, 240, 0.65)",
                  fontSize: active ? 15 : 13,
                  fontWeight: active ? 700 : 500,
                  borderBottom: active ? "2px solid #38bdf8" : "2px solid transparent",
                  paddingBottom: 4,
                  cursor: "pointer",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "10px 28px",
              borderRadius: 999,
              border: "none",
              background: "linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 700,
              boxShadow: "0 6px 20px rgba(37, 99, 235, 0.45)",
              cursor: "pointer",
            }}
          >
            ✓ 完成装扮
          </button>
        </div>
      </div>
    </div>
  );
}
