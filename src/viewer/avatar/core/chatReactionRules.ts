import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../../types";

export type ChatReactionIntent =
  | "greeting"
  | "thanks"
  | "laughter"
  | "apology"
  | "confusion"
  | "disagreement"
  | "congratulations"
  | "farewell";

export const CHAT_MESSAGE_SENT_EVENT = "imago:chat-message-sent";

export interface ChatMessageSentDetail {
  text: string;
  autoExpressionsEnabled: boolean;
}

export interface ChatReaction {
  intent: ChatReactionIntent;
  expression: AvatarExpressionPreset;
  gesture: AvatarGesturePreset;
  priority: number;
  cooldownMs: number;
}

interface ChatReactionRule extends ChatReaction {
  patterns: readonly RegExp[];
}

// Conservative local-only matching: no chat text is sent to a third-party classifier.
// Keep rules specific so ordinary conversation does not cause exaggerated reactions.
export const DEFAULT_CHAT_REACTION_RULES: readonly ChatReactionRule[] = [
  {
    intent: "greeting",
    expression: "happy",
    gesture: "wave",
    priority: 60,
    cooldownMs: 5_000,
    patterns: [/^(?:你好|您好|嗨|哈喽|hello|hi|hey)(?:[!！,，。\s]|$)/i, /欢迎(?:回来|你)?/i],
  },
  {
    intent: "thanks",
    expression: "happy",
    gesture: "bow",
    priority: 70,
    cooldownMs: 5_000,
    patterns: [/谢谢|多谢|感激|thanks|thank\s+you|thx/i],
  },
  {
    intent: "laughter",
    expression: "happy",
    gesture: "laugh",
    priority: 80,
    cooldownMs: 4_000,
    patterns: [/哈哈+|呵呵+|笑死|笑疯|太好笑|lol+|lmao|rofl/i],
  },
  {
    intent: "apology",
    expression: "sad",
    gesture: "bow",
    priority: 75,
    cooldownMs: 6_000,
    patterns: [/对不起|抱歉|不好意思|我错了|sorry|my\s+bad/i],
  },
  {
    intent: "confusion",
    expression: "surprised",
    gesture: "shock",
    priority: 40,
    cooldownMs: 6_000,
    patterns: [/为什么|怎么回事|不明白|不懂|啥意思|what\??|why\??|i\s+don.t\s+understand/i],
  },
  {
    intent: "disagreement",
    expression: "angry",
    gesture: "pout",
    priority: 30,
    cooldownMs: 8_000,
    patterns: [/我不同意|不赞同|完全错误|才不是|不同意|不赞成|我反对|nope|i\\s+disagree/i],
  },
  {
    intent: "congratulations",
    expression: "happy",
    gesture: "cheer",
    priority: 65,
    cooldownMs: 8_000,
    patterns: [/恭喜|祝贺|太棒了|真棒|做得好|congratulations|well\s+done/i],
  },
  {
    intent: "farewell",
    expression: "relaxed",
    gesture: "wave",
    priority: 50,
    cooldownMs: 6_000,
    patterns: [/再见|拜拜|回头见|下次见|bye(?:\s+bye)?|see\s+you/i],
  },
];

export function matchChatReaction(text: string): ChatReaction | null {
  const normalized = text.trim();
  if (!normalized) return null;

  const matches = DEFAULT_CHAT_REACTION_RULES.filter((rule) =>
    rule.patterns.some((pattern) => pattern.test(normalized)),
  );
  if (matches.length === 0) return null;

  const selected = [...matches].sort((a, b) => b.priority - a.priority)[0];
  return {
    intent: selected.intent,
    expression: selected.expression,
    gesture: selected.gesture,
    priority: selected.priority,
    cooldownMs: selected.cooldownMs,
  };
}


/**
 * Resolve the avatar's current animation layer. Locomotion and sitting always
 * win; an explicitly chosen manual gesture wins over a chat one-shot reaction.
 * Returning the chat gesture only while otherwise idle lets VrmAvatar's
 * existing BVH loader play it and naturally return to the prior idle state.
 */
export function resolveAvatarGesture(
  sitting: boolean,
  locomotion: AvatarGesturePreset,
  manual: AvatarGesturePreset,
  chat: AvatarGesturePreset | null | undefined,
): AvatarGesturePreset {
  if (sitting) return "sit";
  if (locomotion !== "idle") return locomotion;
  if (manual !== "idle") return manual;
  return chat ?? "idle";
}
