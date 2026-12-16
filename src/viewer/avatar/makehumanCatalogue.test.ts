import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MAKEHUMAN_CATALOGUE } from "./makehumanCatalogue";
import { createDefaultFavorites } from "../social/favoritesAndSearch";

describe("MakeHuman categorized assets", () => {
  it("stores bodies, skins, clothes, hair, and eyes in separate folders", () => {
    const root = path.resolve(process.cwd(), "public/avatars/makehuman");
    for (const dir of ["bodies", "skins", "clothes", "hair", "eyes"]) {
      expect(fs.existsSync(path.join(root, dir))).toBe(true);
    }
    for (const item of MAKEHUMAN_CATALOGUE) {
      if (item.objPath) {
        expect(item.objPath.startsWith(`${item.category}/`)).toBe(true);
        expect(fs.existsSync(path.join(root, item.objPath))).toBe(true);
      }
      if (item.mhmatPath) {
        expect(item.mhmatPath.startsWith(`${item.category}/`)).toBe(true);
      }
    }
  });

  it("registers MakeHuman bodies and skins/clothes/hair/eyes in default Inventory", () => {
    const favorites = createDefaultFavorites();
    const mhBodies = MAKEHUMAN_CATALOGUE.filter((m) => m.category === "bodies");
    const mhWearables = MAKEHUMAN_CATALOGUE.filter((m) => m.category !== "bodies");

    for (const body of mhBodies) {
      expect(
        favorites.some(
          (f) => f.category === "body" && f.makehumanId === body.id && f.bodyFolder === "makehuman",
        ),
      ).toBe(true);
    }
    expect(favorites.some((f) => f.category === "body" && f.bodyFolder === "vrm")).toBe(true);
    expect(favorites.some((f) => f.category === "body" && f.bodyFolder === "secondlife")).toBe(true);
    for (const item of mhWearables) {
      expect(
        favorites.some(
          (f) => f.category === "clothing" && f.kind === "makehuman" && f.makehumanId === item.id,
        ),
      ).toBe(true);
    }
  });
});
