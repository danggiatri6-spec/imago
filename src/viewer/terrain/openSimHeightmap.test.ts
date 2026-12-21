import { describe, expect, it } from "vitest";
import { decodeOpenSimFloatHeightmap, encodeOpenSimFloatHeightmap } from "./openSimHeightmap";

describe("OpenSim float32 terrain heightmaps", () => {
  it("round-trips little-endian .r32/.f32 data and resamples to viewer resolution", () => {
    const source = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const encoded = encodeOpenSimFloatHeightmap(source, 3, 3);
    const decoded = decodeOpenSimFloatHeightmap(encoded, 3);
    expect(Array.from(decoded)).toEqual(Array.from(source));
  });

  it("infers square dimensions and resamples a 2x2 file", () => {
    const buffer = new ArrayBuffer(16);
    const view = new DataView(buffer);
    [0, 10, 20, 30].forEach((value, index) => view.setFloat32(index * 4, value, true));
    const decoded = decodeOpenSimFloatHeightmap(buffer, 3);
    expect(Array.from(decoded)).toEqual([0, 5, 10, 10, 15, 20, 20, 25, 30]);
  });

  it("rejects malformed dimensions and non-finite or extreme samples", () => {
    expect(() => decodeOpenSimFloatHeightmap(new ArrayBuffer(15), 8)).toThrow();
    const invalid = new ArrayBuffer(16);
    new DataView(invalid).setFloat32(0, Number.NaN, true);
    expect(() => decodeOpenSimFloatHeightmap(invalid, 2)).toThrow(/超出有效范围/);
    const extreme = new ArrayBuffer(16);
    new DataView(extreme).setFloat32(0, 4001, true);
    expect(() => decodeOpenSimFloatHeightmap(extreme, 2)).toThrow(/超出有效范围/);
  });
});
