import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { ResolvedAtmosphere } from "./environmentConfig";

export interface SkyAtmosphereProps {
  atmosphere: ResolvedAtmosphere;
  reducedMotion?: boolean;
  onLongPressSky?: () => void;
}

/**
 * Generates a high-contrast 256x256 lunar surface DataTexture featuring
 * realistic dark basaltic maria (月海), bright highlands, and multi-scale craters.
 */
function createLunarSurfaceTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  const hash = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  const smoothNoise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  const fbm = (x: number, y: number, octaves = 4) => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      val += amp * smoothNoise(x * freq, y * freq);
      freq *= 2.05;
      amp *= 0.5;
    }
    return val;
  };

  // Pre-generate deterministic impact craters (x, y in [-1, 1], radius)
  const craters: Array<{ cx: number; cy: number; r: number; depth: number }> = [];
  for (let i = 0; i < 72; i++) {
    const rx = hash(i * 1.37, 4.19) * 1.75 - 0.875;
    const ry = hash(i * 2.71, 9.83) * 1.75 - 0.875;
    if (rx * rx + ry * ry > 0.88) continue;
    const r = 0.025 + Math.pow(hash(i * 5.13, 2.41), 2.2) * 0.16;
    craters.push({ cx: rx, cy: ry, r, depth: 0.12 + hash(i, 7.7) * 0.18 });
  }

  // Classic lunar maria basins (Imbrium, Serenitatis, Tranquillitatis, Procellarum)
  const maria: Array<{ cx: number; cy: number; rx: number; ry: number; darkness: number }> = [
    { cx: -0.26, cy: 0.28, rx: 0.34, ry: 0.28, darkness: 0.38 },
    { cx: 0.18, cy: 0.26, rx: 0.25, ry: 0.22, darkness: 0.36 },
    { cx: 0.34, cy: 0.02, rx: 0.26, ry: 0.24, darkness: 0.34 },
    { cx: -0.42, cy: -0.04, rx: 0.32, ry: 0.42, darkness: 0.35 },
    { cx: 0.04, cy: -0.14, rx: 0.20, ry: 0.16, darkness: 0.24 },
  ];

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1;
      const v = (py / (size - 1)) * 2 - 1;

      // Base highland regolith noise
      const n = fbm(u * 3.6 + 5.2, v * 3.6 + 2.8, 5);
      let albedo = 0.72 + (n - 0.5) * 0.26;

      // Dark basaltic maria with organic edges
      for (const m of maria) {
        const dx = (u - m.cx) / m.rx;
        const dy = (v - m.cy) / m.ry;
        const dist = Math.sqrt(dx * dx + dy * dy) + (n - 0.5) * 0.28;
        if (dist < 1.0) {
          const factor = 1 - Math.max(0, Math.min(1, (dist - 0.35) / 0.65));
          albedo -= m.darkness * factor * factor;
        }
      }

      // Impact craters: darkened floor + bright rim highlight
      for (const c of craters) {
        const d = Math.hypot(u - c.cx, v - c.cy) / c.r;
        if (d < 1.28) {
          if (d < 0.78) {
            albedo -= c.depth * (1 - d / 0.78) * 0.65;
          } else {
            const rim = Math.exp(-Math.pow((d - 0.96) / 0.14, 2));
            albedo += c.depth * rim * 0.9;
          }
        }
      }

      // Subtle limb darkening
      const r2 = u * u + v * v;
      if (r2 < 1.0) {
        albedo *= 0.88 + 0.12 * Math.sqrt(1 - r2);
      }

      const lum = Math.max(0.38, Math.min(0.95, 0.45 + (albedo - 0.45) * 0.72));
      const idx = (py * size + px) * 4;
      data[idx] = Math.round(lum * 248);
      data[idx + 1] = Math.round(lum * 246);
      data[idx + 2] = Math.round(lum * 240);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vWorldDirection = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uCloudDensity;
  uniform float uStarDensity;
  uniform float uStarSize;
  uniform float uSunSize;
  uniform float uAuroraIntensity;
  uniform float uMoonPhase;
  uniform float uMoonSize;
  uniform float uSunVisible;
  uniform float uMoonVisible;
  uniform sampler2D uMoonTex;

  varying vec3 vWorldDirection;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yxx) * p3.zyx);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  vec3 starLayer(vec3 dir, float scale, float threshold, float timeSec, float sizeMul) {
    vec3 grid = dir * scale;
    vec3 cell = floor(grid);
    vec3 f = fract(grid) - 0.5;
    vec3 rnd = hash33(cell);
    if (rnd.x < threshold) return vec3(0.0);

    vec3 starOffset = (rnd - 0.5) * 0.55;
    float d = length(f - starOffset);
    float radius = mix(0.055, 0.145, rnd.y) * clamp(sizeMul, 0.4, 2.8);
    float core = smoothstep(radius, radius * 0.12, d);
    float twinkle = 0.68 + 0.32 * sin(timeSec * (1.8 + rnd.z * 3.4) + rnd.x * 42.0);
    vec3 tint = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.92, 0.78), rnd.y);
    return tint * core * twinkle * mix(0.55, 1.45, rnd.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    float h = clamp(dir.y, 0.0, 1.0);

    // Smooth atmospheric Rayleigh zenith-to-horizon gradient
    vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.58));

    // Subtle Milky Way + Twinkling 3D Starfield
    if (dir.y > 0.01 && uStarDensity > 0.01) {
      float horizonFade = smoothstep(0.01, 0.22, dir.y);
      float skyDarkness = clamp(1.15 - dot(uZenithColor, vec3(0.3, 0.59, 0.11)) * 1.6, 0.28, 1.0);
      float starVis = uStarDensity * horizonFade * skyDarkness;

      // Faint diagonal Milky Way glow
      float band = exp(-pow((dir.x * 0.65 - dir.z * 0.55 + dir.y * 0.45) * 3.2, 2.0));
      float bandNoise = fbm(dir.xz * 4.5 + dir.yy * 2.2);
      sky += vec3(0.09, 0.13, 0.22) * band * bandNoise * starVis * 0.75;

      // Two-layer sharp twinkling stars
      float threshPrimary = mix(0.992, 0.915, clamp(uStarDensity, 0.0, 1.0));
      float threshFine = mix(0.996, 0.935, clamp(uStarDensity, 0.0, 1.0));
      vec3 stars = starLayer(dir, 135.0, threshPrimary, uTime, uStarSize) * 1.2;
      stars += starLayer(dir, 260.0, threshFine, uTime * 1.15, uStarSize) * 0.75;
      sky += stars * starVis;
    }

    // InRealm Continuous 360-deg Aurora Borealis curtains (zero -pi/+pi seam!)
    if (dir.y > 0.005 && uAuroraIntensity > 0.01) {
      float tAu = uTime * 0.22;
      vec2 horizDir = normalize(dir.xz + vec2(1e-5, 0.0));
      vec3 auroraCol = vec3(0.0);
      for (int r = 0; r < 3; r++) {
        float fi = float(r);
        float wave = sin(horizDir.x * (2.4 + fi * 0.7) + horizDir.y * (1.8 - fi * 0.5) + tAu * (0.95 + fi * 0.20) + fi * 2.1) * 0.055
                   + sin(horizDir.x * (4.3 - fi * 0.6) - horizDir.y * (3.9 + fi * 0.5) - tAu * 0.75 + fi * 1.4) * 0.025;
        float bandCenter = 0.08 + fi * 0.065 + wave;
        float bandDist = dir.y - bandCenter;
        float curtain = (bandDist > 0.0) ? exp(-bandDist * (9.5 - fi * 1.2)) : exp(bandDist * 34.0);
        float rays = fbm(horizDir * (3.6 + fi * 0.6) + vec2(tAu * 0.35 + fi * 2.3, dir.y * 3.8 - tAu * 0.22));
        float lowFade = smoothstep(0.005, 0.055, dir.y) * (1.0 - smoothstep(0.32, 0.58, dir.y));
        float bandMask = curtain * smoothstep(0.26, 0.78, rays) * lowFade;
        vec3 bandTint = (r == 0)
          ? mix(vec3(0.08, 0.96, 0.58), vec3(0.08, 0.74, 0.96), smoothstep(0.06, 0.26, dir.y))
          : (r == 1)
            ? mix(vec3(0.14, 0.88, 0.84), vec3(0.56, 0.28, 0.96), smoothstep(0.08, 0.32, dir.y))
            : mix(vec3(0.45, 0.24, 0.94), vec3(0.94, 0.34, 0.76), smoothstep(0.06, 0.28, dir.y));
        auroraCol += bandTint * bandMask;
      }
      sky += auroraCol * uAuroraIntensity * 0.72;
    }

    // Warm horizon scattering band toward the sun (continuous across dir.y = 0)
    vec3 sunDir = normalize(uSunDir);
    float sunAmt = max(dot(dir, sunDir), 0.0);
    float horizonBand = pow(1.0 - clamp(abs(dir.y), 0.0, 1.0), 4.0);
    sky += uSunColor * horizonBand * (0.05 + 0.16 * pow(sunAmt, 3.0)) * smoothstep(-0.20, 0.05, sunDir.y);

    // Mie sun halo + resizable solar disc tinted by sun color temperature
    if (uSunVisible > 0.5) {
      float sunVis = smoothstep(-0.12, 0.06, sunDir.y);
      float sunScale = clamp(uSunSize, 0.4, 2.8);
      float sunAngRadius = 0.028 * sunScale;
      float sunDisc = smoothstep(cos(sunAngRadius * 1.28), cos(sunAngRadius * 0.92), sunAmt);
      float coronaExp = mix(260.0, 56.0, clamp((sunScale - 0.5) / 2.1, 0.0, 1.0));
      sky += uSunColor * pow(sunAmt, 12.0) * (0.32 + 0.08 * sunScale) * sunVis;
      sky += uSunColor * pow(sunAmt, coronaExp) * 1.35 * sunVis;
      sky += mix(uSunColor, vec3(1.0, 0.98, 0.94), 0.45) * sunDisc * 2.0 * smoothstep(-0.02, 0.04, sunDir.y);
    }

    // Textured Lunar Disc with Realistic Maria/Craters, Natural Sky-Blended Phase & Balanced Luminance
    vec3 moonDir = normalize(uMoonDir);
    float moonAboveHorizon = smoothstep(-0.08, 0.04, moonDir.y);
    float moonCos = dot(dir, moonDir);
    float moonAmt = max(moonCos, 0.0);
    float moonAngRadius = 0.036 * clamp(uMoonSize, 0.5, 2.6);
    float moonSinRadius = sin(moonAngRadius);

    // Gentle atmospheric moon halo (no overblown glare)
    float phaseBrightness = 0.25 + 0.75 * sin(clamp(uMoonPhase, 0.0, 1.0) * 3.14159265);
    if (uMoonVisible > 0.5) {
      sky += vec3(0.74, 0.84, 0.98) * pow(moonAmt, 36.0) * 0.24 * phaseBrightness * moonAboveHorizon * smoothstep(-0.02, 0.08, dir.y);
    }

    if (uMoonVisible > 0.5 && moonCos > cos(moonAngRadius + 0.01) && dir.y > -0.02 && moonAboveHorizon > 0.01) {
      vec3 worldUp = abs(moonDir.y) > 0.96 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      vec3 mRight = normalize(cross(worldUp, moonDir));
      vec3 mUp = normalize(cross(moonDir, mRight));

      vec2 localUv = vec2(dot(dir, mRight), dot(dir, mUp)) / max(moonSinRadius, 0.001);
      float r2 = dot(localUv, localUv);
      if (r2 <= 1.0) {
        float nz = sqrt(max(0.0, 1.0 - r2));
        vec3 sphereNormal = normalize(vec3(localUv.x, localUv.y, nz));

        // Soft-blur sample of procedural lunar surface texture (dreamy atmospheric softness at night)
        vec2 texUv = localUv * 0.5 + 0.5;
        float blurStep = 0.026;
        vec3 lunarAlbedo = texture2D(uMoonTex, texUv).rgb * 0.28
          + texture2D(uMoonTex, texUv + vec2(blurStep, 0.0)).rgb * 0.14
          + texture2D(uMoonTex, texUv - vec2(blurStep, 0.0)).rgb * 0.14
          + texture2D(uMoonTex, texUv + vec2(0.0, blurStep)).rgb * 0.14
          + texture2D(uMoonTex, texUv - vec2(0.0, blurStep)).rgb * 0.14
          + texture2D(uMoonTex, texUv + vec2(blurStep, blurStep)).rgb * 0.04
          + texture2D(uMoonTex, texUv + vec2(-blurStep, blurStep)).rgb * 0.04
          + texture2D(uMoonTex, texUv + vec2(blurStep, -blurStep)).rgb * 0.04
          + texture2D(uMoonTex, texUv + vec2(-blurStep, -blurStep)).rgb * 0.04;

        // Lunar phase terminator (0 = new, 0.25 = quarter, 0.5 = full, 0.75 = waning)
        float phaseAngle = (uMoonPhase - 0.5) * 6.2831853;
        vec3 phaseLightDir = normalize(vec3(sin(phaseAngle), 0.14, cos(phaseAngle)));
        float lit = smoothstep(-0.06, 0.14, dot(sphereNormal, phaseLightDir));

        // Unlit side blends seamlessly into sky (only faint earthshine, never a black/gray disc!)
        float edgeAA = smoothstep(1.0, 0.90, sqrt(r2));
        vec3 unlitSide = sky + lunarAlbedo * 0.035;
        vec3 litSide = sky * 0.22 + lunarAlbedo * 1.28;
        vec3 moonFinal = mix(unlitSide, litSide, lit);
        sky = mix(sky, moonFinal, edgeAA * moonAboveHorizon * smoothstep(-0.02, 0.05, dir.y));
      }
    }

    // Stylized drifting clouds above horizon (transitions into heavy rolling dark storm clouds at max thickness)
    if (dir.y > 0.02 && uCloudDensity > 0.01) {
      vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbm(cloudUv);
      float cDetail = fbm(cloudUv * 2.3 - vec2(uTime * 0.006, 0.0));
      float cBillow = fbm(cloudUv * 1.55 + vec2(uTime * 0.019, -uTime * 0.011));
      float thickness = clamp(uCloudDensity, 0.0, 2.5);
      float stormFactor = smoothstep(1.15, 2.45, thickness);
      float thresholdLow = mix(0.50, 0.02, clamp(thickness * 0.48, 0.0, 1.0));
      float cloudField = mix(c * 0.75 + cDetail * 0.25, c * 0.50 + cDetail * 0.22 + cBillow * 0.28, stormFactor);
      float cloudMask = clamp(smoothstep(thresholdLow, mix(0.78, 0.58, stormFactor), cloudField) * smoothstep(0.02, 0.18, dir.y) * thickness, 0.0, 1.0);
      vec3 cloudBright = mix(vec3(0.95, 0.97, 1.0), uSunColor * 1.15, pow(sunAmt, 4.0) * 0.65);
      vec3 cloudShade = mix(uHorizonColor * 0.72, uZenithColor * 0.8, 0.45);
      vec3 stormBright = vec3(0.24, 0.27, 0.34);
      vec3 stormShade = vec3(0.05, 0.06, 0.09);
      cloudBright = mix(cloudBright, stormBright, stormFactor);
      cloudShade = mix(cloudShade, stormShade, stormFactor);
      float billowContrast = mix(smoothstep(0.42, 0.76, c), smoothstep(0.26, 0.72, c * 0.55 + cBillow * 0.45) * (0.68 + 0.32 * abs(cDetail - 0.5) * 2.0), stormFactor);
      vec3 cloudCol = mix(cloudShade, cloudBright, billowContrast);
      float moonCloudClear = 1.0 - smoothstep(0.994, 0.999, moonAmt) * mix(0.55, 0.12, stormFactor);
      float skyDim = mix(1.0, 0.48, stormFactor * smoothstep(0.02, 0.25, dir.y));
      sky = mix(sky * skyDim, cloudCol, cloudMask * mix(0.82, 0.98, stormFactor) * moonCloudClear);
    }

    // Continuous horizon across dir.y = 0 (matches ocean exactHorizon fog seamlessly!)
    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * Procedural atmospheric Sky Dome driven live by unified EnvironmentSettings
 * (sun elevation/azimuth, twinkling 3D starfield, textured lunar disc w/ sky-blended phases, clouds).
 */
function syncSkyUniforms(mat: THREE.ShaderMaterial, atmosphere: ResolvedAtmosphere) {
  (mat.uniforms.uZenithColor.value as THREE.Color).set(atmosphere.zenith);
  (mat.uniforms.uHorizonColor.value as THREE.Color).set(atmosphere.horizon);
  (mat.uniforms.uSunColor.value as THREE.Color).set(atmosphere.sunColor);
  (mat.uniforms.uSunDir.value as THREE.Vector3).copy(atmosphere.sunDir).normalize();
  (mat.uniforms.uMoonDir.value as THREE.Vector3).copy(atmosphere.moonDir).normalize();
  mat.uniforms.uCloudDensity.value = atmosphere.cloudDensity;
  mat.uniforms.uStarDensity.value = atmosphere.starDensity;
  mat.uniforms.uStarSize.value = atmosphere.starSize;
  mat.uniforms.uSunSize.value = atmosphere.sunSize;
  const zenithLum = new THREE.Color(atmosphere.zenith).getHSL({ h: 0, s: 0, l: 0 }).l;
  const autoAurora = zenithLum < 0.18 ? 0.55 : 0.0;
  mat.uniforms.uAuroraIntensity.value = (atmosphere as ResolvedAtmosphere & { auroraIntensity?: number }).auroraIntensity ?? autoAurora;
  mat.uniforms.uMoonPhase.value = atmosphere.moonPhase;
  mat.uniforms.uMoonSize.value = atmosphere.moonSize;
  mat.uniforms.uSunVisible.value = atmosphere.sunVisible ? 1.0 : 0.0;
  mat.uniforms.uMoonVisible.value = atmosphere.moonVisible ? 1.0 : 0.0;
}

export function SkyAtmosphere({ atmosphere, reducedMotion = false, onLongPressSky }: SkyAtmosphereProps) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const atmosphereRef = useRef<ResolvedAtmosphere>(atmosphere);
  atmosphereRef.current = atmosphere;
  const skyLongPressTimerRef = useRef<number | null>(null);
  const skyLongPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const cancelSkyLongPress = () => {
    if (skyLongPressTimerRef.current !== null) {
      window.clearTimeout(skyLongPressTimerRef.current);
      skyLongPressTimerRef.current = null;
    }
    skyLongPressStartRef.current = null;
  };

  useEffect(() => {
    const onWinUp = () => cancelSkyLongPress();
    window.addEventListener("pointerup", onWinUp);
    return () => {
      cancelSkyLongPress();
      window.removeEventListener("pointerup", onWinUp);
    };
  }, []);

  const skyMeshRef = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(180, 48, 32), []);
  const moonTex = useMemo(() => createLunarSurfaceTexture(), []);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color(atmosphere.zenith) },
        uHorizonColor: { value: new THREE.Color(atmosphere.horizon) },
        uSunColor: { value: new THREE.Color(atmosphere.sunColor) },
        uSunDir: { value: atmosphere.sunDir.clone().normalize() },
        uMoonDir: { value: atmosphere.moonDir.clone().normalize() },
        uCloudDensity: { value: atmosphere.cloudDensity },
        uStarDensity: { value: atmosphere.starDensity },
        uStarSize: { value: atmosphere.starSize },
        uSunSize: { value: atmosphere.sunSize },
        uAuroraIntensity: { value: 0.0 },
        uMoonPhase: { value: atmosphere.moonPhase },
        uMoonSize: { value: atmosphere.moonSize },
        uSunVisible: { value: atmosphere.sunVisible ? 1.0 : 0.0 },
        uMoonVisible: { value: atmosphere.moonVisible ? 1.0 : 0.0 },
        uMoonTex: { value: moonTex },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moonTex]);

  useEffect(() => {
    matRef.current = material;
    moonTex.needsUpdate = true;
    syncSkyUniforms(material, atmosphereRef.current);
  }, [material, moonTex]);

  useEffect(() => {
    syncSkyUniforms(material, atmosphere);
  }, [material, atmosphere]);

  useFrame((state, delta) => {
    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(state.camera.position);
    }
    const mat = matRef.current ?? material;
    const atmo = atmosphereRef.current;
    syncSkyUniforms(mat, atmo);
    mat.uniforms.uTime.value += Math.min(delta, 0.1) * (reducedMotion ? 0.15 : 1) * (atmo.cloudSpeed ?? 1.0);
  });

  return (
    <mesh
      ref={skyMeshRef}
      name="WorldSkyDome"
      geometry={geometry}
      material={material}
      frustumCulled={false}
      onPointerDown={(e) => {
        if (e.button !== 0 || !onLongPressSky) return;
        const targetEl = e.nativeEvent?.target as HTMLElement | null;
        const rect = targetEl?.getBoundingClientRect?.();
        const midY = rect ? rect.top + rect.height * 0.5 : window.innerHeight * 0.5;
        if (e.clientY >= midY || e.point.y < 0) return;
        cancelSkyLongPress();
        skyLongPressStartRef.current = { x: e.clientX, y: e.clientY };
        skyLongPressTimerRef.current = window.setTimeout(() => {
          skyLongPressTimerRef.current = null;
          skyLongPressStartRef.current = null;
          onLongPressSky();
        }, 750);
      }}
      onPointerMove={(e) => {
        if (!skyLongPressStartRef.current) return;
        if (Math.hypot(e.clientX - skyLongPressStartRef.current.x, e.clientY - skyLongPressStartRef.current.y) > 10) {
          cancelSkyLongPress();
        }
      }}
      onPointerUp={cancelSkyLongPress}
      onPointerOut={cancelSkyLongPress}
    />
  );
}
