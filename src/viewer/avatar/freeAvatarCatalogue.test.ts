import { describe, expect, it } from "vitest";
import { AVATAR_ACCESSORIES, FREE_VRM_AVATARS, OUTFIT_THEMES } from "./freeAvatarCatalogue";

describe("default avatar catalogue", () => {
  it("ships only the two approved base avatars", () => {
    expect(FREE_VRM_AVATARS.map((avatar) => avatar.id)).toEqual([
      "base-female-avatar",
      "base-male-avatar",
    ]);
    expect(FREE_VRM_AVATARS.map((avatar) => avatar.name)).toEqual([
      "Base Female Avatar",
      "Base Male Avatar",
    ]);
  });

  it("does not seed sample clothing, accessories, or outfit themes", () => {
    expect(AVATAR_ACCESSORIES).toEqual([]);
    expect(OUTFIT_THEMES.map((theme) => theme.id)).toEqual(["original"]);
  });
});
