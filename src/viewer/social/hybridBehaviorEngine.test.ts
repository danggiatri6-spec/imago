import { describe, expect, it } from "vitest";
import {
  SpatialHeatmapEngine,
  applyBehaviorEvent,
  computeHybridCompatibility,
  createDefaultBehaviorProfile,
  rankRecommendedPlaces,
  summarizeBehaviorInsights,
} from "./hybridBehaviorEngine";

describe("hybridBehaviorEngine", () => {
  it("classifies behavior archetype and boosts tag weights from user events", () => {
    let profile = createDefaultBehaviorProfile();
    profile = applyBehaviorEvent(profile, { type: "capture_action", mode: "live" });
    profile = applyBehaviorEvent(profile, { type: "capture_action", mode: "photo" });
    expect(profile.archetype).toBe("摄影打卡");
    expect(profile.tagWeights["海滨摄影"]).toBeGreaterThan(1.5);
  });

  it("computes higher hybrid compatibility when semantic bio and behavior align", () => {
    let profile = createDefaultBehaviorProfile();
    profile = applyBehaviorEvent(profile, { type: "capture_action", mode: "live" });
    profile = applyBehaviorEvent(profile, {
      type: "social_interact",
      targetId: "p1",
      kind: "chat",
      text: "好喜欢海边日落拍照",
    });

    const highMatch = computeHybridCompatibility(profile, {
      userId: "ai-soda",
      displayName: "苏打 (Soda)",
      bio: "热爱海边拍照打卡与日落摄影构图",
    });
    const lowMatch = computeHybridCompatibility(profile, {
      userId: "other-99",
      displayName: "路人甲",
      bio: "只想安静挂机发呆",
    });

    expect(highMatch.score).toBeGreaterThan(lowMatch.score);
    expect(highMatch.icebreakerTip).toContain("破冰建议");
  });

  it("aggregates 4m×4m spatial heatmap zones with interaction weighting and time decay", () => {
    const heatmap = new SpatialHeatmapEngine(4, 60_000);
    const now = 1_000_000;
    heatmap.recordSample({ placeId: "plaza", x: 5, z: 5, interacting: true, ts: now - 1000 });
    heatmap.recordSample({ placeId: "plaza", x: 6, z: 6, interacting: true, ts: now - 500 });
    heatmap.recordSample({ placeId: "plaza", x: 40, z: 40, interacting: false, ts: now - 180_000 });

    const zones = heatmap.getHotZones("plaza", now);
    expect(zones.length).toBeGreaterThanOrEqual(1);
    expect(zones[0]!.gx).toBe(1);
    expect(zones[0]!.gz).toBe(1);
    expect(zones[0]!.intensity).toBe(1);
  });

  it("ranks recommended places higher for matching tags and penalizes quick bounces", () => {
    let profile = createDefaultBehaviorProfile();
    profile = applyBehaviorEvent(profile, { type: "land_edit", placeId: "studio" });
    profile = applyBehaviorEvent(profile, { type: "land_edit", placeId: "studio" });
    profile = applyBehaviorEvent(profile, { type: "place_visit", placeId: "boring-room", staySec: 5 });

    const ranked = rankRecommendedPlaces(profile, [
      { id: "boring-room", title: "普通房间", tags: ["海滨漫步"], onlineCount: 1 },
      { id: "build-sandbox", title: "创作者建造工坊", tags: ["建筑共创"], onlineCount: 4 },
    ]);

    expect(ranked[0]!.place.id).toBe("build-sandbox");
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it("summarizes shopping stores, categories, and favorite music genres", () => {
    let profile = createDefaultBehaviorProfile();
    profile = applyBehaviorEvent(profile, {
      type: "shop_action",
      storeName: "星光潮牌屋",
      category: "服饰穿搭",
      action: "purchase",
    });
    profile = applyBehaviorEvent(profile, {
      type: "shop_action",
      storeName: "海风家居店",
      category: "家居摆件",
      action: "view",
    });
    profile = applyBehaviorEvent(profile, {
      type: "music_listen",
      genre: "CityPop",
      durationSec: 120,
    });

    const summary = summarizeBehaviorInsights(profile);
    expect(summary.totalPurchases).toBe(1);
    expect(summary.topStores[0]!.name).toBe("星光潮牌屋");
    expect(summary.topCategories[0]!.name).toBe("服饰穿搭");
    expect(summary.topMusicGenres[0]!.name).toBe("CityPop");
  });
});
