import type { UserRole } from "../store/useShowroomStore";
import { isApprovedCreator } from "../store/rolePolicy";
import { getShortcutDisplayForAction } from "./viewerShortcuts";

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
  | "build.upload.exhibit"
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

export type SlActionStatus = "implemented" | "partial" | "unimplemented";
/** "creator" = land-scoped creator rights (approved Creator or owner of current land); "globalCreator" = approved Creator only. */
export type SlActionPermission = "any" | "creator" | "creatorOrLandOwner" | "globalCreator";

export interface SlActionRegistryEntry {
  actionId: SlActionId;
  menuPath: string;
  implementation: string;
  permission: SlActionPermission;
  status: SlActionStatus;
  test: string;
  fallback: string;
  disabledReason?: string;
}

export const SL_ACTION_REGISTRY: Readonly<Record<SlActionId, SlActionRegistryEntry>> = {
  "me.profile": {
    actionId: "me.profile",
    menuPath: "Avatar > Profile",
    implementation: "ViewerRuntime.onDispatchMenuAction -> setSelfProfileOpen(true)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens self profile modal",
  },
  "me.appearance.shape": {
    actionId: "me.appearance.shape",
    menuPath: "Avatar > Appearance > Edit Shape",
    implementation: "ViewerRuntime.openFirestormAppearance('shape')",
    permission: "any",
    status: "implemented",
    test: "SlShapeAndSkinEditor.test.ts",
    fallback: "Opens Shape editor floater",
  },
  "me.appearance.skin": {
    actionId: "me.appearance.skin",
    menuPath: "Avatar > Appearance > Edit Skin",
    implementation: "ViewerRuntime.openFirestormAppearance('skin')",
    permission: "any",
    status: "implemented",
    test: "SlShapeAndSkinEditor.test.ts",
    fallback: "Opens Skin editor floater",
  },
  "me.appearance.outfit": {
    actionId: "me.appearance.outfit",
    menuPath: "Avatar > Appearance > Outfit",
    implementation: "ViewerRuntime -> AvatarPanel (outfit tab)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Avatar Studio outfit tab",
  },
  "me.appearance.myOutfit": {
    actionId: "me.appearance.myOutfit",
    menuPath: "Avatar > Appearance > My Outfits",
    implementation: "ViewerRuntime -> AvatarPanel (outfit tab)",
    permission: "any",
    status: "partial",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Avatar Studio outfit tab (shares outfit view)",
  },
  "me.appearance.hover": {
    actionId: "me.appearance.hover",
    menuPath: "Avatar > Appearance > Hover Height",
    implementation: "showroomStore.setQuickPrefsOpen(true) (Hover Height slider)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Quick Preferences Hover Height slider",
  },
  "me.appearance.poseStand": {
    actionId: "me.appearance.poseStand",
    menuPath: "Avatar > Appearance > Pose Stand",
    implementation: "ViewerRuntime -> showroomStore.setPoseStandActive",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Toggles Pose Stand front camera freeze",
  },
  "me.movement.controls": {
    actionId: "me.movement.controls",
    menuPath: "Avatar > Movement > Movement Controls",
    implementation: "SlDesktopShell -> DesktopRightJoystick",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens floating movement joystick",
  },
  "me.movement.walk": {
    actionId: "me.movement.walk",
    menuPath: "Avatar > Movement > Walk / Stand",
    implementation: "ViewerRuntime -> setAvatarGesture('idle')",
    permission: "any",
    status: "implemented",
    test: "avatarDefaultStateMachine.test.ts",
    fallback: "Returns avatar to standing/walk state",
  },
  "me.movement.fly": {
    actionId: "me.movement.fly",
    menuPath: "Avatar > Movement > Fly / Stop Flying",
    implementation: "ViewerRuntime -> setAvatarGesture(fly <-> idle)",
    permission: "any",
    status: "implemented",
    test: "avatarDefaultStateMachine.test.ts",
    fallback: "Toggles flight state",
  },
  "me.movement.sitOrStand": {
    actionId: "me.movement.sitOrStand",
    menuPath: "Avatar > Movement > Sit / Stand",
    implementation: "ViewerRuntime -> setAvatarGesture(sit <-> idle)",
    permission: "any",
    status: "implemented",
    test: "avatarDefaultStateMachine.test.ts",
    fallback: "Toggles sitting and standing",
  },
  "me.movement.stopAnim": {
    actionId: "me.movement.stopAnim",
    menuPath: "Avatar > Movement > Stop Animating Me",
    implementation: "ViewerRuntime -> setAvatarGesture('idle') + clear poseStand",
    permission: "any",
    status: "implemented",
    test: "avatarDefaultStateMachine.test.ts",
    fallback: "Resets avatar animation to idle",
  },
  "me.camera": {
    actionId: "me.camera",
    menuPath: "Avatar > Camera Controls / View > Camera Controls",
    implementation: "ViewerRuntime -> CameraControlsPanel",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Toggles Camera Controls panel",
  },
  "me.preferences": {
    actionId: "me.preferences",
    menuPath: "Avatar > Preferences",
    implementation: "ViewerRuntime -> showroomStore.setQuickPrefsOpen(toggle)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Toggles Quick Preferences floater",
  },
  "comm.nearbyChat": {
    actionId: "comm.nearbyChat",
    menuPath: "Comm > Nearby Chat",
    implementation: "ViewerRuntime -> showroomStore.setNearbyChatOpen(toggle)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Toggles nearby chat log",
  },
  "comm.conversations": {
    actionId: "comm.conversations",
    menuPath: "Comm > Instant Messages",
    implementation: "ViewerRuntime -> SocialChatVoicePanel",
    permission: "any",
    status: "implemented",
    test: "inRealmMessaging.test.ts",
    fallback: "Opens Social Chat & Conversations panel",
  },
  "comm.friends": {
    actionId: "comm.friends",
    menuPath: "Comm > Friends",
    implementation: "ViewerRuntime -> FavoritesAndSearchPanel (search/friends)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Opens Friends / Search panel",
  },
  "comm.voice": {
    actionId: "comm.voice",
    menuPath: "Comm > Voice",
    implementation: "ViewerRuntime -> SocialChatVoicePanel",
    permission: "any",
    status: "implemented",
    test: "voiceActivityGate.test.ts",
    fallback: "Opens Voice controls in chat panel",
  },
  "world.landmark": {
    actionId: "world.landmark",
    menuPath: "World > Places / Landmark",
    implementation: "ViewerRuntime -> Create Landmark modal",
    permission: "any",
    status: "implemented",
    test: "favoritesAndSearch.test.ts",
    fallback: "Opens Create Landmark dialog",
  },
  "world.teleportHome": {
    actionId: "world.teleportHome",
    menuPath: "World > Teleport Home",
    implementation: "ViewerRuntime -> setTeleportRequest(spawnPoint)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Teleports avatar to home spawn",
  },
  "world.copySlurl": {
    actionId: "world.copySlurl",
    menuPath: "World > Copy Location URL",
    implementation: "ViewerRuntime -> navigator.clipboard.writeText(locationUrl)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Logs Location URL in nearby chat",
  },
  "world.tp.skinHall": {
    actionId: "world.tp.skinHall",
    menuPath: "World > Destinations > Skin & Shape Hall",
    implementation: "ViewerRuntime -> teleport to skin-shape-hall",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Teleports to Skin & Shape Hall",
  },
  "world.tp.landscape": {
    actionId: "world.tp.landscape",
    menuPath: "World > Destinations > Landscape Park",
    implementation: "ViewerRuntime -> teleport to landscape-park",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Teleports to Landscape Park",
  },
  "world.tp.houses": {
    actionId: "world.tp.houses",
    menuPath: "World > Destinations > Model Houses",
    implementation: "ViewerRuntime -> teleport to house-rezzer",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Teleports to Model House Rezzer",
  },
  "world.tp.furniture": {
    actionId: "world.tp.furniture",
    menuPath: "World > Destinations > LSL Furniture",
    implementation: "ViewerRuntime -> teleport to lsl-furniture",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Teleports to LSL Furniture Lounge",
  },
  "world.map": {
    actionId: "world.map",
    menuPath: "World > World Map",
    implementation: "ViewerRuntime -> LocalMapModal",
    permission: "any",
    status: "implemented",
    test: "localMapCoords.test.ts",
    fallback: "Toggles World Map modal",
  },
  "world.miniMap": {
    actionId: "world.miniMap",
    menuPath: "World > Mini-Map",
    implementation: "ViewerRuntime -> MiniMapFloater (showroomStore.setMiniMapOpen)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Toggles floating Mini-Map floater",
  },
  "world.aboutLand": {
    actionId: "world.aboutLand",
    menuPath: "World > Space Info / About Land",
    implementation: "ViewerRuntime -> showroomStore.setAboutLandOpen(toggle)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Toggles About Land floater",
  },
  "world.env.personalLighting": {
    actionId: "world.env.personalLighting",
    menuPath: "World > Environment > Personal Lighting",
    implementation: "ViewerRuntime -> showroomStore.setQuickPrefsOpen(true)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Quick Preferences Personal Lighting section",
  },
  "world.env.regionEditor": {
    actionId: "world.env.regionEditor",
    menuPath: "World > Environment > Sky & Ocean Editor / InRealm > Region Environment",
    implementation: "ViewerRuntime -> EnvironmentPanel",
    permission: "creator",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Blocked with notice in Player mode",
  },
  "world.env.inRealmPanel": {
    actionId: "world.env.inRealmPanel",
    menuPath: "InRealm > InRealm Control Panel",
    implementation: "ViewerRuntime -> InRealmControlPanel",
    permission: "creator",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Blocked with notice in Player mode",
  },
  "build.creatorMode": {
    actionId: "build.creatorMode",
    menuPath: "Build > Creator Mode",
    implementation: "ViewerRuntime -> toggle creatorModeActive / landOwnerCreatorModeActive",
    permission: "creatorOrLandOwner",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked with notice for visitors without land ownership",
  },
  "build.open": {
    actionId: "build.open",
    menuPath: "Build > Build / Edit",
    implementation: "ViewerRuntime -> ObjectEditPanel",
    permission: "creator",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked with notice in Player mode",
  },
  "build.tool.focus": {
    actionId: "build.tool.focus",
    menuPath: "Build > Select / Focus Tool",
    implementation: "ViewerRuntime -> setSlCameraMode('alt-zoom')",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Switches camera to Alt-Zoom focus mode",
  },
  "build.tool.move": {
    actionId: "build.tool.move",
    menuPath: "Build > Move Tool",
    implementation: "ViewerRuntime -> setSlGizmoMode('translate') + ObjectEditPanel",
    permission: "creator",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked when allowModifyObjects is false",
  },
  "build.tool.rotate": {
    actionId: "build.tool.rotate",
    menuPath: "Build > Rotate Tool",
    implementation: "ViewerRuntime -> setSlGizmoMode('rotate') + ObjectEditPanel",
    permission: "creator",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked when allowModifyObjects is false",
  },
  "build.tool.scale": {
    actionId: "build.tool.scale",
    menuPath: "Build > Scale / Stretch Tool",
    implementation: "ViewerRuntime -> setSlGizmoMode('scale') + ObjectEditPanel",
    permission: "creator",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Blocked when allowModifyObjects is false",
  },
  "build.tool.create": {
    actionId: "build.tool.create",
    menuPath: "Build > Create Tool",
    implementation: "ViewerRuntime -> ObjectEditPanel (Create Prim)",
    permission: "creator",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked when allowCreateObjects is false",
  },
  "build.upload.glb": {
    actionId: "build.upload.glb",
    menuPath: "Build > Upload Model (GLB/OBJ/DAE)",
    implementation: "ViewerRuntime -> ObjectEditPanel upload flow",
    permission: "creator",
    status: "implemented",
    test: "creatorGlbImport.test.ts",
    fallback: "Blocked with notice in Player mode",
  },
  "build.upload.slXml": {
    actionId: "build.upload.slXml",
    menuPath: "Build > Import SL XML",
    implementation: "ViewerRuntime -> explicit unsupported notice (parser not wired to viewer upload flow)",
    permission: "creator",
    status: "partial",
    test: "slMenuSchema.test.ts",
    fallback: "Explains SL XML / OXP import is not yet connected; does not launch mesh picker",
  },
  "build.upload.exhibit": {
    actionId: "build.upload.exhibit",
    menuPath: "Build > Upload Exhibit",
    implementation: "ViewerRuntime -> onOpenLocalPipeline (host upload workbench)",
    permission: "globalCreator",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Blocked with notice when signed out or in Player mode",
  },
  "build.terrain": {
    actionId: "build.terrain",
    menuPath: "Build > Terrain / Land Editor",
    implementation: "ViewerRuntime -> LandEditorPanel",
    permission: "creatorOrLandOwner",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Blocked with notice for non-creator non-owners",
  },
  "build.options.landImpact": {
    actionId: "build.options.landImpact",
    menuPath: "Build > Land Impact",
    implementation: "ViewerRuntime -> showroomStore.setAboutLandOpen(true)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens About Land LI summary",
  },
  "content.inventory": {
    actionId: "content.inventory",
    menuPath: "Content > My Inventory",
    implementation: "ViewerRuntime -> UnifiedInventoryTreePanel",
    permission: "any",
    status: "implemented",
    test: "firestormInventorySchema.test.ts",
    fallback: "Opens Inventory panel",
  },
  "content.worn": {
    actionId: "content.worn",
    menuPath: "Content > Worn Items / Current Outfit",
    implementation: "ViewerRuntime -> AvatarPanel (outfit tab)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens worn outfit view",
  },
  "help.aboutImago": {
    actionId: "help.aboutImago",
    menuPath: "Help > About InRealm",
    implementation: "ViewerRuntime -> appends version info to Nearby Chat",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Displays version notice",
  },
  "help.shortcuts": {
    actionId: "help.shortcuts",
    menuPath: "Help > Controls & Shortcuts",
    implementation: "ViewerRuntime -> ShortcutsModal",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Opens ShortcutsModal",
  },
  "adv.snapshot": {
    actionId: "adv.snapshot",
    menuPath: "Content > Snapshots",
    implementation: "ViewerRuntime -> CameraCapturePanel (photo tab)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Opens Snapshot panel",
  },
  "adv.liveStream": {
    actionId: "adv.liveStream",
    menuPath: "Content > Live Stream",
    implementation: "ViewerRuntime -> CameraCapturePanel (stream tab)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Live Stream tab",
  },
  "adv.styleFilter": {
    actionId: "adv.styleFilter",
    menuPath: "View > World Style Filter / InRealm > World Style Filter",
    implementation: "ViewerRuntime -> toggle envSettings.worldFilter",
    permission: "any",
    status: "implemented",
    test: "worldFilter.test.ts",
    fallback: "Toggles local client style filter",
  },
  "adv.rig.slBento": {
    actionId: "adv.rig.slBento",
    menuPath: "InRealm > Avatar Rig > RuthAndRoth Max",
    implementation: "ViewerRuntime -> showroomStore.setRuthMaxVariant('max')",
    permission: "any",
    status: "implemented",
    test: "ruthMaxAvatarLoader.test.ts",
    fallback: "Switches to RuthAndRoth/Max rig",
  },
  "adv.rig.maxine": {
    actionId: "adv.rig.maxine",
    menuPath: "InRealm > Avatar Rig > Maxine",
    implementation: "ViewerRuntime -> showroomStore.setRuthMaxVariant('maxine')",
    permission: "any",
    status: "implemented",
    test: "ruthMaxAvatarLoader.test.ts",
    fallback: "Switches to RuthAndRoth/Maxine variant",
  },
  "adv.rig.maxwell": {
    actionId: "adv.rig.maxwell",
    menuPath: "InRealm > Avatar Rig > Maxwell",
    implementation: "ViewerRuntime -> showroomStore.setRuthMaxVariant('maxwell')",
    permission: "any",
    status: "implemented",
    test: "ruthMaxAvatarLoader.test.ts",
    fallback: "Switches to RuthAndRoth/Maxwell variant",
  },
  "adv.rig.makehuman": {
    actionId: "adv.rig.makehuman",
    menuPath: "InRealm > Avatar Rig > MakeHuman",
    implementation: "ViewerRuntime -> opens Avatar Studio MakeHuman body selector",
    permission: "any",
    status: "partial",
    test: "slMenuSchema.test.ts",
    fallback: "Opens Avatar Studio body selector",
  },
  "adv.stats": {
    actionId: "adv.stats",
    menuPath: "View > Statistics Bar",
    implementation: "ViewerRuntime -> showroomStore.setStatsBarOpen(toggle)",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Toggles FPS/DrawCalls Statistics Bar",
  },
  "adv.mobileMode": {
    actionId: "adv.mobileMode",
    menuPath: "View > Switch to Mobile Layout",
    implementation: "ViewerRuntime -> setIsMobileLayout(true)",
    permission: "any",
    status: "implemented",
    test: "slMenuSchema.test.ts",
    fallback: "Switches to mobile touch layout",
  },
  "adv.shortcuts": {
    actionId: "adv.shortcuts",
    menuPath: "Help > Controls & Shortcuts",
    implementation: "ViewerRuntime -> ShortcutsModal",
    permission: "any",
    status: "implemented",
    test: "viewerShortcuts.test.ts",
    fallback: "Opens ShortcutsModal",
  },
};

export interface SlMenuItemNode {
  id: string;
  label: string;
  labelZh?: string;
  shortcut?: string;
  actionId?: SlActionId;
  creatorOnly?: boolean;
  landOwnerAllowed?: boolean;
  disabled?: boolean;
  disabledReason?: string;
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

export function getMenuItemDisabledReason(
  item: SlMenuItemNode,
  role: UserRole,
  landOwnerModeAvailable = false,
): string | null {
  if (item.disabled) return item.disabledReason ?? "Not yet implemented";
  const approvedCreator = isApprovedCreator(role);
  // A signed-in Player owns scoped Creator rights on their own land only.
  const scopedCreator = approvedCreator || (role !== "explorer" && landOwnerModeAvailable);
  if (item.actionId) {
    const entry = SL_ACTION_REGISTRY[item.actionId];
    if (entry.status === "unimplemented") {
      return entry.disabledReason ?? "Not yet implemented";
    }
    if (entry.permission === "globalCreator" && !approvedCreator) {
      return "Approved Creator permission required (apply for promotion)";
    }
    if (entry.permission === "creator" && !scopedCreator) {
      return "Creator permission required";
    }
    if (entry.permission === "creatorOrLandOwner" && !scopedCreator) {
      return "Creator or Land Owner permission required";
    }
  }
  if (item.creatorOnly && !scopedCreator) {
    if (item.landOwnerAllowed && landOwnerModeAvailable) return null;
    return "Creator permission required";
  }
  return null;
}

export function isMenuItemEnabled(
  item: SlMenuItemNode,
  role: UserRole,
  landOwnerModeAvailable = false,
): boolean {
  return getMenuItemDisabledReason(item, role, landOwnerModeAvailable) === null;
}

/** Top-level menus a signed-out Explorer keeps: browsing, social, view and help only. */
export const EXPLORER_TOP_MENU_IDS: readonly string[] = ["avatar", "comm", "world", "view", "help"];

/** Creator / land-owner entries are hidden (not merely locked) for signed-out visitors. */
export function isExplorerVisibleItem(item: SlMenuItemNode): boolean {
  if (item.creatorOnly) return false;
  if (item.actionId === "world.landmark") return false;
  if (item.actionId) {
    const entry = SL_ACTION_REGISTRY[item.actionId];
    if (entry && entry.permission !== "any") return false;
  }
  return true;
}

function filterExplorerNodes(nodes: readonly SlMenuItemNode[]): SlMenuItemNode[] {
  const result: SlMenuItemNode[] = [];
  for (const node of nodes) {
    if (!isExplorerVisibleItem(node)) continue;
    if (node.children?.length) {
      const children = filterExplorerNodes(node.children);
      if (children.length === 0) continue;
      result.push({ ...node, children });
    } else {
      result.push({ ...node });
    }
  }
  // A trailing divider would render as a dangling separator after filtering.
  const last = result[result.length - 1];
  if (last?.dividerAfter) result[result.length - 1] = { ...last, dividerAfter: false };
  return result;
}

/**
 * Menu tree for a signed-out Explorer. Creation, inventory and InRealm scene
 * menus are removed entirely instead of being shown with a lock badge.
 */
export function getExplorerMenuTree(tree: readonly SlMenuItemNode[] = SL_TOP_MENU_TREE): SlMenuItemNode[] {
  return tree
    .filter((top) => EXPLORER_TOP_MENU_IDS.includes(top.id))
    .map((top) => (top.children?.length ? { ...top, children: filterExplorerNodes(top.children) } : { ...top }))
    .filter((top) => !top.children || top.children.length > 0);
}

/** Action ids still reachable from the Explorer menu tree (used to gate shortcuts). */
export function getExplorerActionIds(tree: readonly SlMenuItemNode[] = SL_TOP_MENU_TREE): Set<SlActionId> {
  const ids = new Set<SlActionId>();
  const walk = (nodes: readonly SlMenuItemNode[]) => {
    for (const node of nodes) {
      if (node.actionId) ids.add(node.actionId);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(getExplorerMenuTree(tree));
  return ids;
}

/**
 * Firestorm-compatible top-level menu order, checked against the official
 * FirestormViewer/phoenix-firestorm menu_viewer.xml (master).
 *
 * Native menus retain their Firestorm names and familiar grouping. Imago/InRealm-only
 * workflows are deliberately isolated under the dedicated "InRealm" extension menu;
 * they are not presented as native Firestorm commands.
 */
export const SL_TOP_MENU_TREE: readonly SlMenuItemNode[] = [
  {
    id: "avatar",
    label: "Avatar 化身",
    children: [
      { id: "av-profile", label: "个人资料 Profile", actionId: "me.profile", dividerAfter: true },
      { id: "av-shape", label: "编辑体型 Edit Shape…", actionId: "me.appearance.shape" },
      { id: "av-skin", label: "编辑皮肤 Edit Skin…", actionId: "me.appearance.skin" },
      { id: "av-outfit", label: "外观与穿搭 Outfit…", actionId: "me.appearance.outfit" },
      { id: "av-posestand", label: "试衣架 Pose Stand", actionId: "me.appearance.poseStand" },
      { id: "av-hover", label: "悬浮高度 Hover Height…", actionId: "me.appearance.hover", dividerAfter: true },
      { id: "av-movement", label: "移动控制 Movement Controls…", actionId: "me.movement.controls" },
      { id: "av-fly", label: "飞行开关 Fly / Stop Flying", actionId: "me.movement.fly" },
      { id: "av-sit", label: "坐下 / 站起 Sit / Stand", actionId: "me.movement.sitOrStand" },
      { id: "av-stop-anim", label: "停止动画 Stop Animating Me", actionId: "me.movement.stopAnim", dividerAfter: true },
      { id: "av-camera", label: "相机控制 Camera Controls", shortcut: getShortcutDisplayForAction("me.camera"), actionId: "me.camera" },
      { id: "av-prefs", label: "偏好设置 Preferences", shortcut: getShortcutDisplayForAction("me.preferences"), actionId: "me.preferences" },
    ],
  },
  {
    id: "comm",
    label: "Comm 通讯",
    children: [
      { id: "comm-chat", label: "附近聊天 Nearby Chat…", shortcut: getShortcutDisplayForAction("comm.nearbyChat"), actionId: "comm.nearbyChat" },
      { id: "comm-conv", label: "即时消息 Instant Messages…", actionId: "comm.conversations" },
      { id: "comm-people", label: "好友 Friends…", shortcut: getShortcutDisplayForAction("comm.friends"), actionId: "comm.friends" },
      { id: "comm-voice", label: "语音 / 静音 Voice", actionId: "comm.voice" },
    ],
  },
  {
    id: "world",
    label: "World 世界",
    children: [
      { id: "world-landmark", label: "地标 Places…", actionId: "world.landmark" },
      { id: "world-map", label: "世界地图 World Map…", shortcut: getShortcutDisplayForAction("world.map"), actionId: "world.map" },
      { id: "world-minimap", label: "小地图开关 Mini-Map", shortcut: getShortcutDisplayForAction("world.miniMap"), actionId: "world.miniMap" },
      { id: "world-about", label: "当前空间信息 Space Info", actionId: "world.aboutLand", dividerAfter: true },
      { id: "world-personal-light", label: "个人光照 Personal Lighting…", actionId: "world.env.personalLighting" },
      { id: "world-region-env", label: "区域环境 Sky & Ocean…", actionId: "world.env.regionEditor", creatorOnly: true, dividerAfter: true },
      { id: "world-copy-location", label: "复制位置链接 Copy Location URL", actionId: "world.copySlurl" },
      { id: "world-home", label: "传送回家 Teleport Home", shortcut: getShortcutDisplayForAction("world.teleportHome"), actionId: "world.teleportHome" },
    ],
  },
  {
    id: "build",
    label: "Build 建造",
    children: [
      {
        id: "build-creator-mode",
        label: "创作者模式 Creator Mode",
        shortcut: getShortcutDisplayForAction("build.creatorMode"),
        actionId: "build.creatorMode",
        creatorOnly: true,
        landOwnerAllowed: true,
        dividerAfter: true,
      },
      { id: "build-open", label: "建造 / 编辑 Build / Edit", shortcut: getShortcutDisplayForAction("build.open"), actionId: "build.open", creatorOnly: true },
      { id: "tool-focus", label: "选择工具 Select / Focus Tool", shortcut: getShortcutDisplayForAction("build.tool.focus"), actionId: "build.tool.focus" },
      { id: "tool-move", label: "移动 Move Tool", shortcut: getShortcutDisplayForAction("build.tool.move"), actionId: "build.tool.move", creatorOnly: true },
      { id: "tool-rot", label: "旋转 Rotate Tool", shortcut: getShortcutDisplayForAction("build.tool.rotate"), actionId: "build.tool.rotate", creatorOnly: true },
      { id: "tool-scale", label: "缩放 Scale Tool", actionId: "build.tool.scale", creatorOnly: true },
      { id: "tool-create", label: "创建 Create Tool", shortcut: getShortcutDisplayForAction("build.tool.create"), actionId: "build.tool.create", creatorOnly: true, dividerAfter: true },
      {
        id: "build-terrain",
        label: "地形 / 地块编辑 Terrain & Land",
        shortcut: getShortcutDisplayForAction("build.terrain"),
        actionId: "build.terrain",
        creatorOnly: true,
        landOwnerAllowed: true,
      },
      { id: "build-upload", label: "上传模型 Upload Model (GLB/OBJ/DAE)…", actionId: "build.upload.glb", creatorOnly: true },
      { id: "build-upload-xml", label: "导入 SL XML 对象…", actionId: "build.upload.slXml", creatorOnly: true },
      { id: "build-upload-exhibit", label: "+ 上传展品 Upload Exhibit…", actionId: "build.upload.exhibit", creatorOnly: true, dividerAfter: true },
      { id: "build-land-impact", label: "Land Impact / 容量检查", actionId: "build.options.landImpact" },
    ],
  },
  {
    id: "content",
    label: "Content 内容",
    children: [
      { id: "content-inventory", label: "物品栏 My Inventory", shortcut: getShortcutDisplayForAction("content.inventory"), actionId: "content.inventory" },
      { id: "content-worn", label: "当前穿戴 Worn Items", actionId: "content.worn", dividerAfter: true },
      { id: "content-snapshot", label: "快照 Snapshots…", shortcut: getShortcutDisplayForAction("adv.snapshot"), actionId: "adv.snapshot" },
      { id: "content-livestream", label: "推流直播 Live Stream…", actionId: "adv.liveStream" },
    ],
  },
  {
    id: "view",
    label: "View 视图",
    children: [
      { id: "view-camera", label: "相机控制 Camera Controls", shortcut: getShortcutDisplayForAction("me.camera"), actionId: "me.camera" },
      { id: "view-stats", label: "性能统计栏 Statistics Bar", shortcut: getShortcutDisplayForAction("adv.stats"), actionId: "adv.stats" },
      { id: "view-style-filter", label: "世界风格滤镜 World Style Filter", actionId: "adv.styleFilter", dividerAfter: true },
      { id: "view-mobile", label: "切换移动端布局 Mobile Layout", actionId: "adv.mobileMode" },
    ],
  },
  {
    id: "inrealm",
    label: "InRealm 场景",
    children: [
      { id: "inrealm-panel", label: "InRealm 场景与天海控制…", actionId: "world.env.inRealmPanel", creatorOnly: true },
      { id: "inrealm-region-env", label: "天空与海洋环境编辑…", actionId: "world.env.regionEditor", creatorOnly: true },
      { id: "inrealm-filter", label: "客户端风格滤镜 Style Filter", actionId: "adv.styleFilter", dividerAfter: true },
      { id: "inrealm-rig-max", label: "默认骨架 RuthAndRoth/Max", actionId: "adv.rig.slBento" },
      { id: "inrealm-rig-maxine", label: "女性变体 Maxine", actionId: "adv.rig.maxine" },
      { id: "inrealm-rig-maxwell", label: "男性变体 Maxwell", actionId: "adv.rig.maxwell" },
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

/**
 * Pie Menu actions that are not yet backed by a real service/object capability.
 * These are explicitly marked disabled in the UI so users never click a fake-active entry.
 */
export const UNIMPLEMENTED_PIE_ACTIONS: ReadonlySet<PieActionId> = new Set<PieActionId>([
  "hudMenu",
  "gestures",
  "inviteGroup",
  "giveCard",
  "drop",
  "textures",
  "displayNormal",
  "displayNever",
  "displayFully",
  "muteParticle",
  "muteParticleOwner",
  "buyPass",
  "buyLand",
  "pay",
  "buy",
  "report",
  "freeze",
  "eject",
  "wear",
  "saveCollada",
]);

export interface PieSectorSpec {
  id: PieActionId;
  label: string;
  creatorOnly?: boolean;
  separator?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  children?: PieSectorSpec[];
}

const EMPTY = (id: PieActionId): PieSectorSpec => ({ id, label: "", separator: true });

export function getPieSectorDisabledReason(
  sector: PieSectorSpec,
  role: UserRole,
  landOwnerModeActive = false,
): string | null {
  if (sector.separator) return "Blank slot";
  if (sector.disabled) return sector.disabledReason ?? "Not yet implemented";
  if (UNIMPLEMENTED_PIE_ACTIONS.has(sector.id)) {
    return "Not yet implemented";
  }
  if (!sector.creatorOnly) return null;
  if (role === "explorer") return "Creator permission required";
  if (isApprovedCreator(role) || landOwnerModeActive) return null;
  if (landOwnerModeActive && sector.id === "terraform") return null;
  return "Creator permission required";
}

export function isPieSectorLocked(sector: PieSectorSpec, role: UserRole, landOwnerModeActive = false): boolean {
  return getPieSectorDisabledReason(sector, role, landOwnerModeActive) !== null;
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
  sector("wear", "Wear"), sector("takeCopy", "Take Copy"),
  sector("attachHud", "Attach HUD >", [sector("wear", "Center 2"), sector("wear", "Top Right"), sector("wear", "Bottom"), ...blanks(5)]),
  sector("attachMenu", "Attach >", [
    sector("wear", "Head"), sector("wear", "Chest"), sector("wear", "Left Hand"), sector("wear", "Right Hand"),
    sector("wear", "Left Foot"), sector("wear", "Right Foot"), sector("wear", "HUD"), sector("wear", "More…"),
  ]),
  sector("edit", "Edit", undefined, true),
  sector("more", "More >", [
    sector("resetMenu", "Reset >", resetSectors), sector("derenderMenu", "Derender >", derenderSectors),
    sector("report", "Report"), sector("saveAs", "Save as >", saveAsSectors),
    sector("display", "Display >", displaySectors), sector("scriptInfo", "Scripts / Script Info"),
    sector("inspect", "Inspect"), EMPTY("empty-1"),
  ]),
  ...blanks(2),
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
    sector("open", "Open"), sector("touch", "Touch"), sitSector,
    sector("takeMenu", "Take >", [
      sector("hud", "Take"), sector("takeCopy", "Take Copy"), sector("takeCombined", "Take: Combined"),
      sector("takeSeparate", "Take: Separately"), ...blanks(4),
    ]),
    sector("delete", "Delete", undefined, true),
    sector("returnObject", "Return (to Owner)", undefined, true),
    sector("build", "Create", undefined, true),
    sector("more", "More >", objectMore),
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

/**
 * Pie sectors for a signed-out Explorer: creator-only slots become blank
 * separators so the fixed eight-position layout is preserved without offering
 * creation commands.
 */
export function getExplorerPieSectors(
  targetType: PieTargetType,
  state: PieMenuState = {},
  path: readonly PieActionId[] = [],
): PieSectorSpec[] {
  const sectors = path.length ? getPieSubmenuSectors(targetType, path) : getPieSectors(targetType, state);
  return sectors.map((item) => {
    if (item.creatorOnly) return { id: item.id, label: "", separator: true };
    if (item.children?.length) {
      const children = getExplorerPieSectors(targetType, state, [...path, item.id]);
      return { ...item, children };
    }
    return item;
  });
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
