import { DEFAULT_PERFORMANCE_BUDGET, type PerformanceBudget } from "../../types";

export interface RenderMetrics {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface BudgetStatus {
  withinBudget: boolean;
  warnings: string[];
}

export type PlatformTier = "desktop" | "mobile";

export interface PlatformBaselineTarget {
  tier: PlatformTier;
  targetFps: number;
  maxP95FrameMs: number;
  maxDrawCalls: number;
  maxTriangles: number;
}

export const PLATFORM_BASELINES: Record<PlatformTier, PlatformBaselineTarget> = {
  desktop: {
    tier: "desktop",
    targetFps: 60,
    maxP95FrameMs: 20.0,
    maxDrawCalls: 180,
    maxTriangles: 250_000,
  },
  mobile: {
    tier: "mobile",
    targetFps: 30,
    maxP95FrameMs: 36.0,
    maxDrawCalls: 95,
    maxTriangles: 95_000,
  },
};

export interface PerformanceBaselineSnapshot {
  avgFps: number;
  p95FrameMs: number;
  p99FrameMs: number;
  sampleCount: number;
  grade: "excellent" | "good" | "warning" | "critical";
  recommendedQuality: "high" | "medium" | "low";
  warnings: string[];
}

export function evaluateBudget(
  metrics: RenderMetrics,
  budget: PerformanceBudget = DEFAULT_PERFORMANCE_BUDGET,
): BudgetStatus {
  const warnings: string[] = [];
  if (metrics.drawCalls > budget.maxDrawCalls) {
    warnings.push(`Draw calls (${metrics.drawCalls}) exceed ${budget.maxDrawCalls}`);
  }
  if (metrics.triangles > budget.maxTriangles) {
    warnings.push(`Triangles (${metrics.triangles}) exceed ${budget.maxTriangles}`);
  }
  return {
    withinBudget: warnings.length === 0,
    warnings,
  };
}

/**
 * Rolling 60-frame performance baseline tracker computing Avg FPS, P95/P99 frame times,
 * grade, and automatic quality downgrade recommendations per platform tier.
 */
export class PerformanceBaselineTracker {
  private readonly samples: number[] = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 60) {
    this.maxSamples = Math.max(10, maxSamples);
  }

  recordFrameMs(frameMs: number): void {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    const clamped = Math.min(250, Math.max(1, frameMs));
    this.samples.push(clamped);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  snapshot(metrics: RenderMetrics, tier: PlatformTier = "desktop"): PerformanceBaselineSnapshot {
    const target = PLATFORM_BASELINES[tier];
    if (this.samples.length === 0) {
      return {
        avgFps: target.targetFps,
        p95FrameMs: Number((1000 / target.targetFps).toFixed(1)),
        p99FrameMs: Number((1000 / target.targetFps).toFixed(1)),
        sampleCount: 0,
        grade: "excellent",
        recommendedQuality: tier === "mobile" ? "medium" : "high",
        warnings: [],
      };
    }

    const sum = this.samples.reduce((a, b) => a + b, 0);
    const avgMs = sum / this.samples.length;
    const avgFps = Math.round(1000 / Math.max(1, avgMs));

    const sorted = [...this.samples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
    const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))]!;

    const warnings: string[] = [];
    if (p95 > target.maxP95FrameMs) {
      warnings.push(`P95 帧耗时 ${p95.toFixed(1)}ms 超过 ${tier} 基线 (${target.maxP95FrameMs}ms)`);
    }
    if (metrics.drawCalls > target.maxDrawCalls) {
      warnings.push(`DrawCalls (${metrics.drawCalls}) 超过 ${target.maxDrawCalls}`);
    }
    if (metrics.triangles > target.maxTriangles) {
      warnings.push(`三角形数 (${metrics.triangles}) 超过 ${target.maxTriangles}`);
    }

    let grade: PerformanceBaselineSnapshot["grade"] = "excellent";
    let recommendedQuality: PerformanceBaselineSnapshot["recommendedQuality"] =
      tier === "mobile" ? "medium" : "high";

    if (p95 > target.maxP95FrameMs * 1.5 || avgFps < target.targetFps * 0.55) {
      grade = "critical";
      recommendedQuality = "low";
    } else if (warnings.length > 0) {
      grade = "warning";
      recommendedQuality = tier === "mobile" ? "low" : "medium";
    } else if (p95 > target.maxP95FrameMs * 0.85) {
      grade = "good";
    }

    return {
      avgFps,
      p95FrameMs: Number(p95.toFixed(1)),
      p99FrameMs: Number(p99.toFixed(1)),
      sampleCount: this.samples.length,
      grade,
      recommendedQuality,
      warnings,
    };
  }
}
