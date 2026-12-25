import { describe, expect, it } from "vitest";
import { resampleHeightfield, resampleSplatWeights } from "./terrainResampling";

describe("terrain data resampling", () => {
  it("resamples a high-resolution heightfield using bilinear interpolation", () => {
    const source = new Float32Array([
      0, 2, 4,
      2, 4, 6,
      4, 6, 8,
    ]);
    const result = resampleHeightfield(source, 3, 2);
    expect(Array.from(result)).toEqual([0, 4, 4, 8]);
    expect(Array.from(resampleHeightfield(source, 3, 3))).toEqual(Array.from(source));
  });

  it("preserves the full source footprint when downsampling high-resolution bake data", () => {
    const resolution = 5;
    const source = new Float32Array(resolution * resolution);
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) source[z * resolution + x] = x + z * 10;
    }
    const result = resampleHeightfield(source, resolution, 3);
    expect(result[0]).toBe(0);
    expect(result[2]).toBe(4);
    expect(result[6]).toBe(40);
    expect(result[8]).toBe(44);
  });

  it("resamples and renormalizes interleaved splat weights", () => {
    const source = new Float32Array([
      1, 0, 0,  0, 1, 0,
      0, 0, 1,  0.2, 0.3, 0.5,
    ]);
    const result = resampleSplatWeights(source, 2, 3);
    for (let i = 0; i < result.length; i += 3) {
      expect(result[i] + result[i + 1] + result[i + 2]).toBeCloseTo(1, 6);
      expect(Array.from(result.slice(i, i + 3)).every((value) => value >= 0)).toBe(true);
    }
    expect(Array.from(resampleSplatWeights(source, 2, 2))).toEqual(Array.from(source));
  });

  it("normalizes same-resolution splatmaps and supplies grass for empty pixels", () => {
    const source = new Float32Array([
      2, 2, 0,
      0, 0, 0,
      0.25, 0.25, 0.5,
      1, 0, 0,
    ]);
    const result = resampleSplatWeights(source, 2, 2);
    expect(Array.from(result.slice(0, 3))).toEqual([0.5, 0.5, 0]);
    expect(Array.from(result.slice(3, 6))).toEqual([0, 1, 0]);
    expect(Array.from(result.slice(6, 9))).toEqual([0.25, 0.25, 0.5]);
    expect(Array.from(result.slice(9, 12))).toEqual([1, 0, 0]);
  });

  it("rejects non-finite or negative splat weights even without resampling", () => {
    const negative = new Float32Array(2 * 2 * 4);
    negative[0] = 1;
    negative[1] = -0.1;
    expect(() => resampleSplatWeights(negative, 2, 2)).toThrow("材质权重样本无效");
    const invalid = new Float32Array(2 * 2 * 4);
    invalid[0] = 1;
    invalid[4] = Number.NaN;
    expect(() => resampleSplatWeights(invalid, 2, 2)).toThrow("材质权重样本无效");
  });

  it("rejects invalid source dimensions and sample counts", () => {
    expect(() => resampleHeightfield(new Float32Array(3), 2, 2)).toThrow();
    expect(() => resampleHeightfield(new Float32Array(4), 1, 2)).toThrow();
    expect(() => resampleSplatWeights(new Float32Array(6), 2, 1)).toThrow();
  });
});
