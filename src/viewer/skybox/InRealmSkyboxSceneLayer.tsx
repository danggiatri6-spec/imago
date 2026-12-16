import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { loadSimAssetPackForRuntime } from "../assets/simAssetRuntimeLoader";
import skyboxGoldenUrl from "./assets/skybox_golden.webp";
import skyboxAuroraUrl from "./assets/skybox_aurora.webp";
import skyboxCloudUrl from "./assets/skybox_cloud.webp";

export type InRealmSkyboxVariant = "skybox-golden" | "skybox-aurora" | "skybox-cloud";

export const SKYBOX_DECK_RADIUS = 26;

export function sampleSkyboxDeckHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Central infinity pool basin (shallow walkable wading pool)
  if (x > -6.5 && x < 6.5 && z > -14 && z < -4) {
    return 0.08;
  }
  // Raised lounge dais at +Z / center-back
  if (r <= 7.5 && z >= 2) {
    return 0.45;
  }
  // Main terrace deck
  if (r <= SKYBOX_DECK_RADIUS + 0.5) {
    return 0.25;
  }
  return 0.25;
}

interface VariantPalette {
  texUrl: string;
  deckColor: string;
  trimColor: string;
  accentColor: string;
  waterShallow: string;
  waterDeep: string;
  hemiSky: string;
  hemiGround: string;
  sunColor: string;
  sunPos: [number, number, number];
  glassOpacity: number;
}

const PALETTES: Record<InRealmSkyboxVariant, VariantPalette> = {
  "skybox-golden": {
    texUrl: skyboxGoldenUrl,
    deckColor: "#ebe5dc",
    trimColor: "#c9a87c",
    accentColor: "#ffdca8",
    waterShallow: "#4fb4c9",
    waterDeep: "#1e5670",
    hemiSky: "#ffe6c7",
    hemiGround: "#6f5d52",
    sunColor: "#ffd199",
    sunPos: [-120, 48, -180],
    glassOpacity: 0.26,
  },
  "skybox-aurora": {
    texUrl: skyboxAuroraUrl,
    deckColor: "#1b2432",
    trimColor: "#6fe3c1",
    accentColor: "#9ef7df",
    waterShallow: "#2fb8a6",
    waterDeep: "#0e2b3d",
    hemiSky: "#74d8c4",
    hemiGround: "#151c28",
    sunColor: "#a7f3d0",
    sunPos: [90, 110, -140],
    glassOpacity: 0.34,
  },
  "skybox-cloud": {
    texUrl: skyboxCloudUrl,
    deckColor: "#dfd4c3",
    trimColor: "#f3f6fa",
    accentColor: "#bae6fd",
    waterShallow: "#5dc4e0",
    waterDeep: "#256d96",
    hemiSky: "#e0f2fe",
    hemiGround: "#9aa8b8",
    sunColor: "#fff8eb",
    sunPos: [80, 140, -120],
    glassOpacity: 0.24,
  },
};

const POOL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POOL_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 12.0;
  float w1 = sin(p.x * 1.4 + uTime * 1.3) * cos(p.y * 1.6 - uTime * 1.0);
  float w2 = sin((p.x + p.y) * 2.1 - uTime * 1.8) * 0.5;
  float ripple = (w1 + w2) * 0.5 + 0.5;
  vec3 col = mix(uDeep, uShallow, 0.35 + ripple * 0.45);
  float spec = pow(clamp(ripple, 0.0, 1.0), 8.0) * 0.45;
  col += vec3(0.95, 0.98, 1.0) * spec;
  gl_FragColor = vec4(col, 0.86);
}
`;

export interface InRealmSkyboxSceneLayerProps {
  worldId: string;
  variant: InRealmSkyboxVariant;
  reducedMotion?: boolean;
}

export function InRealmSkyboxSceneLayer({
  worldId,
  variant,
  reducedMotion = false,
}: InRealmSkyboxSceneLayerProps) {
  const { gl } = useThree();
  const palette = PALETTES[variant];
  const customGlbHostRef = useRef<THREE.Group | null>(null);
  const skyDomeRef = useRef<THREE.Mesh | null>(null);

  const skyTexture = useMemo(() => {
    const tex = new THREE.TextureLoader().load(palette.texUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }, [palette.texUrl]);

  useEffect(() => () => skyTexture.dispose(), [skyTexture]);

  const poolMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: POOL_VERT,
        fragmentShader: POOL_FRAG,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uShallow: { value: new THREE.Color(palette.waterShallow) },
          uDeep: { value: new THREE.Color(palette.waterDeep) },
        },
      }),
    [palette.waterShallow, palette.waterDeep],
  );

  useEffect(() => () => poolMat.dispose(), [poolMat]);

  // Mount optional Admin-configured GLB asset pack inside this Skybox Scene
  useEffect(() => {
    const host = customGlbHostRef.current;
    if (!host) return;
    let cancelled = false;
    let loadedGroup: THREE.Group | null = null;
    void loadSimAssetPackForRuntime(worldId, gl, 4)
      .then((res) => {
        if (cancelled || !res?.terrainRoot) return;
        loadedGroup = res.terrainRoot;
        host.add(loadedGroup);
      })
      .catch(() => {
        // Keep built-in skybox architecture if no external GLB is mounted
      });
    return () => {
      cancelled = true;
      if (loadedGroup && host) host.remove(loadedGroup);
    };
  }, [worldId, gl]);

  useFrame((_, delta) => {
    poolMat.uniforms.uTime.value += delta;
    if (!reducedMotion && skyDomeRef.current) {
      skyDomeRef.current.rotation.y += delta * 0.004;
    }
  });

  const pillarAngles = useMemo(
    () => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i / 8) * Math.PI * 2 + Math.PI / 8),
    [],
  );

  return (
    <group name={`inrealm-skybox-${variant}`}>
      {/* Skybox-matched lighting */}
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, 1.05]} />
      <directionalLight position={palette.sunPos} intensity={1.75} color={palette.sunColor} />
      <ambientLight intensity={0.35} />

      {/* 360° Seamless Equirectangular Skybox Dome */}
      <mesh ref={skyDomeRef} scale={[-1, 1, 1]}>
        <sphereGeometry args={[1200, 48, 32]} />
        <meshBasicMaterial map={skyTexture} side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>

      {/* Main Walkable Circular Skybox Terrace */}
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <cylinderGeometry args={[SKYBOX_DECK_RADIUS, SKYBOX_DECK_RADIUS - 1.2, 1.2, 64]} />
        <meshStandardMaterial color={palette.deckColor} roughness={0.42} metalness={0.08} />
      </mesh>

      {/* Metallic / Stone Outer Trim Ring */}
      <mesh position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[SKYBOX_DECK_RADIUS - 0.55, SKYBOX_DECK_RADIUS + 0.05, 64]} />
        <meshStandardMaterial color={palette.trimColor} roughness={0.28} metalness={0.48} />
      </mesh>

      {/* Transparent Glass Perimeter Balustrade */}
      <mesh position={[0, 0.82, 0]}>
        <cylinderGeometry args={[SKYBOX_DECK_RADIUS - 0.15, SKYBOX_DECK_RADIUS - 0.15, 1.05, 64, 1, true]} />
        <meshPhysicalMaterial
          color={palette.accentColor}
          transparent
          opacity={palette.glassOpacity}
          roughness={0.12}
          metalness={0.1}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Raised Lounge Dais */}
      <mesh position={[0, 0.35, 6]} receiveShadow>
        <cylinderGeometry args={[7.5, 7.8, 0.2, 48]} />
        <meshStandardMaterial color={palette.trimColor} roughness={0.36} metalness={0.22} />
      </mesh>

      {/* Architectural Sky Pavilion Canopy Ring */}
      <mesh position={[0, 6.2, 6]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[7.4, 0.22, 16, 64]} />
        <meshStandardMaterial color={palette.trimColor} roughness={0.25} metalness={0.55} />
      </mesh>
      <mesh position={[0, 6.35, 6]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.2, 7.3, 48]} />
        <meshPhysicalMaterial
          color={palette.accentColor}
          transparent
          opacity={0.22}
          roughness={0.15}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Perimeter Colonnade Pillars & Soft Ambient Lanterns */}
      {pillarAngles.map((ang, idx) => {
        const px = Math.cos(ang) * 21.5;
        const pz = Math.sin(ang) * 21.5;
        return (
          <group key={idx} position={[px, 0.25, pz]}>
            <mesh position={[0, 2.4, 0]}>
              <cylinderGeometry args={[0.22, 0.28, 4.8, 16]} />
              <meshStandardMaterial color={palette.deckColor} roughness={0.35} metalness={0.15} />
            </mesh>
            <mesh position={[0, 4.95, 0]}>
              <sphereGeometry args={[0.32, 16, 16]} />
              <meshBasicMaterial color={palette.accentColor} />
            </mesh>
          </group>
        );
      })}

      {/* Infinity Sky Pool */}
      <group position={[0, 0.27, -9]}>
        <mesh position={[0, -0.1, 0]}>
          <boxGeometry args={[13.6, 0.18, 10.6]} />
          <meshStandardMaterial color={palette.trimColor} roughness={0.3} metalness={0.35} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={poolMat}>
          <planeGeometry args={[13, 10]} />
        </mesh>
      </group>

      {/* Floating Decorative Outer Halo Ring */}
      <mesh position={[0, -1.8, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[34, 0.16, 12, 72]} />
        <meshBasicMaterial color={palette.accentColor} transparent opacity={0.45} />
      </mesh>

      {/* Optional Admin-mounted GLB Asset Pack */}
      <group ref={customGlbHostRef} />
    </group>
  );
}
