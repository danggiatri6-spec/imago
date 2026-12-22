import { describe, expect, it } from "vitest";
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
});
