/**
 * InRealm Mobile 3-Tier Menu Architecture (inspired by VRChat Mobile)
 *
 * Layer 0: Minimal 3D Viewport HUD (Floating Thumbstick, Jump/Crouch-Prone, Mic, Menu)
 * Layer 1: Quick Menu (6 Core Tabs: World / Avatar / Social / Inventory / Build / Settings + Expand + Wings)
 * Layer 2: Action Menu (Radial Wheel for instant avatar expressions, dance, sit/prone, furniture, items, mirror, camera, voice, quick social)
 * Layer 3: Main Menu (Full Management Center: 11 Sections — World Directory, Landmarks, My Worlds, Avatar Studio, Wardrobe, Friends, Groups, Marketplace, Inventory, Events, Account)
 */

export type MobileMenuLayer = "closed" | "quick-menu" | "action-radial" | "main-menu";

export type QuickMenuTabId = "world" | "avatar" | "social" | "inventory" | "build" | "settings";

export type MainMenuTabId =
  | "world-directory"
  | "landmarks"
  | "my-worlds"
  | "avatar-studio"
  | "wardrobe"
  | "friends"
  | "groups"
  | "marketplace"
  | "inventory"
  | "events"
  | "account";

export type ActionSectorId = "expressions" | "furniture" | "mirror" | "camera" | "social" | "options";

export type MobileStance = "stand" | "crouch" | "prone";

export interface QuickMenuTabDef {
  id: QuickMenuTabId;
  icon: string;
  label: string;
  zhLabel: string;
  /** Target Main Menu tab when double-tapping this Quick Menu tab or tapping Expand */
  expandToMainTab: MainMenuTabId;
}

export interface MainMenuTabDef {
  id: MainMenuTabId;
  icon: string;
  label: string;
  englishLabel: string;
}

export interface ActionWheelItem {
  id: string;
  icon: string;
  label: string;
  englishLabel: string;
  actionType: "submenu" | "trigger";
  submenuId?: ActionSectorId;
  command?:
    | "gesture:wave"
    | "gesture:cheer"
    | "gesture:clap"
    | "gesture:reset"
    | "stance:crouch"
    | "stance:prone"
    | "style:realistic"
    | "style:semi-realistic"
    | "style:comic"
    | "panel:profile"
    | "panel:chat"
    | "toggle:decorate"
    | "toggle:mirror"
    | "panel:favorites"
    | "panel:capture"
    | "panel:camera"
    | "panel:env"
    | "panel:space"
    | "action:bookmark"
    | "action:pure-chat"
    | "toggle:safe-mode"
    | "toggle:earmuff"
    | "action:respawn"
    | "open:main-menu";
}

export interface MobileControlsConfig {
  floatingThumbstick: boolean;
  autoWalkEnabled: boolean;
  interactionMode: "direct-touch" | "reticle-aim";
  earmuffMode: boolean;
  safeMode: boolean;
}

export const DEFAULT_MOBILE_CONTROLS_CONFIG: MobileControlsConfig = {
  floatingThumbstick: true,
  autoWalkEnabled: true,
  interactionMode: "direct-touch",
  earmuffMode: false,
  safeMode: false,
};

/** InRealm Level 1: Quick Menu (6 Core Tabs) */
export const QUICK_MENU_TABS: readonly QuickMenuTabDef[] = [
  { id: "world", icon: "🌍", label: "World", zhLabel: "世界", expandToMainTab: "world-directory" },
  { id: "avatar", icon: "🪪", label: "Avatar", zhLabel: "人物", expandToMainTab: "avatar-studio" },
  { id: "social", icon: "👥", label: "Social", zhLabel: "社交", expandToMainTab: "friends" },
  { id: "inventory", icon: "🎒", label: "Inventory", zhLabel: "库存", expandToMainTab: "inventory" },
  { id: "build", icon: "🔨", label: "Build", zhLabel: "建造", expandToMainTab: "my-worlds" },
  { id: "settings", icon: "⚙️", label: "Settings", zhLabel: "设置", expandToMainTab: "account" },
];

/** InRealm Level 2: Full Management Center (Main Menu — 11 Sections) */
export const MAIN_MENU_TABS: readonly MainMenuTabDef[] = [
  { id: "world-directory", icon: "🌍", label: "世界目录", englishLabel: "World Directory" },
  { id: "landmarks", icon: "📍", label: "地标", englishLabel: "Landmarks" },
  { id: "my-worlds", icon: "🏡", label: "我的世界", englishLabel: "My Worlds" },
  { id: "avatar-studio", icon: "🪪", label: "人物工作室", englishLabel: "Avatar Studio" },
  { id: "wardrobe", icon: "👗", label: "服装管理", englishLabel: "Wardrobe" },
  { id: "friends", icon: "👥", label: "好友", englishLabel: "Friends" },
  { id: "groups", icon: "🏛️", label: "社群", englishLabel: "Groups" },
  { id: "marketplace", icon: "🛍️", label: "市场", englishLabel: "Marketplace" },
  { id: "inventory", icon: "🎒", label: "仓库", englishLabel: "Inventory" },
  { id: "events", icon: "📅", label: "活动", englishLabel: "Events" },
  { id: "account", icon: "⚙️", label: "账户", englishLabel: "Account" },
];

/** InRealm Level 3: Action Menu (6-Sector Radial Wheel for instant in-scene actions) */
export const ACTION_WHEEL_ROOT: readonly ActionWheelItem[] = [
  { id: "expressions", icon: "😊", label: "表情舞蹈", englishLabel: "Expressions", actionType: "submenu", submenuId: "expressions" },
  { id: "furniture", icon: "🛋️", label: "家具物品", englishLabel: "Furniture", actionType: "submenu", submenuId: "furniture" },
  { id: "mirror", icon: "🪞", label: "个人镜子", englishLabel: "Mirror", actionType: "trigger", command: "toggle:mirror" },
  { id: "camera", icon: "📷", label: "拍照语音", englishLabel: "Camera & Voice", actionType: "submenu", submenuId: "camera" },
  { id: "social", icon: "💬", label: "快捷社交", englishLabel: "Quick Social", actionType: "submenu", submenuId: "social" },
  { id: "options", icon: "⚙️", label: "外观选项", englishLabel: "Options", actionType: "submenu", submenuId: "options" },
];

export const ACTION_WHEEL_SUBMENUS: Record<Exclude<ActionSectorId, "mirror">, readonly ActionWheelItem[]> = {
  expressions: [
    { id: "expr-wave", icon: "👋", label: "招手", englishLabel: "Wave", actionType: "trigger", command: "gesture:wave" },
    { id: "expr-cheer", icon: "💃", label: "舞蹈欢呼", englishLabel: "Dance", actionType: "trigger", command: "gesture:cheer" },
    { id: "expr-clap", icon: "🙌", label: "鼓掌", englishLabel: "Clap", actionType: "trigger", command: "gesture:clap" },
    { id: "expr-sit", icon: "🪑", label: "坐下/半蹲", englishLabel: "Sit / Crouch", actionType: "trigger", command: "stance:crouch" },
    { id: "expr-prone", icon: "🛌", label: "躺下", englishLabel: "Lie Down", actionType: "trigger", command: "stance:prone" },
    { id: "expr-reset", icon: "🔁", label: "站立重置", englishLabel: "Stand Reset", actionType: "trigger", command: "gesture:reset" },
  ],
  furniture: [
    { id: "furn-decorate", icon: "🔨", label: "家具摆放", englishLabel: "Place Furniture", actionType: "trigger", command: "toggle:decorate" },
    { id: "furn-favs", icon: "🎒", label: "随身物品", englishLabel: "Inventory", actionType: "trigger", command: "panel:favorites" },
    { id: "furn-env", icon: "🌤️", label: "灯光季节", englishLabel: "Lighting & Sky", actionType: "trigger", command: "panel:env" },
  ],
  camera: [
    { id: "cam-capture", icon: "📷", label: "拍照/直播", englishLabel: "Photo / Stream", actionType: "trigger", command: "panel:capture" },
    { id: "cam-voice", icon: "🎙️", label: "语音控制", englishLabel: "Voice Controls", actionType: "trigger", command: "panel:chat" },
    { id: "cam-ctrl", icon: "👁️", label: "镜头模式", englishLabel: "Camera Mode", actionType: "trigger", command: "panel:camera" },
    { id: "cam-bookmark", icon: "📌", label: "收藏地标", englishLabel: "Save Landmark", actionType: "trigger", command: "action:bookmark" },
  ],
  social: [
    { id: "soc-chat", icon: "💬", label: "聊天表情", englishLabel: "Chat & Emotes", actionType: "trigger", command: "panel:chat" },
    { id: "soc-space", icon: "👥", label: "房间人群", englishLabel: "Nearby People", actionType: "trigger", command: "panel:space" },
    { id: "soc-safe", icon: "🛡️", label: "安全模式", englishLabel: "Safe Mode", actionType: "trigger", command: "toggle:safe-mode" },
    { id: "soc-purechat", icon: "🔋", label: "纯聊天省电", englishLabel: "Low-Power Chat", actionType: "trigger", command: "action:pure-chat" },
  ],
  options: [
    { id: "opt-real", icon: "📷", label: "写实画风", englishLabel: "Realistic", actionType: "trigger", command: "style:realistic" },
    { id: "opt-semi", icon: "✨", label: "半写实", englishLabel: "Semi-Realistic", actionType: "trigger", command: "style:semi-realistic" },
    { id: "opt-comic", icon: "🗯️", label: "漫画风", englishLabel: "Comic Style", actionType: "trigger", command: "style:comic" },
    { id: "opt-earmuff", icon: "🎧", label: "耳罩模式", englishLabel: "Earmuff Mode", actionType: "trigger", command: "toggle:earmuff" },
    { id: "opt-respawn", icon: "📍", label: "回出生点", englishLabel: "Respawn", actionType: "trigger", command: "action:respawn" },
    { id: "opt-main", icon: "⤢", label: "管理中心", englishLabel: "Main Menu", actionType: "trigger", command: "open:main-menu" },
  ],
};

export function getQuickMenuTabLabel(tab: QuickMenuTabDef, isEn: boolean): string {
  return isEn ? tab.label : tab.zhLabel;
}

export function getMainMenuTabLabel(tab: MainMenuTabDef, isEn: boolean): string {
  return isEn ? tab.englishLabel : tab.label;
}

export function getActionWheelItemLabel(item: ActionWheelItem, isEn: boolean): string {
  return isEn ? item.englishLabel : item.label;
}

export interface MobileMenuTreeState {
  layer: MobileMenuLayer;
  quickTab: QuickMenuTabId;
  mainTab: MainMenuTabId;
  wingsOpen: boolean;
  /** Remembered submenu inside Action Radial Wheel */
  actionSubmenu: Exclude<ActionSectorId, "mirror"> | null;
}

export function createInitialMobileMenuTreeState(): MobileMenuTreeState {
  return {
    layer: "closed",
    quickTab: "world",
    mainTab: "world-directory",
    wingsOpen: false,
    actionSubmenu: null,
  };
}

export function resolveQuickTabExpandTarget(tab: QuickMenuTabId): MainMenuTabId {
  const found = QUICK_MENU_TABS.find((t) => t.id === tab);
  return found ? found.expandToMainTab : "world-directory";
}

export function toggleQuickMenu(state: MobileMenuTreeState): MobileMenuTreeState {
  if (state.layer === "quick-menu") {
    return { ...state, layer: "closed" };
  }
  return { ...state, layer: "quick-menu", quickTab: "world" };
}

export function openActionRadial(state: MobileMenuTreeState): MobileMenuTreeState {
  if (state.layer === "action-radial") {
    return { ...state, layer: "closed" };
  }
  return { ...state, layer: "action-radial" };
}

export function expandQuickToMain(state: MobileMenuTreeState, explicitTab?: MainMenuTabId): MobileMenuTreeState {
  return {
    ...state,
    layer: "main-menu",
    mainTab: explicitTab ?? resolveQuickTabExpandTarget(state.quickTab),
  };
}

export function getActiveActionWheelItems(
  submenu: Exclude<ActionSectorId, "mirror"> | null,
): readonly ActionWheelItem[] {
  return submenu ? ACTION_WHEEL_SUBMENUS[submenu] : ACTION_WHEEL_ROOT;
}
