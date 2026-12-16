import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MAKEHUMAN_CATALOGUE } from "./makehumanCatalogue";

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
});
