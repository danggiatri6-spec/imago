import { describe, expect, it } from "vitest";
import { getMenuLabel, getPieMoreSectors, getPieSectors, getPieSubmenuSectors, isPieSectorLocked, type PieTargetType } from "./slMenuSchema";

const TARGETS: PieTargetType[] = ["self", "attachment_self", "avatar_other", "attachment_other", "object", "terrain", "mute_particle"];

describe("Firestorm-compatible fixed eight-sector menus", () => {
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

  it("keeps object Take and More commands separate and supports Open / Wear / Buy", () => {
    const top = getPieSectors("object").map((item) => item.id);
    expect(top).toContain("open");
    expect(top).toContain("buy");
    expect(top).toContain("takeMenu");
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

  it("allows land owners to edit terrain without unlocking creator object actions", () => {
    const terrain = getPieSectors("terrain").find((item) => item.id === "terraform")!;
    const create = getPieSectors("terrain").find((item) => item.id === "build")!;
    expect(isPieSectorLocked(terrain, "player", true)).toBe(false);
    expect(isPieSectorLocked(create, "player", true)).toBe(true);
    expect(isPieSectorLocked(terrain, "player", false)).toBe(true);
    expect(isPieSectorLocked(create, "creator", false)).toBe(false);
  });
});
