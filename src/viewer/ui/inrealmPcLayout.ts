/**
 * InRealm (里界) PC minimal layout: one 44px left rail with 7 unique entries,
 * up to two side-docked floating panels (first next to the rail, second on the
 * right), and a single bottom chat capsule. No persistent top menu or bottom
 * toolbar, so vertical space belongs to the 3D viewport.
 *
 * Active/pressed state uses cool blue or pure white only; green hues are avoided
 * across the PC HUD so selected items read consistently on every scene.
 */

export type IrRailPanelId =
  | "avatar"
  | "inventory"
  | "places"
  | "camera"
  | "move"
  | "build"
  | "menu";

export type IrPanelSide = "left" | "right";

export interface IrRailItem {
  id: IrRailPanelId;
  icon: "avatar" | "inventory" | "places" | "camera" | "move" | "build" | "menu";
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
  /** Bottom of the rail holds Menu ≡; all other entries stay top-down. */
  atBottom?: boolean;
  /** Signed-out Explorers can browse but cannot open avatar/inventory actions. */
  requiresSignIn?: boolean;
  /** Build Inspector always docks to the right and is context-driven. */
  forceSide?: IrPanelSide;
}

export const IR_RAIL_ITEMS: readonly IrRailItem[] = [
  {
    id: "avatar", icon: "avatar", labelZh: "形象与穿搭", labelEn: "Avatar & Outfits",
    descZh: "预设形象与我的成套服装：一键保存、穿搭切换与精调",
    descEn: "Presets and My Outfits: save, wear and customize looks",
    requiresSignIn: true,
  },
  {
    id: "inventory", icon: "inventory", labelZh: "物品栏 Inventory", labelEn: "My Inventory",
    descZh: "身体、服装、物体、地标、贴图与云端库存（收藏即物品栏）",
    descEn: "Bodies, clothing, objects, landmarks, textures and cloud assets",
    requiresSignIn: true,
  },
  {
    id: "places", icon: "places", labelZh: "空间与人", labelEn: "Places & People",
    descZh: "在线用户、开放空间搜索、地标切换与传送",
    descEn: "Online people, open worlds, landmarks and teleport",
  },
  {
    id: "camera", icon: "camera", labelZh: "镜头与直播", labelEn: "Camera & Live",
    descZh: "拍照/录像模式、灯光焦距、景深与直播推流控制",
    descEn: "Photo/video mode, lighting, focus, DOF and live stream",
  },
  {
    id: "move", icon: "move", labelZh: "移动与视角", labelEn: "Move & View",
    descZh: "步行/跑步/飞行与第一/第三人称、环绕视角切换",
    descEn: "Walk, run, fly and first/third-person orbit views",
  },
  {
    id: "build", icon: "build", labelZh: "建造检查器", labelEn: "Build Inspector",
    descZh: "模型导入、位置旋转缩放、贴图平铺与链接部件拆解",
    descEn: "Model import, transform, texture repeat and unlinking",
    forceSide: "right",
    requiresSignIn: true,
  },
  {
    id: "menu", icon: "menu", labelZh: "菜单", labelEn: "Menu",
    descZh: "账号、偏好设置、环境滤镜、快捷键、OBS 与工作区模式",
    descEn: "Account, preferences, filters, shortcuts, OBS and workspace",
    atBottom: true,
  },
];

export const IR_RAIL_BOTTOM_ID: IrRailPanelId = "menu";

export function getVisibleIrRailItems(isSignedIn: boolean): IrRailItem[] {
  return IR_RAIL_ITEMS.filter((item) => isSignedIn || !item.requiresSignIn);
}

export function getIrRailItem(id: IrRailPanelId | null): IrRailItem | undefined {
  return IR_RAIL_ITEMS.find((item) => item.id === id);
}

export function getIrRailButtonClass(active: boolean): string {
  return active ? "ir-rail-btn active" : "ir-rail-btn";
}

/**
 * Toggle a panel in the at-most-two open panel list.
 * - First opened panel docks beside the rail (left).
 * - Opening a second panel docks it on the right, leaving the center free.
 * - Opening a third replaces the oldest open panel.
 * - `build` and `menu` always dock to the right.
 */
export function toggleIrPanel(
  open: readonly IrRailPanelId[],
  id: IrRailPanelId,
): IrRailPanelId[] {
  if (open.includes(id)) return open.filter((item) => item !== id);
  const item = getIrRailItem(id);
  const withoutDupes = open.filter((itemId) => itemId !== id);
  if (item?.forceSide === "right") {
    const left = withoutDupes.filter((panelId) => getIrRailItem(panelId)?.forceSide !== "right");
    return [...left.slice(-1), id];
  }
  if (withoutDupes.length >= 2) return [withoutDupes[1]!, id];
  return [...withoutDupes, id];
}

export function getIrPanelSide(open: readonly IrRailPanelId[], id: IrRailPanelId): IrPanelSide {
  const item = getIrRailItem(id);
  if (item?.forceSide === "right") return "right";
  if (id === "menu") return "right";
  const index = open.indexOf(id);
  if (index < 0) return "left";
  const othersBefore = open.slice(0, index).filter((panelId) => getIrRailItem(panelId)?.forceSide !== "right");
  return othersBefore.length >= 1 ? "right" : "left";
}

export interface IrEnvFilter {
  id: string;
  labelZh: string;
  labelEn: string;
  /** CSS filter applied to the viewport tint layer only (never to UI text). */
  swatch: string;
}

export const IR_ENV_FILTERS: readonly IrEnvFilter[] = [
  { id: "anime-clear", labelZh: "Anime Clear", labelEn: "Anime Clear", swatch: "linear-gradient(135deg,#cfe9ff,#eef7ff)" },
  { id: "cyberpunk", labelZh: "Cyberpunk", labelEn: "Cyberpunk", swatch: "linear-gradient(135deg,#5b3df5,#38bdf8)" },
  { id: "dreamcore", labelZh: "Dreamcore", labelEn: "Dreamcore", swatch: "linear-gradient(135deg,#f9c8f0,#a5b4fc)" },
  { id: "dark-fantasy", labelZh: "Dark Fantasy", labelEn: "Dark Fantasy", swatch: "linear-gradient(135deg,#3b2f63,#6b7280)" },
  { id: "van-gogh", labelZh: "Van Gogh", labelEn: "Van Gogh", swatch: "linear-gradient(135deg,#facc15,#2563eb)" },
];

export type IrChatChannel = "world" | "im";

export function getIrChatChannelClass(channel: IrChatChannel): string {
  return channel === "im" ? "ir-chat-channel-dot im" : "ir-chat-channel-dot";
}
