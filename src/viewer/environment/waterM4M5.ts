import type { QualityPreset } from "../runtime/quality";

/**
 * Water M4 (Underwater Optics & Camera Submersion Hysteresis)
 * + Water M5 (Wave-Synchronized Caustics & Foam).
 * Aligns with Universal_Water_Runtime_V1.md §16 Milestones M4 & M5.
 */

export type UnderwaterOpticalPresetId =
  | "tropical-clear"
  | "deep-ocean"
  | "emerald-lake"
  | "murky-river";

export interface UnderwaterOpticalPreset {
  id: UnderwaterOpticalPresetId;
  label: string;
  /** Beer-Lambert RGB absorption coefficients per meter */
  absorptionRgb: [number, number, number];
  /** Volumetric scatter tint hex */
  scatterColorHex: string;
  /** Visibility distance in meters */
  visibilityMeters: number;
  /** Caustics brightness multiplier (0..1.5) */
  causticsStrength: number;
  /** Subtle underwater screen-space tint alpha (0..0.55) */
  overlayAlpha: number;
}

export const UNDERWATER_OPTICAL_PRESETS: Record<UnderwaterOpticalPresetId, UnderwaterOpticalPreset> = {
  "tropical-clear": {
    id: "tropical-clear",
    label: "热带清澈海域",
    absorptionRgb: [0.34, 0.08, 0.05],
    scatterColorHex: "#14b8a6",
    visibilityMeters: 28,
    causticsStrength: 1.25,
    overlayAlpha: 0.24,
  },
  "deep-ocean": {
    id: "deep-ocean",
    label: "深海蔚蓝",
    absorptionRgb: [0.55, 0.16, 0.07],
    scatterColorHex: "#0b4f6c",
    visibilityMeters: 15,
    causticsStrength: 0.85,
    overlayAlpha: 0.36,
  },
  "emerald-lake": {
    id: "emerald-lake",
    label: "翠绿山湖",
    absorptionRgb: [0.46, 0.14, 0.24],
    scatterColorHex: "#0f766e",
    visibilityMeters: 11,
    causticsStrength: 0.72,
    overlayAlpha: 0.32,
  },
  "murky-river": {
    id: "murky-river",
    label: "浑浊溪流",
    absorptionRgb: [0.72, 0.48, 0.42],
    scatterColorHex: "#365347",
    visibilityMeters: 5.5,
    causticsStrength: 0.25,
    overlayAlpha: 0.48,
  },
};

export interface UnderwaterCameraState {
  isUnderwater: boolean;
  /** Smooth 0..1 blend factor (0 = above surface, 1 = fully submerged) */
  submersionFactor: number;
  /** Depth below instantaneous water surface in meters (>= 0) */
  submersionDepthMeters: number;
  /** Beer-Lambert RGB transmittance at current camera depth */
  transmittanceRgb: [number, number, number];
}

/**
 * Beer-Lambert exponential light attenuation: T(d) = exp(-sigma_a * d).
 */
export function computeBeerLambertTransmittance(
  absorptionRgb: [number, number, number],
  depthMeters: number,
): [number, number, number] {
  const d = Math.max(0, depthMeters);
  return [
    Math.exp(-absorptionRgb[0] * d),
    Math.exp(-absorptionRgb[1] * d),
    Math.exp(-absorptionRgb[2] * d),
  ];
}

/**
 * Camera Submersion State Machine with ±0.08m hysteresis band to prevent
 * rapid above/underwater flickering when wave crests cross camera eye height.
 */
export class CameraUnderwaterStateMachine {
  private underwater = false;
  private blend = 0;
  private readonly hysteresisMeters: number;

  constructor(hysteresisMeters = 0.08) {
    this.hysteresisMeters = Math.max(0.02, hysteresisMeters);
  }

  update(
    cameraY: number,
    waterSurfaceY: number,
    dtSeconds: number,
    preset: UnderwaterOpticalPreset = UNDERWATER_OPTICAL_PRESETS["tropical-clear"],
  ): UnderwaterCameraState {
    const signedDepth = waterSurfaceY - cameraY;
    if (!this.underwater && signedDepth > this.hysteresisMeters) {
      this.underwater = true;
    } else if (this.underwater && signedDepth < -this.hysteresisMeters) {
      this.underwater = false;
    }

    const targetBlend = this.underwater ? 1 : 0;
    const rate = Math.min(1, Math.max(0, dtSeconds) * 8.5);
    this.blend += (targetBlend - this.blend) * rate;
    if (Math.abs(this.blend - targetBlend) < 0.002) {
      this.blend = targetBlend;
    }

    const depth = Math.max(0, signedDepth);
    return {
      isUnderwater: this.underwater,
      submersionFactor: this.blend,
      submersionDepthMeters: depth,
      transmittanceRgb: computeBeerLambertTransmittance(preset.absorptionRgb, depth),
    };
  }
}

export interface CausticsQualityConfig {
  enabled: boolean;
  causticsIntensity: number;
  foamEnabled: boolean;
}

/**
 * Enforces M5/M9 quality tier rule:
 * Low quality tier MUST disable expensive caustics projection to protect mobile GPU budget.
 */
export function resolveM5CausticsQuality(
  quality: QualityPreset,
  preset: UnderwaterOpticalPreset,
): CausticsQualityConfig {
  if (quality === "low") {
    return { enabled: false, causticsIntensity: 0, foamEnabled: false };
  }
  if (quality === "medium") {
    return {
      enabled: true,
      causticsIntensity: preset.causticsStrength * 0.72,
      foamEnabled: true,
    };
  }
  return {
    enabled: true,
    causticsIntensity: preset.causticsStrength,
    foamEnabled: true,
  };
}

/**
 * Deterministic CPU reference for M5 wave-synchronized caustics intensity at (x, z, t)
 * used for automated synchronization tests against the Gerstner wave speed scale.
 */
export function sampleWaveSynchronizedCaustics(
  worldX: number,
  worldZ: number,
  waterDepthMeters: number,
  timeSec: number,
  waveSpeedScale = 1.0,
): number {
  if (waterDepthMeters <= 0.02 || waterDepthMeters > 12) return 0;
  const phase1 = Math.sin(worldX * 1.15 + worldZ * 0.85 - timeSec * 1.8 * waveSpeedScale);
  const phase2 = Math.cos(worldX * 0.9 - worldZ * 1.35 + timeSec * 1.45 * waveSpeedScale);
  const interference = Math.pow(Math.max(0, (phase1 * phase2 + 1) * 0.5), 2.2);
  const depthAtten = Math.exp(-0.22 * waterDepthMeters) * Math.min(1, waterDepthMeters / 0.35);
  return Math.max(0, Math.min(1, interference * depthAtten));
}
