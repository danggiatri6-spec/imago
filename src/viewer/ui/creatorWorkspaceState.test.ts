import { describe, expect, it } from "vitest";
import {
  canUndoDomain,
  createEmptyCreatorHistory,
  getWorkspaceTabAccess,
  markCreatorWorkspaceSaved,
  popCreatorRedo,
  popCreatorUndo,
  pushCreatorHistory,
  CORE_QUICK_PRIMS,
  resolveActiveWorkspaceTab,
  snapPrimPlacementPoint,
} from "./creatorWorkspaceState";

describe("creatorWorkspaceState", () => {
  it("enforces role and land-owner permissions per workspace tab", () => {
    const guest = {
      allowCreateObjects: false,
      allowModifyObjects: false,
      canEditLand: false,
      allowEditEnvironment: false,
    };
    expect(getWorkspaceTabAccess("object", guest).allowed).toBe(false);
    expect(getWorkspaceTabAccess("terrain", guest).allowed).toBe(false);
    expect(getWorkspaceTabAccess("environment", guest).allowed).toBe(false);
    expect(getWorkspaceTabAccess("import", guest).allowed).toBe(false);

    const landOwner = {
      allowCreateObjects: false,
      allowModifyObjects: false,
      canEditLand: true,
      allowEditEnvironment: false,
    };
    expect(getWorkspaceTabAccess("object", landOwner).allowed).toBe(false);
    expect(getWorkspaceTabAccess("terrain", landOwner).allowed).toBe(true);
    expect(getWorkspaceTabAccess("land", landOwner).allowed).toBe(true);
    expect(getWorkspaceTabAccess("environment", landOwner).allowed).toBe(false);
    expect(getWorkspaceTabAccess("export", landOwner).allowed).toBe(true);
  });

  it("shares undo/redo history cleanly across object, terrain, and environment domains", () => {
    let history = createEmptyCreatorHistory<{ id: string }, { sun: number }>();

    history = pushCreatorHistory(history, {
      domain: "object",
      label: "Object Move",
      timestamp: 1000,
      snapshot: [{ id: "obj-1" }],
    });
    history = pushCreatorHistory(history, {
      domain: "terrain",
      label: "Terrain Sculpt",
      timestamp: 2000,
      snapshot: new Float32Array([1, 2, 3]),
    });
    history = pushCreatorHistory(history, {
      domain: "environment",
      label: "Environment Update",
      timestamp: 3000,
      snapshot: { sun: 0.4 },
    });

    expect(history.undoStack).toHaveLength(3);
    expect(history.dirtyCount).toBe(3);

    // Undo environment
    const u1 = popCreatorUndo(history, () => ({
      domain: "environment",
      label: "Environment Update",
      timestamp: 3500,
      snapshot: { sun: 0.9 },
    }));
    expect(u1.entry?.domain).toBe("environment");
    expect(u1.nextState.undoStack).toHaveLength(2);
    expect(u1.nextState.redoStack).toHaveLength(1);

    // Undo terrain
    const u2 = popCreatorUndo(u1.nextState, () => ({
      domain: "terrain",
      label: "Terrain Sculpt",
      timestamp: 3600,
      snapshot: new Float32Array([4, 5, 6]),
    }));
    expect(u2.entry?.domain).toBe("terrain");
    expect(u2.nextState.undoStack).toHaveLength(1);
    expect(u2.nextState.redoStack).toHaveLength(2);

    // Redo terrain
    const r1 = popCreatorRedo(u2.nextState, () => ({
      domain: "terrain",
      label: "Terrain Sculpt",
      timestamp: 3700,
      snapshot: new Float32Array([1, 2, 3]),
    }));
    expect(r1.entry?.domain).toBe("terrain");
    expect(r1.nextState.undoStack).toHaveLength(2);
    expect(r1.nextState.redoStack).toHaveLength(1);

    // Mark saved clears dirty count
    const saved = markCreatorWorkspaceSaved(r1.nextState, 5000);
    expect(saved.dirtyCount).toBe(0);
    expect(saved.lastSavedAt).toBe(5000);
  });

  it("coalesces rapid environment slider updates within coalesceMs into one undo step", () => {
    let history = createEmptyCreatorHistory<string, { fog: number }>();
    history = pushCreatorHistory(history, {
      domain: "environment",
      label: "Environment Update",
      timestamp: 1000,
      snapshot: { fog: 0.1 },
    });
    history = pushCreatorHistory(history, {
      domain: "environment",
      label: "Environment Update",
      timestamp: 1200,
      snapshot: { fog: 0.3 },
    });
    history = pushCreatorHistory(history, {
      domain: "environment",
      label: "Environment Update",
      timestamp: 1500,
      snapshot: { fog: 0.6 },
    });

    expect(history.undoStack).toHaveLength(1);
    expect(history.undoStack[0].domain === "environment" && history.undoStack[0].snapshot.fog).toBe(0.1);
  });

  it("checks domain undo permissions and resolves active workspace tab", () => {
    expect(
      canUndoDomain("terrain", {
        allowCreateObjects: true,
        allowModifyObjects: true,
        canEditLand: false,
        allowEditEnvironment: true,
      }),
    ).toBe(false);

    expect(
      resolveActiveWorkspaceTab({
        buildFloaterOpen: false,
        landPanelOpen: true,
        landSelectMode: true,
        envPanelOpen: false,
        inRealmControlOpen: false,
        drawerTab: null,
      }),
    ).toBe("land");

    expect(
      resolveActiveWorkspaceTab({
        buildFloaterOpen: true,
        landPanelOpen: false,
        landSelectMode: false,
        envPanelOpen: false,
        inRealmControlOpen: false,
        drawerTab: "export",
      }),
    ).toBe("export");
  });

  it("exposes 6 core quick prims and snaps placement points cleanly", () => {
    expect(CORE_QUICK_PRIMS.map((p) => p.shape)).toEqual([
      "box",
      "cylinder",
      "sphere",
      "prism",
      "torus",
      "tube",
    ]);
    expect(snapPrimPlacementPoint({ x: 1.13, y: 2.345, z: -0.62 }, 0.25)).toEqual({
      x: 1.25,
      y: 2.35,
      z: -0.5,
    });
    expect(snapPrimPlacementPoint({ x: 0.1, y: -3, z: 0.1 }, 0)).toEqual({
      x: 0.1,
      y: -0.4,
      z: 0.1,
    });
  });
});
