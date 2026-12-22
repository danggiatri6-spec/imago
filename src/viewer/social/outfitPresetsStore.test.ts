import { describe, expect, it } from "vitest";
import {
  deleteOutfitPreset,
  loadSavedOutfits,
  sanitizeOutfitPreset,
  saveOutfitPreset,
  validateOutfitCompatibility,
} from "./outfitPresetsStore";

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("outfitPresetsStore", () => {
  it("saves, loads, deduplicates, and deletes outfit presets", () => {
    const storage = createMemoryStorage();
    expect(loadSavedOutfits(storage)).toEqual([]);

    const saved = saveOutfitPreset(
      {
        id: "outfit-1",
        name: "Evening Look",
        vrmUrl: null,
        baseOutfitEquipped: true,
        outfitTheme: "street-ink",
        accessories: ["sunglasses", "sunglasses"],
        makehumanIds: ["mh-jacket-1"],
      },
      storage,
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].accessories).toEqual(["sunglasses"]);

    const loaded = loadSavedOutfits(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe("Evening Look");

    const remaining = deleteOutfitPreset("outfit-1", storage);
    expect(remaining).toEqual([]);
  });

  it("ignores corrupted storage payloads and invalid entries without crashing", () => {
    const storage = createMemoryStorage();
    storage.setItem("imago_saved_outfits_v1", "{bad-json");
    expect(loadSavedOutfits(storage)).toEqual([]);

    storage.setItem(
      "imago_saved_outfits_v1",
      JSON.stringify([
        null,
        { id: "", name: "Invalid" },
        { id: "ok-1", name: "Valid", outfitTheme: "unknown-theme", baseOutfitEquipped: true, accessories: [123], makehumanIds: ["mh-1"] },
      ]),
    );
    const loaded = loadSavedOutfits(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].outfitTheme).toBe("original");
    expect(loaded[0].accessories).toEqual([]);
    expect(sanitizeOutfitPreset("not-an-object")).toBeNull();
  });

  it("checks VRM and MakeHuman outfit compatibility", () => {
    const preset = sanitizeOutfitPreset({
      id: "o-1",
      name: "Mixed",
      vrmUrl: "https://example.com/a.vrm",
      baseOutfitEquipped: false,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: ["mh-shirt-1"],
    })!;

    const report = validateOutfitCompatibility(preset, "https://example.com/b.vrm");
    expect(report.compatible).toBe(false);
    expect(report.warnings).toHaveLength(2);
  });
  it("persists bounded per-outfit platform accessory transforms", () => {
    const preset = sanitizeOutfitPreset({
      id: "outfit-transform",
      name: "Accessory Fit",
      baseOutfitEquipped: true,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      platformAccessoryTransforms: {
        "accessory-1": { position: [4, -3, 0.25], rotation: [0.1, 0.2, 8], scale: 9 },
      },
    })!;
    expect(preset.platformAccessoryTransforms?.["accessory-1"]).toEqual({
      position: [2, -2, 0.25],
      rotation: [0.1, 0.2, 2],
      scale: 5,
    });
  });

  it("preserves stable Rigged Clothing catalog IDs in saved outfits", () => {
    const storage = createMemoryStorage();
    const saved = saveOutfitPreset({
      name: "Bento Outfit",
      vrmUrl: null,
      baseOutfitEquipped: true,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      riggedWearableAssetIds: ["cloth-1", "cloth-1", "cloth-2"],
    }, storage);
    expect(saved[0].riggedWearableAssetIds).toEqual(["cloth-1", "cloth-2"]);
    expect(loadSavedOutfits(storage)[0].riggedWearableAssetIds).toEqual(["cloth-1", "cloth-2"]);
  });

  it("persists and deduplicates published platform accessory IDs", () => {
    const storage = createMemoryStorage();
    const saved = saveOutfitPreset({
      name: "Accessory Look",
      vrmUrl: null,
      baseOutfitEquipped: true,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      platformAccessoryAssetIds: ["earring-1", "watch-2", "earring-1"],
    }, storage);
    expect(saved[0].platformAccessoryAssetIds).toEqual(["earring-1", "watch-2"]);
    expect(loadSavedOutfits(storage)[0].platformAccessoryAssetIds).toEqual(["earring-1", "watch-2"]);
    const sanitized = sanitizeOutfitPreset({
      ...saved[0],
      platformAccessoryAssetIds: ["hat-1", "hat-1", 17],
    });
    expect(sanitized?.platformAccessoryAssetIds).toEqual(["hat-1"]);
  });


  it("keeps a bounded JPEG screenshot thumbnail with the saved outfit", () => {
    const storage = createMemoryStorage();
    const thumbnailDataUrl = "data:image/jpeg;base64," + "a".repeat(64);
    const saved = saveOutfitPreset({
      name: "Preview Look",
      vrmUrl: null,
      baseOutfitEquipped: false,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      thumbnailDataUrl,
    }, storage);
    expect(saved[0].thumbnailDataUrl).toBe(thumbnailDataUrl);
    const corrupted = sanitizeOutfitPreset({ ...saved[0], thumbnailDataUrl: "data:image/png;base64,not-a-jpeg" });
    expect(corrupted?.thumbnailDataUrl).toBeUndefined();
  });


  it("persists and safely restores SL Shape parameters with an outfit", () => {
    const storage = createMemoryStorage();
    const saved = saveOutfitPreset({
      name: "Shape Look",
      vrmUrl: null,
      baseOutfitEquipped: true,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      shapeParams: { height: 74, headSize: 58 } as never,
    }, storage);
    expect(loadSavedOutfits(storage)[0].shapeParams?.height).toBe(74);
    const sanitized = sanitizeOutfitPreset({
      ...saved[0],
      shapeParams: { height: 180, headSize: -5, sex: "male", invalid: "bad" },
    });
    expect(sanitized?.shapeParams?.height).toBe(100);
    expect(sanitized?.shapeParams?.headSize).toBe(0);
    expect(sanitized?.shapeParams?.sex).toBe("male");
    expect((sanitized?.shapeParams as unknown as Record<string, unknown>)?.invalid).toBeUndefined();
  });

  it("persists stable SL Skin texture catalog IDs without embedding image data", () => {
    const storage = createMemoryStorage();
    const saved = saveOutfitPreset({
      name: "Cross-device Skin", vrmUrl: null, baseOutfitEquipped: true, outfitTheme: "original", accessories: [], makehumanIds: [],
      skinTextureAssetIds: { head: "texture-head-01", upper: "texture-upper-02", lower: "texture-lower-03" },
    }, storage);
    expect(loadSavedOutfits(storage)[0].skinTextureAssetIds).toEqual({
      head: "texture-head-01", upper: "texture-upper-02", lower: "texture-lower-03",
    });
    const sanitized = sanitizeOutfitPreset({
      ...saved[0],
      skinTextureAssetIds: { head: "  head-id  ", upper: "", lower: 42, extra: "ignored" },
    });
    expect(sanitized?.skinTextureAssetIds).toEqual({ head: "head-id" });
    expect(JSON.stringify(sanitized)).not.toContain("data:image");
  });

  it("persists and clamps compact SL Skin parameters without embedding texture maps", () => {
    const storage = createMemoryStorage();
    const saved = saveOutfitPreset({
      name: "Skin Look", vrmUrl: null, baseOutfitEquipped: true, outfitTheme: "original", accessories: [], makehumanIds: [],
      skinParams: { pigment: 68, lipPinkness: 84 },
    }, storage);
    expect(loadSavedOutfits(storage)[0].skinParams).toEqual({ pigment: 68, lipPinkness: 84 });
    const sanitized = sanitizeOutfitPreset({ ...saved[0], skinParams: { pigment: 140, skinMetallic: -4, unknown: "bad" } });
    expect(sanitized?.skinParams).toEqual({ pigment: 100, skinMetallic: 0 });
    expect(JSON.stringify(sanitized)).not.toContain("data:image");
  });

  it("round-trips a native LLWearable Skin snapshot with stable texture references", () => {
    const storage = createMemoryStorage();
    const snapshot = {
      name: "Bento Skin",
      description: "Native SL wearable",
      parameters: { 100: 0.25, 205: 1 },
      textures: {
        head: "11111111-1111-4111-8111-111111111111",
        upper: "22222222-2222-4222-8222-222222222222",
      },
    };
    const saved = saveOutfitPreset({
      name: "Native Skin Outfit", vrmUrl: null, baseOutfitEquipped: true, outfitTheme: "original", accessories: [], makehumanIds: [],
      skinWearableSnapshot: snapshot,
      skinTextureAssetIds: { head: "texture-head", upper: "texture-upper" },
    }, storage);
    const restored = loadSavedOutfits(storage)[0];
    expect(restored.skinWearableSnapshot).toEqual(snapshot);
    expect(restored.skinTextureAssetIds).toEqual({ head: "texture-head", upper: "texture-upper" });
    const sanitized = sanitizeOutfitPreset({
      ...saved[0],
      skinWearableSnapshot: { ...snapshot, parameters: { 100: 1.5, 101: -0.1, bad: 0.5 }, textures: { head: "not-a-uuid", lower: "33333333-3333-4333-8333-333333333333" } },
    });
    expect(sanitized?.skinWearableSnapshot?.parameters).toEqual({});
    expect(sanitized?.skinWearableSnapshot?.textures).toEqual({ lower: "33333333-3333-4333-8333-333333333333" });
  });
  it("persists bounded per-zone Skin UV overlay layers in outfits", () => {
    const storage = createMemoryStorage();
    const layers = {
      head: [{ assetId: "lipstick-a", url: "data:image/png;base64,AAAA", opacity: 0.65, blendMode: "multiply" as const, feature: "lips" as const, uvRect: { x: 0, y: 0, width: 0.25, height: 0.25 } }],
      upper: [{ assetId: "freckles-b", url: "https://cdn.example.com/freckles.webp", opacity: 2, blendMode: "invalid" as "source-over" }],
      lower: [{ assetId: "local-uv-indexeddb-01", opacity: 0.8, blendMode: "screen" as const }, { assetId: "cloud-uv-11111111-1111-4111-8111-111111111111", opacity: 0.5 }],
    };
    const saved = saveOutfitPreset({
      name: "Makeup Look", vrmUrl: null, baseOutfitEquipped: true, outfitTheme: "original", accessories: [], makehumanIds: [],
      skinUvOverlays: layers,
    }, storage);
    const restored = loadSavedOutfits(storage)[0];
    expect(restored.skinUvOverlays?.head?.[0]).toEqual(layers.head[0]);
    expect(restored.skinUvOverlays?.head?.[0].feature).toBe("lips");
    expect(restored.skinUvOverlays?.head?.[0].uvRect).toEqual({ x: 0, y: 0, width: 0.25, height: 0.25 });
    expect(restored.skinUvOverlays?.upper?.[0].opacity).toBe(1);
    expect(restored.skinUvOverlays?.upper?.[0].blendMode).toBe("source-over");
    expect(restored.skinUvOverlays?.lower?.[0]).toEqual({ assetId: "local-uv-indexeddb-01", opacity: 0.8, blendMode: "screen" });
    expect(restored.skinUvOverlays?.lower?.[1]).toEqual({ assetId: "cloud-uv-11111111-1111-4111-8111-111111111111", opacity: 0.5, blendMode: "source-over" });
    const sanitized = sanitizeOutfitPreset({ ...saved[0], skinUvOverlays: { head: [{ assetId: "bad", url: "javascript:alert(1)" }] } });
    expect(sanitized?.skinUvOverlays).toEqual({});
  });

});