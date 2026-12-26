import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { QualityPreset } from "../runtime/quality";
import {
  DEFAULT_BOAT_BUOYANCY,
  WaterRippleSimulator,
  sampleSimpleWaveHeight,
  stepBuoyantBody,
  type BuoyantBodyState,
} from "./waterM6Buoyancy";

export interface WaterM6InteractionLayerProps {
  waterEnabled: boolean;
  waterLevelY: number;
  waveHeight: number;
  waveSpeed: number;
  qualityPreset: QualityPreset;
  visible: boolean;
  avatarPosRef: MutableRefObject<THREE.Vector3>;
  sampleWaterSurface?: (x: number, z: number) => number | null;
}

const MAX_RIPPLE_MESHES = 20;
const MAX_WAKE_FOAM = 48;

interface WakeFoamParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
}

const RIPPLE_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIPPLE_FRAGMENT_SHADER = `
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;

    float ang = atan(vUv.y, vUv.x);
    float organic = 1.0 + 0.025 * sin(ang * 4.0 + uTime * 1.8) + 0.015 * cos(ang * 7.0 - uTime * 1.3);
    float nr = r * organic;

    // Gentle, wide-feathered concentric wave crests
    float wave1 = exp(-pow((nr - 0.80) * 6.5, 2.0));
    float wave2 = exp(-pow((nr - 0.50) * 5.5, 2.0)) * 0.45;
    float crest = clamp(wave1 + wave2, 0.0, 1.0);

    // Smooth fade-in and fade-out across lifecycle + soft outer edge
    float lifeFade = sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);
    float edgeFade = 1.0 - smoothstep(0.72, 1.0, r);
    float alpha = crest * edgeFade * lifeFade * uOpacity;
    if (alpha < 0.006) discard;

    vec3 highlightCol = mix(vec3(0.72, 0.90, 0.96), vec3(0.92, 0.97, 1.0), wave1 * 0.6);
    gl_FragColor = vec4(highlightCol, alpha);
  }
`;

function createSoftFoamTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(240, 249, 255, 0.85)");
  grad.addColorStop(0.42, "rgba(224, 242, 254, 0.35)");
  grad.addColorStop(1, "rgba(224, 242, 254, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Water M6: Subtle Procedural Wake Ripples + Soft Feathered Wake Foam + 4-Point Buoyant Rowboat & Swim Ring.
 */
export function WaterM6InteractionLayer({
  waterEnabled,
  waterLevelY,
  waveHeight,
  waveSpeed,
  qualityPreset,
  visible,
  avatarPosRef,
  sampleWaterSurface,
}: WaterM6InteractionLayerProps) {
  const boatGroupRef = useRef<THREE.Group | null>(null);
  const floatRingRef = useRef<THREE.Mesh | null>(null);
  const rippleMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const wakeFoamPointsRef = useRef<THREE.Points | null>(null);

  const simRef = useRef(new WaterRippleSimulator(MAX_RIPPLE_MESHES));
  const timeRef = useRef(0);
  const lastAvatarRippleRef = useRef({ x: 0, z: 0, t: 0 });
  const lastBoatRippleT = useRef(0);
  const foamCursorRef = useRef(0);

  const showBuoyantProps = waterEnabled ||
    (sampleWaterSurface?.(11.5, -10.5) !== null && sampleWaterSurface?.(11.5, -10.5) !== undefined) ||
    (sampleWaterSurface?.(7.4, -8.2) !== null && sampleWaterSurface?.(7.4, -8.2) !== undefined);

  const softFoamTexture = useMemo(() => createSoftFoamTexture(), []);
  useEffect(() => {
    return () => {
      softFoamTexture?.dispose();
    };
  }, [softFoamTexture]);

  const rippleMaterials = useMemo(
    () =>
      Array.from({ length: MAX_RIPPLE_MESHES }, () =>
        new THREE.ShaderMaterial({
          uniforms: {
            uProgress: { value: 0 },
            uOpacity: { value: 0 },
            uTime: { value: 0 },
          },
          vertexShader: RIPPLE_VERTEX_SHADER,
          fragmentShader: RIPPLE_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          side: THREE.DoubleSide,
        }),
      ),
    [],
  );

  const { foamPositions, foamStates } = useMemo(() => {
    const pos = new Float32Array(MAX_WAKE_FOAM * 3);
    const states: WakeFoamParticle[] = Array.from({ length: MAX_WAKE_FOAM }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vz: 0,
      age: 0,
      maxAge: 0.65,
    }));
    for (let i = 0; i < MAX_WAKE_FOAM; i++) {
      pos[i * 3 + 1] = -999;
    }
    return { foamPositions: pos, foamStates: states };
  }, []);

  const boatStateRef = useRef<BuoyantBodyState>({
    x: 11.5,
    y: waterLevelY + 0.14,
    z: -10.5,
    vy: 0,
    pitch: 0,
    roll: 0,
    yaw: 0.55,
  });

  const ringStateRef = useRef<BuoyantBodyState>({
    x: 7.4,
    y: waterLevelY + 0.08,
    z: -8.2,
    vy: 0,
    pitch: 0,
    roll: 0,
    yaw: 0,
  });

  useFrame((_, delta) => {
    if (!visible) return;
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;

    const sampleY = (x: number, z: number) =>
      sampleSimpleWaveHeight(x, z, waterLevelY, t, waveHeight, Math.max(0.2, waveSpeed));
    const sampleSurfaceY = (x: number, z: number): number | null => {
      const local = sampleWaterSurface?.(x, z);
      if (local !== null && local !== undefined && Number.isFinite(local)) return local;
      return waterEnabled ? sampleY(x, z) : null;
    };
    const stepBuoyantOnAvailableWater = (
      state: BuoyantBodyState,
      buoyancy: typeof DEFAULT_BOAT_BUOYANCY,
    ) => {
      const centerWaterY = sampleSurfaceY(state.x, state.z);
      if (centerWaterY === null) return state;
      return stepBuoyantBody(state, dt, (x, z) => {
        const localWaterY = sampleWaterSurface?.(x, z);
        if (localWaterY !== null && localWaterY !== undefined && Number.isFinite(localWaterY)) {
          return localWaterY;
        }
        return waterEnabled ? sampleY(x, z) : centerWaterY;
      }, buoyancy);
    };

    boatStateRef.current = stepBuoyantOnAvailableWater(boatStateRef.current, DEFAULT_BOAT_BUOYANCY);
    if (boatGroupRef.current) {
      const b = boatStateRef.current;
      boatGroupRef.current.position.set(b.x, b.y, b.z);
      boatGroupRef.current.rotation.set(b.pitch, b.yaw, b.roll);
    }

    ringStateRef.current = stepBuoyantOnAvailableWater(ringStateRef.current, {
      halfLength: 0.55,
      halfWidth: 0.55,
      draftOffset: 0.06,
      buoyancyStiffness: 22,
      verticalDamping: 5.5,
      gravity: 9.81,
    });
    if (floatRingRef.current) {
      const r = ringStateRef.current;
      floatRingRef.current.position.set(r.x, r.y, r.z);
      floatRingRef.current.rotation.set(Math.PI / 2 + r.pitch, r.roll, r.yaw);
    }

    // Spawn subtle, organic wake ripples + soft dispersed foam puffs when avatar wades in water
    const av = avatarPosRef.current;
    const dx = av.x - lastAvatarRippleRef.current.x;
    const dz = av.z - lastAvatarRippleRef.current.z;
    const movedDist = Math.hypot(dx, dz);
    if (
      sampleSurfaceY(av.x, av.z) !== null && av.y <= (sampleSurfaceY(av.x, av.z) ?? waterLevelY) + 0.35 &&
      (movedDist > 0.32 || t - lastAvatarRippleRef.current.t > 0.95)
    ) {
      const movingFast = movedDist > 0.32;
      simRef.current.spawn(
        av.x + (Math.random() - 0.5) * 0.14,
        av.z + (Math.random() - 0.5) * 0.14,
        movingFast ? 1.15 : 0.75,
        movingFast ? 1.28 : 0.95,
        movingFast ? 1.55 : 1.35,
      );
      if (movingFast) {
        const dirX = dx / movedDist;
        const dirZ = dz / movedDist;
        const perpX = -dirZ;
        const perpZ = dirX;
        const side = foamCursorRef.current % 2 === 0 ? -1 : 1;
        const idx = foamCursorRef.current % MAX_WAKE_FOAM;
        foamCursorRef.current++;
        const f = foamStates[idx]!;
        f.active = true;
        f.x = av.x - dirX * 0.22 + perpX * side * (0.14 + Math.random() * 0.16);
        f.z = av.z - dirZ * 0.22 + perpZ * side * (0.14 + Math.random() * 0.16);
        f.y = (sampleSurfaceY(f.x, f.z) ?? -999) + 0.012;
        f.vx = (-dirX * 0.18 + perpX * side * 0.32) + (Math.random() - 0.5) * 0.18;
        f.vz = (-dirZ * 0.18 + perpZ * side * 0.32) + (Math.random() - 0.5) * 0.18;
        f.age = 0;
        f.maxAge = 0.5 + Math.random() * 0.28;
      }
      lastAvatarRippleRef.current = { x: av.x, z: av.z, t };
    }

    // Update soft wake foam particles
    if (wakeFoamPointsRef.current) {
      const fAttr = wakeFoamPointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const fArr = fAttr.array as Float32Array;
      for (let i = 0; i < MAX_WAKE_FOAM; i++) {
        const f = foamStates[i]!;
        if (!f.active) {
          fArr[i * 3 + 1] = -999;
          continue;
        }
        f.age += dt;
        if (f.age >= f.maxAge) {
          f.active = false;
          fArr[i * 3 + 1] = -999;
        } else {
          f.x += f.vx * dt;
          f.z += f.vz * dt;
          f.vx *= 0.92;
          f.vz *= 0.92;
          f.y = (sampleSurfaceY(f.x, f.z) ?? -999) + 0.012;
          fArr[i * 3] = f.x;
          fArr[i * 3 + 1] = f.y;
          fArr[i * 3 + 2] = f.z;
        }
      }
      fAttr.needsUpdate = true;
    }

    // Periodic gentle wake ripple under buoyant boat
    if (sampleSurfaceY(boatStateRef.current.x, boatStateRef.current.z) !== null && t - lastBoatRippleT.current > 2.4) {
      simRef.current.spawn(boatStateRef.current.x, boatStateRef.current.z, 0.55, 1.8, 1.9);
      lastBoatRippleT.current = t;
    }

    const active = simRef.current.step(dt);
    const rippleCap = qualityPreset === "low" ? 4 : MAX_RIPPLE_MESHES;
    for (let i = 0; i < MAX_RIPPLE_MESHES; i++) {
      const mesh = rippleMeshRefs.current[i];
      const mat = rippleMaterials[i];
      if (!mesh || !mat) continue;
      const r = i < rippleCap ? active[i] : undefined;
      if (!r) {
        mesh.visible = false;
        continue;
      }
      const rad = WaterRippleSimulator.sampleRadius(r);
      const sampledSurface = sampleSurfaceY(r.x, r.z);
      if (sampledSurface === null) {
        mesh.visible = false;
        continue;
      }
      const surfaceY = sampledSurface + 0.016;
      mesh.visible = true;
      mesh.position.set(r.x, surfaceY, r.z);
      mesh.scale.set(rad, rad, 1);
      mat.uniforms.uProgress.value = r.ageSec / r.maxAgeSec;
      mat.uniforms.uOpacity.value = Math.min(0.24, WaterRippleSimulator.sampleOpacity(r) * 0.42);
      mat.uniforms.uTime.value = t;
    }
  });

  if (!visible) return null;

  return (
    <group name="WaterM6InteractionLayer">
      {showBuoyantProps && <>
      {/* Buoyant Cozy ACG Wooden Rowboat */}
      <group ref={boatGroupRef} position={[11.5, waterLevelY + 0.14, -10.5]} name="BuoyantRowboat">
        <mesh castShadow receiveShadow position={[0, 0.08, 0]}>
          <boxGeometry args={[1.38, 0.34, 3.05]} />
          <meshStandardMaterial color="#b47449" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.24, 0]}>
          <boxGeometry args={[1.18, 0.08, 2.65]} />
          <meshStandardMaterial color="#7c4a2b" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.28, -0.45]}>
          <boxGeometry args={[1.22, 0.07, 0.36]} />
          <meshStandardMaterial color="#d49b6a" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.28, 0.55]}>
          <boxGeometry args={[1.22, 0.07, 0.36]} />
          <meshStandardMaterial color="#d49b6a" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.62, 1.38]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#f59e0b"
            emissiveIntensity={1.2}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* Buoyant Pastel Swim Ring */}
      <mesh
        ref={floatRingRef}
        position={[7.4, waterLevelY + 0.08, -8.2]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
        name="BuoyantSwimRing"
      >
        <torusGeometry args={[0.52, 0.17, 12, 24]} />
        <meshStandardMaterial color="#fb7185" roughness={0.35} metalness={0.05} />
      </mesh>
      </>}

      {/* Soft Feathered Wake Foam Puffs */}
      <points ref={wakeFoamPointsRef} frustumCulled={false} renderOrder={3}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={MAX_WAKE_FOAM}
            array={foamPositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          color="#e0f2fe"
          map={softFoamTexture ?? undefined}
          size={0.28}
          transparent
          opacity={0.24}
          depthWrite={false}
          alphaTest={0.01}
        />
      </points>

      {/* Subtle Procedural Wake Ripples */}
      {Array.from({ length: MAX_RIPPLE_MESHES }).map((_, idx) => (
        <mesh
          key={`ripple-${idx}`}
          ref={(el) => {
            rippleMeshRefs.current[idx] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          renderOrder={2}
          material={rippleMaterials[idx]}
        >
          <planeGeometry args={[1.65, 1.65]} />
        </mesh>
      ))}
    </group>
  );
}
