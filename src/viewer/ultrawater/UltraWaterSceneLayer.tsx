import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { islandHeight, ISLAND_SIZE } from "./vendor/scene/islandHeight.js";
import { heroRock } from "./vendor/scene/terrain.js";
import { detectRenderPipelineProfile } from "../assets/renderPipelineTier";
import { loadSimAssetPackForRuntime } from "../assets/simAssetRuntimeLoader";

export interface UltraWaterSceneLayerProps {
  worldId: string;
  sunElevation?: number;
  sunAzimuth?: number;
  windSpeed?: number;
}

/**
 * Bakes island elevation into a lightweight 256x256 RGBA8 texture (100% compatible with
 * every mobile & desktop WebGL2/WebGL1 GPU, zero Float/HalfFloat FBO requirements).
 * R = normalized height in [-30m, +70m], G = shore proximity [0..1].
 */
function createShoreHeightTexture(res = 256): THREE.DataTexture {
  const data = new Uint8Array(res * res * 4);
  for (let j = 0; j < res; j++) {
    const z = ((j + 0.5) / res - 0.5) * ISLAND_SIZE;
    for (let i = 0; i < res; i++) {
      const x = ((i + 0.5) / res - 0.5) * ISLAND_SIZE;
      const h = islandHeight(x, z);
      const normH = Math.max(0, Math.min(1, (h + 30) / 100));
      const shoreBand = Math.max(0, Math.min(1, 1 - Math.abs(h) / 6.5));
      const idx = (j * res + i) * 4;
      data[idx] = Math.round(normH * 255);
      data[idx + 1] = Math.round(shoreBand * 255);
      data[idx + 2] = h > -2 && h < 0.5 ? 255 : 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildIslandMeshGeometry(segments: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = islandHeight(x, z);
    pos.setY(i, h);

    // Rich coastal biome coloring: seabed -> wet sand -> golden beach -> coastal grass -> volcanic ridge
    if (h < -2.5) {
      c.setRGB(0.14, 0.28, 0.32);
    } else if (h < 0.25) {
      const t = (h + 2.5) / 2.75;
      c.setRGB(0.14 + t * 0.44, 0.28 + t * 0.26, 0.32 + t * 0.1);
    } else if (h < 2.8) {
      const t = (h - 0.25) / 2.55;
      c.setRGB(0.68 + t * 0.12, 0.61 + t * 0.11, 0.46 + t * 0.08);
    } else if (h < 18) {
      const t = (h - 2.8) / 15.2;
      c.setRGB(0.55 - t * 0.32, 0.54 - t * 0.16, 0.36 - t * 0.18);
    } else {
      const t = Math.min(1, (h - 18) / 42);
      c.setRGB(0.24 + t * 0.14, 0.34 - t * 0.04, 0.20 + t * 0.12);
    }
    c.convertSRGBToLinear();
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  // Drop very deep ocean floor triangles to save mobile vertex/fragment work
  const idx = geo.index?.array;
  if (idx) {
    const keep: number[] = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t];
      const b = idx[t + 1];
      const d = idx[t + 2];
      if (Math.max(pos.getY(a), pos.getY(b), pos.getY(d)) > -26) {
        keep.push(a, b, d);
      }
    }
    geo.setIndex(keep);
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const OCEAN_VERT = /* glsl */ `
uniform float uTime;
uniform float uWind;
uniform sampler2D uShoreTex;
uniform float uExtent;

varying vec3 vWorldPos;
varying float vWaveCrest;
varying float vBedHeight;

float sampleBed(vec2 xz) {
  vec2 uv = xz / uExtent + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -30.0;
  return texture2D(uShoreTex, uv).r * 100.0 - 30.0;
}

vec3 gerstner(vec2 pos, vec2 dir, float steep, float wl, float speed, float t) {
  float k = 6.2831853 / wl;
  float f = k * (dot(dir, pos) - speed * t);
  float a = steep / k;
  return vec3(dir.x * a * cos(f), a * sin(f), dir.y * a * cos(f));
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float bed = sampleBed(wp.xz);
  vBedHeight = bed;

  float depth = max(0.0, -bed);
  float damp = smoothstep(0.0, 9.0, depth);
  float ampScale = clamp(uWind / 11.0, 0.45, 1.8) * (0.18 + 0.82 * damp);

  vec3 disp = vec3(0.0);
  disp += gerstner(wp.xz, normalize(vec2(0.86, 0.51)), 0.16 * ampScale, 34.0, 6.2, uTime);
  disp += gerstner(wp.xz, normalize(vec2(-0.42, 0.91)), 0.13 * ampScale, 19.0, 4.9, uTime);
  disp += gerstner(wp.xz, normalize(vec2(0.32, -0.94)), 0.10 * ampScale, 11.5, 3.8, uTime);
  disp += gerstner(wp.xz, normalize(vec2(-0.88, -0.47)), 0.08 * ampScale, 6.2, 2.9, uTime);

  // Subtle shore swash rise right along the beach
  float shoreWave = sin(depth * 2.2 - uTime * 2.35) * 0.12 * smoothstep(5.5, 0.3, depth) * smoothstep(-0.3, 0.2, depth);
  disp.y += shoreWave;

  wp.xyz += disp;
  vWorldPos = wp.xyz;
  vWaveCrest = clamp(disp.y * 1.45 + 0.25, 0.0, 1.0);

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const OCEAN_FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform sampler2D uShoreTex;
uniform float uExtent;

varying vec3 vWorldPos;
varying float vWaveCrest;
varying float vBedHeight;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = m * p * 2.04;
    a *= 0.5;
  }
  return v;
}

vec3 computeWaveNormal(vec2 xz, float t, float dist) {
  float fade = 1.0 / (1.0 + dist * 0.0022);
  float eps = 0.22;
  vec2 p1 = xz * 0.16 + vec2(t * 0.42, t * 0.28);
  vec2 p2 = xz * 0.48 + vec2(-t * 0.58, t * 0.36);
  vec2 p3 = xz * 1.35 + vec2(t * 0.85, -t * 0.62);

  float h0 = fbm(p1) * 0.55 + fbm(p2) * 0.30 + vnoise(p3) * 0.15;
  float hx = fbm(p1 + vec2(eps, 0.0)) * 0.55 + fbm(p2 + vec2(eps * 1.5, 0.0)) * 0.30 + vnoise(p3 + vec2(eps * 2.0, 0.0)) * 0.15;
  float hz = fbm(p1 + vec2(0.0, eps)) * 0.55 + fbm(p2 + vec2(0.0, eps * 1.5)) * 0.30 + vnoise(p3 + vec2(0.0, eps * 2.0)) * 0.15;

  float slope = 0.68 * fade;
  return normalize(vec3((h0 - hx) * slope / eps, 1.0, (h0 - hz) * slope / eps));
}

void main() {
  vec3 toCam = cameraPosition - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 0.001);
  vec3 L = normalize(uSunDir);

  vec2 uv = vWorldPos.xz / uExtent + 0.5;
  float bed = (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0)
    ? (texture2D(uShoreTex, uv).r * 100.0 - 30.0)
    : -30.0;
  float depth = max(0.0, vWorldPos.y - bed);

  vec3 N = computeWaveNormal(vWorldPos.xz, uTime, dist);
  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.0);

  // Physical Beer-Lambert shallow turquoise -> deep cobalt water body
  vec3 shallowCol = vec3(0.06, 0.56, 0.58);
  vec3 midCol = vec3(0.02, 0.25, 0.42);
  vec3 deepCol = vec3(0.01, 0.08, 0.20);
  vec3 waterBody = mix(shallowCol, midCol, smoothstep(0.4, 5.5, depth));
  waterBody = mix(waterBody, deepCol, smoothstep(4.5, 22.0, depth));

  // Shallow animated caustics shimmer
  float caust = pow(vnoise(vWorldPos.xz * 0.95 + vec2(uTime * 0.55, -uTime * 0.42)), 3.0);
  waterBody += vec3(0.18, 0.48, 0.45) * caust * smoothstep(6.5, 0.4, depth) * (0.35 + 0.65 * NdotL);

  // Subsurface scattering glow in wave crests
  float sss = pow(max(dot(V, -L + N * 0.45), 0.0), 3.0) * vWaveCrest;
  waterBody += vec3(0.04, 0.42, 0.44) * sss * 0.85;

  // Schlick Fresnel sky reflection
  float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
  vec3 R = reflect(-V, N);
  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0.0, 1.0), 0.55));

  // Sun specular glint (dual-lobe crisp + broad shimmer)
  vec3 H = normalize(L + V);
  float NdotH = max(dot(N, H), 0.0);
  float specTight = pow(NdotH, 420.0) * 3.8;
  float specBroad = pow(NdotH, 42.0) * 0.28;
  vec3 spec = uSunColor * (specTight + specBroad);

  vec3 col = mix(waterBody * (0.45 + 0.75 * NdotL), skyRefl, clamp(fresnel * 0.92, 0.04, 0.94)) + spec;

  // Lacy shore breakers + wave-crest whitecaps
  float foamNoise = fbm(vWorldPos.xz * 0.42 + vec2(uTime * 0.25, -uTime * 0.18));
  float shoreLines = sin(depth * 3.8 - uTime * 2.8 + foamNoise * 3.5) * 0.5 + 0.5;
  float shoreFoam = smoothstep(3.2, 0.15, depth) * smoothstep(0.32, 0.78, shoreLines * 0.65 + foamNoise * 0.65);
  float crestFoam = smoothstep(0.62, 0.92, vWaveCrest * 0.75 + foamNoise * 0.45) * smoothstep(1.5, 6.0, depth);
  float foam = clamp(shoreFoam + crestFoam * 0.55, 0.0, 1.0);
  vec3 foamCol = mix(vec3(0.76, 0.88, 0.92), vec3(0.98, 0.99, 1.0), NdotL);
  col = mix(col, foamCol, foam * 0.88);

  // Soft distance horizon blend
  float horizonFog = 1.0 - exp(-dist * 0.00055);
  col = mix(col, uSkyHorizon, clamp(horizonFog, 0.0, 0.92));

  // Soft shoreline edge transparency so water feathers smoothly onto the wet beach
  float alpha = smoothstep(0.0, 0.35, depth + foam * 0.35);
  gl_FragColor = vec4(col, clamp(max(alpha, 0.78 * smoothstep(0.0, 0.18, depth)), 0.0, 0.98));
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = position;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uTime;
varying vec3 vWorldDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vWorldDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));

  // Soft sunlit clouds in upper hemisphere
  if (d.y > 0.02) {
    vec2 cuv = d.xz / (d.y + 0.18) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
    float cl = smoothstep(0.46, 0.78, fbm(cuv));
    vec3 cloudCol = mix(uHorizon * 1.05, vec3(1.0, 0.99, 0.97), 0.72);
    col = mix(col, cloudCol, cl * smoothstep(0.02, 0.22, d.y) * 0.62);
  }

  // Sun disc + warm atmospheric halo
  vec3 sun = normalize(uSunDir);
  float sunCos = max(dot(d, sun), 0.0);
  col += vec3(1.0, 0.94, 0.82) * pow(sunCos, 16.0) * 0.28;
  col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9992, 0.9997, sunCos) * 1.6;

  gl_FragColor = vec4(col, 1.0);
}
`;

export function UltraWaterSceneLayer({
  worldId,
  sunElevation = 26,
  sunAzimuth = 140,
  windSpeed = 11,
}: UltraWaterSceneLayerProps) {
  const { gl, camera } = useThree();
  const customGlbGroupRef = useRef<THREE.Group | null>(null);
  const rocksRef = useRef<THREE.InstancedMesh | null>(null);

  const mobile = useMemo(() => detectRenderPipelineProfile().isMobileDevice, []);

  const sunDir = useMemo(() => {
    const elevRad = THREE.MathUtils.degToRad(Math.max(4, Math.min(82, sunElevation)));
    const azimRad = THREE.MathUtils.degToRad(sunAzimuth);
    return new THREE.Vector3(
      Math.cos(elevRad) * Math.sin(azimRad),
      Math.sin(elevRad),
      Math.cos(elevRad) * Math.cos(azimRad),
    ).normalize();
  }, [sunElevation, sunAzimuth]);

  const shoreTex = useMemo(() => createShoreHeightTexture(mobile ? 192 : 256), [mobile]);
  const islandGeo = useMemo(() => buildIslandMeshGeometry(mobile ? 120 : 200), [mobile]);
  const oceanGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(ISLAND_SIZE * 1.6, ISLAND_SIZE * 1.6, mobile ? 140 : 220, mobile ? 140 : 220);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [mobile]);
  const rockGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 2), []);

  const oceanMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: OCEAN_VERT,
        fragmentShader: OCEAN_FRAG,
        transparent: true,
        depthWrite: true,
        uniforms: {
          uTime: { value: 0 },
          uWind: { value: windSpeed },
          uSunDir: { value: sunDir.clone() },
          uSunColor: { value: new THREE.Color(1.0, 0.95, 0.85) },
          uSkyZenith: { value: new THREE.Color(0.16, 0.44, 0.78) },
          uSkyHorizon: { value: new THREE.Color(0.68, 0.83, 0.94) },
          uShoreTex: { value: shoreTex },
          uExtent: { value: ISLAND_SIZE },
        },
      }),
    [shoreTex],
  );

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: sunDir.clone() },
          uZenith: { value: new THREE.Color(0.16, 0.44, 0.78) },
          uHorizon: { value: new THREE.Color(0.72, 0.86, 0.95) },
        },
      }),
    [],
  );

  // Sync sun & wind uniforms reactively
  useEffect(() => {
    oceanMat.uniforms.uSunDir.value.copy(sunDir);
    oceanMat.uniforms.uWind.value = windSpeed;
    skyMat.uniforms.uSunDir.value.copy(sunDir);
  }, [sunDir, windSpeed, oceanMat, skyMat]);

  // Populate deterministic coastal boulders & hero surf rock
  const rockCount = mobile ? 42 : 76;
  useEffect(() => {
    const mesh = rocksRef.current;
    if (!mesh) return;
    let seed = 17;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();

    // Index 0 = original hero surf rock, 1-2 = scenic surf boulders framing the beach spawn vista
    e.set(0.2, 1.1, 0.15);
    q.setFromEuler(e);
    s.set(8.5, 5.2, 7.2);
    p.set(heroRock.x, islandHeight(heroRock.x, heroRock.z) - 0.8, heroRock.z);
    m.compose(p, q, s);
    mesh.setMatrixAt(0, m);

    e.set(0.15, 0.6, 0.1);
    q.setFromEuler(e);
    s.set(4.8, 3.1, 4.2);
    p.set(134, islandHeight(134, -278) - 0.5, -278);
    m.compose(p, q, s);
    mesh.setMatrixAt(1, m);

    e.set(0.1, 2.2, 0.18);
    q.setFromEuler(e);
    s.set(3.2, 2.2, 2.8);
    p.set(164, islandHeight(164, -284) - 0.4, -284);
    m.compose(p, q, s);
    mesh.setMatrixAt(2, m);

    let placed = 3;
    for (let attempt = 0; attempt < rockCount * 12 && placed < rockCount; attempt++) {
      const a = rand() * Math.PI * 2;
      let r = 140;
      while (r < 680 && islandHeight(Math.cos(a) * r, Math.sin(a) * r) > 0) r += 5;
      r += (rand() - 0.55) * 44;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = islandHeight(x, z);
      if (h < -3.5 || h > 7) continue;
      e.set(rand() * 0.7, rand() * Math.PI * 2, rand() * 0.7);
      q.setFromEuler(e);
      const base = 1.4 + rand() * 3.8;
      s.set(base * (0.8 + rand() * 0.5), base * (0.55 + rand() * 0.45), base * (0.8 + rand() * 0.5));
      p.set(x, h - base * 0.25, z);
      m.compose(p, q, s);
      mesh.setMatrixAt(placed++, m);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
  }, [rockCount]);

  // Mount optional Admin-configured GLB island / asset pack directly on this Ultra-Water Sim
  useEffect(() => {
    const host = customGlbGroupRef.current;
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
        // Keep built-in Ultra-Water island if external GLB fails
      });
    return () => {
      cancelled = true;
      if (loadedGroup && loadedGroup.parent === host) {
        host.remove(loadedGroup);
      }
    };
  }, [worldId, gl]);

  // Clean up GPU resources on unmount
  useEffect(() => {
    return () => {
      shoreTex.dispose();
      islandGeo.dispose();
      oceanGeo.dispose();
      rockGeo.dispose();
      oceanMat.dispose();
      skyMat.dispose();
    };
  }, [shoreTex, islandGeo, oceanGeo, rockGeo, oceanMat, skyMat]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    oceanMat.uniforms.uTime.value += dt;
    skyMat.uniforms.uTime.value += dt;
    const pCam = camera as THREE.PerspectiveCamera;
    if (pCam.far < 4500) {
      pCam.far = 5000;
      pCam.updateProjectionMatrix();
    }
  });

  return (
    <group name="ultrawater-island-and-ocean">
      {/* Lightweight Atmospheric Sky Dome */}
      <mesh material={skyMat} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[3400, 24, 16]} />
      </mesh>

      {/* Authentic Ultra-Water Island Heightfield */}
      <mesh geometry={islandGeo} receiveShadow castShadow name="ultrawater-island-terrain">
        <meshStandardMaterial vertexColors roughness={0.9} metalness={0.02} />
      </mesh>

      {/* Coastal Boulders & Hero Surf Rock */}
      <instancedMesh
        ref={rocksRef}
        args={[rockGeo, undefined, rockCount]}
        castShadow
        receiveShadow
        name="ultrawater-coastal-rocks"
      >
        <meshStandardMaterial color="#595e66" roughness={0.86} metalness={0.05} />
      </instancedMesh>

      {/* Mobile-Safe Single-Pass Ultra-Water Ocean Surface */}
      <mesh geometry={oceanGeo} material={oceanMat} position={[0, 0, 0]} renderOrder={2} name="ultrawater-ocean" />

      {/* Optional Admin-Mounted External GLB Island / Asset Pack */}
      <group ref={customGlbGroupRef} name="ultrawater-custom-glb-island" />
    </group>
  );
}
