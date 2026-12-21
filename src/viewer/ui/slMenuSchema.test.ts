import { describe, expect, it } from "vitest";
import { getPieMoreSectors, getPieSectors, isPieSectorLocked } from "./slMenuSchema";

describe("context-aware SL pie menus", () => {
  it("keeps object inventory and export commands in the object More submenu", () => {
    const ids = getPieMoreSectors("object").map((item) => item.id);
    expect(ids).toContain("hud");
    expect(ids).toContain("takeCopy");
    expect(ids).toContain("returnObject");
    expect(ids).toContain("saveBackup");
    expect(ids).toContain("saveCollada");
    expect(ids).toContain("dumpXml");
    expect(ids).not.toContain("derender");
    expect(ids).not.toContain("eject");
  });

  it("provides avatar safety actions without object inventory operations", () => {
    const ids = getPieMoreSectors("avatar_other").map((item) => item.id);
    expect(ids).toContain("derender");
    expect(ids).toContain("blacklist");
    expect(ids).toContain("freeze");
    expect(ids).toContain("eject");
    expect(ids).not.toContain("hud");
    expect(ids).not.toContain("takeCopy");
  });

  it("provides attachment maintenance actions separately from the self avatar menu", () => {
    const attachmentIds = getPieSectors("attachment_self").map((item) => item.id);
    expect(attachmentIds).toContain("detach");
    expect(attachmentIds).toContain("edit");
    expect(attachmentIds).toContain("touch");
    expect(attachmentIds).toContain("appearance");
    expect(attachmentIds).toContain("resetSkeleton");
    expect(attachmentIds).toContain("textureRefresh");
    expect(getPieMoreSectors("attachment_self").map((item) => item.id)).toContain("editPbr");
    expect(getPieSectors("self").map((item) => item.id)).toContain("resetSkeleton");
    expect(getPieMoreSectors("self").map((item) => item.id)).toEqual([
      "hoverHeight",
      "editShape",
      "editSkin",
      "editClothing",
      "editAttachments",
    ]);
  });

  it("does not expose object take/export actions from terrain menus", () => {
    const ids = getPieMoreSectors("terrain").map((item) => item.id);
    expect(ids).toContain("aboutLand");
    expect(ids).not.toContain("hud");
    expect(ids).not.toContain("saveCollada");
  });
});


describe("land owner Pie Menu permissions", () => {
  it("allows a land owner to edit terrain without unlocking creator object actions", () => {
    const terrain = getPieSectors("terrain").find((item) => item.id === "terraform")!;
    const create = getPieSectors("terrain").find((item) => item.id === "build")!;
    expect(isPieSectorLocked(terrain, "player", true)).toBe(false);
    expect(isPieSectorLocked(create, "player", true)).toBe(true);
    expect(isPieSectorLocked(terrain, "player", false)).toBe(true);
    expect(isPieSectorLocked(create, "creator", false)).toBe(false);
  });
});


describe("avatar friendship Pie Menu action", () => {
  it("uses a dedicated friendship action instead of the sit action", () => {
    const avatarActions = getPieSectors("avatar_other").map((item) => item.id);
    expect(avatarActions).toContain("friend");
    expect(avatarActions).not.toContain("sit");
  });
});
