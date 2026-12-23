/**
 * InRealm Dual Communication Model:
 * 1. World Chatbox (ephemeral 3D spatial bubbles near avatars, 144-char limit, visibility & lifetime controls)
 * 2. Private IM (persistent 1-on-1 & group threads with unread counts, rich attachments, offline delivery)
 * 3. Spatial Voice Mode (nearby / private / group)
 */

export type ChatboxVisibilityFilter = "mine" | "friends" | "everyone";
export type ChatboxPositionMode = "above-head" | "front";
export type SpatialVoiceScope = "nearby" | "private" | "group";

export interface ChatboxDisplayConfig {
  visibilityFilter: ChatboxVisibilityFilter;
  position: ChatboxPositionMode;
  fontSize: "sm" | "md" | "lg";
  opacity: number;
  /** Auto-hide duration in seconds (2..60) */
  durationSec: number;
  /** Pin bubble so it stays visible without auto-hiding */
  pinned: boolean;
  showOwn: boolean;
  autoSendTyping: boolean;
  maxChars: number;
  /** Peer IDs whose 3D Chatbox is hidden without muting their voice */
  mutedChatboxPeers: string[];
}

export const DEFAULT_CHATBOX_CONFIG: ChatboxDisplayConfig = {
  visibilityFilter: "everyone",
  position: "above-head",
  fontSize: "md",
  opacity: 0.92,
  durationSec: 10,
  pinned: false,
  showOwn: true,
  autoSendTyping: false,
  maxChars: 144,
  mutedChatboxPeers: [],
};

export type ImAttachmentType = "text" | "image" | "voice" | "emoji" | "file";

export interface ImMessageItem {
  id: string;
  sender: string;
  isSelf: boolean;
  text: string;
  time: string;
  attachmentType: ImAttachmentType;
  durationSec?: number;
  audioUrl?: string;
  transcript?: string;
  transcribed?: boolean;
}

export interface ImThread {
  id: string;
  title: string;
  avatarInitial: string;
  isGroup: boolean;
  online: boolean;
  unreadCount: number;
  lastTime: string;
  messages: ImMessageItem[];
}

export const INITIAL_IM_THREADS: ImThread[] = [];

export function clampChatboxText(raw: string, maxChars = 144): string {
  return raw.slice(0, maxChars);
}

export function shouldShowAvatarChatbox(
  config: ChatboxDisplayConfig,
  senderId: string,
  isSelf: boolean,
  isFriend: boolean,
): boolean {
  if (config.mutedChatboxPeers.includes(senderId)) return false;
  if (isSelf && !config.showOwn) return false;
  if (config.visibilityFilter === "mine") return isSelf;
  if (config.visibilityFilter === "friends") return isSelf || isFriend;
  return true;
}

export function getTotalUnreadImCount(threads: readonly ImThread[]): number {
  return threads.reduce((sum, t) => sum + Math.max(0, t.unreadCount), 0);
}

export const NON_FRIEND_LOCAL_TOAST_MAX_MS = 5000;
export const NON_FRIEND_LOCAL_TOAST_MAX_ITEMS = 3;

export interface NonFriendLocalTickerItem {
  id: string;
  sender: string;
  text: string;
  createdAt: number;
  expiresAt: number;
}

export function pruneNonFriendLocalTicker(
  queue: readonly NonFriendLocalTickerItem[],
  now: number,
  maxItems = NON_FRIEND_LOCAL_TOAST_MAX_ITEMS,
): NonFriendLocalTickerItem[] {
  return queue.filter((item) => item.expiresAt > now).slice(-maxItems);
}

export function enqueueNonFriendLocalTicker(
  queue: readonly NonFriendLocalTickerItem[],
  msg: { id: string; sender: string; text: string; isFriend: boolean; isSelf: boolean },
  now: number,
  durationMs = NON_FRIEND_LOCAL_TOAST_MAX_MS,
  maxItems = NON_FRIEND_LOCAL_TOAST_MAX_ITEMS,
): NonFriendLocalTickerItem[] {
  if (msg.isFriend || msg.isSelf) {
    return pruneNonFriendLocalTicker(queue, now, maxItems);
  }
  const safeDuration = Math.min(NON_FRIEND_LOCAL_TOAST_MAX_MS, Math.max(500, durationMs));
  const active = pruneNonFriendLocalTicker(queue, now, maxItems).filter((item) => item.id !== msg.id);
  return [
    ...active,
    {
      id: msg.id,
      sender: msg.sender,
      text: msg.text,
      createdAt: now,
      expiresAt: now + safeDuration,
    },
  ].slice(-maxItems);
}
