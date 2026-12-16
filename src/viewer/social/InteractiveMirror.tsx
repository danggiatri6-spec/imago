import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

export type MirrorQualityMode = "high" | "low" | "off";

export interface InteractiveMirrorProps {
  mode: MirrorQualityMode;
  position: [number, number, number];
  rotationY?: number;
  onToggleMode?: () => void;
}

/**
 * VRChat-inspired in-world real-time planar mirror ("Mirror Dwellers" centerpiece)
 * with High (1024px) / Low (512px) / Off quality control and studio rim lighting.
 */
export function InteractiveMirror({
  mode,
  position,
  rotationY = 0,
  onToggleMode,
}: InteractiveMirrorProps) {
  const textureSize = mode === "high" ? 1024 : 512;

  const reflector = useMemo(() => {
    if (mode === "off") return null;
    const geom = new THREE.PlaneGeometry(2.6, 2.7);
    const ref = new Reflector(geom, {
      clipBias: 0.003,
      textureWidth: textureSize,
      textureHeight: textureSize,
      color: 0xd8e2ec,
    });
    ref.position.set(0, 1.48, 0.06);
    return ref;
  }, [mode, textureSize]);

  useEffect(() => {
    return () => {
      if (!reflector) return;
      reflector.geometry.dispose();
      if (Array.isArray(reflector.material)) {
        reflector.material.forEach((m) => m.dispose());
      } else {
        reflector.material.dispose();
      }
      reflector.getRenderTarget().dispose();
    };
  }, [reflector]);

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      name="WorldInteractiveMirror"
      onClick={(e) => {
        e.stopPropagation();
        onToggleMode?.();
      }}
    >
      {/* Sleek metallic studio mirror housing */}
      <mesh position={[0, 1.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.82, 2.92, 0.09]} />
        <meshStandardMaterial color="#121926" roughness={0.32} metalness={0.6} />
      </mesh>

      {/* Top & side soft studio fill-light strips */}
      <mesh position={[0, 2.94, 0.05]}>
        <boxGeometry args={[2.72, 0.05, 0.04]} />
        <meshStandardMaterial
          color={mode === "off" ? "#475569" : "#93c5fd"}
          emissive={mode === "off" ? "#0f172a" : "#7dd3fc"}
          emissiveIntensity={mode === "off" ? 0.1 : 1.35}
        />
      </mesh>
      <mesh position={[-1.4, 1.48, 0.05]}>
        <boxGeometry args={[0.04, 2.82, 0.04]} />
        <meshStandardMaterial
          color={mode === "off" ? "#475569" : "#f9a8d4"}
          emissive={mode === "off" ? "#0f172a" : "#f472b6"}
          emissiveIntensity={mode === "off" ? 0.1 : 0.9}
        />
      </mesh>
      <mesh position={[1.4, 1.48, 0.05]}>
        <boxGeometry args={[0.04, 2.82, 0.04]} />
        <meshStandardMaterial
          color={mode === "off" ? "#475569" : "#a5f3fc"}
          emissive={mode === "off" ? "#0f172a" : "#38bdf8"}
          emissiveIntensity={mode === "off" ? 0.1 : 0.9}
        />
      </mesh>

      {/* Weighted pedestal */}
      <mesh position={[0, 0.06, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[2.94, 0.12, 0.48]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.4} />
      </mesh>

      {reflector ? (
        <primitive object={reflector} />
      ) : (
        <mesh position={[0, 1.48, 0.055]}>
          <planeGeometry args={[2.6, 2.7]} />
          <meshStandardMaterial color="#0f172a" roughness={0.22} metalness={0.85} />
        </mesh>
      )}
    </group>
  );
}
