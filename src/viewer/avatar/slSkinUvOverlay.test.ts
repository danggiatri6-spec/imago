import { describe, expect, it } from "vitest";
import { moveSlSkinUvOverlayLayer, normalizeSlSkinUvOverlayLayers } from "./slSkinUvOverlay";

describe("SL Skin UV overlay layers", () => {
  it("keeps stable asset references and clamps opacity", () => {
    const layers = normalizeSlSkinUvOverlayLayers([
      { assetId: "  lipstick-01 ", url: "/assets/lipstick.png", opacity: 1.5 },
      { assetId: "eyeliner", url: "/assets/liner.png", opacity: -0.5, blendMode: "multiply" },
    ]);
    expect(layers).toEqual([
      { assetId: "lipstick-01", url: "/assets/lipstick.png", opacity: 1, blendMode: "source-over" },
      { assetId: "eyeliner", url: "/assets/liner.png", opacity: 0, blendMode: "multiply" },
    ]);
  });

  it("drops layers without both a stable asset ID and resolved URL", () => {
    expect(normalizeSlSkinUvOverlayLayers([
      { assetId: "", url: "/assets/a.png" },
      { assetId: "b", url: " " },
    ])).toEqual([]);
  });
  it("keeps local IndexedDB references when the object URL is not persisted", () => {
    expect(normalizeSlSkinUvOverlayLayers([
      { assetId: "local-uv-123", opacity: 0.4 },
      { assetId: "remote-asset", url: "" },
    ])).toEqual([{ assetId: "local-uv-123", opacity: 0.4, blendMode: "source-over" }]);
  });
  it("keeps authenticated cloud asset references without persisting signed URLs", () => {
    expect(normalizeSlSkinUvOverlayLayers([
      { assetId: "cloud-uv-11111111-1111-4111-8111-111111111111", opacity: 0.7 },
    ])).toEqual([
      { assetId: "cloud-uv-11111111-1111-4111-8111-111111111111", opacity: 0.7, blendMode: "source-over" },
    ]);
  });
  it("moves layers while preserving the relative order of untouched layers", () => {
    const layers = [{ assetId: "base" }, { assetId: "lipstick" }, { assetId: "liner" }];
    expect(moveSlSkinUvOverlayLayer(layers, "liner", -1).map((layer) => layer.assetId)).toEqual(["base", "liner", "lipstick"]);
    expect(moveSlSkinUvOverlayLayer(layers, "base", -1).map((layer) => layer.assetId)).toEqual(["base", "lipstick", "liner"]);
  });
});
