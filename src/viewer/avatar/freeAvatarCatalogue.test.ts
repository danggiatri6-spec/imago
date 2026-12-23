import { describe, expect, it } from "vitest";
import { AVATAR_ACCESSORIES, BASE_AVATAR_PRESETS, OUTFIT_THEMES } from "./freeAvatarCatalogue";

describe("default avatar catalogue", () => {
  it("ships only the two approved base avatars", () => {
    expect(BASE_AVATAR_PRESETS.map((avatar) => avatar.id)).toEqual([
      "base-female-avatar",
      "base-male-avatar",
    ]);
    expect(BASE_AVATAR_PRESETS.map((avatar) => avatar.name)).toEqual([
      "Base Female Avatar",
      "Base Male Avatar",
    ]);
  });

  it("does not seed sample clothing, accessories, or outfit themes", () => {
    expect(AVATAR_ACCESSORIES).toEqual([]);
    expect(OUTFIT_THEMES.map((theme) => theme.id)).toEqual(["original"]);
  });
});
