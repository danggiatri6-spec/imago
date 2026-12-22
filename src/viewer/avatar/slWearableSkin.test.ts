import { describe, expect, it } from "vitest";
import { readSlWearableSkin, writeSlWearableSkin } from "./slWearableSkin";

const ids = {
  head: "11111111-1111-4111-8111-111111111111",
  upper: "22222222-2222-4222-8222-222222222222",
  lower: "33333333-3333-4333-8333-333333333333",
};

describe("SL LLWearable Skin format", () => {
  it("round-trips a native version 22 Skin wearable", () => {
    const source = {
      name: "SL Bento Skin",
      description: "Native SL Skin wearable",
      parameters: { 108: 0.5, 110: 1 },
      textures: ids,
    };
    const encoded = writeSlWearableSkin(source);
    expect(encoded.startsWith("LLWearable version 22\n")).toBe(true);
    expect(encoded).toContain("type 1\n");
    expect(encoded).toContain("textures 3\n0 " + ids.head);
    expect(readSlWearableSkin(encoded)).toEqual(source);
  });

  it("rejects clothing, unsupported texture indexes, and invalid UUIDs", () => {
    const valid = writeSlWearableSkin({ name: "Skin", parameters: {}, textures: { head: ids.head } });
    expect(() => readSlWearableSkin(valid.replace("type 1", "type 4"))).toThrow(/not an SL Skin/);
    expect(() => readSlWearableSkin(valid.replace("0 " + ids.head, "4 " + ids.head))).toThrow(/texture index/);
    expect(() => writeSlWearableSkin({ name: "Skin", parameters: {}, textures: { head: "not-a-uuid" } })).toThrow(/UUID/);
  });

  it("rejects duplicate parameters and malformed files", () => {
    const valid = writeSlWearableSkin({ name: "Skin", parameters: { 108: 0.5 }, textures: {} });
    expect(() => readSlWearableSkin(valid.replace("parameters 1", "parameters 2").replace("108 0.5", "108 0.5\n108 0.6"))).toThrow(/duplicate/);
    expect(() => readSlWearableSkin("not a wearable")).toThrow();
  });
});
