import { useEffect, useMemo, useRef } from "react";
import type { QualityPreset } from "../runtime/quality";
import { applyInstancedTransforms } from "../runtime/lodInstancing";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SpaceTierId } from "./SpaceAndSafetyPanel";
import { InteractiveLamp, type LampBrightnessLevel } from "../environment/InteractiveLamp";
import { createRainyGlassMaterial, createWetStandardMaterial } from "../environment/wetSurfaceMaterial";

export interface SpaceSceneLayerProps {
  spaceTier: SpaceTierId;
  sampleGroundHeight: (x: number, z: number) => number;
  reducedMotion?: boolean;
  qualityPreset?: QualityPreset;
  isNight?: boolean;
  chatroomLampOn?: boolean;
  onToggleChatroomLamp?: () => void;
  onLightNotice?: (notice: string) => void;
  onSitSeat?: (seat: { id: string; label: string; x: number; y: number; z: number; yaw: number }) => void;
}

/**
 * Renders three genuinely distinct 3D architectural environments for the 3-tier space system:
 * - Room: Cozy panoramic seaside personal room (open ceiling for clean top-down view)
 * - Town: Public ACG coastal town square with shops, sakura avenue, crystal fountain & seaside pier
 * - Private Land: Buildable coastal island parcel with glowing boundary beacons, viewing deck & campfire
 */

const SAKURA_TREE_COORDS: ReadonlyArray<[number, number]> = [
  [-8.5, 6.2],
  [8.5, 6.2],
  [-9.5, -9.5],
  [9.5, -9.5],
];

function InstancedSakuraTrees({ qualityPreset }: { qualityPreset: QualityPreset }) {
  const trunkRef = useRef<THREE.InstancedMesh | null>(null);
  const canopyRef = useRef<THREE.InstancedMesh | null>(null);
  const accentRef = useRef<THREE.InstancedMesh | null>(null);

  useEffect(() => {
    if (trunkRef.current) {
      applyInstancedTransforms(
        trunkRef.current,
        SAKURA_TREE_COORDS.map(([tx, tz]) => ({ position: [tx, 1.45, tz] })),
      );
    }
    if (canopyRef.current) {
      applyInstancedTransforms(
        canopyRef.current,
        SAKURA_TREE_COORDS.map(([tx, tz]) => ({ position: [tx, 3.2, tz] })),
      );
    }
    if (accentRef.current) {
      applyInstancedTransforms(
        accentRef.current,
        SAKURA_TREE_COORDS.map(([tx, tz]) => ({ position: [tx + 0.9, 2.8, tz + 0.5] })),
      );
    }
  }, [qualityPreset]);

  const castShadow = qualityPreset !== "low";
  const detail = qualityPreset === "low" ? 0 : 1;

  return (
    <group name="Town_SakuraAvenueInstanced">
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, SAKURA_TREE_COORDS.length]}
        castShadow={castShadow}
      >
        <cylinderGeometry args={[0.22, 0.34, 2.7, qualityPreset === "low" ? 6 : 10]} />
        <meshStandardMaterial color="#6b4226" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, SAKURA_TREE_COORDS.length]}
        castShadow={castShadow}
      >
        <dodecahedronGeometry args={[1.65, detail]} />
        <meshStandardMaterial color="#f9a8d4" roughness={0.85} />
      </instancedMesh>
      {qualityPreset !== "low" && (
        <instancedMesh
          ref={accentRef}
          args={[undefined, undefined, SAKURA_TREE_COORDS.length]}
          castShadow={castShadow}
        >
          <dodecahedronGeometry args={[1.05, detail]} />
          <meshStandardMaterial color="#fbcfe8" roughness={0.85} />
        </instancedMesh>
      )}
    </group>
  );
}

export function SpaceSceneLayer({
  spaceTier,
  sampleGroundHeight,
  reducedMotion = false,
  qualityPreset = "medium",
  isNight = false,
  chatroomLampOn = true,
  onToggleChatroomLamp,
  onLightNotice,
  onSitSeat,
}: SpaceSceneLayerProps) {
  const fountainCrystalRef = useRef<THREE.Mesh | null>(null);
  const campfireGlowRef = useRef<THREE.PointLight | null>(null);

  const wetMaterials = useMemo(
    () => ({
      plazaStone: createWetStandardMaterial({ color: "#e2e8f0", roughness: 0.78, metalness: 0.05 }),
      pierWood: createWetStandardMaterial({ color: "#b47b48", roughness: 0.78 }),
      cabinRoof: createWetStandardMaterial({ color: "#78350f", roughness: 0.78 }),
      cabinUpperRoof: createWetStandardMaterial({ color: "#92400e", roughness: 0.75 }),
      cabinFloor: createWetStandardMaterial({ color: "#b47b48", roughness: 0.72 }),
      cabinWall: createWetStandardMaterial({ color: "#f5efe6", roughness: 0.85 }),
      rainyGlass: createRainyGlassMaterial(),
    }),
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (fountainCrystalRef.current && !reducedMotion) {
      fountainCrystalRef.current.rotation.y = t * 0.9;
      fountainCrystalRef.current.position.y = 2.15 + Math.sin(t * 2.2) * 0.12;
    }
    if (campfireGlowRef.current && !reducedMotion) {
      campfireGlowRef.current.intensity = 2.4 + Math.sin(t * 8.5) * 0.35 + Math.cos(t * 13.0) * 0.2;
    }
  });

  if (spaceTier === "chatroom") {
    const baseY = Math.max(0.02, sampleGroundHeight(0, 1.5));
    return (
      <group name="SpaceScene_Chatroom" position={[0, baseY, 1.5]}>
        {/* Warm Oak Floor (10m x 9m) */}
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[10, 0.16, 9]} />
          <meshStandardMaterial color="#cfa579" roughness={0.6} metalness={0.05} />
        </mesh>

        {/* Soft Woven Rug */}
        <mesh position={[0, 0.17, 0.3]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[5.8, 4.4]} />
          <meshStandardMaterial color="#f5e6d3" roughness={0.94} />
        </mesh>

        {/* Enclosed 4 Walls + Ceiling (密闭空间，外面全黑) */}
        <mesh position={[0, 1.9, -4.4]} castShadow receiveShadow>
          <boxGeometry args={[10, 3.6, 0.22]} />
          <meshStandardMaterial color="#f4efe6" roughness={0.86} />
        </mesh>
        <mesh position={[0, 1.9, 4.4]} castShadow receiveShadow>
          <boxGeometry args={[10, 3.6, 0.22]} />
          <meshStandardMaterial color="#efe9df" roughness={0.86} />
        </mesh>
        <mesh position={[-4.9, 1.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.22, 3.6, 9]} />
          <meshStandardMaterial color="#d8e2dc" roughness={0.88} />
        </mesh>
        <mesh position={[4.9, 1.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.22, 3.6, 9]} />
          <meshStandardMaterial color="#e6dfd3" roughness={0.86} />
        </mesh>
        <mesh position={[0, 3.7, 0]} receiveShadow>
          <boxGeometry args={[10, 0.18, 9]} />
          <meshStandardMaterial color="#f8f5f0" roughness={0.9} />
        </mesh>
        <pointLight position={[0, 3.35, 0]} color="#fff7ed" intensity={1.35} distance={14} decay={1.6} />

        {/* 1. 一张沙发 (Cozy Fabric Sofa with Throw Pillows) */}
        <group
          name="Chatroom_Sofa"
          position={[-2.1, 0.16, -1.4]}
          rotation={[0, 0.35, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSitSeat?.({ id: "chatroom-sofa", label: "Living Room Sofa", x: -2.1, y: baseY + 0.16, z: 0.15, yaw: 0.35 });
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            if (typeof document !== "undefined") document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            if (typeof document !== "undefined") document.body.style.cursor = "auto";
          }}
        >
          {/* Wooden Legs */}
          {[
            [-1.05, 0.09, -0.36],
            [1.05, 0.09, -0.36],
            [-1.05, 0.09, 0.36],
            [1.05, 0.09, 0.36],
          ].map((pos, idx) => (
            <mesh key={idx} position={pos as [number, number, number]} castShadow>
              <cylinderGeometry args={[0.04, 0.03, 0.18, 10]} />
              <meshStandardMaterial color="#78350f" roughness={0.55} />
            </mesh>
          ))}
          {/* Seat Base & Cushion */}
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.3, 0.24, 0.92]} />
            <meshStandardMaterial color="#64748b" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.44, 0.04]} castShadow receiveShadow>
            <boxGeometry args={[2.06, 0.16, 0.82]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.9} />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, 0.72, -0.36]} castShadow receiveShadow>
            <boxGeometry args={[2.3, 0.68, 0.22]} />
            <meshStandardMaterial color="#64748b" roughness={0.85} />
          </mesh>
          {/* Left & Right Armrests */}
          <mesh position={[-1.08, 0.56, 0]} castShadow>
            <boxGeometry args={[0.18, 0.42, 0.92]} />
            <meshStandardMaterial color="#475569" roughness={0.82} />
          </mesh>
          <mesh position={[1.08, 0.56, 0]} castShadow>
            <boxGeometry args={[0.18, 0.42, 0.92]} />
            <meshStandardMaterial color="#475569" roughness={0.82} />
          </mesh>
          {/* Two Throw Pillows */}
          <mesh position={[-0.68, 0.62, -0.14]} rotation={[0.2, 0.25, 0.12]} castShadow>
            <boxGeometry args={[0.42, 0.34, 0.14]} />
            <meshStandardMaterial color="#fda4af" roughness={0.9} />
          </mesh>
          <mesh position={[0.68, 0.62, -0.14]} rotation={[0.2, -0.25, -0.12]} castShadow>
            <boxGeometry args={[0.42, 0.34, 0.14]} />
            <meshStandardMaterial color="#fde68a" roughness={0.9} />
          </mesh>
        </group>

        {/* 2. 一套书桌椅 (Study Desk + Chair Set) */}
        <group name="Chatroom_StudyDeskAndChair" position={[2.0, 0.16, -2.2]}>
          {/* Study Desk Top */}
          <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.9, 0.07, 0.88]} />
            <meshStandardMaterial color="#854d0e" roughness={0.52} />
          </mesh>
          {/* Desk Drawer Unit */}
          <mesh position={[-0.62, 0.61, 0]} castShadow>
            <boxGeometry args={[0.56, 0.24, 0.78]} />
            <meshStandardMaterial color="#713f12" roughness={0.58} />
          </mesh>
          {/* Desk Legs */}
          {[
            [-0.86, 0.38, -0.36],
            [0.86, 0.38, -0.36],
            [-0.86, 0.38, 0.36],
            [0.86, 0.38, 0.36],
          ].map((pos, idx) => (
            <mesh key={idx} position={pos as [number, number, number]} castShadow>
              <boxGeometry args={[0.07, 0.76, 0.07]} />
              <meshStandardMaterial color="#334155" metalness={0.35} roughness={0.45} />
            </mesh>
          ))}
          {/* Open Book on Desk */}
          <mesh position={[-0.08, 0.81, 0.08]} rotation={[0, 0.12, 0]} castShadow>
            <boxGeometry args={[0.42, 0.03, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.85} />
          </mesh>

          {/* Matching Study Chair */}
          <group
            name="Chatroom_StudyChair"
            position={[0.05, 0, 0.82]}
            rotation={[0, Math.PI, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSitSeat?.({ id: "chatroom-chair", label: "Desk Chair", x: 2.05, y: baseY + 0.16, z: 0.12, yaw: Math.PI });
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              if (typeof document !== "undefined") document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              if (typeof document !== "undefined") document.body.style.cursor = "auto";
            }}
          >
            <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.52, 0.07, 0.5]} />
              <meshStandardMaterial color="#b45309" roughness={0.62} />
            </mesh>
            <mesh position={[0, 0.76, -0.22]} castShadow>
              <boxGeometry args={[0.5, 0.54, 0.06]} />
              <meshStandardMaterial color="#92400e" roughness={0.62} />
            </mesh>
            {[
              [-0.21, 0.225, -0.2],
              [0.21, 0.225, -0.2],
              [-0.21, 0.225, 0.2],
              [0.21, 0.225, 0.2],
            ].map((pos, idx) => (
              <mesh key={idx} position={pos as [number, number, number]} castShadow>
                <cylinderGeometry args={[0.025, 0.02, 0.45, 8]} />
                <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.45} />
              </mesh>
            ))}
          </group>

          {/* 3. 一盏台灯 (Interactive Warm Table Lamp on the Desk - Click to adjust brightness & halo) */}
          <group name="Chatroom_TableLamp" position={[0.62, 0.795, -0.18]}>
            <mesh position={[0, 0.02, 0]} castShadow>
              <cylinderGeometry args={[0.12, 0.14, 0.04, 18]} />
              <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.21, 0]} castShadow>
              <cylinderGeometry args={[0.018, 0.022, 0.36, 12]} />
              <meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.3} />
            </mesh>
            <InteractiveLamp
              label="Desk Lamp"
              position={[0, 0.38, 0]}
              bulbRadius={0.055}
              haloScaleMultiplier={0.7}
              initialLevel={(chatroomLampOn ? 2 : 0) as LampBrightnessLevel}
              onLevelChange={(lvl, msg) => {
                if ((lvl === 0) === chatroomLampOn) {
                  onToggleChatroomLamp?.();
                }
                onLightNotice?.(`💡 ${msg}`);
              }}
            >
              <mesh position={[0, 0.04, 0]} castShadow>
                <cylinderGeometry args={[0.11, 0.2, 0.22, 20, 1, true]} />
                <meshStandardMaterial
                  color="#fef3c7"
                  emissive="#fbbf24"
                  emissiveIntensity={0.45}
                  roughness={0.7}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </InteractiveLamp>
          </group>
        </group>
      </group>
    );
  }

  if (spaceTier === "room") {
    const baseY = Math.max(0.02, sampleGroundHeight(0, 2));
    return (
      <group name="SpaceScene_Room" position={[0, baseY, 2]}>
        {/* Warm Oak Floor Deck (14m x 12m) */}
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[14, 0.16, 12]} />
          <meshStandardMaterial color="#d8b288" roughness={0.62} metalness={0.05} />
        </mesh>
        {/* Recessed Warm LED Floor Rim */}
        <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[5.4, 5.55, 48]} />
          <meshStandardMaterial color="#fde68a" emissive="#fbbf24" emissiveIntensity={0.65} />
        </mesh>

        {/* Back Wall with Panoramic Sea-View Window Opening */}
        <mesh position={[-4.8, 2.0, -5.9]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 3.8, 0.24]} />
          <meshStandardMaterial color="#f5efe6" roughness={0.85} />
        </mesh>
        <mesh position={[4.8, 2.0, -5.9]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 3.8, 0.24]} />
          <meshStandardMaterial color="#f5efe6" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.55, -5.9]} castShadow receiveShadow>
          <boxGeometry args={[5.2, 0.9, 0.24]} />
          <meshStandardMaterial color="#f5efe6" roughness={0.85} />
        </mesh>
        <mesh position={[0, 3.65, -5.9]} castShadow receiveShadow>
          <boxGeometry args={[5.2, 0.5, 0.24]} />
          <meshStandardMaterial color="#f5efe6" roughness={0.85} />
        </mesh>
        {/* Panoramic Glass Pane */}
        <mesh position={[0, 2.2, -5.9]}>
          <boxGeometry args={[5.1, 2.4, 0.05]} />
          <meshPhysicalMaterial
            color="#bae6fd"
            transparent
            opacity={0.22}
            roughness={0.08}
            metalness={0.1}
          />
        </mesh>

        {/* Left Accent Wall (Pastel Lavender-Cream) */}
        <mesh position={[-6.9, 2.0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.24, 3.8, 12]} />
          <meshStandardMaterial color="#ede9fe" roughness={0.88} />
        </mesh>
        {/* Right Low Half-Wall (keeps view open for seaside & top-down editing) */}
        <mesh position={[6.9, 0.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.24, 1.1, 12]} />
          <meshStandardMaterial color="#e7dfd5" roughness={0.85} />
        </mesh>
        {/* Sea-view Balcony Railing on Right */}
        <mesh position={[6.9, 1.25, 0]}>
          <boxGeometry args={[0.12, 0.08, 12]} />
          <meshStandardMaterial color="#92400e" roughness={0.5} />
        </mesh>

        {/* Cozy Bed (Back-Left Corner) */}
        <group position={[-4.5, 0.16, -2.8]}>
          <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.6, 0.48, 3.2]} />
            <meshStandardMaterial color="#a16207" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.56, 0.05]} castShadow>
            <boxGeometry args={[2.45, 0.26, 3.05]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.9} />
          </mesh>
          {/* Lavender Quilt */}
          <mesh position={[0, 0.62, 0.45]} castShadow>
            <boxGeometry args={[2.5, 0.2, 2.15]} />
            <meshStandardMaterial color="#a78bfa" roughness={0.85} />
          </mesh>
          {/* Twin Pillows */}
          <mesh position={[-0.6, 0.74, -1.05]} castShadow>
            <boxGeometry args={[0.9, 0.18, 0.55]} />
            <meshStandardMaterial color="#fef3c7" roughness={0.88} />
          </mesh>
          <mesh position={[0.6, 0.74, -1.05]} castShadow>
            <boxGeometry args={[0.9, 0.18, 0.55]} />
            <meshStandardMaterial color="#fce7f3" roughness={0.88} />
          </mesh>
        </group>

        {/* Soft Circular Rug */}
        <mesh position={[0.5, 0.18, 0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[2.4, 36]} />
          <meshStandardMaterial color="#fbcfe8" roughness={0.95} />
        </mesh>

        {/* Creator Desk + Glowing Dual Monitor (Back-Right) */}
        <group position={[4.2, 0.16, -4.4]}>
          <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.4, 0.08, 1.0]} />
            <meshStandardMaterial color="#92400e" roughness={0.55} />
          </mesh>
          {[-1.05, 1.05].map((lx) => (
            <mesh key={lx} position={[lx, 0.39, 0]} castShadow>
              <boxGeometry args={[0.08, 0.78, 0.85]} />
              <meshStandardMaterial color="#475569" metalness={0.4} roughness={0.5} />
            </mesh>
          ))}
          {/* Curved Glowing Monitor */}
          <mesh position={[0, 1.24, -0.22]} castShadow>
            <boxGeometry args={[1.35, 0.68, 0.06]} />
            <meshStandardMaterial color="#1e293b" emissive="#38bdf8" emissiveIntensity={0.45} />
          </mesh>
          {/* Interactive Warm Desk Lamp */}
          <InteractiveLamp
            label="Room Lamp"
            autoNightOn={isNight}
            position={[0.9, 1.08, -0.15]}
            bulbRadius={0.14}
            haloScaleMultiplier={0.85}
            initialLevel={2}
            onLevelChange={(_, msg) => onLightNotice?.(`💡 ${msg}`)}
          />
        </group>

        {/* Bookshelf along Left Wall */}
        <group position={[-6.4, 0.16, 2.2]}>
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.6, 2.3, 2.4]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          {[0.5, 1.1, 1.7].map((sy, idx) => (
            <mesh key={sy} position={[0.08, sy, (idx - 1) * 0.25]} castShadow>
              <boxGeometry args={[0.42, 0.32, 1.6]} />
              <meshStandardMaterial
                color={idx === 0 ? "#60a5fa" : idx === 1 ? "#f472b6" : "#34d399"}
                roughness={0.7}
              />
            </mesh>
          ))}
        </group>

        {/* Potted Plants */}
        {[
          [-5.6, -4.8],
          [5.6, -4.8],
          [-5.8, 4.8],
        ].map(([px, pz], i) => (
          <group key={i} position={[px, 0.16, pz]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <cylinderGeometry args={[0.32, 0.24, 0.56, 14]} />
              <meshStandardMaterial color="#d97706" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.85, 0]} castShadow>
              <dodecahedronGeometry args={[0.52, 1]} />
              <meshStandardMaterial color="#22c55e" roughness={0.85} />
            </mesh>
          </group>
        ))}

        {/* Warm Room Interior Fill Light */}
        <pointLight position={[0, 3.2, -0.5]} color="#ffedd5" intensity={1.8} distance={18} />
      </group>
    );
  }

  if (spaceTier === "town") {
    const centerY = Math.max(0.05, sampleGroundHeight(0, 0));
    return (
      <group name="SpaceScene_Town">
        {/* Central Stone Plaza (24m diameter) */}
        <group position={[0, centerY, 0]}>
          <mesh position={[0, 0.06, 0]} receiveShadow material={wetMaterials.plazaStone}>
            <cylinderGeometry args={[12.5, 13.0, 0.14, 48]} />
          </mesh>
          {/* Glowing Star Plaza Ring */}
          <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[5.2, 5.55, 48]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.85} />
          </mesh>

          {/* Central Crystal Fountain */}
          <group position={[0, 0.12, -2.5]}>
            <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[2.5, 2.8, 0.7, 28]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[2.25, 28]} />
              <meshStandardMaterial
                color="#38bdf8"
                emissive="#0284c7"
                emissiveIntensity={0.5}
                roughness={0.15}
                metalness={0.3}
              />
            </mesh>
            <mesh position={[0, 1.15, 0]} castShadow>
              <cylinderGeometry args={[0.35, 0.55, 1.2, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.45} />
            </mesh>
            <mesh ref={fountainCrystalRef} position={[0, 2.15, 0]} castShadow>
              <octahedronGeometry args={[0.58, 0]} />
              <meshStandardMaterial
                color="#7dd3fc"
                emissive="#38bdf8"
                emissiveIntensity={1.15}
                roughness={0.1}
                metalness={0.2}
              />
            </mesh>
          </group>

          {/* Shop 1: ACG Avatar Boutique (West Side) */}
          <group position={[-10.2, 0.12, -3.5]} rotation={[0, Math.PI / 2.4, 0]}>
            <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
              <boxGeometry args={[5.6, 3.6, 4.0]} />
              <meshStandardMaterial color="#fff1f2" roughness={0.75} />
            </mesh>
            {/* Pink Awning */}
            <mesh position={[0, 3.25, 2.35]} rotation={[0.28, 0, 0]} castShadow>
              <boxGeometry args={[5.8, 0.14, 1.5]} />
              <meshStandardMaterial color="#f472b6" roughness={0.6} />
            </mesh>
            {/* Glowing Shop Window */}
            <mesh position={[0, 1.4, 2.04]}>
              <boxGeometry args={[3.8, 1.9, 0.08]} />
              <meshStandardMaterial color="#fbcfe8" emissive="#ec4899" emissiveIntensity={0.35} />
            </mesh>
            {/* Rooftop Sign */}
            <mesh position={[0, 4.05, 1.6]}>
              <boxGeometry args={[3.4, 0.65, 0.18]} />
              <meshStandardMaterial color="#831843" emissive="#f472b6" emissiveIntensity={0.7} />
            </mesh>
          </group>

          {/* Shop 2: Seaside Cafe & Sweets (East Side) */}
          <group position={[10.2, 0.12, -3.5]} rotation={[0, -Math.PI / 2.4, 0]}>
            <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
              <boxGeometry args={[5.6, 3.6, 4.0]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.75} />
            </mesh>
            {/* Amber Cafe Awning */}
            <mesh position={[0, 3.25, 2.35]} rotation={[0.28, 0, 0]} castShadow>
              <boxGeometry args={[5.8, 0.14, 1.5]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.6} />
            </mesh>
            <mesh position={[0, 1.4, 2.04]}>
              <boxGeometry args={[3.8, 1.9, 0.08]} />
              <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={0.35} />
            </mesh>
            <mesh position={[0, 4.05, 1.6]}>
              <boxGeometry args={[3.4, 0.65, 0.18]} />
              <meshStandardMaterial color="#78350f" emissive="#fbbf24" emissiveIntensity={0.7} />
            </mesh>
          </group>

          {/* Shop 3: Photo & Gacha Stage Arch (North Side) */}
          <group position={[0, 0.12, -10.8]}>
            <mesh position={[0, 0.25, 0]} receiveShadow>
              <boxGeometry args={[8.5, 0.5, 4.2]} />
              <meshStandardMaterial color="#1e1b4b" roughness={0.5} />
            </mesh>
            <mesh position={[-3.6, 2.4, -1.2]} castShadow>
              <cylinderGeometry args={[0.2, 0.22, 4.2, 14]} />
              <meshStandardMaterial color="#a78bfa" emissive="#8b5cf6" emissiveIntensity={0.6} />
            </mesh>
            <mesh position={[3.6, 2.4, -1.2]} castShadow>
              <cylinderGeometry args={[0.2, 0.22, 4.2, 14]} />
              <meshStandardMaterial color="#a78bfa" emissive="#8b5cf6" emissiveIntensity={0.6} />
            </mesh>
            <mesh position={[0, 4.5, -1.2]}>
              <boxGeometry args={[7.8, 0.55, 0.35]} />
              <meshStandardMaterial color="#c084fc" emissive="#a855f7" emissiveIntensity={0.9} />
            </mesh>
          </group>

          {/* 4 Sakura Avenue Trees (InstancedMesh + LOD) */}
          <InstancedSakuraTrees qualityPreset={qualityPreset} />

          {/* Warm Town Streetlamps (Clickable to adjust brightness & halo) */}
          {[
            [-5.2, 8.8],
            [5.2, 8.8],
            [-5.8, -6.2],
            [5.8, -6.2],
          ].map(([lx, lz], idx) => (
            <group key={idx} position={[lx, 0.1, lz]}>
              <mesh position={[0, 1.8, 0]} castShadow>
                <cylinderGeometry args={[0.07, 0.11, 3.6, 10]} />
                <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
              </mesh>
              <InteractiveLamp
                label={`${t("Plaza Lamp #")} ${idx + 1}`}
                autoNightOn={isNight}
                position={[0, 3.7, 0]}
                bulbRadius={0.26}
                haloScaleMultiplier={1.25}
                enablePointLight={idx < 2}
                initialLevel={2}
                onLevelChange={(_, msg) => onLightNotice?.(`💡 ${msg}`)}
              />
            </group>
          ))}

          {/* Walk-In Cozy Rain Shelter Cabin (避雨小屋 - 屋顶防雨防雪，支持进入躲雨与观景) */}
          <group name="Town_RainShelterCabin" position={[6.4, 0.12, 2.2]}>
            {/* Warm Oak Floor Deck (Protected by dry-mask inside cabin) */}
            <mesh position={[0, 0.07, 0]} receiveShadow material={wetMaterials.cabinFloor}>
              <boxGeometry args={[4.2, 0.14, 4.6]} />
            </mesh>
            {/* Back Wall (+X) with Panoramic Window */}
            <mesh position={[2.0, 0.55, 0]} castShadow receiveShadow material={wetMaterials.cabinWall}>
              <boxGeometry args={[0.18, 0.9, 4.6]} />
            </mesh>
            <mesh position={[2.0, 2.75, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.18, 0.7, 4.6]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.85} />
            </mesh>
            <mesh position={[2.0, 1.7, -1.75]} castShadow receiveShadow>
              <boxGeometry args={[0.18, 1.4, 1.1]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.85} />
            </mesh>
            <mesh position={[2.0, 1.7, 1.75]} castShadow receiveShadow>
              <boxGeometry args={[0.18, 1.4, 1.1]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.85} />
            </mesh>
            <mesh position={[2.0, 1.7, 0]} material={wetMaterials.rainyGlass}>
              <boxGeometry args={[0.04, 1.4, 2.4]} />
            </mesh>

            {/* Left & Right Side Walls (-Z, +Z) with Large Viewing Windows */}
            {[-2.2, 2.2].map((wz, wi) => (
              <group key={wi} position={[0, 0, wz]}>
                <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
                  <boxGeometry args={[4.0, 0.9, 0.18]} />
                  <meshStandardMaterial color="#ede9fe" roughness={0.86} />
                </mesh>
                <mesh position={[0, 2.75, 0]} castShadow receiveShadow>
                  <boxGeometry args={[4.0, 0.7, 0.18]} />
                  <meshStandardMaterial color="#ede9fe" roughness={0.86} />
                </mesh>
                <mesh position={[-1.45, 1.7, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.1, 1.4, 0.18]} />
                  <meshStandardMaterial color="#ede9fe" roughness={0.86} />
                </mesh>
                <mesh position={[1.45, 1.7, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.1, 1.4, 0.18]} />
                  <meshStandardMaterial color="#ede9fe" roughness={0.86} />
                </mesh>
                <mesh position={[0, 1.7, 0]} material={wetMaterials.rainyGlass}>
                  <boxGeometry args={[1.8, 1.4, 0.04]} />
                </mesh>
              </group>
            ))}

            {/* Front Wall (-X facing plaza) with 2.2m Wide Open Doorway */}
            <mesh position={[-2.0, 1.6, -1.7]} castShadow receiveShadow material={wetMaterials.cabinWall}>
              <boxGeometry args={[0.18, 3.0, 1.2]} />
            </mesh>
            <mesh position={[-2.0, 1.6, 1.7]} castShadow receiveShadow material={wetMaterials.cabinWall}>
              <boxGeometry args={[0.18, 3.0, 1.2]} />
            </mesh>
            <mesh position={[-2.0, 2.8, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.18, 0.6, 2.2]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.85} />
            </mesh>

            {/* Overhanging Waterproof Roof (Tagged as rainShelter so rain/snow/splashes stay outside) */}
            <mesh
              position={[0, 3.22, 0]}
              castShadow
              receiveShadow
              userData={{ rainShelter: true }}
              material={wetMaterials.cabinRoof}
            >
              <boxGeometry args={[4.9, 0.22, 5.3]} />
            </mesh>
            <mesh
              position={[0, 3.45, 0]}
              castShadow
              userData={{ rainShelter: true }}
              material={wetMaterials.cabinUpperRoof}
            >
              <boxGeometry args={[3.8, 0.24, 4.2]} />
            </mesh>

            {/* Cozy Interior Bench (Click to Sit) */}
            <group
              position={[1.1, 0.14, 0]}
              rotation={[0, -Math.PI / 2, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSitSeat?.({
                  id: "shelter-bench",
                  label: "Rain Shelter Bench",
                  x: 7.5,
                  y: centerY + 0.26,
                  z: 2.2,
                  yaw: -Math.PI / 2,
                });
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                if (typeof document !== "undefined") document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                if (typeof document !== "undefined") document.body.style.cursor = "auto";
              }}
            >
              <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.1, 0.1, 0.56]} />
                <meshStandardMaterial color="#d97706" roughness={0.62} />
              </mesh>
              <mesh position={[-0.85, 0.19, 0]} castShadow>
                <boxGeometry args={[0.12, 0.38, 0.48]} />
                <meshStandardMaterial color="#78350f" roughness={0.75} />
              </mesh>
              <mesh position={[0.85, 0.19, 0]} castShadow>
                <boxGeometry args={[0.12, 0.38, 0.48]} />
                <meshStandardMaterial color="#78350f" roughness={0.75} />
              </mesh>
            </group>

            {/* Interactive Warm Pendant Lamp inside Shelter (Click to adjust brightness & halo) */}
            <mesh position={[0, 2.95, 0]}>
              <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
            </mesh>
            <InteractiveLamp
              label="Cabin Warm Pendant Light"
              autoNightOn={isNight}
              position={[0, 2.68, 0]}
              bulbRadius={0.18}
              haloScaleMultiplier={1.15}
              initialLevel={2}
              onLevelChange={(_, msg) => onLightNotice?.(`💡 ${msg}`)}
            />
          </group>
        </group>

        {/* Seaside Boardwalk Pier extending South toward Ocean */}
        <group position={[0, Math.max(0.18, centerY - 0.1), 19.5]}>
          <mesh position={[0, 0, 0]} castShadow receiveShadow material={wetMaterials.pierWood}>
            <boxGeometry args={[4.4, 0.24, 15.0]} />
          </mesh>
          {[-6, -2, 2, 6].map((pz) => (
            <group key={pz}>
              <mesh position={[-2.05, 0.55, pz]} castShadow>
                <cylinderGeometry args={[0.1, 0.1, 1.1, 8]} />
                <meshStandardMaterial color="#78350f" roughness={0.85} />
              </mesh>
              <mesh position={[2.05, 0.55, pz]} castShadow>
                <cylinderGeometry args={[0.1, 0.1, 1.1, 8]} />
                <meshStandardMaterial color="#78350f" roughness={0.85} />
              </mesh>
              <InteractiveLamp
                label="Pier Left Lamp"
                autoNightOn={isNight}
                position={[-2.05, 1.12, pz]}
                bulbRadius={0.12}
                bulbColor="#bae6fd"
                haloColor="#38bdf8"
                haloScaleMultiplier={0.75}
                enablePointLight={false}
                initialLevel={2}
                onLevelChange={(_, msg) => onLightNotice?.(`💡 ${msg}`)}
              />
              <InteractiveLamp
                label="Pier Right Lamp"
                autoNightOn={isNight}
                position={[2.05, 1.12, pz]}
                bulbRadius={0.12}
                bulbColor="#bae6fd"
                haloColor="#38bdf8"
                haloScaleMultiplier={0.75}
                enablePointLight={false}
                initialLevel={2}
                onLevelChange={(_, msg) => onLightNotice?.(`💡 ${msg}`)}
              />
            </group>
          ))}
        </group>
      </group>
    );
  }

  // Private Land (16m x 16m Buildable Coastal Parcel centered at x=18, z=-12)
  const landCenterY = Math.max(0.1, sampleGroundHeight(18, -12));
  return (
    <group name="SpaceScene_PrivateLand" position={[18, landCenterY, -12]}>
      {/* 4 Glowing Parcel Corner Boundary Beacons (16m x 16m SL Parcel) */}
      {[
        [-8, -8],
        [8, -8],
        [-8, 8],
        [8, 8],
      ].map(([bx, bz], idx) => (
        <group key={idx} position={[bx, 0, bz]}>
          <mesh position={[0, 1.1, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.16, 2.2, 10]} />
            <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.4} />
          </mesh>
          <mesh position={[0, 2.35, 0]}>
            <octahedronGeometry args={[0.28, 0]} />
            <meshStandardMaterial color="#34d399" emissive="#10b981" emissiveIntensity={1.3} />
          </mesh>
        </group>
      ))}

      {/* Subtle Glowing Parcel Perimeter Strip */}
      {[
        { pos: [0, 0.08, -8] as [number, number, number], size: [16, 0.05, 0.14] as [number, number, number] },
        { pos: [0, 0.08, 8] as [number, number, number], size: [16, 0.05, 0.14] as [number, number, number] },
        { pos: [-8, 0.08, 0] as [number, number, number], size: [0.14, 0.05, 16] as [number, number, number] },
        { pos: [8, 0.08, 0] as [number, number, number], size: [0.14, 0.05, 16] as [number, number, number] },
      ].map((edge, idx) => (
        <mesh key={idx} position={edge.pos}>
          <boxGeometry args={edge.size} />
          <meshStandardMaterial color="#6ee7b7" emissive="#10b981" emissiveIntensity={0.65} transparent opacity={0.75} />
        </mesh>
      ))}

      {/* Elevated Cedar Viewing Deck overlooking East Coast */}
      <group position={[4.5, 0.14, -4.5]}>
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.2, 0.22, 5.2]} />
          <meshStandardMaterial color="#b47b48" roughness={0.72} />
        </mesh>
        {/* Pergola Posts */}
        {[
          [-2.8, -2.3],
          [2.8, -2.3],
          [-2.8, 2.3],
          [2.8, 2.3],
        ].map(([px, pz], i) => (
          <mesh key={i} position={[px, 1.5, pz]} castShadow>
            <boxGeometry args={[0.18, 2.8, 0.18]} />
            <meshStandardMaterial color="#78350f" roughness={0.78} />
          </mesh>
        ))}
        {/* Open Pergola Crossbeams */}
        {[-1.8, -0.6, 0.6, 1.8].map((bz) => (
          <mesh key={bz} position={[0, 2.95, bz]} castShadow>
            <boxGeometry args={[6.0, 0.12, 0.16]} />
            <meshStandardMaterial color="#92400e" roughness={0.75} />
          </mesh>
        ))}
      </group>

      {/* Cozy Campfire Pit & Log Benches */}
      <group position={[-4.2, 0.08, 3.6]}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i / 8) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72]} castShadow>
              <dodecahedronGeometry args={[0.24, 0]} />
              <meshStandardMaterial color="#64748b" roughness={0.92} />
            </mesh>
          );
        })}
        <mesh position={[0, 0.35, 0]}>
          <coneGeometry args={[0.36, 0.75, 8]} />
          <meshStandardMaterial color="#fb923c" emissive="#f97316" emissiveIntensity={1.6} />
        </mesh>
        <pointLight ref={campfireGlowRef} position={[0, 1.0, 0]} color="#fb923c" intensity={2.4} distance={14} />
        {/* Log Benches */}
        <mesh position={[0, 0.25, 1.9]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.22, 0.22, 2.2, 10]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
        <mesh position={[-1.9, 0.25, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.22, 2.2, 10]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      </group>

      {/* Land-Deed Welcome Mailbox Sign */}
      <group position={[-6.5, 0.08, -6.2]}>
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, 1.5, 8]} />
          <meshStandardMaterial color="#78350f" roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.55, 0]} castShadow>
          <boxGeometry args={[1.35, 0.65, 0.14]} />
          <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={0.25} />
        </mesh>
      </group>
    </group>
  );
}
