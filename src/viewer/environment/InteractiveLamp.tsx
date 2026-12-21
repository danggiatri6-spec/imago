import { useEffect, useMemo, useState } from "react";
import { t } from "../../i18n";
import * as THREE from "three";

export type LampBrightnessLevel = 0 | 1 | 2 | 3;

export const LAMP_LEVEL_LABELS: Record<LampBrightnessLevel, string> = {
  0: "Off",
  1: "Dim",
  2: "Bright",
  3: "Intense",
};

const LEVEL_LIGHT_INTENSITY: Record<LampBrightnessLevel, number> = {
  0: 0,
  1: 2.4,
  2: 5.5,
  3: 10.0,
};

const LEVEL_LIGHT_DISTANCE: Record<LampBrightnessLevel, number> = {
  0: 0,
  1: 9.0,
  2: 14.0,
  3: 20.0,
};

const LEVEL_EMISSIVE: Record<LampBrightnessLevel, number> = {
  0: 0.05,
  1: 0.65,
  2: 1.45,
  3: 2.6,
};

const LEVEL_HALO_OPACITY: Record<LampBrightnessLevel, number> = {
  0: 0,
  1: 0.24,
  2: 0.46,
  3: 0.72,
};

const LEVEL_HALO_SCALE: Record<LampBrightnessLevel, number> = {
  0: 0.1,
  1: 1.15,
  2: 1.8,
  3: 2.65,
};

let sharedHaloTexture: THREE.CanvasTexture | null = null;

function getSharedHaloTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (sharedHaloTexture) return sharedHaloTexture;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 250, 224, 1.0)");
  grad.addColorStop(0.22, "rgba(253, 224, 130, 0.72)");
  grad.addColorStop(0.55, "rgba(251, 191, 36, 0.24)");
  grad.addColorStop(1, "rgba(251, 191, 36, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  sharedHaloTexture = tex;
  return tex;
}

export interface InteractiveLampProps {
  name?: string;
  label?: string;
  position: [number, number, number];
  bulbRadius?: number;
  bulbColor?: string;
  haloColor?: string;
  haloScaleMultiplier?: number;
  enablePointLight?: boolean;
  autoNightOn?: boolean;
  initialLevel?: LampBrightnessLevel;
  controlledLevel?: LampBrightnessLevel;
  onLevelChange?: (level: LampBrightnessLevel, levelLabel: string) => void;
  children?: React.ReactNode;
}

/**
 * Clickable 3D light fixture that cycles brightness & soft radial glow/halo across 4 levels:
 * 关灯 -> 微光 -> 明亮 -> 强光.
 */
export function InteractiveLamp({
  name,
  label = "Lamp",
  position,
  bulbRadius = 0.22,
  bulbColor = "#fef9c3",
  haloColor = "#fde68a",
  haloScaleMultiplier = 1,
  enablePointLight = true,
  autoNightOn,
  initialLevel = 2,
  controlledLevel,
  onLevelChange,
  children,
}: InteractiveLampProps) {
  const [internalLevel, setInternalLevel] = useState<LampBrightnessLevel>(
    autoNightOn !== undefined ? (autoNightOn ? 2 : 0) : initialLevel,
  );

  useEffect(() => {
    if (autoNightOn === undefined) return;
    setInternalLevel(autoNightOn ? 2 : 0);
  }, [autoNightOn]);
  const level = controlledLevel ?? internalLevel;
  const haloTex = useMemo(() => getSharedHaloTexture(), []);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.cursor = "auto";
      }
    };
  }, []);

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    const next = (((level + 1) % 4) as LampBrightnessLevel);
    if (controlledLevel === undefined) {
      setInternalLevel(next);
    }
    onLevelChange?.(next, `${t(label)}: ${t(LAMP_LEVEL_LABELS[next])}`);
  };

  const haloScale = LEVEL_HALO_SCALE[level] * haloScaleMultiplier;
  const haloOpacity = LEVEL_HALO_OPACITY[level];

  return (
    <group
      name={name}
      position={position}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (typeof document !== "undefined") document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        if (typeof document !== "undefined") document.body.style.cursor = "auto";
      }}
    >
      {children}
      <mesh>
        <sphereGeometry args={[bulbRadius, 14, 14]} />
        <meshStandardMaterial
          color={level === 0 ? "#94a3b8" : bulbColor}
          emissive={level === 0 ? "#000000" : haloColor}
          emissiveIntensity={LEVEL_EMISSIVE[level]}
          roughness={0.25}
        />
      </mesh>
      {level > 0 && haloTex && (
        <sprite scale={[haloScale, haloScale, 1]} renderOrder={5} raycast={() => null}>
          <spriteMaterial
            map={haloTex}
            color={haloColor}
            transparent
            opacity={haloOpacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      )}
      {level > 0 && enablePointLight && (
        <pointLight
          color={haloColor}
          intensity={LEVEL_LIGHT_INTENSITY[level]}
          distance={LEVEL_LIGHT_DISTANCE[level]}
          decay={1.45}
          castShadow
          shadow-mapSize={[512, 512]}
          shadow-bias={-0.0006}
          shadow-normalBias={0.02}
        />
      )}
    </group>
  );
}
