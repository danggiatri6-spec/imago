import { describe, expect, it } from "vitest";
import {
  ACTION_WHEEL_ROOT,
  ACTION_WHEEL_SUBMENUS,
  createInitialMobileMenuTreeState,
  expandQuickToMain,
  getActionWheelItemLabel,
  getActiveActionWheelItems,
  getMainMenuTabLabel,
  getQuickMenuTabLabel,
  MAIN_MENU_TABS,
  openActionRadial,
  QUICK_MENU_TABS,
  resolveQuickTabExpandTarget,
  toggleQuickMenu,
} from "./vrchatMobileMenuTree";

describe("InRealm mobile 3-tier menu tree", () => {
  it("defines 6 Quick Menu tabs (including Build), 11 Main Menu tabs, and 6 Action Radial root sectors", () => {
    expect(QUICK_MENU_TABS.map((t) => t.id)).toEqual([
      "world",
      "avatar",
      "social",
      "inventory",
      "build",
      "settings",
    ]);
    expect(MAIN_MENU_TABS.map((t) => t.id)).toEqual([
      "world-directory",
      "landmarks",
      "my-worlds",
      "avatar-studio",
      "wardrobe",
      "friends",
      "groups",
      "marketplace",
      "inventory",
      "events",
      "account",
    ]);
    expect(ACTION_WHEEL_ROOT.map((s) => s.id)).toEqual([
      "expressions",
      "furniture",
      "mirror",
      "camera",
      "social",
      "options",
    ]);
  });

  it("opens Quick Menu on World tab by default and toggles closed on second tap", () => {
    let state = createInitialMobileMenuTreeState();
    state = toggleQuickMenu({ ...state, quickTab: "build" });
    expect(state.layer).toBe("quick-menu");
    expect(state.quickTab).toBe("world");

    state = toggleQuickMenu(state);
    expect(state.layer).toBe("closed");
  });

  it("maps Quick Menu tabs cleanly to their InRealm Main Menu expansion targets", () => {
    expect(resolveQuickTabExpandTarget("world")).toBe("world-directory");
    expect(resolveQuickTabExpandTarget("avatar")).toBe("avatar-studio");
    expect(resolveQuickTabExpandTarget("social")).toBe("friends");
    expect(resolveQuickTabExpandTarget("inventory")).toBe("inventory");
    expect(resolveQuickTabExpandTarget("build")).toBe("my-worlds");
    expect(resolveQuickTabExpandTarget("settings")).toBe("account");

    const expanded = expandQuickToMain({
      ...createInitialMobileMenuTreeState(),
      layer: "quick-menu",
      quickTab: "build",
    });
    expect(expanded.layer).toBe("main-menu");
    expect(expanded.mainTab).toBe("my-worlds");
  });

  it("preserves remembered Action Radial submenu across close and reopen", () => {
    let state = createInitialMobileMenuTreeState();
    state = { ...openActionRadial(state), actionSubmenu: "furniture" };
    expect(getActiveActionWheelItems(state.actionSubmenu)).toBe(ACTION_WHEEL_SUBMENUS.furniture);

    state = openActionRadial(state);
    expect(state.layer).toBe("closed");
    expect(state.actionSubmenu).toBe("furniture");

    state = openActionRadial(state);
    expect(state.layer).toBe("action-radial");
    expect(state.actionSubmenu).toBe("furniture");
  });

  it("provides clean English and Chinese labels for every mobile Quick Menu, Main Menu, and Action Wheel item", () => {
    const hasCjk = (s: string) => /[\u4e00-\u9fff]/.test(s);

    for (const tab of QUICK_MENU_TABS) {
      expect(getQuickMenuTabLabel(tab, true)).toBe(tab.label);
      expect(hasCjk(getQuickMenuTabLabel(tab, true))).toBe(false);
      expect(hasCjk(getQuickMenuTabLabel(tab, false))).toBe(true);
    }

    for (const tab of MAIN_MENU_TABS) {
      expect(getMainMenuTabLabel(tab, true)).toBe(tab.englishLabel);
      expect(hasCjk(getMainMenuTabLabel(tab, true))).toBe(false);
      expect(hasCjk(getMainMenuTabLabel(tab, false))).toBe(true);
    }

    for (const item of ACTION_WHEEL_ROOT) {
      expect(hasCjk(getActionWheelItemLabel(item, true))).toBe(false);
      expect(hasCjk(getActionWheelItemLabel(item, false))).toBe(true);
    }

    for (const items of Object.values(ACTION_WHEEL_SUBMENUS)) {
      for (const item of items) {
        expect(hasCjk(getActionWheelItemLabel(item, true))).toBe(false);
        expect(hasCjk(getActionWheelItemLabel(item, false))).toBe(true);
      }
    }
  });
});
