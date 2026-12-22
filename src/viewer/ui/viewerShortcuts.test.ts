import { describe, expect, it } from "vitest";
import {
  detectShortcutConflicts,
  findMatchingMenuShortcut,
  getEffectiveViewerShortcuts,
  MENU_SHORTCUTS,
  resetCustomShortcutOverrides,
  saveCustomShortcutOverride,
  VIEWER_SHORTCUTS,
  type KeyboardEventLike,
  type ViewerShortcut,
} from "./viewerShortcuts";

function makeKeyEvent(
  overrides: Partial<KeyboardEventLike>,
): KeyboardEventLike {
  return {
    key: "",
    code: undefined,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    target: null,
    ...overrides,
  };
}

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("Unified PC Viewer Shortcuts", () => {
  it("has zero conflicting shortcut bindings in VIEWER_SHORTCUTS", () => {
    expect(detectShortcutConflicts(VIEWER_SHORTCUTS)).toEqual([]);
  });

  it("detects duplicate shortcut bindings in the same context", () => {
    const duplicateList: ViewerShortcut[] = [
      ...MENU_SHORTCUTS.slice(0, 2),
      {
        id: "dup.camera",
        actionId: "me.camera",
        key: "k",
        modifiers: ["ctrl"],
        context: "global",
        category: "menu",
        displayKeys: "Ctrl+K",
        labelZh: "重复",
        labelEn: "Duplicate",
      },
    ];
    const conflicts = detectShortcutConflicts(duplicateList);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].shortcutIds).toEqual(["menu.camera", "dup.camera"]);
  });

  it("matches core Firestorm PC shortcuts consistently (Ctrl+K, B, I, H, Shift+H, M, Shift+M, P, Shift+1, 1-5)", () => {
    const cases: Array<[Partial<KeyboardEventLike>, string]> = [
      [{ key: "k", ctrlKey: true }, "me.camera"],
      [{ key: "b", ctrlKey: true }, "build.open"],
      [{ key: "i", ctrlKey: true }, "content.inventory"],
      [{ key: "h", ctrlKey: true }, "comm.nearbyChat"],
      [{ key: "H", ctrlKey: true, shiftKey: true }, "world.teleportHome"],
      [{ key: "m", ctrlKey: true }, "world.map"],
      [{ key: "M", ctrlKey: true, shiftKey: true }, "world.miniMap"],
      [{ key: "p", ctrlKey: true }, "me.preferences"],
      [{ key: "!", code: "Digit1", ctrlKey: true, shiftKey: true }, "adv.stats"],
      [{ key: "C", ctrlKey: true, shiftKey: true }, "build.creatorMode"],
      [{ key: "1", code: "Digit1", ctrlKey: true }, "build.tool.focus"],
      [{ key: "2", code: "Digit2", ctrlKey: true }, "build.tool.move"],
      [{ key: "3", code: "Digit3", ctrlKey: true }, "build.tool.rotate"],
      [{ key: "4", code: "Digit4", ctrlKey: true }, "build.tool.create"],
      [{ key: "5", code: "Digit5", ctrlKey: true }, "build.terrain"],
    ];

    for (const [ev, expectedAction] of cases) {
      const matched = findMatchingMenuShortcut(makeKeyEvent(ev));
      expect(matched?.actionId).toBe(expectedAction);
    }
  });

  it("protects text inputs, textareas, selects, and contentEditable elements from triggering shortcuts", () => {
    const protectedTargets = [
      { tagName: "INPUT", type: "text" },
      { tagName: "INPUT", type: "search" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ];

    for (const target of protectedTargets) {
      const matched = findMatchingMenuShortcut(
        makeKeyEvent({ key: "b", ctrlKey: true, target: target as unknown as EventTarget }),
      );
      expect(matched).toBeNull();
    }

    // Non-text inputs such as range sliders should not block global shortcuts
    const sliderMatch = findMatchingMenuShortcut(
      makeKeyEvent({
        key: "i",
        ctrlKey: true,
        target: { tagName: "INPUT", type: "range" } as unknown as EventTarget,
      }),
    );
    expect(sliderMatch?.actionId).toBe("content.inventory");
  });

  it("supports user shortcut customization with conflict rejection and reset to defaults", () => {
    const storage = createMemoryStorage();

    // Reject conflicting binding (Ctrl+B already used by menu.buildOpen)
    const conflict = saveCustomShortcutOverride("menu.camera", { key: "b", modifiers: ["ctrl"] }, storage);
    expect(conflict.ok).toBe(false);

    // Accept non-conflicting custom binding (Ctrl+Shift+K)
    const saved = saveCustomShortcutOverride("menu.camera", { key: "k", modifiers: ["ctrl", "shift"] }, storage);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const matched = findMatchingMenuShortcut(
        makeKeyEvent({ key: "K", ctrlKey: true, shiftKey: true }),
        saved.shortcuts,
      );
      expect(matched?.actionId).toBe("me.camera");
    }

    // Reset restores Ctrl+K
    resetCustomShortcutOverrides(storage);
    const restored = getEffectiveViewerShortcuts({});
    expect(restored.find((s) => s.id === "menu.camera")?.displayKeys).toBe("Ctrl+K");
  });
});
