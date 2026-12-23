import type { SlActionId } from "./slMenuSchema";

/**
 * Second Life / Firestorm style left sidetoolbar + floating panels.
 * A pressed (active) toolbar button stays highlighted in accent blue while its
 * floater is open; only one floater is active at a time, matching SL behavior.
 */
export type SlSideFloaterId =
  | "people"
  | "appearance"
  | "inventory"
  | "search"
  | "conversations"
  | "camera"
  | "map"
  | "quickPrefs"
  | "stats";

export interface SlSideFloaterItem {
  id: SlSideFloaterId;
  icon: string;
  labelZh: string;
  labelEn: string;
  /** Existing viewer action opened when this sidetoolbar button is pressed. */
  actionId?: SlActionId;
  /** Local SL-style floater rendered directly by the desktop shell. */
  localFloater?: "people" | "conversations";
  /** Signed-out visitors are Explorers and cannot open avatar/inventory floaters. */
  requiresSignIn?: boolean;
}

export const SL_SIDE_FLOATER_ITEMS: readonly SlSideFloaterItem[] = [
  { id: "people", icon: "👥", labelZh: "联系人", labelEn: "People", localFloater: "people", requiresSignIn: true },
  { id: "appearance", icon: "👕", labelZh: "外观与穿搭", labelEn: "Appearance", actionId: "me.appearance.outfit", requiresSignIn: true },
  { id: "inventory", icon: "🎒", labelZh: "库存", labelEn: "Inventory", actionId: "content.inventory", requiresSignIn: true },
  { id: "search", icon: "🔍", labelZh: "搜索", labelEn: "Search", actionId: "comm.friends" },
  { id: "conversations", icon: "💬", labelZh: "会话", labelEn: "Conversations", localFloater: "conversations" },
  { id: "camera", icon: "📷", labelZh: "镜头控制", labelEn: "Camera", actionId: "me.camera" },
  { id: "map", icon: "🗺️", labelZh: "世界地图", labelEn: "Map", actionId: "world.miniMap" },
  { id: "quickPrefs", icon: "⚙️", labelZh: "快速偏好", labelEn: "Quick Preferences" },
  { id: "stats", icon: "📊", labelZh: "统计信息", labelEn: "Statistics" },
];

export function getVisibleSideFloaterItems(isSignedIn: boolean): SlSideFloaterItem[] {
  return SL_SIDE_FLOATER_ITEMS.filter((item) => isSignedIn || !item.requiresSignIn);
}

export function getSideFloaterItem(id: string | null): SlSideFloaterItem | undefined {
  return SL_SIDE_FLOATER_ITEMS.find((item) => item.id === id);
}

/**
 * Derive distinct SL active-button colors: pressed side toolbar buttons use the
 * bright blue fill + cyan outline, while a selected conversation uses teal.
 */
export function getSideFloaterButtonClass(active: boolean): string {
  return active ? "sl-side-floater-btn active" : "sl-side-floater-btn";
}

export function getSideConversationClass(active: boolean): string {
  return active ? "sl-conv-list-item active" : "sl-conv-list-item";
}
