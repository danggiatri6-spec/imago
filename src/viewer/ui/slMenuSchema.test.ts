import { describe, expect, it } from "vitest";
import {
  getExplorerActionIds,
  getExplorerMenuTree,
  getExplorerPieSectors,
  getMenuItemDisabledReason,
  getMenuLabel,
  getPieMoreSectors,
  getPieSectorDisabledReason,
  getPieSectors,
  getPieSubmenuSectors,
  isMenuItemEnabled,
  isPieSectorLocked,
  SL_ACTION_REGISTRY,
  SL_TOP_MENU_TREE,
  UNIMPLEMENTED_PIE_ACTIONS,
  type PieTargetType,
  type SlMenuItemNode,
} from "./slMenuSchema";
import { getShortcutDisplayForAction } from "./viewerShortcuts";

const TARGETS: PieTargetType[] = ["self", "attachment_self", "avatar_other", "attachment_other", "object", "terrain", "mute_particle"];

function flattenMenuItems(nodes: readonly SlMenuItemNode[]): SlMenuItemNode[] {
  const result: SlMenuItemNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children?.length) {
      result.push(...flattenMenuItems(node.children));
    }
  }
  return result;
}

describe("Firestorm-compatible fixed eight-sector menus", () => {
  it("does not advertise SL XML import as complete while its viewer upload flow is disconnected", () => {
    expect(SL_ACTION_REGISTRY["build.upload.glb"].status).toBe("implemented");
    expect(SL_ACTION_REGISTRY["build.upload.slXml"].status).toBe("partial");
    expect(SL_ACTION_REGISTRY["build.upload.slXml"].implementation).toContain("explicit unsupported notice");
  });

  it("renders top-level menu labels in Chinese-English bilingual mode", () => {
    expect(getMenuLabel({ label: "Avatar 化身" }, "bi")).toBe("化身 / Avatar");
    expect(getMenuLabel({ label: "个人资料 Profile" }, "bi")).toBe("个人资料 / Profile");
    expect(getMenuLabel({ label: "Avatar 化身" }, "zh-CN")).toBe("化身");
    expect(getMenuLabel({ label: "Avatar 化身" }, "en")).toBe("Avatar");
  });

  it("keeps exactly eight 45-degree positions for every target menu", () => {
    for (const target of TARGETS) {
      expect(getPieSectors(target)).toHaveLength(8);
    }
  });

  it("toggles Sit Down and Stand Up without moving the sector", () => {
    const sitting = getPieSectors("self", { isSitting: true });
    const standing = getPieSectors("self", { isSitting: false });
    expect(standing[3]).toMatchObject({ id: "sitSelf", label: "Sit Down" });
    expect(sitting[3]).toMatchObject({ id: "standUp", label: "Stand Up" });
    expect(getPieSectors("attachment_self", { isSitting: true })[3].id).toBe("standUp");
  });

  it("makes attachment More reachable and retains the non-duplicate PBR/export tools", () => {
    const ids = getPieMoreSectors("attachment_self").map((item) => item.id);
    expect(ids).toContain("editPbr");
    expect(ids).toContain("saveAs");
    expect(ids).toContain("inventory");
    expect(getPieSectors("attachment_self").find((item) => item.id === "more")?.children).toBeDefined();
  });

  it("gives avatar and attachment targets their own social and inspection menus", () => {
    const avatar = getPieSectors("avatar_other").map((item) => item.id);
    expect(avatar).toContain("im");
    expect(avatar).toContain("pay");
    expect(avatar).toContain("mute");
    expect(avatar).toContain("goTo");
    expect(avatar).toContain("report");
    const attachment = getPieSectors("attachment_other").map((item) => item.id);
    expect(attachment).toContain("im");
    expect(getPieMoreSectors("attachment_other").map((item) => item.id)).toContain("inspect");
  });

  it("keeps avatar More free of repeated top-level actions and nests Derender / Display / Reset", () => {
    const top = new Set(getPieSectors("avatar_other").map((item) => item.id));
    const more = getPieMoreSectors("avatar_other");
    expect(more.some((item) => item.id !== "more" && top.has(item.id))).toBe(false);
    expect(more.map((item) => item.id)).toContain("derenderMenu");
    expect(more.map((item) => item.id)).toContain("more");
    expect(getPieSubmenuSectors("avatar_other", ["more", "more", "display"])).toHaveLength(8);
  });

  it("keeps object Take and More commands separate and exposes Delete / Return on the main wheel", () => {
    const top = getPieSectors("object").map((item) => item.id);
    expect(top).toHaveLength(8);
    expect(top).toContain("open");
    expect(top).toContain("takeMenu");
    expect(top).toContain("delete");
    expect(top).toContain("returnObject");
    expect(getPieSectors("object").find((s) => s.id === "returnObject")?.label).toBe("Return (to Owner)");
    expect(getPieSectors("object").find((s) => s.id === "delete")?.creatorOnly).toBe(true);
    expect(getPieSectors("object").find((s) => s.id === "returnObject")?.creatorOnly).toBe(true);
    const more = getPieMoreSectors("object").map((item) => item.id);
    expect(more).toContain("wear");
    expect(more).not.toContain("hud");
    expect(getPieSubmenuSectors("object", ["more", "more"]).map((item) => item.id)).toContain("derenderMenu");
  });

  it("matches the eight land commands and keeps particle muting as a separate target", () => {
    expect(getPieSectors("terrain").map((item) => item.id)).toEqual([
      "aboutLand", "build", "teleport", "sit", "muteParticle", "buyPass", "terraform", "buyLand",
    ]);
    expect(getPieSectors("mute_particle")[0].id).toBe("muteParticle");
  });

  it("grants land owners scoped Creator pie actions on their own land only", () => {
    const terrain = getPieSectors("terrain").find((item) => item.id === "terraform")!;
    const create = getPieSectors("terrain").find((item) => item.id === "build")!;
    expect(isPieSectorLocked(terrain, "player", true)).toBe(false);
    expect(isPieSectorLocked(create, "player", true)).toBe(false);
    expect(isPieSectorLocked(terrain, "player", false)).toBe(true);
    expect(isPieSectorLocked(create, "explorer", true)).toBe(true);
    expect(isPieSectorLocked(create, "creator", false)).toBe(false);
  });
});

describe("PC Top Menu Registry, Permissions & Unimplemented Pie Guards", () => {
  it("exposes Firestorm native top menus plus dedicated View and InRealm menus", () => {
    const topIds = SL_TOP_MENU_TREE.map((node) => node.id);
    expect(topIds).toEqual(["avatar", "comm", "world", "build", "content", "view", "inrealm", "help"]);
  });

  it("registers every menu item actionId in SL_ACTION_REGISTRY with complete metadata", () => {
    const leafItems = flattenMenuItems(SL_TOP_MENU_TREE).filter((node) => Boolean(node.actionId));
    expect(leafItems.length).toBeGreaterThan(25);
    for (const item of leafItems) {
      const entry = SL_ACTION_REGISTRY[item.actionId!];
      expect(entry).toBeDefined();
      expect(entry.actionId).toBe(item.actionId);
      expect(entry.menuPath.length).toBeGreaterThan(0);
      expect(entry.implementation.length).toBeGreaterThan(0);
      expect(entry.fallback.length).toBeGreaterThan(0);
    }
  });

  it("syncs every top menu shortcut label with the unified viewerShortcuts registry", () => {
    const itemsWithShortcuts = flattenMenuItems(SL_TOP_MENU_TREE).filter((node) => Boolean(node.shortcut));
    expect(itemsWithShortcuts.length).toBeGreaterThanOrEqual(14);
    for (const item of itemsWithShortcuts) {
      expect(item.actionId).toBeDefined();
      expect(item.shortcut).toBe(getShortcutDisplayForAction(item.actionId!));
    }
  });

  it("enforces Explorer vs Player vs Land Owner vs approved Creator permissions on top menu items", () => {
    const allItems = flattenMenuItems(SL_TOP_MENU_TREE);
    const buildOpen = allItems.find((item) => item.actionId === "build.open")!;
    const terrain = allItems.find((item) => item.actionId === "build.terrain")!;
    const inrealmPanel = allItems.find((item) => item.actionId === "world.env.inRealmPanel")!;
    const uploadExhibit = allItems.find((item) => item.actionId === "build.upload.exhibit")!;
    const inventory = allItems.find((item) => item.actionId === "content.inventory")!;

    expect(isMenuItemEnabled(buildOpen, "explorer", true)).toBe(false);
    expect(isMenuItemEnabled(buildOpen, "player", false)).toBe(false);
    expect(isMenuItemEnabled(buildOpen, "player", true)).toBe(true);
    expect(isMenuItemEnabled(buildOpen, "creator", false)).toBe(true);

    expect(isMenuItemEnabled(terrain, "player", false)).toBe(false);
    expect(isMenuItemEnabled(terrain, "player", true)).toBe(true);
    expect(isMenuItemEnabled(terrain, "creator", false)).toBe(true);

    expect(isMenuItemEnabled(inrealmPanel, "player", true)).toBe(true);
    expect(getMenuItemDisabledReason(inrealmPanel, "player", false)).toBe("Creator permission required");
    expect(isMenuItemEnabled(inrealmPanel, "creator", false)).toBe(true);

    // Global exhibit upload requires admin-approved Creator, never just land ownership.
    expect(isMenuItemEnabled(uploadExhibit, "player", true)).toBe(false);
    expect(isMenuItemEnabled(uploadExhibit, "creator", false)).toBe(true);

    expect(isMenuItemEnabled(inventory, "player", false)).toBe(true);
  });

  it("explicitly marks unimplemented Pie Menu actions as disabled with a reason", () => {
    const reportSector = getPieSubmenuSectors("object", ["more", "more"]).find((s) => s.id === "report")!;
    const touchSector = getPieSectors("object").find((s) => s.id === "touch")!;
    expect(UNIMPLEMENTED_PIE_ACTIONS.has("pay")).toBe(true);
    expect(UNIMPLEMENTED_PIE_ACTIONS.has("inviteGroup")).toBe(true);
    expect(UNIMPLEMENTED_PIE_ACTIONS.has("giveCard")).toBe(true);
    expect(UNIMPLEMENTED_PIE_ACTIONS.has("drop")).toBe(true);
    expect(UNIMPLEMENTED_PIE_ACTIONS.has("gestures")).toBe(true);
    expect(isPieSectorLocked(reportSector, "creator", true)).toBe(true);
    expect(getPieSectorDisabledReason(reportSector, "creator", true)).toBe("Not yet implemented");
    expect(isPieSectorLocked(touchSector, "player", false)).toBe(false);
  });
});

describe("Signed-out Explorer menu surface", () => {
  it("keeps only the browsing top-level menus", () => {
    expect(getExplorerMenuTree().map((node) => node.id)).toEqual(["avatar", "comm", "world", "view", "help"]);
  });

  it("removes creator, inventory and InRealm entries instead of locking them", () => {
    const items = flattenMenuItems(getExplorerMenuTree());
    const actionIds = items.map((item) => item.actionId).filter(Boolean);
    expect(actionIds).not.toContain("build.open");
    expect(actionIds).not.toContain("build.creatorMode");
    expect(actionIds).not.toContain("build.upload.exhibit");
    expect(actionIds).not.toContain("world.env.regionEditor");
    expect(actionIds).not.toContain("world.env.inRealmPanel");
    expect(actionIds).not.toContain("content.inventory");
    expect(actionIds).toContain("me.camera");
    expect(actionIds).toContain("world.map");
    expect(actionIds).toContain("help.shortcuts");
    expect(items.some((item) => item.creatorOnly)).toBe(false);
  });

  it("never ends a filtered menu with a dangling divider", () => {
    for (const top of getExplorerMenuTree()) {
      const children = top.children ?? [];
      expect(children[children.length - 1]?.dividerAfter).toBeFalsy();
    }
  });

  it("exposes the Explorer action id set used to gate shortcuts and the dock", () => {
    const ids = getExplorerActionIds();
    expect(ids.has("me.movement.fly")).toBe(true);
    expect(ids.has("build.tool.move")).toBe(false);
    expect(ids.has("adv.snapshot")).toBe(false);
  });

  it("blanks creator-only pie sectors while keeping eight slots", () => {
    const terrain = getExplorerPieSectors("terrain");
    expect(terrain).toHaveLength(8);
    expect(terrain.find((item) => item.id === "build")?.separator).toBe(true);
    expect(terrain.find((item) => item.id === "terraform")?.separator).toBe(true);
    expect(terrain.find((item) => item.id === "aboutLand")?.separator).toBeFalsy();
  });
});
