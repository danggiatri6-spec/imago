import { useState, type FormEvent } from "react";
import { t } from "../../i18n";
import type { NearbyChatEntry } from "../store/useShowroomStore";
import { getSideConversationClass } from "./slSideFloater";

export interface SlSideFloaterPanelsProps {
  kind: "people" | "conversations";
  history: NearbyChatEntry[];
  selectedConversation: string;
  onSelectConversation: (name: string) => void;
  chatDraft: string;
  onChatDraftChange: (draft: string) => void;
  onSubmitNearbyChat: (rawText: string) => void;
  onOpenPeople: () => void;
  onOpenConversations: () => void;
  onClose: () => void;
}

const NEARBY_CHAT_KEY = "__nearby__";

function getPeerNames(history: NearbyChatEntry[]): string[] {
  const seen = new Set<string>();
  const peers: string[] = [];
  for (const entry of history) {
    if (entry.isSystem || !entry.sender || entry.sender === "You" || entry.sender === "InRealm") continue;
    if (seen.has(entry.sender)) continue;
    seen.add(entry.sender);
    peers.push(entry.sender);
  }
  return peers;
}

export function SlSideFloaterPanels({
  kind,
  history,
  selectedConversation,
  onSelectConversation,
  chatDraft,
  onChatDraftChange,
  onSubmitNearbyChat,
  onOpenPeople,
  onOpenConversations,
  onClose,
}: SlSideFloaterPanelsProps) {
  const [minimized, setMinimized] = useState(false);
  const [query, setQuery] = useState("");
  const peers = getPeerNames(history);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredPeers = peers.filter((name) => name.toLowerCase().includes(normalizedQuery));
  const isConversations = kind === "conversations";
  const activeKey = selectedConversation === NEARBY_CHAT_KEY ? NEARBY_CHAT_KEY : selectedConversation;
  const visibleMessages =
    !isConversations || activeKey === NEARBY_CHAT_KEY
      ? history
      : history.filter((entry) => entry.sender === activeKey || entry.isSystem);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!chatDraft.trim()) return;
    onSubmitNearbyChat(chatDraft);
    onChatDraftChange("");
  };

  return (
    <aside
      className="sl-floater sl-side-conversations"
      data-imago-window={isConversations ? "sl-conversations" : "sl-people"}
      role="dialog"
      aria-label={t(isConversations ? "CONVERSATIONS" : "PEOPLE")}
    >
      <div className="sl-floater-header" data-imago-window-header>
        <span>{t(isConversations ? "CONVERSATIONS" : "PEOPLE")}</span>
        <span className="sl-side-floater-header-actions">
          <button
            type="button"
            className="sl-side-floater-min"
            aria-label={t(minimized ? "展开面板" : "最小化面板")}
            title={t(minimized ? "展开面板" : "最小化面板")}
            onClick={() => setMinimized((v) => !v)}
          >
            {minimized ? "▢" : "—"}
          </button>
          <button
            type="button"
            data-imago-window-close
            aria-label={t("关闭面板")}
            title={t("关闭面板")}
            onClick={onClose}
          >
            ✕
          </button>
        </span>
      </div>

      {!minimized && isConversations && (
        <div className="sl-conv-layout">
          <div className="sl-conv-list" role="tablist" aria-label={t("会话列表")}>
            <div className="sl-conv-list-header">
              <button type="button" className="sl-conv-list-icon" onClick={onOpenPeople} title={t("PEOPLE")} aria-label={t("PEOPLE")}>
                👥
              </button>
              <button type="button" className="sl-conv-list-icon" onClick={onOpenConversations} title={t("CONVERSATIONS")} aria-label={t("CONVERSATIONS")}>
                ✉
              </button>
            </div>
            <input
              type="search"
              className="sl-conv-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("搜索联系人")}
              aria-label={t("搜索联系人")}
            />
            <button
              type="button"
              role="tab"
              aria-selected={activeKey === NEARBY_CHAT_KEY}
              className={getSideConversationClass(activeKey === NEARBY_CHAT_KEY)}
              onClick={() => onSelectConversation(NEARBY_CHAT_KEY)}
            >
              <span className="sl-conv-avatar">🌐</span>
              <span className="sl-conv-name">{t("Nearby Chat")}</span>
              <span className="sl-conv-count">{history.length}</span>
            </button>
            {filteredPeers.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={activeKey === name}
                className={getSideConversationClass(activeKey === name)}
                onClick={() => onSelectConversation(name)}
              >
                <span className="sl-conv-avatar">{name.slice(0, 1).toUpperCase()}</span>
                <span className="sl-conv-name">{name}</span>
                <span className="sl-conv-count">{history.filter((entry) => entry.sender === name).length}</span>
              </button>
            ))}
          </div>

          <div className="sl-conv-thread">
            <div className="sl-conv-thread-head">
              <strong>{activeKey === NEARBY_CHAT_KEY ? t("Nearby Chat") : activeKey}</strong>
            </div>
            <div className="sl-conv-messages" role="log" aria-live="polite">
              {visibleMessages.length === 0 && (
                <div className="sl-conv-empty">{t("暂无消息")}</div>
              )}
              {visibleMessages.map((entry) => (
                <div key={entry.id} className={entry.isSystem ? "sl-conv-message sys" : "sl-conv-message"}>
                  <div className="sl-conv-meta">
                    <strong>{entry.sender}</strong>
                    <span className="sl-chat-time">[{entry.time}]</span>
                  </div>
                  <div className="sl-conv-text">{entry.text}</div>
                </div>
              ))}
            </div>
            <form className="sl-conv-form" onSubmit={handleSubmit}>
              <input
                type="text"
                className="sl-nearby-chat-input"
                value={chatDraft}
                onChange={(e) => onChatDraftChange(e.target.value)}
                placeholder={t("To Nearby Chat (or /1 command)...")}
                aria-label={t("To Nearby Chat (or /1 command)...")}
              />
              <button type="submit" className="sl-dock-chip active" title={t("Send")} aria-label={t("Send")}>
                ➤
              </button>
            </form>
          </div>
        </div>
      )}

      {!minimized && !isConversations && (
        <div className="sl-people-list">
          <input
            type="search"
            className="sl-conv-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("搜索联系人")}
            aria-label={t("搜索联系人")}
          />
          {filteredPeers.length === 0 && <div className="sl-conv-empty">{t("暂无在线联系人")}</div>}
          {filteredPeers.map((name) => (
            <button
              key={name}
              type="button"
              className="sl-people-row"
              onClick={() => {
                onSelectConversation(name);
                onOpenConversations();
              }}
            >
              <span className="sl-conv-avatar">{name.slice(0, 1).toUpperCase()}</span>
              <span className="sl-people-name">{name}</span>
              <span className="sl-conv-count">{history.filter((entry) => entry.sender === name).length}</span>
              <span className="sl-people-status">💬</span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
