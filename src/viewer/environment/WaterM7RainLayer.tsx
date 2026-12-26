import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { QualityPreset } from "../runtime/quality";
import type { WeatherMode } from "./environmentConfig";
import { RainSplashSimulator, resolveM7RainBudget } from "./waterM7Rain";
import { WeatherStormAudioEngine, sampleNextStormDelaySec } from "./weatherAudio";
import { SHARED_WET_UNIFORMS } from "./wetSurfaceMaterial";

export interface WaterM7RainLayerProps {
  weather?: WeatherMode;
  rainIntensity: number;
  splashIntensity?: number;
  waterLevelY: number;
  qualityPreset: QualityPreset;
  visible: boolean;
  avatarPosRef: MutableRefObject<THREE.Vector3>;
  sampleGroundHeight?: (x: number, z: number) => number;
  sampleWaterSurface?: (x: number, z: number) => number | null;
  thunderEnabled?: boolean;
  lightningEnabled?: boolean;
}

const MAX_SPLASH_POOL = 42;
const MAX_SPLASH_DROPLETS = 160;
const MAX_RAIN_STREAKS = 900;
const MAX_FAR_RAIN_STREAKS = 420;
const MAX_SNOW_FLAKES = 260;
const MAX_EAVE_DRIPS = 48;

interface DropletState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  groundY: number;
  age: number;
  maxAge: number;
}


interface ShelterBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const SHELTER_IGNORED_PREFIXES = [
  "PlayerAvatarRoot",
  "WorldSkyDome",
  "TerrainSurface",
  "WaterSurface",
  "RiverSplineSurface",
  "UnderwaterAndCausticsLayer",
  "WaterM6InteractionLayer",
  "WaterM7RainLayer",
  "StudioPortraitLights",
  "RemotePeersLayer",
];

function collectShelterBoxes(scene: THREE.Object3D, waterLevelY: number): ShelterBox[] {
  const shelters: ShelterBox[] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  scene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.visible) return;
    let cur: THREE.Object3D | null = mesh;
    while (cur) {
      if (cur.name && SHELTER_IGNORED_PREFIXES.some((pr) => cur!.name.startsWith(pr))) return;
      cur = cur.parent;
    }
    const isTaggedShelter = Boolean(mesh.userData?.rainShelter || mesh.parent?.userData?.rainShelter);
    box.setFromObject(mesh);
    if (box.isEmpty()) return;
    box.getSize(size);
    if (size.x > 26 || size.z > 26) return;
    // Either explicitly tagged as rainShelter, or an overhead roof slab >= 1.6m x 1.6m above head height
    if (isTaggedShelter || (size.x >= 1.6 && size.z >= 1.6 && box.min.y >= waterLevelY + 1.8 && size.y <= 1.8)) {
      shelters.push({
        minX: box.min.x,
        maxX: box.max.x,
        minY: box.min.y,
        maxY: box.max.y,
        minZ: box.min.z,
        maxZ: box.max.z,
      });
    }
  });
  return shelters;
}

function sampleRoofTop(x: number, z: number, shelters: readonly ShelterBox[]): number | null {
  let highest: number | null = null;
  for (let i = 0; i < shelters.length; i++) {
    const s = shelters[i]!;
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
      if (highest === null || s.maxY > highest) {
        highest = s.maxY;
      }
    }
  }
  return highest;
}

/**
 * Water M7: Dual-Layer Velocity-Aligned Rain + Ballistic Crown Splash Droplets + Drifting Snowflakes.
 */
export function WaterM7RainLayer({
  weather = "clear",
  rainIntensity,
  splashIntensity = 1.0,
  waterLevelY,
  qualityPreset,
  visible,
  avatarPosRef,
  sampleGroundHeight,
  sampleWaterSurface,
  thunderEnabled = false,
  lightningEnabled = false,
}: WaterM7RainLayerProps) {
  const budget = resolveM7RainBudget(qualityPreset);
  const scene = useThree((s) => s.scene);
  const shelterBoxesRef = useRef<ShelterBox[]>([]);
  const lastShelterScanRef = useRef<number>(-999);
  const rainLinesRef = useRef<THREE.LineSegments | null>(null);
  const farRainLinesRef = useRef<THREE.LineSegments | null>(null);
  const rainMatRef = useRef<THREE.LineBasicMaterial | null>(null);
  const farRainMatRef = useRef<THREE.LineBasicMaterial | null>(null);
  const snowPointsRef = useRef<THREE.Points | null>(null);
  const dropletPointsRef = useRef<THREE.Points | null>(null);
  const eaveDripPointsRef = useRef<THREE.Points | null>(null);
  const eaveDripCursorRef = useRef(0);
  const eaveDripAccumRef = useRef(0);
  const splashMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const splashMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const splashSimRef = useRef(new RainSplashSimulator(MAX_SPLASH_POOL));
  const splashHeightsRef = useRef<Map<object, number>>(new Map());
  const emitAccumRef = useRef(0);
  const dropletCursorRef = useRef(0);
  const timeRef = useRef(0);
  const stormAudioRef = useRef<WeatherStormAudioEngine | null>(null);
  const lightningTimerRef = useRef<number>(sampleNextStormDelaySec(4, 11));
  const thunderTimerRef = useRef<number>(sampleNextStormDelaySec(5, 13));
  const pendingThunderDelayRef = useRef<number | null>(null);
  const flashAgeRef = useRef<number>(-1);
  const flashLightRef = useRef<THREE.DirectionalLight | null>(null);
  const boltPositions = useMemo(() => new Float32Array(7 * 3), []);
  const boltLineObj = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(boltPositions, 3));
    const mat = new THREE.LineBasicMaterial({ color: "#f0f9ff", transparent: true, opacity: 0.95, depthWrite: false });
    const line = new THREE.Line(geom, mat);
    line.visible = false;
    line.frustumCulled = false;
    return line;
  }, [boltPositions]);
  const boltLineRef = useRef<THREE.Line | null>(null);
  boltLineRef.current = boltLineObj;

  useEffect(() => {
    const engine = new WeatherStormAudioEngine();
    stormAudioRef.current = engine;
    const handleUnlock = () => engine.unlock();
    window.addEventListener("pointerdown", handleUnlock, { passive: true });
    window.addEventListener("keydown", handleUnlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleUnlock);
      window.removeEventListener("keydown", handleUnlock);
      engine.dispose();
      stormAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    stormAudioRef.current?.setRainWeather(visible ? weather : "clear");
  }, [weather, visible]);

  const getImpactHeight = (x: number, z: number) => {
    const localWaterY = sampleWaterSurface?.(x, z);
    const waterY = localWaterY !== null && localWaterY !== undefined && Number.isFinite(localWaterY)
      ? localWaterY
      : waterLevelY;
    const groundY = sampleGroundHeight ? sampleGroundHeight(x, z) : waterY;
    return Math.max(waterY, Number.isFinite(groundY) ? groundY : waterY);
  };

  const isRain = weather === "light-rain" || weather === "heavy-rain" || rainIntensity > 0.05;
  const isSnow = weather === "snow";

  // Near-field crisp rain streaks
  const { rainPositions, rainSpeeds } = useMemo(() => {
    const pos = new Float32Array(MAX_RAIN_STREAKS * 2 * 3);
    const spd = new Float32Array(MAX_RAIN_STREAKS);
    for (let i = 0; i < MAX_RAIN_STREAKS; i++) {
      const x = (Math.random() - 0.5) * 18;
      const y = Math.random() * 16;
      const z = (Math.random() - 0.5) * 18;
      const streakLen = 0.85 + Math.random() * 0.65;
      pos[i * 6] = x;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x - streakLen * 0.16;
      pos[i * 6 + 4] = y + streakLen;
      pos[i * 6 + 5] = z - streakLen * 0.07;
      spd[i] = 21 + Math.random() * 10;
    }
    return { rainPositions: pos, rainSpeeds: spd };
  }, []);

  // Far-field atmospheric misty rain sheet
  const { farRainPositions, farRainSpeeds } = useMemo(() => {
    const pos = new Float32Array(MAX_FAR_RAIN_STREAKS * 2 * 3);
    const spd = new Float32Array(MAX_FAR_RAIN_STREAKS);
    for (let i = 0; i < MAX_FAR_RAIN_STREAKS; i++) {
      const x = (Math.random() - 0.5) * 34;
      const y = Math.random() * 20;
      const z = (Math.random() - 0.5) * 34;
      const streakLen = 1.2 + Math.random() * 0.8;
      pos[i * 6] = x;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x - streakLen * 0.16;
      pos[i * 6 + 4] = y + streakLen;
      pos[i * 6 + 5] = z - streakLen * 0.07;
      spd[i] = 17 + Math.random() * 7;
    }
    return { farRainPositions: pos, farRainSpeeds: spd };
  }, []);

  // Ballistic crown-splash droplet pool
  const { dropletPositions, dropletStates } = useMemo(() => {
    const pos = new Float32Array(MAX_SPLASH_DROPLETS * 3);
    const states: DropletState[] = Array.from({ length: MAX_SPLASH_DROPLETS }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      groundY: 0,
      age: 0,
      maxAge: 0.35,
    }));
    for (let i = 0; i < MAX_SPLASH_DROPLETS; i++) {
      pos[i * 3 + 1] = -999;
    }
    return { dropletPositions: pos, dropletStates: states };
  }, []);

  // Roof-eave dripping droplets (UE5 Apply Dripping Effect)
  const { eaveDripPositions, eaveDripStates } = useMemo(() => {
    const pos = new Float32Array(MAX_EAVE_DRIPS * 3);
    const states: DropletState[] = Array.from({ length: MAX_EAVE_DRIPS }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      groundY: 0,
      age: 0,
      maxAge: 0.9,
    }));
    for (let i = 0; i < MAX_EAVE_DRIPS; i++) {
      pos[i * 3 + 1] = -999;
    }
    return { eaveDripPositions: pos, eaveDripStates: states };
  }, []);

  // Soft drifting snowflakes
  const { snowPositions, snowPhases } = useMemo(() => {
    const pos = new Float32Array(MAX_SNOW_FLAKES * 3);
    const phases = new Float32Array(MAX_SNOW_FLAKES);
    for (let i = 0; i < MAX_SNOW_FLAKES; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 26;
      phases[i] = Math.random() * Math.PI * 2;
    }
    return { snowPositions: pos, snowPhases: phases };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetWet = visible && isRain ? (weather === "heavy-rain" ? 1.0 : 0.65) : 0;
    SHARED_WET_UNIFORMS.uRainWetness.value += (targetWet - SHARED_WET_UNIFORMS.uRainWetness.value) * Math.min(1, dt * 1.4);
    SHARED_WET_UNIFORMS.uTime.value += dt;

    if (!visible || (!isRain && !isSnow && !thunderEnabled && !lightningEnabled)) return;
    timeRef.current += dt;
    const av = avatarPosRef.current;

    if (timeRef.current - lastShelterScanRef.current > 0.75) {
      shelterBoxesRef.current = collectShelterBoxes(scene, waterLevelY);
      lastShelterScanRef.current = timeRef.current;
    }
    const shelters = shelterBoxesRef.current;

    if (isRain && rainLinesRef.current) {
      const posAttr = rainLinesRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const streakCount = Math.min(
        MAX_RAIN_STREAKS,
        Math.round(budget.maxStreaks * (weather === "heavy-rain" ? 1.05 : 0.58)),
      );
      const speedMul = weather === "heavy-rain" ? 1.38 : 0.96;
      const tWind = timeRef.current;
      const gustMul = weather === "heavy-rain" ? 1.25 : 0.72;
      const gustX = (2.6 + Math.sin(tWind * 0.55) * 1.9 + Math.sin(tWind * 1.45) * 0.85) * gustMul;
      const gustZ = (1.0 + Math.cos(tWind * 0.42) * 1.2) * gustMul;
      const tiltX = gustX * 0.055;
      const tiltZ = gustZ * 0.055;

      for (let i = 0; i < streakCount; i++) {
        const s = rainSpeeds[i]! * speedMul;
        const streakLen = weather === "heavy-rain" ? 1.45 : 0.98;
        let x = arr[i * 6]! + gustX * dt;
        let y = arr[i * 6 + 1]! - s * dt;
        let z = arr[i * 6 + 2]! + gustZ * dt;
        const groundY = Math.max(waterLevelY, av.y - 1.5);
        const roofTop = sampleRoofTop(x, z, shelters);
        if (y < groundY - 1.2 || (roofTop !== null && y <= roofTop + 0.15)) {
          y = groundY + 12 + Math.random() * 5;
          x = av.x + (Math.random() - 0.5) * 18;
          z = av.z + (Math.random() - 0.5) * 18;
        }
        arr[i * 6] = x;
        arr[i * 6 + 1] = y;
        arr[i * 6 + 2] = z;
        arr[i * 6 + 3] = x - streakLen * tiltX;
        arr[i * 6 + 4] = y + streakLen;
        arr[i * 6 + 5] = z - streakLen * tiltZ;
      }
      posAttr.needsUpdate = true;

      if (farRainLinesRef.current) {
        const farAttr = farRainLinesRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
        const farArr = farAttr.array as Float32Array;
        const farCount = weather === "heavy-rain" ? MAX_FAR_RAIN_STREAKS : Math.round(MAX_FAR_RAIN_STREAKS * 0.55);
        for (let i = 0; i < farCount; i++) {
          const s = farRainSpeeds[i]! * speedMul;
          const streakLen = weather === "heavy-rain" ? 1.85 : 1.3;
          let x = farArr[i * 6]! + gustX * dt;
          let y = farArr[i * 6 + 1]! - s * dt;
          let z = farArr[i * 6 + 2]! + gustZ * dt;
          const groundY = Math.max(waterLevelY, av.y - 2.0);
          const roofTop = sampleRoofTop(x, z, shelters);
          if (y < groundY - 1.5 || (roofTop !== null && y <= roofTop + 0.15)) {
            y = groundY + 15 + Math.random() * 6;
            x = av.x + (Math.random() - 0.5) * 34;
            z = av.z + (Math.random() - 0.5) * 34;
          }
          farArr[i * 6] = x;
          farArr[i * 6 + 1] = y;
          farArr[i * 6 + 2] = z;
          farArr[i * 6 + 3] = x - streakLen * tiltX;
          farArr[i * 6 + 4] = y + streakLen;
          farArr[i * 6 + 5] = z - streakLen * tiltZ;
        }
        farAttr.needsUpdate = true;
      }

      if (splashIntensity > 0.02) {
        emitAccumRef.current += dt * (16 + rainIntensity * 38) * Math.min(2, splashIntensity);
        while (emitAccumRef.current >= 1) {
          emitAccumRef.current -= 1;
          const sx = av.x + (Math.random() - 0.5) * 18;
          const sz = av.z + (Math.random() - 0.5) * 18;
          const baseGround = getImpactHeight(sx, sz);
          const roofTop = sampleRoofTop(sx, sz, shelters);
          const sy = (roofTop !== null ? Math.max(baseGround, roofTop) : baseGround) + 0.04;
          splashSimRef.current.emit(
            sx,
            sz,
            (0.06 + Math.random() * 0.08) * Math.max(0.5, Math.min(1.4, splashIntensity)),
            0.38,
          );
          const activeList = splashSimRef.current.getActive();
          const newest = activeList[activeList.length - 1];
          if (newest) splashHeightsRef.current.set(newest, sy);

          // Spawn 3 ballistic crown-splash droplets per impact
          const dropCount = qualityPreset === "low" ? 1 : 3;
          for (let d = 0; d < dropCount; d++) {
            const idx = dropletCursorRef.current % MAX_SPLASH_DROPLETS;
            dropletCursorRef.current++;
            const ang = Math.random() * Math.PI * 2;
            const radialSpd = 0.2 + Math.random() * 0.38;
            const st = dropletStates[idx]!;
            st.active = true;
            st.x = sx;
            st.y = sy + 0.02;
            st.z = sz;
            st.vx = Math.cos(ang) * radialSpd;
            st.vy = (0.62 + Math.random() * 0.52) * Math.min(1.3, Math.max(0.65, splashIntensity));
            st.vz = Math.sin(ang) * radialSpd;
            st.groundY = sy;
            st.age = 0;
            st.maxAge = 0.16 + Math.random() * 0.09;
          }
        }
      }
    }

    // Update ballistic crown-splash droplets
    if (dropletPointsRef.current) {
      const dAttr = dropletPointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const dArr = dAttr.array as Float32Array;
      for (let i = 0; i < MAX_SPLASH_DROPLETS; i++) {
        const st = dropletStates[i]!;
        if (!st.active || !isRain || splashIntensity <= 0.02) {
          dArr[i * 3 + 1] = -999;
          continue;
        }
        st.age += dt;
        st.vy -= 9.81 * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.z += st.vz * dt;
        if (st.age >= st.maxAge || st.y < st.groundY) {
          st.active = false;
          dArr[i * 3 + 1] = -999;
        } else {
          dArr[i * 3] = st.x;
          dArr[i * 3 + 1] = st.y;
          dArr[i * 3 + 2] = st.z;
        }
      }
      dAttr.needsUpdate = true;
    }

    // Emit & animate roof-eave dripping droplets along shelter perimeters
    if (isRain && shelters.length > 0) {
      eaveDripAccumRef.current += dt * (weather === "heavy-rain" ? 28 : 14);
      while (eaveDripAccumRef.current >= 1) {
        eaveDripAccumRef.current -= 1;
        const s = shelters[Math.floor(Math.random() * shelters.length)]!;
        const edge = Math.floor(Math.random() * 4);
        let dx = s.minX;
        let dz = s.minZ;
        if (edge === 0) {
          dx = s.minX + Math.random() * (s.maxX - s.minX);
          dz = s.minZ - 0.03;
        } else if (edge === 1) {
          dx = s.minX + Math.random() * (s.maxX - s.minX);
          dz = s.maxZ + 0.03;
        } else if (edge === 2) {
          dx = s.minX - 0.03;
          dz = s.minZ + Math.random() * (s.maxZ - s.minZ);
        } else {
          dx = s.maxX + 0.03;
          dz = s.minZ + Math.random() * (s.maxZ - s.minZ);
        }
        const idx = eaveDripCursorRef.current % MAX_EAVE_DRIPS;
        eaveDripCursorRef.current++;
        const st = eaveDripStates[idx]!;
        st.active = true;
        st.x = dx;
        st.y = s.minY - 0.02;
        st.z = dz;
        st.vx = 0;
        st.vy = -0.35 - Math.random() * 0.4;
        st.vz = 0;
        st.groundY = getImpactHeight(dx, dz);
        st.age = 0;
        st.maxAge = 1.1;
      }
    }

    if (eaveDripPointsRef.current) {
      const edAttr = eaveDripPointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const edArr = edAttr.array as Float32Array;
      for (let i = 0; i < MAX_EAVE_DRIPS; i++) {
        const st = eaveDripStates[i]!;
        if (!st.active || !isRain) {
          edArr[i * 3 + 1] = -999;
          continue;
        }
        st.age += dt;
        st.vy -= 9.81 * dt;
        st.y += st.vy * dt;
        if (st.age >= st.maxAge || st.y <= st.groundY) {
          st.active = false;
          edArr[i * 3 + 1] = -999;
        } else {
          edArr[i * 3] = st.x;
          edArr[i * 3 + 1] = st.y;
          edArr[i * 3 + 2] = st.z;
        }
      }
      edAttr.needsUpdate = true;
    }

    if (isSnow && snowPointsRef.current) {
      const posAttr = snowPointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const flakeCount = qualityPreset === "low" ? 90 : qualityPreset === "medium" ? 170 : MAX_SNOW_FLAKES;
      const t = timeRef.current;

      for (let i = 0; i < flakeCount; i++) {
        const phase = snowPhases[i]!;
        let x = arr[i * 3]! + Math.sin(t * 1.4 + phase) * 0.85 * dt;
        let y = arr[i * 3 + 1]! - (1.45 + (i % 5) * 0.25) * dt;
        let z = arr[i * 3 + 2]! + Math.cos(t * 1.1 + phase) * 0.7 * dt;
        const roofTop = sampleRoofTop(x, z, shelters);
        if (y < getImpactHeight(x, z) - 0.1 || (roofTop !== null && y <= roofTop + 0.1)) {
          y = getImpactHeight(x, z) + 12 + Math.random() * 3;
          x = av.x + (Math.random() - 0.5) * 24;
          z = av.z + (Math.random() - 0.5) * 24;
        }
        arr[i * 3] = x;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = z;
      }
      posAttr.needsUpdate = true;
    }

    const active = splashSimRef.current.step(dt);
    for (let i = 0; i < MAX_SPLASH_POOL; i++) {
      const mesh = splashMeshRefs.current[i];
      const mat = splashMatRefs.current[i];
      if (!mesh || !mat) continue;
      const s = isRain && splashIntensity > 0.02 && i < budget.maxSplashes ? active[i] : undefined;
      if (!s) {
        mesh.visible = false;
        continue;
      }
      const p = s.ageSec / s.maxAgeSec;
      const rad = 0.03 + p * s.maxRadius;
      const sy = splashHeightsRef.current.get(s) ?? waterLevelY + 0.04;
      mesh.visible = true;
      mesh.position.set(s.x, sy, s.z);
      mesh.scale.set(rad, rad, 1);
      mat.opacity = Math.min(0.45, (1 - p) * (1 - p) * 0.4 * Math.max(0.45, rainIntensity) * splashIntensity);
    }

    // Random low-frequency Lightning & Thunder
    if (lightningEnabled) {
      lightningTimerRef.current -= dt;
      if (lightningTimerRef.current <= 0) {
        lightningTimerRef.current = sampleNextStormDelaySec(9, 24);
        flashAgeRef.current = 0;

        // Build jagged bolt in distant sky around avatar
        if (boltLineRef.current) {
          const az = Math.random() * Math.PI * 2;
          const dist = 28 + Math.random() * 18;
          const bx = av.x + Math.cos(az) * dist;
          const bz = av.z + Math.sin(az) * dist;
          const topY = waterLevelY + 26 + Math.random() * 6;
          const attr = boltLineRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          for (let k = 0; k < 7; k++) {
            const frac = k / 6;
            const jitter = k === 0 || k === 6 ? 0 : (Math.random() - 0.5) * 3.2;
            arr[k * 3] = bx + jitter;
            arr[k * 3 + 1] = topY * (1 - frac) + waterLevelY * frac;
            arr[k * 3 + 2] = bz + (k === 0 || k === 6 ? 0 : (Math.random() - 0.5) * 3.2);
          }
          attr.needsUpdate = true;
        }

        if (thunderEnabled) {
          pendingThunderDelayRef.current = 0.7 + Math.random() * 2.1;
        }
      }
    } else {
      flashAgeRef.current = -1;
    }

    if (thunderEnabled) {
      if (pendingThunderDelayRef.current !== null) {
        pendingThunderDelayRef.current -= dt;
        if (pendingThunderDelayRef.current <= 0) {
          pendingThunderDelayRef.current = null;
          stormAudioRef.current?.playThunder(0.24 + Math.random() * 0.62);
        }
      } else if (!lightningEnabled) {
        thunderTimerRef.current -= dt;
        if (thunderTimerRef.current <= 0) {
          thunderTimerRef.current = sampleNextStormDelaySec(10, 26);
          stormAudioRef.current?.playThunder(0.22 + Math.random() * 0.6);
        }
      }
    } else {
      pendingThunderDelayRef.current = null;
    }

    // Animate double-flicker lightning flash & bolt visibility
    if (flashAgeRef.current >= 0) {
      flashAgeRef.current += dt;
      const ft = flashAgeRef.current;
      const pulse =
        ft < 0.07
          ? 1.0
          : ft < 0.13
            ? 0.15
            : ft < 0.21
              ? 0.85
              : ft < 0.34
                ? Math.max(0, 1 - (ft - 0.21) / 0.13) * 0.4
                : 0;
      if (flashLightRef.current) {
        flashLightRef.current.intensity = pulse * 4.2;
      }
      if (rainMatRef.current) {
        const baseOp = weather === "heavy-rain" ? 0.68 : 0.46;
        rainMatRef.current.opacity = Math.min(0.95, baseOp + pulse * 0.3 + Math.sin(timeRef.current * 2.2) * 0.04);
      }
      if (farRainMatRef.current) {
        const baseFarOp = weather === "heavy-rain" ? 0.34 : 0.2;
        farRainMatRef.current.opacity = Math.min(0.75, baseFarOp + pulse * 0.28);
      }
      if (boltLineRef.current) {
        boltLineRef.current.visible = pulse > 0.25;
      }
      if (ft >= 0.36) {
        flashAgeRef.current = -1;
        if (flashLightRef.current) flashLightRef.current.intensity = 0;
        if (boltLineRef.current) boltLineRef.current.visible = false;
      }
    } else {
      if (flashLightRef.current) flashLightRef.current.intensity = 0;
      if (boltLineRef.current) boltLineRef.current.visible = false;
    }
  });

  if (!visible || (!isRain && !isSnow && !thunderEnabled && !lightningEnabled)) return null;

  const activeRainCount = Math.min(
    MAX_RAIN_STREAKS,
    Math.round(budget.maxStreaks * (weather === "heavy-rain" ? 1.05 : 0.58)),
  );
  const activeFarRainCount = weather === "heavy-rain" ? MAX_FAR_RAIN_STREAKS : Math.round(MAX_FAR_RAIN_STREAKS * 0.55);
  const activeSnowCount = qualityPreset === "low" ? 90 : qualityPreset === "medium" ? 170 : MAX_SNOW_FLAKES;

  return (
    <group name="WaterM7RainLayer">
      <directionalLight
        ref={flashLightRef}
        position={[18, 32, 12]}
        color="#e0f2fe"
        intensity={0}
      />
      <primitive object={boltLineObj} />
      {isRain && (
        <>
          <lineSegments ref={rainLinesRef} frustumCulled={false}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={activeRainCount * 2}
                array={rainPositions}
                itemSize={3}
              />
            </bufferGeometry>
            <lineBasicMaterial
              ref={rainMatRef}
              color="#e0f2fe"
              transparent
              opacity={weather === "heavy-rain" ? 0.68 : 0.46}
              depthWrite={false}
            />
          </lineSegments>

          <lineSegments ref={farRainLinesRef} frustumCulled={false}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={activeFarRainCount * 2}
                array={farRainPositions}
                itemSize={3}
              />
            </bufferGeometry>
            <lineBasicMaterial
              ref={farRainMatRef}
              color="#cbd5e1"
              transparent
              opacity={weather === "heavy-rain" ? 0.34 : 0.2}
              depthWrite={false}
            />
          </lineSegments>

          <points ref={dropletPointsRef} frustumCulled={false}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={MAX_SPLASH_DROPLETS}
                array={dropletPositions}
                itemSize={3}
              />
            </bufferGeometry>
            <pointsMaterial
              color="#f0f9ff"
              size={0.036}
              transparent
              opacity={Math.min(0.9, 0.55 * Math.max(0.5, splashIntensity))}
              depthWrite={false}
            />
          </points>
          <points ref={eaveDripPointsRef} frustumCulled={false}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={MAX_EAVE_DRIPS}
                array={eaveDripPositions}
                itemSize={3}
              />
            </bufferGeometry>
            <pointsMaterial
              color="#bae6fd"
              size={0.075}
              transparent
              opacity={0.82}
              depthWrite={false}
            />
          </points>
        </>
      )}

      {isSnow && (
        <points ref={snowPointsRef} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              count={activeSnowCount}
              array={snowPositions}
              itemSize={3}
            />
          </bufferGeometry>
          <pointsMaterial
            color="#f8fafc"
            size={0.14}
            transparent
            opacity={0.82}
            depthWrite={false}
          />
        </points>
      )}

      {Array.from({ length: MAX_SPLASH_POOL }).map((_, idx) => (
        <mesh
          key={`rain-splash-${idx}`}
          ref={(el) => {
            splashMeshRefs.current[idx] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          renderOrder={3}
        >
          <ringGeometry args={[0.82, 1.0, 18]} />
          <meshBasicMaterial
            ref={(el) => {
              splashMatRefs.current[idx] = el;
            }}
            color="#e0f2fe"
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}
