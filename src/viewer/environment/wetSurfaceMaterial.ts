import * as THREE from "three";

export const SHARED_WET_UNIFORMS = {
  uRainWetness: { value: 0 },
  uTime: { value: 0 },
  // Shelter cabin dry interior footprint: [minX, maxX, minZ, maxZ]
  uDryRect: { value: new THREE.Vector4(4.35, 8.45, -0.05, 4.45) },
  uSkyColor: { value: new THREE.Color("#7dd3fc") },
  uFogColor: { value: new THREE.Color("#b8e3ff") },
};

/**
 * Creates a MeshStandardMaterial enhanced with UE5/EasyRain-style global rain wetness:
 * - Darkens albedo and lowers roughness on exterior surfaces during rain
 * - Perturbs view-space normals with multi-layer concentric micro raindrop ripples on upward faces
 * - Adds vertical runoff/leak streaks on exterior vertical walls
 * - Adds Fresnel rippling sky/horizon reflections (inverted puddle reflection)
 * - Keeps the interior of the Rain Shelter Cabin dry via the dry-mask rect
 */
export function createWetStandardMaterial(
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.customProgramCacheKey = () => "wet-surface-v4";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRainWetness = SHARED_WET_UNIFORMS.uRainWetness;
    shader.uniforms.uTime = SHARED_WET_UNIFORMS.uTime;
    shader.uniforms.uDryRect = SHARED_WET_UNIFORMS.uDryRect;
    shader.uniforms.uSkyColor = SHARED_WET_UNIFORMS.uSkyColor;
    shader.uniforms.uFogColor = SHARED_WET_UNIFORMS.uFogColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWetWorldPos;
varying vec3 vWetWorldNormal;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWetWorldNormal = normalize(mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uRainWetness;
uniform float uTime;
uniform vec4 uDryRect;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
varying vec3 vWetWorldPos;
varying vec3 vWetWorldNormal;

float wetHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 wetHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec2 rainRippleLayer(vec2 xz, float t, float scale) {
  vec2 uv = xz * scale;
  vec2 cell = floor(uv);
  vec2 local = fract(uv);
  vec2 grad = vec2(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 nc = cell + vec2(float(dx), float(dy));
      vec2 rnd = wetHash22(nc);
      float life = fract(t * (0.75 + rnd.x * 0.55) + wetHash12(nc * 1.7));
      vec2 center = vec2(float(dx), float(dy)) + 0.2 + rnd * 0.6;
      vec2 diff = local - center;
      float d = length(diff);
      float ringRadius = life * 0.65;
      float band = d - ringRadius;
      float env = exp(-band * band * 95.0) * (1.0 - life) * smoothstep(0.0, 0.12, life);
      float wave = sin(band * 46.0) * env;
      grad += (diff / max(d, 0.001)) * wave;
    }
  }
  return grad;
}

vec2 computeRainRippleNormal(vec2 xz, float t) {
  return rainRippleLayer(xz, t, 2.1) * 0.65 + rainRippleLayer(xz + vec2(4.7, 2.3), t * 1.15, 3.6) * 0.45;
}

float computeVerticalRunoff(vec3 wp, float t) {
  float col = floor((wp.x + wp.z) * 5.2);
  float spd = 0.9 + wetHash12(vec2(col, 3.1)) * 0.8;
  float streak = sin((wp.x + wp.z) * 16.0 + sin(wp.y * 2.5) * 0.8) * 0.5 + 0.5;
  float drop = fract(wp.y * 0.45 + t * spd * 0.35 + wetHash12(vec2(col, 9.4)));
  return smoothstep(0.62, 0.96, streak) * smoothstep(0.0, 0.25, drop) * (1.0 - smoothstep(0.55, 0.95, drop));
}

float computeWetMask() {
  if (uRainWetness <= 0.001) return 0.0;
  float inX = step(uDryRect.x, vWetWorldPos.x) * step(vWetWorldPos.x, uDryRect.y);
  float inZ = step(uDryRect.z, vWetWorldPos.z) * step(vWetWorldPos.z, uDryRect.w);
  float belowRoof = step(vWetWorldPos.y, 3.15);
  float dryMask = inX * inZ * belowRoof;
  return uRainWetness * (1.0 - dryMask);
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float wetAmtColor = computeWetMask();
float vertMaskC = 1.0 - smoothstep(0.25, 0.65, abs(vWetWorldNormal.y));
float runoffC = wetAmtColor * vertMaskC * computeVerticalRunoff(vWetWorldPos, uTime);
diffuseColor.rgb *= mix(1.0, 0.62, wetAmtColor) * (1.0 - runoffC * 0.22);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float wetAmtRough = computeWetMask();
if (wetAmtRough > 0.001) {
  float upFace = smoothstep(0.55, 0.9, vWetWorldNormal.y);
  float vertMaskR = 1.0 - smoothstep(0.25, 0.65, abs(vWetWorldNormal.y));
  float runoffR = vertMaskR * computeVerticalRunoff(vWetWorldPos, uTime);
  float targetRough = mix(0.26, 0.03, upFace) - runoffR * 0.16;
  roughnessFactor = mix(roughnessFactor, clamp(targetRough, 0.02, 0.95), wetAmtRough);
}`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
float wetAmtMetal = computeWetMask();
if (wetAmtMetal > 0.001) {
  float upFaceM = smoothstep(0.55, 0.9, vWetWorldNormal.y);
  metalnessFactor = mix(metalnessFactor, 0.45, wetAmtMetal * upFaceM);
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
float wetAmtNorm = computeWetMask();
vec2 wetRipGrad = vec2(0.0);
if (wetAmtNorm > 0.001 && vWetWorldNormal.y > 0.55) {
  float upFaceN = smoothstep(0.55, 0.9, vWetWorldNormal.y);
  wetRipGrad = computeRainRippleNormal(vWetWorldPos.xz, uTime) * wetAmtNorm * upFaceN;
  vec3 viewRip = (viewMatrix * vec4(wetRipGrad.x, 0.0, wetRipGrad.y, 0.0)).xyz;
  normal = normalize(normal + viewRip * 0.45);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float wetAmtRefl = computeWetMask();
if (wetAmtRefl > 0.001 && vWetWorldNormal.y > 0.55) {
  float upFaceR = smoothstep(0.55, 0.9, vWetWorldNormal.y);
  vec3 Vw = normalize(cameraPosition - vWetWorldPos);
  vec3 Nw = normalize(vec3(wetRipGrad.x * 0.48, 1.0, wetRipGrad.y * 0.48));
  vec3 Rw = reflect(-Vw, Nw);
  float fres = 0.08 + 0.92 * pow(1.0 - max(dot(Nw, Vw), 0.0), 2.3);
  vec3 reflEnv = mix(uFogColor * 0.95, uSkyColor * 1.08, pow(clamp(Rw.y, 0.0, 1.0), 0.6));
  float rippleHighlight = clamp(length(wetRipGrad) * 1.4, 0.0, 0.55);
  totalEmissiveRadiance += reflEnv * fres * wetAmtRefl * upFaceR * (0.42 + rippleHighlight);
}`,
      );
  };
  return mat;
}

const GLASS_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GLASS_FRAG = `
  uniform float uRainWetness;
  uniform float uTime;
  uniform vec3 uSkyColor;
  varying vec3 vWorldPos;

  float gHash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float dropletStream(vec2 uv, float t, float cols) {
    vec2 st = vec2(uv.x * cols, uv.y);
    float colId = floor(st.x);
    float localX = fract(st.x) - 0.5;
    float rnd = gHash12(vec2(colId, 7.3));
    float speed = 0.45 + rnd * 0.55;
    float wobble = sin(st.y * 6.0 + rnd * 12.0) * 0.14;
    float yPhase = fract(st.y * 0.55 + t * speed + rnd * 4.0);

    // Droplet head + trailing water streak
    float headDist = length(vec2((localX - wobble) * 1.8, (yPhase - 0.18) * 3.5));
    float head = 1.0 - smoothstep(0.12, 0.34, headDist);
    float trailMask = step(0.18, yPhase) * (1.0 - smoothstep(0.18, 0.78, yPhase));
    float trail = (1.0 - smoothstep(0.04, 0.18, abs(localX - wobble))) * trailMask * 0.55;
    return clamp(head + trail, 0.0, 1.0);
  }

  void main() {
    float wet = clamp(uRainWetness, 0.0, 1.0);
    vec2 glassUv = vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y);
    float drops = 0.0;
    if (wet > 0.01) {
      float d1 = dropletStream(glassUv, uTime, 4.2);
      float d2 = dropletStream(glassUv + vec2(0.37, 0.61), uTime * 1.22, 6.8);
      drops = clamp(d1 + d2 * 0.75, 0.0, 1.0) * wet;
    }

    vec3 baseGlass = vec3(0.73, 0.90, 0.99);
    vec3 mistGlass = mix(baseGlass, uSkyColor * 0.88 + vec3(0.18), 0.35);
    vec3 col = mix(mistGlass, vec3(0.95, 0.98, 1.0), drops * 0.78);
    float alpha = 0.20 + wet * 0.10 + drops * 0.38;
    gl_FragColor = vec4(col, clamp(alpha, 0.18, 0.72));
  }
`;

/**
 * Creates a transparent panoramic window glass material with procedural sliding
 * rain droplets and streaks during rain (inspired by EasyRain leak/drip shaders).
 */
export function createRainyGlassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: GLASS_VERT,
    fragmentShader: GLASS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uRainWetness: SHARED_WET_UNIFORMS.uRainWetness,
      uTime: SHARED_WET_UNIFORMS.uTime,
      uSkyColor: SHARED_WET_UNIFORMS.uSkyColor,
    },
  });
}
