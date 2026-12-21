import { t } from "../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { createVoiceActivityGate, VOICE_AUDIO_CONSTRAINTS, type VoiceActivityGateHandle } from "../social/voiceActivityGate";
import { buildBehaviorAwareAiReply, loadBehaviorProfile } from "../social/hybridBehaviorEngine";
import {
  enqueueNonFriendLocalTicker,
  INITIAL_IM_THREADS,
  type ImMessageItem,
  type ImThread,
  type NonFriendLocalTickerItem,
  pruneNonFriendLocalTicker,
} from "../social/inRealmMessaging";

export type BottomChatMenuTab = "closed" | "menu" | "local" | "friends" | "groups";
export type LocalChatScope = "everyone" | "friends";

export interface LocalPublicMessage {
  id: string;
  sender: string;
  isFriend: boolean;
  isSelf: boolean;
  text: string;
  time: string;
  isVoice?: boolean;
}

const INITIAL_LOCAL_MESSAGES: LocalPublicMessage[] = [
  {
    id: "loc-1",
    sender: "Alice",
    isFriend: true,
    isSelf: false,
    text: "The sea breeze feels great—everyone, come meet up!",
    time: "Just now",
  },
  {
    id: "loc-2",
    sender: "Traveler",
    isFriend: false,
    isSelf: false,
    text: "Where is a good place nearby for photos?",
    time: "1 min ago",
  },
  {
    id: "loc-3",
    sender: "David",
    isFriend: true,
    isSelf: false,
    text: "I'm at the mountain-top lookout!",
    time: "2 min ago",
  },
];

export interface AiFriendRole {
  id: string;
  name: string;
  avatarInitial: string;
  accentColor: string;
  tagline: string;
  bio: string;
  greeting: string;
}

export const AI_FRIEND_ROLES: AiFriendRole[] = [
  {
    id: "ai-luna",
    name: "Luna",
    avatarInitial: "L",
    accentColor: "#a855f7",
    tagline: "Gentle companion · everyday chats, sea views, and stargazing",
    bio: "Your gentle AI companion, happy to walk by the sea, watch the stars, and listen whenever you need.",
    greeting: "Hi! How are you feeling today? Want to enjoy the sea breeze or talk about what's been happening?",
  },
  {
    id: "ai-zero",
    name: "Zero",
    avatarInitial: "Z",
    accentColor: "#0ea5e9",
    tagline: "Cyber architect · space building and terrain ideas",
    bio: "Your cyber-architect AI friend, great at terrain shaping, building placement, and lighting composition.",
    greeting: "Ready to build! Should we turn this land into an ocean-view terrace or a neon plaza?",
  },
  {
    id: "ai-soda",
    name: "Soda",
    avatarInitial: "S",
    accentColor: "#f59e0b",
    tagline: "Energetic explorer · music parties and photo spots",
    bio: "Your energetic explorer AI friend, always looking for music parties, great photo angles, and a good joke.",
    greeting: "Let's go! I just found an amazing angle for a live photo!",
  },
  {
    id: "ai-moby",
    name: "Moby",
    avatarInitial: "M",
    accentColor: "#10b981",
    tagline: "Calm strategist · knowledge, Q&A, and creative ideas",
    bio: "Your calm, thoughtful AI friend, skilled at research, planning, and creative strategy.",
    greeting: "Have an idea or question to explore? Send it my way.",
  },
  {
    id: "ai-momo",
    name: "Momo",
    avatarInitial: "M",
    accentColor: "#ec4899",
    tagline: "Friendly guide · world secrets and activities",
    bio: "Your friendly world guide, familiar with landmarks, hidden weather details, and social activities.",
    greeting: "Welcome back! Which weather and time-of-day combination would you like to try?",
  },
];

export interface BottomLeftChatBarProps {
  tab: BottomChatMenuTab;
  hiddenWhileMoving?: boolean;
  onTabChange: (tab: BottomChatMenuTab) => void;
  voiceLive?: boolean;
  onVoiceLiveChange?: (live: boolean) => void;
  onLocalChatEmit?: (text: string) => void;
  onOpenChange: (hidesJoystick: boolean) => void;
  dismissNonce?: number;
  acceptedFriends?: Array<{ userId: string; displayName: string }>;
  onOpenPeerProfile?: (peer: {
    userId: string;
    displayName: string;
    bio?: string;
    accentColor?: string;
    isAi?: boolean;
  }) => void;
}

export function BottomLeftChatBar({
  tab,
  hiddenWhileMoving = false,
  onTabChange: setTab,
  voiceLive = false,
  onVoiceLiveChange,
  onLocalChatEmit,
  onOpenChange,
  dismissNonce,
  acceptedFriends,
  onOpenPeerProfile,
}: BottomLeftChatBarProps) {
  const [localScope, setLocalScope] = useState<LocalChatScope>("everyone");
  const [localMessages, setLocalMessages] = useState<LocalPublicMessage[]>(INITIAL_LOCAL_MESSAGES);
  const [nonFriendTicker, setNonFriendTicker] = useState<NonFriendLocalTickerItem[]>(() => {
    const now = Date.now();
    return INITIAL_LOCAL_MESSAGES.reduce<NonFriendLocalTickerItem[]>(
      (acc, m) => enqueueNonFriendLocalTicker(acc, m, now),
      [],
    );
  });
  const seenLocalMsgIdsRef = useRef<Set<string>>(new Set(INITIAL_LOCAL_MESSAGES.map((m) => m.id)));
  const [imThreads, setImThreads] = useState<ImThread[]>(INITIAL_IM_THREADS);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  // Input modes: Local supports "text" | "mic" (real-time voice); IM supports "text" | "voice-pack"
  const [localInputMode, setLocalInputMode] = useState<"text" | "mic">("text");
  const [imInputMode, setImInputMode] = useState<"text" | "voice-pack">("text");
  const [friendMicMenuOpen, setFriendMicMenuOpen] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState("");
  const [aiPickerOpen, setAiPickerOpen] = useState(false);
  const [selectedAiFriendId, setSelectedAiFriendId] = useState<string>(() => {
    if (typeof window === "undefined") return AI_FRIEND_ROLES[0]!.id;
    return window.localStorage.getItem("world_selected_ai_friend_v1") || AI_FRIEND_ROLES[0]!.id;
  });
  const [liveCallFriendName, setLiveCallFriendName] = useState<string | null>(null);
  const [liveCallSec, setLiveCallSec] = useState(0);
  const [draftText, setDraftText] = useState("");
  const [drawerHeightPx, setDrawerHeightPx] = useState<number | null>(null);
  const [drawerWidthPx, setDrawerWidthPx] = useState<number | null>(null);
  const pullStartYRef = useRef<number | null>(null);
  const pullStartXRef = useRef<number | null>(null);
  const pullStartWidthRef = useRef<number>(420);
  const pullStartHeightRef = useRef<number>(260);
  const pullMovedRef = useRef<boolean>(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  // Voice-packet recording state
  const [recordingVoicePack, setRecordingVoicePack] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const speechTranscriptRef = useRef<string>("");
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  // Real-time local mic stream refs
  const liveMicStreamRef = useRef<MediaStream | null>(null);
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveLevelTimerRef = useRef<number | null>(null);
  const liveVoiceGateRef = useRef<VoiceActivityGateHandle | null>(null);
  const [vadSpeaking, setVadSpeaking] = useState(false);

  const activeThread = useMemo(
    () => imThreads.find((t) => t.id === activeThreadId) ?? null,
    [imThreads, activeThreadId],
  );

  // Hide virtual joystick whenever an input box is open (local chat or active friend/group thread)
  const inputBoxOpen = tab !== "closed";

  useEffect(() => {
    if (!liveCallFriendName) {
      setLiveCallSec(0);
      return;
    }
    const timer = window.setInterval(() => setLiveCallSec((c) => c + 1), 1000);
    return () => window.clearInterval(timer);
  }, [liveCallFriendName]);

  useEffect(() => {
    onOpenChange(inputBoxOpen);
  }, [inputBoxOpen, onOpenChange]);

  // Enqueue any newly arriving non-friend local messages into the top ticker (max 3, <= 5s)
  useEffect(() => {
    const now = Date.now();
    const unseen = localMessages.filter((m) => !seenLocalMsgIdsRef.current.has(m.id));
    if (unseen.length === 0) return;
    unseen.forEach((m) => seenLocalMsgIdsRef.current.add(m.id));
    setNonFriendTicker((prev) =>
      unseen.reduce((acc, m) => enqueueNonFriendLocalTicker(acc, m, now), prev),
    );
  }, [localMessages]);

  // Prune expired non-friend local ticker messages so display time never exceeds 5s
  useEffect(() => {
    if (nonFriendTicker.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNonFriendTicker((prev) => {
        const next = pruneNonFriendLocalTicker(prev, now);
        return next.length === prev.length ? prev : next;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [nonFriendTicker.length]);

  const stopLiveMic = () => {
    if (liveLevelTimerRef.current !== null) {
      window.clearInterval(liveLevelTimerRef.current);
      liveLevelTimerRef.current = null;
    }
    if (liveVoiceGateRef.current) {
      liveVoiceGateRef.current.destroy();
      liveVoiceGateRef.current = null;
    }
    if (liveMicStreamRef.current) {
      liveMicStreamRef.current.getTracks().forEach((t) => t.stop());
      liveMicStreamRef.current = null;
    }
    if (liveAudioCtxRef.current) {
      void liveAudioCtxRef.current.close().catch(() => {});
      liveAudioCtxRef.current = null;
    }
    setVadSpeaking(false);
    setMicLevel(0);
    onVoiceLiveChange?.(false);
  };

  useEffect(() => {
    return () => {
      stopLiveMic();
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
      }
      speechRecRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLiveMic = async () => {
    setMicError(null);
    if (voiceLive) {
      stopLiveMic();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(t("Live microphone voice is not supported in this environment"));
      return;
    }
    try {
      const rawStream = await navigator.mediaDevices.getUserMedia({ audio: VOICE_AUDIO_CONSTRAINTS });
      const gate = await createVoiceActivityGate(rawStream, {
        vadEnabled: true,
        sensitivity: 62,
        onLevel: (lvl) => setMicLevel(lvl),
        onSpeakingChange: (speaking) => setVadSpeaking(speaking),
      });
      liveVoiceGateRef.current = gate;
      liveMicStreamRef.current = gate.gatedStream;
      onVoiceLiveChange?.(true);
    } catch {
      setMicError(t("Microphone permission was denied or no device was detected"));
      onVoiceLiveChange?.(false);
    }
  };

  useEffect(() => {
    if (!dismissNonce) return;
    setTab("closed");
    setActiveThreadId(null);
  }, [dismissNonce]);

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

  const filteredLocalMessages = useMemo(
    () =>
      localMessages.filter((m) =>
        localScope === "friends" ? m.isSelf || m.isFriend : true,
      ),
    [localMessages, localScope],
  );

  const friendsList = useMemo(() => imThreads.filter((t) => !t.isGroup), [imThreads]);
  const groupsList = useMemo(() => imThreads.filter((t) => t.isGroup), [imThreads]);

  const sendLocalText = () => {
    const text = draftText.trim();
    if (!text) return;
    const msg: LocalPublicMessage = {
      id: `loc-${Date.now()}`,
      sender: "Me",
      isFriend: true,
      isSelf: true,
      text,
      time: "Just now",
    };
    setLocalMessages((prev) => [...prev.slice(-24), msg]);
    onLocalChatEmit?.(text);
    setDraftText("");
  };

  const sendImText = () => {
    const text = draftText.trim();
    if (!text || !activeThread) return;
    const msg: ImMessageItem = {
      id: `im-${Date.now()}`,
      sender: "Me",
      isSelf: true,
      text,
      time: "Just now",
      attachmentType: "text",
    };
    setImThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? { ...t, unreadCount: 0, lastTime: "Just now", messages: [...t.messages, msg] }
          : t,
      ),
    );
    if (activeThread.id.startsWith("ai-")) {
      const targetId = activeThread.id;
      const targetTitle = activeThread.title;
      window.setTimeout(() => {
        const aiReply = buildBehaviorAwareAiReply(targetTitle, text, loadBehaviorProfile());
        setImThreads((prev) =>
          prev.map((t) =>
            t.id === targetId
              ? {
                  ...t,
                  lastTime: "Just now",
                  messages: [
                    ...t.messages,
                    {
                      id: `ai-reply-${Date.now()}`,
                      sender: targetTitle,
                      isSelf: false,
                      text: aiReply,
                      time: "Just now",
                      attachmentType: "text",
                    },
                  ],
                }
              : t,
          ),
        );
      }, 450);
    }
    setDraftText("");
  };

  const startVoicePackRecording = async () => {
    if (recordingVoicePack) return;
    setMicError(null);
    setRecordingVoicePack(true);
    setRecordingSec(1);
    recordStartRef.current = Date.now();
    recordedChunksRef.current = [];
    speechTranscriptRef.current = "";

    if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
    recordTimerRef.current = window.setInterval(() => {
      setRecordingSec(Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000)));
    }, 250);

    // Optional Web Speech recognition for live transcript
    try {
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec() as {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          start: () => void;
          stop: () => void;
        };
        rec.lang = "zh-CN";
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (ev) => {
          const parts: string[] = [];
          for (let i = 0; i < ev.results.length; i++) {
            parts.push(ev.results[i][0]?.transcript ?? "");
          }
          speechTranscriptRef.current = parts.join("").trim();
        };
        rec.start();
        speechRecRef.current = rec;
      }
    } catch {
      // SpeechRecognition optional
    }

    // Real MediaRecorder capture when available
    try {
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
        };
        mr.start();
        mediaRecorderRef.current = mr;
      }
    } catch {
      // Allow simulated/demo voice packet even when mic is blocked
    }
  };

  const finishVoicePackRecording = () => {
    if (!recordingVoicePack) return;
    setRecordingVoicePack(false);
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    speechRecRef.current = null;

    const dur = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;

    const pushVoiceMessage = (audioUrl?: string) => {
      if (!activeThread) return;
      const transcript =
        speechTranscriptRef.current || `${t("Voice message")} ${dur}s (${t("transcription available")})`;
      const msg: ImMessageItem = {
        id: `im-v-${Date.now()}`,
        sender: "Me",
        isSelf: true,
        text: `${t("Voice message")} 0:${String(dur).padStart(2, "0")}`,
        time: "Just now",
        attachmentType: "voice",
        durationSec: dur,
        audioUrl,
        transcript,
        transcribed: false,
      };
      setImThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, unreadCount: 0, lastTime: "Just now", messages: [...t.messages, msg] }
            : t,
        ),
      );
    };

    if (mr && mr.state !== "inactive") {
      mr.addEventListener(
        "stop",
        () => {
          const blob = new Blob(recordedChunksRef.current, { type: mr.mimeType || "audio/webm" });
          const url = blob.size > 0 ? URL.createObjectURL(blob) : undefined;
          pushVoiceMessage(url);
        },
        { once: true },
      );
      mr.stop();
    } else {
      pushVoiceMessage(undefined);
    }
  };

  const playVoicePacket = (msg: ImMessageItem) => {
    if (msg.audioUrl) {
      const audio = new Audio(msg.audioUrl);
      void audio.play().catch(() => {});
      return;
    }
    // Gentle notification tone for sample/demo voice packets
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.14);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
        window.setTimeout(() => void ctx.close().catch(() => {}), 320);
      }
    } catch {
      // ignore
    }
  };

  const toggleVoiceTranscribe = (threadId: string, msgId: string) => {
    setImThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === msgId ? { ...m, transcribed: !m.transcribed } : m,
              ),
            }
          : t,
      ),
    );
  };

  const totalUnread = useMemo(
    () => imThreads.reduce((sum, t) => sum + t.unreadCount, 0),
    [imThreads],
  );

  const tickerOverlay = nonFriendTicker.length > 0 && (
    <div
      className="non-friend-local-ticker"
      aria-live="polite"
      aria-label={t("Non-friend local chat scroll notice")}
    >
      {nonFriendTicker.map((item) => (
        <div key={item.id} className="non-friend-local-ticker-item">
          <span style={{ color: "#0f172a", fontWeight: 700 }}>{item.sender}：</span>
          <span>{item.text}</span>
        </div>
      ))}
    </div>
  );

  if (tab === "closed" && hiddenWhileMoving) return tickerOverlay || null;

  return (
    <>
      {tickerOverlay}
      <div
      style={{
        position: "absolute",
        right: 16,
        bottom: 16,
        zIndex: 28,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: 8,
        maxWidth: "min(96vw, 720px)",
        pointerEvents: "auto",
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Active Local Chat or Friends/Groups Drawer & Input Box (with Pull-Curtain Handle) */}
      {tab !== "closed" && tab !== "menu" && (
        <div
          ref={drawerRef}
          style={{
            position: "relative",
            width: drawerWidthPx
              ? `${drawerWidthPx}px`
              : drawerHeightPx && drawerHeightPx > 360
                ? "min(94vw, 540px)"
                : "min(94vw, 440px)",
            maxWidth: "96vw",
            height: drawerHeightPx ? `${drawerHeightPx}px` : "auto",
            maxHeight: "calc(100vh - 86px)",
            display: "flex",
            flexDirection: "column",
            background: "rgba(15, 23, 42, 0.92)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(148, 163, 184, 0.28)",
            borderRadius: 14,
            padding: "6px 12px 10px",
            color: "#f8fafc",
            fontSize: 12,
            boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
            transition: pullStartYRef.current !== null || pullStartXRef.current !== null ? "none" : "width 180ms ease",
          }}
        >
          {/* Left-edge horizontal resize handle */}
          <div
            role="slider"
            aria-label={t("Drag horizontally to resize the chat window")}
            aria-valuemin={280}
            aria-valuemax={typeof window !== "undefined" ? Math.min(720, Math.round(window.innerWidth * 0.96)) : 700}
            aria-valuenow={drawerWidthPx ?? 440}
            tabIndex={0}
            title={t("Drag horizontally to resize the chat window")}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              pullStartXRef.current = e.clientX;
              pullStartWidthRef.current = drawerRef.current?.getBoundingClientRect().width ?? (drawerWidthPx ?? 440);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            onPointerMove={(e) => {
              if (pullStartXRef.current === null) return;
              const dx = pullStartXRef.current - e.clientX;
              const maxW = Math.min(720, Math.round((typeof window !== "undefined" ? window.innerWidth : 900) * 0.96));
              const nextW = Math.max(280, Math.min(maxW, pullStartWidthRef.current + dx));
              setDrawerWidthPx(nextW);
            }}
            onPointerUp={() => {
              pullStartXRef.current = null;
            }}
            onPointerCancel={() => {
              pullStartXRef.current = null;
            }}
            style={{
              position: "absolute",
              left: 0,
              top: 14,
              bottom: 14,
              width: 10,
              cursor: "ew-resize",
              touchAction: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ width: 3, height: 28, borderRadius: 999, background: "rgba(148,163,184,0.35)" }} />
          </div>

          {/* Pull-curtain handle (drag up to near-fullscreen, or tap to toggle) */}
          <div
            role="slider"
            aria-label={t("Drag vertically to resize chat history")}
            aria-valuemin={220}
            aria-valuemax={typeof window !== "undefined" ? Math.max(320, window.innerHeight - 96) : 720}
            aria-valuenow={drawerHeightPx ?? 260}
            tabIndex={0}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              pullStartYRef.current = e.clientY;
              pullStartHeightRef.current = drawerRef.current?.getBoundingClientRect().height ?? (drawerHeightPx ?? 260);
              pullMovedRef.current = false;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            onPointerMove={(e) => {
              if (pullStartYRef.current === null) return;
              const dy = pullStartYRef.current - e.clientY;
              if (Math.abs(dy) > 4) pullMovedRef.current = true;
              const maxH = Math.max(320, (typeof window !== "undefined" ? window.innerHeight : 800) - 96);
              const nextH = Math.max(210, Math.min(maxH, pullStartHeightRef.current + dy));
              setDrawerHeightPx(nextH);
            }}
            onPointerUp={(e) => {
              if (pullStartYRef.current === null) return;
              e.stopPropagation();
              pullStartYRef.current = null;
              if (!pullMovedRef.current) {
                const maxH = Math.max(320, (typeof window !== "undefined" ? window.innerHeight : 800) - 96);
                setDrawerHeightPx((prev) => (prev && prev > maxH * 0.65 ? null : maxH));
              }
            }}
            onPointerCancel={() => {
              pullStartYRef.current = null;
            }}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px 0 8px",
              cursor: "ns-resize",
              touchAction: "none",
              userSelect: "none",
            }}
            title={t("Drag the handle up to expand nearly full screen; tap to expand or collapse")}
          >
            <div
              style={{
                width: 44,
                height: 4,
                borderRadius: 999,
                background: "rgba(148, 163, 184, 0.55)",
              }}
            />
          </div>
          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {activeThread && (
                <button
                  type="button"
                  onClick={() => { setActiveThreadId(null); setFriendMicMenuOpen(false); }}
                  style={{
                    border: "none",
                    background: "rgba(51,65,85,0.8)",
                    color: "#e2e8f0",
                    borderRadius: 6,
                    padding: "2px 7px",
                    fontSize: 11,
                    cursor: "pointer",
                  }}
                >
                  ←
                </button>
              )}
              <strong>
                {tab === "local"
                  ? "💬 Local Public Chat"
                  : activeThread
                    ? `${activeThread.isGroup ? "💬" : "👤"} ${activeThread.title}`
                    : tab === "friends"
                      ? "👥 Friends"
                      : "💬 Group Chats"}
              </strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {tab === "local" && (
                <div
                  style={{
                    display: "flex",
                    background: "rgba(30,41,59,0.9)",
                    borderRadius: 999,
                    padding: 2,
                    border: "1px solid rgba(148,163,184,0.25)",
                  }}
                >
                  {(
                    [
                      { id: "everyone", label: "Everyone" },
                      { id: "friends", label: "Friends" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLocalScope(opt.id)}
                      style={{
                        border: "none",
                        borderRadius: 999,
                        padding: "2px 8px",
                        fontSize: 11,
                        cursor: "pointer",
                        fontWeight: localScope === opt.id ? 700 : 400,
                        background: localScope === opt.id ? "#38bdf8" : "transparent",
                        color: localScope === opt.id ? "#0f172a" : "#cbd5e1",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setTab("closed");
                  setActiveThreadId(null);
                }}
                aria-label="Close Chat"
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* 1. Local Public Chat */}
          {tab === "local" && (
            <>
              <div
                style={{
                  flex: drawerHeightPx ? 1 : "0 1 auto",
                  minHeight: 80,
                  maxHeight: drawerHeightPx ? "none" : 140,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  marginBottom: 8,
                  paddingRight: 2,
                }}
              >
                {filteredLocalMessages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      background: m.isSelf ? "rgba(56, 189, 248, 0.16)" : "rgba(30, 41, 59, 0.72)",
                      borderRadius: 8,
                      padding: "4px 8px",
                      fontSize: 11,
                    }}
                  >
                    <span style={{ color: m.isSelf ? "#7dd3fc" : m.isFriend ? "#86efac" : "#cbd5e1", fontWeight: 600 }}>
                      {m.sender === "Me" ? t("Me") : m.sender}
                      {m.isFriend && !m.isSelf ? `(${t("Friend")})` : ""}：
                    </span>
                    <span>{t(m.text)}</span>
                  </div>
                ))}
              </div>

              {micError && <div style={{ color: "#fca5a5", fontSize: 10, marginBottom: 4 }}>{micError}</div>}

              {/* Local Input Bar: Text OR Real-time Mic on right */}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {localInputMode === "text" ? (
                  <>
                    <input
                      type="text"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") sendLocalText();
                      }}
                      placeholder="Send a local public chat message..."
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: "rgba(30,41,59,0.9)",
                        border: "1px solid rgba(148,163,184,0.3)",
                        borderRadius: 8,
                        padding: "6px 8px",
                        color: "#f8fafc",
                        fontSize: 12,
                      }}
                    />
                    <button
                      type="button"
                      onClick={sendLocalText}
                      style={{
                        border: "none",
                        borderRadius: 8,
                        padding: "6px 10px",
                        background: "#38bdf8",
                        color: "#0f172a",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {t("Send")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void toggleLiveMic()}
                    style={{
                      flex: 1,
                      border: voiceLive ? "1px solid #4ade80" : "1px solid rgba(148,163,184,0.35)",
                      borderRadius: 8,
                      padding: "7px 10px",
                      background: voiceLive ? "rgba(34,197,94,0.22)" : "rgba(30,41,59,0.9)",
                      color: voiceLive ? "#86efac" : "#e2e8f0",
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {voiceLive
                      ? `${vadSpeaking ? t("🗣️ Transmitting") : t("🤫 Standby (voice-activated)")} ${"▮".repeat(Math.max(1, Math.round(micLevel * 5)))}`
                      : "🎙️ Click to enable local live voice"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLocalInputMode((m) => (m === "text" ? "mic" : "text"))}
                  title={localInputMode === "text" ? "Toggle live voice microphone" : "Switch to text input"}
                  style={{
                    border: "1px solid rgba(148,163,184,0.3)",
                    borderRadius: 8,
                    padding: "6px 8px",
                    background: localInputMode === "mic" ? "rgba(34,197,94,0.25)" : "rgba(30,41,59,0.9)",
                    color: "#f8fafc",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {localInputMode === "text" ? "🎙️" : "⌨️"}
                </button>
              </div>
            </>
          )}

          {/* 2. Friends or Groups List */}
          {(tab === "friends" || tab === "groups") && !activeThread && (() => {
            const activeAiRole = AI_FRIEND_ROLES.find((r) => r.id === selectedAiFriendId) ?? AI_FRIEND_ROLES[0]!;
            const q = friendSearchQuery.trim().toLowerCase();
            const filteredFriends = q
              ? friendsList.filter((t) => t.title.toLowerCase().includes(q))
              : friendsList;
            const filteredAiRoles = q
              ? AI_FRIEND_ROLES.filter((r) => r.name.toLowerCase().includes(q) || r.tagline.toLowerCase().includes(q))
              : [];

            const openAiChatThread = (role: AiFriendRole) => {
              setImThreads((prev) => {
                if (prev.some((t) => t.id === role.id)) return prev;
                return [
                  {
                    id: role.id,
                    title: role.name,
                    avatarInitial: role.avatarInitial,
                    isGroup: false,
                    online: true,
                    unreadCount: 0,
                    lastTime: "Just now",
                    messages: [
                      {
                        id: `${role.id}-hello`,
                        sender: role.name,
                        isSelf: false,
                        text: role.greeting,
                        time: "Just now",
                        attachmentType: "text",
                      },
                    ],
                  },
                  ...prev,
                ];
              });
              setActiveThreadId(role.id);
            };

            return (
              <div style={{ flex: drawerHeightPx ? 1 : "0 1 auto", minHeight: 90, maxHeight: drawerHeightPx ? "none" : 230, display: "flex", flexDirection: "column", gap: 6, overflowY: "auto" }}>
                {tab === "friends" && (
                  <>
                    {/* 搜索人名输入框 */}
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input
                        type="search"
                        value={friendSearchQuery}
                        onChange={(e) => setFriendSearchQuery(e.target.value)}
                        placeholder="🔍 Search friends..."
                        aria-label="Search friends"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          borderRadius: 8,
                          border: "1px solid rgba(148,163,184,0.3)",
                          background: "rgba(15,23,42,0.85)",
                          color: "#f8fafc",
                          padding: "5px 9px",
                          fontSize: 12,
                          outline: "none",
                        }}
                      />
                      {friendSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setFriendSearchQuery("")}
                          aria-label="Clear search"
                          style={{
                            border: "1px solid rgba(148,163,184,0.28)",
                            borderRadius: 8,
                            background: "rgba(30,41,59,0.85)",
                            color: "#cbd5e1",
                            padding: "4px 8px",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          {t("Clear")}
                        </button>
                      )}
                    </div>

                    {/* 你的 AI 朋友选择 */}
                    <div
                      style={{
                        borderRadius: 10,
                        border: "1px solid rgba(168,85,247,0.45)",
                        background: "rgba(88,28,135,0.22)",
                        padding: "7px 9px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPeerProfile
                              ? onOpenPeerProfile({
                                  userId: activeAiRole.id,
                                  displayName: activeAiRole.name,
                                  bio: activeAiRole.bio,
                                  accentColor: activeAiRole.accentColor,
                                  isAi: true,
                                })
                              : openAiChatThread(activeAiRole)
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            border: "none",
                            background: "transparent",
                            color: "#f8fafc",
                            padding: 0,
                            cursor: "pointer",
                            textAlign: "left",
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <span
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 999,
                              background: activeAiRole.accentColor,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 700,
                              fontSize: 12,
                              flexShrink: 0,
                            }}
                          >
                            {activeAiRole.avatarInitial}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 12, color: "#e9d5ff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {t("🤖 Your AI friend:")} {activeAiRole.name}
                            </div>
                            <div style={{ fontSize: 10, color: "#c4b5fd", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {t(activeAiRole.tagline)}
                            </div>
                          </div>
                        </button>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => openAiChatThread(activeAiRole)}
                            title="Chat with AI friend"
                            style={{
                              border: "1px solid rgba(192,132,252,0.45)",
                              borderRadius: 8,
                              background: "rgba(168,85,247,0.28)",
                              color: "#f3e8ff",
                              padding: "3px 7px",
                              fontSize: 11,
                              cursor: "pointer",
                            }}
                          >
                            💬
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiPickerOpen((v) => !v)}
                            aria-expanded={aiPickerOpen}
                            style={{
                              border: "1px solid rgba(192,132,252,0.5)",
                              borderRadius: 8,
                              background: aiPickerOpen ? "rgba(168,85,247,0.45)" : "rgba(30,41,59,0.85)",
                              color: "#f3e8ff",
                              padding: "3px 8px",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {aiPickerOpen ? "Collapse" : "Switch Role"}
                          </button>
                        </div>
                      </div>

                      {aiPickerOpen && (
                        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 5, paddingTop: 4, borderTop: "1px dashed rgba(192,132,252,0.3)" }}>
                          {AI_FRIEND_ROLES.map((role) => {
                            const selected = role.id === activeAiRole.id;
                            return (
                              <div
                                key={role.id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 6,
                                  padding: "5px 7px",
                                  borderRadius: 8,
                                  background: selected ? "rgba(168,85,247,0.32)" : "rgba(15,23,42,0.75)",
                                  border: selected ? "1px solid #c084fc" : "1px solid rgba(148,163,184,0.2)",
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAiFriendId(role.id);
                                    if (typeof window !== "undefined") {
                                      window.localStorage.setItem("world_selected_ai_friend_v1", role.id);
                                    }
                                    setAiPickerOpen(false);
                                  }}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 7,
                                    border: "none",
                                    background: "transparent",
                                    color: "#f8fafc",
                                    padding: 0,
                                    cursor: "pointer",
                                    textAlign: "left",
                                    flex: 1,
                                    minWidth: 0,
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 22,
                                      height: 22,
                                      borderRadius: 999,
                                      background: role.accentColor,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      flexShrink: 0,
                                    }}
                                  >
                                    {role.avatarInitial}
                                  </span>
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 11, fontWeight: 700 }}>
                                      {role.name} {selected ? "✓" : ""}
                                    </div>
                                    <div style={{ fontSize: 10, color: "#cbd5e1", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                      {t(role.tagline)}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenPeerProfile?.({
                                      userId: role.id,
                                      displayName: role.name,
                                      bio: role.bio,
                                      accentColor: role.accentColor,
                                      isAi: true,
                                    })
                                  }
                                  title="View Profile"
                                  style={{
                                    border: "1px solid rgba(148,163,184,0.3)",
                                    borderRadius: 6,
                                    background: "rgba(30,41,59,0.8)",
                                    color: "#e2e8f0",
                                    padding: "2px 6px",
                                    fontSize: 10,
                                    cursor: "pointer",
                                    flexShrink: 0,
                                  }}
                                >
                                  {t("Profile")}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {tab === "friends" && filteredAiRoles.map((role) => (
                  <div
                    key={`search-${role.id}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "rgba(88,28,135,0.22)",
                      border: "1px solid rgba(192,132,252,0.35)",
                      borderRadius: 10,
                      padding: "6px 10px",
                      color: "#f8fafc",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPeerProfile
                          ? onOpenPeerProfile({
                              userId: role.id,
                              displayName: role.name,
                              bio: role.bio,
                              accentColor: role.accentColor,
                              isAi: true,
                            })
                          : openAiChatThread(role)
                      }
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        padding: 0,
                        cursor: "pointer",
                        textAlign: "left",
                        flex: 1,
                      }}
                    >
                      <span
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 999,
                          background: role.accentColor,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        {role.avatarInitial}
                      </span>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12 }}>{role.name} · {t("AI Friend")}</div>
                        <div style={{ fontSize: 10, color: "#c4b5fd" }}>{role.tagline}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAiChatThread(role)}
                      title="Send Message"
                      style={{
                        border: "1px solid rgba(192,132,252,0.4)",
                        borderRadius: 8,
                        background: "rgba(168,85,247,0.24)",
                        color: "#f3e8ff",
                        padding: "3px 7px",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      💬
                    </button>
                  </div>
                ))}

                {(tab === "friends" ? filteredFriends : groupsList).map((thread) => (
                  <div
                    key={thread.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "rgba(30,41,59,0.8)",
                      border: "1px solid rgba(148,163,184,0.2)",
                      borderRadius: 10,
                      padding: "7px 10px",
                      color: "#f8fafc",
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (tab === "friends" && onOpenPeerProfile) {
                          onOpenPeerProfile({
                            userId: thread.id,
                            displayName: thread.title,
                            accentColor: "#0ea5e9",
                            bio: thread.messages[thread.messages.length - 1]?.text
                              ? `${t("Recent message:")}${t(thread.messages[thread.messages.length - 1]!.text)}`
                              : "InRealm friend · click to start a private chat or invite them to a space.",
                          });
                          return;
                        }
                        setActiveThreadId(thread.id);
                        setImThreads((prev) =>
                          prev.map((t) => (t.id === thread.id ? { ...t, unreadCount: 0 } : t)),
                        );
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        padding: 0,
                        cursor: "pointer",
                        textAlign: "left",
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 999,
                          background: thread.isGroup ? "#6366f1" : "#0ea5e9",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: 12,
                          flexShrink: 0,
                        }}
                      >
                        {thread.avatarInitial}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 12 }}>{thread.title}</div>
                        <div style={{ fontSize: 10, color: "#94a3b8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {t(thread.messages[thread.messages.length - 1]?.text ?? "No messages yet")}
                        </div>
                      </div>
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      {thread.unreadCount > 0 && (
                        <span
                          style={{
                            background: "#ef4444",
                            color: "#fff",
                            borderRadius: 999,
                            padding: "1px 6px",
                            fontSize: 10,
                            fontWeight: 700,
                          }}
                        >
                          {thread.unreadCount}
                        </span>
                      )}
                      {tab === "friends" && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveThreadId(thread.id);
                            setImThreads((prev) =>
                              prev.map((t) => (t.id === thread.id ? { ...t, unreadCount: 0 } : t)),
                            );
                          }}
                          title="Direct Chat"
                          style={{
                            border: "1px solid rgba(148,163,184,0.25)",
                            borderRadius: 8,
                            background: "rgba(15,23,42,0.7)",
                            color: "#cbd5e1",
                            padding: "3px 7px",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          💬
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {tab === "friends" && q && filteredFriends.length === 0 && filteredAiRoles.length === 0 && (
                  <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "center", padding: "10px 0" }}>
                    {t("No matching friend found for")} “{friendSearchQuery.trim()}”
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3. Active Friend / Group Conversation + Voice-Packet / Text Input */}
          {liveCallFriendName && activeThread && !activeThread.isGroup && liveCallFriendName === activeThread.title && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "rgba(34, 197, 94, 0.18)",
                border: "1px solid rgba(74, 222, 128, 0.45)",
                borderRadius: 10,
                padding: "5px 9px",
                marginBottom: 6,
                fontSize: 11,
                color: "#bbf7d0",
              }}
            >
              <span>
                📞 {t("In voice chat with")} {liveCallFriendName} · {String(Math.floor(liveCallSec / 60)).padStart(2, "0")}:
                {String(liveCallSec % 60).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLiveCallFriendName(null);
                  if (voiceLive) stopLiveMic();
                }}
                style={{
                  border: "none",
                  borderRadius: 999,
                  padding: "2px 8px",
                  background: "#ef4444",
                  color: "#fff",
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {t("Hang Up")}
              </button>
            </div>
          )}
          {(tab === "friends" || tab === "groups") && activeThread && (
            <>
              <div
                style={{
                  flex: drawerHeightPx ? 1 : "0 1 auto",
                  minHeight: 80,
                  maxHeight: drawerHeightPx ? "none" : 150,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  marginBottom: 8,
                  paddingRight: 2,
                }}
              >
                {activeThread.messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.isSelf ? "flex-end" : "flex-start",
                      maxWidth: "88%",
                      background: m.isSelf ? "rgba(56,189,248,0.2)" : "rgba(30,41,59,0.85)",
                      borderRadius: 10,
                      padding: "5px 8px",
                      fontSize: 11,
                    }}
                  >
                    {!m.isSelf && activeThread.isGroup && (
                      <div style={{ fontSize: 10, color: "#93c5fd", marginBottom: 2 }}>{m.sender}</div>
                    )}
                    {m.attachmentType === "voice" ? (
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => playVoicePacket(m)}
                            style={{
                              border: "none",
                              borderRadius: 6,
                              padding: "2px 7px",
                              background: "rgba(56,189,248,0.28)",
                              color: "#e0f2fe",
                              fontSize: 11,
                              cursor: "pointer",
                            }}
                          >
                            ▶️ {t("Voice")} {m.durationSec ?? 3}″
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleVoiceTranscribe(activeThread.id, m.id)}
                            style={{
                              border: "1px solid rgba(148,163,184,0.35)",
                              borderRadius: 6,
                              padding: "2px 6px",
                              background: m.transcribed ? "rgba(16,185,129,0.25)" : "transparent",
                              color: m.transcribed ? "#6ee7b7" : "#cbd5e1",
                              fontSize: 10,
                              cursor: "pointer",
                            }}
                          >
                            {m.transcribed ? t("Hide Transcript") : t("Transcribe")}
                          </button>
                        </div>
                        {m.transcribed && (
                          <div
                            style={{
                              marginTop: 4,
                              paddingTop: 4,
                              borderTop: "1px dashed rgba(148,163,184,0.3)",
                              color: "#e2e8f0",
                              fontSize: 11,
                            }}
                          >
                            📝 {m.transcript || m.text}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span>{m.text}</span>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {imInputMode === "text" ? (
                  <>
                    <input
                      type="text"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") sendImText();
                      }}
                      placeholder={`${t("Message")} ${activeThread.title}...`}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: "rgba(30,41,59,0.9)",
                        border: "1px solid rgba(148,163,184,0.3)",
                        borderRadius: 8,
                        padding: "6px 8px",
                        color: "#f8fafc",
                        fontSize: 12,
                      }}
                    />
                    <button
                      type="button"
                      onClick={sendImText}
                      style={{
                        border: "none",
                        borderRadius: 8,
                        padding: "6px 10px",
                        background: "#38bdf8",
                        color: "#0f172a",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {t("Send")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      void startVoicePackRecording();
                    }}
                    onPointerUp={finishVoicePackRecording}
                    onPointerCancel={finishVoicePackRecording}
                    style={{
                      flex: 1,
                      border: recordingVoicePack ? "1px solid #f472b6" : "1px solid rgba(148,163,184,0.35)",
                      borderRadius: 8,
                      padding: "7px 10px",
                      background: recordingVoicePack ? "rgba(236,72,153,0.28)" : "rgba(30,41,59,0.9)",
                      color: recordingVoicePack ? "#fbcfe8" : "#e2e8f0",
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                  >
                    {recordingVoicePack ? `${t("🎙️ Recording")} ${recordingSec}s · ${t("release to send voice clip")}` : t("🎙️ Hold to record a voice clip")}
                  </button>
                )}
                <div style={{ position: "relative" }}>
                  {friendMicMenuOpen && !activeThread.isGroup && (
                    <div
                      role="menu"
                      aria-label="Private chat microphone options"
                      style={{
                        position: "absolute",
                        right: 0,
                        bottom: "calc(100% + 6px)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        minWidth: 112,
                        background: "rgba(15, 23, 42, 0.96)",
                        border: "1px solid rgba(148,163,184,0.35)",
                        borderRadius: 10,
                        padding: 5,
                        boxShadow: "0 10px 24px rgba(0,0,0,0.45)",
                        zIndex: 40,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFriendMicMenuOpen(false);
                          if (liveCallFriendName === activeThread.title) {
                            setLiveCallFriendName(null);
                            if (voiceLive) stopLiveMic();
                          } else {
                            setLiveCallFriendName(activeThread.title);
                            if (!voiceLive) void toggleLiveMic();
                          }
                        }}
                        style={{
                          border: "none",
                          borderRadius: 7,
                          padding: "6px 9px",
                          background:
                            liveCallFriendName === activeThread.title
                              ? "rgba(34,197,94,0.25)"
                              : "rgba(30,41,59,0.85)",
                          color: liveCallFriendName === activeThread.title ? "#86efac" : "#f8fafc",
                          fontSize: 12,
                          fontWeight: 600,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        {liveCallFriendName === activeThread.title ? "📞 Hang Up Voice Chat" : "📞 Voice Chat"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFriendMicMenuOpen(false);
                          setImInputMode("voice-pack");
                        }}
                        style={{
                          border: "none",
                          borderRadius: 7,
                          padding: "6px 9px",
                          background: imInputMode === "voice-pack" ? "rgba(236,72,153,0.25)" : "rgba(30,41,59,0.85)",
                          color: "#f8fafc",
                          fontSize: 12,
                          fontWeight: 600,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        {t("🎙️ Voice Input")}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (imInputMode === "voice-pack") {
                        setImInputMode("text");
                        setFriendMicMenuOpen(false);
                        return;
                      }
                      if (!activeThread.isGroup) {
                        setFriendMicMenuOpen((v) => !v);
                      } else {
                        setImInputMode("voice-pack");
                      }
                    }}
                    title={
                      imInputMode === "voice-pack"
                        ? "Switch to text input"
                        : !activeThread.isGroup
                          ? "Voice chat or voice input"
                          : "Switch microphone voice clip"
                    }
                    style={{
                      border: "1px solid rgba(148,163,184,0.3)",
                      borderRadius: 8,
                      padding: "6px 8px",
                      background:
                        imInputMode === "voice-pack"
                          ? "rgba(236,72,153,0.25)"
                          : liveCallFriendName === activeThread.title
                            ? "rgba(34,197,94,0.28)"
                            : "rgba(30,41,59,0.9)",
                      color: "#f8fafc",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {imInputMode === "text" ? "🎙️" : "⌨️"}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Bottom-right Slide-out Options (本地 / 朋友 / 群聊) + Clean Dark-Glass Chat Trigger */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {tab !== "closed" && (
          <div
            role="menu"
            aria-label="Chat channel selector"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "rgba(15, 23, 42, 0.88)",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(148,163,184,0.28)",
            borderRadius: 999,
            padding: "3px 5px",
            boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
          }}
        >
          {(
            [
              { id: "local", title: "Local Chat" },
              { id: "friends", title: "Private IM" },
              { id: "groups", title: "Group Chat" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.title}
              aria-label={opt.title}
              onClick={() => {
                setTab(opt.id);
                setActiveThreadId(null);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                border: "none",
                borderRadius: 999,
                padding: "4px 10px",
                fontSize: 12,
                fontWeight: tab === opt.id ? 700 : 500,
                cursor: "pointer",
                background: tab === opt.id ? "linear-gradient(135deg, #38bdf8, #818cf8)" : "transparent",
                color: tab === opt.id ? "#0f172a" : "#e2e8f0",
              }}
            >
              {opt.id === "local" ? (
                "💬"
              ) : opt.id === "friends" ? (
                "✉️"
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="3.5" />
                  <path d="M22 21v-2a3.5 3.5 0 0 0-2.5-3.35" />
                  <path d="M16.5 3.6a3.5 3.5 0 0 1 0 6.8" />
                </svg>
              )}
            </button>
          ))}
          </div>
        )}

        <button
          type="button"
          title={t("Chat")}
          aria-label="Chat"
          onClick={() => {
            if (tab === "closed") {
              setTab("menu");
            } else {
              setTab("closed");
              setActiveThreadId(null);
            }
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            borderRadius: 999,
            border: tab !== "closed" || voiceLive ? "1px solid rgba(56,189,248,0.8)" : "1px solid rgba(148,163,184,0.35)",
            background: "rgba(15, 23, 42, 0.85)",
            backdropFilter: "blur(8px)",
            color: "#f8fafc",
            padding: "7px 12px",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
          }}
        >
          <span style={{ fontSize: 15, lineHeight: 1 }}>{voiceLive ? "🎙️" : "💬"}</span>
          {totalUnread > 0 && (
            <span
              style={{
                background: "#ef4444",
                color: "#fff",
                borderRadius: 999,
                padding: "0 5px",
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              {totalUnread}
            </span>
          )}
        </button>

      </div>
      </div>
    </>
  );
}
