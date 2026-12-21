import { describe, expect, it } from "vitest";
import { createImSkinPackage, readImSkinPackage } from "./imSkinPackage";

describe("ImSkin package", () => {
  it("round-trips the manifest and original texture bytes", async () => {
    const source = new File([new Uint8Array([7, 11, 19, 23])], "skin.png", { type: "image/png" });
    const archive = await createImSkinPackage(source, {
      id: "sl-custom-skin-test",
      name: "Test Skin",
      width: 1024,
      height: 1024,
      createdAt: Date.UTC(2026, 11, 17),
    });
    const imported = await readImSkinPackage(new File([archive], "test.imskin"));
    expect(imported.manifest.name).toBe("Test Skin");
    expect(imported.manifest.bodyCompatibility).toMatchObject({ standard: "secondlife", uvStandard: "sl-avatar-uv-v1", zones: ["head", "upper", "lower"] });
    expect(imported.texture.type).toBe("image/png");
    expect(Object.keys(imported.textures).sort()).toEqual(["head", "lower", "upper"]);
    expect(imported.manifest.textures.head.path).toBe(imported.manifest.textures.upper.path);
    expect(imported.manifest.textures.upper.path).toBe(imported.manifest.textures.lower.path);
    expect(Array.from(new Uint8Array(await imported.texture.arrayBuffer()))).toEqual([7, 11, 19, 23]);
  });

  it("rejects files that are not ImSkin packages", async () => {
    const invalid = new File(["not a zip"], "broken.imskin");
    await expect(readImSkinPackage(invalid)).rejects.toThrow();
  });
});


describe("SL UV zone texture packages", () => {
  it("keeps Head, Upper and Lower as independent texture payloads", async () => {
    const makeTexture = (name: string, bytes: number[]) =>
      new File([new Uint8Array(bytes)], name, { type: "image/png" });
    const archive = await createImSkinPackage({
      head: makeTexture("head.png", [1, 2, 3]),
      upper: makeTexture("upper.png", [4, 5, 6]),
      lower: makeTexture("lower.png", [7, 8, 9]),
    }, {
      id: "sl-zone-skin-test",
      name: "Zone Skin",
      width: 1024,
      height: 1024,
      createdAt: Date.UTC(2026, 11, 17),
    });
    const imported = await readImSkinPackage(new File([archive], "zones.imskin"));
    expect(new Uint8Array(await imported.textures.head.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(new Uint8Array(await imported.textures.upper.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6]));
    expect(new Uint8Array(await imported.textures.lower.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
    expect(new Set(Object.values(imported.manifest.textures).map((item) => item.path)).size).toBe(3);
  });
});
