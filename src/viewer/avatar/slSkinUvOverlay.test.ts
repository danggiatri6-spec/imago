import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ensureSlSkinUv1Attribute, moveSlSkinUvOverlayLayer, normalizeSlSkinUvOverlayLayers, partitionSlSkinUvOverlayLayers, SL_SKIN_UV1_ATLAS_SIZE, SL_SKIN_UV1_FEATURE_REGIONS } from "./slSkinUvOverlay";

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
  it("normalizes high-resolution feature tiles into the standard UV1 atlas", () => {
    const layers = normalizeSlSkinUvOverlayLayers([
      { assetId: "lip-detail", url: "/lip.png", feature: "lips" },
      { assetId: "liner-detail", url: "/liner.png", uvRect: { x: 0.25, y: 0, width: 0.25, height: 0.25 } },
      { assetId: "invalid-region", url: "/bad.png", uvRect: { x: 0.9, y: 0.9, width: 0.2, height: 0.2 } },
    ]);
    expect(SL_SKIN_UV1_ATLAS_SIZE).toBe(4096);
    expect(SL_SKIN_UV1_FEATURE_REGIONS.lips).toEqual({ x: 0, y: 0, width: 0.25, height: 0.25 });
    expect(layers[0]?.feature).toBe("lips");
    expect(layers[1]?.uvRect).toEqual({ x: 0.25, y: 0, width: 0.25, height: 0.25 });
    expect(layers[2]?.uvRect).toBeUndefined();
  });

  it("keeps full-atlas layers available separately from feature-only UV1 layers", () => {
    const partition = partitionSlSkinUvOverlayLayers([
      { assetId: "base-detail", url: "/base.png" },
      { assetId: "lips", url: "/lips.png", feature: "lips" },
      { assetId: "custom-rect", url: "/custom.png", uvRect: { x: 0.5, y: 0.5, width: 0.25, height: 0.25 } },
    ]);
    expect(partition.fullAtlasLayers.map((layer) => layer.assetId)).toEqual(["base-detail"]);
    expect(partition.featureLayers.map((layer) => layer.assetId)).toEqual(["lips", "custom-rect"]);
  });

  it("creates an independent UV1 attribute from UV0 without mutating UV0", () => {
    const geometry = new THREE.BufferGeometry();
    const uv0 = new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2);
    geometry.setAttribute("uv", uv0);
    expect(ensureSlSkinUv1Attribute(geometry)).toBe(true);
    const uv1 = geometry.getAttribute("imagoUv1");
    expect(uv1).not.toBe(uv0);
    expect(Array.from(uv1.array)).toEqual(Array.from(uv0.array));
    expect(geometry.getAttribute("uv")).toBe(uv0);
  });

  it("prefers authored UV1 data and preserves it", () => {
    const geometry = new THREE.BufferGeometry();
    const uv0 = new THREE.Float32BufferAttribute([0, 0, 1, 1], 2);
    const authoredUv1 = new THREE.Float32BufferAttribute([0.25, 0.25, 0.75, 0.75], 2);
    geometry.setAttribute("uv", uv0);
    geometry.setAttribute("uv1", authoredUv1);
    expect(ensureSlSkinUv1Attribute(geometry)).toBe(true);
    expect(Array.from(geometry.getAttribute("imagoUv1").array)).toEqual(Array.from(authoredUv1.array));
  });

  it("returns false when a geometry has no usable UV coordinates", () => {
    expect(ensureSlSkinUv1Attribute(new THREE.BufferGeometry())).toBe(false);
  });

  it("moves layers while preserving the relative order of untouched layers", () => {
    const layers = [{ assetId: "base" }, { assetId: "lipstick" }, { assetId: "liner" }];
    expect(moveSlSkinUvOverlayLayer(layers, "liner", -1).map((layer) => layer.assetId)).toEqual(["base", "liner", "lipstick"]);
    expect(moveSlSkinUvOverlayLayer(layers, "base", -1).map((layer) => layer.assetId)).toEqual(["base", "lipstick", "liner"]);
  });
});
