import { describe, expect, it } from "vitest";
import {
  canEnterChatroom,
  canTeleportToChatroom,
  createDefaultChatroomPolicy,
} from "./chatroomAccess";

describe("Per-avatar private Chatroom access & anti-teleport policy", () => {
  it("defaults to private so only the owner avatar can enter", () => {
    const policy = createDefaultChatroomPolicy("avatar-me", "你");
    expect(canEnterChatroom(policy, "avatar-me").allowed).toBe(true);
    expect(canEnterChatroom(policy, "你").allowed).toBe(true);
    expect(canEnterChatroom(policy, "玛丽").allowed).toBe(false);
  });

  it("enforces allowlist and public visibility accurately", () => {
    const allowlistPolicy = {
      ...createDefaultChatroomPolicy("avatar-me", "你"),
      visibility: "allowlist" as const,
      allowedVisitors: ["玛丽", "Alicia 爱丽丝"],
    };
    expect(canEnterChatroom(allowlistPolicy, "玛丽").allowed).toBe(true);
    expect(canEnterChatroom(allowlistPolicy, "David").allowed).toBe(false);

    const publicPolicy = {
      ...allowlistPolicy,
      visibility: "public" as const,
    };
    expect(canEnterChatroom(publicPolicy, "David").allowed).toBe(true);
  });

  it("blocks external users from teleporting into the Chatroom even when public", () => {
    const publicPolicy = {
      ...createDefaultChatroomPolicy("avatar-me", "你"),
      visibility: "public" as const,
    };
    expect(canTeleportToChatroom(publicPolicy, "avatar-me").allowed).toBe(true);
    expect(canTeleportToChatroom(publicPolicy, "玛丽").allowed).toBe(false);
    expect(canTeleportToChatroom(publicPolicy, "David").allowed).toBe(false);
  });
});
