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
  /** SL/Firestorm floater name this button maps to. */
  slFloaterName: string;
  /** Short functional description shown in the button tooltip. */
  descZh: string;
  descEn: string;
  /** Existing viewer action opened when this sidetoolbar button is pressed. */
  actionId?: SlActionId;
  /** Local SL-style floater rendered directly by the desktop shell. */
  localFloater?: "people" | "conversations";
  /** Signed-out visitors are Explorers and cannot open avatar/inventory floaters. */
  requiresSignIn?: boolean;
}

export const SL_SIDE_FLOATER_ITEMS: readonly SlSideFloaterItem[] = [
  {
    id: "people", icon: "👥", labelZh: "联系人", labelEn: "People", slFloaterName: "floater_people.xml",
    descZh: "在线联系人、搜索与发起会话", descEn: "Online contacts, search and start a conversation",
    localFloater: "people", requiresSignIn: true,
  },
  {
    id: "appearance", icon: "👕", labelZh: "外观与穿搭", labelEn: "Appearance", slFloaterName: "floater_appearance.xml",
    descZh: "体型、皮肤、衣物与穿搭预设", descEn: "Shape, skin, clothing and outfit presets",
    actionId: "me.appearance.outfit", requiresSignIn: true,
  },
  {
    id: "inventory", icon: "🎒", labelZh: "物品栏", labelEn: "My Inventory", slFloaterName: "floater_inventory.xml",
    descZh: "分类文件夹、物品搜索与拖放摆放", descEn: "Folder tree, item search and drag-to-rez",
    actionId: "content.inventory", requiresSignIn: true,
  },
  {
    id: "search", icon: "🔍", labelZh: "搜索", labelEn: "Search", slFloaterName: "floater_search.xml",
    descZh: "按名称、标签或描述查找世界与人", descEn: "Find worlds and people by name, tag or description",
    actionId: "comm.friends",
  },
  {
    id: "conversations", icon: "💬", labelZh: "会话", labelEn: "Conversations", slFloaterName: "floater_im.xml",
    descZh: "附近聊天与私聊窗口、会话列表与输入", descEn: "Nearby chat and IM threads, conversation list and input",
    localFloater: "conversations",
  },
  {
    id: "camera", icon: "📷", labelZh: "镜头控制", labelEn: "Camera", slFloaterName: "floater_camera.xml",
    descZh: "跟随、第一人称、轨道与飞拍机位", descEn: "Follow, mouselook, orbit and flycam presets",
    actionId: "me.camera",
  },
  {
    id: "map", icon: "🗺️", labelZh: "世界地图", labelEn: "Map", slFloaterName: "floater_worldmap.xml",
    descZh: "展区地点与一键传送", descEn: "Destinations and one-click teleport",
    actionId: "world.miniMap",
  },
  {
    id: "quickPrefs", icon: "⚙️", labelZh: "快速偏好", labelEn: "Quick Preferences", slFloaterName: "floater_quickprefs.xml",
    descZh: "画质、绘制距离、LOD 与个人光照", descEn: "Quality, draw distance, LOD and personal lighting",
  },
  {
    id: "stats", icon: "📊", labelZh: "统计信息", labelEn: "Statistics", slFloaterName: "floater_stats.xml",
    descZh: "FPS、绘制调用、三角形与 Land Impact", descEn: "FPS, draw calls, triangles and Land Impact",
  },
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
