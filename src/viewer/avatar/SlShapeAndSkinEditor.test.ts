import { describe, expect, it } from "vitest";
import { classifySlSkinVisualParameters, getSlSkinVisualParamDefinitions } from "./slSkinVisualParamRegistry";
import {
  DEFAULT_SL_SHAPE,
  SHAPE_TABS,
  SKIN_PARAM_TABS,
  computeSlAppearanceRigMetrics,
  computeSlSkinVisualStyle,
  getVisibleShapeSliders,
  parseFirestormShapeXml,
  normalizePlatformSlShapeAsset,
  applyNativeSlWearableSkin,
  mapSlSkinWearableParametersToEditorParams,
  getUnmappedSlSkinEditorParameterIds,
} from "./SlShapeAndSkinEditor";

describe("Firestorm Edit Shape & Edit Skin parity", () => {
  it("normalizes platform Shape presets and clamps untrusted values", () => {
    const normalized = normalizePlatformSlShapeAsset({
      format: "inrealm-sl-shape",
      version: 3,
      params: {
        height: 125,
        headSize: -20,
        shoulderWidth: 42.5,
        sex: "male",
        torsoLength: "not-a-number",
        unknownField: 99,
      },
    });
    expect(normalized.height).toBe(100);
    expect(normalized.headSize).toBe(0);
    expect(normalized.shoulderWidth).toBe(42.5);
    expect(normalized.sex).toBe("male");
    expect(normalized.torsoLength).toBe(DEFAULT_SL_SHAPE.torsoLength);
    expect((normalized as unknown as Record<string, unknown>).unknownField).toBeUndefined();
  });

  it("matches Firestorm's 9 Edit Shape accordion sections and gender-specific sliders", () => {
    expect(SHAPE_TABS.map((t) => t.id)).toEqual([
      "body",
      "head",
      "eyes",
      "ears",
      "nose",
      "mouth",
      "chin",
      "torso",
      "legs",
    ]);

    expect(getVisibleShapeSliders("eyes", "female").map((s) => s.key)).toContain("puffyEyelids");
    expect(getVisibleShapeSliders("eyes", "female").map((s) => s.key)).toContain("eyePop");
    expect(getVisibleShapeSliders("chin", "female").map((s) => s.key)).toEqual([
      "chinAngle",
      "jawShape",
      "chinDepth",
      "jawAngle",
      "jawJut",
      "jowls",
      "chinCleft",
      "upperChinCleft",
      "chinNeck",
    ]);

    const femaleTorso = getVisibleShapeSliders("torso", "female").map((s) => s.key);
    const maleTorso = getVisibleShapeSliders("torso", "male").map((s) => s.key);
    expect(femaleTorso).toContain("breastSize");
    expect(femaleTorso).not.toContain("pectorals");
    expect(maleTorso).toContain("pectorals");
    expect(maleTorso).not.toContain("breastSize");

    expect(getVisibleShapeSliders("legs", "male").map((s) => s.key)).toContain("malePackage");
    expect(getVisibleShapeSliders("legs", "female").map((s) => s.key)).not.toContain("malePackage");
  });

  it("matches Firestorm's 4 Edit Skin accordion sections and 26 visual params", () => {
    expect(SKIN_PARAM_TABS.map((t) => t.id)).toEqual(["color", "face", "makeup", "body"]);
    expect(SKIN_PARAM_TABS.map((t) => t.sliders.length)).toEqual([3, 5, 16, 2]);
    expect(SKIN_PARAM_TABS[1].sliders.map((s) => s.key)).toContain("wrinkles");
    expect(SKIN_PARAM_TABS[3].sliders.map((s) => s.key)).toEqual(["bodyDefinition", "bodyFreckles"]);
  });

  it("parses Firestorm exported XML shape parameters", () => {
    const xml = `<linden_genepool><archetype><param id="80" value="1.0"/><param id="33" value="0.72"/><param id="685" value="0.35"/></archetype></linden_genepool>`;
    expect(parseFirestormShapeXml(xml)).toEqual({
      sex: "male",
      height: 72,
      pectorals: 35,
    });
  });

  it("drives live 3D skin tint and rig metrics from Firestorm sliders", () => {
    const light = computeSlSkinVisualStyle({ pigment: 0, ruddiness: 0, rainbowColor: 0, rosyComplexion: 0 });
    const dark = computeSlSkinVisualStyle({ pigment: 90, ruddiness: 40, rainbowColor: 0, rosyComplexion: 80 });
    const rainbow = computeSlSkinVisualStyle({ pigment: 20, rainbowColor: 75 });
    expect(light.bodyColorHex).not.toBe(dark.bodyColorHex);
    expect(dark.headColorHex).not.toBe(dark.bodyColorHex);
    expect(rainbow.bodyColorHex).not.toBe(light.bodyColorHex);

    const bowLegged = computeSlAppearanceRigMetrics({ ...DEFAULT_SL_SHAPE, kneeAngle: 100, torsoMuscles: 95 });
    const knockKneed = computeSlAppearanceRigMetrics({ ...DEFAULT_SL_SHAPE, kneeAngle: 0, torsoMuscles: 10 });
    expect(bowLegged.kneeAngleZ).toBeGreaterThan(0);
    expect(knockKneed.kneeAngleZ).toBeLessThan(0);
    expect(bowLegged.armThickness).toBeGreaterThan(knockKneed.armThickness);
  });
  it("applies native SL wearable texture UUIDs to Bento skin slots and retains source parameters", () => {
    const wearable = {
      name: "Native SL Skin",
      description: "Imported wearable",
      parameters: { 100: 0.5, 101: 0.75 },
      textures: { head: "11111111-1111-4111-8111-111111111111", upper: "22222222-2222-4222-8222-222222222222" },
    };
    const applied = applyNativeSlWearableSkin(wearable, {
      head: "data:image/webp;base64,aGVhZA==",
      upper: "data:image/webp;base64,dXBwZXI=",
    }, { head: "texture-head-asset", upper: "texture-upper-asset" });
    expect(applied.pbr?.head.albedoUrl).toContain("aGVhZA==");
    expect(applied.pbr?.upper.albedoUrl).toContain("dXBwZXI=");
    expect(applied.nativeWearable?.parameters).toEqual(wearable.parameters);
    expect(applied.nativeWearable?.unsupportedParameterIds).toEqual([100, 101]);
    expect(applied.nativeWearable?.textures).toEqual(wearable.textures);
    expect(applied.textureAssetIds).toEqual({ head: "texture-head-asset", upper: "texture-upper-asset" });
  });

  it("validates native Skin wearable parameter IDs against the official registry without losing unknown values", () => {
    expect(getSlSkinVisualParamDefinitions(118).length).toBeGreaterThan(0);
    expect(getSlSkinVisualParamDefinitions(163)).toEqual([]);
    expect(getUnmappedSlSkinEditorParameterIds({ 111: 0.2, 873: 0.5 })).toEqual([]);
    const result = classifySlSkinVisualParameters({ 111: 0.45, 118: 0.2, 163: 0.8, 999999: 0.4 });
    expect(result.recognized).toEqual({ 111: 0.45, 118: 0.2 });
    expect(result.unsupported).toEqual({ 163: 0.8, 999999: 0.4 });
  });

  it("maps official Skin wearable parameter ranges to editor values without treating unknown IDs as Shape sliders", () => {
    const mapped = mapSlSkinWearableParametersToEditorParams({ 111: 0.5, 110: 0.05, 118: 0.5, 873: 0.5, 878: 0.5, 777: 0.5, 163: 0.9 });
    expect(mapped.pigment).toBe(50);
    expect(mapped.ruddiness).toBe(50);
    expect(mapped.wrinkles).toBe(50);
    expect(mapped.facialDefinition).toBe(50);
    expect(mapped.bodyDefinition).toBe(50);
    expect(mapped.bodyFreckles).toBe(50);
    expect(Object.keys(mapped)).toEqual(["pigment", "ruddiness", "facialDefinition", "wrinkles", "bodyDefinition", "bodyFreckles"]);
    expect(getUnmappedSlSkinEditorParameterIds({ 111: 0.5, 873: 0.5, 163: 0.9 })).toEqual([]);
  });

});
