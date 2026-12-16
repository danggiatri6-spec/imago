import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { WorldFilterId } from "./environmentConfig";
import { hexToRgbNormalized, type WorldShaderFilterParams } from "./customFilterPresets";
import { applyVanGoghWorldMaterial, getVanGoghTier, type VanGoghSharedUniforms } from "./vanGoghWorldPipeline";

export interface WorldFilterOption {
  id: WorldFilterId;
  icon: string;
  label: string;
  desc: string;
}

export const WORLD_FILTER_OPTIONS: readonly WorldFilterOption[] = [
  { id: "none", icon: "🌐", label: "原画", desc: "标准 3D 实时渲染" },
  { id: "manga", icon: "📖", label: "日本漫画", desc: "黑白网点、钢笔描边与纸张质感" },
  { id: "manga-color", icon: "🎨", label: "彩色日漫", desc: "赛璐璐色阶、漫画描边与网点阴影" },
  { id: "anime-clear", icon: "🌸", label: "Anime 清透", desc: "新海诚向通透色调、空气柔光与极细轮廓线" },
  { id: "cyberpunk", icon: "🌃", label: "赛博朋克", desc: "霓虹青粉双色映射、高光泛光与轻微色散" },
  { id: "dreamcore", icon: "🫧", label: "梦核", desc: "柔焦光晕、低饱和怀旧偏色与朦胧暗角" },
  { id: "dark-fantasy", icon: "🗡️", label: "暗黑奇幻", desc: "哥特暗调、冷紫阴影与鎏金高光对比" },
  { id: "vangogh-impression", icon: "🌾", label: "梵高 · 印象轻量", desc: "保留场景结构，叠加三维世界笔触与画布肌理" },
  { id: "vangogh", icon: "🌻", label: "梵高 · 经典星夜", desc: "强烈蓝黄对比、旋涡天空与厚涂油画笔触" },
  { id: "vangogh-dream", icon: "🌌", label: "梵高 · 沉浸梦境", desc: "动态流动星夜、金色光斑与全场景油画沉浸" },
  { id: "semi-realistic", icon: "✨", label: "半写实", desc: "柔光空气感、细腻微反差与自然色调" },
];

export const MANGA_WORLD_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uColorMode: { value: 0.0 },
    uWorldStrength: { value: 1.0 },
    uTime: { value: 0.0 },
    uVgTier: { value: 2.0 },
    uUseCustom: { value: 0.0 },
    uCustSat: { value: 1.0 },
    uCustContrast: { value: 1.0 },
    uCustGamma: { value: 1.0 },
    uCustBloomInt: { value: 0.0 },
    uCustBloomThresh: { value: 0.5 },
    uCustEdgeStr: { value: 0.0 },
    uCustEdgeCol: { value: new THREE.Vector3(0.08, 0.1, 0.2) },
    uCustShadowTint: { value: new THREE.Vector3(0.05, 0.08, 0.16) },
    uCustShadowMix: { value: 0.0 },
    uCustHighTint: { value: new THREE.Vector3(1.0, 0.96, 0.9) },
    uCustHighMix: { value: 0.0 },
    uCustChromatic: { value: 0.0 },
    uCustVignette: { value: 0.0 },
    uCustGrain: { value: 0.0 },
    uCustScanline: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uColorMode;
    uniform float uWorldStrength;
    uniform float uTime;
    uniform float uVgTier;
    uniform float uUseCustom;
    uniform float uCustSat;
    uniform float uCustContrast;
    uniform float uCustGamma;
    uniform float uCustBloomInt;
    uniform float uCustBloomThresh;
    uniform float uCustEdgeStr;
    uniform vec3 uCustEdgeCol;
    uniform vec3 uCustShadowTint;
    uniform float uCustShadowMix;
    uniform vec3 uCustHighTint;
    uniform float uCustHighMix;
    uniform float uCustChromatic;
    uniform float uCustVignette;
    uniform float uCustGrain;
    uniform float uCustScanline;
    varying vec2 vUv;

    float getLuma(vec3 c) {
      vec3 mapped = c / (1.0 + c);
      float lin = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      return pow(clamp(lin, 0.0, 1.0), 0.4545);
    }

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float halftoneDot(vec2 fragCoord, float pitch, float coverage) {
      vec2 rot = vec2(
        fragCoord.x * 0.70710678 - fragCoord.y * 0.70710678,
        fragCoord.x * 0.70710678 + fragCoord.y * 0.70710678
      );
      vec2 cell = fract(rot / pitch) - 0.5;
      float dist = length(cell);
      float radius = clamp(coverage, 0.0, 0.72);
      return 1.0 - smoothstep(radius - 0.08, radius + 0.08, dist);
    }

    void main() {
      float stepScale = clamp(uResolution.y / 920.0, 0.85, 2.0);
      vec2 texel = (1.0 / max(uResolution, vec2(1.0))) * stepScale;

      vec3 cTL = texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y)).rgb;
      vec3 cTC = texture2D(tDiffuse, vUv + vec2(     0.0,  texel.y)).rgb;
      vec3 cTR = texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y)).rgb;
      vec3 cML = texture2D(tDiffuse, vUv + vec2(-texel.x,      0.0)).rgb;
      vec3 cMC = texture2D(tDiffuse, vUv).rgb;
      vec3 cMR = texture2D(tDiffuse, vUv + vec2( texel.x,      0.0)).rgb;
      vec3 cBL = texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y)).rgb;
      vec3 cBC = texture2D(tDiffuse, vUv + vec2(     0.0, -texel.y)).rgb;
      vec3 cBR = texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y)).rgb;

      float lTL = getLuma(cTL);
      float lTC = getLuma(cTC);
      float lTR = getLuma(cTR);
      float lML = getLuma(cML);
      float lMC = getLuma(cMC);
      float lMR = getLuma(cMR);
      float lBL = getLuma(cBL);
      float lBC = getLuma(cBC);
      float lBR = getLuma(cBR);

      float gxL = -lTL - 2.0 * lML - lBL + lTR + 2.0 * lMR + lBR;
      float gyL = -lTL - 2.0 * lTC - lTR + lBL + 2.0 * lBC + lBR;
      float lumaEdge = sqrt(gxL * gxL + gyL * gyL);

      vec3 gxC = -(cTL / (1.0 + cTL)) - 2.0 * (cML / (1.0 + cML)) - (cBL / (1.0 + cBL))
                 + (cTR / (1.0 + cTR)) + 2.0 * (cMR / (1.0 + cMR)) + (cBR / (1.0 + cBR));
      vec3 gyC = -(cTL / (1.0 + cTL)) - 2.0 * (cTC / (1.0 + cTC)) - (cTR / (1.0 + cTR))
                 + (cBL / (1.0 + cBL)) + 2.0 * (cBC / (1.0 + cBC)) + (cBR / (1.0 + cBR));
      float chromaEdge = length(gxC) + length(gyC);

      float edgeStrength = max(lumaEdge * 1.15, chromaEdge * 0.42);
      float inkEdge = smoothstep(0.16, 0.44, edgeStrength);

      float pitch = clamp(uResolution.y / 215.0, 3.0, 5.8);
      vec3 paperLinear = vec3(0.91, 0.885, 0.82);
      vec3 inkLinear = vec3(0.014, 0.015, 0.02);

      vec3 styledCol = cMC;

      if (uUseCustom > 0.5) {
        // Parameterized Creator Filter Pipeline (Uniform-driven, shareable & sellable JSON preset)
        vec2 caOff = vec2(texel.x * 5.0 * uCustChromatic, 0.0);
        vec3 baseSample = uCustChromatic > 0.001
          ? vec3(texture2D(tDiffuse, vUv + caOff).r, cMC.g, texture2D(tDiffuse, vUv - caOff).b)
          : cMC;
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 col = pow(max(baseSample, vec3(0.0)), vec3(uCustGamma));
        col = (col - 0.5) * uCustContrast + 0.5;
        float cLum = dot(max(col, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(cLum), max(col, vec3(0.0)), uCustSat);
        col = mix(col, uCustShadowTint, (1.0 - smoothstep(0.0, 0.48, lMC)) * uCustShadowMix);
        col = mix(col, col * uCustHighTint, smoothstep(0.45, 0.95, lMC) * uCustHighMix);
        vec3 bloom = max(blur - vec3(uCustBloomThresh), vec3(0.0)) * uCustBloomInt;
        col += bloom;
        float custEdge = smoothstep(0.20, 0.52, edgeStrength) * uCustEdgeStr;
        col = mix(col, uCustEdgeCol, custEdge);
        float distC = length(vUv - vec2(0.5));
        float vig = 1.0 - smoothstep(0.32, 0.94, distC) * uCustVignette;
        float gr = (hash21(floor(gl_FragCoord.xy * 0.75)) - 0.5) * uCustGrain;
        float scan = 1.0 - (0.5 + 0.5 * sin(gl_FragCoord.y * 1.45)) * uCustScanline;
        styledCol = max(col * vig * scan + gr, vec3(0.0));
      } else if (uColorMode < 0.5) {
        // 0: Classic Black & White Japanese Manga
        float grain = (hash21(floor(gl_FragCoord.xy * 0.5)) - 0.5) * 0.03;
        float lum = clamp(lMC + grain, 0.0, 1.0);

        float dotMask = 0.0;
        if (lum < 0.16) {
          dotMask = 1.0;
        } else if (lum < 0.34) {
          dotMask = max(0.35, halftoneDot(gl_FragCoord.xy, pitch, 0.56));
        } else if (lum < 0.54) {
          dotMask = halftoneDot(gl_FragCoord.xy, pitch, 0.37);
        } else if (lum < 0.72) {
          dotMask = halftoneDot(gl_FragCoord.xy, pitch, 0.21);
        }

        vec3 baseManga = mix(paperLinear, inkLinear, dotMask);
        styledCol = mix(baseManga, inkLinear, inkEdge);
      } else if (uColorMode < 1.5) {
        // 1: Color Manga / Cel Anime
        float celBand = floor(lMC * 4.5 + 0.35) / 4.5;
        float scale = celBand / max(lMC, 0.04);
        vec3 celCol = cMC * clamp(scale, 0.35, 1.65);

        float celLum = dot(celCol, vec3(0.2126, 0.7152, 0.0722));
        celCol = mix(vec3(celLum), celCol, 1.24);
        celCol = max(celCol, vec3(0.0));

        if (lMC < 0.34) {
          float shadowDot = halftoneDot(gl_FragCoord.xy, pitch * 1.05, 0.32);
          celCol = mix(celCol, celCol * 0.58, shadowDot * 0.45);
        }

        styledCol = mix(celCol, inkLinear, inkEdge * 0.88);
      } else if (uColorMode < 2.5) {
        // 2: Van Gogh 3-Tier Living Oil Painting (1 = Impression, 2 = Classic, 3 = Dream)
        float tierFactor = clamp(uVgTier, 1.0, 3.0);
        float tierNorm = (tierFactor - 1.0) * 0.5; // 0.0, 0.5, 1.0
        vec2 tangent = normalize(vec2(-gyL, gxL) + vec2(0.001, 0.001));
        float swirlAngle = sin(vUv.x * 14.0 + vUv.y * 10.0 + uTime * 0.18) * (0.25 + 0.32 * tierNorm);
        mat2 swirlMat = mat2(cos(swirlAngle), -sin(swirlAngle), sin(swirlAngle), cos(swirlAngle));
        vec2 brushDir = swirlMat * tangent * texel * (2.0 + 1.8 * tierNorm);

        vec3 strokeSum = cMC * 0.32;
        strokeSum += texture2D(tDiffuse, vUv + brushDir * 1.0).rgb * 0.20;
        strokeSum += texture2D(tDiffuse, vUv - brushDir * 1.0).rgb * 0.20;
        strokeSum += texture2D(tDiffuse, vUv + brushDir * 2.1).rgb * 0.14;
        strokeSum += texture2D(tDiffuse, vUv - brushDir * 2.1).rgb * 0.14;

        float strokeLum = dot(strokeSum, vec3(0.2126, 0.7152, 0.0722));
        vec3 vivid = mix(vec3(strokeLum), strokeSum, 1.18 + 0.44 * tierNorm);
        vec3 shadowTint = vec3(0.07, 0.15, 0.44);
        vec3 highlightTint = vec3(1.14, 0.94, 0.48);
        vivid = mix(
          vivid * (0.90 - 0.10 * tierNorm) + shadowTint * (0.10 + 0.18 * tierNorm),
          vivid * highlightTint,
          smoothstep(0.18, 0.80, lMC) * (0.55 + 0.45 * tierNorm)
        );

        // Golden impasto sun/star halo bloom (stronger in Classic & Dream)
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        float haloPulse = 0.92 + 0.08 * sin(uTime * 1.3);
        vec3 goldHalo = max(blur - vec3(0.48), vec3(0.0)) * vec3(1.25, 0.95, 0.38) * (0.18 + 0.42 * tierNorm) * haloPulse;

        float canvasWeave = (hash21(floor(gl_FragCoord.xy * 0.7)) - 0.5) * 0.035;
        styledCol = max(vivid + goldHalo + canvasWeave, vec3(0.0));
        styledCol = mix(styledCol, shadowTint * 0.32, inkEdge * (0.18 + 0.28 * tierNorm));
      } else if (uColorMode < 3.5) {
        // 3: Semi-Realistic (airy soft-glow bloom + crisp micro-contrast + natural skin/sky harmony)
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 highPass = cMC - blur;
        vec3 crisp = cMC + highPass * 0.38;
        vec3 softGlow = max(blur - vec3(0.45), vec3(0.0)) * 0.32;
        vec3 semi = crisp + softGlow;
        float sLum = dot(semi, vec3(0.2126, 0.7152, 0.0722));
        semi = mix(vec3(sLum), semi, 0.94);
        styledCol = max(semi, vec3(0.0));
      } else if (uColorMode < 4.5) {
        // 4: Anime 清透 (clean Shinkai-inspired luminous film grade + airy bloom + fine indigo contour)
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 airyBloom = max(blur - vec3(0.46), vec3(0.0)) * 0.46;
        vec3 lifted = pow(max(cMC, vec3(0.0)), vec3(0.92)) * 1.06 + vec3(0.012, 0.018, 0.028);
        float aLum = dot(lifted, vec3(0.2126, 0.7152, 0.0722));
        vec3 vivid = mix(vec3(aLum), lifted, 1.28);
        vec3 skyTint = mix(vec3(0.96, 0.99, 1.05), vec3(1.04, 1.01, 0.96), smoothstep(0.25, 0.85, lMC));
        vec3 animeCol = vivid * skyTint + airyBloom;
        float fineEdge = smoothstep(0.24, 0.56, edgeStrength) * 0.34;
        styledCol = mix(max(animeCol, vec3(0.0)), vec3(0.08, 0.10, 0.22), fineEdge);
      } else if (uColorMode < 5.5) {
        // 5: Cyberpunk (neon cyan/magenta split-tone + bloom + subtle RGB chromatic aberration & scanlines)
        vec2 caOffset = vec2(texel.x * 2.4, 0.0);
        float rCh = texture2D(tDiffuse, vUv + caOffset).r;
        float bCh = texture2D(tDiffuse, vUv - caOffset).b;
        vec3 caCol = vec3(rCh, cMC.g, bCh);
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 neonBloom = max(blur - vec3(0.40), vec3(0.0)) * 0.68;
        vec3 crushed = pow(max(caCol, vec3(0.0)), vec3(1.22));
        vec3 shadowNeon = vec3(0.03, 0.18, 0.28);
        vec3 highNeon = vec3(1.06, 0.28, 0.82);
        vec3 cyber = mix(crushed * 0.82 + shadowNeon * 0.25, crushed * vec3(0.45, 1.08, 1.24) + highNeon * 0.18, smoothstep(0.18, 0.82, lMC));
        cyber += neonBloom * vec3(0.75, 0.95, 1.25);
        float scanline = 1.0 - (0.5 + 0.5 * sin(gl_FragCoord.y * 1.45)) * 0.055;
        styledCol = max(cyber * scanline, vec3(0.0));
      } else if (uColorMode < 6.5) {
        // 6: Dreamcore (soft-focus halation + nostalgic pastel drift + vignette & subtle film grain)
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 softFocus = mix(cMC, blur, 0.38);
        vec3 dreamGlow = max(blur - vec3(0.42), vec3(0.0)) * 0.38;
        float dLum = dot(softFocus, vec3(0.2126, 0.7152, 0.0722));
        vec3 pastel = mix(vec3(dLum), softFocus, 0.80);
        pastel = mix(pastel + vec3(0.05, 0.03, 0.09), pastel * vec3(1.05, 0.98, 1.03), smoothstep(0.2, 0.8, lMC));
        float distC = length(vUv - vec2(0.5));
        float vignette = 1.0 - smoothstep(0.32, 0.92, distC) * 0.36;
        float grain = (hash21(floor(gl_FragCoord.xy * 0.75)) - 0.5) * 0.035;
        styledCol = max((pastel + dreamGlow) * vignette + grain, vec3(0.0));
      } else {
        // 7: Dark Fantasy (gothic shadow crush + cold violet/slate shadows + gilded highlight contrast)
        vec3 blur = (cTL + cTR + cBL + cBR + cTC + cBC + cML + cMR) * 0.125;
        vec3 crisp = cMC + (cMC - blur) * 0.30;
        vec3 darkBase = pow(max(crisp, vec3(0.0)), vec3(1.28)) * 0.86;
        float dfLum = dot(darkBase, vec3(0.2126, 0.7152, 0.0722));
        vec3 muted = mix(vec3(dfLum), darkBase, 0.76);
        vec3 gothicShadow = vec3(0.05, 0.03, 0.10);
        vec3 gildedHigh = vec3(1.18, 0.92, 0.54);
        vec3 graded = mix(muted * 0.85 + gothicShadow * 0.35, muted * gildedHigh, smoothstep(0.28, 0.88, lMC));
        float distC = length(vUv - vec2(0.5));
        float vignette = 1.0 - smoothstep(0.28, 0.88, distC) * 0.48;
        styledCol = max(graded * vignette, vec3(0.0));
      }

      gl_FragColor = vec4(mix(cMC, styledCol, clamp(uWorldStrength, 0.0, 1.0)), 1.0);
    }
  `,
};

export interface WorldFilterPostProcessProps {
  filter: WorldFilterId;
  worldStrength?: number;
  customParams?: WorldShaderFilterParams | null;
}

/**
 * Full-screen WebGL post-processing pass for Japanese Manga / Color Manga / Van Gogh / Semi-Realistic world filters.
 * When `filter === "none"`, renders nothing so R3F's default render loop runs with zero overhead.
 */
export function WorldFilterPostProcess({
  filter,
  worldStrength = 1.0,
  customParams = null,
}: WorldFilterPostProcessProps) {
  if (filter === "none" && !customParams) return null;
  return (
    <ActiveWorldFilterComposer
      filter={filter}
      worldStrength={worldStrength}
      customParams={customParams}
    />
  );
}

function ActiveWorldFilterComposer({
  filter,
  worldStrength,
  customParams,
}: {
  filter: WorldFilterId;
  worldStrength: number;
  customParams: WorldShaderFilterParams | null;
}) {
  const { gl, scene, camera, size } = useThree();
  const shaderPassRef = useRef<ShaderPass | null>(null);
  const vgUniformsRef = useRef<VanGoghSharedUniforms>({
    uVgIntensity: { value: 0 },
    uVgTier: { value: 2 },
    uVgTime: { value: 0 },
  });

  const composerBundle = useMemo(() => {
    const composer = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const shaderPass = new ShaderPass(MANGA_WORLD_SHADER);
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(shaderPass);
    composer.addPass(outputPass);
    shaderPassRef.current = shaderPass;

    return { composer, renderPass, shaderPass, outputPass };
  }, [gl, scene, camera]);

  useEffect(() => {
    const { composer, shaderPass } = composerBundle;
    const dpr = gl.getPixelRatio();
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);
    (shaderPass.uniforms.uResolution.value as THREE.Vector2).set(
      Math.max(1, size.width * dpr),
      Math.max(1, size.height * dpr),
    );
  }, [composerBundle, gl, size.width, size.height]);

  useEffect(() => {
    const pass = shaderPassRef.current;
    if (!pass) return;
    pass.uniforms.uWorldStrength.value = Math.max(0, Math.min(1, worldStrength));
    if (customParams) {
      pass.uniforms.uUseCustom.value = 1.0;
      pass.uniforms.uCustSat.value = customParams.saturation;
      pass.uniforms.uCustContrast.value = customParams.contrast;
      pass.uniforms.uCustGamma.value = customParams.gamma;
      pass.uniforms.uCustBloomInt.value = customParams.bloomIntensity;
      pass.uniforms.uCustBloomThresh.value = customParams.bloomThreshold;
      pass.uniforms.uCustEdgeStr.value = customParams.edgeStrength;
      const [er, eg, eb] = hexToRgbNormalized(customParams.edgeColor);
      (pass.uniforms.uCustEdgeCol.value as THREE.Vector3).set(er, eg, eb);
      const [sr, sg, sb] = hexToRgbNormalized(customParams.shadowTint);
      (pass.uniforms.uCustShadowTint.value as THREE.Vector3).set(sr, sg, sb);
      pass.uniforms.uCustShadowMix.value = customParams.shadowTintMix;
      const [hr, hg, hb] = hexToRgbNormalized(customParams.highlightTint);
      (pass.uniforms.uCustHighTint.value as THREE.Vector3).set(hr, hg, hb);
      pass.uniforms.uCustHighMix.value = customParams.highlightTintMix;
      pass.uniforms.uCustChromatic.value = customParams.chromaticAberration;
      pass.uniforms.uCustVignette.value = customParams.vignette;
      pass.uniforms.uCustGrain.value = customParams.grain;
      pass.uniforms.uCustScanline.value = customParams.scanline;
      return;
    }
    pass.uniforms.uUseCustom.value = 0.0;
    const vgTier = getVanGoghTier(filter);
    vgUniformsRef.current.uVgTier.value = vgTier;
    vgUniformsRef.current.uVgIntensity.value = vgTier > 0 ? Math.max(0, Math.min(1, worldStrength)) : 0;
    pass.uniforms.uVgTier.value = vgTier > 0 ? vgTier : 2.0;
    if (vgTier > 0) {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.material) {
          applyVanGoghWorldMaterial(mesh, vgUniformsRef.current);
        }
      });
    }
    pass.uniforms.uColorMode.value =
      filter === "manga-color"
        ? 1.0
        : vgTier > 0
          ? 2.0
          : filter === "semi-realistic"
            ? 3.0
            : filter === "anime-clear"
              ? 4.0
              : filter === "cyberpunk"
                ? 5.0
                : filter === "dreamcore"
                  ? 6.0
                  : filter === "dark-fantasy"
                    ? 7.0
                    : 0.0;
  }, [filter, worldStrength, customParams]);

  useEffect(() => {
    return () => {
      composerBundle.renderPass.dispose?.();
      composerBundle.shaderPass.dispose();
      composerBundle.outputPass.dispose();
      composerBundle.composer.dispose();
      shaderPassRef.current = null;
      vgUniformsRef.current.uVgIntensity.value = 0;
    };
  }, [composerBundle]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    vgUniformsRef.current.uVgTime.value = t;
    if (shaderPassRef.current) {
      shaderPassRef.current.uniforms.uTime.value = t;
    }
    composerBundle.composer.render();
  }, 1);

  return null;
}
