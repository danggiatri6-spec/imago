import type { UserRole } from "../store/useShowroomStore";

export type SlActionId =
  | "me.profile"
  | "me.appearance.shape"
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
  | "adv.rig.vrm"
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
  const isZh = (uiLanguage ?? "").toLowerCase().startsWith("zh");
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
      { id: "av-shape", label: "外观 Appearance…", actionId: "me.appearance.shape" },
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
  | "touch"
  | "sit"
  | "friend"
  | "inspect"
  | "zoom"
  | "hud"
  | "edit"
  | "delete"
  | "build"
  | "terraform"
  | "teleport"
  | "appearance"
  | "poseStand"
  | "standUp"
  | "snapshot"
  | "aboutLand"
  | "more"
  | "takeCopy"
  | "returnObject"
  | "derender"
  | "blacklist"
  | "textureRefresh"
  | "resetSkeleton"
  | "editPbr"
  | "saveBackup"
  | "saveCollada"
  | "dumpXml"
  | "freeze"
  | "eject"
  | "detach"
  | "myProfile"
  | "friends"
  | "groups"
  | "hoverHeight"
  | "editShape"
  | "editSkin"
  | "editClothing"
  | "editAttachments";

export interface PieSectorSpec {
  id: PieActionId;
  label: string;
  creatorOnly?: boolean;
}

export function isPieSectorLocked(
  sector: PieSectorSpec,
  role: UserRole,
  landOwnerModeActive = false,
): boolean {
  if (!sector.creatorOnly || role === "creator") return false;
  return !(landOwnerModeActive && sector.id === "terraform");
}

/** Firestorm-style radial menus separated by hit target. */
export type PieTargetType = "object" | "terrain" | "self" | "avatar_other" | "attachment_self";

export function getPieSectors(targetType: PieTargetType): PieSectorSpec[] {
  if (targetType === "object") {
    return [
      { id: "touch", label: "Touch" },
      { id: "sit", label: "Sit Here" },
      { id: "hud", label: "Take" },
      { id: "zoom", label: "Zoom In" },
      { id: "inspect", label: "Inspect" },
      { id: "edit", label: "Edit", creatorOnly: true },
      { id: "delete", label: "Delete", creatorOnly: true },
      { id: "more", label: "More >" },
    ];
  }
  if (targetType === "self") {
    return [
      { id: "appearance", label: "Appearance" },
      { id: "sit", label: "Sit Down" },
      { id: "resetSkeleton", label: "Reset Skeleton & Animations" },
      { id: "myProfile", label: "My Profile" },
      { id: "friends", label: "My Friends" },
      { id: "groups", label: "My Groups" },
      { id: "zoom", label: "Zoom In" },
      { id: "inspect", label: "Inspect" },
      { id: "textureRefresh", label: "Refresh Textures" },
    ];
  }
  if (targetType === "avatar_other") {
    return [
      { id: "inspect", label: "Profile" },
      { id: "friend", label: "Offer Friendship" },
      { id: "zoom", label: "Zoom In" },
      { id: "derender", label: "Derender" },
      { id: "blacklist", label: "Blacklist" },
      { id: "freeze", label: "Freeze", creatorOnly: true },
      { id: "eject", label: "Eject", creatorOnly: true },
      { id: "more", label: "More >" },
    ];
  }
  if (targetType === "attachment_self") {
    return [
      { id: "detach", label: "Detach" },
      { id: "edit", label: "Edit" },
      { id: "touch", label: "Touch" },
      { id: "appearance", label: "Appearance" },
      { id: "resetSkeleton", label: "Reset Skeleton & Animations" },
      { id: "myProfile", label: "My Profile" },
      { id: "friends", label: "My Friends" },
      { id: "groups", label: "My Groups" },
      { id: "zoom", label: "Zoom In" },
      { id: "inspect", label: "Inspect" },
      { id: "textureRefresh", label: "Refresh Textures" },
    ];
  }
  return [
    { id: "teleport", label: "Go Here" },
    { id: "sit", label: "Sit Here" },
    { id: "zoom", label: "Zoom In" },
    { id: "aboutLand", label: "About Land" },
    { id: "snapshot", label: "Snapshot" },
    { id: "terraform", label: "Edit Terrain", creatorOnly: true },
    { id: "build", label: "Create", creatorOnly: true },
    { id: "more", label: "More >" },
  ];
}

/** Context-sensitive More submenu. Never show object inventory/export commands on avatars or land. */
export function getPieMoreSectors(targetType: PieTargetType): PieSectorSpec[] {
  if (targetType === "object") {
    return [
      { id: "hud", label: "Take" },
      { id: "takeCopy", label: "Take Copy" },
      { id: "returnObject", label: "Return", creatorOnly: true },
      { id: "editPbr", label: "Edit PBR Material" },
      { id: "textureRefresh", label: "Texture Refresh" },
      { id: "saveBackup", label: "Save as Backup" },
      { id: "saveCollada", label: "Save as Collada" },
      { id: "dumpXml", label: "Dump XML" },
    ];
  }
  if (targetType === "attachment_self") {
    return [
      { id: "takeCopy", label: "Detach / Take Copy" },
      { id: "textureRefresh", label: "Texture Refresh" },
      { id: "resetSkeleton", label: "Reset Skeleton" },
      { id: "editPbr", label: "Edit PBR Material" },
      { id: "saveBackup", label: "Save as Backup" },
      { id: "saveCollada", label: "Save as Collada" },
      { id: "dumpXml", label: "Dump XML" },
    ];
  }
  if (targetType === "self") {
    return [
      { id: "hoverHeight", label: "Hover Height" },
      { id: "editShape", label: "Edit Shape" },
      { id: "editSkin", label: "Edit Skin" },
      { id: "editClothing", label: "Clothing" },
      { id: "editAttachments", label: "Attachment" },
    ];
  }
  if (targetType === "avatar_other") {
    return [
      { id: "inspect", label: "Profile" },
      { id: "zoom", label: "Zoom In" },
      { id: "derender", label: "Derender" },
      { id: "blacklist", label: "Blacklist" },
      { id: "freeze", label: "Freeze", creatorOnly: true },
      { id: "eject", label: "Eject", creatorOnly: true },
    ];
  }
  return [
    { id: "aboutLand", label: "About Land" },
    { id: "snapshot", label: "Snapshot" },
    { id: "teleport", label: "Go Here" },
  ];
}
