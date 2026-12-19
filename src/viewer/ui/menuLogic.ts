import type { UserRole } from "../store/useShowroomStore";
import type { SlActionId, SlMenuItemNode } from "./slMenuSchema";

/** Capability context used to evaluate menu visibility, availability and reasons. */
export interface MenuContext {
  role: UserRole;
  /** Current parcel/space permission: may the user place or edit objects? */
  allowCreate: boolean;
  /** Creator Mode workspace is active in the viewer. */
  creatorModeActive?: boolean;
  /** True only while inside a UGC experience / room instance (voice etc.). */
  inExperience?: boolean;
}

export type MenuDisabledReason =
  | "creator_only"
  | "build_permission"
  | "requires_experience"
  | "not_implemented";

export interface MenuItemState {
  visible: boolean;
  enabled: boolean;
  reason?: MenuDisabledReason;
}

/** Actions that require a Creator and an editable space. */
const CREATOR_WORKSPACE_ACTIONS: ReadonlySet<SlActionId> = new Set<SlActionId>([
  "build.open",
  "build.tool.focus",
  "build.tool.move",
  "build.tool.rotate",
  "build.tool.create",
  "build.upload.glb",
  "build.upload.slXml",
  "build.terrain",
  "world.env.regionEditor",
]);

/** Actions that are only available inside an active UGC experience instance. */
const EXPERIENCE_ONLY_ACTIONS: ReadonlySet<SlActionId> = new Set<SlActionId>(["comm.voice"]);

/**
 * Top-level menus are hidden when the whole menu would be unusable for the
 * current capability context. Avoid showing a top-level Build menu full of
 * locked rows to Players who can never use it.
 */
export function isTopMenuVisible(menuId: string, ctx: MenuContext): boolean {
  if (menuId === "build") {
    return ctx.role === "creator" && ctx.allowCreate;
  }
  return true;
}

/** Evaluates one menu row; children are evaluated independently. */
export function evaluateMenuItem(item: SlMenuItemNode, ctx: MenuContext): MenuItemState {
  const creatorScoped =
    item.creatorOnly === true ||
    (item.actionId !== undefined && CREATOR_WORKSPACE_ACTIONS.has(item.actionId));

  if (creatorScoped) {
    if (ctx.role !== "creator") {
      return { visible: false, enabled: false, reason: "creator_only" };
    }
    if (!ctx.allowCreate) {
      return { visible: false, enabled: false, reason: "build_permission" };
    }
  }

  if (item.disabled) {
    return { visible: true, enabled: false, reason: "not_implemented" };
  }

  if (item.actionId && EXPERIENCE_ONLY_ACTIONS.has(item.actionId) && !ctx.inExperience) {
    return { visible: true, enabled: false, reason: "requires_experience" };
  }

  return { visible: true, enabled: true };
}

/** Filter a list to rows visible for the current context, keeping declaration order. */
export function visibleMenuItems(
  items: readonly SlMenuItemNode[],
  ctx: MenuContext,
): SlMenuItemNode[] {
  return items.filter((item) => evaluateMenuItem(item, ctx).visible);
}

export function disabledReasonText(reason: MenuDisabledReason | undefined): string {
  switch (reason) {
    case "creator_only":
      return "Creator role required / 需要卖家（创作者）角色";
    case "build_permission":
      return "Building is locked in this space / 当前空间未开放建造权限";
    case "requires_experience":
      return "Available inside an experience room / 进入体验房间后可用";
    case "not_implemented":
      return "Not available yet / 暂未开放";
    default:
      return "";
  }
}
