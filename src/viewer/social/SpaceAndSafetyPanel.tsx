import { t } from "../../i18n";
import { useState } from "react";
import { t } from "../../i18n";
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
    label: "My Chatroom (Private Lounge)",
    badge: "Avatar-private · Teleport protected",
    description: "A private space for each avatar, with a sofa, desk chair, and lamp, plus access controls and teleport protection",
    defaultPrivacy: "Invite",
    spawnX: 0,
    spawnZ: 4.4,
  },
  {
    id: "room",
    label: "Personal Room",
    badge: "Free · Instant mobile access",
    description: "A private 3D lounge for changing outfits, using the mirror, chatting with friends, or idling",
    defaultPrivacy: "Friends",
    spawnX: 0,
    spawnZ: 6.8,
  },
  {
    id: "town",
    label: "Public Town",
    badge: "Commercial hub · Lively social scene",
    description: "Bayfront plazas, fitting shops, street-facing apartments, and a public social hub",
    defaultPrivacy: "Public",
    spawnX: 0,
    spawnZ: 8.5,
  },
  {
    id: "residential",
    label: "Residential Area",
    badge: "World map · Heatmap · Searchable",
    description: "Coastal homes and neighborhood streets, listed on the world map, heatmap, and world search",
    defaultPrivacy: "Public",
    spawnX: 16,
    spawnZ: 14,
  },
  {
    id: "private-land",
    label: "Private Land",
    badge: "Customizable · Persistent",
    description: "A private East Coast ocean-view sandbox for sculpting terrain, placing buildings, and setting permissions",
    defaultPrivacy: "Friends+",
    spawnX: 18,
    spawnZ: -12,
  },
  {
    id: "anna",
    label: "Anna Private Parcel (512×512㎡)",
    badge: "512×512㎡ + surrounding ocean",
    description: "A 512×512 m island parcel surrounded by a wide ocean",
    defaultPrivacy: "Public",
    spawnX: 0,
    spawnZ: 12,
  },
  {
    id: "sandbox",
    label: "Sandbox (1024×1024㎡)",
    badge: "1024×1024㎡ Large Sandbox",
    description: "A large creator sandbox supporting multi-format mesh imports and packaged GLB exports",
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
  { id: "Public", label: "Public", hint: "Visible and accessible to everyone" },
  { id: "Friends+", label: "Friends+", hint: "Friends of friends can join" },
  { id: "Friends", label: "Friends", hint: "Only the owner's friends can join" },
  { id: "Invite+", label: "Invite+", hint: "Invited users can invite others" },
  { id: "Invite", label: "Invite Only", hint: "Only users invited by the owner can join" },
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
    <aside className="avatar-panel" aria-label={t("Three-Tier Space Teleport, Mirror and Safety Shield")}>
      <div className="avatar-panel-header">
        <strong>{t("Space Teleport · Mirror · Safety Shield")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close space panel")}>
          ×
        </button>
      </div>

      {/* 1. Three-Tier Space Teleport (Room / Town / Private Land) */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("One-tap Teleport Between Room, Town & Land")}</p>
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
                  <span style={{ opacity: 0.78, fontSize: 10 }}>{t(tier.badge)}</span>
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
              {t("🛋️ Private Chatroom Access")} ({chatroomPolicy.ownerDisplayName})
            </p>
            <button
              type="button"
              className={chatroomPolicy.lampOn ? "filter active" : "filter"}
              style={{ fontSize: 10, padding: "2px 7px" }}
              onClick={() => onUpdateChatroomPolicy({ ...chatroomPolicy, lampOn: !chatroomPolicy.lampOn })}
            >
              {chatroomPolicy.lampOn ? "💡 Lamp On" : "🌑 Lamp Off"}
            </button>
          </div>
          <div className="avatar-chip-row">
            {(
              [
                { id: "private", label: "🔒 Only Me" },
                { id: "allowlist", label: "👥 Invited Visitors" },
                { id: "public", label: "🌐 Public" },
              ] as Array<{ id: ChatroomVisibility; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={chatroomPolicy.visibility === opt.id ? "filter active" : "filter"}
                onClick={() => onUpdateChatroomPolicy({ ...chatroomPolicy, visibility: opt.id })}
              >
                {t(opt.label)}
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
                  placeholder="Enter an allowed avatar name…"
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
                  {t("Add")}
                </button>
              </div>
            </div>
          )}
          <p className="muted" style={{ fontSize: 10, margin: "4px 0 0", color: "#fbbf24" }}>
            {t("🚫 Teleport protection is locked: others cannot teleport directly into your Chatroom")}
          </p>
        </div>
      )}

      {/* 2. 5-Tier Instance Privacy (VRChat style) */}
      <div className="avatar-panel-section">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <p className="avatar-panel-label" style={{ margin: 0 }}>
            {t("Five-Level Instance Privacy")} ({instanceCode})
          </p>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "2px 8px" }}
            onClick={onCopyInviteLink}
          >
            {t("Copy Invite Link")}
          </button>
        </div>
        <div className="avatar-chip-row">
          {INSTANCE_PRIVACY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={privacy === opt.id ? "filter active" : "filter"}
              aria-pressed={privacy === opt.id}
              title={t(opt.hint)}
              onClick={() => onChangePrivacy(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 11, margin: "4px 0 0" }}>
          {t("Current rule:")} {t(INSTANCE_PRIVACY_OPTIONS.find((o) => o.id === privacy)?.hint ?? "")}
        </p>
      </div>

      {/* 3. Interactive Mirror Controls */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("Interactive Scene Mirror")}</p>
        <div className="avatar-chip-row">
          {(
            [
              { id: "high", label: "High-quality Mirror (1024)" },
              { id: "low", label: "Low-power (512)" },
              { id: "off", label: "Mirror Off" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={mirrorMode === item.id ? "filter active" : "filter"}
              aria-pressed={mirrorMode === item.id}
              onClick={() => onChangeMirrorMode(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
          <button type="button" className="primary" style={{ fontSize: 11, padding: "4px 9px" }} onClick={onFocusMirrorView}>
            {t("Go to Mirror")}
          </button>
        </div>
      </div>

      {/* 4. Safety Shield & Personal Space Bubble */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("Safety Shield (Anti-crash Protection)")}</p>
        <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
          {(
            [
              { id: "none", label: "None · Open" },
              { id: "normal", label: "Normal · Standard" },
              { id: "maximum", label: "Maximum · Strong Protection" },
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
            <span>{t("Personal Space Bubble (1.25 m anti-clipping radius)")}</span>
            <input
              type="checkbox"
              checked={safety.personalSpaceBubble}
              onChange={(e) =>
                onUpdateSafety({ ...safety, personalSpaceBubble: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("Block custom shaders from strangers")}</span>
            <input
              type="checkbox"
              checked={safety.blockStrangerShaders}
              onChange={(e) =>
                onUpdateSafety({ ...safety, blockStrangerShaders: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("Block strangers' particles and full-screen effects")}</span>
            <input
              type="checkbox"
              checked={safety.blockStrangerParticles}
              onChange={(e) =>
                onUpdateSafety({ ...safety, blockStrangerParticles: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("Mute stranger audio (anti-crash protection)")}</span>
            <input
              type="checkbox"
              checked={safety.muteStrangerAudio}
              onChange={(e) =>
                onUpdateSafety({ ...safety, muteStrangerAudio: e.target.checked })
              }
            />
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t("Automatically hide Very Poor avatars")}</span>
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
          {sleepMode ? "🌙 Low-power sleep/idle mode is on (click to restore)" : "🌙 Enable low-power idle / sleep mode"}
        </button>
      </div>
    </aside>
  );
}
