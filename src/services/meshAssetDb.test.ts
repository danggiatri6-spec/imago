import { describe, expect, it } from "vitest";
import type { PlacedWorldObject } from "../viewer/social/favoritesAndSearch";
import {
  IDB_TEXTURE_PREFIX,
  offloadPlacedObjectTexturesToIndexedDb,
  hydratePlacedObjectTexturesFromIndexedDb,
} from "./meshAssetDb";

describe("placed object texture persistence", () => {
  it("offloads baked lightmaps and restores them from the local texture cache", async () => {
    const lightmapDataUrl = `data:image/png;base64,${"A".repeat(320)}`;
    const object = {
      instanceId: "placed-lightmap-test",
      favoriteId: "mesh-lightmap-test",
      name: "Baked mesh",
      objectKind: "sl-prim",
      accentHex: "#ffffff",
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
      linkpartMaterials: {
        BodyMesh: {
          bakedLightmapDataUrl: lightmapDataUrl,
          bakedLightmapIntensity: 0.85,
        },
      },
    } as unknown as PlacedWorldObject;

    const { strippedPlaced, pendingWrites } = offloadPlacedObjectTexturesToIndexedDb([object]);
    await pendingWrites;

    const reference = strippedPlaced[0]!.linkpartMaterials!.BodyMesh!.bakedLightmapDataUrl;
    expect(reference).toMatch(new RegExp(`^${IDB_TEXTURE_PREFIX}`));
    expect(reference).not.toBe(lightmapDataUrl);

    const hydrated = await hydratePlacedObjectTexturesFromIndexedDb(strippedPlaced);
    expect(hydrated[0]!.linkpartMaterials!.BodyMesh!.bakedLightmapDataUrl).toBe(lightmapDataUrl);
    expect(hydrated[0]!.linkpartMaterials!.BodyMesh!.bakedLightmapIntensity).toBe(0.85);
  });
});
