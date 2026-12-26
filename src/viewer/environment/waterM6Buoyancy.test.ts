import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOAT_BUOYANCY,
  DEFAULT_SCENE_OBJECT_BUOYANCY,
  detectSceneObjectWaterEntry,
  stepSceneBuoyantObject,
  WaterRippleSimulator,
  sampleSimpleWaveHeight,
  stepBuoyantBody,
  type BuoyantBodyState,
} from "./waterM6Buoyancy";

describe("Water M6 Interactive Ripples & Buoyancy", () => {
  it("spawns, expands, decays, and expires water ripples within ring buffer cap", () => {
    const sim = new WaterRippleSimulator(6);
    for (let i = 0; i < 8; i++) {
      sim.spawn(i, 0, 1.0, 1.0, 2.0);
    }
    expect(sim.getActive().length).toBe(6);

    const firstBefore = WaterRippleSimulator.sampleRadius(sim.getActive()[0]!);
    sim.step(0.05);
    const firstAfter = WaterRippleSimulator.sampleRadius(sim.getActive()[0]!);
    expect(firstAfter).toBeGreaterThan(firstBefore);

    for (let i = 0; i < 25; i++) sim.step(0.05);
    expect(sim.getActive().length).toBe(0);
  });

  it("settles a buoyant hull stably near the water surface and tilts with wave slope", () => {
    let hull: BuoyantBodyState = {
      x: 4,
      y: 2.2,
      z: -3,
      vy: 0,
      pitch: 0,
      roll: 0,
      yaw: 0,
    };

    const flatWater = () => 0.0;
    for (let i = 0; i < 180; i++) {
      hull = stepBuoyantBody(hull, 1 / 60, flatWater, DEFAULT_BOAT_BUOYANCY);
    }
    expect(hull.y).toBeCloseTo(DEFAULT_BOAT_BUOYANCY.draftOffset, 1);
    expect(Math.abs(hull.vy)).toBeLessThan(0.05);

    // Sloped wave should induce positive pitch (bow higher than stern)
    const slopedWater = (_x: number, z: number) => z * 0.12;
    for (let i = 0; i < 60; i++) {
      hull = stepBuoyantBody(hull, 1 / 60, slopedWater, DEFAULT_BOAT_BUOYANCY);
    }
    expect(hull.pitch).toBeGreaterThan(0.05);
  });

  it("samples deterministic wave height around waterLevelY", () => {
    const h = sampleSimpleWaveHeight(1.5, -2.0, 0.5, 1.0, 0.25, 1.0);
    expect(Math.abs(h - 0.5)).toBeLessThanOrEqual(0.26);
  });
});
