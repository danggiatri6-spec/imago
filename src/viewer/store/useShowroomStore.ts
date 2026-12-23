import { useSyncExternalStore } from "react";

export type UserRole = "explorer" | "player" | "creator" | "admin";
export type DevicePlatform = "desktop" | "mobile";
export type AvatarRigType = "sl-bento" | "makehuman";
export type RuthMaxVariant = "max" | "maxine" | "maxwell";

export type ShowroomBoothId =
  | "skin-shape-hall"
  | "landscape-park"
  | "house-rezzer"
  | "lsl-furniture";

export interface ShowroomBooth {
  id: ShowroomBoothId;
  name: string;
  slurl: string;
  x: number;
  y: number;
  z: number;
  description: string;
}

export const SHOWROOM_BOOTHS: readonly ShowroomBooth[] = [
  {
    id: "skin-shape-hall",
    name: "Skin & Shape Hall",
    slurl: "https://inrealm.cc/?region=Showroom&x=128&y=128&z=25",
    x: 0,
    y: 0,
    z: 4,
    description: "BOM Skin, Shape & Pose Stand Try-On Pavilion",
  },
  {
    id: "landscape-park",
    name: "Trees & Landscape Park",
    slurl: "https://inrealm.cc/?region=Showroom&x=180&y=96&z=24",
    x: 16,
    y: 0,
    z: -12,
    description: "Botanical Trees, Shoreline Water & Sky Showcase",
  },
  {
    id: "house-rezzer",
    name: "Model House Rezzer",
    slurl: "https://inrealm.cc/?region=Showroom&x=84&y=164&z=25",
    x: -16,
    y: 0,
    z: -10,
    description: "Prefab Houses, Land Impact & Footprint Preview",
  },
  {
    id: "lsl-furniture",
    name: "LSL Furniture Lounge",
    slurl: "https://inrealm.cc/?region=Showroom&x=142&y=178&z=25",
    x: 8,
    y: 0,
    z: 14,
    description: "AVsitter Poses, Texture HUD & Interactive Props",
  },
] as const;

/** OpenSim / Firestorm ParcelFlags-inspired role permission mask */
export interface ParcelPermissions {
  allowCreateObjects: boolean;
  allowModifyObjects: boolean;
  allowTerraform: boolean;
  allowEditEnvironment: boolean;
  allowPersonalLighting: boolean;
  allowOtherScripts: boolean;
  allowSit: boolean;
}

export interface SlDialogState {
  id: string;
  objectId: string;
  objectName: string;
  ownerName: string;
  channel: number;
  message: string;
  buttons: string[];
  page: number;
}

export interface PieMenuContext {
  open: boolean;
  x: number;
  y: number;
  targetType: "object" | "terrain" | "self" | "avatar_other" | "attachment_self" | "attachment_other" | "mute_particle";
  isSitting?: boolean;
  targetId?: string;
  targetName?: string;
  worldPoint?: { x: number; y: number; z: number };
}

export interface CreatorHudSwatch {
  id: string;
  label: string;
  colorHex?: string;
}

export interface CreatorHudState {
  title: string;
  objectId: string;
  swatches: CreatorHudSwatch[];
}

export interface NearbyChatEntry {
  id: string;
  sender: string;
  text: string;
  time: string;
  isSystem?: boolean;
}

/** Firestorm Top Bar visibility preferences (right-click top menu bar to toggle) */
export interface FirestormBarPrefs {
  showNavBar: boolean;
  showSearchInNav: boolean;
  showCoordinates: boolean;
  showFpsIndicator: boolean;
  showNameTags: boolean;
}

export interface ShowroomState {
  role: UserRole;
  /** Scoped Creator rights on the current parcel/space owned by this player. */
  onOwnLand: boolean;
  /** Dedicated Creator Mode workspace (only activatable for approved Creator) */
  creatorModeActive: boolean;
  platform: DevicePlatform;
  permissions: ParcelPermissions;
  activeRig: AvatarRigType;
  ruthMaxVariant: RuthMaxVariant;
  activeBooth: ShowroomBoothId;
  boothHistory: ShowroomBoothId[];
  boothHistoryIndex: number;
  poseStandActive: boolean;
  usePieMenu: boolean;
  quickPrefsOpen: boolean;
  aboutLandOpen: boolean;
  statsBarOpen: boolean;
  /** Active SL sidetoolbar floater; pressed button stays highlighted in accent blue. */
  activeSideFloater: import("../ui/slSideFloater").SlSideFloaterId | null;
  nearbyChatOpen: boolean;
  miniMapOpen: boolean;
  derenderedObjectIds: string[];
  textureRefreshNonce: number;
  /** Firestorm 7.2+ Hover Height (-3.0m .. +3.0m) */
  hoverHeight: number;
  /** Firestorm Quick Prefs LOD Factor (1.0 .. 4.0) */
  lodFactor: number;
  /** Firestorm Quick Prefs Draw Distance (32m .. 512m) */
  drawDistance: number;
  personalLightEnabled: boolean;
  personalLightAzimuth: number;
  personalLightIntensity: number;
  barPrefs: FirestormBarPrefs;
  activeDialog: SlDialogState | null;
  pieMenu: PieMenuContext;
  activeCreatorHud: CreatorHudState | null;
  nearbyChatHistory: NearbyChatEntry[];
  hiddenPeerIds: string[];
  blacklistedPeerIds: string[];
  mutedVoicePeerIds: string[];
  mutedTextPeerIds: string[];
}

export function resolveParcelPermissions(role: UserRole, onOwnLand = false): ParcelPermissions {
  const isCreator = role === "creator" || role === "admin" || (role === "player" && onOwnLand);
  return {
    allowCreateObjects: isCreator,
    allowModifyObjects: isCreator,
    allowTerraform: isCreator,
    allowEditEnvironment: isCreator,
    allowPersonalLighting: true,
    allowOtherScripts: true,
    allowSit: true,
  };
}

function readPeerIdList(key: string): string[] {
  try {
    if (typeof window === "undefined") return [];
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function persistPeerIdList(key: string, ids: string[]): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Keep the in-memory visibility state even when browser storage is unavailable.
  }
}

function nowStamp(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

let state: ShowroomState = {
  role: "explorer",
  onOwnLand: false,
  creatorModeActive: false,
  platform: "desktop",
  permissions: resolveParcelPermissions("explorer"),
  activeRig: "sl-bento",
  ruthMaxVariant: "max",
  activeBooth: "skin-shape-hall",
  boothHistory: ["skin-shape-hall"],
  boothHistoryIndex: 0,
  poseStandActive: false,
  usePieMenu: true,
  quickPrefsOpen: false,
  aboutLandOpen: false,
  statsBarOpen: false,
  activeSideFloater: null,
  nearbyChatOpen: false,
  miniMapOpen: false,
  derenderedObjectIds: [],
  textureRefreshNonce: 0,
  hoverHeight: 0,
  lodFactor: 2.0,
  drawDistance: 192,
  personalLightEnabled: false,
  personalLightAzimuth: 35,
  personalLightIntensity: 1.15,
  barPrefs: {
    showNavBar: true,
    showSearchInNav: true,
    showCoordinates: true,
    showFpsIndicator: true,
    showNameTags: true,
  },
  activeDialog: null,
  pieMenu: { open: false, x: 0, y: 0, targetType: "terrain" },
  activeCreatorHud: null,
  hiddenPeerIds: readPeerIdList("imago_hidden_peers_v1"),
  blacklistedPeerIds: readPeerIdList("imago_blacklisted_peers_v1"),
  mutedVoicePeerIds: readPeerIdList("imago_muted_voice_peers_v1"),
  mutedTextPeerIds: readPeerIdList("imago_muted_text_peers_v1"),
  nearbyChatHistory: [
    {
      id: "sys-welcome",
      sender: "Imago",
      text: "Welcome to Imago (Firestorm UI). Right-click for 8-sector Pie Menu, Alt+Click to orbit camera, Ctrl+Shift+C for Creator Mode.",
      time: nowStamp(),
      isSystem: true,
    },
  ],
};

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export const showroomStore = {
  getState(): ShowroomState {
    return state;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setRole(role: UserRole, onOwnLand = false) {
    const nextPermissions = resolveParcelPermissions(role, onOwnLand);
    if (state.role === role && state.onOwnLand === onOwnLand) {
      // Self-heal any stale permission snapshot so badges, toggles and edit
      // buttons always derive from the same single role + ownership context.
      if (
        state.permissions.allowCreateObjects !== nextPermissions.allowCreateObjects ||
        state.permissions.allowTerraform !== nextPermissions.allowTerraform ||
        state.permissions.allowEditEnvironment !== nextPermissions.allowEditEnvironment
      ) {
        state = { ...state, permissions: nextPermissions };
        emitChange();
      }
      return;
    }
    const approvedCreator = role === "creator" || role === "admin";
    state = {
      ...state,
      role,
      onOwnLand,
      permissions: nextPermissions,
      creatorModeActive: approvedCreator ? state.creatorModeActive : false,
    };
    emitChange();
  },
  setOnOwnLand(onOwnLand: boolean) {
    showroomStore.setRole(state.role, onOwnLand);
  },
  setCreatorModeActive(active: boolean) {
    if (active && state.role !== "creator" && state.role !== "admin") return;
    if (state.creatorModeActive === active) return;
    state = { ...state, creatorModeActive: active };
    emitChange();
  },
  toggleCreatorMode() {
    if (state.role !== "creator" && state.role !== "admin") return;
    state = { ...state, creatorModeActive: !state.creatorModeActive };
    emitChange();
  },
  setPlatform(platform: DevicePlatform) {
    if (state.platform === platform) return;
    state = { ...state, platform };
    emitChange();
  },
  setActiveRig(activeRig: AvatarRigType) {
    state = { ...state, activeRig };
    emitChange();
  },
  setRuthMaxVariant(ruthMaxVariant: RuthMaxVariant) {
    state = { ...state, ruthMaxVariant, activeRig: "sl-bento" };
    emitChange();
  },
  setActiveBooth(activeBooth: ShowroomBoothId, pushHistory = true) {
    if (!pushHistory) {
      state = { ...state, activeBooth };
      emitChange();
      return;
    }
    const trimmed = state.boothHistory.slice(0, state.boothHistoryIndex + 1);
    const nextHistory =
      trimmed[trimmed.length - 1] === activeBooth ? trimmed : [...trimmed, activeBooth].slice(-20);
    state = {
      ...state,
      activeBooth,
      boothHistory: nextHistory,
      boothHistoryIndex: nextHistory.length - 1,
    };
    emitChange();
  },
  navigateBoothHistory(delta: -1 | 1): ShowroomBooth | null {
    const nextIdx = state.boothHistoryIndex + delta;
    if (nextIdx < 0 || nextIdx >= state.boothHistory.length) return null;
    const boothId = state.boothHistory[nextIdx];
    const booth = SHOWROOM_BOOTHS.find((b) => b.id === boothId) ?? null;
    if (!booth) return null;
    state = {
      ...state,
      activeBooth: booth.id,
      boothHistoryIndex: nextIdx,
    };
    emitChange();
    return booth;
  },
  updateBarPrefs(patch: Partial<FirestormBarPrefs>) {
    state = { ...state, barPrefs: { ...state.barPrefs, ...patch } };
    emitChange();
  },
  setPoseStandActive(poseStandActive: boolean) {
    state = { ...state, poseStandActive };
    emitChange();
  },
  setUsePieMenu(usePieMenu: boolean) {
    state = { ...state, usePieMenu };
    emitChange();
  },
  setQuickPrefsOpen(quickPrefsOpen: boolean) {
    state = { ...state, quickPrefsOpen };
    emitChange();
  },
  setActiveSideFloater(activeSideFloater: import("../ui/slSideFloater").SlSideFloaterId | null) {
    state = { ...state, activeSideFloater };
    emitChange();
  },
  setAboutLandOpen(aboutLandOpen: boolean) {
    state = { ...state, aboutLandOpen };
    emitChange();
  },
  setStatsBarOpen(statsBarOpen: boolean) {
    state = { ...state, statsBarOpen };
    emitChange();
  },
  setNearbyChatOpen(nearbyChatOpen: boolean) {
    state = { ...state, nearbyChatOpen };
    emitChange();
  },
  setHoverHeight(hoverHeight: number) {
    const clamped = Math.max(-3.0, Math.min(3.0, hoverHeight));
    state = { ...state, hoverHeight: Math.round(clamped * 100) / 100 };
    emitChange();
  },
  setLodFactor(lodFactor: number) {
    state = { ...state, lodFactor: Math.max(1.0, Math.min(4.0, Math.round(lodFactor * 10) / 10)) };
    emitChange();
  },
  setDrawDistance(drawDistance: number) {
    state = { ...state, drawDistance: Math.max(32, Math.min(512, Math.round(drawDistance))) };
    emitChange();
  },
  updatePersonalLighting(patch: {
    personalLightEnabled?: boolean;
    personalLightAzimuth?: number;
    personalLightIntensity?: number;
  }) {
    state = { ...state, ...patch };
    emitChange();
  },
  openPieMenu(ctx: Omit<PieMenuContext, "open">) {
    state = { ...state, pieMenu: { ...ctx, open: true } };
    emitChange();
  },
  closePieMenu() {
    if (!state.pieMenu.open) return;
    state = { ...state, pieMenu: { ...state.pieMenu, open: false } };
    emitChange();
  },
  openSlDialog(dialog: Omit<SlDialogState, "page">) {
    state = { ...state, activeDialog: { ...dialog, page: 0 } };
    emitChange();
  },
  setSlDialogPage(page: number) {
    if (!state.activeDialog) return;
    state = { ...state, activeDialog: { ...state.activeDialog, page } };
    emitChange();
  },
  closeSlDialog() {
    if (!state.activeDialog) return;
    state = { ...state, activeDialog: null };
    emitChange();
  },
  setActiveCreatorHud(activeCreatorHud: CreatorHudState | null) {
    state = { ...state, activeCreatorHud };
    emitChange();
  },
  setMiniMapOpen(miniMapOpen: boolean) {
    state = { ...state, miniMapOpen };
    emitChange();
  },
  derenderObject(objectId: string) {
    if (!objectId || state.derenderedObjectIds.includes(objectId)) return;
    state = { ...state, derenderedObjectIds: [...state.derenderedObjectIds, objectId] };
    emitChange();
  },
  restoreDerenderedObjects() {
    if (state.derenderedObjectIds.length === 0) return;
    state = { ...state, derenderedObjectIds: [] };
    emitChange();
  },
  triggerTextureRefresh() {
    state = { ...state, textureRefreshNonce: state.textureRefreshNonce + 1 };
    emitChange();
  },
  derenderPeer(userId: string) {
    if (!userId || state.hiddenPeerIds.includes(userId)) return;
    const hiddenPeerIds = [...state.hiddenPeerIds, userId];
    state = { ...state, hiddenPeerIds };
    persistPeerIdList("imago_hidden_peers_v1", hiddenPeerIds);
    emitChange();
  },
  blacklistPeer(userId: string) {
    if (!userId) return;
    const blacklistedPeerIds = state.blacklistedPeerIds.includes(userId)
      ? state.blacklistedPeerIds
      : [...state.blacklistedPeerIds, userId];
    const hiddenPeerIds = state.hiddenPeerIds.includes(userId)
      ? state.hiddenPeerIds
      : [...state.hiddenPeerIds, userId];
    state = { ...state, hiddenPeerIds, blacklistedPeerIds };
    persistPeerIdList("imago_hidden_peers_v1", hiddenPeerIds);
    persistPeerIdList("imago_blacklisted_peers_v1", blacklistedPeerIds);
    emitChange();
  },
  unblacklistPeer(userId: string) {
    const blacklistedPeerIds = state.blacklistedPeerIds.filter((id) => id !== userId);
    const hiddenPeerIds = state.hiddenPeerIds.filter((id) => id !== userId);
    state = { ...state, hiddenPeerIds, blacklistedPeerIds };
    persistPeerIdList("imago_hidden_peers_v1", hiddenPeerIds);
    persistPeerIdList("imago_blacklisted_peers_v1", blacklistedPeerIds);
    emitChange();
  },
  toggleMutePeerVoice(userId: string): boolean {
    if (!userId) return false;
    const isMuted = state.mutedVoicePeerIds.includes(userId);
    const mutedVoicePeerIds = isMuted
      ? state.mutedVoicePeerIds.filter((id) => id !== userId)
      : [...state.mutedVoicePeerIds, userId];
    state = { ...state, mutedVoicePeerIds };
    persistPeerIdList("imago_muted_voice_peers_v1", mutedVoicePeerIds);
    emitChange();
    return !isMuted;
  },
  toggleMutePeerText(userId: string): boolean {
    if (!userId) return false;
    const isMuted = state.mutedTextPeerIds.includes(userId);
    const mutedTextPeerIds = isMuted
      ? state.mutedTextPeerIds.filter((id) => id !== userId)
      : [...state.mutedTextPeerIds, userId];
    state = { ...state, mutedTextPeerIds };
    persistPeerIdList("imago_muted_text_peers_v1", mutedTextPeerIds);
    emitChange();
    return !isMuted;
  },
  appendNearbyChat(sender: string, text: string, isSystem = false) {
    const clean = text.trim();
    if (!clean) return;
    const entry: NearbyChatEntry = {
      id: `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sender,
      text: clean,
      time: nowStamp(),
      isSystem,
    };
    state = {
      ...state,
      nearbyChatHistory: [...state.nearbyChatHistory.slice(-49), entry],
    };
    emitChange();
  },
};

export function useShowroomSelector<T>(selector: (s: ShowroomState) => T): T {
  return useSyncExternalStore(
    showroomStore.subscribe,
    () => selector(showroomStore.getState()),
    () => selector(showroomStore.getState()),
  );
}
