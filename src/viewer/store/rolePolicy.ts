import type { UserRole } from "./useShowroomStore";

/**
 * Identity & permission model:
 * - Unregistered visitor => Explorer (browse/try-on only, no account).
 * - Public registration => Player, granted one personal Homestead land.
 * - On their own land, a Player has scoped Creator rights (build/rez/terrain/env).
 * - Global Creator status is only valid when granted by an Admin after an
 *   approved promotion request; clients can never self-assign it.
 */
export interface IdentityAccess {
  role: UserRole;
  isSignedIn: boolean;
  isLandOwner: boolean;
  landOwnerModeActive?: boolean;
}

export function isApprovedCreator(role: UserRole | null | undefined): boolean {
  return role === "creator" || role === "admin";
}

export function isExplorerRole(role: UserRole | null | undefined): boolean {
  return role === "explorer";
}

/** Resolve the viewer role strictly from verified session input. */
export function resolveViewerRole(params: {
  isSignedIn: boolean;
  sessionRole?: string | null;
  localRole?: string | null;
}): UserRole {
  if (!params.isSignedIn) return "explorer";
  const raw = (params.sessionRole ?? params.localRole ?? "").toLowerCase();
  if (raw === "admin" || raw === "super_admin") return "admin";
  if (raw === "creator") return "creator";
  return "player";
}

/** Global Creator rights (publishing/uploading across the platform). */
export function canUseGlobalCreatorTools(role: UserRole | null | undefined): boolean {
  return isApprovedCreator(role);
}

/** Creator rights scoped to the current land: approved Creator or owner of this land. */
export function canUseLandCreatorTools(access: IdentityAccess): boolean {
  if (isApprovedCreator(access.role)) return true;
  return access.isSignedIn && access.role === "player" && access.isLandOwner;
}

export function getRoleBadgeLabel(role: UserRole): "EXPLORER" | "PLAYER" | "CREATOR" | "ADMIN" {
  switch (role) {
    case "explorer": return "EXPLORER";
    case "creator": return "CREATOR";
    case "admin": return "ADMIN";
    default: return "PLAYER";
  }
}
