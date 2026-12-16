import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LocalLakeBodySpec } from "./multiWaterSystem";

export interface LocalLakeSurfaceProps {
  lake: LocalLakeBodySpec;
  skyColor: string;
  sunDir: THREE.Vector3;
  sunColor: string;
  reflectivity: number;
  visible?: boolean;
}

const LAKE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float r = length(uv - 0.5) * 2.0;
    float ripple = (sin(pos.x * 2.4 + uTime * 1.4) + cos(pos.y * 2.9 - uTime * 1.1)) * 0.014 * (1.0 - smoothstep(0.6, 1.0, r));
    pos.z += ripple;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LAKE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReflectivity;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radial = length(centered);
    if (radial > 1.0) discard;

    // Gentle concentric + cross breeze ripples
    float w1 = sin(vWorldPos.x * 3.1 + uTime * 1.5);
    float w2 = cos(vWorldPos.z * 3.5 - uTime * 1.2);
    vec3 n = normalize(vec3(w1 * 0.06, 1.0, w2 * 0.06));
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
    vec3 baseCol = mix(uDeepColor, uShallowColor, smoothstep(0.35, 0.96, radial));
    vec3 col = mix(baseCol, uSkyColor * 1.1, clamp(fresnel * 0.65 * uReflectivity, 0.0, 0.85));

    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(n, halfVec), 0.0), 72.0);
    col += uSunColor * spec * 0.85 * uReflectivity;

    // Soft shoreline foam & alpha feathering
    float edgeMask = smoothstep(1.0, 0.72, radial);
    float shoreFoam = smoothstep(0.82, 0.94, radial) * (1.0 - smoothstep(0.95, 1.0, radial));
    col = mix(col, vec3(0.92, 0.97, 1.0), shoreFoam * 0.42);

    gl_FragColor = vec4(col, uOpacity * edgeMask);
  }
`;

export function LocalLakeSurface({
  lake,
  skyColor,
  sunDir,
  sunColor,
  reflectivity,
  visible = true,
}: LocalLakeSurfaceProps) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const geometry = useMemo(() => new THREE.CircleGeometry(1, 48), []);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: LAKE_VERTEX_SHADER,
      fragmentShader: LAKE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: lake.opacity },
        uReflectivity: { value: reflectivity },
        uShallowColor: { value: new THREE.Color(lake.shallowColor) },
        uDeepColor: { value: new THREE.Color(lake.deepColor) },
        uSkyColor: { value: new THREE.Color(skyColor) },
        uSunColor: { value: new THREE.Color(sunColor) },
        uSunDir: { value: sunDir.clone() },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    matRef.current = material;
    return () => material.dispose();
  }, [material]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  useEffect(() => {
    material.uniforms.uOpacity.value = lake.opacity;
    material.uniforms.uReflectivity.value = reflectivity;
    (material.uniforms.uShallowColor.value as THREE.Color).set(lake.shallowColor);
    (material.uniforms.uDeepColor.value as THREE.Color).set(lake.deepColor);
    (material.uniforms.uSkyColor.value as THREE.Color).set(skyColor);
    (material.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (material.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
  }, [material, lake, skyColor, sunColor, sunDir, reflectivity]);

  useFrame((_, delta) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value += Math.min(delta, 0.1);
    }
  });

  if (!visible || !lake.enabled) return null;

  return (
    <mesh
      name={`LocalLake_${lake.id}`}
      geometry={geometry}
      material={material}
      position={[lake.centerX, lake.levelY, lake.centerZ]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[lake.radiusX, lake.radiusZ, 1]}
    />
  );
}
