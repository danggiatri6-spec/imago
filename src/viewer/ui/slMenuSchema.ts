import type { UserRole } from "../store/useShowroomStore";

export type SlActionId =
  | "me.profile"
  | "me.appearance.shape"
  | "me.appearance.skin"
  | "me.appearance.outfit"
  | "me.appearance.myOutfit"
  | "me.appearance.hover"
  | "me.appearance.poseStand"
  | "me.movement.controls"
  | "me.movement.walk"
  | "me.movement.fly"
  | "me.movement.sitOrStand"
  | "me.movement.stopAnim"
  | "me.camera"
  | "me.preferences"
  | "comm.nearbyChat"
  | "comm.conversations"
  | "comm.friends"
  | "comm.voice"
  | "world.landmark"
  | "world.teleportHome"
  | "world.copySlurl"
  | "world.tp.skinHall"
  | "world.tp.landscape"
  | "world.tp.houses"
  | "world.tp.furniture"
  | "world.map"
  | "world.miniMap"
  | "world.aboutLand"
  | "world.env.personalLighting"
  | "world.env.regionEditor"
  | "world.env.inRealmPanel"
  | "build.creatorMode"
  | "build.open"
  | "build.tool.focus"
  | "build.tool.move"
  | "build.tool.rotate"
  | "build.tool.scale"
  | "build.tool.create"
  | "build.upload.glb"
  | "build.upload.slXml"
  | "build.terrain"
  | "build.options.landImpact"
  | "content.inventory"
  | "content.worn"
  | "help.aboutImago"
  | "help.shortcuts"
  | "adv.snapshot"
  | "adv.liveStream"
  | "adv.styleFilter"
  | "adv.rig.slBento"
  | "adv.rig.maxine"
  | "adv.rig.maxwell"
  | "adv.rig.makehuman"
  | "adv.stats"
  | "adv.mobileMode"
  | "adv.shortcuts";

export interface SlMenuItemNode {
  id: string;
  label: string;
  labelZh?: string;
  shortcut?: string;
  actionId?: SlActionId;
  creatorOnly?: boolean;
  disabled?: boolean;
  dividerAfter?: boolean;
  children?: SlMenuItemNode[];
}

export function getMenuLabel(item: Pick<SlMenuItemNode, "label" | "labelZh">, uiLanguage?: string): string {
  const language = (uiLanguage ?? "").toLowerCase();
  const isZh = language.startsWith("zh");
  const isBi = language === "bi";
  if (isBi) {
    if (item.labelZh) return `${item.labelZh} / ${item.label}`;
    const zh = item.label.match(/[\u4e00-\u9fa5][^\x00-\x7F]*/)?.[0]?.trim();
    const en = item.label.replace(/[\u4e00-\u9fa5]+/g, "").replace(/\s+/g, " ").trim();
    if (zh && en) return `${zh} / ${en}`;
    return item.label;
  }
  if (isZh && item.labelZh) return item.labelZh;
  if (isZh) {
    // Strip leading ASCII words when label is mixed like "Avatar 化身"
    const zhMatch = item.label.match(/[\u4e00-\u9fa5].*$/);
    if (zhMatch) return zhMatch[0].trim();
  }
  const enMatch = item.label.replace(/[\u4e00-\u9fa5]+/g, "").replace(/\s+/g, " ").trim();
  return enMatch || item.label;
}

export function isMenuItemEnabled(item: SlMenuItemNode, role: UserRole): boolean {
  if (item.creatorOnly && role !== "creator") return false;
  return true;
}

/**
 * Firestorm-compatible top-level menu order, checked against the official
 * FirestormViewer/phoenix-firestorm menu_viewer.xml (master).
 *
 * Native menus retain their Firestorm names and familiar grouping. Imago-only
 * workflows are deliberately isolated under the final "Imago" extension menu;
 * they are not presented as native Firestorm commands.
 */
export const SL_TOP_MENU_TREE: readonly SlMenuItemNode[] = [
  {
    id: "avatar",
    label: "Avatar 化身",
    children: [
      { id: "av-profile", label: "个人资料 Profile", actionId: "me.profile" },
      { id: "av-shape", label: "编辑体型 Edit Shape…", actionId: "me.appearance.shape" },
      { id: "av-skin", label: "编辑皮肤 Edit Skin…", actionId: "me.appearance.skin" },
      { id: "av-movement", label: "移动控制 Movement Controls…", actionId: "me.movement.controls" },
      { id: "av-camera", label: "相机控制 Camera Controls", shortcut: "Ctrl+K", actionId: "me.camera" },
      { id: "av-prefs", label: "偏好设置 Preferences", shortcut: "Ctrl+P", actionId: "me.preferences" },
    ],
  },
  {
    id: "comm",
    label: "Comm 通讯",
    children: [
      { id: "comm-chat", label: "附近聊天 Nearby Chat…", shortcut: "Ctrl+H", actionId: "comm.nearbyChat" },
      { id: "comm-conv", label: "即时消息 Instant Messages…", actionId: "comm.conversations" },
      { id: "comm-people", label: "好友 Friends…", actionId: "comm.friends" },
      { id: "comm-voice", label: "语音 / 静音 Voice", actionId: "comm.voice" },
    ],
  },
  {
    id: "world",
    label: "World 世界",
    children: [
      { id: "world-landmark", label: "地标 Places…", actionId: "world.landmark" },
      { id: "world-map", label: "世界地图 World Map…", actionId: "world.map" },
      { id: "world-minimap", label: "小地图开关 Mini-Map", shortcut: "Ctrl+Shift+M", actionId: "world.miniMap" },
      { id: "world-about", label: "当前空间信息 Space Info", actionId: "world.aboutLand" },
      { id: "world-copy-location", label: "复制位置链接 Copy Location URL", actionId: "world.copySlurl" },
      { id: "world-home", label: "传送回家 Teleport Home", shortcut: "Ctrl+Shift+H", actionId: "world.teleportHome" },
    ],
  },
  {
    id: "build",
    label: "Build 建造",
    children: [
      { id: "build-open", label: "建造 / 编辑 Build / Edit", shortcut: "Ctrl+B", actionId: "build.open", creatorOnly: true },
      { id: "tool-focus", label: "选择工具 Select Tool / Focus", shortcut: "Ctrl+1", actionId: "build.tool.focus", creatorOnly: true },
      { id: "tool-move", label: "移动 Move Tool", shortcut: "Ctrl+2", actionId: "build.tool.move", creatorOnly: true },
      { id: "tool-rot", label: "旋转 Edit Tool", shortcut: "Ctrl+3", actionId: "build.tool.rotate", creatorOnly: true },
      { id: "tool-create", label: "创建 Create Tool", shortcut: "Ctrl+4", actionId: "build.tool.create", creatorOnly: true },
      { id: "build-upload", label: "上传模型 Upload Model…", actionId: "build.upload.glb", creatorOnly: true },
      { id: "build-land-impact", label: "Land Impact / 容量检查", actionId: "build.options.landImpact" },
    ],
  },
  {
    id: "content",
    label: "Content 内容",
    children: [
      { id: "content-inventory", label: "物品栏 My Inventory", shortcut: "Ctrl+I", actionId: "content.inventory" },
      { id: "content-snapshot", label: "快照 Snapshots…", shortcut: "Ctrl+Shift+S", actionId: "adv.snapshot" },
    ],
  },
  {
    id: "help",
    label: "Help 帮助",
    children: [
      { id: "help-shortcuts", label: "操作与快捷键 Controls & Shortcuts", actionId: "help.shortcuts" },
      { id: "help-about", label: "关于 InRealm About InRealm", actionId: "help.aboutImago" },
    ],
  },
] as const;

export type PieActionId =
  | "touch" | "sit" | "sitSelf" | "friend" | "inspect" | "zoom" | "hud" | "edit" | "delete"
  | "build" | "terraform" | "teleport" | "appearance" | "poseStand" | "standUp" | "snapshot"
  | "aboutLand" | "more" | "takeCopy" | "returnObject" | "derender" | "blacklist"
  | "textureRefresh" | "resetSkeleton" | "editPbr" | "saveBackup" | "saveCollada" | "dumpXml"
  | "freeze" | "eject" | "detach" | "myProfile" | "friends" | "groups" | "hoverHeight"
  | "editShape" | "editSkin" | "editClothing" | "editAttachments"
  | "empty-1" | "empty-2" | "empty-3" | "empty-4" | "empty-5" | "empty-6" | "empty-7" | "empty-8"
  | "takeOff" | "clothes" | "hudMenu" | "detachMenu" | "detachAll" | "drop" | "scriptInfo"
  | "gestures" | "textures" | "mute" | "goTo" | "report" | "add" | "pay" | "im"
  | "giveCard" | "inviteGroup" | "faceTowards" | "muteText" | "muteVoice" | "derenderMenu"
  | "saveAs" | "inventory" | "showOriginal" | "addFavorite" | "removeFavorite"
  | "display" | "displayNormal" | "displayNever" | "displayFully" | "resetMenu"
  | "takeMenu" | "takeCopySeparate" | "takeCombined" | "takeSeparate" | "attachMenu"
  | "attachHud" | "wear" | "open" | "buy" | "buyPass" | "buyLand" | "muteParticle"
  | "call" | "muteParticleOwner";

export interface PieSectorSpec {
  id: PieActionId;
  label: string;
  creatorOnly?: boolean;
  separator?: boolean;
  children?: PieSectorSpec[];
}

const EMPTY = (id: PieActionId): PieSectorSpec => ({ id, label: "", separator: true });

export function isPieSectorLocked(sector: PieSectorSpec, role: UserRole, landOwnerModeActive = false): boolean {
  if (sector.separator) return true;
  if (!sector.creatorOnly || role === "creator") return false;
  return !(landOwnerModeActive && sector.id === "terraform");
}

const sector = (id: PieActionId, label: string, children?: PieSectorSpec[], creatorOnly = false): PieSectorSpec => ({
  id, label, ...(children ? { children } : {}), ...(creatorOnly ? { creatorOnly: true } : {}),
});
const blanks = (count: number): PieSectorSpec[] => Array.from({ length: count }, (_, i) => EMPTY(("empty-" + (i + 1)) as PieActionId));

const appearanceSectors: PieSectorSpec[] = [
  sector("hoverHeight", "Hover Height"), sector("editShape", "Edit Shape"),
  sector("editSkin", "Edit Skin"), sector("editClothing", "Clothing"),
  sector("editAttachments", "Attachment"), ...blanks(3),
];
const clothesSectors: PieSectorSpec[] = [
  sector("editClothing", "Shirt"), sector("editClothing", "Pants"), sector("editClothing", "Shoes"),
  sector("editClothing", "Socks"), sector("editClothing", "Jacket"), sector("editClothing", "Gloves"),
  sector("editClothing", "All Clothes"), sector("editClothing", "Tattoo"),
];
const detachSectors: PieSectorSpec[] = [
  sector("detach", "Head"), sector("detach", "Chest"), sector("detach", "Left Hand"),
  sector("detach", "Right Hand"), sector("detach", "Left Foot"), sector("detach", "Right Foot"),
  sector("detach", "HUD"), sector("detachAll", "Detach All"),
];
const derenderSectors: PieSectorSpec[] = [sector("derender", "Temporary"), sector("blacklist", "Blacklist"), ...blanks(6)];
const saveAsSectors: PieSectorSpec[] = [sector("saveBackup", "Backup"), sector("saveCollada", "Collada"), ...blanks(6)];
const inventorySectors: PieSectorSpec[] = [
  sector("addFavorite", "Add Favorite"), sector("removeFavorite", "Remove Favorite"),
  sector("showOriginal", "Show Original"), ...blanks(5),
];
const displaySectors: PieSectorSpec[] = [
  sector("displayNormal", "Normally"), sector("displayNever", "Never"), sector("displayFully", "Fully"), ...blanks(5),
];
const resetSectors: PieSectorSpec[] = [sector("resetSkeleton", "Skeleton"), sector("textureRefresh", "Tex Refresh"), ...blanks(6)];

const avatarOtherMore: PieSectorSpec[] = [
  sector("freeze", "Freeze", undefined, true), sector("giveCard", "Give Card"),
  sector("inviteGroup", "Invite to Group"), sector("faceTowards", "Face Towards"),
  sector("eject", "Eject", undefined, true), sector("derenderMenu", "Derender >", derenderSectors),
  sector("more", "More >", [
    sector("textures", "Textures"), sector("scriptInfo", "Script Info"), sector("call", "Call"),
    sector("zoom", "Zoom In"), sector("textureRefresh", "Tex Refresh"),
    sector("resetMenu", "Reset >", resetSectors), sector("display", "Display >", displaySectors), EMPTY("empty-1"),
  ]),
  EMPTY("empty-1"),
];
const objectMore: PieSectorSpec[] = [
  sector("delete", "Delete", undefined, true), sector("wear", "Wear"), sector("takeCopy", "Take Copy"),
  sector("attachHud", "Attach HUD >", [sector("wear", "Center 2"), sector("wear", "Top Right"), sector("wear", "Bottom"), ...blanks(5)]),
  sector("attachMenu", "Attach >", [
    sector("wear", "Head"), sector("wear", "Chest"), sector("wear", "Left Hand"), sector("wear", "Right Hand"),
    sector("wear", "Left Foot"), sector("wear", "Right Foot"), sector("wear", "HUD"), sector("wear", "More…"),
  ]),
  sector("returnObject", "Return", undefined, true), sector("edit", "Edit", undefined, true),
  sector("more", "More >", [
    sector("resetMenu", "Reset >", resetSectors), sector("derenderMenu", "Derender >", derenderSectors),
    sector("report", "Report"), sector("saveAs", "Save as >", saveAsSectors),
    sector("display", "Display >", displaySectors), sector("scriptInfo", "Scripts / Script Info"),
    sector("inspect", "Inspect"), EMPTY("empty-1"),
  ]),
];
const attachmentSelfMore: PieSectorSpec[] = [
  sector("textureRefresh", "Tex Refresh"), sector("scriptInfo", "Script Info"), sector("touch", "Touch"),
  sector("derenderMenu", "Derender >", derenderSectors), sector("saveAs", "Save as >", saveAsSectors),
  sector("inventory", "Inventory >", inventorySectors), sector("inspect", "Inspect", [sector("inspect", "Inspect"), sector("textures", "Textures"), ...blanks(6)]), sector("editPbr", "Edit PBR Material"),
];

export type PieTargetType = "object" | "terrain" | "self" | "avatar_other" | "attachment_self" | "attachment_other" | "mute_particle";
export interface PieMenuState { isSitting?: boolean; }

/** Eight fixed 45-degree slots; blank sectors preserve Firestorm direction memory. */
export function getPieSectors(targetType: PieTargetType, state: PieMenuState = {}): PieSectorSpec[] {
  const sitSector = state.isSitting
    ? sector("standUp", "Stand Up")
    : sector(targetType === "self" ? "sitSelf" : "sit", targetType === "self" ? "Sit Down" : "Sit Here");

  if (targetType === "self") return [
    sector("myProfile", "Profile"), sector("groups", "Groups"),
    sector("takeOff", "Take Off >", [
      sector("clothes", "Clothes >", clothesSectors),
      sector("hudMenu", "HUD >", blanks(8)),
      sector("detachMenu", "Detach >", detachSectors),
      ...blanks(4), sector("detachAll", "Detach All"),
    ]),
    sitSector, sector("scriptInfo", "Script Info"), sector("gestures", "Gestures"),
    sector("appearance", "Appearance >", appearanceSectors), sector("textures", "Textures"),
  ];
  if (targetType === "attachment_self") return [
    sector("myProfile", "Profile"), sector("drop", "Drop"), sector("more", "More >", attachmentSelfMore),
    sitSector, sector("detach", "Detach"), sector("gestures", "Gestures"),
    sector("appearance", "Appearance >", appearanceSectors), sector("edit", "Edit", undefined, true),
  ];
  if (targetType === "avatar_other") return [
    sector("inspect", "Profile"),
    sector("mute", "Mute >", [sector("muteVoice", "Mute Voice"), sector("muteText", "Mute Text"), ...blanks(6)]),
    sector("goTo", "Go to"), sector("report", "Report"),
    sector("add", "Add >", [sector("friend", "As Friend"), sector("inviteGroup", "To Set"), ...blanks(6)]),
    sector("pay", "Pay"), sector("more", "More >", avatarOtherMore), sector("im", "IM"),
  ];
  if (targetType === "attachment_other") return [
    sector("inspect", "Profile"),
    sector("mute", "Mute >", [sector("muteVoice", "Mute Voice"), sector("muteText", "Mute Text"), ...blanks(6)]),
    sector("goTo", "Go to"), sector("report", "Report"),
    sector("add", "Add >", [sector("friend", "As Friend"), sector("inviteGroup", "To Set"), ...blanks(6)]),
    sector("pay", "Pay"),
    sector("more", "More >", [
      ...avatarOtherMore.slice(0, 5), sector("inspect", "Inspect"),
      sector("derenderMenu", "Derender >", derenderSectors), EMPTY("empty-1"),
    ]),
    sector("im", "IM"),
  ];
  if (targetType === "object") return [
    sector("open", "Open"), sector("build", "Create", undefined, true), sector("touch", "Touch"), sitSector,
    sector("buy", "Buy"),
    sector("takeMenu", "Take >", [
      sector("hud", "Take"), sector("takeCopy", "Take Copy"), sector("takeCombined", "Take: Combined"),
      sector("takeSeparate", "Take: Separately"), ...blanks(4),
    ]),
    sector("pay", "Pay"), sector("more", "More >", objectMore),
  ];
  if (targetType === "mute_particle") return [
    sector("muteParticle", "Mute Particle Owner"), ...blanks(7),
  ];
  return [
    sector("aboutLand", "About Land"), sector("build", "Create", undefined, true),
    sector("teleport", "Go Here"), sector("sit", "Sit Here"), sector("muteParticle", "Mute Part. Own."),
    sector("buyPass", "Buy Pass"), sector("terraform", "Edit Terrain", undefined, true),
    sector("buyLand", "Buy This Land"),
  ];
}

export function getPieMoreSectors(targetType: PieTargetType): PieSectorSpec[] {
  return getPieSectors(targetType).find((item) => item.id === "more")?.children ?? [];
}

/** Resolve nested radial menus through a parent path; the schema supports up to four levels. */
export function getPieSubmenuSectors(targetType: PieTargetType, path: readonly PieActionId[]): PieSectorSpec[] {
  let sectors = getPieSectors(targetType);
  for (const id of path) {
    const parent = sectors.find((item) => item.id === id);
    if (!parent?.children) return [];
    sectors = parent.children;
  }
  return sectors;
}
