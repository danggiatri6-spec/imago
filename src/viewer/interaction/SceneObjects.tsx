import { useState } from "react";
import { Html } from "@react-three/drei";
import type { ScenePrimitiveSpec } from "../../types";

export interface SceneObjectProps {
  spec: ScenePrimitiveSpec;
  isHighlighted?: boolean;
  onSelect?: (spec: ScenePrimitiveSpec) => void;
}

export function SceneObject({ spec, isHighlighted = false, onSelect }: SceneObjectProps) {
  const [hovered, setHovered] = useState(false);
  const active = hovered || isHighlighted;

  const rotation: [number, number, number] = [
    spec.rotation?.x ?? 0,
    spec.rotation?.y ?? 0,
    spec.rotation?.z ?? 0,
  ];
  const scale: [number, number, number] = [
    spec.scale?.x ?? 1,
    spec.scale?.y ?? 1,
    spec.scale?.z ?? 1,
  ];

  return (
    <mesh
      position={[spec.position.x, spec.position.y, spec.position.z]}
      rotation={rotation}
      scale={scale}
      castShadow
      receiveShadow
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(spec);
      }}
    >
      {spec.type === "box" && <boxGeometry args={[1, 1, 1]} />}
      {spec.type === "sphere" && <sphereGeometry args={[0.7, 32, 32]} />}
      {spec.type === "cylinder" && <cylinderGeometry args={[0.6, 0.6, 1, 24]} />}
      {spec.type === "torus" && <torusGeometry args={[0.8, 0.16, 16, 48]} />}
      {spec.type === "plane" && <planeGeometry args={[1, 1]} />}
      <meshStandardMaterial
        color={active ? "#ffffff" : spec.color}
        metalness={spec.metalness ?? 0.35}
        roughness={spec.roughness ?? 0.35}
        emissive={spec.emissive ?? "#000000"}
        emissiveIntensity={active ? 0.45 : 0.18}
      />
      {hovered && spec.label && (
        <Html distanceFactor={10} position={[0, 1.15, 0]} center>
          <div className="viewer-3d-tag">{spec.label}</div>
        </Html>
      )}
    </mesh>
  );
}
