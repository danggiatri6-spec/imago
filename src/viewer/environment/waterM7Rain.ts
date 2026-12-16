import type { QualityPreset } from "../runtime/quality";

/**
 * Water M7: Rain Ground Wetness / Puddle Accumulation & Raindrop Splash Simulator.
 * Aligns with Universal_Water_Runtime_V1.md §16 Milestone M7.
 */

export interface RainSplash {
  x: number;
  z: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export function stepPuddleWetness(
  currentWetness: number,
  rainIntensity: number,
  dtSec: number,
): number {
  const dt = Math.max(0, Math.min(0.2, dtSec));
  const clampedRain = Math.max(0, Math.min(1, rainIntensity));
  const rate = clampedRain > 0.05 ? 0.18 * clampedRain : -0.06;
  return Math.max(0, Math.min(1, currentWetness + rate * dt));
}

export function resolveM7RainBudget(quality: QualityPreset): {
  maxStreaks: number;
  maxSplashes: number;
} {
  if (quality === "low") return { maxStreaks: 240, maxSplashes: 14 };
  if (quality === "medium") return { maxStreaks: 520, maxSplashes: 28 };
  return { maxStreaks: 860, maxSplashes: 42 };
}

export class RainSplashSimulator {
  private splashes: RainSplash[] = [];
  private readonly cap: number;

  constructor(cap = 24) {
    this.cap = Math.max(4, cap);
  }

  emit(x: number, z: number, maxRadius = 0.42, maxAgeSec = 0.48): void {
    this.splashes.push({ x, z, ageSec: 0, maxAgeSec, maxRadius });
    if (this.splashes.length > this.cap) {
      this.splashes.shift();
    }
  }

  step(dtSec: number): readonly RainSplash[] {
    const dt = Math.max(0, Math.min(0.1, dtSec));
    for (const s of this.splashes) {
      s.ageSec += dt;
    }
    this.splashes = this.splashes.filter((s) => s.ageSec < s.maxAgeSec);
    return this.splashes;
  }

  getActive(): readonly RainSplash[] {
    return this.splashes;
  }
}
