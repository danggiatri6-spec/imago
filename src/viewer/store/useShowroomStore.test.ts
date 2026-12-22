import { describe, expect, it, vi } from "vitest";
import { showroomStore } from "./useShowroomStore";

describe("showroomStore PC viewer state controls", () => {
  it("toggles floating Mini-Map independently", () => {
    showroomStore.setMiniMapOpen(false);
    expect(showroomStore.getState().miniMapOpen).toBe(false);

    showroomStore.setMiniMapOpen(true);
    expect(showroomStore.getState().miniMapOpen).toBe(true);

    showroomStore.setMiniMapOpen(false);
    expect(showroomStore.getState().miniMapOpen).toBe(false);
  });

  it("tracks local derendered objects and restores them cleanly", () => {
    showroomStore.restoreDerenderedObjects();
    expect(showroomStore.getState().derenderedObjectIds).toEqual([]);

    showroomStore.derenderObject("obj-1");
    showroomStore.derenderObject("obj-1");
    showroomStore.derenderObject("obj-2");
    expect(showroomStore.getState().derenderedObjectIds).toEqual(["obj-1", "obj-2"]);

    showroomStore.restoreDerenderedObjects();
    expect(showroomStore.getState().derenderedObjectIds).toEqual([]);
  });

  it("increments textureRefreshNonce on local texture refresh", () => {
    const before = showroomStore.getState().textureRefreshNonce;
    showroomStore.triggerTextureRefresh();
    expect(showroomStore.getState().textureRefreshNonce).toBe(before + 1);
  });

  it("updates parcel permissions strictly when switching between player and creator roles", () => {
    showroomStore.setRole("player");
    expect(showroomStore.getState().permissions.allowCreateObjects).toBe(false);
    expect(showroomStore.getState().permissions.allowModifyObjects).toBe(false);

    showroomStore.setRole("creator");
    expect(showroomStore.getState().permissions.allowCreateObjects).toBe(true);
    expect(showroomStore.getState().permissions.allowModifyObjects).toBe(true);

    showroomStore.setRole("player");
  });

  it("toggles per-peer local voice and text mute states", () => {
    const voiceMuted = showroomStore.toggleMutePeerVoice("peer-mute-1");
    expect(voiceMuted).toBe(true);
    expect(showroomStore.getState().mutedVoicePeerIds).toContain("peer-mute-1");
    expect(showroomStore.toggleMutePeerVoice("peer-mute-1")).toBe(false);
    expect(showroomStore.getState().mutedVoicePeerIds).not.toContain("peer-mute-1");

    const textMuted = showroomStore.toggleMutePeerText("peer-mute-2");
    expect(textMuted).toBe(true);
    expect(showroomStore.getState().mutedTextPeerIds).toContain("peer-mute-2");
    expect(showroomStore.toggleMutePeerText("peer-mute-2")).toBe(false);
  });

  it("starts with every menu window closed and never auto-opens one on role changes", async () => {
    vi.resetModules();
    const { showroomStore: freshStore } = await import("./useShowroomStore");
    const initial = freshStore.getState();
    expect(initial.quickPrefsOpen).toBe(false);
    expect(initial.aboutLandOpen).toBe(false);
    expect(initial.statsBarOpen).toBe(false);
    expect(initial.nearbyChatOpen).toBe(false);
    expect(initial.miniMapOpen).toBe(false);
    expect(initial.pieMenu.open).toBe(false);
    expect(initial.activeDialog).toBeNull();
    expect(initial.activeCreatorHud).toBeNull();

    freshStore.setRole("creator");
    freshStore.setCreatorModeActive(true);
    const afterCreator = freshStore.getState();
    expect(afterCreator.quickPrefsOpen).toBe(false);
    expect(afterCreator.aboutLandOpen).toBe(false);
    expect(afterCreator.statsBarOpen).toBe(false);
    expect(afterCreator.nearbyChatOpen).toBe(false);
    expect(afterCreator.miniMapOpen).toBe(false);
    expect(afterCreator.pieMenu.open).toBe(false);
    expect(afterCreator.activeDialog).toBeNull();
    expect(afterCreator.activeCreatorHud).toBeNull();
  });
});
