import { describe, expect, it } from "vitest";
import {
  ANNA_OCEAN_SIZE,
  ANNA_TERRAIN_SIZE,
  SANDBOX_OCEAN_SIZE,
  SANDBOX_TERRAIN_SIZE,
  applyTerraformBrush,
  applyTerrainHeightfieldPatch,
  computeTerrainVertexColors,
  createAnnaParcel,
  createSandboxParcel,
  createDefaultParcels,
  generateTerrainHeightfield,
  generateArchipelagoHeightfield,
  resampleTerrainHeightfield,
  getTerrainRenderResolution,
  offsetTerrainHeightfield,
  mergeAdjacentParcels,
  sampleTerrainHeight,
  snapToSlParcelGrid,
} from "./terrainEngine";

describe("SL-style terrain engine", () => {
  it("merges an offset local terrain patch without changing samples outside its footprint", () => {
    const base = new Float32Array(25).fill(-1);
    const patch = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const merged = applyTerrainHeightfieldPatch(base, 5, 8, patch, 3, 4, { x: 2, z: -2 });
    expect(merged[0]).toBe(-1);
    expect(merged[0 * 5 + 2]).toBe(0);
    expect(merged[0 * 5 + 3]).toBe(1);
    expect(merged[0 * 5 + 4]).toBe(2);
    expect(merged[2 * 5 + 2]).toBe(6);
    expect(merged[2 * 5 + 0]).toBe(-1);
    expect(base.every((value) => value === -1)).toBe(true);
  });

  it("merges local patches against a destination terrain with a non-origin world center", () => {
    const base = new Float32Array(25).fill(-1);
    const patch = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const merged = applyTerrainHeightfieldPatch(
      base, 5, 8, patch, 3, 4, { x: 12, z: -8 }, undefined, { x: 10, z: -6 },
    );
    // Destination X samples: 6, 8, 10, 12, 14; Z samples: -10, -8, -6, -4, -2.
    // The patch covers X=[10,14], Z=[-10,-6], aligned to a 3x3 patch grid.
    expect(merged[0 * 5 + 2]).toBe(0);
    expect(merged[0 * 5 + 3]).toBe(1);
    expect(merged[0 * 5 + 4]).toBe(2);
    expect(merged[1 * 5 + 2]).toBe(3);
    expect(merged[1 * 5 + 3]).toBe(4);
    expect(merged[1 * 5 + 4]).toBe(5);
    expect(merged[2 * 5 + 2]).toBe(6);
    expect(merged[2 * 5 + 3]).toBe(7);
    expect(merged[2 * 5 + 4]).toBe(8);
    expect(merged[2 * 5 + 1]).toBe(-1);
    expect(base.every((value) => value === -1)).toBe(true);
  });

  it("limits rectangular patch merges to the authored footprint, not square padding", () => {
    const base = new Float32Array(25).fill(-10);
    const patch = new Float32Array(9).fill(5);
    const merged = applyTerrainHeightfieldPatch(base, 5, 8, patch, 3, 4, { x: 0, z: 0 }, {
      minX: -1, maxX: 1, minZ: -1, maxZ: 1,
    });
    // Base samples are at -4, -2, 0, 2, 4: only the center sample lies inside.
    expect(merged[2 * 5 + 2]).toBe(5);
    expect(merged[2 * 5 + 1]).toBe(-10);
    expect(merged[2 * 5 + 3]).toBe(-10);
    expect(merged[1 * 5 + 2]).toBe(-10);
    expect(merged[3 * 5 + 2]).toBe(-10);
    expect(base.every((value) => value === -10)).toBe(true);
  });

  it("rejects authored footprints extending beyond the source patch bounds", () => {
    const base = new Float32Array(25).fill(-1);
    const patch = new Float32Array(9).fill(2);
    expect(() => applyTerrainHeightfieldPatch(base, 5, 8, patch, 3, 4, { x: 0, z: 0 }, {
      minX: -2.1, maxX: 1, minZ: -1, maxZ: 1,
    })).toThrow("Invalid terrain patch dimensions or frame");
  });

  it("generates deterministic heightfields per preset and seed", () => {
    const a = generateTerrainHeightfield(33, 64, "island", 42);
    const b = generateTerrainHeightfield(33, 64, "island", 42);
    const c = generateTerrainHeightfield(33, 64, "alpine-valley", 42);

    expect(a.length).toBe(33 * 33);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it("generates a reproducible 512x512 archipelago with the requested island and ridge counts", () => {
    const a = generateArchipelagoHeightfield(512, 512, 20261221, 8, 3);
    const b = generateArchipelagoHeightfield(512, 512, 20261221, 8, 3);
    const differentSeed = generateArchipelagoHeightfield(512, 512, 20261222, 8, 3);
    expect(a).toHaveLength(512 * 512);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(differentSeed));
    const minHeight = a.reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY);
    const maxHeight = a.reduce((max, value) => Math.max(max, value), Number.NEGATIVE_INFINITY);
    expect(minHeight).toBeLessThan(-7);
    expect(maxHeight).toBeGreaterThan(10);
    expect(Array.from(a).every(Number.isFinite)).toBe(true);
  });

  it("raises or lowers the entire terrain uniformly without changing its relief", () => {
    const source = new Float32Array([-8, -2, 0, 7.5, 18]);
    const raised = offsetTerrainHeightfield(source, 12.5);
    const lowered = offsetTerrainHeightfield(source, -3);
    expect(Array.from(raised)).toEqual([4.5, 10.5, 12.5, 20, 30.5]);
    expect(Array.from(lowered)).toEqual([-11, -5, -3, 4.5, 15]);
    expect(raised[4] - raised[0]).toBeCloseTo(source[4] - source[0], 6);
    expect(source).toEqual(new Float32Array([-8, -2, 0, 7.5, 18]));
    expect(() => offsetTerrainHeightfield(source, Number.NaN)).toThrow();
  });

  it("caps runtime mesh resolution without changing the editable source resolution", () => {
    expect(getTerrainRenderResolution(97)).toBe(97);
    expect(getTerrainRenderResolution(512)).toBe(512);
    expect(getTerrainRenderResolution(2048)).toBe(513);
    expect(getTerrainRenderResolution(2048, 257)).toBe(257);
    expect(() => getTerrainRenderResolution(1)).toThrow();
  });

  it("resamples high-resolution terrain to the live viewer grid while preserving bounds", () => {
    const source = generateArchipelagoHeightfield(33, 512, 20261221, 8, 3);
    const downsampled = resampleTerrainHeightfield(source, 33, 97);
    expect(downsampled).toHaveLength(97 * 97);
    expect(downsampled[0]).toBeCloseTo(source[0], 5);
    expect(downsampled[96 * 97 + 96]).toBeCloseTo(source[32 * 33 + 32], 5);
    expect(() => resampleTerrainHeightfield(source, 32, 97)).toThrow();
  });

  it("raises, lowers, flattens, and reverts heights cleanly", () => {
    const base = generateTerrainHeightfield(33, 64, "flat-sandbox", 7);
    const working = new Float32Array(base);

    const before = sampleTerrainHeight(working, 33, 64, 0, 0);
    applyTerraformBrush(working, base, 33, 64, 0, 0, "raise", 8, 1.0);
    const raised = sampleTerrainHeight(working, 33, 64, 0, 0);
    expect(raised).toBeGreaterThan(before);

    applyTerraformBrush(working, base, 33, 64, 0, 0, "lower", 8, 2.0);
    const lowered = sampleTerrainHeight(working, 33, 64, 0, 0);
    expect(lowered).toBeLessThan(raised);

    applyTerraformBrush(working, base, 33, 64, 0, 0, "flatten", 8, 2.0, 3.0);
    expect(sampleTerrainHeight(working, 33, 64, 0, 0)).toBeGreaterThan(2.0);

    for (let i = 0; i < 6; i++) {
      applyTerraformBrush(working, base, 33, 64, 0, 0, "revert", 8, 1.0);
    }
    expect(Math.abs(sampleTerrainHeight(working, 33, 64, 0, 0) - before)).toBeLessThan(0.05);
  });

  it("produces RGB vertex colors and snaps SL parcels to 4m grid", () => {
    const heights = generateTerrainHeightfield(17, 32, "island", 12);
    const colors = computeTerrainVertexColors(heights, 17, -0.22);
    expect(colors.length).toBe(17 * 17 * 3);
    expect(snapToSlParcelGrid(10.3)).toBe(12);
    expect(snapToSlParcelGrid(-5.8)).toBe(-4);
    expect(createDefaultParcels().length).toBeGreaterThanOrEqual(2);
  });


  it("joins only parcels sharing a full edge with identical permissions and sale rules", () => {
    const parcels = createDefaultParcels();
    const west = { ...parcels[0], id: "west", minX: 0, maxX: 4, minZ: 0, maxZ: 8 };
    const east = { ...parcels[0], id: "east", minX: 4, maxX: 8, minZ: 0, maxZ: 8 };
    const merged = mergeAdjacentParcels(west, east);
    expect(merged).toMatchObject({ minX: 0, maxX: 8, minZ: 0, maxZ: 8 });
    expect(mergeAdjacentParcels(west, { ...east, minZ: 4 })).toBeNull();
    expect(mergeAdjacentParcels(west, { ...east, flags: { ...east.flags, allowBuild: false } })).toBeNull();
    expect(mergeAdjacentParcels(west, { ...east, owner: "another owner" })).toBeNull();
  });

  it("supports the 512x512m Anna independent parcel with outer ocean bounds", () => {
    expect(ANNA_TERRAIN_SIZE).toBe(512);
    expect(ANNA_OCEAN_SIZE).toBeGreaterThan(ANNA_TERRAIN_SIZE);
    const parcel = createAnnaParcel();
    expect(parcel.id).toBe("parcel-anna");
    expect(parcel.maxX - parcel.minX).toBe(512);
    expect(parcel.maxZ - parcel.minZ).toBe(512);

    const annaHeights = generateTerrainHeightfield(65, ANNA_TERRAIN_SIZE, "island", 42);
    expect(annaHeights.length).toBe(65 * 65);
    const center = sampleTerrainHeight(annaHeights, 65, ANNA_TERRAIN_SIZE, 0, 0);
    const edge = sampleTerrainHeight(annaHeights, 65, ANNA_TERRAIN_SIZE, 250, 250);
    expect(center).toBeGreaterThan(edge);
  });

  it("creates a 1024x1024㎡ Sandbox parcel with outer ocean bounds", () => {
    expect(SANDBOX_TERRAIN_SIZE).toBe(1024);
    expect(SANDBOX_OCEAN_SIZE).toBeGreaterThan(SANDBOX_TERRAIN_SIZE);
    const parcel = createSandboxParcel();
    expect(parcel.id).toBe("parcel-sandbox");
    expect(parcel.maxX - parcel.minX).toBe(1024);
    expect(parcel.maxZ - parcel.minZ).toBe(1024);
    expect(parcel.flags.allowBuild).toBe(true);
  });

  it("does not merge adjacent parcels with different shared EEP environments", () => {
    const left = { ...createDefaultParcels()[0], minX: 0, maxX: 4, minZ: 0, maxZ: 4, environment: { name: "day" } };
    const right = { ...left, id: "right", minX: 4, maxX: 8, environment: { name: "night" } };
    expect(mergeAdjacentParcels(left, right)).toBeNull();
  });
});
