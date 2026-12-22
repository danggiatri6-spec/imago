import { shouldIgnoreKeyboardEvent } from "../controls/keymap";
import type { SlActionId } from "./slMenuSchema";

export type ShortcutModifier = "ctrl" | "shift" | "alt" | "meta";

export type ShortcutCategory = "menu" | "camera" | "movement" | "build";

export interface ViewerShortcut {
  id: string;
  actionId?: SlActionId;
  key: string;
  modifiers: readonly ShortcutModifier[];
  context?: "global" | "canvas" | "build";
  category: ShortcutCategory;
  displayKeys: string;
  labelZh: string;
  labelEn: string;
}

export interface ShortcutConflict {
  signature: string;
  shortcutIds: string[];
}

/**
 * Single source of truth for PC menu shortcuts and reference controls.
 * Menu items, keyboard dispatch in SlDesktopShell, and ShortcutsModal all read from this registry.
 */
export const VIEWER_SHORTCUTS: readonly ViewerShortcut[] = [
  // PC Menu Actions (dispatched through SlDesktopShell -> onDispatchMenuAction)
  {
    id: "menu.camera",
    actionId: "me.camera",
    key: "k",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+K",
    labelZh: "打开或关闭相机控制面板",
    labelEn: "Toggle Camera Controls",
  },
  {
    id: "menu.preferences",
    actionId: "me.preferences",
    key: "p",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+P",
    labelZh: "打开或关闭快速偏好设置",
    labelEn: "Toggle Quick Preferences",
  },
  {
    id: "menu.nearbyChat",
    actionId: "comm.nearbyChat",
    key: "h",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+H",
    labelZh: "打开或关闭附近聊天记录",
    labelEn: "Toggle Nearby Chat",
  },
  {
    id: "menu.searchOrFriends",
    actionId: "comm.friends",
    key: "f",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+F",
    labelZh: "聚焦搜索框 / 打开好友与搜索",
    labelEn: "Focus Search / Open Friends",
  },
  {
    id: "menu.worldMap",
    actionId: "world.map",
    key: "m",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+M",
    labelZh: "打开或关闭世界地图",
    labelEn: "Toggle World Map",
  },
  {
    id: "menu.miniMap",
    actionId: "world.miniMap",
    key: "m",
    modifiers: ["ctrl", "shift"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+Shift+M",
    labelZh: "打开或关闭小地图",
    labelEn: "Toggle Mini-Map",
  },
  {
    id: "menu.teleportHome",
    actionId: "world.teleportHome",
    key: "h",
    modifiers: ["ctrl", "shift"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+Shift+H",
    labelZh: "传送回家（出生点）",
    labelEn: "Teleport Home",
  },
  {
    id: "menu.creatorMode",
    actionId: "build.creatorMode",
    key: "c",
    modifiers: ["ctrl", "shift"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+Shift+C",
    labelZh: "切换 Creator 模式（需 Creator 或土地权限）",
    labelEn: "Toggle Creator Mode",
  },
  {
    id: "menu.buildOpen",
    actionId: "build.open",
    key: "b",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+B",
    labelZh: "打开或关闭建造 / 对象编辑面板",
    labelEn: "Toggle Build / Edit Panel",
  },
  {
    id: "menu.buildFocus",
    actionId: "build.tool.focus",
    key: "1",
    modifiers: ["ctrl"],
    context: "global",
    category: "build",
    displayKeys: "Ctrl+1",
    labelZh: "切换选择 / 聚焦工具 (Focus)",
    labelEn: "Focus Tool",
  },
  {
    id: "menu.buildMove",
    actionId: "build.tool.move",
    key: "2",
    modifiers: ["ctrl"],
    context: "global",
    category: "build",
    displayKeys: "Ctrl+2",
    labelZh: "切换移动工具 (Move)",
    labelEn: "Move Tool",
  },
  {
    id: "menu.buildRotate",
    actionId: "build.tool.rotate",
    key: "3",
    modifiers: ["ctrl"],
    context: "global",
    category: "build",
    displayKeys: "Ctrl+3",
    labelZh: "切换旋转工具 (Rotate)",
    labelEn: "Rotate Tool",
  },
  {
    id: "menu.buildCreate",
    actionId: "build.tool.create",
    key: "4",
    modifiers: ["ctrl"],
    context: "global",
    category: "build",
    displayKeys: "Ctrl+4",
    labelZh: "切换创建工具 (Create)",
    labelEn: "Create Tool",
  },
  {
    id: "menu.buildTerrain",
    actionId: "build.terrain",
    key: "5",
    modifiers: ["ctrl"],
    context: "global",
    category: "build",
    displayKeys: "Ctrl+5",
    labelZh: "打开地形 / 地块编辑器 (Land)",
    labelEn: "Land / Terrain Editor",
  },
  {
    id: "menu.inventory",
    actionId: "content.inventory",
    key: "i",
    modifiers: ["ctrl"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+I",
    labelZh: "打开物品栏 (Inventory)",
    labelEn: "Open My Inventory",
  },
  {
    id: "menu.snapshot",
    actionId: "adv.snapshot",
    key: "s",
    modifiers: ["ctrl", "shift"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+Shift+S",
    labelZh: "打开快照面板 (Snapshots)",
    labelEn: "Open Snapshots",
  },
  {
    id: "menu.statsBar",
    actionId: "adv.stats",
    key: "1",
    modifiers: ["ctrl", "shift"],
    context: "global",
    category: "menu",
    displayKeys: "Ctrl+Shift+1",
    labelZh: "打开或关闭性能统计栏 (Statistics Bar)",
    labelEn: "Toggle Statistics Bar",
  },

  // Camera & Movement Controls (handled in SlCameraController / keymap)
  {
    id: "move.wasd",
    key: "w",
    modifiers: [],
    context: "canvas",
    category: "movement",
    displayKeys: "W / A / S / D",
    labelZh: "向前、左、后、右移动（漫游模式）",
    labelEn: "Move Forward / Left / Back / Right",
  },
  {
    id: "move.runToggle",
    key: "r",
    modifiers: ["ctrl"],
    context: "canvas",
    category: "movement",
    displayKeys: "Ctrl+R",
    labelZh: "切换常驻跑步（步行 3.2 m/s，跑步 5.13 m/s）",
    labelEn: "Toggle Always Run",
  },
  {
    id: "move.flyToggle",
    key: "home",
    modifiers: [],
    context: "canvas",
    category: "movement",
    displayKeys: "Home",
    labelZh: "切换飞行 / 着陆",
    labelEn: "Toggle Fly / Land",
  },
  {
    id: "move.sitToggle",
    key: "s",
    modifiers: ["alt", "shift"],
    context: "canvas",
    category: "movement",
    displayKeys: "Alt+Shift+S",
    labelZh: "坐下 / 站起",
    labelEn: "Sit / Stand",
  },
  {
    id: "move.sitGround",
    key: "s",
    modifiers: ["ctrl", "alt"],
    context: "canvas",
    category: "movement",
    displayKeys: "Ctrl+Alt+S",
    labelZh: "原地坐下",
    labelEn: "Sit on Ground",
  },
  {
    id: "move.movelock",
    key: "p",
    modifiers: ["ctrl", "alt"],
    context: "canvas",
    category: "movement",
    displayKeys: "Ctrl+Alt+P",
    labelZh: "切换 Movelock（锁定移动）",
    labelEn: "Toggle Movelock",
  },
  {
    id: "camera.zoomReset",
    key: "0",
    modifiers: ["ctrl"],
    context: "canvas",
    category: "camera",
    displayKeys: "Ctrl+0 / Ctrl+9 / Ctrl+8",
    labelZh: "复位缩放 / 拉近 / 拉远",
    labelEn: "Reset Zoom / Zoom In / Zoom Out",
  },
  {
    id: "camera.flycam",
    key: "f",
    modifiers: ["alt", "shift"],
    context: "canvas",
    category: "camera",
    displayKeys: "Alt+Shift+F",
    labelZh: "切换自由飞拍 Flycam",
    labelEn: "Toggle Flycam",
  },
  {
    id: "camera.mouselook",
    key: "m",
    modifiers: [],
    context: "canvas",
    category: "camera",
    displayKeys: "M",
    labelZh: "切换第一人称视角 (Mouselook)",
    labelEn: "Toggle Mouselook",
  },
  {
    id: "build.undoRedo",
    key: "z",
    modifiers: ["ctrl"],
    context: "build",
    category: "build",
    displayKeys: "Ctrl+Z / Ctrl+Y",
    labelZh: "撤销 / 重做对象与地形编辑",
    labelEn: "Undo / Redo Edit",
  },
  {
    id: "build.link",
    key: "l",
    modifiers: ["ctrl"],
    context: "build",
    category: "build",
    displayKeys: "Ctrl+L / Ctrl+Shift+L",
    labelZh: "联结选中物体 / 解联当前 Linkset",
    labelEn: "Link / Unlink Objects",
  },
  {
    id: "build.gridSnap",
    key: "g",
    modifiers: [],
    context: "build",
    category: "build",
    displayKeys: "G / Shift+G",
    labelZh: "循环网格吸附 / 切换参考网格模式",
    labelEn: "Cycle Grid Snap / Reference Grid",
  },
  {
    id: "global.escape",
    key: "escape",
    modifiers: [],
    context: "global",
    category: "camera",
    displayKeys: "Esc",
    labelZh: "关闭菜单或弹窗优先；场景中重置视角",
    labelEn: "Close Menu/Modal or Reset Camera",
  },
] as const;

export const MENU_SHORTCUTS: readonly ViewerShortcut[] = VIEWER_SHORTCUTS.filter(
  (shortcut): shortcut is ViewerShortcut & { actionId: SlActionId } => Boolean(shortcut.actionId),
);

export function getShortcutDisplayForAction(actionId: SlActionId): string | undefined {
  return MENU_SHORTCUTS.find((item) => item.actionId === actionId)?.displayKeys;
}

export function buildShortcutSignature(shortcut: Pick<ViewerShortcut, "key" | "modifiers" | "context">): string {
  const mods = [...shortcut.modifiers].sort().join("+");
  return `${shortcut.context ?? "global"}:${mods ? `${mods}+` : ""}${shortcut.key.toLowerCase()}`;
}

export function detectShortcutConflicts(shortcuts: readonly ViewerShortcut[] = VIEWER_SHORTCUTS): ShortcutConflict[] {
  const buckets = new Map<string, string[]>();
  for (const shortcut of shortcuts) {
    const signature = buildShortcutSignature(shortcut);
    const list = buckets.get(signature) ?? [];
    list.push(shortcut.id);
    buckets.set(signature, list);
  }
  const conflicts: ShortcutConflict[] = [];
  for (const [signature, shortcutIds] of buckets.entries()) {
    if (shortcutIds.length > 1) {
      conflicts.push({ signature, shortcutIds });
    }
  }
  return conflicts;
}

export interface KeyboardEventLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
}

function normalizeEventKey(event: Pick<KeyboardEventLike, "key" | "code">): string {
  const raw = event.key.toLowerCase();
  if (event.code?.startsWith("Digit") && event.code.length === 6) {
    return event.code.slice(5);
  }
  return raw;
}

/**
 * Match a keyboard event against registered PC menu shortcuts with input focus protection.
 * Returns null if the user is typing in an input, textarea, select, or contentEditable element.
 */
export function findMatchingMenuShortcut(
  event: KeyboardEventLike,
  shortcuts: readonly ViewerShortcut[] = MENU_SHORTCUTS,
): (ViewerShortcut & { actionId: SlActionId }) | null {
  if (shouldIgnoreKeyboardEvent(event.target, event.code)) {
    return null;
  }
  const normalizedKey = normalizeEventKey(event);
  for (const shortcut of shortcuts) {
    if (!shortcut.actionId) continue;
    if (shortcut.key.toLowerCase() !== normalizedKey) continue;
    const needCtrl = shortcut.modifiers.includes("ctrl");
    const needShift = shortcut.modifiers.includes("shift");
    const needAlt = shortcut.modifiers.includes("alt");
    const needMeta = shortcut.modifiers.includes("meta");
    if (
      event.ctrlKey === needCtrl &&
      event.shiftKey === needShift &&
      event.altKey === needAlt &&
      event.metaKey === needMeta
    ) {
      return shortcut as ViewerShortcut & { actionId: SlActionId };
    }
  }
  return null;
}

export interface ShortcutBindingOverride {
  key: string;
  modifiers: ShortcutModifier[];
  displayKeys: string;
}

export type CustomShortcutOverrideMap = Record<string, ShortcutBindingOverride>;

export const CUSTOM_SHORTCUTS_STORAGE_KEY = "imago_custom_shortcuts_v1";
export const SHORTCUTS_CHANGED_EVENT = "imago:shortcuts-changed";

const VALID_MODIFIERS = new Set<ShortcutModifier>(["ctrl", "shift", "alt", "meta"]);

export function formatShortcutCombo(key: string, modifiers: readonly ShortcutModifier[]): string {
  const order: ShortcutModifier[] = ["ctrl", "alt", "shift", "meta"];
  const labels: Record<ShortcutModifier, string> = {
    ctrl: "Ctrl",
    alt: "Alt",
    shift: "Shift",
    meta: "Meta",
  };
  const parts = order.filter((m) => modifiers.includes(m)).map((m) => labels[m]);
  const prettyKey = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
  return [...parts, prettyKey].join("+");
}

export function loadCustomShortcutOverrides(storage?: Pick<Storage, "getItem">): CustomShortcutOverrideMap {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return {};
    const raw = store.getItem(CUSTOM_SHORTCUTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const result: CustomShortcutOverrideMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      if (typeof entry.key !== "string" || !entry.key.trim()) continue;
      if (!Array.isArray(entry.modifiers)) continue;
      const mods = entry.modifiers.filter((m): m is ShortcutModifier => VALID_MODIFIERS.has(m as ShortcutModifier));
      const key = entry.key.trim().toLowerCase();
      result[id] = {
        key,
        modifiers: [...new Set(mods)],
        displayKeys: typeof entry.displayKeys === "string" && entry.displayKeys.trim()
          ? entry.displayKeys.trim()
          : formatShortcutCombo(key, mods),
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function getEffectiveViewerShortcuts(
  overrides?: CustomShortcutOverrideMap,
): ViewerShortcut[] {
  const activeOverrides = overrides ?? loadCustomShortcutOverrides();
  return VIEWER_SHORTCUTS.map((shortcut) => {
    const override = activeOverrides[shortcut.id];
    if (!override) return shortcut;
    return {
      ...shortcut,
      key: override.key,
      modifiers: override.modifiers,
      displayKeys: override.displayKeys,
    };
  });
}

export function saveCustomShortcutOverride(
  shortcutId: string,
  binding: { key: string; modifiers: readonly ShortcutModifier[] },
  storage?: Pick<Storage, "getItem" | "setItem">,
): { ok: true; shortcuts: ViewerShortcut[] } | { ok: false; error: string } {
  const target = VIEWER_SHORTCUTS.find((item) => item.id === shortcutId);
  if (!target || !target.actionId) {
    return { ok: false, error: "Only PC menu shortcuts can be customized." };
  }
  const cleanKey = binding.key.trim().toLowerCase();
  if (!cleanKey) {
    return { ok: false, error: "Shortcut key cannot be empty." };
  }
  const cleanModifiers = [...new Set(binding.modifiers.filter((m) => VALID_MODIFIERS.has(m)))];
  const displayKeys = formatShortcutCombo(cleanKey, cleanModifiers);

  const nextOverrides: CustomShortcutOverrideMap = {
    ...loadCustomShortcutOverrides(storage),
    [shortcutId]: { key: cleanKey, modifiers: cleanModifiers, displayKeys },
  };
  const candidateShortcuts = getEffectiveViewerShortcuts(nextOverrides);
  const conflicts = detectShortcutConflicts(candidateShortcuts);
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: `Shortcut conflict with ${conflicts[0].shortcutIds.join(", ")} (${displayKeys}).`,
    };
  }

  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.setItem(CUSTOM_SHORTCUTS_STORAGE_KEY, JSON.stringify(nextOverrides));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
    }
  } catch {
    // Ignore storage write errors
  }
  return { ok: true, shortcuts: candidateShortcuts };
}

export function resetCustomShortcutOverrides(storage?: Pick<Storage, "removeItem">): ViewerShortcut[] {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.removeItem(CUSTOM_SHORTCUTS_STORAGE_KEY);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
    }
  } catch {
    // Ignore storage errors
  }
  return [...VIEWER_SHORTCUTS];
}
