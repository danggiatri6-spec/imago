import { describe, expect, it } from "vitest";
import { matchChatReaction, resolveAvatarGesture } from "./chatReactionRules";

describe("matchChatReaction", () => {
  it.each([
    ["你好，欢迎来到这里", "greeting", "wave"],
    ["真的谢谢你！", "thanks", "bow"],
    ["哈哈哈哈笑死我了", "laughter", "laugh"],
    ["抱歉，这是我的问题", "apology", "bow"],
    ["为什么会这样？", "confusion", "shock"],
    ["我完全不同意", "disagreement", "pout"],
    ["恭喜你，太棒了！", "congratulations", "cheer"],
    ["拜拜，回头见", "farewell", "wave"],
  ] as const)("matches %s", (message, intent, gesture) => {
    const result = matchChatReaction(message);
    expect(result?.intent).toBe(intent);
    expect(result?.gesture).toBe(gesture);
  });

  it("returns null for empty or ordinary neutral messages", () => {
    expect(matchChatReaction("   ")).toBeNull();
    expect(matchChatReaction("我下午三点到")).toBeNull();
  });

  it("chooses the most specific high-priority intent when a message matches more than one rule", () => {
    expect(matchChatReaction("哈哈，谢谢你")?.intent).toBe("laughter");
  });
});


describe("resolveAvatarGesture", () => {
  it("keeps locomotion above chat reactions", () => {
    expect(resolveAvatarGesture(false, "walk", "idle", "wave")).toBe("walk");
    expect(resolveAvatarGesture(false, "run", "idle", "laugh")).toBe("run");
    expect(resolveAvatarGesture(false, "fly", "idle", "cheer")).toBe("fly");
  });

  it("keeps sitting and manual gestures above chat reactions", () => {
    expect(resolveAvatarGesture(true, "idle", "idle", "wave")).toBe("sit");
    expect(resolveAvatarGesture(false, "idle", "bow", "wave")).toBe("bow");
  });

  it("plays the one-shot chat gesture only when otherwise idle", () => {
    expect(resolveAvatarGesture(false, "idle", "idle", "laugh")).toBe("laugh");
    expect(resolveAvatarGesture(false, "idle", "idle", null)).toBe("idle");
  });
});
