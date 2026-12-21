import { describe, expect, it } from "vitest";
import {
  buildHeatLeaderboard,
  createDefaultFavorites,
  rankPlacesBySort,
  FAVORITE_CATEGORY_META,
  isHeatmapEnabledTier,
  isWorldMapAndSearchEligibleTier,
  searchPeople,
  searchPlaces,
  SL_PRIM_CATALOG,
  linkObjectsIntoRoot,
  unlinkAllParts,
  unlinkSinglePart,
  type PlacedWorldObject,
} from "./favoritesAndSearch";

describe("favorites and people/places search", () => {
  it("provides all 5 favorites categories in English", () => {
    expect(FAVORITE_CATEGORY_META.map((c) => c.label)).toEqual([
      "Body",
      "Clothing",
      "Objects",
      "Landmarks",
      "Textures",
    ]);
    const items = createDefaultFavorites();
    expect(items.some((i) => i.category === "body")).toBe(true);
    // Clothing remains a valid favorites category, but the bundled clothing catalogue is intentionally empty.
    // Imported/avatar-provided wearables can populate it later without restoring the removed MakeHuman assets.
    expect(items.some((i) => i.category === "object")).toBe(true);
    expect(items.some((i) => i.category === "landmark")).toBe(true);
    expect(items.some((i) => i.category === "texture")).toBe(true);
  });

  it("searches people by Chinese name, handle, role, or tags", () => {
    expect(searchPeople("爱丽丝").map((p) => p.id)).toContain("person-alicia");
    expect(searchPeople("@yuki_tailor").map((p) => p.id)).toContain("person-yuki");
    expect(searchPeople("摄影").map((p) => p.id)).toContain("person-kaito");
    expect(searchPeople("nonexistent-xyz")).toHaveLength(0);
  });

  it("includes town and residential in world map, heatmap, and world search while excluding room and private-land", () => {
    expect(isWorldMapAndSearchEligibleTier("town")).toBe(true);
    expect(isWorldMapAndSearchEligibleTier("residential")).toBe(true);
    expect(isWorldMapAndSearchEligibleTier("room")).toBe(false);
    expect(isWorldMapAndSearchEligibleTier("chatroom")).toBe(false);
    expect(isWorldMapAndSearchEligibleTier("private-land")).toBe(false);

    expect(isHeatmapEnabledTier("town")).toBe(true);
    expect(isHeatmapEnabledTier("residential")).toBe(true);
    expect(isHeatmapEnabledTier("room")).toBe(false);
    expect(isHeatmapEnabledTier("private-land")).toBe(false);

    expect(searchPlaces("城镇").map((p) => p.id)).toContain("place-harbor-town");
    expect(searchPlaces("住宅区").map((p) => p.id)).toContain("place-bay-residential");
    expect(searchPlaces("房间").map((p) => p.id)).not.toContain("place-personal-room");
    expect(searchPlaces("雪山").map((p) => p.id)).not.toContain("place-alpine-lodge");

    const withResidentialLandmark = searchPlaces("社区中心", undefined, [
      {
        id: "lm-res",
        category: "landmark",
        name: "海湾社区中心",
        subtitle: "住宅区公共活动点",
        spaceTier: "residential",
        x: 12,
        y: 4,
        z: -10,
      },
    ]);
    expect(withResidentialLandmark.some((p) => p.name === "海湾社区中心")).toBe(true);
  });

  it("ranks heat leaderboards separately for romantic, friendship, and local heat and supports popularity vs heat sort", () => {
    const romanticTop = buildHeatLeaderboard("romantic")[0]!;
    const friendshipTop = buildHeatLeaderboard("friendship")[0]!;
    const localTop = buildHeatLeaderboard("local")[0]!;
    expect(romanticTop.id).toBe("place-west-beach");
    expect(friendshipTop.id).toBe("place-harbor-town");
    expect(localTop.id).toBe("place-bay-residential");

    const eligible = buildHeatLeaderboard("romantic");
    const byPopularity = rankPlacesBySort(eligible, "popularity", "romantic");
    const byRomanticHeat = rankPlacesBySort(eligible, "heat", "romantic");
    expect(byPopularity[0]!.id).toBe("place-harbor-town");
    expect(byRomanticHeat[0]!.id).toBe("place-west-beach");
  });

  it("provides SL prim catalog and preserves world transforms when linking and unlinking parts", () => {
    expect(SL_PRIM_CATALOG.map((c) => c.shape)).toEqual([
      "box",
      "cylinder",
      "prism",
      "pyramid",
      "tetrahedron",
      "sphere",
      "hemi-sphere",
      "hemi-cylinder",
      "hemi-cone",
      "hemi-pyramid",
      "tube",
      "ring",
      "torus",
      "tree",
      "grass",
      "sculpt",
      "cone",
    ]);

    const root: PlacedWorldObject = {
      instanceId: "root-box",
      favoriteId: "sl-prim-box",
      name: "方块",
      objectKind: "sl-prim",
      slPrimShape: "box",
      slPrimParams: { pathCutBegin: 0.1 },
      accentHex: "#e2e8f0",
      x: 10,
      y: 2,
      z: 5,
      rotationY: 0,
    };
    const child: PlacedWorldObject = {
      instanceId: "child-sphere",
      favoriteId: "sl-prim-sphere",
      name: "圆球",
      objectKind: "sl-prim",
      slPrimShape: "sphere",
      slPrimParams: { hollow: 35, hollowShape: "square" },
      accentHex: "#7dd3fc",
      x: 13,
      y: 4,
      z: 5,
      rotationY: 0,
    };

    const linked = linkObjectsIntoRoot(root, [child]);
    expect(linked.linkedParts).toHaveLength(1);
    expect(linked.linkedParts![0]!.slPrimParams?.hollow).toBe(35);
    expect(linked.slPrimParams?.pathCutBegin).toBe(0.1);
    expect(linked.linkedParts![0]!.localX).toBeCloseTo(3, 2);
    expect(linked.linkedParts![0]!.localY).toBeCloseTo(2, 2);

    const singleUnlink = unlinkSinglePart(linked, linked.linkedParts![0]!.partId);
    expect(singleUnlink.updatedRoot.linkedParts).toBeUndefined();
    expect(singleUnlink.detachedObject?.x).toBeCloseTo(13, 2);
    expect(singleUnlink.detachedObject?.y).toBeCloseTo(4, 2);
    expect(singleUnlink.detachedObject?.slPrimParams?.hollow).toBe(35);

    const allUnlink = unlinkAllParts(linked);
    expect(allUnlink.updatedRoot.linkedParts).toBeUndefined();
    expect(allUnlink.detachedObjects).toHaveLength(1);
    expect(allUnlink.detachedObjects[0]!.slPrimShape).toBe("sphere");
    expect(allUnlink.detachedObjects[0]!.x).toBeCloseTo(13, 2);
  });
});
