import { t } from "../../i18n";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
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
    text: "Welcome to WORLD! Type a message, or use *walk over to @Mary and wave* to trigger a 3D action.",
    time: "Just now",
  },
];

export function SocialChatVoicePanel({
  open,
  pureChatMode = false,
  onTogglePureChatMode,
  spaceLabel,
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
  const [messages, setMessages] = useState<SocialChatMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = useState("");
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [voiceScope, setVoiceScope] = useState<SpatialVoiceScope>("nearby");
  const [chatboxCfg, setChatboxCfg] = useState<ChatboxDisplayConfig>(DEFAULT_CHATBOX_CONFIG);
  const [imThreads, setImThreads] = useState<ImThread[]>(INITIAL_IM_THREADS);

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
            lastTime: "Just now",
            unreadCount: 0,
            messages: [
              {
                id: `welcome-${friend.userId}`,
                sender: friend.displayName,
                isSelf: false,
                text: "Your friend request was accepted. You can start chatting now!",
                time: "Just now",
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
        onLiveSubtitleChange?.(`${t("Me")}: ${msg.text}`);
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
                lastTime: "Just now",
                unreadCount: 0,
                messages: [
                  ...t.messages,
                  { id: `im-${Date.now().toString(36)}`, sender: "Me", isSelf: true, text, time: "Just now", attachmentType: "text" },
                ],
              }
            : t,
        ),
      );
    } else {
      appendMessage({ channel: "local", sender: "Me", isSelf: true, text });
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
                  lastTime: "Just now",
                  unreadCount: 0,
                  messages: [
                    ...t.messages,
                    { id: `im-${Date.now().toString(36)}`, sender: "Me", isSelf: true, text: clean, time: "Just now", attachmentType: "text" },
                  ],
                }
              : t,
          ),
        );
        if (!textOverride) setDraft("");
        return;
      }

      appendMessage({
        channel: "local",
        sender: "Me",
        isSelf: true,
        text: clean.slice(0, 144),
      });
      if (!textOverride) {
        setDraft("");
        setShowMentionMenu(false);
      }

      if (clean.includes("你好") || clean.includes("大家好") || clean.includes("合影") || /\b(hello|hi|photo|group photo)\b/i.test(clean)) {
        window.setTimeout(() => {
          appendMessage({
            channel: "local",
            sender: "Seed-san",
            isSelf: false,
            text: clean.includes("合影") || /\b(photo|group photo)\b/i.test(clean)
              ? t("Sure! I will pose—tap Photo to take the picture ✨")
              : `${t("Hello! Welcome to")} ${spaceLabel}. ${t("Let us chat together!")}` ,
          });
        }, 700);
      }
    },
    [draft, channel, activeImThread.id, appendMessage, spaceLabel],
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
      setVoiceStatusNote(t("Voice chat disconnected"));
      onNotice?.(t("🎙️ Space voice chat closed"));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicActive(true);
      setVoiceStatusNote(t("Preview mode: voice status is on"));
      onNotice?.(t("🎙️ Space voice chat started"));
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
      setVoiceStatusNote(`${t("Space voice connected")} (${spatialRangeM}m · ${t("voice-activated transmission only")})`);
      onNotice?.(t("🎙️ Space voice chat started (voice-activated transmission only)"));
    } catch {
      setMicActive(true);
      setVoiceStatusNote(t("Microphone permission denied; preview voice mode is active"));
      onNotice?.(t("🎙️ Preview voice mode started"));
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
        setVoiceStatusNote(t("Microphone access is unavailable"));
        return;
      }
    }
    if (!stream || typeof MediaRecorder === "undefined") {
      setVoiceStatusNote(t("This browser does not support voice clip recording"));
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
          sender: "Me",
          isSelf: true,
          text: `${t("Voice message")} (${dur}″)`,
          audioUrl,
          audioDurationSec: dur,
        });
      };
      rec.start();
      setRecordingClip(true);
      setVoiceStatusNote(t("Recording… click again to send"));
    } catch {
      setVoiceStatusNote(t("Failed to start voice recording"));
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
      aria-label="Chat Panel"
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
              {t("← Return to 3D Mode")}
            </button>
          ) : (
            <strong title={t("Chat")}>💬</strong>
          )}
          <button
            type="button"
            className={channel === "local" ? "filter active" : "filter"}
            style={{ fontSize: 13, padding: "3px 9px" }}
            title={t("World Chatbox")}
            aria-label={t("World Chatbox")}
            onClick={() => setChannel("local")}
          >
            💬
          </button>
          <button
            type="button"
            className={isImTab ? "filter active" : "filter"}
            style={{ fontSize: 13, padding: "3px 9px" }}
            title={t("Private IM")}
            aria-label={t("Private IM")}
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
            title={micActive ? t("Turn off voice chat") : t("Turn on spatial voice chat")}
          >
            {micActive ? (micMuted ? "🔇" : vadOnlySpeak ? (vadSpeaking ? "🗣️ Transmitting" : "🤫 Standby") : "🎙️ Voice connected") : "🎙️"}
          </button>
          <button
            type="button"
            className={showSettings ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "4px 7px" }}
            onClick={() => setShowSettings((v) => !v)}
            title={t("Voice & Chat Settings")}
          >
            ⚙️
          </button>
          {!pureChatMode && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t("Close chat panel")}>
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
            <span className="muted">{t("Voice range:")}</span>
            {(
              [
                { id: "nearby", label: "Nearby" },
                { id: "private", label: "Private" },
                { id: "group", label: "Group" },
              ] as const
            ).map((vs) => (
              <button
                key={vs.id}
                type="button"
                className={voiceScope === vs.id ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 7px" }}
                onClick={() => setVoiceScope(vs.id)}
              >
                {t(vs.label)}
              </button>
            ))}
            {micActive && (
              <button
                type="button"
                className={micMuted ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 7px" }}
                onClick={toggleMute}
              >
                {micMuted ? "🔇 Muted" : "🔊 Mic on"}
              </button>
            )}
            <button
              type="button"
              className={recordingClip ? "primary" : "filter"}
              style={{ fontSize: 10, padding: "2px 7px", marginLeft: "auto" }}
              onClick={() => void toggleRecordVoiceClip()}
            >
              {recordingClip ? "⏹ Send voice clip" : "⏺ Record voice clip"}
            </button>
          </div>

          {micActive && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span className="muted">{t("Volume")}</span>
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
              {vadOnlySpeak ? "🗣️ Voice-activated transmission" : "🎙️ Always-on microphone"}
            </button>
            {vadOnlySpeak && (
              <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
                <span className="muted">{t("Sensitivity")} {vadSensitivity}%</span>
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
            <span className="muted">{t("3D Chat Bubbles:")}</span>
            {(["everyone", "friends", "mine"] as const).map((vf) => (
              <button
                key={vf}
                type="button"
                className={chatboxCfg.visibilityFilter === vf ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "2px 6px" }}
                onClick={() => setChatboxCfg((prev) => ({ ...prev, visibilityFilter: vf }))}
              >
                {vf === "mine" ? "Only me" : vf === "friends" ? "Friends" : "Everyone"}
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
              {chatboxCfg.position === "above-head" ? "Above head" : "In front"}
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
                {t("👁️ Focus on partner's face")}
              </label>
            )}
            {onTogglePureChatMode && (
              <button
                type="button"
                className={pureChatMode ? "primary" : "filter"}
                style={{ fontSize: 10, padding: "2px 8px" }}
                onClick={onTogglePureChatMode}
              >
                {pureChatMode ? "🌐 Return to 3D" : "📱 Low-power text chat"}
              </button>
            )}
          </div>

          {!pureChatMode && chatTargets.some((t) => t.kind === "avatar") && (
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <span className="muted">{t("Chat with:")}</span>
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
                <strong>{m.sender === "Me" ? t("Me") : m.sender}</strong>
                <span>{t(m.time)}</span>
              </div>
              <div className="chat-bubble-text">{t(m.text)}</div>
            </div>
          ))
        ) : localMessages.length === 0 ? (
          <p className="muted" style={{ fontSize: 11, textAlign: "center", margin: "18px 0" }}>
            {t("No messages yet. Type a message to send it to the world chat bubble.")}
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
                <strong>{msg.sender === "Me" ? t("Me") : msg.sender}</strong>
                <span>{t(msg.time)}</span>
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
                <div className="chat-bubble-text">{t(msg.text)}</div>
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
              ? `${t("Message")} ${activeImThread.title}...`
              : t("Type a message, or *an action* / @someone…")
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
          title={t("Send expression sticker")}
        >
          🎭
        </button>
        <button type="submit" className="primary" style={{ fontSize: 12, padding: "7px 12px" }}>
          {t("Send")}
        </button>
      </form>
    </aside>
  );
}
