import { mirrorKeyToVault } from "./localVaultSync";
export type WorldVisibility = "public" | "unlisted" | "friends-only" | "private";

export interface TrustedSessionUser {
  userId: string;
  handle: string;
  displayName: string;
  role: "explorer" | "guest" | "player" | "member" | "creator" | "admin" | "super_admin";
  friendIds: string[];
  authenticatedAtIso: string;
}

export interface WorldAccessPolicy {
  worldId: string;
  ownerId: string;
  visibility: WorldVisibility;
  published: boolean;
  inviteCode?: string;
  allowedUserIds?: string[];
}

export interface WorldAccessDecision {
  allowed: boolean;
  reason: "ok" | "unpublished" | "auth-required" | "invite-required" | "forbidden";
  message: string;
}

const SESSION_STORAGE_KEY = "world_trusted_session_v1";
const VISIBILITY_STORAGE_KEY = "world_creator_visibility_v1";

export function evaluateWorldAccess(
  user: TrustedSessionUser | null,
  policy: WorldAccessPolicy,
  inviteCodeInput?: string,
): WorldAccessDecision {
  const isOwnerOrAdmin =
    Boolean(user) && (user!.userId === policy.ownerId || user!.role === "admin" || user!.role === "super_admin");

  if (!policy.published && !isOwnerOrAdmin) {
    return { allowed: false, reason: "unpublished", message: "该世界尚未正式发布，仅创作者本人可预览。" };
  }
  if (policy.visibility === "public" || policy.visibility === "unlisted" || isOwnerOrAdmin) {
    return { allowed: true, reason: "ok", message: "已授权进入世界。" };
  }
  if (!user || user.role === "guest") {
    return { allowed: false, reason: "auth-required", message: "该受限世界需要登录平台账号后访问。" };
  }
  if (policy.allowedUserIds?.includes(user.userId)) {
    return { allowed: true, reason: "ok", message: "白名单授权通过。" };
  }
  if (policy.visibility === "friends-only") {
    return user.friendIds.includes(policy.ownerId)
      ? { allowed: true, reason: "ok", message: "好友权限验证通过。" }
      : { allowed: false, reason: "forbidden", message: "该空间仅对创作者好友开放。" };
  }
  if (policy.inviteCode && inviteCodeInput?.trim() === policy.inviteCode) {
    return { allowed: true, reason: "ok", message: "邀请码验证通过。" };
  }
  return {
    allowed: false,
    reason: policy.inviteCode ? "invite-required" : "forbidden",
    message: policy.inviteCode ? "请输入创作者提供的私人空间邀请码。" : "该私人空间未向当前账号开放。",
  };
}

export function loadTrustedSession(): TrustedSessionUser | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TrustedSessionUser;
  } catch {
    return null;
  }
}

export function saveTrustedSession(user: TrustedSessionUser | null): void {
  try {
    if (!user) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      mirrorKeyToVault(SESSION_STORAGE_KEY, null);
    } else {
      const raw = JSON.stringify(user);
      window.localStorage.setItem(SESSION_STORAGE_KEY, raw);
      mirrorKeyToVault(SESSION_STORAGE_KEY, raw);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function createCreatorDemoSession(displayName = "WORLD 创作者"): TrustedSessionUser {
  return {
    userId: "creator-self-001",
    handle: "@world_creator",
    displayName,
    role: "creator",
    friendIds: ["seedsan_uuid", "alicia_uuid", "mary_uuid"],
    authenticatedAtIso: new Date().toISOString(),
  };
}

export function loadSyncedWorldVisibility(worldId: string): WorldVisibility {
  try {
    const raw = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
    if (!raw) return "public";
    const map = JSON.parse(raw) as Record<string, WorldVisibility>;
    return map[worldId] ?? "public";
  } catch {
    return "public";
  }
}

export function saveSyncedWorldVisibility(worldId: string, visibility: WorldVisibility): void {
  try {
    const raw = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, WorldVisibility>) : {};
    map[worldId] = visibility;
    const serialized = JSON.stringify(map);
    window.localStorage.setItem(VISIBILITY_STORAGE_KEY, serialized);
    mirrorKeyToVault(VISIBILITY_STORAGE_KEY, serialized);
  } catch {
    // ignore
  }
}

export function isAdminRole(role: TrustedSessionUser["role"] | undefined | null): boolean {
  return role === "admin" || role === "super_admin";
}

export function isSuperAdminRole(role: TrustedSessionUser["role"] | undefined | null): boolean {
  return role === "super_admin";
}
