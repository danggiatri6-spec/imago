import { t } from "../../i18n";
import { getRoomGuestId, postRoomChatMessage } from "../multiplayer/roomSyncClient";
import { getApiBaseUrl } from "../../services/worldApi";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createVoiceActivityGate, VOICE_AUDIO_CONSTRAINTS, type VoiceActivityGateHandle } from "./voiceActivityGate";
import { BUILTIN_EXPRESSION_PACKS, type ExpressionPackItem } from "../avatar/expressionPackLibrary";
import {
  type ChatboxDisplayConfig,
  DEFAULT_CHATBOX_CONFIG,
  getTotalUnreadImCount,
  INITIAL_IM_THREADS,
  type ImThread,
  type SpatialVoiceScope,
} from "./inRealmMessaging";

export type ChatChannelId = "local" | "group" | "im" | "director";

export interface SocialChatMessage {
  id: string;
  channel: "local" | "group";
  sender: string;
  isSelf: boolean;
  text: string;
  time: string;
  audioUrl?: string;
  audioDurationSec?: number;
  isActionNarration?: boolean;
  dialogue?: string;
  actionTier?: "engine-primitive" | "text-to-motion";
}

export interface SocialChatVoicePanelProps {
  open: boolean;
  pureChatMode?: boolean;
  onTogglePureChatMode?: () => void;
  spaceLabel: string;
  roomName: string;
  selfDisplayName: string;
  chatTargets?: Array<{ id: string; name: string; kind: "avatar" | "furniture" }>;
  onClose: () => void;
  onLiveSubtitleChange?: (subtitle: string | null) => void;
  onVoiceStateChange?: (state: { micLive: boolean }) => void;
  onNotice?: (message: string) => void;
  currentLandId?: string;
  partnerLandMap?: Record<string, string>;
  focusPartnerFace?: boolean;
  onToggleFocusPartnerFace?: (enabled: boolean) => void;
  activePartnerId?: string | null;
  onSelectPartner?: (partnerId: string | null) => void;
  requestedChannel?: { id: ChatChannelId; partnerName?: string; nonce: number } | null;
  onSendExpressionPack?: (pack: ExpressionPackItem) => void;
  mimicControlSlot?: ReactNode;
  acceptedFriends?: Array<{ userId: string; displayName: string }>;
}

export function shouldEmitPublicScreenSubtitle(
  channel: "local" | "group",
  isSelf: boolean,
  isActionNarration?: boolean,
): boolean {
  return channel === "local" && isSelf && !isActionNarration;
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const INITIAL_MESSAGES: SocialChatMessage[] = [
  {
    id: "m-welcome-1",
    channel: "local",
    sender: "Seed-san",
    isSelf: false,
    text: "欢迎来到 WORLD！可以直接输入聊天，或用 *向 @玛丽 走过去挥手* 触发 3D 动作。",
    time: "刚刚",
  },
];

export function SocialChatVoicePanel({
  open,
  pureChatMode = false,
  onTogglePureChatMode,
  spaceLabel,
  roomName,
  selfDisplayName,
  chatTargets = [],
  onClose,
  onLiveSubtitleChange,
  onVoiceStateChange,
  onNotice,
  currentLandId,
  partnerLandMap,
  focusPartnerFace = true,
  onToggleFocusPartnerFace,
  activePartnerId = null,
  onSelectPartner,
  requestedChannel = null,
  onSendExpressionPack,
  acceptedFriends,
}: SocialChatVoicePanelProps) {
  const [channel, setChannel] = useState<ChatChannelId>("local");
  const [messages, setMessages] = useState<SocialChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [voiceScope, setVoiceScope] = useState<SpatialVoiceScope>("nearby");
  const [chatboxCfg, setChatboxCfg] = useState<ChatboxDisplayConfig>(DEFAULT_CHATBOX_CONFIG);
  const [imThreads, setImThreads] = useState<ImThread[]>(INITIAL_IM_THREADS);

  useEffect(() => {
    const onRoomMessage = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; userId: string; displayName: string; channel: "local" | "group"; text: string; createdAt: string }>).detail;
      if (!detail || !detail.id || !detail.text || detail.userId === getRoomGuestId()) return;
      setMessages((prev) => {
        if (prev.some((message) => message.id === detail.id)) return prev;
        return [...prev.slice(-59), {
          id: detail.id,
          channel: detail.channel,
          sender: detail.displayName,
          isSelf: false,
          text: detail.text,
          time: nowTimeStr(),
        }];
      });
    };
    window.addEventListener("inrealm:room-chat-message", onRoomMessage);
    return () => window.removeEventListener("inrealm:room-chat-message", onRoomMessage);
  }, []);

  useEffect(() => {
    if (!acceptedFriends || acceptedFriends.length === 0) return;
    setImThreads((prev) => {
      let changed = false;
      const next = [...prev];
      for (const friend of acceptedFriends) {
        const exists = next.some(
          (t) => !t.isGroup && (t.id === `friend-${friend.userId}` || t.title === friend.displayName),
        );
        if (!exists) {
          changed = true;
          next.unshift({
            id: `friend-${friend.userId}`,
            title: friend.displayName,
            avatarInitial: friend.displayName.trim().slice(0, 1).toUpperCase() || "F",
            isGroup: false,
            online: true,
            lastTime: "刚刚",
            unreadCount: 0,
            messages: [
              {
                id: `welcome-${friend.userId}`,
                sender: friend.displayName,
                isSelf: false,
                text: "已同意你的好友申请，现在可以开始聊天啦！",
                time: "刚刚",
                attachmentType: "text",
              },
            ],
          });
        }
      }
      return changed ? next : prev;
    });
  }, [acceptedFriends]);
  const [activeImThreadId, setActiveImThreadId] = useState<string>(INITIAL_IM_THREADS[0].id);

  const totalUnreadIm = getTotalUnreadImCount(imThreads);
  const activeImThread = imThreads.find((t) => t.id === activeImThreadId) ?? imThreads[0];

  // Spatial Voice Chat (Web Audio API + MediaRecorder)
  const [micActive, setMicActive] = useState(false);
  const [vadOnlySpeak, setVadOnlySpeak] = useState(true);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [vadSensitivity, setVadSensitivity] = useState(62);
  const voiceGateRef = useRef<VoiceActivityGateHandle | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [spatialRangeM, setSpatialRangeM] = useState(20);
  const [recordingClip, setRecordingClip] = useState(false);
  const [voiceStatusNote, setVoiceStatusNote] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const clipChunksRef = useRef<Blob[]>([]);
  const clipStartRef = useRef<number>(0);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!requestedChannel) return;
    setChannel(requestedChannel.id === "group" ? "im" : requestedChannel.id);
  }, [requestedChannel]);

  useEffect(() => {
    onVoiceStateChange?.({ micLive: micActive && !micMuted });
  }, [micActive, micMuted, onVoiceStateChange]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, imThreads, activeImThreadId, open, pureChatMode, channel]);

  const appendMessage = useCallback(
    (msg: Omit<SocialChatMessage, "id" | "time">) => {
      const full: SocialChatMessage = {
        ...msg,
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowTimeStr(),
      };
      setMessages((prev) => [...prev.slice(-60), full]);
      if (shouldEmitPublicScreenSubtitle(msg.channel, msg.isSelf, msg.isActionNarration) && msg.text) {
        onLiveSubtitleChange?.(`我：${msg.text}`);
        window.setTimeout(() => {
          onLiveSubtitleChange?.(null);
        }, Math.max(2000, chatboxCfg.durationSec * 1000));
      }
    },
    [onLiveSubtitleChange, chatboxCfg.durationSec],
  );

  const handleSendStickerPack = (pack: ExpressionPackItem) => {
    const text = `${pack.emoji} [${pack.name}]`;
    if (channel === "im") {
      setImThreads((prev) =>
        prev.map((t) =>
          t.id === activeImThread.id
            ? {
                ...t,
                lastTime: "刚刚",
                unreadCount: 0,
                messages: [
                  ...t.messages,
                  { id: `im-${Date.now().toString(36)}`, sender: "我", isSelf: true, text, time: "刚刚", attachmentType: "text" },
                ],
              }
            : t,
        ),
      );
    } else {
      appendMessage({ channel: "local", sender: "我", isSelf: true, text });
    }
    onSendExpressionPack?.(pack);
    setShowStickerPicker(false);
  };

  const handleSendText = useCallback(
    (textOverride?: string) => {
      const clean = (textOverride ?? draft).trim();
      if (!clean) return;

      if (channel === "im") {
        setImThreads((prev) =>
          prev.map((t) =>
            t.id === activeImThread.id
              ? {
                  ...t,
                  lastTime: "刚刚",
                  unreadCount: 0,
                  messages: [
                    ...t.messages,
                    { id: `im-${Date.now().toString(36)}`, sender: "我", isSelf: true, text: clean, time: "刚刚", attachmentType: "text" },
                  ],
                }
              : t,
          ),
        );
        if (!textOverride) setDraft("");
        return;
      }

      const roomChannel = channel === "group" ? "group" : "local";
      appendMessage({
        channel: roomChannel,
        sender: "我",
        isSelf: true,
        text: clean.slice(0, 500),
      });
      void postRoomChatMessage({
        roomName,
        userId: getRoomGuestId(),
        displayName: selfDisplayName || "访客",
        text: clean.slice(0, 500),
        channel: roomChannel,
        apiBaseUrl: getApiBaseUrl(),
      }).catch(() => onNotice?.("聊天消息发送失败，请检查网络连接后重试。"));
      if (!textOverride) {
        setDraft("");
        setShowMentionMenu(false);
      }
    },
    [draft, channel, activeImThread.id, appendMessage, roomName, selfDisplayName, onNotice],
  );

  const stopVoiceMic = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (voiceGateRef.current) {
      voiceGateRef.current.destroy();
      voiceGateRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setVadSpeaking(false);
    setMicActive(false);
    setMicMuted(false);
    setMicLevel(0);
    setRecordingClip(false);
  }, []);

  const toggleVoiceMic = useCallback(async () => {
    if (micActive) {
      stopVoiceMic();
      setVoiceStatusNote("已断开语音连麦");
      onNotice?.("🎙️ 已关闭空间语音连麦");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicActive(true);
      setVoiceStatusNote("预览模式：已开启语音状态");
      onNotice?.("🎙️ 已开启空间语音连麦");
      return;
    }
    try {
      const rawStream = await navigator.mediaDevices.getUserMedia({ audio: VOICE_AUDIO_CONSTRAINTS });
      const gate = await createVoiceActivityGate(rawStream, {
        vadEnabled: vadOnlySpeak,
        sensitivity: vadSensitivity,
        onLevel: (lvl) => setMicLevel(lvl),
        onSpeakingChange: (speaking) => setVadSpeaking(speaking),
      });
      voiceGateRef.current = gate;
      streamRef.current = gate.gatedStream;
      setMicActive(true);
      setMicMuted(false);
      setVoiceStatusNote(`空间语音已连接（${spatialRangeM}m · 仅说话传输）`);
      onNotice?.("🎙️ 空间语音连麦已开启（仅说话时传输）");
    } catch {
      setMicActive(true);
      setVoiceStatusNote("未授权麦克风，已进入预览连麦模式");
      onNotice?.("🎙️ 已进入预览连麦模式");
    }
  }, [micActive, stopVoiceMic, spatialRangeM, onNotice]);

  const toggleMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      voiceGateRef.current?.setManualMuted(next);
      streamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      return next;
    });
  }, []);

  const toggleRecordVoiceClip = useCallback(async () => {
    if (recordingClip) {
      mediaRecorderRef.current?.stop();
      setRecordingClip(false);
      return;
    }
    let stream = streamRef.current;
    if (!stream && navigator.mediaDevices?.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        setMicActive(true);
      } catch {
        setVoiceStatusNote("无法获取麦克风权限");
        return;
      }
    }
    if (!stream || typeof MediaRecorder === "undefined") {
      setVoiceStatusNote("当前浏览器不支持直接录制语音条");
      return;
    }
    try {
      clipChunksRef.current = [];
      clipStartRef.current = Date.now();
      const rec = new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) clipChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(clipChunksRef.current, { type: rec.mimeType || "audio/webm" });
        const audioUrl = URL.createObjectURL(blob);
        const dur = Math.max(1, Math.round((Date.now() - clipStartRef.current) / 1000));
        appendMessage({
          channel: "local",
          sender: "我",
          isSelf: true,
          text: `语音消息 (${dur}″)`,
          audioUrl,
          audioDurationSec: dur,
        });
      };
      rec.start();
      setRecordingClip(true);
      setVoiceStatusNote("正在录音，再次点击发送…");
    } catch {
      setVoiceStatusNote("语音录制启动失败");
    }
  }, [recordingClip, appendMessage]);

  useEffect(() => {
    return () => {
      stopVoiceMic();
    };
  }, [stopVoiceMic]);

  if (!open && !pureChatMode) return null;

  const isImTab = channel === "im";
  const localMessages = messages.filter((m) => m.channel === "local");

  return (
    <aside
      className={pureChatMode ? "pure-chat-screen" : "avatar-panel"}
      aria-label="聊天面板"
      style={pureChatMode ? undefined : { width: 440, minWidth: 320, maxWidth: "min(94vw, 700px)", resize: "horizontal", overflow: "auto", display: "flex", flexDirection: "column", gap: 8 }}
    >
      {/* Clean 1-row Header */}
      <div className="avatar-panel-header" style={{ paddingBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {pureChatMode && onTogglePureChatMode ? (
            <button
              type="button"
              className="primary"
              style={{ fontSize: 11, padding: "4px 10px", whiteSpace: "nowrap" }}
              onClick={onTogglePureChatMode}
            >
              {t("← 返回 3D 模式")}
            </button>
          ) : (
            <strong title="聊天">💬</strong>
          )}
          <button
            type="button"
            className={channel === "local" ? "filter active" : "filter"}
            style={{ fontSize: 13, padding: "3px 9px" }}
            title="世界 Chatbox"
            aria-label="世界 Chatbox"
            onClick={() => setChannel("local")}
          >
            💬
          </button>
          <button
            type="button"
            className={isImTab ? "filter active" : "filter"}
            style={{ fontSize: 13, padding: "3px 9px" }}
            title="私人 IM"
            aria-label="私人 IM"
            onClick={() => setChannel("im")}
          >
            ✉️{totalUnreadIm > 0 ? ` ${totalUnreadIm}` : ""}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className={micActive && !micMuted ? "primary" : "filter"}
            style={{ fontSize: 11, padding: "4px 8px" }}
            onClick={() => void toggleVoiceMic()}
            title={micActive ? "关闭语音连麦" : "开启空间语音连麦"}
          >
            {micActive ? (micMuted ? "🔇" : vadOnlySpeak ? (vadSpeaking ? "🗣️ 传输中" : "🤫 待命") : "🎙️ 连麦中") : "🎙️"}
          </button>
          <button
            type="button"
            className={showSettings ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "4px 7px" }}
            onClick={() => setShowSettings((v) => !v)}
            title="语音与聊天设置"
          >
            ⚙️
          </button>
          {!pureChatMode && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭聊天面板">
              ×
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Settings Drawer (hidden by default to keep chat clean) */}
      {showSettings && (
        <div
          style={{
            padding: 8,
            borderRadius: 10,
            background: "rgba(15, 23, 42, 0.78)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 11,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <span className="muted">语音范围:</span>
            {(
              [
                { id: "nearby", label: "附近" },
                { id: "private", label: "私人" },
                { id: "group", label: "群组" },
              ] as const
            ).map((vs) => (
              <button
                key={vs.id}
                type="button"
                className={voiceScope === vs.id ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 7px" }}
                onClick={() => setVoiceScope(vs.id)}
              >
                {vs.label}
              </button>
            ))}
            {micActive && (
              <button
                type="button"
                className={micMuted ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 7px" }}
                onClick={toggleMute}
              >
                {micMuted ? "🔇 已静音" : "🔊 麦已开"}
              </button>
            )}
            <button
              type="button"
              className={recordingClip ? "primary" : "filter"}
              style={{ fontSize: 10, padding: "2px 7px", marginLeft: "auto" }}
              onClick={() => void toggleRecordVoiceClip()}
            >
              {recordingClip ? "⏹ 发送语音" : "⏺ 录语音"}
            </button>
          </div>

          {micActive && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span className="muted">音量</span>
              <div className="voice-meter-track">
                <div
                  className="voice-meter-fill"
                  style={{ width: `${Math.round((micMuted ? 0 : Math.max(0.08, micLevel)) * 100)}%` }}
                />
              </div>
              <span>{spatialRangeM}m</span>
              <input
                type="range"
                min={5}
                max={40}
                step={5}
                value={spatialRangeM}
                onChange={(e) => setSpatialRangeM(Number(e.target.value))}
                style={{ width: 56 }}
              />
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={vadOnlySpeak ? "filter active" : "filter"}
              style={{ fontSize: 10, padding: "2px 7px" }}
              onClick={() => {
                setVadOnlySpeak((prev) => {
                  const next = !prev;
                  voiceGateRef.current?.setVadEnabled(next);
                  return next;
                });
              }}
            >
              {vadOnlySpeak ? "🗣️ 仅说话传输" : "🎙️ 麦克风常开"}
            </button>
            {vadOnlySpeak && (
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
                <span className="muted">灵敏度 {vadSensitivity}%</span>
                <input
                  type="range"
                  min={10}
                  max={95}
                  step={5}
                  value={vadSensitivity}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVadSensitivity(val);
                    voiceGateRef.current?.setSensitivity(val);
                  }}
                  style={{ width: 64 }}
                />
              </label>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <span className="muted">{t("3D 气泡:")}</span>
            {(["everyone", "friends", "mine"] as const).map((vf) => (
              <button
                key={vf}
                type="button"
                className={chatboxCfg.visibilityFilter === vf ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 6px" }}
                onClick={() => setChatboxCfg((prev) => ({ ...prev, visibilityFilter: vf }))}
              >
                {vf === "mine" ? "仅自己" : vf === "friends" ? "好友" : "所有人"}
              </button>
            ))}
            <button
              type="button"
              className="filter"
              style={{ fontSize: 10, padding: "2px 6px" }}
              onClick={() =>
                setChatboxCfg((prev) => ({
                  ...prev,
                  position: prev.position === "above-head" ? "front" : "above-head",
                }))
              }
            >
              {chatboxCfg.position === "above-head" ? "头顶" : "前方"}
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            {!pureChatMode && onToggleFocusPartnerFace && (
              <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={focusPartnerFace}
                  onChange={(e) => onToggleFocusPartnerFace(e.target.checked)}
                />
                👁️ 聚焦对方脸部
              </label>
            )}
            {onTogglePureChatMode && (
              <button
                type="button"
                className={pureChatMode ? "primary" : "filter"}
                style={{ fontSize: 10, padding: "2px 8px" }}
                onClick={onTogglePureChatMode}
              >
                {pureChatMode ? "🌐 返回 3D" : "📱 纯聊天省电"}
              </button>
            )}
          </div>

          {!pureChatMode && chatTargets.some((t) => t.kind === "avatar") && (
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <span className="muted">聊天对象:</span>
              {chatTargets
                .filter((t) => t.kind === "avatar")
                .slice(0, 3)
                .map((p) => {
                  const partnerLand = partnerLandMap?.[p.id];
                  const offLand = Boolean(currentLandId && partnerLand && partnerLand !== currentLandId);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={activePartnerId === p.id ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 6px", opacity: offLand ? 0.72 : 1 }}
                      onClick={() => onSelectPartner?.(p.id)}
                    >
                      {p.name}
                    </button>
                  );
                })}
            </div>
          )}

          {voiceStatusNote && <div className="muted" style={{ fontSize: 10 }}>{voiceStatusNote}</div>}
        </div>
      )}

      {/* IM Thread Pills (only when in Private IM tab) */}
      {isImTab && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {imThreads.map((t) => (
            <button
              key={t.id}
              type="button"
              className={activeImThread.id === t.id ? "filter active" : "filter"}
              style={{ fontSize: 11, padding: "3px 8px" }}
              onClick={() => {
                setActiveImThreadId(t.id);
                setImThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, unreadCount: 0 } : x)));
              }}
            >
              {t.isGroup ? "👥 " : ""}{t.title}{t.unreadCount > 0 ? ` (${t.unreadCount})` : ""}
            </button>
          ))}
        </div>
      )}

      {/* Clean Message List */}
      <div className="chat-message-list">
        {isImTab ? (
          activeImThread.messages.map((m) => (
            <div key={m.id} className={m.isSelf ? "chat-bubble self" : "chat-bubble"}>
              <div className="chat-bubble-meta">
                <strong>{m.sender}</strong>
                <span>{m.time}</span>
              </div>
              <div className="chat-bubble-text">{m.text}</div>
            </div>
          ))
        ) : localMessages.length === 0 ? (
          <p className="muted" style={{ fontSize: 11, textAlign: "center", margin: "18px 0" }}>
            暂无消息，输入文字即可发送至世界气泡～
          </p>
        ) : (
          localMessages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.isActionNarration
                  ? "chat-bubble action-narration"
                  : msg.isSelf
                    ? "chat-bubble self"
                    : "chat-bubble"
              }
            >
              <div className="chat-bubble-meta">
                <strong>{msg.sender}</strong>
                <span>{msg.time}</span>
              </div>
              {msg.isActionNarration ? (
                <>
                  <div className="chat-bubble-text" style={{ fontStyle: "italic", color: "#d8f99d" }}>
                    * {msg.text} *
                  </div>
                  {msg.dialogue && (
                    <div className="chat-bubble-text" style={{ marginTop: 4 }}>
                      {msg.dialogue}
                    </div>
                  )}
                </>
              ) : (
                <div className="chat-bubble-text">{msg.text}</div>
              )}
              {msg.audioUrl && (
                <audio controls src={msg.audioUrl} style={{ width: "100%", height: 28, marginTop: 4 }} />
              )}
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {/* @ Target Picker Popover */}
      {showMentionMenu && chatTargets.length > 0 && (
        <div className="mention-picker-bar">
          {chatTargets.map((t) => (
            <button
              key={t.id}
              type="button"
              className="filter"
              style={{ fontSize: 10, padding: "3px 7px" }}
              onClick={() => {
                setDraft((prev) => `${prev.replace(/@$/, "")}@${t.name} `);
                setShowMentionMenu(false);
              }}
            >
              {t.kind === "avatar" ? "👤" : "🪑"} @{t.name}
            </button>
          ))}
        </div>
      )}

      {/* Expression Sticker Picker Popover */}
      {showStickerPicker && (
        <div className="mention-picker-bar" style={{ maxHeight: 140, overflowY: "auto" }}>
          {BUILTIN_EXPRESSION_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className="filter"
              style={{ fontSize: 11, padding: "3px 7px" }}
              onClick={() => handleSendStickerPack(pack)}
            >
              {pack.emoji} {pack.name}
            </button>
          ))}
        </div>
      )}

      {/* Single Clean Input Row */}
      <form
        style={{ display: "flex", gap: 6 }}
        onSubmit={(e) => {
          e.preventDefault();
          handleSendText();
        }}
      >
        <input
          type="text"
          className="auth-input"
          style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
          placeholder={
            isImTab
              ? `私信 ${activeImThread.title}...`
              : "输入消息，或 *动作* / @人物…"
          }
          value={draft}
          onChange={(e) => {
            const val = e.target.value;
            setDraft(val);
            if (!isImTab && val.endsWith("@")) setShowMentionMenu(true);
            else if (showMentionMenu && !val.includes("@")) setShowMentionMenu(false);
          }}
        />
        <button
          type="button"
          className={showStickerPicker ? "filter active" : "filter"}
          style={{ fontSize: 14, padding: "4px 9px" }}
          onClick={() => setShowStickerPicker((v) => !v)}
          title="发送表情包"
        >
          🎭
        </button>
        <button type="submit" className="primary" style={{ fontSize: 12, padding: "7px 12px" }}>
          发送
        </button>
      </form>
    </aside>
  );
}
