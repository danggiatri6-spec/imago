import { describe, expect, it } from "vitest";
import {
  buildInRealmScenePackManifest,
  buildSlurl,
  parseInRealmLocationParams,
  parseInRealmSceneRef,
  threeToSlPosition,
  threeToSlQuaternion,
  threeToSlScale,
} from "./inrealmPreviewBridge";

describe("inrealmPreviewBridge", () => {
  it("converts Three.js Y-up transforms to SL Z-up", () => {
    expect(threeToSlPosition([1, 2, 3])).toEqual([1, -3, 2]);
    expect(threeToSlScale([2, 3, 4])).toEqual([2, 4, 3]);
    expect(threeToSlQuaternion([0.1, 0.2, 0.3, 0.9])).toEqual([0.1, -0.3, 0.2, 0.9]);
  });

  it("enforces strict inrealm.cc URL whitelist", () => {
    expect(parseInRealmSceneRef("ocean-retreat")).toEqual({ slug: "ocean-retreat" });
    expect(parseInRealmSceneRef("https://inrealm.cc/s/expo-booth-1")).toEqual({ slug: "expo-booth-1" });
    expect(parseInRealmSceneRef("inrealm.cc/s/gallery")).toEqual({ slug: "gallery" });
    expect(parseInRealmSceneRef("https://evil.com/s/gallery")).toBeNull();
    expect(parseInRealmSceneRef("http://inrealm.cc/s/gallery")).toBeNull();
  });

  it("builds openable HTTPS location URL and scene-pack v1 manifest with spatial anchor", () => {
    expect(buildSlurl("InRealm Expo", [128.5, 96, 24.2])).toBe(
      "https://inrealm.cc/?region=InRealm+Expo&x=128.5&y=96.0&z=24.2",
    );
    expect(buildSlurl("ponlai", [124, 134, 28], "https://inrealm.cc", 1.57)).toBe(
      "https://inrealm.cc/?region=ponlai&x=124.0&y=134.0&z=28.0&yaw=1.570",
    );
    expect(parseInRealmLocationParams("?region=ponlai&x=124&y=134&z=28&yaw=1.57")).toEqual({
      region: "ponlai",
      x: 124,
      y: 134,
      z: 28,
      yaw: 1.57,
    });
    const manifest = buildInRealmScenePackManifest({
      spaceId: "space-1",
      slug: "expo-booth-1",
      title: "Expo Booth 1",
      placement: {
        regionName: "InRealm Expo",
        anchorPosition: [128.5, 96, 24.2],
        yawDegrees: 90,
        footprintMeters: [32, 32],
        allowRelativeFallback: false,
        previewEnabled: true,
      },
      models: [
        {
          id: "chair-1",
          name: "Chair",
          assetPath: "assets/models/chair.glb",
          position: [2, 1, -4],
        },
      ],
    });
    expect(manifest.format).toBe("inrealm-scene-pack");
    expect(manifest.placement.anchorPosition).toEqual([128.5, 96, 24.2]);
    expect(manifest.content.models[0].position).toEqual([2, 4, 1]);
  });
});
