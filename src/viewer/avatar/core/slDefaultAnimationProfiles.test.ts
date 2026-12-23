import { describe, expect, it } from "vitest";
import {
  resolveSlAvatarAnimationProfileId,
  resolveSlDefaultGesture,
  SL_DEFAULT_ANIMATION_PROFILES,
} from "./slDefaultAnimationProfiles";

describe("SL default avatar animation profiles", () => {
  it("uses the female and male base avatar identifiers to select a profile", () => {
    expect(resolveSlAvatarAnimationProfileId("ruth-max://maxine")).toBe("female");
    expect(resolveSlAvatarAnimationProfileId("ruth-max://maxwell")).toBe("male");
    expect(resolveSlAvatarAnimationProfileId(null)).toBe("male");
  });

  it("uses the same bundled SL animation assets for both profiles by default", () => {
    for (const profile of ["female", "male"] as const) {
      expect(resolveSlDefaultGesture(profile, "stand-1")).toBe("idle");
      expect(resolveSlDefaultGesture(profile, "walk")).toBe("walk");
      expect(resolveSlDefaultGesture(profile, "walk", true)).toBe("run");
      expect(resolveSlDefaultGesture(profile, "fly")).toBe("fly");
      expect(resolveSlDefaultGesture(profile, "hover")).toBe("hover");
      expect(resolveSlDefaultGesture(profile, "sit")).toBe("sit");
    }
    expect(SL_DEFAULT_ANIMATION_PROFILES.female).toEqual({});
    expect(SL_DEFAULT_ANIMATION_PROFILES.male).toEqual({});
  });

  it("keeps every default state mapped to a bundled SL gesture rather than a Gesture asset", () => {
    const states = [
      "stand-1", "stand-2", "stand-3", "stand-4", "stand", "walk", "fly",
      "fly-slow", "hover", "hover-up", "hover-down", "land", "soft-land",
      "sit", "sit-ground", "talk", "turn-left", "turn-right",
    ] as const;
    for (const state of states) {
      expect(resolveSlDefaultGesture("female", state)).not.toBe("");
      expect(resolveSlDefaultGesture("male", state)).not.toBe("");
    }
  });
});
