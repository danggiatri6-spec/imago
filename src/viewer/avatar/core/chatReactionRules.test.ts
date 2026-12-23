import { describe, expect, it } from "vitest";
import { matchChatReaction } from "./chatReactionRules";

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
