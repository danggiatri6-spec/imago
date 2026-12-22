/**
 * Unified PC Creator Workspace state, permission guards, and cross-domain
 * Undo/Redo history (Object / Terrain / Environment) with save-status tracking.
 *
 * Keeps Firestorm PC Build habits intact while unifying:
 *   Build -> Object / Terrain / Land / Environment / Import / Export
 */

export type CreatorWorkspaceTab =
  | "object"
  | "terrain"
  | "land"
  | "environment"
  | "import"
  | "export";

export interface CreatorWorkspaceTabMeta {
  id: CreatorWorkspaceTab;
  label: string;
  labelZh: string;
  icon: string;
}

export const CREATOR_WORKSPACE_TABS: readonly CreatorWorkspaceTabMeta[] = [
  { id: "object", label: "Object", labelZh: "物体", icon: "🔨" },
  { id: "terrain", label: "Terrain", labelZh: "地形", icon: "⛰️" },
  { id: "land", label: "Land", labelZh: "地块", icon: "🗺️" },
  { id: "environment", label: "Environment", labelZh: "环境", icon: "🌤️" },
  { id: "import", label: "Import", labelZh: "导入", icon: "📥" },
  { id: "export", label: "Export", labelZh: "导出", icon: "📤" },
] as const;

export interface CreatorWorkspacePermissions {
  allowCreateObjects: boolean;
  allowModifyObjects: boolean;
  canEditLand: boolean;
  allowEditEnvironment: boolean;
}

export function getWorkspaceTabAccess(
  tab: CreatorWorkspaceTab,
  perms: CreatorWorkspacePermissions,
): { allowed: boolean; reason?: string } {
  switch (tab) {
    case "object":
      if (perms.allowCreateObjects || perms.allowModifyObjects) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 建造/物体编辑权限" };
    case "terrain":
      if (perms.canEditLand) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 或土地拥有者地形编辑权限" };
    case "land":
      if (perms.canEditLand) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 或土地拥有者地块管理权限" };
    case "environment":
      if (perms.allowEditEnvironment) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 环境与天海编辑权限" };
    case "import":
      if (perms.allowCreateObjects || perms.canEditLand) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 或土地拥有者导入权限" };
    case "export":
      if (perms.allowCreateObjects || perms.canEditLand) return { allowed: true };
      return { allowed: false, reason: "需要 Creator 或土地拥有者导出权限" };
  }
}

export type CreatorHistoryDomain = "object" | "terrain" | "environment";

export type CreatorHistoryEntry<TObj = unknown, TEnv = unknown> =
  | {
      domain: "object";
      label: string;
      timestamp: number;
      snapshot: TObj[];
    }
  | {
      domain: "terrain";
      label: string;
      timestamp: number;
      snapshot: Float32Array;
    }
  | {
      domain: "environment";
      label: string;
      timestamp: number;
      snapshot: TEnv;
    };

export interface CreatorHistoryState<TObj = unknown, TEnv = unknown> {
  undoStack: CreatorHistoryEntry<TObj, TEnv>[];
  redoStack: CreatorHistoryEntry<TObj, TEnv>[];
  dirtyCount: number;
  lastSavedAt: number | null;
}

export const DEFAULT_MAX_CREATOR_HISTORY = 40;
export const DEFAULT_ENV_COALESCE_MS = 600;

export function createEmptyCreatorHistory<TObj = unknown, TEnv = unknown>(): CreatorHistoryState<TObj, TEnv> {
  return {
    undoStack: [],
    redoStack: [],
    dirtyCount: 0,
    lastSavedAt: null,
  };
}

/**
 * Push a pre-mutation snapshot onto the unified undo stack and clear redo.
 * Consecutive environment slider updates within `coalesceMs` are coalesced
 * so dragging a slider keeps the original pre-drag snapshot as one undo step.
 */
export function pushCreatorHistory<TObj, TEnv>(
  state: CreatorHistoryState<TObj, TEnv>,
  entry: CreatorHistoryEntry<TObj, TEnv>,
  options?: { maxEntries?: number; coalesceMs?: number },
): CreatorHistoryState<TObj, TEnv> {
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_CREATOR_HISTORY;
  const coalesceMs = options?.coalesceMs ?? DEFAULT_ENV_COALESCE_MS;

  const top = state.undoStack[state.undoStack.length - 1];
  if (
    top &&
    entry.domain === "environment" &&
    top.domain === "environment" &&
    top.label === entry.label &&
    entry.timestamp - top.timestamp <= coalesceMs
  ) {
    // Keep the earlier pre-drag snapshot, update timestamp so continuous drag stays coalesced.
    const nextUndo = [
      ...state.undoStack.slice(0, -1),
      { ...top, timestamp: entry.timestamp },
    ];
    return {
      undoStack: nextUndo,
      redoStack: [],
      dirtyCount: state.dirtyCount + 1,
      lastSavedAt: state.lastSavedAt,
    };
  }

  const nextUndo = [...state.undoStack.slice(-(maxEntries - 1)), entry];
  return {
    undoStack: nextUndo,
    redoStack: [],
    dirtyCount: state.dirtyCount + 1,
    lastSavedAt: state.lastSavedAt,
  };
}

export function canUndoDomain(
  domain: CreatorHistoryDomain,
  perms: CreatorWorkspacePermissions,
): boolean {
  switch (domain) {
    case "object":
      return perms.allowModifyObjects || perms.allowCreateObjects;
    case "terrain":
      return perms.canEditLand;
    case "environment":
      return perms.allowEditEnvironment;
  }
}

export function popCreatorUndo<TObj, TEnv>(
  state: CreatorHistoryState<TObj, TEnv>,
  currentSnapshotForRedo: (domain: CreatorHistoryDomain) => CreatorHistoryEntry<TObj, TEnv>,
  maxEntries = DEFAULT_MAX_CREATOR_HISTORY,
): {
  nextState: CreatorHistoryState<TObj, TEnv>;
  entry: CreatorHistoryEntry<TObj, TEnv> | null;
} {
  if (state.undoStack.length === 0) {
    return { nextState: state, entry: null };
  }
  const entry = state.undoStack[state.undoStack.length - 1];
  const redoEntry = currentSnapshotForRedo(entry.domain);
  return {
    entry,
    nextState: {
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack.slice(-(maxEntries - 1)), redoEntry],
      dirtyCount: Math.max(0, state.dirtyCount - 1),
      lastSavedAt: state.lastSavedAt,
    },
  };
}

export function popCreatorRedo<TObj, TEnv>(
  state: CreatorHistoryState<TObj, TEnv>,
  currentSnapshotForUndo: (domain: CreatorHistoryDomain) => CreatorHistoryEntry<TObj, TEnv>,
  maxEntries = DEFAULT_MAX_CREATOR_HISTORY,
): {
  nextState: CreatorHistoryState<TObj, TEnv>;
  entry: CreatorHistoryEntry<TObj, TEnv> | null;
} {
  if (state.redoStack.length === 0) {
    return { nextState: state, entry: null };
  }
  const entry = state.redoStack[state.redoStack.length - 1];
  const undoEntry = currentSnapshotForUndo(entry.domain);
  return {
    entry,
    nextState: {
      undoStack: [...state.undoStack.slice(-(maxEntries - 1)), undoEntry],
      redoStack: state.redoStack.slice(0, -1),
      dirtyCount: state.dirtyCount + 1,
      lastSavedAt: state.lastSavedAt,
    },
  };
}

export function markCreatorWorkspaceSaved<TObj, TEnv>(
  state: CreatorHistoryState<TObj, TEnv>,
  now = Date.now(),
): CreatorHistoryState<TObj, TEnv> {
  return {
    ...state,
    dirtyCount: 0,
    lastSavedAt: now,
  };
}

export function resolveActiveWorkspaceTab(flags: {
  buildFloaterOpen: boolean;
  landPanelOpen: boolean;
  landSelectMode: boolean;
  envPanelOpen: boolean;
  inRealmControlOpen: boolean;
  drawerTab: "import" | "export" | null;
}): CreatorWorkspaceTab | null {
  if (flags.drawerTab) return flags.drawerTab;
  if (flags.buildFloaterOpen) return "object";
  if (flags.landPanelOpen) return flags.landSelectMode ? "land" : "terrain";
  if (flags.envPanelOpen || flags.inRealmControlOpen) return "environment";
  return null;
}


export interface QuickPrimSpec {
  shape: "box" | "cylinder" | "sphere" | "prism" | "torus" | "tube";
  label: string;
  icon: string;
}

export const CORE_QUICK_PRIMS: readonly QuickPrimSpec[] = [
  { shape: "box", label: "Box", icon: "⬜" },
  { shape: "cylinder", label: "Cylinder", icon: "🛢️" },
  { shape: "sphere", label: "Sphere", icon: "⚪" },
  { shape: "prism", label: "Prism", icon: "🔺" },
  { shape: "torus", label: "Torus", icon: "🍩" },
  { shape: "tube", label: "Tube", icon: "⭕" },
] as const;

export function snapPrimPlacementPoint(
  point: { x: number; y: number; z: number },
  gridStep = 0.25,
): { x: number; y: number; z: number } {
  const snap = (v: number) =>
    gridStep > 0 ? Number((Math.round(v / gridStep) * gridStep).toFixed(2)) : Number(v.toFixed(2));
  return {
    x: snap(point.x),
    y: Number(Math.max(-0.4, point.y).toFixed(2)),
    z: snap(point.z),
  };
}
