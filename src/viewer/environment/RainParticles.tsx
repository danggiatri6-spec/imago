import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { QualityPreset } from "../runtime/quality";

export interface RainParticlesProps {
  intensity?: number;
  areaSize?: number;
  qualityPreset?: QualityPreset;
  reducedMotion?: boolean;
}

/**
 * Single-draw-call GPU falling rain streaks for rain-ground mode.
 * Automatically scales drop count by quality preset and disposes GPU buffers cleanly.
 */
export function RainParticles({
  intensity = 0.85,
  areaSize = 36,
  qualityPreset = "medium",
  reducedMotion = false,
}: RainParticlesProps) {
  const lineRef = useRef<THREE.LineSegments | null>(null);
  const baseCount = qualityPreset === "high" ? 900 : qualityPreset === "medium" ? 500 : 220;
  const count = Math.max(0, Math.round(baseCount * intensity));

  const { geometry, material, velocities } = useMemo(() => {
    const positions = new Float32Array(count * 2 * 3);
    const vels = new Float32Array(count);
    const half = areaSize * 0.5;
    const streakLen = 0.55;

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * areaSize;
      const y = Math.random() * 14;
      const z = (Math.random() - 0.5) * areaSize;
      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x - 0.05;
      positions[idx + 4] = y - streakLen;
      positions[idx + 5] = z;
      vels[i] = 11 + Math.random() * 6;
      // Suppress unused warning on half
      if (Math.abs(x) > half + 1) positions[idx] = 0;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: "#b9e8df",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    return { geometry: geom, material: mat, velocities: vels };
  }, [count, areaSize]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    if (count === 0) return;
    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.08) * (reducedMotion ? 0.25 : 1);
    const streakLen = 0.55;

    for (let i = 0; i < count; i++) {
      const idx = i * 6;
      const fall = velocities[i] * dt;
      let y = arr[idx + 1] - fall;
      if (y < 0) {
        y = 13 + Math.random() * 2;
      }
      arr[idx + 1] = y;
      arr[idx + 4] = y - streakLen;
    }
    attr.needsUpdate = true;
  });

  if (count === 0) return null;

  return (
    <lineSegments
      ref={lineRef}
      name="WorldRainStreaks"
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}
