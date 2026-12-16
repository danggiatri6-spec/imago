import { describe, expect, it } from "vitest";
import { DEFAULT_PERFORMANCE_BUDGET } from "../../types";
import { evaluateBudget, PerformanceBaselineTracker } from "./budget";

describe("viewer budget evaluation", () => {
  it("reports withinBudget when below limits", () => {
    const res = evaluateBudget(
      { drawCalls: 30, triangles: 12000, geometries: 10, textures: 3 },
      DEFAULT_PERFORMANCE_BUDGET,
    );
    expect(res.withinBudget).toBe(true);
    expect(res.warnings).toHaveLength(0);
  });

  it("reports warnings when exceeding draw call or triangle budgets", () => {
    const res = evaluateBudget(
      { drawCalls: 210, triangles: 300000, geometries: 40, textures: 15 },
      DEFAULT_PERFORMANCE_BUDGET,
    );
    expect(res.withinBudget).toBe(false);
    expect(res.warnings).toHaveLength(2);
  });
});

describe("PerformanceBaselineTracker (FPS / P95 / P99 & Auto-Degrade)", () => {
  it("computes rolling FPS, P95/P99 frame times and recommends downgrade when mobile budget is exceeded", () => {
    const tracker = new PerformanceBaselineTracker(30);
    for (let i = 0; i < 30; i++) tracker.recordFrameMs(i < 27 ? 16 : 48);
    const snap = tracker.snapshot({ drawCalls: 120, triangles: 80000, geometries: 40, textures: 20 }, "mobile");
    expect(snap.avgFps).toBeGreaterThan(20);
    expect(snap.p95FrameMs).toBeGreaterThanOrEqual(48);
    expect(snap.grade).toBe("warning");
    expect(snap.recommendedQuality).toBe("low");
    expect(snap.warnings.length).toBeGreaterThan(0);
  });
});
