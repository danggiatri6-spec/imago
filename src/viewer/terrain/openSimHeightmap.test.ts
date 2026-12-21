import { describe, expect, it } from "vitest";
import { decodeOpenSimFloatHeightmap, decodeTerragenHeightmap, encodeOpenSimFloatHeightmap } from "./openSimHeightmap";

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


  it("decodes a classic Terragen .ter ALTW heightfield", () => {
    const bytes = new Uint8Array(16 + 8 + 8 + 8 + 16);
    bytes.set(new TextEncoder().encode("TERRAGENTERRAIN "), 0);
    const view = new DataView(bytes.buffer);
    let offset = 16;
    const chunk = (tag: string, write: (view: DataView, offset: number) => void) => {
      bytes.set(new TextEncoder().encode(tag), offset);
      write(view, offset + 4);
      offset += 8;
    };
    chunk("SIZE", (v, p) => { v.setUint16(p, 1, true); v.setUint16(p + 2, 0, true); });
    chunk("XPTS", (v, p) => { v.setUint16(p, 2, true); v.setUint16(p + 2, 0, true); });
    chunk("YPTS", (v, p) => { v.setUint16(p, 2, true); v.setUint16(p + 2, 0, true); });
    bytes.set(new TextEncoder().encode("ALTW"), offset);
    view.setInt16(offset + 4, 6553, true);
    view.setInt16(offset + 6, 10, true);
    [0, 1, 2, 3].forEach((sample, index) => view.setInt16(offset + 8 + index * 2, sample, true));
    const decoded = decodeTerragenHeightmap(bytes.buffer, 2);
    expect(decoded).toHaveLength(4);
    expect(decoded[0]).toBeCloseTo(300, 2);
    expect(decoded[3]).toBeCloseTo(309, 1);
  });

  it("rejects invalid Terragen headers and incomplete ALTW payloads", () => {
    expect(() => decodeTerragenHeightmap(new ArrayBuffer(64), 2)).toThrow(/文件头/);
    const bytes = new Uint8Array(32);
    bytes.set(new TextEncoder().encode("TERRAGENTERRAIN "), 0);
    bytes.set(new TextEncoder().encode("SIZE"), 16);
    new DataView(bytes.buffer).setUint16(20, 1, true);
    bytes.set(new TextEncoder().encode("ALTW"), 24);
    expect(() => decodeTerragenHeightmap(bytes.buffer, 2)).toThrow(/ALTW 高度数据长度不足/);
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
