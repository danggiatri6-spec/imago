/**
 * Water M6: Interactive Surface Ripples & 4-Point Pontoon Buoyancy Solver.
 * Aligns with Universal_Water_Runtime_V1.md §16 Milestone M6.
 */

export interface WaterRipple {
  id: number;
  x: number;
  z: number;
  ageSec: number;
  maxAgeSec: number;
  expandSpeed: number;
  initialRadius: number;
  strength: number;
}

export class WaterRippleSimulator {
  private ripples: WaterRipple[] = [];
  private nextId = 1;
  private readonly maxRipples: number;

  constructor(maxRipples = 16) {
    this.maxRipples = Math.max(4, maxRipples);
  }

  spawn(x: number, z: number, strength = 1.0, maxAgeSec = 2.2, expandSpeed = 2.6): WaterRipple {
    const ripple: WaterRipple = {
      id: this.nextId++,
      x,
      z,
      ageSec: 0,
      maxAgeSec,
      expandSpeed,
      initialRadius: 0.22,
      strength: Math.max(0.1, Math.min(2.0, strength)),
    };
    this.ripples.push(ripple);
    if (this.ripples.length > this.maxRipples) {
      this.ripples.shift();
    }
    return ripple;
  }

  step(dtSec: number): readonly WaterRipple[] {
    const dt = Math.max(0, Math.min(0.1, dtSec));
    for (const r of this.ripples) {
      r.ageSec += dt;
    }
    this.ripples = this.ripples.filter((r) => r.ageSec < r.maxAgeSec);
    return this.ripples;
  }

  getActive(): readonly WaterRipple[] {
    return this.ripples;
  }

  static sampleRadius(r: WaterRipple): number {
    return r.initialRadius + r.ageSec * r.expandSpeed;
  }

  static sampleOpacity(r: WaterRipple): number {
    const t = Math.max(0, Math.min(1, r.ageSec / r.maxAgeSec));
    return Math.pow(1 - t, 1.65) * 0.65 * Math.min(1.2, r.strength);
  }
}

export interface BuoyantBodyState {
  x: number;
  y: number;
  z: number;
  vy: number;
  pitch: number;
  roll: number;
  yaw: number;
}

export interface BuoyantBodyConfig {
  halfLength: number;
  halfWidth: number;
  draftOffset: number;
  buoyancyStiffness: number;
  verticalDamping: number;
  gravity: number;
}

export const DEFAULT_BOAT_BUOYANCY: BuoyantBodyConfig = {
  halfLength: 1.55,
  halfWidth: 0.72,
  draftOffset: 0.14,
  buoyancyStiffness: 18.0,
  verticalDamping: 4.8,
  gravity: 9.81,
};

export function sampleSimpleWaveHeight(
  x: number,
  z: number,
  waterLevelY: number,
  timeSec: number,
  waveHeight: number,
  waveSpeed: number,
): number {
  const amp = Math.max(0.02, waveHeight);
  const w1 = Math.sin(x * 0.48 + z * 0.28 + timeSec * 1.4 * waveSpeed) * amp * 0.58;
  const w2 = Math.cos(x * 0.31 - z * 0.52 - timeSec * 1.15 * waveSpeed) * amp * 0.42;
  return waterLevelY + w1 + w2;
}

/**
 * 4-point pontoon buoyancy solver producing physically stable heave, pitch, and roll.
 */
export function stepBuoyantBody(
  state: BuoyantBodyState,
  dtSec: number,
  sampleWaterY: (x: number, z: number) => number,
  cfg: BuoyantBodyConfig = DEFAULT_BOAT_BUOYANCY,
): BuoyantBodyState {
  const dt = Math.max(0.001, Math.min(0.05, dtSec));
  const cosY = Math.cos(state.yaw);
  const sinY = Math.sin(state.yaw);

  const worldPt = (lx: number, lz: number): [number, number] => [
    state.x + lx * cosY + lz * sinY,
    state.z - lx * sinY + lz * cosY,
  ];

  const [bowX, bowZ] = worldPt(0, cfg.halfLength);
  const [sternX, sternZ] = worldPt(0, -cfg.halfLength);
  const [portX, portZ] = worldPt(-cfg.halfWidth, 0);
  const [stbdX, stbdZ] = worldPt(cfg.halfWidth, 0);

  const hBow = sampleWaterY(bowX, bowZ);
  const hStern = sampleWaterY(sternX, sternZ);
  const hPort = sampleWaterY(portX, portZ);
  const hStbd = sampleWaterY(stbdX, stbdZ);

  const avgSurfaceY = (hBow + hStern + hPort + hStbd) * 0.25;
  const targetEquilibriumY = avgSurfaceY + cfg.draftOffset;
  const submersion = targetEquilibriumY - state.y;

  const buoyantAccel = submersion > -0.6
    ? submersion * cfg.buoyancyStiffness - state.vy * cfg.verticalDamping
    : -cfg.gravity;

  const nextVy = state.vy + buoyantAccel * dt;
  const nextY = state.y + nextVy * dt;

  const targetPitch = Math.atan2(hBow - hStern, cfg.halfLength * 2) * 0.85;
  const targetRoll = Math.atan2(hPort - hStbd, cfg.halfWidth * 2) * 0.85;
  const angLerp = Math.min(1, dt * 6.5);

  return {
    ...state,
    y: nextY,
    vy: nextVy,
    pitch: state.pitch + (targetPitch - state.pitch) * angLerp,
    roll: state.roll + (targetRoll - state.roll) * angLerp,
  };
}
