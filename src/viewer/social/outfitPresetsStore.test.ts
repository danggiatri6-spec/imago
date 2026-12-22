import { describe, expect, it } from "vitest";
import {
  deleteOutfitPreset,
  isSafeOutfitPreviewUrl,
  loadSavedOutfits,
  makeOutfitPreviewDataUrl,
  sanitizeOutfitPreset,
  saveOutfitPreset,
  updateOutfitPresetPreview,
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

  it("saves, updates, clears and reloads outfit preview images", () => {
    const storage = createMemoryStorage();
    const preview = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==";
    saveOutfitPreset(
      {
        id: "outfit-preview",
        name: "Preview Look",
        vrmUrl: null,
        baseOutfitEquipped: true,
        outfitTheme: "garden-linen",
        accessories: [],
        makehumanIds: [],
        previewImageUrl: preview,
      },
      storage,
    );
    expect(loadSavedOutfits(storage)[0].previewImageUrl).toBe(preview);

    const updatedPreview = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
    expect(updateOutfitPresetPreview("outfit-preview", updatedPreview, storage)[0].previewImageUrl).toBe(updatedPreview);
    expect(loadSavedOutfits(storage)[0].previewImageUrl).toBe(updatedPreview);

    expect(updateOutfitPresetPreview("outfit-preview", null, storage)[0].previewImageUrl).toBeNull();
  });

  it("only accepts compact inline raster data URLs as previews", () => {
    const valid = "data:image/png;base64,iVBORw0KGgo=";
    expect(isSafeOutfitPreviewUrl(valid)).toBe(true);
    expect(isSafeOutfitPreviewUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeOutfitPreviewUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isSafeOutfitPreviewUrl("https://example.com/tracker.png")).toBe(false);
    expect(isSafeOutfitPreviewUrl(`data:image/jpeg;base64,${"A".repeat(250_000)}`)).toBe(false);

    expect(sanitizeOutfitPreset({
      id: "o-2",
      name: "Unsafe",
      previewImageUrl: "<svg onload=alert(1)>",
    })?.previewImageUrl).toBeNull();
    expect(makeOutfitPreviewDataUrl(null)).toBeNull();
  });

  it("keeps the outfit when localStorage quota rejects the preview image", () => {
    const map = new Map<string, string>();
    const storage: Pick<Storage, "getItem" | "setItem"> = {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => {
        if (value.includes("data:image/jpeg;base64,")) throw new Error("QuotaExceededError");
        map.set(key, value);
      },
    };
    const saved = saveOutfitPreset(
      {
        id: "outfit-quota",
        name: "Quota Look",
        vrmUrl: null,
        baseOutfitEquipped: true,
        outfitTheme: "original",
        accessories: ["sunglasses"],
        makehumanIds: [],
        previewImageUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==",
      },
      storage,
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe("Quota Look");
    expect(saved[0].accessories).toEqual(["sunglasses"]);
    expect(saved[0].previewImageUrl).toBeNull();
  });
});
