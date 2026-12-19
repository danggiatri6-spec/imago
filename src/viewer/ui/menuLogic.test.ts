import { describe, expect, it } from "vitest";
import { disabledReasonText, evaluateMenuItem, isTopMenuVisible, visibleMenuItems, type MenuContext } from "./menuLogic";
import { SL_TOP_MENU_TREE, type SlActionId, type SlMenuItemNode } from "./slMenuSchema";

function findItem(actionId: SlActionId): SlMenuItemNode {
  for (const top of SL_TOP_MENU_TREE) {
    for (const item of top.children ?? []) {
      if (item.actionId === actionId) return item;
    }
  }
  throw new Error(`menu item not found for ${actionId}`);
}

const player: MenuContext = { role: "player", allowCreate: false };
const creatorLocked: MenuContext = { role: "creator", allowCreate: false };
const creator: MenuContext = { role: "creator", allowCreate: true };

describe("Firestorm menu capability logic", () => {
  it("keeps exactly six bilingual SL top-level menus", () => {
    expect(SL_TOP_MENU_TREE.map((m) => m.label)).toEqual([
      "Avatar 化身",
      "Comm 通讯",
      "World 世界",
      "Build 建造",
      "Content 内容",
      "Help 帮助",
    ]);
  });

  it("never exposes outfits, other avatars, RLVa or extension menus again", () => {
    const serialized = JSON.stringify(SL_TOP_MENU_TREE);
    for (const banned of ["RLVa", "Advanced", "Developer", "My Outfit", "Worn", "Rig Driver"]) {
      expect(serialized).not.toContain(banned);
    }
  });

  it("hides the whole Build menu for Players and for Creators without build permission", () => {
    expect(isTopMenuVisible("build", player)).toBe(false);
    expect(isTopMenuVisible("build", creatorLocked)).toBe(false);
    expect(isTopMenuVisible("build", creator)).toBe(true);
    expect(isTopMenuVisible("content", player)).toBe(true);
  });

  it("hides creator-only rows instead of showing dead locked entries", () => {
    const build = findItem("build.open");
    const state = evaluateMenuItem(build, player);
    expect(state.visible).toBe(false);
    expect(state.enabled).toBe(false);
    expect(state.reason).toBe("creator_only");

    const lockedState = evaluateMenuItem(build, creatorLocked);
    expect(lockedState.visible).toBe(false);
    expect(lockedState.reason).toBe("build_permission");

    expect(evaluateMenuItem(build, creator)).toMatchObject({ visible: true, enabled: true });
  });

  it("keeps voice visible but disabled outside an experience room and explains why", () => {
    const voice = findItem("comm.voice");
    expect(evaluateMenuItem(voice, player)).toMatchObject({
      visible: true,
      enabled: false,
      reason: "requires_experience",
    });
    expect(evaluateMenuItem(voice, { ...player, inExperience: true })).toMatchObject({
      visible: true,
      enabled: true,
    });
    expect(disabledReasonText("requires_experience")).toContain("体验房间");
    expect(disabledReasonText("creator_only")).toContain("Creator role");
  });

  it("filters rows without disturbing the order of remaining rows", () => {
    const visible = visibleMenuItems(SL_TOP_MENU_TREE[0].children ?? [], player);
    expect(visible.map((i) => i.actionId)).toEqual([
      "me.profile",
      "me.appearance.shape",
      "me.camera",
      "me.preferences",
    ]);
  });
});
