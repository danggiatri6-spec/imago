import { describe, expect, it } from "vitest";
import { createImSkinPackage, readImSkinPackage } from "./imSkinPackage";

describe("ImSkin package", () => {
  it("round-trips the manifest and original texture bytes", async () => {
    const source = new File([new Uint8Array([7, 11, 19, 23])], "skin.png", { type: "image/png" });
    const archive = await createImSkinPackage(source, {
      id: "mh-custom-skin-test",
      name: "Test Skin",
      width: 1024,
      height: 1024,
      createdAt: Date.UTC(2026, 11, 17),
    });
    const imported = await readImSkinPackage(new File([archive], "test.imskin"));
    expect(imported.manifest.name).toBe("Test Skin");
    expect(imported.manifest.bodyCompatibility.uvStandard).toBe("makehuman-base-uv-v1");
    expect(imported.texture.type).toBe("image/png");
    expect(Array.from(new Uint8Array(await imported.texture.arrayBuffer()))).toEqual([7, 11, 19, 23]);
  });

  it("rejects files that are not ImSkin packages", async () => {
    const invalid = new File(["not a zip"], "broken.imskin");
    await expect(readImSkinPackage(invalid)).rejects.toThrow();
  });
});
