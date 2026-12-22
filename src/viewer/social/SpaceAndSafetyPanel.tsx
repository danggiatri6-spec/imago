import { t } from "../../i18n";
import { useState } from "react";
import type { MirrorQualityMode } from "./InteractiveMirror";
import {
  CHATROOM_SUGGESTED_FRIENDS,
  type ChatroomAccessPolicy,
  type ChatroomVisibility,
} from "./chatroomAccess";

export type SpaceTierId = "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";

export type InstancePrivacyLevel = "Public" | "Friends+" | "Friends" | "Invite+" | "Invite";

export type SafetyShieldPreset = "none" | "normal" | "maximum";

export interface SafetyShieldConfig {
  preset: SafetyShieldPreset;
  blockStrangerShaders: boolean;
  blockStrangerParticles: boolean;
  muteStrangerAudio: boolean;
  hideVeryPoorAvatars: boolean;
  personalSpaceBubble: boolean;
}

export const SPACE_TIER_CONFIGS: Array<{
  id: SpaceTierId;
  label: string;
  badge: string;
  description: string;
  defaultPrivacy: InstancePrivacyLevel;
  spawnX: number;
  spawnZ: number;
}> = [
  {
    id: "chatroom",
    label: "我的 Chatroom (私有客厅)",
    badge: "Avatar 私有 · 防传送",
    description: "每个 Avatar 专属空间：含沙发、书桌椅与台灯，支持访问权限与防传送保护",
    defaultPrivacy: "Invite",
    spawnX: 0,
    spawnZ: 4.4,
  },
  {
    id: "room",
    label: "个人房间 (Room)",
    badge: "免费 · 移动端秒进",
    description: "私密 3D 客厅，换装照镜子、熟人聊天与挂机首选",
    defaultPrivacy: "Friends",
    spawnX: 0,
    spawnZ: 6.8,
  },
  {
    id: "town",
    label: "公开城镇 (Town)",
    badge: "商业中心 · 烟火气",
    description: "海湾广场、试衣店、临街公寓与公共社交大本营",
    defaultPrivacy: "Public",
    spawnX: 0,
    spawnZ: 8.5,
  },
  {
    id: "residential",
    label: "住宅区 (Residential)",
    badge: "世界地图 · 热力区 · 可搜索",
    description: "临海独栋宅院与邻里街区，进入世界地图、显示热力区并进入世界搜索",
    defaultPrivacy: "Public",
    spawnX: 16,
    spawnZ: 14,
  },
  {
    id: "private-land",
    label: "私人土地 (Land)",
    badge: "自由塑形 · 持久化",
    description: "东岸海景私人沙盒，自由塑形地形、摆建筑与设权限",
    defaultPrivacy: "Friends+",
    spawnX: 18,
    spawnZ: -12,
  },
  {
    id: "anna",
    label: "Anna 独立地块 (512×512㎡)",
    badge: "512×512㎡ + 外围海水",
    description: "512×512 平方米独立海岛地块，四周环绕广阔外围海水",
    defaultPrivacy: "Public",
    spawnX: 0,
    spawnZ: 12,
  },
  {
    id: "sandbox",
    label: "Sandbox 沙盒 (1024×1024㎡)",
    badge: "1024×1024㎡ 超大沙盒",
    description: "1024×1024 平方米超大创造者沙盒，支持导入多格式网格并打包导出 GLB",
    defaultPrivacy: "Public",
    spawnX: 0,
    spawnZ: 16,
  },
];

export const INSTANCE_PRIVACY_OPTIONS: Array<{
  id: InstancePrivacyLevel;
  label: string;
  hint: string;
}> = [
  { id: "Public", label: "Public 公开", hint: "所有人可见可进" },
  { id: "Friends+", label: "Friends+", hint: "好友的好友可进" },
  { id: "Friends", label: "Friends", hint: "仅房主好友可进" },
  { id: "Invite+", label: "Invite+", hint: "受邀者可再拉人" },
  { id: "Invite", label: "Invite 仅受邀", hint: "仅房主邀请可进" },
];

export function buildSafetyPreset(preset: SafetyShieldPreset, personalSpaceBubble: boolean): SafetyShieldConfig {
  if (preset === "none") {
    return {
      preset,
      blockStrangerShaders: false,
      blockStrangerParticles: false,
      muteStrangerAudio: false,
      hideVeryPoorAvatars: false,
      personalSpaceBubble,
    };
  }
  if (preset === "maximum") {
    return {
      preset,
      blockStrangerShaders: true,
      blockStrangerParticles: true,
      muteStrangerAudio: true,
      hideVeryPoorAvatars: true,
      personalSpaceBubble: true,
    };
  }
  return {
    preset: "normal",
    blockStrangerShaders: true,
    blockStrangerParticles: true,
    muteStrangerAudio: false,
    hideVeryPoorAvatars: true,
    personalSpaceBubble,
  };
}

export interface SpaceAndSafetyPanelProps {
  open: boolean;
  onClose: () => void;
  spaceTier: SpaceTierId;
  instanceCode: string;
  privacy: InstancePrivacyLevel;
  mirrorMode: MirrorQualityMode;
  safety: SafetyShieldConfig;
  sleepMode: boolean;
  onTeleportSpaceTier: (tier: SpaceTierId) => void;
  onChangePrivacy: (next: InstancePrivacyLevel) => void;
  onCopyInviteLink: () => void;
  onChangeMirrorMode: (next: MirrorQualityMode) => void;
  onFocusMirrorView: () => void;
  onUpdateSafety: (next: SafetyShieldConfig) => void;
  onToggleSleepMode: () => void;
  chatroomPolicy?: ChatroomAccessPolicy;
  onUpdateChatroomPolicy?: (next: ChatroomAccessPolicy) => void;
}

export function SpaceAndSafetyPanel({
  open,
  onClose,
  spaceTier,
  instanceCode,
  privacy,
  mirrorMode,
  safety,
  sleepMode,
  onTeleportSpaceTier,
  onChangePrivacy,
  onCopyInviteLink,
  onChangeMirrorMode,
  onFocusMirrorView,
  onUpdateSafety,
  onToggleSleepMode,
  chatroomPolicy,
  onUpdateChatroomPolicy,
}: SpaceAndSafetyPanelProps) {
  const [customVisitor, setCustomVisitor] = useState("");
  if (!open) return null;

  return (
    <aside className="avatar-panel" data-imago-window="space-safety" aria-label="Three-Tier Space Teleport, Mirror and Safety Shield">
      <div className="avatar-panel-header" data-imago-window-header>
        <strong>空间传送 · 落地镜 · 安全盾</strong>
        <button type="button" className="filter" onClick={onClose} aria-label="Close space panel">
          ×
        </button>
      </div>

      {/* 1. Three-Tier Space Teleport (Room / Town / Private Land) */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("三层空间一键传送 (Room / Town / Land)")}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {SPACE_TIER_CONFIGS.map((tier) => {
            const active = spaceTier === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                className={active ? "filter active" : "filter"}
                style={{ textAlign: "left", padding: "7px 9px" }}
                onClick={() => onTeleportSpaceTier(tier.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <strong>{t(tier.label)}</strong>
                  <span style={{ opacity: 0.78, fontSize: 10 }}>{tier.badge}</span>
                </div>
                <div style={{ fontSize: 11, opacity: 0.75, marginTop: 2 }}>{t(tier.description)}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1.5 Per-Avatar Private Chatroom Access Control */}
      {chatroomPolicy && onUpdateChatroomPolicy && (
        <div className="avatar-panel-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <p className="avatar-panel-label" style={{ margin: 0 }}>
              🛋️ 私有 Chatroom 访问权限 ({chatroomPolicy.ownerDisplayName})
            </p>
            <button
              type="button"
              className={chatroomPolicy.lampOn ? "filter active" : "filter"}
              style={{ fontSize: 10, padding: "2px 7px" }}
              onClick={() => onUpdateChatroomPolicy({ ...chatroomPolicy, lampOn: !chatroomPolicy.lampOn })}
            >
              {chatroomPolicy.lampOn ? "💡 台灯亮" : "🌑 台灯灭"}
            </button>
          </div>
          <div className="avatar-chip-row">
            {(
              [
                { id: "private", label: "🔒 仅自己" },
                { id: "allowlist", label: "👥 指定人可访问" },
                { id: "public", label: "🌐 公开" },
              ] as Array<{ id: ChatroomVisibility; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={chatroomPolicy.visibility === opt.id ? "filter active" : "filter"}
                onClick={() => onUpdateChatroomPolicy({ ...chatroomPolicy, visibility: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {chatroomPolicy.visibility === "allowlist" && (
            <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="avatar-chip-row">
                {Array.from(new Set([...CHATROOM_SUGGESTED_FRIENDS, ...chatroomPolicy.allowedVisitors])).map((name) => {
                  const allowed = chatroomPolicy.allowedVisitors.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      className={allowed ? "filter active" : "filter"}
                      style={{ fontSize: 11, padding: "3px 8px" }}
                      onClick={() => {
                        const next = allowed
                          ? chatroomPolicy.allowedVisitors.filter((v) => v !== name)
                          : [...chatroomPolicy.allowedVisitors, name];
                        onUpdateChatroomPolicy({ ...chatroomPolicy, allowedVisitors: next });
                      }}
                    >
                      {allowed ? "✅ " : "+ "}{name}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <input
                  type="text"
                  className="auth-input"
                  style={{ flex: 1, fontSize: 11, padding: "4px 8px" }}
                  placeholder="输入允许访问的 Avatar 名称…"
                  value={customVisitor}
                  onChange={(e) => setCustomVisitor(e.target.value)}
                />
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11, padding: "4px 8px" }}
                  onClick={() => {
                    const clean = customVisitor.trim();
                    if (!clean) return;
                    if (!chatroomPolicy.allowedVisitors.includes(clean)) {
                      onUpdateChatroomPolicy({
                        ...chatroomPolicy,
                        allowedVisitors: [...chatroomPolicy.allowedVisitors, clean],
                      });
                    }
                    setCustomVisitor("");
                  }}
                >
                  添加
                </button>
              </div>
            </div>
          )}
          <p className="muted" style={{ fontSize: 10, margin: "4px 0 0", color: "#fbbf24" }}>
            {t("🚫 防传送保护已锁定：其他人无法直接传送到你的 Chatroom")}
          </p>
        </div>
      )}

      {/* 2. 5-Tier Instance Privacy (VRChat style) */}
      <div className="avatar-panel-section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <p className="avatar-panel-label" style={{ margin: 0 }}>
            五级房间实例权限 ({instanceCode})
          </p>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "2px 8px" }}
            onClick={onCopyInviteLink}
          >
            复制邀请链接
          </button>
        </div>
        <div className="avatar-chip-row">
          {INSTANCE_PRIVACY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={privacy === opt.id ? "filter active" : "filter"}
              aria-pressed={privacy === opt.id}
              title={opt.hint}
              onClick={() => onChangePrivacy(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 11, margin: "4px 0 0" }}>
          当前规则：{INSTANCE_PRIVACY_OPTIONS.find((o) => o.id === privacy)?.hint}
        </p>
      </div>

      {/* 3. Interactive Mirror Controls */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("场景互动落地镜 (Mirror)")}</p>
        <div className="avatar-chip-row">
          {(
            [
              { id: "high", label: "高清镜面 (1024)" },
              { id: "low", label: "低功耗 (512)" },
              { id: "off", label: "关闭镜面" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={mirrorMode === item.id ? "filter active" : "filter"}
              aria-pressed={mirrorMode === item.id}
              onClick={() => onChangeMirrorMode(item.id)}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="primary" style={{ fontSize: 11, padding: "4px 9px" }} onClick={onFocusMirrorView}>
            前往照镜子
          </button>
        </div>
      </div>

      {/* 4. Safety Shield & Personal Space Bubble */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("安全盾 (Safety Shield · 防炸房)")}</p>
        <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
          {(
            [
              { id: "none", label: "None 开放" },
              { id: "normal", label: "Normal 标准" },
              { id: "maximum", label: "Maximum 强护" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              className={safety.preset === p.id ? "filter active" : "filter"}
              onClick={() => onUpdateSafety(buildSafetyPreset(p.id, safety.personalSpaceBubble))}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12 }}>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("个人空间泡泡 (1.25m 防贴脸穿模)")}</span>
            <input
              type="checkbox"
              checked={safety.personalSpaceBubble}
              onChange={(e) =>
                onUpdateSafety({ ...safety, personalSpaceBubble: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("屏蔽陌生人自定义 Shader")}</span>
            <input
              type="checkbox"
              checked={safety.blockStrangerShaders}
              onChange={(e) =>
                onUpdateSafety({ ...safety, blockStrangerShaders: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>屏蔽陌生人粒子与全屏特效</span>
            <input
              type="checkbox"
              checked={safety.blockStrangerParticles}
              onChange={(e) =>
                onUpdateSafety({ ...safety, blockStrangerParticles: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>静音陌生人音效 (防炸房)</span>
            <input
              type="checkbox"
              checked={safety.muteStrangerAudio}
              onChange={(e) =>
                onUpdateSafety({ ...safety, muteStrangerAudio: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("自动隐藏 Very Poor 超标模型")}</span>
            <input
              type="checkbox"
              checked={safety.hideVeryPoorAvatars}
              onChange={(e) =>
                onUpdateSafety({ ...safety, hideVeryPoorAvatars: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      {/* 5. Low-Power Sleep / Hangout Mode */}
      <div className="avatar-panel-section">
        <button
          type="button"
          className={sleepMode ? "filter active" : "filter"}
          style={{ width: "100%", padding: "7px 10px", fontSize: 12 }}
          onClick={onToggleSleepMode}
        >
          {sleepMode ? "🌙 低功耗睡眠/挂机模式已开启（点击恢复）" : "🌙 开启低功耗挂机 / 睡眠模式"}
        </button>
      </div>
    </aside>
  );
}
