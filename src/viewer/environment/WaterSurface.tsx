import { type MutableRefObject, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { ScenePrimitiveSpec, WorldWaterSpec } from "../../types";
import type { QualityPreset } from "../runtime/quality";
import { OceanSim } from "../ultrawater/vendor/water/OceanSim.js";
import { RainParticles } from "./RainParticles";
import {
  extractWaterObstacles,
  getReflectionResolutionForQuality,
  getWaterSegmentsForQuality,
  normalizeWaterSpec,
} from "./waterConfig";

export interface WaterSurfaceProps {
  spec?: Partial<WorldWaterSpec> | null;
  primitives?: ScenePrimitiveSpec[];
  avatarPosRef?: MutableRefObject<THREE.Vector3>;
  terrainHeightsRef?: MutableRefObject<Float32Array>;
  terrainResolution?: number;
  terrainSize?: number;
  terrainRevision?: number;
  coastalFoamIntensity?: number;
  reflectivity?: number;
  skyColor?: string;
  fogColor?: string;
  sunDir?: THREE.Vector3;
  sunColor?: string;
  moonDir?: THREE.Vector3;
  moonPhase?: number;
  qualityPreset?: QualityPreset;
  reducedMotion?: boolean;
}

const MAX_OBSTACLES = 8;
const MAX_RIPPLES = 4;

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveHeight;
  uniform float uWaveSpeed;
  uniform float uWaterLevelY;
  uniform vec2 uFlowDir;
  uniform float uFlowSpeed;
  uniform int uMode; // 0 = lake, 1 = river, 2 = rain-ground, 3 = ocean
  uniform sampler2D uTerrainHeightMap;
  uniform float uTerrainSize;
  uniform float uHasTerrain;
  uniform sampler2D uDisp0;
  uniform sampler2D uDisp1;
  uniform sampler2D uDisp2;
  uniform float uHasFft;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vElevation;
  varying float vSteepness;
  varying float vCoastalDepth;
  varying float vFftTurb;
  varying vec4 vClipPos;

  float sampleTerrainY(vec2 xz) {
    if (uHasTerrain < 0.5) return -3.5;
    vec2 uv = (xz + uTerrainSize * 0.5) / max(uTerrainSize, 1.0);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -3.5;
    vec4 tex = texture2D(uTerrainHeightMap, uv);
    float norm = (tex.r * 255.0 * 256.0 + tex.g * 255.0) / 65535.0;
    return norm * 30.0 - 10.0;
  }

  // True 3D Gerstner wave contribution (horizontal + vertical displacement + analytic tangent/binormal)
  void addGerstnerWave(
    vec2 pos,
    vec2 dir,
    float steepness,
    float wavelength,
    float speedScale,
    float t,
    inout vec3 offset,
    inout vec3 tangent,
    inout vec3 binormal
  ) {
    float k = 6.2831853 / wavelength;
    float c = sqrt(9.8 / k) * speedScale;
    vec2 d = normalize(dir);
    float f = k * (dot(d, pos) - c * t);
    float a = steepness / k;

    float cosF = cos(f);
    float sinF = sin(f);

    offset.x += d.x * (a * cosF);
    offset.y += a * sinF;
    offset.z += d.y * (a * cosF);

    tangent += vec3(
      -d.x * d.x * (steepness * sinF),
      d.x * (steepness * cosF),
      -d.x * d.y * (steepness * sinF)
    );
    binormal += vec3(
      -d.x * d.y * (steepness * sinF),
      d.y * (steepness * cosF),
      -d.y * d.y * (steepness * sinF)
    );
  }

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    float t = uTime * uWaveSpeed;
    vec2 flowOffset = uFlowDir * (uTime * uFlowSpeed);
    vec2 p = worldPosition.xz - flowOffset;

    float terrainY = sampleTerrainY(worldPosition.xz);
    float trueDepth = uWaterLevelY - terrainY;
    // Near-shore wave shoaling: open-ocean swells smoothly dampen as water gets shallow
    float shoalingDamp = mix(0.14, 1.0, smoothstep(0.05, 2.5, trueDepth));

    float elevation = 0.0;
    float steepnessMetric = 0.0;
    float fftTurb = 0.0;
    vec3 computedNormal = vec3(0.0, 1.0, 0.0);

    if (uMode == 3) {
      if (uHasFft > 0.5) {
        // 4-Cascade GPU Stockham FFT Ocean displacement (InRealm Viewer port)
        float fftAmp = clamp(uWaveHeight / 0.42, 0.0, 2.4) * shoalingDamp;
        float vertCamDist = length(cameraPosition - worldPosition.xyz);
        float midDetail = 1.0 - smoothstep(140.0, 420.0, vertCamDist);
        float nearDetail = 1.0 - smoothstep(45.0, 160.0, vertCamDist);
        vec4 d0 = texture2D(uDisp0, worldPosition.xz / 160.0);
        vec4 d1 = texture2D(uDisp1, worldPosition.xz / 36.0) * midDetail;
        vec4 d2 = texture2D(uDisp2, worldPosition.xz / 9.5) * nearDetail;
        vec3 d = d0.xyz + d1.xyz + d2.xyz;
        d.y = clamp(d.y, -2.4, 2.8);
        float ampXZ = min(fftAmp, 0.42);
        float swash = sin(uTime * 1.9 + worldPosition.x * 0.25) * 0.035 * (1.0 - shoalingDamp);
        worldPosition.x += d.x * ampXZ;
        worldPosition.y += d.y * fftAmp + swash;
        worldPosition.z += d.z * ampXZ;
        elevation = d.y * fftAmp + swash;
        fftTurb = max(max(d0.w, d1.w * midDetail), d2.w * nearDetail);
        computedNormal = vec3(0.0, 1.0, 0.0);
        steepnessMetric = clamp(fftTurb * 1.4, 0.0, 1.5);
      } else {
        vec3 offset = vec3(0.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);
        float ampScale = clamp(uWaveHeight / 0.42, 0.0, 2.85) * shoalingDamp;

        addGerstnerWave(p, vec2(0.86, 0.51),   0.19 * ampScale, 24.0, 0.62, t, offset, tangent, binormal);
        addGerstnerWave(p, vec2(0.42, -0.91),  0.16 * ampScale, 15.5, 0.72, t, offset, tangent, binormal);
        addGerstnerWave(p, vec2(-0.78, 0.62),  0.13 * ampScale, 10.2, 0.85, t, offset, tangent, binormal);
        addGerstnerWave(p, vec2(0.95, -0.31),  0.10 * ampScale,  6.8, 0.95, t, offset, tangent, binormal);
        addGerstnerWave(p, vec2(-0.35, -0.94), 0.08 * ampScale,  4.4, 1.10, t, offset, tangent, binormal);
        addGerstnerWave(p, vec2(0.18, 0.98),   0.06 * ampScale,  2.9, 1.25, t, offset, tangent, binormal);

        // Gentle rhythmic swash surge right along the beach edge
        float swash = sin(uTime * 1.9 + worldPosition.x * 0.25) * 0.035 * (1.0 - shoalingDamp);
        worldPosition.xyz += offset;
        worldPosition.y += swash;
        elevation = offset.y + swash;
        computedNormal = normalize(cross(binormal, tangent));
        steepnessMetric = clamp(1.0 - computedNormal.y, 0.0, 1.0) * 3.5 + max(elevation / max(uWaveHeight, 0.05), 0.0) * 0.45;
      }
    } else if (uMode == 2) {
      elevation = 0.0;
      computedNormal = vec3(0.0, 1.0, 0.0);
    } else if (uMode == 1) {
      vec2 perp = vec2(-uFlowDir.y, uFlowDir.x);
      float along = dot(p, uFlowDir);
      float meander = sin(along * 0.08) * 3.2;
      float across = dot(p, perp) - meander;

      float w1 = sin(along * 0.72 + t * 1.9);
      float w2 = sin(along * 1.35 - across * 0.55 + t * 2.4) * 0.5;
      float w3 = cos(across * 1.15 + along * 0.35 + t * 1.6) * 0.32;
      elevation = (w1 + w2 + w3) * 0.38 * uWaveHeight * shoalingDamp;

      float dwAlong = (cos(along * 0.72 + t * 1.9) * 0.72 + cos(along * 1.35 - across * 0.55 + t * 2.4) * 0.675) * 0.38 * uWaveHeight * shoalingDamp;
      float dwAcross = (-cos(along * 1.35 - across * 0.55 + t * 2.4) * 0.275 - sin(across * 1.15 + along * 0.35 + t * 1.6) * 0.368) * 0.38 * uWaveHeight * shoalingDamp;
      vec2 grad = uFlowDir * dwAlong + perp * dwAcross;
      worldPosition.y += elevation;
      computedNormal = normalize(vec3(-grad.x, 1.0, -grad.y));
      steepnessMetric = length(grad) * 1.4;
    } else {
      vec3 offset = vec3(0.0);
      vec3 tangent = vec3(1.0, 0.0, 0.0);
      vec3 binormal = vec3(0.0, 0.0, 1.0);
      float ampScale = clamp(uWaveHeight / 0.16, 0.0, 2.5) * shoalingDamp;
      addGerstnerWave(p, vec2(0.75, 0.66),  0.07 * ampScale, 12.0, 0.55, t, offset, tangent, binormal);
      addGerstnerWave(p, vec2(-0.55, 0.83), 0.055 * ampScale, 7.5, 0.65, t, offset, tangent, binormal);
      addGerstnerWave(p, vec2(0.88, -0.47), 0.04 * ampScale,  4.8, 0.80, t, offset, tangent, binormal);
      worldPosition.xyz += offset;
      elevation = offset.y;
      computedNormal = normalize(cross(binormal, tangent));
      steepnessMetric = clamp(1.0 - computedNormal.y, 0.0, 1.0) * 2.5;
    }

    vNormal = computedNormal;
    vWorldPos = worldPosition.xyz;
    vElevation = elevation;
    vSteepness = steepnessMetric;
    vCoastalDepth = trueDepth;
    vFftTurb = fftTurb;

    vec4 clipPos = projectionMatrix * viewMatrix * worldPosition;
    vClipPos = clipPos;
    gl_Position = clipPos;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveSpeed;
  uniform float uWaveHeight;
  uniform float uWaterLevelY;
  uniform float uCoastalFoam;
  uniform float uOpacity;
  uniform float uFresnelPower;
  uniform float uReflectivity;
  uniform float uHalfSize;
  uniform vec2 uFlowDir;
  uniform float uFlowSpeed;
  uniform int uMode; // 0 = lake, 1 = river, 2 = rain-ground, 3 = ocean
  uniform float uRainIntensity;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uMoonPhase;
  uniform sampler2D uReflectionMap;
  uniform float uHasReflection;
  uniform sampler2D uTerrainHeightMap;
  uniform float uTerrainSize;
  uniform float uHasTerrain;
  uniform vec4 uObstacles[${MAX_OBSTACLES}];
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform sampler2D uDisp0;
  uniform sampler2D uDisp1;
  uniform sampler2D uDisp2;
  uniform sampler2D uSlope0;
  uniform sampler2D uSlope1;
  uniform sampler2D uSlope2;
  uniform sampler2D uSlope3;
  uniform float uHasFft;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vElevation;
  varying float vSteepness;
  varying float vCoastalDepth;
  varying float vFftTurb;
  varying vec4 vClipPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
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
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * valueNoise(p);
      p = rot * p * 2.03 + vec2(17.3, 9.2);
      a *= 0.5;
    }
    return v;
  }

  float sampleTerrainYFrag(vec2 xz) {
    if (uHasTerrain < 0.5) return -3.5;
    vec2 uv = (xz + uTerrainSize * 0.5) / max(uTerrainSize, 1.0);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -3.5;
    vec4 tex = texture2D(uTerrainHeightMap, uv);
    float norm = (tex.r * 255.0 * 256.0 + tex.g * 255.0) / 65535.0;
    return norm * 30.0 - 10.0;
  }

  float microWaveHeight(vec2 p, float t) {
    float a = fbm(p * 0.65 + vec2(t * 0.28, -t * 0.19));
    float b = fbm(p * 1.55 - vec2(t * 0.34, t * 0.25));
    return a * 0.62 + b * 0.38;
  }

  float flowNoiseCrossFade(vec2 riverUv, float speedTier, float time) {
    float cycle = time * 0.35;
    float phase0 = fract(cycle);
    float phase1 = fract(cycle + 0.5);
    float blend = abs(2.0 * phase0 - 1.0);
    float n0 = fbm(riverUv - vec2(phase0 * speedTier * 2.2, 0.0));
    float n1 = fbm(riverUv - vec2(phase1 * speedTier * 2.2, 0.0) + vec2(11.3, 5.7));
    return mix(n0, n1, blend);
  }

  vec3 sampleSeabedAndCaustics(vec2 refractedUv, float t, float depth) {
    float sandRipple = sin(refractedUv.x * 2.6 + fbm(refractedUv * 0.9) * 3.5) * 0.5 + 0.5;
    float pebbleCell = valueNoise(refractedUv * 3.4);
    float pebbleMask = smoothstep(0.62, 0.82, pebbleCell);
    vec3 sandCol = mix(vec3(0.54, 0.52, 0.40), vec3(0.76, 0.70, 0.54), sandRipple);
    vec3 pebbleCol = mix(vec3(0.28, 0.32, 0.32), vec3(0.44, 0.46, 0.44), hash21(floor(refractedUv * 3.4)));
    vec3 bed = mix(sandCol, pebbleCol, pebbleMask * 0.55);

    float c1 = abs(sin(refractedUv.x * 2.1 + refractedUv.y * 1.6 + t * 1.5 + fbm(refractedUv * 0.85) * 3.2));
    float c2 = abs(sin(refractedUv.x * 1.6 - refractedUv.y * 2.2 - t * 1.2 + fbm(refractedUv * 0.85 + 4.1) * 3.0));
    float caustic = pow(1.0 - min(c1, c2), 4.2) * (1.0 - smoothstep(0.0, 0.92, depth));
    return bed + vec3(0.55, 0.96, 0.92) * caustic * 0.65;
  }

  float threeLayerSparkle(vec2 p, float t) {
    float l1 = valueNoise(p * 2.2 + vec2(t * 0.52, t * 0.31));
    float l2 = valueNoise(p * 3.1 + vec2(-t * 0.44, t * 0.48) + vec2(7.3, 2.1));
    float l3 = valueNoise(p * 4.5 + vec2(t * 0.29, -t * 0.61) + vec2(15.7, 9.4));
    return smoothstep(0.36, 0.62, l1 * l2 * l3);
  }

  float raindropRings(vec2 uv, float time) {
    vec2 cell = floor(uv);
    vec2 local = fract(uv) - 0.5;
    float rnd = hash21(cell);
    float cycle = fract(time * (0.75 + rnd * 0.55) + rnd * 6.2831);
    vec2 dropCenter = vec2(hash21(cell + 17.3) - 0.5, hash21(cell + 41.7) - 0.5) * 0.55;
    float dist = length(local - dropCenter);
    float radius = cycle * 0.48;
    return exp(-abs(dist - radius) * 34.0) * (1.0 - cycle);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float t = uTime * uWaveSpeed;
    float camDist = length(cameraPosition - vWorldPos);
    float detailFade = 1.0 - smoothstep(18.0, 95.0, camDist);

    // Exact terrain-relative depth for Dedicated Near-Shore Coastal Rendering
    float terrainY = sampleTerrainYFrag(p);
    float trueDepth = uWaterLevelY - terrainY;

    // Discard pixels far inland above water surface (except rain-ground mode)
    if (uMode != 2 && trueDepth < -0.14) {
      discard;
    }

    vec2 perp = vec2(-uFlowDir.y, uFlowDir.x);
    float riverAlong = dot(p, uFlowDir);
    float riverMeander = sin(riverAlong * 0.08) * 3.2;
    float riverAcross = dot(p, perp) - riverMeander;
    float riverChannelWidth = 8.5 + sin(riverAlong * 0.14) * 2.5;
    float riverCenterFactor = 1.0 - smoothstep(0.0, riverChannelWidth, abs(riverAcross));
    float speedTier = (floor(riverCenterFactor * 6.0) + 2.0) / 8.0 * max(uFlowSpeed, 0.4);
    vec2 flowP = (uMode == 1)
      ? vec2(riverAlong, riverAcross)
      : (p - uFlowDir * (uTime * uFlowSpeed));

    // 1. Dual-layer noise surface tilt (drives both normals and underwater refraction)
    vec3 microNormal = vec3(0.0);
    vec2 surfaceTilt = vec2(0.0);
    float microH = 0.5;
    if (uMode != 2) {
      float eps = 0.08;
      if (uMode == 1) {
        microH = flowNoiseCrossFade(flowP * 0.55, speedTier, uTime);
        float hx = flowNoiseCrossFade((flowP + vec2(eps, 0.0)) * 0.55, speedTier, uTime);
        float hz = flowNoiseCrossFade((flowP + vec2(0.0, eps)) * 0.55, speedTier, uTime);
        surfaceTilt = vec2((microH - hx) / eps, (microH - hz) / eps);
      } else {
        microH = microWaveHeight(flowP, t);
        float hx = microWaveHeight(flowP + vec2(eps, 0.0), t);
        float hz = microWaveHeight(flowP + vec2(0.0, eps), t);
        surfaceTilt = vec2((microH - hx) / eps, (microH - hz) / eps);
      }
      // Near-shore water has calmer, finer capillary ripples than deep ocean chop
      float coastalCalm = mix(0.45, 1.0, smoothstep(0.0, 2.2, trueDepth));
      float strength = (uMode == 3 ? 0.34 : 0.24) * (0.35 + 0.65 * detailFade) * coastalCalm;
      microNormal = vec3(surfaceTilt.x * strength, 0.0, surfaceTilt.y * strength);
    }

    // 2. Interactive avatar footstep ripples
    float avatarRippleFoam = 0.0;
    vec2 avatarNormalOffset = vec2(0.0);
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 rip = uRipples[i];
      if (rip.w > 0.01) {
        float age = uTime - rip.z;
        if (age > 0.0 && age < 2.8) {
          vec2 delta = p - rip.xy;
          float dist = length(delta);
          float waveRadius = age * 2.25;
          float band = exp(-abs(dist - waveRadius) * 4.2);
          float fade = (1.0 - age / 2.8) * rip.w;
          float osc = sin((dist - waveRadius) * 14.0);
          avatarRippleFoam += band * fade * 0.78;
          if (dist > 0.001) {
            avatarNormalOffset += (delta / dist) * (osc * band * fade * 0.32);
          }
        }
      }
    }

    // 3. Dedicated Near-Shore Coastal Surf + Obstacle Contact Foam
    float obstacleFoam = 0.0;
    float shallowBoost = 0.0;
    float darkShoreLine = 0.0;
    float foamNoise = fbm(p * 1.15 + vec2(t * 0.22, -t * 0.16));

    // A) True Terrain Coastline Rendering (near-shore rolling surf bands + lacy swash)
    float coastalSurfFoam = 0.0;
    float coastalZone = 0.0;
    if (uMode != 2 && uHasTerrain > 0.5) {
      coastalZone = 1.0 - smoothstep(0.0, 2.8, trueDepth);
      // Inward-rolling shore-breaking surf ribbons (multiple crests washing toward beach)
      float surfPhase = trueDepth * 8.5 + uTime * 2.4 + foamNoise * 3.4;
      float surfBand = pow(max(0.0, sin(surfPhase)), 5.0) * smoothstep(2.4, 0.12, trueDepth);
      float lacyBreakup = smoothstep(0.28, 0.74, foamNoise + (1.0 - clamp(trueDepth / 1.5, 0.0, 1.0)) * 0.35);
      // Crisp immediate shoreline foam rim where water kisses wet sand
      float beachRim = exp(-abs(trueDepth - 0.06) * 9.5) * (0.65 + 0.35 * foamNoise);
      coastalSurfFoam = (surfBand * lacyBreakup * 0.95 + beachRim * 0.92) * uCoastalFoam;

      // Subtle shoreline dark contact line right under the foam rim
      darkShoreLine = max(darkShoreLine, exp(-abs(trueDepth - 0.02) * 16.0) * 0.55);
    }

    // B) Scene primitive obstacle shoreline foam & river V-wake
    for (int i = 0; i < ${MAX_OBSTACLES}; i++) {
      vec4 obs = uObstacles[i];
      if (obs.w > 0.5) {
        vec2 toP = p - obs.xy;
        float dist = length(toP) - obs.z;
        if (dist < 3.4) {
          darkShoreLine = max(darkShoreLine, exp(-abs(dist - 0.05) * 18.0));
          float shoreWave = sin(dist * 9.0 - uTime * 3.2 + foamNoise * 4.0) * 0.5 + 0.5;
          float lacy = smoothstep(0.32, 0.74, foamNoise + (1.0 - clamp(dist / 1.8, 0.0, 1.0)) * 0.45);
          obstacleFoam = max(obstacleFoam, smoothstep(1.55, 0.06, dist) * (0.45 + 0.55 * shoreWave) * lacy);
          shallowBoost = max(shallowBoost, smoothstep(3.4, 0.0, dist));
        }
        if (uMode == 1 && dist > -0.2 && dist < 4.8) {
          float along = dot(toP, uFlowDir);
          float across = abs(dot(toP, perp));
          if (along > 0.0 && along < 4.5) {
            float wakeWidth = obs.z + along * 0.28;
            float wakeEdge = exp(-abs(across - wakeWidth * 0.72) * 3.8);
            obstacleFoam = max(obstacleFoam, wakeEdge * (1.0 - along / 4.5) * 0.80);
          }
        }
      }
    }

    // Unified physical depth factor (0 = crystal-clear coastal shoal, 1 = deep open sea)
    float normalizedDepth = clamp(trueDepth / 3.2, 0.0, 1.0);
    float waterDepth = clamp(normalizedDepth * (1.0 - shallowBoost * 0.75), 0.01, 1.0);

    // 4. Rain-ground puddles
    float puddleMask = 1.0;
    float rainRingEffect = 0.0;
    if (uMode == 2) {
      float wetness = fbm(p * 0.35);
      puddleMask = smoothstep(0.42, 0.66, wetness);
      float dropsA = raindropRings(p * 1.15, uTime);
      float dropsB = raindropRings(p * 1.85 + vec2(3.1, 7.4), uTime * 1.15);
      rainRingEffect = (dropsA + dropsB * 0.7) * uRainIntensity * (0.35 + 0.65 * puddleMask);
      microNormal = vec3(rainRingEffect * 0.26, 0.0, -rainRingEffect * 0.26);
    }

    float fftLeanRough = 0.0;
    float fftPixelTurb = 0.0;
    vec3 N;
    if (uMode == 3 && uHasFft > 0.5) {
      float midFade = 1.0 - smoothstep(140.0, 420.0, camDist);
      float nearFade = 1.0 - smoothstep(45.0, 160.0, camDist);
      float microFade = 1.0 - smoothstep(12.0, 55.0, camDist);
      vec4 s0 = texture2D(uSlope0, p / 160.0);
      vec4 s1 = texture2D(uSlope1, p / 36.0) * midFade;
      vec4 s2 = texture2D(uSlope2, p / 9.5) * nearFade;
      vec4 s3 = texture2D(uSlope3, p / 2.1) * microFade;
      vec2 s = s0.xy + s1.xy + s2.xy + s3.xy;
      float slopeScale = clamp(uWaveHeight / 0.42, 0.25, 2.1);
      vec3 fftNormal = normalize(vec3(-s.x * slopeScale, 1.0, -s.y * slopeScale));
      float leanVar = max(0.0, (s0.z + s1.z + s2.z + s3.z) - (s.x * s.x + s.y * s.y));
      fftLeanRough = clamp(sqrt(leanVar) * 1.35, 0.0, 0.85);
      float t0 = texture2D(uDisp0, p / 160.0).w;
      float t1 = texture2D(uDisp1, p / 36.0).w * midFade;
      float t2 = texture2D(uDisp2, p / 9.5).w * nearFade;
      fftPixelTurb = max(vFftTurb, max(max(t0, t1), t2));
      N = normalize(fftNormal + vec3(avatarNormalOffset.x, 0.0, avatarNormalOffset.y));
    } else {
      N = normalize(vNormal + microNormal + vec3(avatarNormalOffset.x, 0.0, avatarNormalOffset.y));
    }
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = clamp(0.02 + 0.98 * pow(1.0 - NdotV, max(uFresnelPower, 3.0)), 0.02, 0.95);

    // 5. Distinct Coastal Shallow Turquoise vs Deep Open-Ocean Beer-Lambert + SSS
    float normElevation = clamp(vElevation / max(uWaveHeight, 0.05) * 0.5 + 0.5, 0.0, 1.0);
    vec3 coastalAqua = vec3(0.08, 0.72, 0.76);
    vec3 shallowMix = mix(coastalAqua, uShallowColor, smoothstep(0.0, 0.35, waterDepth));
    vec3 waterBody = mix(shallowMix, uDeepColor, smoothstep(0.18, 0.88, waterDepth));

    if (uMode == 2) {
      vec3 dampStone = uDeepColor * (0.85 + 0.3 * valueNoise(p * 3.2));
      waterBody = mix(dampStone, uShallowColor * 0.55, puddleMask);
    } else {
      // Coastal underwater refracted sand + bright sunlight caustics
      vec2 refractedUv = p + surfaceTilt * (0.24 + waterDepth * 0.32);
      vec3 seabedCol = sampleSeabedAndCaustics(refractedUv, t, waterDepth);
      float seabedVisibility = (1.0 - smoothstep(0.02, 0.68, waterDepth)) * (1.0 - fresnel * 0.55);
      waterBody = mix(waterBody, seabedCol * mix(vec3(1.0), coastalAqua * 1.35, 0.35), seabedVisibility * 0.84);

      // Deep-ocean backlit Subsurface Scattering in wave crests
      vec3 sssDir = normalize(L + N * 0.45);
      float sssBacklight = pow(clamp(dot(V, -sssDir), 0.0, 1.0), 3.5);
      float sssCrest = smoothstep(0.35, 1.0, normElevation) * (uMode == 3 ? 1.15 : 0.62) * (1.0 - coastalZone * 0.5);
      vec3 sssColor = mix(uShallowColor, vec3(0.10, 0.82, 0.76), 0.55);
      waterBody += sssColor * (sssBacklight * 0.75 + 0.22) * sssCrest * 0.52;
    }

    if (uMode != 2) {
      waterBody = mix(waterBody, uDeepColor * 0.35, darkShoreLine * 0.65);
    }

    // 6. Sky + Planar Reflection (attenuated in shallow coastal zone so beach seabed shines through)
    vec3 R = reflect(-V, N);
    float reflElev = clamp(R.y, 0.0, 1.0);
    vec3 analyticalSky = mix(uFogColor, uSkyColor, pow(reflElev, 0.65));
    float sunVisWater = smoothstep(-0.08, 0.08, L.y);
    analyticalSky += uSunColor * pow(max(dot(R, L), 0.0), 24.0) * 0.35 * sunVisWater;
    vec3 LMoon = normalize(uMoonDir);
    float moonVisWater = smoothstep(-0.04, 0.06, LMoon.y) * (0.35 + 0.65 * sin(clamp(uMoonPhase, 0.0, 1.0) * 3.14159265));
    analyticalSky += vec3(0.75, 0.88, 1.0) * pow(max(dot(R, LMoon), 0.0), 18.0) * 0.48 * moonVisWater;

    vec3 envColor = analyticalSky;
    if (uHasReflection > 0.5) {
      vec2 ndc = (vClipPos.xy / max(vClipPos.w, 0.0001)) * 0.5 + 0.5;
      float distortScale = (uMode == 2) ? 0.022 : (uMode == 3 ? 0.068 : 0.050);
      vec2 reflUv = clamp(vec2(1.0 - ndc.x, ndc.y) + N.xz * distortScale, 0.004, 0.996);
      vec3 planarSample = texture2D(uReflectionMap, reflUv).rgb;
      envColor = mix(analyticalSky, planarSample, (uMode == 2) ? 0.92 : 0.78);
    }

    float NdotL = max(dot(N, L), 0.0) * sunVisWater;
    float NdotLMoon = max(dot(N, LMoon), 0.0) * moonVisWater;
    vec3 litBody = waterBody * (0.56 + 0.44 * NdotL + 0.36 * NdotLMoon);
    float depthReflMod = mix(0.28, 1.0, smoothstep(0.05, 0.58, waterDepth));
    float reflScale = clamp(uReflectivity, 0.0, 1.5);
    float reflMix = (uMode == 2)
      ? clamp(mix(0.16, 0.90, puddleMask) * clamp(fresnel + 0.30, 0.0, 0.94) * reflScale, 0.0, 0.96)
      : clamp((fresnel * 0.86 + 0.08) * depthReflMod * reflScale, 0.0, 0.96);
    vec3 surfaceColor = mix(litBody, envColor, reflMix);

    // 7. Dual-lobe GGX sun specular + 3-layer sliding peak sparkles
    float NdotH = max(dot(N, H), 0.0);
    float tightPower = (uMode == 2) ? mix(40.0, 260.0, puddleMask) : mix(320.0, 88.0, fftLeanRough);
    float tightGlint = pow(NdotH, tightPower) * mix(2.2, 1.45, fftLeanRough);
    float broadSheen = pow(NdotH, mix(32.0, 14.0, fftLeanRough)) * mix(0.24, 0.34, fftLeanRough);
    float sparkleMask = (uMode == 2)
      ? 0.0
      : threeLayerSparkle(flowP * 0.75, t) * pow(max(dot(R, L), 0.0), 6.0) * detailFade * 2.6;
    vec3 sunSpec = uSunColor * (tightGlint + broadSheen + sparkleMask) * sunVisWater;
    vec3 HMoon = normalize(LMoon + V);
    float NdotHMoon = max(dot(N, HMoon), 0.0);
    float moonTight = pow(NdotHMoon, 92.0) * 2.65;
    float moonBroad = pow(NdotHMoon, 14.0) * 0.78;
    float moonSparkle = (uMode == 2) ? 0.0 : threeLayerSparkle(flowP * 0.68, t) * pow(max(dot(R, LMoon), 0.0), 3.5) * detailFade * 3.4;
    vec3 moonSpec = vec3(0.84, 0.92, 1.0) * (moonTight + moonBroad + moonSparkle) * moonVisWater;
    vec3 specularColor = (sunSpec + moonSpec) * (uMode == 2 ? mix(0.25, 1.0, puddleMask) : 1.0) * mix(0.22, 1.5, reflScale / 1.5);

    // 8. Combine Open-Sea Whitecaps + Coastal Rolling Surf Foam + Obstacle Foam + Avatar Ripples
    float whitecapFoam = 0.0;
    if (uMode == 3) {
      float lacyPattern = fbm(flowP * 1.45 + vec2(t * 0.25, t * 0.12));
      if (uHasFft > 0.5) {
        float jacobianMask = smoothstep(0.18, 0.65, fftPixelTurb) * (1.0 - coastalZone * 0.65);
        whitecapFoam = jacobianMask * smoothstep(0.30, 0.70, lacyPattern) * 0.92;
      } else {
        float crestMask = smoothstep(0.55, 1.15, vSteepness + (microH - 0.45) * 0.55) * (1.0 - coastalZone * 0.7);
        whitecapFoam = crestMask * smoothstep(0.36, 0.72, lacyPattern) * 0.85;
      }
    } else if (uMode == 0) {
      whitecapFoam = smoothstep(0.76, 1.0, normElevation + microH * 0.18) * 0.20;
    }

    float riverStreak = (uMode == 1)
      ? smoothstep(0.64, 0.92, flowNoiseCrossFade(vec2(flowP.x * 0.38, flowP.y * 1.8), speedTier * 1.2, uTime)) * 0.34
      : 0.0;

    float totalFoam = clamp(
      whitecapFoam + coastalSurfFoam + riverStreak + obstacleFoam * 0.85 + avatarRippleFoam + rainRingEffect * 0.78,
      0.0,
      1.0
    );
    vec3 shadedFoam = uFoamColor * (0.76 + 0.24 * NdotL);
    vec3 finalColor = mix(surfaceColor + specularColor, shadedFoam, totalFoam);

    // 9. Atmospheric horizon fog + Soft Coastal Shoreline Alpha Feathering
    if (uMode == 3 && uHasFft > 0.5) {
      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      float sunVisHoriz = smoothstep(-0.20, 0.05, L.y);
      vec3 exactHorizon = uFogColor + uSunColor * (0.05 + 0.16 * pow(max(dot(viewDir, L), 0.0), 3.0)) * sunVisHoriz;
      float horizonFog = smoothstep(uHalfSize * 0.32, uHalfSize * 0.96, camDist);
      finalColor = mix(finalColor, exactHorizon, horizonFog);
    } else {
      float horizonFog = smoothstep(uHalfSize * 0.32, uHalfSize * 0.95, camDist);
      finalColor = mix(finalColor, uFogColor, horizonFog * 0.88);
    }

    float radialDist = length(vWorldPos.xz) / max(uHalfSize, 1.0);
    float edgeFade = 1.0 - smoothstep(0.84, 1.0, radialDist);
    float shoreFeather = (uMode == 2 || uHasTerrain < 0.5)
      ? 1.0
      : smoothstep(-0.08, 0.24, trueDepth);
    // Keep crisp foam visible even right on the shallow wet swash edge
    float coastalAlpha = max(shoreFeather * mix(uOpacity * 0.42, uOpacity, smoothstep(0.0, 0.85, waterDepth)), totalFoam * smoothstep(-0.10, 0.04, trueDepth) * max(uOpacity, 0.35));
    float finalAlpha = (uMode == 2)
      ? mix(0.76, uOpacity, puddleMask) * edgeFade
      : coastalAlpha * edgeFade;

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

function buildEncodedHeightTexture(
  heights: Float32Array,
  resolution: number,
): THREE.DataTexture {
  const data = new Uint8Array(resolution * resolution * 4);
  for (let i = 0; i < heights.length; i++) {
    const norm = Math.max(0, Math.min(1, (heights[i] + 10.0) / 30.0));
    const enc = Math.round(norm * 65535);
    data[i * 4] = (enc >> 8) & 255;
    data[i * 4 + 1] = enc & 255;
    data[i * 4 + 2] = 0;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dual-Zone Water Renderer:
 * - Deep Open-Ocean: 6-wave 3D Gerstner swells (live editable wave height/speed), Beer-Lambert absorption, SSS, 3-layer sparkles
 * - Near-Shore Coastal Zone: GPU terrain-heightmap depth sampling, wave shoaling damping, emerald shallow refraction/caustics,
 *   rolling inward shore-breaking surf ribbons, and soft shoreline alpha feathering.
 */
export function WaterSurface({
  spec,
  primitives = [],
  avatarPosRef,
  terrainHeightsRef,
  terrainResolution = 97,
  terrainSize = 96,
  terrainRevision = 0,
  coastalFoamIntensity = 1.0,
  reflectivity = 0.95,
  skyColor = "#104a8e",
  fogColor = "#8ecbe6",
  sunDir,
  sunColor = "#fff1d0",
  moonDir,
  moonPhase = 0.45,
  qualityPreset = "medium",
  reducedMotion = false,
}: WaterSurfaceProps) {
  const { gl, scene, camera } = useThree();
  const water = useMemo(() => normalizeWaterSpec(spec), [spec]);
  const segments = getWaterSegmentsForQuality(qualityPreset);
  const reflectionRes = water.planarReflection
    ? getReflectionResolutionForQuality(qualityPreset)
    : 0;

  const meshRef = useRef<THREE.Mesh | null>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const oceanSimRef = useRef<InstanceType<typeof OceanSim> | null>(null);
  const mirrorCameraRef = useRef<THREE.PerspectiveCamera>(new THREE.PerspectiveCamera());
  const lastAvatarPosRef = useRef<THREE.Vector3>(new THREE.Vector3(999, 0, 999));
  const rippleIndexRef = useRef(0);
  const lastRippleTimeRef = useRef(0);
  const reflectionFrameRef = useRef(0);

  // Upload SL terrain heightmap to GPU for exact coastal depth & shore-breaking surf
  const terrainHeightTex = useMemo(() => {
    void terrainRevision;
    if (!terrainHeightsRef?.current) return null;
    return buildEncodedHeightTexture(terrainHeightsRef.current, terrainResolution);
  }, [terrainHeightsRef, terrainResolution, terrainRevision]);

  useEffect(() => {
    return () => {
      terrainHeightTex?.dispose();
    };
  }, [terrainHeightTex]);

  const obstacleUniforms = useMemo(() => {
    const extracted = extractWaterObstacles(primitives, MAX_OBSTACLES);
    return Array.from({ length: MAX_OBSTACLES }, (_, i) => {
      const obs = extracted[i];
      return obs
        ? new THREE.Vector4(obs.x, obs.z, obs.radius, 1)
        : new THREE.Vector4(0, 0, 0, 0);
    });
  }, [primitives]);

  const rippleUniforms = useMemo(
    () => Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0)),
    [],
  );

  const reflectionTarget = useMemo(() => {
    if (reflectionRes <= 0) return null;
    return new THREE.WebGLRenderTarget(reflectionRes, reflectionRes, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
  }, [reflectionRes]);

  useEffect(() => {
    return () => {
      reflectionTarget?.dispose();
    };
  }, [reflectionTarget]);

  const geometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(water.size, water.size, segments, segments);
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, [water.size, segments]);

  const modeInt =
    water.mode === "ocean"
      ? 3
      : water.mode === "rain-ground"
        ? 2
        : water.mode === "river"
          ? 1
          : 0;

  // Create ShaderMaterial once and update uniforms reactively for smooth 60fps slider tuning
  const material = useMemo(() => {
    const resolvedSunDir = (sunDir ?? new THREE.Vector3(24, 15, -36)).clone().normalize();
    const resolvedMoonDir = (moonDir ?? new THREE.Vector3(8, 6, -32)).clone().normalize();
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uWaveHeight: { value: reducedMotion ? water.waveHeight * 0.25 : water.waveHeight },
        uWaveSpeed: { value: reducedMotion ? water.waveSpeed * 0.2 : water.waveSpeed },
        uWaterLevelY: { value: water.levelY },
        uCoastalFoam: { value: coastalFoamIntensity },
        uOpacity: { value: water.opacity },
        uFresnelPower: { value: water.fresnelPower ?? 4.2 },
        uReflectivity: { value: reflectivity },
        uHalfSize: { value: water.size * 0.5 },
        uFlowDir: {
          value: new THREE.Vector2(water.flowDirection?.x ?? 1, water.flowDirection?.z ?? 0),
        },
        uFlowSpeed: { value: reducedMotion ? (water.flowSpeed ?? 0) * 0.25 : (water.flowSpeed ?? 0) },
        uMode: { value: modeInt },
        uRainIntensity: { value: water.rainIntensity ?? 0 },
        uDeepColor: { value: new THREE.Color(water.deepColor) },
        uShallowColor: { value: new THREE.Color(water.shallowColor) },
        uFoamColor: { value: new THREE.Color(water.foamColor ?? "#edf9ff") },
        uSkyColor: { value: new THREE.Color(skyColor) },
        uFogColor: { value: new THREE.Color(fogColor) },
        uSunColor: { value: new THREE.Color(sunColor) },
        uSunDir: { value: resolvedSunDir },
        uMoonDir: { value: resolvedMoonDir },
        uMoonPhase: { value: moonPhase },
        uReflectionMap: { value: reflectionTarget?.texture ?? null },
        uHasReflection: { value: reflectionTarget ? 1.0 : 0.0 },
        uTerrainHeightMap: { value: terrainHeightTex },
        uTerrainSize: { value: terrainSize },
        uHasTerrain: { value: terrainHeightTex ? 1.0 : 0.0 },
        uObstacles: { value: obstacleUniforms },
        uRipples: { value: rippleUniforms },
        uDisp0: { value: null },
        uDisp1: { value: null },
        uDisp2: { value: null },
        uSlope0: { value: null },
        uSlope1: { value: null },
        uSlope2: { value: null },
        uSlope3: { value: null },
        uHasFft: { value: 0 },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    materialRef.current = material;
  }, [material]);

  useEffect(() => {
    const u = material.uniforms;
    u.uWaveHeight.value = reducedMotion ? water.waveHeight * 0.25 : water.waveHeight;
    u.uWaveSpeed.value = reducedMotion ? water.waveSpeed * 0.2 : water.waveSpeed;
    u.uWaterLevelY.value = water.levelY;
    u.uCoastalFoam.value = coastalFoamIntensity;
    u.uOpacity.value = water.opacity;
    u.uFresnelPower.value = water.fresnelPower ?? 4.2;
    u.uReflectivity.value = reflectivity;
    u.uHalfSize.value = water.size * 0.5;
    (u.uFlowDir.value as THREE.Vector2).set(water.flowDirection?.x ?? 1, water.flowDirection?.z ?? 0);
    u.uFlowSpeed.value = reducedMotion ? (water.flowSpeed ?? 0) * 0.25 : (water.flowSpeed ?? 0);
    u.uMode.value = modeInt;
    u.uRainIntensity.value = water.rainIntensity ?? 0;
    (u.uDeepColor.value as THREE.Color).set(water.deepColor);
    (u.uShallowColor.value as THREE.Color).set(water.shallowColor);
    (u.uFoamColor.value as THREE.Color).set(water.foamColor ?? "#edf9ff");
    (u.uSkyColor.value as THREE.Color).set(skyColor);
    (u.uFogColor.value as THREE.Color).set(fogColor);
    (u.uSunColor.value as THREE.Color).set(sunColor);
    if (sunDir) {
      (u.uSunDir.value as THREE.Vector3).copy(sunDir).normalize();
    }
    if (moonDir) {
      (u.uMoonDir.value as THREE.Vector3).copy(moonDir).normalize();
    }
    u.uMoonPhase.value = moonPhase;
    u.uReflectionMap.value = reflectionTarget?.texture ?? null;
    u.uHasReflection.value = reflectionTarget ? 1.0 : 0.0;
    u.uTerrainHeightMap.value = terrainHeightTex;
    u.uTerrainSize.value = terrainSize;
    u.uHasTerrain.value = terrainHeightTex ? 1.0 : 0.0;
    u.uObstacles.value = obstacleUniforms;
  }, [
    material,
    water,
    modeInt,
    coastalFoamIntensity,
    reflectivity,
    skyColor,
    fogColor,
    sunDir,
    sunColor,
    moonDir,
    moonPhase,
    reducedMotion,
    reflectionTarget,
    terrainHeightTex,
    terrainSize,
    obstacleUniforms,
  ]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  // Initialize 4-cascade GPU Stockham FFT Ocean simulator when in ocean mode
  useEffect(() => {
    if (modeInt !== 3 || !water.enabled) {
      oceanSimRef.current = null;
      if (materialRef.current) {
        materialRef.current.uniforms.uHasFft.value = 0;
      }
      return;
    }

    let sim: InstanceType<typeof OceanSim> | null = null;
    try {
      sim = new OceanSim(gl);
      oceanSimRef.current = sim;
    } catch {
      oceanSimRef.current = null;
    }

    return () => {
      oceanSimRef.current = null;
      if (materialRef.current) {
        materialRef.current.uniforms.uHasFft.value = 0;
      }
      sim?.dispose();
    };
  }, [gl, modeInt, water.enabled]);

  const lookTargetVec = useRef(new THREE.Vector3());
  const dirVec = useRef(new THREE.Vector3());

  useFrame((_, delta) => {
    const mat = materialRef.current;
    if (!mat || !water.enabled) return;

    const dt = Math.min(delta, 0.1);
    const nextTime = (mat.uniforms.uTime.value as number) + dt;
    mat.uniforms.uTime.value = nextTime;

    // 0. Step 4-cascade GPU Stockham FFT ocean simulation in ocean mode
    const sim = oceanSimRef.current;
    if (modeInt === 3 && sim) {
      const speedScale = reducedMotion
        ? Math.max(0.05, water.waveSpeed * 0.2)
        : Math.max(0.2, water.waveSpeed);
      sim.update(dt * speedScale);
      mat.uniforms.uDisp0.value = sim.displacement[0];
      mat.uniforms.uDisp1.value = sim.displacement[1];
      mat.uniforms.uDisp2.value = sim.displacement[2];
      mat.uniforms.uSlope0.value = sim.slope[0];
      mat.uniforms.uSlope1.value = sim.slope[1];
      mat.uniforms.uSlope2.value = sim.slope[2];
      mat.uniforms.uSlope3.value = sim.slope[3];
      mat.uniforms.uHasFft.value = 1;
    } else {
      mat.uniforms.uHasFft.value = 0;
    }

    // 1. Track avatar movement and spawn expanding water ripples
    const trackedPos = avatarPosRef?.current ?? camera.position;
    const moveDistSq =
      (trackedPos.x - lastAvatarPosRef.current.x) ** 2 +
      (trackedPos.z - lastAvatarPosRef.current.z) ** 2;

    if (moveDistSq > 0.35 && nextTime - lastRippleTimeRef.current > 0.28) {
      const idx = rippleIndexRef.current % MAX_RIPPLES;
      rippleUniforms[idx].set(trackedPos.x, trackedPos.z, nextTime, 1.0);
      rippleIndexRef.current += 1;
      lastRippleTimeRef.current = nextTime;
      lastAvatarPosRef.current.set(trackedPos.x, 0, trackedPos.z);
    }

    // 2. Real-time planar reflection pass (reuses previous frame every 2nd frame on Medium)
    const mesh = meshRef.current;
    if (reflectionTarget && mesh && camera instanceof THREE.PerspectiveCamera) {
      reflectionFrameRef.current += 1;
      const shouldUpdateReflection =
        qualityPreset === "high" || reflectionFrameRef.current % 2 === 1;
      if (!shouldUpdateReflection) return;

      const mirrorCam = mirrorCameraRef.current;
      mirrorCam.fov = camera.fov;
      mirrorCam.aspect = camera.aspect;
      mirrorCam.near = camera.near;
      mirrorCam.far = camera.far;
      mirrorCam.updateProjectionMatrix();

      const planeY = water.levelY;
      mirrorCam.position.set(camera.position.x, 2 * planeY - camera.position.y, camera.position.z);

      camera.getWorldDirection(dirVec.current);
      lookTargetVec.current.copy(camera.position).add(dirVec.current);
      lookTargetVec.current.y = 2 * planeY - lookTargetVec.current.y;
      mirrorCam.up.set(0, -1, 0);
      mirrorCam.lookAt(lookTargetVec.current);
      mirrorCam.updateMatrixWorld();

      const prevTarget = gl.getRenderTarget();
      const prevVisible = mesh.visible;
      mesh.visible = false;
      gl.setRenderTarget(reflectionTarget);
      gl.clear();
      gl.render(scene, mirrorCam);
      gl.setRenderTarget(prevTarget);
      mesh.visible = prevVisible;
    }
  });

  if (!water.enabled) return null;

  return (
    <>
      <mesh
        ref={meshRef}
        name="WorldWaterSurface"
        raycast={() => null}
        position={[0, water.levelY, 0]}
        geometry={geometry}
        material={material}
        renderOrder={0}
      />
      {water.mode === "rain-ground" && (water.rainIntensity ?? 0) > 0 && (
        <RainParticles
          intensity={water.rainIntensity}
          areaSize={Math.min(water.size, 42)}
          qualityPreset={qualityPreset}
          reducedMotion={reducedMotion}
        />
      )}
    </>
  );
}
