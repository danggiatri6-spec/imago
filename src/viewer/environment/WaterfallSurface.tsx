import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WaterfallCurtain } from "../terrain/waterSystemSpec";

export interface WaterfallSurfaceProps {
  waterfall: WaterfallCurtain;
  opacity?: number;
  visible?: boolean;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFlowSpeed;
  uniform float uFoamIntensity;
  uniform vec3 uWaterColor;
  uniform vec3 uFoamColor;

  void main() {
    float flow = uTime * max(uFlowSpeed, 0.1);
    float streakA = sin(vUv.y * 28.0 - flow * 4.2 + sin(vUv.x * 13.0 + flow) * 1.4);
    float streakB = cos(vUv.y * 47.0 - flow * 6.1 - vUv.x * 9.0);
    float turbulence = clamp(streakA * 0.55 + streakB * 0.45, -1.0, 1.0);
    float foam = smoothstep(0.05, 0.78, turbulence * 0.5 + 0.5) * uFoamIntensity;
    float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
    float verticalFade = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
    vec3 color = mix(uWaterColor, uFoamColor, clamp(foam * 0.65, 0.0, 0.82));
    color += vec3(0.12, 0.18, 0.2) * (0.5 + 0.5 * turbulence) * 0.18;
    float alpha = uOpacity * edge * (0.72 + foam * 0.25) * verticalFade;
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

function buildWaterfallGeometry(waterfall: WaterfallCurtain): THREE.BufferGeometry {
  const dx = waterfall.bottomX - waterfall.topX;
  const dz = waterfall.bottomZ - waterfall.topZ;
  const length = Math.hypot(dx, dz);
  const sideX = length > 1e-4 ? -dz / length : 1;
  const sideZ = length > 1e-4 ? dx / length : 0;
  const halfWidth = Math.max(0.1, waterfall.widthMeters) * 0.5;
  const positions = new Float32Array([
    waterfall.topX + sideX * halfWidth, waterfall.topY, waterfall.topZ + sideZ * halfWidth,
    waterfall.topX - sideX * halfWidth, waterfall.topY, waterfall.topZ - sideZ * halfWidth,
    waterfall.bottomX + sideX * halfWidth, waterfall.bottomY, waterfall.bottomZ + sideZ * halfWidth,
    waterfall.bottomX - sideX * halfWidth, waterfall.bottomY, waterfall.bottomZ - sideZ * halfWidth,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
    0, 1, 1, 1, 0, 0, 1, 0,
  ], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function WaterfallSurface({ waterfall, opacity = 0.88, visible = true }: WaterfallSurfaceProps) {
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const geometry = useMemo(() => buildWaterfallGeometry(waterfall), [waterfall]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uFlowSpeed: { value: waterfall.flowSpeed },
      uFoamIntensity: { value: waterfall.mistEnabled ? 0.8 : 0.45 },
      uWaterColor: { value: new THREE.Color("#49c8e8") },
      uFoamColor: { value: new THREE.Color("#e8fbff") },
    },
  }), [waterfall.id]);

  useEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    if (!materialRef.current) return;
    materialRef.current.uniforms.uOpacity.value = opacity;
    materialRef.current.uniforms.uFlowSpeed.value = waterfall.flowSpeed;
    materialRef.current.uniforms.uFoamIntensity.value = waterfall.mistEnabled ? 0.8 : 0.45;
  }, [material, opacity, waterfall.flowSpeed, waterfall.mistEnabled]);

  useFrame((_, delta) => {
    if (materialRef.current) materialRef.current.uniforms.uTime.value += Math.min(delta, 0.1);
  });

  if (!visible) return null;
  return <mesh name={`Waterfall_${waterfall.id}`} geometry={geometry} material={material} renderOrder={2} />;
}
