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
  dividerAfter?: boolean;
  children?: SlMenuItemNode[];
}

export function isMenuItemEnabled(item: SlMenuItemNode, role: UserRole): boolean {
  if (item.creatorOnly && role !== "creator") return false;
  return true;
}

/**
 * Authentic Firestorm Viewer (phoenix-firestorm menu_viewer.xml) Top Menu Bar:
 * Avatar | Comm | World | Build | Content | Help | Advanced
 * Both Player and Creator share this exact menu tree; Creator-only items are permission-locked for Players.
 */
export const SL_TOP_MENU_TREE: readonly SlMenuItemNode[] = [
  {
    id: "avatar",
    label: "Avatar",
    children: [
      { id: "av-profile", label: "Profile...", actionId: "me.profile", dividerAfter: true },
      {
        id: "av-appearance",
        label: "Appearance",
        children: [
          { id: "av-shape", label: "Edit Shape...", actionId: "me.appearance.shape" },
          { id: "av-outfit", label: "Outfits / Skin...", actionId: "me.appearance.outfit" },
          { id: "av-hover", label: "Hover Height...", actionId: "me.appearance.hover" },
        ],
      },
      {
        id: "av-health",
        label: "Avatar Health",
        children: [
          { id: "av-stop-anim", label: "Stop Avatar Animations", actionId: "me.movement.stopAnim" },
          { id: "av-posestand", label: "Pose Stand", actionId: "me.appearance.poseStand" },
        ],
      },
      {
        id: "av-movement",
        label: "Movement",
        dividerAfter: true,
        children: [
          { id: "av-walk", label: "Walk / Run", actionId: "me.movement.walk" },
          { id: "av-fly", label: "Fly / Stop Flying", shortcut: "Home", actionId: "me.movement.fly" },
          { id: "av-sit", label: "Sit Down / Stand Up", shortcut: "Alt+Shift+S", actionId: "me.movement.sitOrStand" },
        ],
      },
      { id: "av-camera", label: "Camera Controls...", actionId: "me.camera" },
      { id: "av-snapshot", label: "Snapshot...", shortcut: "Ctrl+Shift+S", actionId: "adv.snapshot", dividerAfter: true },
      { id: "av-prefs", label: "Quick Preferences...", shortcut: "Ctrl+P", actionId: "me.preferences" },
    ],
  },
  {
    id: "comm",
    label: "Comm",
    children: [
      { id: "comm-nearby", label: "Nearby Chat", shortcut: "Ctrl+H", actionId: "comm.nearbyChat" },
      { id: "comm-conv", label: "Conversations...", actionId: "comm.conversations" },
      { id: "comm-friends", label: "Friends / People", actionId: "comm.friends", dividerAfter: true },
      { id: "comm-voice", label: "Voice Controls...", actionId: "comm.voice" },
    ],
  },
  {
    id: "world",
    label: "World",
    children: [
      { id: "world-home", label: "Teleport Home", shortcut: "Ctrl+Shift+H", actionId: "world.teleportHome" },
      { id: "world-landmark", label: "Landmark This Place", actionId: "world.landmark" },
      { id: "world-slurl", label: "Copy Imago SLURL", actionId: "world.copySlurl", dividerAfter: true },
      {
        id: "world-tp",
        label: "Destinations / Booths",
        dividerAfter: true,
        children: [
          { id: "tp-skin", label: "Skin & Shape Hall", actionId: "world.tp.skinHall" },
          { id: "tp-land", label: "Trees & Landscape Park", actionId: "world.tp.landscape" },
          { id: "tp-house", label: "Model House Rezzer", actionId: "world.tp.houses" },
          { id: "tp-furn", label: "LSL Furniture Lounge", actionId: "world.tp.furniture" },
        ],
      },
      { id: "world-map", label: "World Map", shortcut: "Ctrl+M", actionId: "world.map" },
      { id: "world-minimap", label: "Mini-Map", shortcut: "Ctrl+Shift+M", actionId: "world.miniMap", dividerAfter: true },
      { id: "world-about", label: "Parcel Details (About Land)...", actionId: "world.aboutLand", dividerAfter: true },
      {
        id: "world-env",
        label: "Environment",
        children: [
          { id: "env-personal", label: "Personal Lighting... (Local)", actionId: "world.env.personalLighting" },
          {
            id: "env-region",
            label: "Environment Editor (Sky & Ocean)...",
            actionId: "world.env.regionEditor",
            creatorOnly: true,
          },
          {
            id: "env-inrealm",
            label: "Imago Sky & Ocean Controls...",
            actionId: "world.env.inRealmPanel",
            creatorOnly: true,
          },
        ],
      },
    ],
  },
  {
    id: "build",
    label: "Build",
    children: [
      {
        id: "build-creator-mode",
        label: "Creator Mode (Workspace)",
        shortcut: "Ctrl+Shift+C",
        actionId: "build.creatorMode",
        creatorOnly: true,
        dividerAfter: true,
      },
      { id: "build-open", label: "Build", shortcut: "Ctrl+B", actionId: "build.open", creatorOnly: true },
      {
        id: "build-tool",
        label: "Select Build Tool",
        creatorOnly: true,
        children: [
          { id: "tool-focus", label: "Focus Tool", shortcut: "Ctrl+1", actionId: "build.tool.focus", creatorOnly: true },
          { id: "tool-move", label: "Move Tool", shortcut: "Ctrl+2", actionId: "build.tool.move", creatorOnly: true },
          { id: "tool-rot", label: "Edit / Rotate Tool", shortcut: "Ctrl+3", actionId: "build.tool.rotate", creatorOnly: true },
          { id: "tool-create", label: "Create / Scale Tool", shortcut: "Ctrl+4", actionId: "build.tool.scale", creatorOnly: true },
          { id: "tool-land", label: "Land Tool", shortcut: "Ctrl+5", actionId: "build.terrain", creatorOnly: true },
        ],
      },
      {
        id: "build-upload",
        label: "Upload",
        creatorOnly: true,
        dividerAfter: true,
        children: [
          { id: "upload-glb", label: "Model (GLB / Mesh)...", actionId: "build.upload.glb", creatorOnly: true },
          { id: "upload-xml", label: "SL XML Linkset...", actionId: "build.upload.slXml", creatorOnly: true },
        ],
      },
      {
        id: "build-terrain",
        label: "Terrain / Land Editor...",
        actionId: "build.terrain",
        creatorOnly: true,
        dividerAfter: true,
      },
      {
        id: "build-opts",
        label: "Options",
        children: [
          { id: "opts-li", label: "Show Land Impact Info", actionId: "build.options.landImpact" },
        ],
      },
    ],
  },
  {
    id: "content",
    label: "Content",
    children: [
      { id: "content-inv", label: "Inventory & Showroom Catalog", shortcut: "Ctrl+I", actionId: "content.inventory" },
      { id: "content-worn", label: "Worn Items...", actionId: "content.worn" },
    ],
  },
  {
    id: "help",
    label: "Help",
    children: [
      { id: "help-keys", label: "Keyboard & Camera Shortcuts...", actionId: "help.shortcuts" },
      { id: "help-about", label: "About Imago (Firestorm UI)...", actionId: "help.aboutImago" },
    ],
  },
  {
    id: "advanced",
    label: "Advanced",
    children: [
      { id: "adv-snap", label: "Snapshot (Photo & Filters)...", shortcut: "Ctrl+Shift+S", actionId: "adv.snapshot" },
      { id: "adv-stream", label: "Live Stream (OBS / RTMP)...", actionId: "adv.liveStream" },
      { id: "adv-filter", label: "World Style Filter...", actionId: "adv.styleFilter", dividerAfter: true },
      {
        id: "adv-rig",
        label: "Avatar Rig Driver",
        dividerAfter: true,
        children: [
          { id: "rig-bento", label: "RuthAndRoth/Max (Default SL Bento)", actionId: "adv.rig.slBento" },
          { id: "rig-maxine", label: "RuthAndRoth/Maxine (Female Morph)", actionId: "adv.rig.maxine" },
          { id: "rig-maxwell", label: "RuthAndRoth/Maxwell (Male Morph)", actionId: "adv.rig.maxwell" },
          { id: "rig-vrm", label: "VRM 0.x / 1.0 (Preserved)", actionId: "adv.rig.vrm" },
          { id: "rig-mh", label: "MakeHuman (Adapter Ready)", actionId: "adv.rig.makehuman" },
        ],
      },
      { id: "adv-stats", label: "Performance Tools → Statistics Bar", shortcut: "Ctrl+Shift+1", actionId: "adv.stats" },
      { id: "adv-mobile", label: "Switch to Mobile VRChat UI", actionId: "adv.mobileMode" },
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
