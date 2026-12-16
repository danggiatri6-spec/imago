import { describe, expect, it } from "vitest";
import {
  RainSplashSimulator,
  resolveM7RainBudget,
  stepPuddleWetness,
} from "./waterM7Rain";

describe("Water M7 Rain Wetness & Splashes", () => {
  it("accumulates wetness during rain and evaporates smoothly when dry", () => {
    let w = 0;
    for (let i = 0; i < 30; i++) w = stepPuddleWetness(w, 0.9, 0.1);
    expect(w).toBeGreaterThan(0.4);

    const peak = w;
    for (let i = 0; i < 30; i++) w = stepPuddleWetness(w, 0, 0.1);
    expect(w).toBeLessThan(peak);
  });

  it("scales rain streak and splash budgets cleanly by quality tier", () => {
    const low = resolveM7RainBudget("low");
    const high = resolveM7RainBudget("high");
    expect(low.maxStreaks).toBeLessThan(high.maxStreaks);
    expect(low.maxSplashes).toBeLessThan(high.maxSplashes);
  });

  it("caps and expires raindrop splashes cleanly", () => {
    const sim = new RainSplashSimulator(6);
    for (let i = 0; i < 10; i++) sim.emit(i, -i, 0.4, 0.4);
    expect(sim.getActive().length).toBe(6);
    for (let i = 0; i < 10; i++) sim.step(0.08);
    expect(sim.getActive().length).toBe(0);
  });
});
