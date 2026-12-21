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
    // Strip leading ASCII words when label is mixed like "Avatar"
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
    label: "Avatar",
    children: [
      { id: "av-profile", label: "Profile", actionId: "me.profile" },
      { id: "av-shape", label: "Appearance…", actionId: "me.appearance.shape" },
      { id: "av-movement", label: "Movement Controls…", actionId: "me.movement.controls" },
      { id: "av-camera", label: "Camera Controls", shortcut: "Ctrl+K", actionId: "me.camera" },
      { id: "av-prefs", label: "Preferences", shortcut: "Ctrl+P", actionId: "me.preferences" },
    ],
  },
  {
    id: "comm",
    label: "Communication",
    children: [
      { id: "comm-chat", label: "Nearby Chat…", shortcut: "Ctrl+H", actionId: "comm.nearbyChat" },
      { id: "comm-conv", label: "Instant Messages…", actionId: "comm.conversations" },
      { id: "comm-people", label: "Friends…", actionId: "comm.friends" },
      { id: "comm-voice", label: "Voice / Mute", actionId: "comm.voice" },
    ],
  },
  {
    id: "world",
    label: "World",
    children: [
      { id: "world-landmark", label: "Places…", actionId: "world.landmark" },
      { id: "world-map", label: "World Map…", actionId: "world.map" },
      { id: "world-minimap", label: "Mini-Map", shortcut: "Ctrl+Shift+M", actionId: "world.miniMap" },
      { id: "world-about", label: "Space Info", actionId: "world.aboutLand" },
      { id: "world-home", label: "Teleport Home", shortcut: "Ctrl+Shift+H", actionId: "world.teleportHome" },
    ],
  },
  {
    id: "build",
    label: "Build",
    children: [
      { id: "build-open", label: "Build / Edit", shortcut: "Ctrl+B", actionId: "build.open", creatorOnly: true },
      { id: "tool-focus", label: "Select Tool / Focus", shortcut: "Ctrl+1", actionId: "build.tool.focus", creatorOnly: true },
      { id: "tool-move", label: "Move Tool", shortcut: "Ctrl+2", actionId: "build.tool.move", creatorOnly: true },
      { id: "tool-rot", label: "Rotate Tool", shortcut: "Ctrl+3", actionId: "build.tool.rotate", creatorOnly: true },
      { id: "tool-create", label: "Create Tool", shortcut: "Ctrl+4", actionId: "build.tool.create", creatorOnly: true },
      { id: "build-upload", label: "Upload Model…", actionId: "build.upload.glb", creatorOnly: true },
      { id: "build-land-impact", label: "Land Impact / Capacity Check", actionId: "build.options.landImpact" },
    ],
  },
  {
    id: "content",
    label: "Content",
    children: [
      { id: "content-inventory", label: "My Inventory", shortcut: "Ctrl+I", actionId: "content.inventory" },
      { id: "content-snapshot", label: "Snapshots…", shortcut: "Ctrl+Shift+S", actionId: "adv.snapshot" },
    ],
  },
  {
    id: "help",
    label: "Help",
    children: [
      { id: "help-shortcuts", label: "Controls & Shortcuts", actionId: "help.shortcuts" },
      { id: "help-about", label: "About Imago", actionId: "help.aboutImago" },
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
  | "eject";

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
      { id: "poseStand", label: "Pose Stand" },
      { id: "standUp", label: "Stand Up" },
      { id: "snapshot", label: "Snapshot" },
      { id: "zoom", label: "Reset View" },
      { id: "inspect", label: "Profile" },
      { id: "aboutLand", label: "About Land" },
      { id: "more", label: "More >" },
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
      { id: "appearance", label: "Edit Attachment" },
      { id: "takeCopy", label: "Detach / Take Copy" },
      { id: "textureRefresh", label: "Texture Refresh" },
      { id: "resetSkeleton", label: "Reset Skeleton" },
      { id: "editPbr", label: "Edit PBR Material" },
      { id: "more", label: "More >" },
      { id: "snapshot", label: "Snapshot" },
      { id: "inspect", label: "Inspect" },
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
      { id: "resetSkeleton", label: "Reset Skeleton" },
      { id: "snapshot", label: "Snapshot" },
      { id: "appearance", label: "Appearance" },
      { id: "zoom", label: "Reset View" },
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
