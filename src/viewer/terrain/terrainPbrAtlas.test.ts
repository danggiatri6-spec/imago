import { describe, expect, it } from "vitest";
import { packOrmChannelPixels } from "./terrainPbrAtlas";

describe("terrain PBR ORM packing", () => {
  it("packs AO, roughness and metallic into RGB channels with safe defaults", () => {
    const ao = new Uint8ClampedArray([12, 34]);
    const roughness = new Uint8ClampedArray([56, 78]);
    const metallic = new Uint8ClampedArray([90, 123]);
    const packed = packOrmChannelPixels(2, ao, roughness, metallic);
    expect(Array.from(packed)).toEqual([
      12, 56, 90, 255,
      34, 78, 123, 255,
    ]);
  });

  it("defaults missing AO and roughness to white and metallic to black", () => {
    expect(Array.from(packOrmChannelPixels(2, null, null, null))).toEqual([
      255, 255, 0, 255,
      255, 255, 0, 255,
    ]);
  });

  it("rejects mismatched channel dimensions", () => {
    expect(() => packOrmChannelPixels(2, new Uint8ClampedArray([1]), null, null)).toThrow();
  });
});
