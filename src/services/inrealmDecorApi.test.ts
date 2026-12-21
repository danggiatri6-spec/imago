import { describe, expect, it } from "vitest";
import { groupSiblingInstances, type InRealmParcelInstance } from "./inrealmDecorApi";

describe("inrealmDecorApi", () => {
  it("groups same-item copies with 1-based labels and coordinates for the Edit dropdown", () => {
    const base: Omit<InRealmParcelInstance, "id" | "ownedItemId" | "itemName" | "position"> = {
      parcelUuid: "00000000-0000-4000-8000-000000000001",
      regionName: "InRealmExpo",
      ownerUserId: "u1",
      category: "foliage",
      assetId: "grass-1",
      assetUrl: "https://inrealm.cc/assets/grass.glb",
      allowCopy: true,
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
      revision: 1,
      siblingIndex: 1,
      siblingTotal: 2,
      createdAt: "2026-12-21T00:00:00Z",
      updatedAt: "2026-12-21T00:00:00Z",
    };
    const list: InRealmParcelInstance[] = [
      { ...base, id: "i1", ownedItemId: "item-grass", itemName: "Wild Grass", position: [128.5, 96, 24.2] },
      { ...base, id: "i2", ownedItemId: "item-lamp", itemName: "Floor Lamp", position: [130, 95, 24.2] },
      { ...base, id: "i3", ownedItemId: "item-grass", itemName: "Wild Grass", position: [129.2, 96.4, 24.2] },
    ];
    const options = groupSiblingInstances(list, "item-grass");
    expect(options).toHaveLength(2);
    expect(options[0].label).toBe("Wild Grass #1 (128.5, 96.0, 24.2)");
    expect(options[1].label).toBe("Wild Grass #2 (129.2, 96.4, 24.2)");
  });
});
