import type { UserRole } from "../store/useShowroomStore";

export type SlActionId =
  | "me.profile"
  | "me.appearance.shape"
  | "me.appearance.outfit"
  | "me.appearance.hover"
  | "me.appearance.poseStand"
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
  shortcut?: string;
  actionId?: SlActionId;
  creatorOnly?: boolean;
  disabled?: boolean;
  dividerAfter?: boolean;
  children?: SlMenuItemNode[];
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
      { id: "av-outfits", label: "Outfits", actionId: "me.appearance.outfit" },
      { id: "av-shape", label: "Edit Shape...", actionId: "me.appearance.shape" },
      { id: "av-hover", label: "Hover Height", actionId: "me.appearance.hover" },
      {
        id: "av-movement",
        label: "Movement",
        children: [
          { id: "av-sit", label: "Sit Down / Stand Up", shortcut: "Alt+Shift+S", actionId: "me.movement.sitOrStand" },
          { id: "av-fly", label: "Fly / Stop Flying", shortcut: "Home", actionId: "me.movement.fly" },
          { id: "av-walk", label: "Walk / Run", actionId: "me.movement.walk" },
        ],
      },
      { id: "av-camera", label: "Camera Controls", shortcut: "Ctrl+K", actionId: "me.camera" },
      {
        id: "av-health",
        label: "Avatar Health",
        children: [
          { id: "av-stop-anim", label: "Stop Avatar Animations", shortcut: "Alt+Shift+A", actionId: "me.movement.stopAnim" },
          { id: "av-posestand", label: "Pose Stand...", actionId: "me.appearance.poseStand" },
        ],
      },
      { id: "av-snapshot", label: "Snapshot", shortcut: "Ctrl+Shift+S", actionId: "adv.snapshot" },
      { id: "av-prefs", label: "Preferences", shortcut: "Ctrl+P", actionId: "me.preferences" },
    ],
  },
  {
    id: "comm",
    label: "Comm",
    children: [
      { id: "comm-chat", label: "Chat...", shortcut: "Ctrl+H", actionId: "comm.nearbyChat" },
      { id: "comm-conv", label: "Conversations", actionId: "comm.conversations" },
      { id: "comm-people", label: "Nearby People / Friends", actionId: "comm.friends" },
      { id: "comm-voice", label: "Nearby Voice", actionId: "comm.voice" },
    ],
  },
  {
    id: "world",
    label: "World",
    children: [
      { id: "world-minimap", label: "Mini-Map", shortcut: "Ctrl+Shift+M", actionId: "world.miniMap" },
      { id: "world-map", label: "World Map", shortcut: "Ctrl+M", actionId: "world.map" },
      { id: "world-landmark", label: "Landmark This Place", actionId: "world.landmark" },
      { id: "world-home", label: "Teleport Home", shortcut: "Ctrl+Shift+H", actionId: "world.teleportHome" },
      { id: "world-about", label: "Parcel Details", actionId: "world.aboutLand" },
    ],
  },
  {
    id: "build",
    label: "Build",
    children: [
      { id: "build-open", label: "Build", shortcut: "Ctrl+B", actionId: "build.open", creatorOnly: true },
      {
        id: "build-tool",
        label: "Select Build Tool",
        creatorOnly: true,
        children: [
          { id: "tool-focus", label: "Focus Tool", shortcut: "Ctrl+1", actionId: "build.tool.focus", creatorOnly: true },
          { id: "tool-move", label: "Move Tool", shortcut: "Ctrl+2", actionId: "build.tool.move", creatorOnly: true },
          { id: "tool-rot", label: "Edit Tool", shortcut: "Ctrl+3", actionId: "build.tool.rotate", creatorOnly: true },
          { id: "tool-create", label: "Create Tool", shortcut: "Ctrl+4", actionId: "build.tool.scale", creatorOnly: true },
          { id: "tool-land", label: "Land Tool", shortcut: "Ctrl+5", actionId: "build.terrain", creatorOnly: true },
        ],
      },
      { id: "build-land-impact", label: "Show Land Impact Info", actionId: "build.options.landImpact" },
    ],
  },
  {
    id: "content",
    label: "Content",
    children: [
      { id: "content-search", label: "Search", shortcut: "Ctrl+F", disabled: true },
      { id: "content-market", label: "SL Marketplace", disabled: true },
      { id: "content-market-data", label: "L$ Market Data", disabled: true },
      { id: "content-script-library", label: "Script Library", disabled: true },
      { id: "content-community", label: "SL Community (blogs, forums, news)", disabled: true },
      { id: "content-firestorm-blog", label: "Firestorm Blog", disabled: true },
      { id: "content-primfeed", label: "Firestorm Primfeed", disabled: true },
      { id: "content-flickr", label: "Firestorm Flickr", disabled: true },
      { id: "content-youtube", label: "Firestorm YouTube", disabled: true },
      { id: "content-twitter", label: "Firestorm Twitter", disabled: true },
      { id: "content-plurk", label: "Firestorm Plurk", disabled: true },
      { id: "content-motd", label: "Message of the day", disabled: true },
    ],
  },
  {
    id: "help",
    label: "Help",
    children: [
      { id: "help-shortcuts", label: "Keyboard Shortcuts...", actionId: "help.shortcuts" },
      { id: "help-about", label: "About Imago...", actionId: "help.aboutImago" },
    ],
  },
  {
    id: "rlva",
    label: "RLVa",
    children: [
      { id: "rlva-top-level", label: "Show Top-level RLVa Menu", disabled: true },
      { id: "rlva-locked-layers", label: "Hide Locked Layers", disabled: true },
      { id: "rlva-locked-attachments", label: "Hide Locked Attachments", disabled: true },
      { id: "rlva-shared-wear", label: "Enable Shared Wear", disabled: true },
    ],
  },
  {
    id: "advanced",
    label: "Advanced",
    children: [
      { id: "adv-snapshot", label: "High-res Snapshot...", actionId: "adv.snapshot" },
      { id: "adv-stats", label: "Performance Tools / Statistics Bar", shortcut: "Ctrl+Shift+1", actionId: "adv.stats" },
      { id: "adv-shortcuts", label: "Shortcuts", actionId: "adv.shortcuts" },
      { id: "adv-debug-settings", label: "Show Debug Settings", disabled: true },
    ],
  },
  {
    id: "developer",
    label: "Developer",
    children: [
      { id: "dev-mobile", label: "Switch to Mobile UI", actionId: "adv.mobileMode" },
      { id: "dev-console", label: "Consoles / Debug Displays", disabled: true },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    children: [
      { id: "admin-god-tools", label: "God Tools", disabled: true },
    ],
  },
  {
    id: "imago",
    label: "Imago",
    children: [
      { id: "imago-creator-mode", label: "Creator Mode (Workspace)", shortcut: "Ctrl+Shift+C", actionId: "build.creatorMode", creatorOnly: true },
      { id: "imago-slurl", label: "Copy Imago SLURL", actionId: "world.copySlurl" },
      {
        id: "imago-destinations",
        label: "Destinations / Booths",
        children: [
          { id: "tp-skin", label: "Skin & Shape Hall", actionId: "world.tp.skinHall" },
          { id: "tp-land", label: "Trees & Landscape Park", actionId: "world.tp.landscape" },
          { id: "tp-house", label: "Model House Rezzer", actionId: "world.tp.houses" },
          { id: "tp-furn", label: "LSL Furniture Lounge", actionId: "world.tp.furniture" },
        ],
      },
      {
        id: "imago-environment",
        label: "Environment",
        children: [
          { id: "imago-personal-light", label: "Personal Lighting (Local)...", actionId: "world.env.personalLighting" },
          { id: "imago-region-env", label: "Environment Editor (Sky & Ocean)...", actionId: "world.env.regionEditor", creatorOnly: true },
          { id: "imago-sky-ocean", label: "Imago Sky & Ocean Controls...", actionId: "world.env.inRealmPanel", creatorOnly: true },
        ],
      },
      {
        id: "imago-upload",
        label: "Upload",
        creatorOnly: true,
        children: [
          { id: "upload-glb", label: "Model (GLB / Mesh)...", actionId: "build.upload.glb", creatorOnly: true },
          { id: "upload-xml", label: "SL XML Linkset...", actionId: "build.upload.slXml", creatorOnly: true },
        ],
      },
      { id: "imago-terrain", label: "Terrain / Land Editor...", actionId: "build.terrain", creatorOnly: true },
      { id: "imago-stream", label: "Live Stream (OBS / RTMP)...", actionId: "adv.liveStream" },
      { id: "imago-style", label: "World Style Filter...", actionId: "adv.styleFilter" },
      {
        id: "imago-rig",
        label: "Avatar Rig Driver",
        children: [
          { id: "rig-bento", label: "RuthAndRoth/Max (Default SL Bento)", actionId: "adv.rig.slBento" },
          { id: "rig-maxine", label: "RuthAndRoth/Maxine (Female Morph)", actionId: "adv.rig.maxine" },
          { id: "rig-maxwell", label: "RuthAndRoth/Maxwell (Male Morph)", actionId: "adv.rig.maxwell" },
          { id: "rig-vrm", label: "VRM 0.x / 1.0", actionId: "adv.rig.vrm" },
          { id: "rig-mh", label: "MakeHuman", actionId: "adv.rig.makehuman" },
        ],
      },
    ],
  },
] as const;

export type PieActionId =
  | "touch"
  | "sit"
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
  | "aboutLand";

export interface PieSectorSpec {
  id: PieActionId;
  label: string;
  creatorOnly?: boolean;
}

/** Authentic Firestorm 8-sector Radial Pie Menu (menu_pie_object / menu_pie_land / menu_pie_self) */
export function getPieSectors(targetType: "object" | "terrain" | "self"): PieSectorSpec[] {
  if (targetType === "object") {
    return [
      { id: "touch", label: "Touch" },
      { id: "sit", label: "Sit Here" },
      { id: "hud", label: "Texture HUD" },
      { id: "zoom", label: "Zoom In" },
      { id: "inspect", label: "Inspect" },
      { id: "edit", label: "Edit", creatorOnly: true },
      { id: "delete", label: "Delete", creatorOnly: true },
      { id: "build", label: "More / Build", creatorOnly: true },
    ];
  }
  if (targetType === "self") {
    return [
      { id: "appearance", label: "Appearance" },
      { id: "poseStand", label: "Pose Stand" },
      { id: "standUp", label: "Stand Up" },
      { id: "snapshot", label: "Snapshot" },
      { id: "zoom", label: "Reset Cam" },
      { id: "inspect", label: "Profile" },
      { id: "aboutLand", label: "About Land" },
      { id: "build", label: "Build", creatorOnly: true },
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
    { id: "appearance", label: "Appearance" },
  ];
}
