import { beforeEach, describe, expect, it } from "vitest";
import { loadUserPreferences, saveUserPreferences } from "./userPreferencesStore";
import {
  IDB_TEXTURE_PREFIX,
  hydratePlacedObjectTexturesFromIndexedDb,
  offloadPlacedObjectTexturesToIndexedDb,
  sanitizeRestoredPlacedObjects,
} from "./meshAssetDb";

describe("userPreferencesStore", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
          removeItem: (key: string) => store.delete(key),
        },
      },
      configurable: true,
    });
  });

  it("preserves user settings across logout and re-login and isolates per user", () => {
    saveUserPreferences("usr-anna", {
      followPreset: "front",
      mirrorMode: "high",
      outfitTheme: "cyber-midnight",
      multiplayerEnabled: false,
    });
    saveUserPreferences("usr-bob", {
      followPreset: "side",
      mirrorMode: "off",
    });

    const anna = loadUserPreferences("usr-anna");
    const bob = loadUserPreferences("usr-bob");
    expect(anna?.followPreset).toBe("front");
    expect(anna?.mirrorMode).toBe("high");
    expect(anna?.outfitTheme).toBe("cyber-midnight");
    expect(anna?.multiplayerEnabled).toBe(false);
    expect(bob?.followPreset).toBe("side");
    expect(bob?.mirrorMode).toBe("off");
  });

  it("persists imported GLB assets and placed objects and strips stale blob URLs on restore", () => {
    saveUserPreferences("usr-anna", {
      importedGlbAssets: [
        {
          id: "glb-1",
          name: "Mountain Trail",
          fileName: "trail.glb",
          url: "blob:http://localhost/dead-id",
          sizeBytes: 1024,
          isBlobUrl: true,
          importedAtIso: "2026-12-12T00:00:00Z",
        },
      ],
      placedObjects: [
        {
          instanceId: "obj-glb-1",
          favoriteId: "glb-1",
          name: "Mountain Trail",
          objectKind: "custom-glb",
          accentHex: "#38bdf8",
          glbUrl: "blob:http://localhost/dead-id",
          glbFileName: "trail.glb",
          x: 0,
          y: 0,
          z: 0,
          rotationY: 0,
          walkable: true,
        },
      ],
    });

    const restored = loadUserPreferences("usr-anna");
    expect(restored?.importedGlbAssets).toHaveLength(1);
    expect(restored?.placedObjects).toHaveLength(1);
    const sanitized = sanitizeRestoredPlacedObjects(restored!.placedObjects!);
    expect(sanitized[0].glbUrl).toBeUndefined();
  });

  it("offloads large custom texture DataURLs to compact idb-tex references and restores them", async () => {
    const bigPngDataUrl = `data:image/png;base64,${"A".repeat(600)}`;
    const { strippedPlaced } = offloadPlacedObjectTexturesToIndexedDb([
      {
        instanceId: "obj-tex-1",
        favoriteId: "fav-1",
        name: "Textured Crate",
        objectKind: "sl-prim",
        accentHex: "#ffffff",
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        materialLayers: {
          baseLayer: "solid",
          emissivePattern: "none",
          repeat: 1,
          repeatU: 2,
          repeatV: 3,
          uvRotationDeg: 0,
          normalScale: 1,
          roughness: 0.5,
          metalness: 0.1,
          aoIntensity: 1,
          emissiveColor: "#000000",
          emissiveIntensity: 0,
          opacity: 1,
          customBaseDataUrl: bigPngDataUrl,
        },
        linkpartMaterials: {
          RoofMesh: {
            customNormalDataUrl: bigPngDataUrl,
          },
        },
      },
    ]);

    expect(strippedPlaced[0].materialLayers?.customBaseDataUrl?.startsWith(IDB_TEXTURE_PREFIX)).toBe(true);
    expect(strippedPlaced[0].linkpartMaterials?.RoofMesh?.customNormalDataUrl?.startsWith(IDB_TEXTURE_PREFIX)).toBe(true);

    const hydrated = await hydratePlacedObjectTexturesFromIndexedDb(strippedPlaced);
    expect(hydrated[0].materialLayers?.customBaseDataUrl).toBe(bigPngDataUrl);
    expect(hydrated[0].linkpartMaterials?.RoofMesh?.customNormalDataUrl).toBe(bigPngDataUrl);
  });

  it("persists and restores lastAvatarPosByWorld per world and spaceTier", () => {
    saveUserPreferences("usr-anna", {
      lastAvatarPosByWorld: {
        "demo-sandbox-1024:sandbox": {
          x: 42.5,
          y: 12.25,
          z: -18.75,
          updatedAtIso: "2026-12-13T00:00:00Z",
        },
      },
    });

    const restored = loadUserPreferences("usr-anna");
    expect(restored?.lastAvatarPosByWorld?.["demo-sandbox-1024:sandbox"]).toEqual({
      x: 42.5,
      y: 12.25,
      z: -18.75,
      updatedAtIso: "2026-12-13T00:00:00Z",
    });
  });
});
