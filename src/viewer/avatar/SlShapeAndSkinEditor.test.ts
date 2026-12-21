import { describe, expect, it } from "vitest";
import {
  SHAPE_TABS,
  SKIN_PARAM_TABS,
  getVisibleShapeSliders,
  parseFirestormShapeXml,
} from "./SlShapeAndSkinEditor";

describe("Firestorm Edit Shape & Edit Skin parity", () => {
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
});
