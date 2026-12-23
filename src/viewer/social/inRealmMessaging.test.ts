import { describe, expect, it } from "vitest";
import {
  clampChatboxText,
  DEFAULT_CHATBOX_CONFIG,
  getTotalUnreadImCount,
  INITIAL_IM_THREADS,
  enqueueNonFriendLocalTicker,
  NON_FRIEND_LOCAL_TOAST_MAX_ITEMS,
  NON_FRIEND_LOCAL_TOAST_MAX_MS,
  pruneNonFriendLocalTicker,
  shouldShowAvatarChatbox,
} from "./inRealmMessaging";

describe("inRealmMessaging", () => {
  it("enforces 144-char Chatbox limit and respects Mine/Friends/Everyone & per-user mute filters", () => {
    const longText = "a".repeat(200);
    expect(clampChatboxText(longText, DEFAULT_CHATBOX_CONFIG.maxChars)).toHaveLength(144);

    expect(shouldShowAvatarChatbox(DEFAULT_CHATBOX_CONFIG, "peer-1", false, false)).toBe(true);
    expect(
      shouldShowAvatarChatbox(
        { ...DEFAULT_CHATBOX_CONFIG, visibilityFilter: "friends" },
        "peer-1",
        false,
        false,
      ),
    ).toBe(false);
    expect(
      shouldShowAvatarChatbox(
        { ...DEFAULT_CHATBOX_CONFIG, visibilityFilter: "friends" },
        "peer-1",
        false,
        true,
      ),
    ).toBe(true);
    expect(
      shouldShowAvatarChatbox(
        { ...DEFAULT_CHATBOX_CONFIG, mutedChatboxPeers: ["peer-1"] },
        "peer-1",
        false,
        true,
      ),
    ).toBe(false);
  });

  it("starts with no fabricated private or group conversations", () => {
    expect(INITIAL_IM_THREADS).toEqual([]);
    expect(getTotalUnreadImCount(INITIAL_IM_THREADS)).toBe(0);
  });

  it("caps non-friend local chat ticker at 3 items and <= 5s lifetime while ignoring friends/self", () => {
    let q = enqueueNonFriendLocalTicker([], { id: "f1", sender: "Alice", text: "hi", isFriend: true, isSelf: false }, 1000);
    q = enqueueNonFriendLocalTicker(q, { id: "s1", sender: "我", text: "yo", isFriend: false, isSelf: true }, 1000);
    expect(q).toHaveLength(0);

    for (let i = 1; i <= 5; i++) {
      q = enqueueNonFriendLocalTicker(
        q,
        { id: `n${i}`, sender: `路人${i}`, text: `消息${i}`, isFriend: false, isSelf: false },
        1000 + i * 100,
      );
    }
    expect(q).toHaveLength(NON_FRIEND_LOCAL_TOAST_MAX_ITEMS);
    expect(q.map((x) => x.id)).toEqual(["n3", "n4", "n5"]);
    expect(q[0]!.expiresAt - q[0]!.createdAt).toBeLessThanOrEqual(NON_FRIEND_LOCAL_TOAST_MAX_MS);

    // After 5 seconds from n5 (1500 + 5000 = 6500), all items expire
    expect(pruneNonFriendLocalTicker(q, 6500)).toHaveLength(0);
  });
});
