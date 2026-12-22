import { describe, expect, it } from "vitest";
import {
  buildHeatLeaderboard,
  createDefaultFavorites,
  rankPlacesBySort,
  FAVORITE_CATEGORY_META,
  DIRECTORY_PEOPLE,
  DIRECTORY_PLACES,
  isHeatmapEnabledTier,
  isWorldMapAndSearchEligibleTier,
  searchPeople,
  searchPlaces,
  SL_PRIM_CATALOG,
  linkObjectsIntoRoot,
  unlinkAllParts,
  unlinkSinglePart,
  type PlacedWorldObject,
  type DirectoryPlace,
} from "./favoritesAndSearch";

describe("favorites and people/places search", () => {
  it("keeps only the two official Base avatar shapes in default favorites", () => {
    expect(FAVORITE_CATEGORY_META.map((c) => c.label)).toEqual(["身体", "服饰", "物体", "地标", "贴图"]);
    const items = createDefaultFavorites();
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.category === "body")).toBe(true);
    expect(items.map((item) => item.name).sort()).toEqual(["Base Female Avatar", "Base Male Avatar"]);
  });

  it("does not expose seeded people or places in the public directory", () => {
    expect(DIRECTORY_PEOPLE).toEqual([]);
    expect(DIRECTORY_PLACES).toEqual([]);
    expect(searchPeople("爱丽丝")).toEqual([]);
    expect(searchPeople("@yuki_tailor")).toEqual([]);
    expect(searchPlaces("城镇")).toEqual([]);
    expect(searchPlaces("住宅区")).toEqual([]);
  });

  it("filters supplied places by eligible tier without inventing directory entries", () => {
    expect(isWorldMapAndSearchEligibleTier("town")).toBe(true);
    expect(isWorldMapAndSearchEligibleTier("residential")).toBe(true);
    expect(isWorldMapAndSearchEligibleTier("room")).toBe(false);
    expect(isWorldMapAndSearchEligibleTier("chatroom")).toBe(false);
    expect(isWorldMapAndSearchEligibleTier("private-land")).toBe(false);
    expect(isHeatmapEnabledTier("town")).toBe(true);
    expect(isHeatmapEnabledTier("residential")).toBe(true);
    expect(isHeatmapEnabledTier("room")).toBe(false);
    expect(isHeatmapEnabledTier("private-land")).toBe(false);
    const places: DirectoryPlace[] = [
      { id: "town-test", name: "测试城镇", subtitle: "", spaceTier: "town", privacy: "Public", onlineCount: 0, x: 0, y: 0, z: 0, tags: [] },
      { id: "res-test", name: "测试住宅区", subtitle: "", spaceTier: "residential", privacy: "Public", onlineCount: 0, x: 0, y: 0, z: 0, tags: [] },
      { id: "room-test", name: "测试房间", subtitle: "", spaceTier: "room", privacy: "Public", onlineCount: 0, x: 0, y: 0, z: 0, tags: [] },
    ];
    expect(searchPlaces("城镇", places).map((p) => p.id)).toEqual(["town-test"]);
    expect(searchPlaces("住宅区", places).map((p) => p.id)).toEqual(["res-test"]);
    expect(searchPlaces("房间", places)).toEqual([]);
    const withResidentialLandmark = searchPlaces("社区中心", [], [
      { id: "lm-res", category: "landmark", name: "海湾社区中心", subtitle: "住宅区公共活动点", spaceTier: "residential", x: 12, y: 4, z: -10 },
    ]);
    expect(withResidentialLandmark.some((p) => p.name === "海湾社区中心")).toBe(true);
  });

  it("ranks real supplied places by heat and popularity without seeded place data", () => {
    const places = [
      { id: "place-a", name: "A", subtitle: "", spaceTier: "town" as const, privacy: "Public" as const, onlineCount: 20, romanticHeat: 70, friendshipHeat: 40, localHeat: 50, x: 0, y: 0, z: 0, tags: [] },
      { id: "place-b", name: "B", subtitle: "", spaceTier: "residential" as const, privacy: "Public" as const, onlineCount: 5, romanticHeat: 95, friendshipHeat: 90, localHeat: 80, x: 0, y: 0, z: 0, tags: [] },
    ];
    const romanticTop = buildHeatLeaderboard("romantic", places)[0]!;
    const friendshipTop = buildHeatLeaderboard("friendship", places)[0]!;
    expect(romanticTop.id).toBe("place-b");
    expect(friendshipTop.id).toBe("place-b");
    expect(buildHeatLeaderboard("local")).toEqual([]);
    const byPopularity = rankPlacesBySort(places, "popularity", "romantic");
    const byRomanticHeat = rankPlacesBySort(places, "heat", "romantic");
    expect(byPopularity[0]!.id).toBe("place-a");
    expect(byRomanticHeat[0]!.id).toBe("place-b");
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
