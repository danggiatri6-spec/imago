import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { getIrChatChannelClass, type IrChatChannel } from "./inrealmPcLayout";

export interface IrChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
  isSystem?: boolean;
}

export interface InRealmChatCapsuleProps {
  messages: readonly IrChatMessage[];
  onSubmit: (text: string) => void;
  onOpenHistory: () => void;
  /** Fade-out delay in ms; tests can shorten it. */
  fadeAfterMs?: number;
}

const FLOAT_POPS: readonly IrChatMessage[] = [];

/**
 * Minimal single-line bottom chat capsule:
 * - left status dot toggles World / IM channel
 * - right chevron opens full conversation history
 * - Enter sends and immediately blurs so WASD returns to the avatar
 * - a few lines fade in above the capsule only while someone is speaking
 */
export function InRealmChatCapsule({
  messages,
  onSubmit,
  onOpenHistory,
  fadeAfterMs = 5200,
}: InRealmChatCapsuleProps) {
  const [channel, setChannel] = useState<IrChatChannel>("world");
  const [draft, setDraft] = useState("");
  const [floatOpen, setFloatOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastSeenIdRef = useRef<string | null>(null);
  const [activatedByEnter, setActivatedByEnter] = useState(false);

  // Trigger the fade-in popover only on newly arrived messages, never on mount.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last) return;
    if (lastSeenIdRef.current === null) {
      lastSeenIdRef.current = last.id;
      return;
    }
    if (last.id === lastSeenIdRef.current) return;
    lastSeenIdRef.current = last.id;
    if (last.isSystem) return;
    const latest = messages.filter((m) => !m.isSystem).slice(-3).map((m) => m.id);
    setRecentIds(latest);
    setFloatOpen(true);
  }, [messages]);

  useEffect(() => {
    if (!floatOpen) return;
    const timer = window.setTimeout(() => setFloatOpen(false), fadeAfterMs);
    return () => window.clearTimeout(timer);
  }, [floatOpen, recentIds, fadeAfterMs]);

  // Press Enter outside any focused input to activate the capsule; sending blurs back to WASD.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT")) return;
      if ((active as HTMLElement | null)?.isContentEditable) return;
      e.preventDefault();
      setActivatedByEnter(true);
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const send = useCallback(() => {
    const text = draft.trim();
    if (!text) {
      inputRef.current?.blur();
      setActivatedByEnter(false);
      return;
    }
    onSubmit(channel === "im" ? `/im ${text}` : text);
    setDraft("");
    setActivatedByEnter(false);
    inputRef.current?.blur();
  }, [draft, channel, onSubmit]);

  const floatMessages = floatOpen
    ? messages.filter((m) => recentIds.includes(m.id)).slice(-3)
    : FLOAT_POPS;

  return (
    <div className="ir-chat-capsule-wrap" data-imago-window="ir-chat-capsule">
      {floatMessages.length > 0 && (
        <div
          className="ir-chat-popover"
          role="log"
          aria-live="polite"
          aria-label={t("Recent chat messages")}
        >
          {floatMessages.map((m) => (
            <div key={m.id} className="ir-chat-popover-line">
              <span className="ir-chat-popover-sender">{m.sender}:</span>{" "}
              <span>{m.text}</span>
            </div>
          ))}
        </div>
      )}
      <form
        className={activatedByEnter ? "ir-chat-capsule active" : "ir-chat-capsule"}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <button
          type="button"
          className={getIrChatChannelClass(channel)}
          aria-label={channel === "world" ? t("World chat channel") : t("IM chat channel")}
          title={channel === "world" ? t("World · click to switch to IM") : t("IM · click to switch to World")}
          onClick={() => setChannel((cur) => (cur === "world" ? "im" : "world"))}
        />
        <input
          ref={inputRef}
          type="text"
          className="ir-chat-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setActivatedByEnter(false)}
          placeholder={
            channel === "world"
              ? t("Chat...")
              : t("IM...")
          }
          aria-label={channel === "world" ? t("Nearby chat input") : t("Private message input")}
        />
        <button
          type="button"
          className="ir-chat-history-arrow"
          aria-label={t("Open full chat history")}
          title={t("Open full chat history")}
          onClick={onOpenHistory}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
      </form>
    </div>
  );
}
