export type ChatroomVisibility = "private" | "allowlist" | "public";

export interface ChatroomAccessPolicy {
  ownerAvatarId: string;
  ownerDisplayName: string;
  visibility: ChatroomVisibility;
  allowedVisitors: string[];
  /** Always true: external users cannot teleport/warp directly into this Chatroom */
  blockExternalTeleport: true;
  lampOn: boolean;
}

export const CHATROOM_SUGGESTED_FRIENDS = [
  "玛丽",
  "Alicia 爱丽丝",
  "Seed-san",
  "David",
  "浅仓雪 Yuki",
];

export function createDefaultChatroomPolicy(
  ownerAvatarId: string,
  ownerDisplayName: string,
): ChatroomAccessPolicy {
  return {
    ownerAvatarId,
    ownerDisplayName,
    visibility: "private",
    allowedVisitors: [],
    blockExternalTeleport: true,
    lampOn: true,
  };
}

export function isChatroomOwner(policy: ChatroomAccessPolicy, actorIdOrName: string): boolean {
  const clean = actorIdOrName.trim();
  if (!clean) return false;
  return clean === policy.ownerAvatarId || clean === policy.ownerDisplayName;
}

export function canEnterChatroom(
  policy: ChatroomAccessPolicy,
  visitorIdOrName: string,
): { allowed: boolean; reason?: string } {
  if (isChatroomOwner(policy, visitorIdOrName)) {
    return { allowed: true };
  }
  if (policy.visibility === "public") {
    return { allowed: true };
  }
  if (policy.visibility === "allowlist") {
    const clean = visitorIdOrName.trim();
    if (policy.allowedVisitors.some((v) => { const tv = v.trim(); return tv && (tv === clean || clean.includes(tv) || tv.includes(clean)); })) {
      return { allowed: true };
    }
    return { allowed: false, reason: "仅房主指定的访客可进入此 Chatroom" };
  }
  return { allowed: false, reason: "该 Chatroom 当前为私有空间，仅房主本人可访问" };
}

export function canTeleportToChatroom(
  policy: ChatroomAccessPolicy,
  requesterIdOrName: string,
): { allowed: boolean; reason?: string } {
  if (isChatroomOwner(policy, requesterIdOrName)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: "🚫 其他人无法传送到此私有 Chatroom",
  };
}

function storageKey(ownerAvatarId: string): string {
  return `world.chatroom.policy.v1.${ownerAvatarId || "guest"}`;
}

export function loadChatroomPolicy(
  ownerAvatarId: string,
  ownerDisplayName: string,
): ChatroomAccessPolicy {
  const fallback = createDefaultChatroomPolicy(ownerAvatarId, ownerDisplayName);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(ownerAvatarId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ChatroomAccessPolicy>;
    return {
      ownerAvatarId,
      ownerDisplayName,
      visibility:
        parsed.visibility === "public" || parsed.visibility === "allowlist" || parsed.visibility === "private"
          ? parsed.visibility
          : "private",
      allowedVisitors: Array.isArray(parsed.allowedVisitors)
        ? parsed.allowedVisitors.filter((x): x is string => typeof x === "string")
        : [],
      blockExternalTeleport: true,
      lampOn: typeof parsed.lampOn === "boolean" ? parsed.lampOn : true,
    };
  } catch {
    return fallback;
  }
}

export function saveChatroomPolicy(policy: ChatroomAccessPolicy): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(policy.ownerAvatarId),
      JSON.stringify({ ...policy, blockExternalTeleport: true }),
    );
  } catch {
    // ignore storage quota failures
  }
}
