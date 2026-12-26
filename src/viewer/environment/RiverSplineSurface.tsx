import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  DEFAULT_COASTAL_RIVER_SPLINE,
  buildRiverFlowmapData,
  buildRiverSplineMeshData,
  createRiverBufferGeometry,
} from "./waterM2M3";
import type { RiverSplinePoint } from "./waterRuntime";

export interface RiverSplineSurfaceProps {
  points?: readonly RiverSplinePoint[];
  surfaceY?: number;
  opacity?: number;
  reflectivity?: number;
  sunDirection?: [number, number, number];
  shallowColor?: string;
  deepColor?: string;
  foamColor?: string;
  foamIntensity?: number;
  visible?: boolean;
}

const RIVER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float ripple = sin(uv.y * 8.0 - uTime * 3.2) * 0.02 + cos(uv.x * 12.0 + uTime * 2.1) * 0.012;
    pos.y += ripple;
    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const RIVER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReflectivity;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform float uFoamIntensity;
  uniform vec3 uSunDir;
  uniform sampler2D uFlowmap;

  void main() {
    vec4 flowSample = texture2D(uFlowmap, vec2(vUv.x, fract(vUv.y * 0.12)));
    float flowSpeed = mix(0.45, 2.2, flowSample.b);
    float bankDist = abs(vUv.x - 0.5) * 2.0; // 0 = center, 1 = bank

    // Animated dual-phase along-river current streaks using continuous (s, t) UV
    float streak1 = sin(vUv.y * 10.0 - uTime * 3.4 * flowSpeed + sin(vUv.x * 9.0) * 1.2);
    float streak2 = cos(vUv.y * 17.0 - uTime * 4.8 * flowSpeed - vUv.x * 14.0);
    float currentMask = smoothstep(0.35, 0.95, (streak1 * 0.5 + streak2 * 0.5) * 0.5 + 0.5);

    // Bank coastal foam & depth color gradient
    float bankFoam = smoothstep(0.74, 0.98, bankDist) * (0.65 + 0.35 * sin(vUv.y * 14.0 - uTime * 2.5));
    vec3 baseColor = mix(uDeepColor, uShallowColor, smoothstep(0.15, 0.9, bankDist));
    baseColor = mix(baseColor, uFoamColor, clamp(bankFoam * 0.8 + currentMask * 0.22, 0.0, 1.0) * uFoamIntensity);

    // Fresnel & Sun specular shimmer
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 normal = normalize(vec3((streak1 - streak2) * 0.08, 1.0, (streak2) * 0.08));
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 64.0) * uReflectivity;

    vec3 finalColor = baseColor + vec3(0.85, 0.94, 1.0) * (fresnel * 0.35 * uReflectivity + spec * 0.75);
    float alpha = clamp(uOpacity * (1.0 - smoothstep(0.92, 1.0, bankDist) * 0.6), 0.15, 0.98);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export function RiverSplineSurface({
  points = DEFAULT_COASTAL_RIVER_SPLINE,
  surfaceY = 0.09,
  opacity = 0.84,
  reflectivity = 1.0,
  sunDirection = [0.6, 0.7, 0.4],
  shallowColor = "#38d9c0",
  deepColor = "#0f5c7a",
  foamColor = "#e8fbff",
  foamIntensity = 0.8,
  visible = true,
}: RiverSplineSurfaceProps) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);

  const { geometry, flowTexture } = useMemo(() => {
    const meshData = buildRiverSplineMeshData(points, 8, 6, surfaceY);
    const geom = createRiverBufferGeometry(meshData);
    const flowData = buildRiverFlowmapData(points, 64);
    const tex = new THREE.DataTexture(flowData, 64, 64, THREE.RGBAFormat);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return { geometry: geom, flowTexture: tex };
  }, [points, surfaceY]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      flowTexture.dispose();
    };
  }, [geometry, flowTexture]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uReflectivity: { value: reflectivity },
      uShallowColor: { value: new THREE.Color(shallowColor) },
      uDeepColor: { value: new THREE.Color(deepColor) },
      uFoamColor: { value: new THREE.Color(foamColor) },
      uFoamIntensity: { value: foamIntensity },
      uSunDir: { value: new THREE.Vector3(...sunDirection) },
      uFlowmap: { value: flowTexture },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flowTexture],
  );

  useFrame((_, delta) => {
    const mat = matRef.current;
    if (!mat) return;
    mat.uniforms.uTime!.value += Math.min(delta, 0.1);
    mat.uniforms.uOpacity!.value = opacity;
    mat.uniforms.uReflectivity!.value = reflectivity;
    (mat.uniforms.uShallowColor!.value as THREE.Color).set(shallowColor);
    (mat.uniforms.uDeepColor!.value as THREE.Color).set(deepColor);
    (mat.uniforms.uFoamColor!.value as THREE.Color).set(foamColor);
    mat.uniforms.uFoamIntensity!.value = foamIntensity;
    (mat.uniforms.uSunDir!.value as THREE.Vector3).set(...sunDirection);
  });

  if (!visible) return null;

  return (
    <mesh geometry={geometry} renderOrder={0} receiveShadow>
      <shaderMaterial
        ref={matRef}
        vertexShader={RIVER_VERTEX_SHADER}
        fragmentShader={RIVER_FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
