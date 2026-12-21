import { t } from "../../i18n";
import { useRef, useState } from "react";
import type {
  AssetLoadState,
  AvatarExpressionPreset,
  AvatarGesturePreset,
  VrmMetaSummary,
} from "../../types";
import {
  AVATAR_ACCESSORIES,
  type AvatarAccessoryId,
  FREE_VRM_AVATARS,
  getWearableSpec,
  OUTFIT_THEMES,
  type OutfitThemeId,
  type VrmNativeWearableMesh,
} from "./freeAvatarCatalogue";
import { validateVrmaFile, validateVrmFile } from "./vrmUtils";
import { RUTH_MAX_PRESETS } from "./ruthMaxAvatarLoader";

export interface AvatarPanelProps {
  open: boolean;
  onClose: () => void;
  activeVrmUrl: string | null;
  vrmMeta: VrmMetaSummary | null;
  vrmLoadState: AssetLoadState;
  vrmError: string | null;
  hasCustomVrm: boolean;
  vrmaClipName: string | null;
  vrmaLoadState: AssetLoadState;
  vrmaError: string | null;
  hasVrma: boolean;
  vrmaPlaying: boolean;
  outfitTheme: OutfitThemeId;
  baseOutfitEquipped: boolean;
  accessories: AvatarAccessoryId[];
  nativeWearables: VrmNativeWearableMesh[];
  hiddenVrmMeshIds: string[];
  expression: AvatarExpressionPreset;
  gesture: AvatarGesturePreset;
  onSelectLocalFile: (file: File) => void;
  onSelectUrl: (url: string) => void;
  onResetAvatar: () => void;
  onSelectLocalVrma: (file: File) => void;
  onSelectVrmaUrl: (url: string) => void;
  onToggleVrmaPlaying: () => void;
  onClearVrma: () => void;
  onChangeOutfitTheme: (next: OutfitThemeId) => void;
  onToggleBaseOutfit: () => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  onToggleNativeWearable: (meshId: string) => void;
  onUnequipAll: () => void;
  onChangeExpression: (next: AvatarExpressionPreset) => void;
  onChangeGesture: (next: AvatarGesturePreset) => void;
}

const EXPRESSIONS: Array<{ id: AvatarExpressionPreset; label: string }> = [
  { id: "neutral", label: "Neutral" },
  { id: "happy", label: "Happy" },
  { id: "relaxed", label: "Relaxed" },
  { id: "surprised", label: "Surprised" },
  { id: "sad", label: "Sad" },
  { id: "angry", label: "Angry" },
];

const GESTURES: Array<{ id: AvatarGesturePreset; label: string }> = [
  { id: "idle", label: "待机 Idle" },
  { id: "wave", label: "挥手 Wave" },
  { id: "bow", label: "鞠躬 Bow" },
  { id: "cheer", label: "欢呼 Cheer" },
  { id: "dance", label: "热舞 Dance" },
  { id: "crouch", label: "蹲伏 Crouch" },
  { id: "hover", label: "悬停 Hover" },
  { id: "shy", label: "害羞 Shy" },
  { id: "laugh", label: "大笑 Laugh" },
  { id: "shock", label: "震惊 Shock" },
  { id: "pout", label: "傲娇 Pout" },
];

export function AvatarPanel({
  open,
  onClose,
  activeVrmUrl,
  vrmMeta,
  vrmLoadState,
  vrmError,
  hasCustomVrm,
  vrmaClipName,
  vrmaLoadState,
  vrmaError,
  hasVrma,
  vrmaPlaying,
  outfitTheme,
  baseOutfitEquipped,
  accessories,
  nativeWearables,
  hiddenVrmMeshIds,
  expression,
  gesture,
  onSelectLocalFile,
  onSelectUrl,
  onResetAvatar,
  onSelectLocalVrma,
  onSelectVrmaUrl,
  onToggleVrmaPlaying,
  onClearVrma,
  onChangeOutfitTheme,
  onToggleBaseOutfit,
  onToggleAccessory,
  onToggleNativeWearable,
  onUnequipAll,
  onChangeExpression,
  onChangeGesture,
}: AvatarPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const vrmaInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [vrmaUrlInput, setVrmaUrlInput] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [localVrmaError, setLocalVrmaError] = useState<string | null>(null);

  if (!open) return null;

  const clothingItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "clothing");
  const accessoryItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "accessory");
  const propItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "prop");

  const hasAnyWorn =
    accessories.length > 0 ||
    outfitTheme !== "original" ||
    (!hasCustomVrm && baseOutfitEquipped) ||
    (hasCustomVrm && nativeWearables.some((m) => !hiddenVrmMeshIds.includes(m.id)));

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const validation = validateVrmFile(file.name, file.size);
    if (!validation.valid) {
      setLocalError(validation.error ?? t("Invalid VRM file."));
      return;
    }
    setLocalError(null);
    onSelectLocalFile(file);
  };

  const handleLoadUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setLocalError("Enter a valid .vrm URL.");
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setLocalError("VRM URL must use http:// or https://.");
        return;
      }
    } catch {
      setLocalError("Invalid URL format.");
      return;
    }
    setLocalError(null);
    onSelectUrl(trimmed);
  };

  const handleVrmaFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const validation = validateVrmaFile(file.name, file.size);
    if (!validation.valid) {
      setLocalVrmaError(validation.error ?? t("Invalid VRMA file."));
      return;
    }
    setLocalVrmaError(null);
    onSelectLocalVrma(file);
  };

  const handleLoadVrmaUrl = () => {
    const trimmed = vrmaUrlInput.trim();
    if (!trimmed) {
      setLocalVrmaError("Enter a valid .vrma URL.");
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setLocalVrmaError("VRMA URL must use http:// or https://.");
        return;
      }
    } catch {
      setLocalVrmaError("Invalid URL format.");
      return;
    }
    setLocalVrmaError(null);
    onSelectVrmaUrl(trimmed);
  };

  return (
    <aside className="avatar-panel" aria-label="VRM Avatar and Wardrobe controls">
      <div className="avatar-panel-header">
        <strong>{t("VRM 形象与服装道具")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close avatar panel")}>
          ×
        </button>
      </div>

      {/* Currently Worn Bar with one-click Unequip */}
      <div className="avatar-panel-section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <p className="avatar-panel-label" style={{ margin: 0 }}>
            当前已穿戴 ({accessories.length + (!hasCustomVrm && baseOutfitEquipped ? 1 : 0)})
          </p>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "2px 8px" }}
            disabled={!hasAnyWorn}
            onClick={onUnequipAll}
          >
            一键卸下全部
          </button>
        </div>

        <div className="avatar-chip-row">
          {!hasCustomVrm && baseOutfitEquipped && (
            <button
              type="button"
              className="filter active"
              style={{ fontSize: 11 }}
              onClick={onToggleBaseOutfit}
              title="点击卸下基础外衣"
            >
              基础外衣 ×
            </button>
          )}
          {outfitTheme !== "original" && (
            <button
              type="button"
              className="filter active"
              style={{ fontSize: 11 }}
              onClick={() => onChangeOutfitTheme("original")}
              title="点击卸下服装染色"
            >
              配色染色 ×
            </button>
          )}
          {accessories.map((accId) => {
            const spec = getWearableSpec(accId);
            return (
              <button
                key={accId}
                type="button"
                className="filter active"
                style={{ fontSize: 11 }}
                onClick={() => onToggleAccessory(accId)}
                title={t("点击卸下该穿戴件")}
              >
                {spec?.label ?? accId} ×
              </button>
            );
          })}
          {accessories.length === 0 && (hasCustomVrm || !baseOutfitEquipped) && outfitTheme === "original" && (
            <span className="muted" style={{ fontSize: 11 }}>
              {t("未穿戴附加服装或道具（点击下方穿戴）")}
            </span>
          )}
        </div>
      </div>

      {/* 0. Built-in Default Avatar: GitHub RuthAndRoth/Max (SL Bento, CC-BY-4.0) */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">默认内置 Avatar · GitHub RuthAndRoth/Max (SL Bento)</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {RUTH_MAX_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={
                activeVrmUrl === preset.uri || (!activeVrmUrl && preset.id === "max")
                  ? "filter active"
                  : "filter"
              }
              style={{ textAlign: "left", display: "flex", justifyContent: "space-between", fontSize: 12 }}
              onClick={() => {
                setLocalError(null);
                onSelectUrl(preset.uri);
              }}
              title={preset.description}
            >
              <span>{preset.labelZh}</span>
              <span style={{ opacity: 0.7 }}>{preset.license}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. One-click Free Official VRM Avatar Presets */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("免费官方 VRM 形象一键导入")}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {FREE_VRM_AVATARS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={activeVrmUrl === preset.url ? "filter active" : "filter"}
              style={{ textAlign: "left", display: "flex", justifyContent: "space-between", fontSize: 12 }}
              onClick={() => {
                setLocalError(null);
                onSelectUrl(preset.url);
              }}
            >
              <span>{preset.labelZh}</span>
              <span style={{ opacity: 0.7 }}>VRM {preset.vrmVersion}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 2. Native VRM Clothing / Prop Mesh Toggle (when detected in loaded VRM) */}
      {hasCustomVrm && nativeWearables.length > 0 && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("VRM 模型自带服饰部件 (点击穿戴/卸下)")}</p>
          <div className="avatar-chip-row">
            {nativeWearables.map((mesh) => {
              const worn = !hiddenVrmMeshIds.includes(mesh.id);
              return (
                <button
                  key={mesh.id}
                  type="button"
                  className={worn ? "filter active" : "filter"}
                  aria-pressed={worn}
                  onClick={() => onToggleNativeWearable(mesh.id)}
                  title={t(worn ? "点击卸下此部件" : "点击重新穿上")}
                >
                  {mesh.name} {worn ? "×" : "+"}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Modular 3D Clothing Garments & Base Outfit Toggle */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("3D 服装穿戴 / 卸下")}</p>
        <div className="avatar-chip-row">
          {!hasCustomVrm && (
            <button
              type="button"
              className={baseOutfitEquipped ? "filter active" : "filter"}
              aria-pressed={baseOutfitEquipped}
              onClick={onToggleBaseOutfit}
            >
              基础外衣 {baseOutfitEquipped ? "✓" : "(已卸下)"}
            </button>
          )}
          {clothingItems.map((item) => {
            const equipped = accessories.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={equipped ? "filter active" : "filter"}
                aria-pressed={equipped}
                onClick={() => onToggleAccessory(item.id)}
              >
                {t(item.label)} {equipped ? "×" : "+"}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Head & Back Accessories */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("头饰与背饰 (点击穿戴/卸下)")}</p>
        <div className="avatar-chip-row">
          {accessoryItems.map((acc) => {
            const equipped = accessories.includes(acc.id);
            return (
              <button
                key={acc.id}
                type="button"
                className={equipped ? "filter active" : "filter"}
                aria-pressed={equipped}
                onClick={() => onToggleAccessory(acc.id)}
              >
                {t(acc.label)} {equipped ? "×" : "+"}
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Handheld Props */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("手持道具 (左手/右手骨骼绑定)")}</p>
        <div className="avatar-chip-row">
          {propItems.map((prop) => {
            const equipped = accessories.includes(prop.id);
            return (
              <button
                key={prop.id}
                type="button"
                className={equipped ? "filter active" : "filter"}
                aria-pressed={equipped}
                onClick={() => onToggleAccessory(prop.id)}
              >
                {t(prop.label)} {equipped ? "×" : "+"}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. Outfit Color Theme */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("服装配色换装")}</p>
        <div className="avatar-chip-row">
          {OUTFIT_THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={outfitTheme === item.id ? "filter active" : "filter"}
              aria-pressed={outfitTheme === item.id}
              onClick={() => onChangeOutfitTheme(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
      </div>

      {/* 7. Local .vrm Upload / Custom URL */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("自定义 .vrm 模型导入")}</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".vrm"
          style={{ display: "none" }}
          onChange={handleFileChange}
        />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="primary"
            style={{ padding: "6px 12px", fontSize: 12 }}
            onClick={() => fileInputRef.current?.click()}
          >
            {t("本地上传 .vrm")}
          </button>
          {hasCustomVrm && (
            <button type="button" className="filter" onClick={onResetAvatar}>
              {t("恢复默认")}
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input
            type="url"
            className="auth-input"
            style={{ padding: "6px 8px", fontSize: 12 }}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://.../avatar.vrm"
            aria-label="VRM avatar URL"
          />
          <button type="button" className="filter" onClick={handleLoadUrl}>
            {t("Load")}
          </button>
        </div>

        {vrmLoadState === "loading" && (
          <p className="muted" role="status" style={{ fontSize: 12, margin: "4px 0 0" }}>
            {t("Loading VRM avatar…")}
          </p>
        )}
        {(localError || vrmError) && (
          <p role="alert" style={{ color: "#fca5a5", fontSize: 12, margin: "4px 0 0" }}>
            {localError ?? vrmError}
          </p>
        )}
      </div>

      {vrmMeta && (
        <div className="avatar-panel-meta">
          <div>
            <strong>{vrmMeta.title}</strong> · <span>VRM {vrmMeta.version}</span>
          </div>
          {vrmMeta.authors.length > 0 && (
            <div className="muted">By {vrmMeta.authors.join(", ")}</div>
          )}
        </div>
      )}

      {/* 8. External VRMA Animation */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">外部 VRMA 动作 (.vrma)</p>
        <input
          ref={vrmaInputRef}
          type="file"
          accept=".vrma"
          style={{ display: "none" }}
          onChange={handleVrmaFileChange}
        />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="filter"
            onClick={() => vrmaInputRef.current?.click()}
            disabled={!hasCustomVrm}
            title={hasCustomVrm ? "Load a .vrma clip" : "Load a .vrm avatar first"}
          >
            {t("选择 .vrma")}
          </button>
          {hasVrma && (
            <>
              <button type="button" className="filter active" onClick={onToggleVrmaPlaying}>
                {t(vrmaPlaying ? "Pause" : "Play")}
              </button>
              <button type="button" className="filter" onClick={onClearVrma}>
                {t("Stop")}
              </button>
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input
            type="url"
            className="auth-input"
            style={{ padding: "6px 8px", fontSize: 12 }}
            value={vrmaUrlInput}
            onChange={(e) => setVrmaUrlInput(e.target.value)}
            placeholder="https://.../dance.vrma"
            aria-label="VRMA animation URL"
            disabled={!hasCustomVrm}
          />
          <button
            type="button"
            className="filter"
            onClick={handleLoadVrmaUrl}
            disabled={!hasCustomVrm}
          >
            {t("Load")}
          </button>
        </div>

        {vrmaLoadState === "loading" && (
          <p className="muted" role="status" style={{ fontSize: 12, margin: "4px 0 0" }}>
            {t("Loading VRMA animation…")}
          </p>
        )}
        {vrmaClipName && hasVrma && (
          <p className="muted" role="status" style={{ fontSize: 12, margin: "4px 0 0", color: "#b8f36b" }}>
            Playing VRMA: {vrmaClipName}
          </p>
        )}
        {(localVrmaError || vrmaError) && (
          <p role="alert" style={{ color: "#fca5a5", fontSize: 12, margin: "4px 0 0" }}>
            {localVrmaError ?? vrmaError}
          </p>
        )}
      </div>

      {/* 9. Expressions & Procedural Gestures */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("表情 Expression")}</p>
        <div className="avatar-chip-row">
          {EXPRESSIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={expression === item.id ? "filter active" : "filter"}
              aria-pressed={expression === item.id}
              onClick={() => onChangeExpression(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
      </div>

      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("动作 Gesture")}</p>
        <div className="avatar-chip-row">
          {GESTURES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={gesture === item.id ? "filter active" : "filter"}
              aria-pressed={gesture === item.id}
              onClick={() => onChangeGesture(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
