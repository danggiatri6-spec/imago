import { describe, expect, it } from "vitest";
import { classifySlSkinZone } from "./slSkinMaterialMapping";

describe("classifySlSkinZone", () => {
  it("maps the bundled RuthAndRoth Max DAE materials to SL skin atlases", () => {
    expect(classifySlSkinZone("Body", "1head", 8)).toBe("head");
    expect(classifySlSkinZone("Body", "2neck", 8)).toBe("upper");
    expect(classifySlSkinZone("Body", "3tank", 8)).toBe("upper");
    expect(classifySlSkinZone("Body", "4sleeves", 8)).toBe("upper");
    expect(classifySlSkinZone("Body", "5gloves", 8)).toBe("upper");
    expect(classifySlSkinZone("Body", "6shorts", 8)).toBe("lower");
    expect(classifySlSkinZone("Body", "7legs", 8)).toBe("lower");
    expect(classifySlSkinZone("Body", "8feet", 8)).toBe("lower");
  });

  it("does not map facial accessories or worn footwear to skin atlases", () => {
    expect(classifySlSkinZone("EyeLeft", "eyes", 1)).toBeNull();
    expect(classifySlSkinZone("Hair", "hair", 1)).toBeNull();
    expect(classifySlSkinZone("Boots", "boots", 1)).toBeNull();
  });

  it("uses a generic single-material mesh name only as a fallback", () => {
    expect(classifySlSkinZone("UpperBody", "Material", 1)).toBe("upper");
    expect(classifySlSkinZone("Body", "Material", 3)).toBeNull();
  });
});
