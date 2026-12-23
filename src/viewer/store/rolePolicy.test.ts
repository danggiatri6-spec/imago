import { describe, expect, it } from "vitest";
import {
  canUseGlobalCreatorTools,
  canUseLandCreatorTools,
  getRoleBadgeLabel,
  isApprovedCreator,
  resolveViewerRole,
} from "./rolePolicy";
import { resolveParcelPermissions, showroomStore } from "./useShowroomStore";

describe("Explorer / Player / Creator role policy", () => {
  it("defaults unregistered visitors to Explorer and registered accounts to Player", () => {
    expect(resolveViewerRole({ isSignedIn: false, sessionRole: "creator" })).toBe("explorer");
    expect(resolveViewerRole({ isSignedIn: true, sessionRole: "player" })).toBe("player");
    expect(resolveViewerRole({ isSignedIn: true, sessionRole: "visitor" })).toBe("player");
    expect(resolveViewerRole({ isSignedIn: true, sessionRole: null })).toBe("player");
    expect(getRoleBadgeLabel("explorer")).toBe("EXPLORER");
    expect(getRoleBadgeLabel("player")).toBe("PLAYER");
  });

  it("only recognizes server-verified Creator/Admin promotion", () => {
    expect(resolveViewerRole({ isSignedIn: true, sessionRole: "creator" })).toBe("creator");
    expect(resolveViewerRole({ isSignedIn: true, sessionRole: "admin" })).toBe("admin");
    expect(isApprovedCreator("creator")).toBe(true);
    expect(isApprovedCreator("admin")).toBe(true);
    expect(isApprovedCreator("player")).toBe(false);
    expect(isApprovedCreator("explorer")).toBe(false);
    expect(canUseGlobalCreatorTools("player")).toBe(false);
  });

  it("grants scoped Creator permissions to a Player only on their own land", () => {
    expect(resolveParcelPermissions("explorer").allowCreateObjects).toBe(false);
    expect(resolveParcelPermissions("player").allowCreateObjects).toBe(false);
    expect(resolveParcelPermissions("player", true).allowCreateObjects).toBe(true);
    expect(resolveParcelPermissions("player", true).allowTerraform).toBe(true);
    expect(resolveParcelPermissions("player", true).allowEditEnvironment).toBe(true);
    expect(resolveParcelPermissions("creator").allowCreateObjects).toBe(true);

    expect(canUseLandCreatorTools({ role: "player", isSignedIn: true, isLandOwner: true })).toBe(true);
    expect(canUseLandCreatorTools({ role: "player", isSignedIn: true, isLandOwner: false })).toBe(false);
    expect(canUseLandCreatorTools({ role: "explorer", isSignedIn: false, isLandOwner: true })).toBe(false);
    expect(canUseGlobalCreatorTools("player")).toBe(false);
  });

  it("never lets store ownership flags create an approved Creator role", () => {
    showroomStore.setRole("player", true);
    expect(showroomStore.getState().role).toBe("player");
    expect(showroomStore.getState().permissions.allowCreateObjects).toBe(true);
    expect(isApprovedCreator(showroomStore.getState().role)).toBe(false);
    showroomStore.setRole("explorer", false);
    expect(showroomStore.getState().role).toBe("explorer");
    expect(showroomStore.getState().permissions.allowCreateObjects).toBe(false);
  });
});
