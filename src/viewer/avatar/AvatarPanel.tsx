import { t } from "../../i18n";
import type {
  AvatarExpressionPreset,
  AvatarGesturePreset,
} from "../../types";
import {
  AVATAR_ACCESSORIES,
  type AvatarAccessoryId,
  getWearableSpec,
  OUTFIT_THEMES,
  type OutfitThemeId,
} from "./freeAvatarCatalogue";
import { RUTH_MAX_PRESETS } from "./ruthMaxAvatarLoader";

export interface AvatarPanelProps {
  open: boolean;
  onClose: () => void;
  activeVrmUrl: string | null;
  outfitTheme: OutfitThemeId;
  baseOutfitEquipped: boolean;
  accessories: AvatarAccessoryId[];
  expression: AvatarExpressionPreset;
  gesture: AvatarGesturePreset;
  onSelectUrl: (url: string) => void;
  onChangeOutfitTheme: (next: OutfitThemeId) => void;
  onToggleBaseOutfit: () => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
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
  outfitTheme,
  baseOutfitEquipped,
  accessories,
  expression,
  gesture,
  onSelectUrl,
  onChangeOutfitTheme,
  onToggleBaseOutfit,
  onToggleAccessory,
  onUnequipAll,
  onChangeExpression,
  onChangeGesture,
}: AvatarPanelProps) {
  if (!open) return null;

  const clothingItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "clothing");
  const accessoryItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "accessory");
  const propItems = AVATAR_ACCESSORIES.filter((item) => item.slot === "prop");

  const hasAnyWorn =
    accessories.length > 0 ||
    outfitTheme !== "original" ||
    baseOutfitEquipped;

  return (
    <aside className="avatar-panel" data-imago-window="avatar-wardrobe" aria-label="Avatar and Wardrobe controls">
      <div className="avatar-panel-header" data-imago-window-header>
        <strong>{t("Avatar 形象与服装道具")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close avatar panel")}>
          ×
        </button>
      </div>

      {/* Currently Worn Bar with one-click Unequip */}
      <div className="avatar-panel-section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <p className="avatar-panel-label" style={{ margin: 0 }}>
            当前已穿戴 ({accessories.length + (baseOutfitEquipped ? 1 : 0)})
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
          {baseOutfitEquipped && (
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
          {accessories.length === 0 && !baseOutfitEquipped && outfitTheme === "original" && (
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
              onClick={() => onSelectUrl(preset.uri)}
              title={preset.description}
            >
              <span>{preset.labelZh}</span>
              <span style={{ opacity: 0.7 }}>{preset.license}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. Modular 3D Clothing Garments & Base Outfit Toggle */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("3D 服装穿戴 / 卸下")}</p>
        <div className="avatar-chip-row">
          <button
            type="button"
            className={baseOutfitEquipped ? "filter active" : "filter"}
            aria-pressed={baseOutfitEquipped}
            onClick={onToggleBaseOutfit}
          >
            基础外衣 {baseOutfitEquipped ? "✓" : "(已卸下)"}
          </button>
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

      {/* 2. Head & Back Accessories */}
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

      {/* 3. Handheld Props */}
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

      {/* 4. Outfit Color Theme */}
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

      {/* 5. Expressions & Procedural Gestures */}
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
