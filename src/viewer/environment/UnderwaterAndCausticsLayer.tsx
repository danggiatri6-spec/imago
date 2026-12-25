import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { QualityPreset } from "../runtime/quality";
import {
  CameraUnderwaterStateMachine,
  UNDERWATER_OPTICAL_PRESETS,
  type UnderwaterCameraState,
  type UnderwaterOpticalPresetId,
  resolveM5CausticsQuality,
} from "./waterM4M5";

export interface UnderwaterAndCausticsLayerProps {
  waterLevelY: number;
  waterEnabled: boolean;
  qualityPreset: QualityPreset;
  opticalPresetId?: UnderwaterOpticalPresetId;
  waveSpeedScale?: number;
  onUnderwaterStateChange?: (state: UnderwaterCameraState) => void;
  sampleWaterSurface?: (x: number, z: number) => number | null;
}

const CAUSTICS_VERT = /* glsl */ `
  varying vec2 vWorldXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CAUSTICS_FRAG = /* glsl */ `
  varying vec2 vWorldXZ;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uTint;

  float causticPattern(vec2 p, float t) {
    vec2 uv = p * 0.42;
    float c1 = sin(uv.x * 3.1 + t * 1.4 + cos(uv.y * 2.7 - t * 1.1));
    float c2 = cos(uv.y * 3.4 - t * 1.6 + sin(uv.x * 2.9 + t * 1.3));
    float ridge = 1.0 - abs(c1 + c2) * 0.5;
    return pow(clamp(ridge, 0.0, 1.0), 4.0);
  }

  void main() {
    float a = causticPattern(vWorldXZ, uTime);
    float b = causticPattern(vWorldXZ * 1.35 + vec2(4.2, -3.1), -uTime * 0.85);
    float val = (a * 0.65 + b * 0.45) * uIntensity;
    float radialFade = 1.0 - smoothstep(14.0, 44.0, length(vWorldXZ));
    float alpha = clamp(val * radialFade * 0.42, 0.0, 0.55);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uTint, alpha);
  }
`;

/**
 * Live 3D Water M4 (Camera Submersion State) + M5 (Wave-Synchronized Seabed Caustics).
 * Automatically turns off caustics projection on Low quality tier.
 */
export function UnderwaterAndCausticsLayer({
  waterLevelY,
  waterEnabled,
  qualityPreset,
  opticalPresetId = "tropical-clear",
  waveSpeedScale = 1.0,
  onUnderwaterStateChange,
  sampleWaterSurface,
}: UnderwaterAndCausticsLayerProps) {
  const { camera } = useThree();
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const causticsMeshRef = useRef<THREE.Mesh | null>(null);
  const stateMachineRef = useRef(new CameraUnderwaterStateMachine(0.08));
  const lastReportRef = useRef<{ underwater: boolean; blend: number }>({ underwater: false, blend: 0 });

  const preset = UNDERWATER_OPTICAL_PRESETS[opticalPresetId];
  const m5Config = resolveM5CausticsQuality(qualityPreset, preset);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: m5Config.causticsIntensity },
      uTint: { value: new THREE.Color("#a5f3fc") },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (matRef.current) {
      matRef.current.uniforms.uIntensity!.value = m5Config.causticsIntensity;
    }
  }, [m5Config.causticsIntensity]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (matRef.current && m5Config.enabled) {
      matRef.current.uniforms.uTime!.value += dt * waveSpeedScale;
    }

    const localWaterY = sampleWaterSurface?.(camera.position.x, camera.position.z) ?? null;
    const effectiveWaterY = localWaterY ?? (waterEnabled ? waterLevelY : -99);
    const next = stateMachineRef.current.update(camera.position.y, effectiveWaterY, dt, preset);
    if (causticsMeshRef.current) {
      const hasWater = localWaterY !== null || waterEnabled;
      causticsMeshRef.current.visible = hasWater && m5Config.enabled;
      const surfaceY = localWaterY ?? waterLevelY;
      causticsMeshRef.current.position.set(camera.position.x, surfaceY - 0.58, camera.position.z);
    }
    if (
      next.isUnderwater !== lastReportRef.current.underwater ||
      Math.abs(next.submersionFactor - lastReportRef.current.blend) > 0.04
    ) {
      lastReportRef.current = { underwater: next.isUnderwater, blend: next.submersionFactor };
      onUnderwaterStateChange?.(next);
    }
  });

  if (!m5Config.enabled) return null;

  return (
    <mesh ref={causticsMeshRef} visible={waterEnabled} position={[0, waterLevelY - 0.58, 0]} raycast={() => null} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
      <planeGeometry args={[92, 92, 1, 1]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={CAUSTICS_VERT}
        fragmentShader={CAUSTICS_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}
