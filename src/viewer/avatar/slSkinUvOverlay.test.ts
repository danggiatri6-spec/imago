import { describe, expect, it } from "vitest";
import { normalizeSlSkinUvOverlayLayers } from "./slSkinUvOverlay";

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
});
