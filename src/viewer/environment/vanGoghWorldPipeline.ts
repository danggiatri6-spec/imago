import * as THREE from "three";
import type { WorldFilterId } from "./environmentConfig";

export type VanGoghTier = 0 | 1 | 2 | 3;
export type VanGoghSceneRole = "sky" | "water" | "foliage" | "terrain" | "building" | "avatar";

export function getVanGoghTier(filter: WorldFilterId): VanGoghTier {
  if (filter === "vangogh-impression") return 1;
  if (filter === "vangogh") return 2;
  if (filter === "vangogh-dream") return 3;
  return 0;
}

export function classifySceneMeshRole(mesh: THREE.Mesh): VanGoghSceneRole {
  let cur: THREE.Object3D | null = mesh;
  let combinedName = "";
  while (cur) {
    if (cur.name) combinedName += ` ${cur.name.toLowerCase()}`;
    cur = cur.parent;
  }

  if (/sky|dome|cloud|star/.test(combinedName)) return "sky";
  if (/water|lake|river|ocean|sea|pond/.test(combinedName)) return "water";
  if (/avatar|vrm|character|head|hair|face|body/.test(combinedName)) return "avatar";
  if (/tree|sakura|leaf|leaves|foliage|grass|bush|shrub|flower|pine/.test(combinedName)) return "foliage";
  if (/terrain|ground|mountain|hill|island|sand|parcel|cliff|rock/.test(combinedName)) return "terrain";
  return "building";
}

function roleToFloat(role: VanGoghSceneRole): number {
  switch (role) {
    case "sky":
      return 0.0;
    case "water":
      return 1.0;
    case "foliage":
      return 2.0;
    case "terrain":
      return 3.0;
    case "avatar":
      return 5.0;
    default:
      return 4.0;
  }
}

export interface VanGoghSharedUniforms {
  uVgIntensity: { value: number };
  uVgTier: { value: number };
  uVgTime: { value: number };
}

const VG_HOOK_FLAG = "__vgWorldPipelineHooked";

/**
 * Installs a world-space anchored Van Gogh brushstroke & impasto pigment shader
 * into standard Three.js materials via `onBeforeCompile`, keeping strokes locked
 * in 3D world coordinates so they never swim when the camera moves.
 */
export function applyVanGoghWorldMaterial(
  mesh: THREE.Mesh,
  sharedUniforms: VanGoghSharedUniforms,
): void {
  const role = classifySceneMeshRole(mesh);
  const roleFloat = roleToFloat(role);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

  for (const mat of mats) {
    if (!mat) continue;
    const anyMat = mat as THREE.Material & {
      onBeforeCompile?: (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void;
      customProgramCacheKey?: () => string;
    };
    if (mat.userData[VG_HOOK_FLAG]) {
      if (mat.userData.__vgRoleUniform) {
        (mat.userData.__vgRoleUniform as { value: number }).value = roleFloat;
      }
      continue;
    }
    if (
      !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial &&
      !(mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial &&
      !(mat as THREE.MeshLambertMaterial).isMeshLambertMaterial &&
      !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial
    ) {
      continue;
    }

    const roleUniform = { value: roleFloat };
    mat.userData[VG_HOOK_FLAG] = true;
    mat.userData.__vgRoleUniform = roleUniform;

    const prevCompile = anyMat.onBeforeCompile;
    const prevCacheKey = anyMat.customProgramCacheKey;

    anyMat.customProgramCacheKey = () => {
      const baseKey = prevCacheKey ? prevCacheKey.call(anyMat) : "";
      return `${baseKey}|vg_world_v1`;
    };

    anyMat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(anyMat, shader, renderer);

      shader.uniforms.uVgIntensity = sharedUniforms.uVgIntensity;
      shader.uniforms.uVgTier = sharedUniforms.uVgTier;
      shader.uniforms.uVgTime = sharedUniforms.uVgTime;
      shader.uniforms.uVgRole = roleUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           varying vec3 vVgWorldPos;
           varying vec3 vVgWorldNorm;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           vec4 vgWp = modelMatrix * vec4(transformed, 1.0);
           vVgWorldPos = vgWp.xyz;
           vVgWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uVgIntensity;
           uniform float uVgTier;
           uniform float uVgTime;
           uniform float uVgRole;
           varying vec3 vVgWorldPos;
           varying vec3 vVgWorldNorm;

           float vgHash(vec2 p) {
             p = fract(p * vec2(127.1, 311.7));
             p += dot(p, p + 34.23);
             return fract(p.x * p.y);
           }

           float vgStrokePattern(vec2 p, float angle, float freq, float aspect) {
             float c = cos(angle);
             float s = sin(angle);
             vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
             rp.x *= aspect;
             float ridge = sin(rp.y * freq) * 0.5 + 0.5;
             float dab = vgHash(floor(rp * vec2(freq * 0.35, freq * 0.85)));
             return mix(ridge, dab, 0.42);
           }`,
        )
        .replace(
          "#include <dithering_fragment>",
          `#include <dithering_fragment>
           if (uVgIntensity > 0.001) {
             vec3 absN = abs(normalize(vVgWorldNorm));
             vec2 triUv = absN.y > 0.65
               ? vVgWorldPos.xz
               : (absN.x > absN.z ? vVgWorldPos.zy : vVgWorldPos.xy);

             float angle = 0.35;
             float freq = 14.0;
             float aspect = 0.32;
             vec2 animOffset = vec2(0.0);

             if (uVgRole < 0.5) {
               // Sky: large swirling Starry Night turbulence flowing slowly
               angle = sin(vVgWorldPos.x * 0.08 + uVgTime * 0.08) * 1.4 + cos(vVgWorldPos.z * 0.07) * 0.9;
               freq = 4.2;
               aspect = 0.22;
               animOffset = vec2(uVgTime * 0.14, sin(uVgTime * 0.1) * 0.08);
             } else if (uVgRole < 1.5) {
               // Water: horizontal/concentric painted pigment ripples
               angle = sin(vVgWorldPos.z * 0.6 + uVgTime * 0.35) * 0.25;
               freq = 11.0;
               aspect = 0.18;
               animOffset = vec2(uVgTime * 0.22, 0.0);
             } else if (uVgRole < 2.5) {
               // Foliage / Trees / Grass: organic curved strokes with gentle wind sway
               float wind = sin(uVgTime * 1.1 + vVgWorldPos.x * 0.7 + vVgWorldPos.z * 0.5) * 0.14;
               angle = 1.15 + sin(vVgWorldPos.y * 1.5) * 0.6 + wind;
               freq = 16.0;
               aspect = 0.36;
             } else if (uVgRole < 3.5) {
               // Terrain / Mountains: contour-following bold impasto strokes
               angle = atan(vVgWorldNorm.z, vVgWorldNorm.x + 0.001) + 0.6;
               freq = 9.5;
               aspect = 0.28;
             } else if (uVgRole > 4.5) {
               // Avatar: gentler form-following portrait strokes preserving readability
               angle = 0.65 + vVgWorldPos.y * 0.8;
               freq = 20.0;
               aspect = 0.45;
             } else {
               // Buildings / Props: structural directional impasto strokes
               angle = 0.25 + floor(absN.x * 2.0) * 0.8;
               freq = 13.0;
               aspect = 0.3;
             }

             float stroke = vgStrokePattern(triUv + animOffset, angle, freq, aspect);
             float canvasGrain = (vgHash(floor((triUv + 12.0) * 36.0)) - 0.5) * 0.08;
             float tierMix = uVgTier >= 2.5 ? 1.0 : (uVgTier >= 1.5 ? 0.72 : 0.42);
             float roleScale = uVgRole > 4.5 ? 0.55 : 1.0;
             float strength = uVgIntensity * tierMix * roleScale;

             // Impasto pigment relief + cobalt shadow / cadmium gold highlight split-tone
             float lum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
             vec3 boosted = mix(vec3(lum), gl_FragColor.rgb, 1.0 + 0.48 * tierMix);
             vec3 cobaltShadow = vec3(0.07, 0.17, 0.46);
             vec3 cadmiumGold = vec3(1.16, 0.94, 0.44);
             vec3 painterly = mix(
               boosted * 0.86 + cobaltShadow * 0.22 * tierMix,
               boosted * cadmiumGold,
               smoothstep(0.28, 0.85, lum) * 0.58 * tierMix
             );
             painterly *= (0.86 + stroke * 0.30) + canvasGrain;
             gl_FragColor.rgb = mix(gl_FragColor.rgb, max(painterly, vec3(0.0)), strength);
           }
           #include <dithering_fragment>`,
        );
    };

    mat.needsUpdate = true;
  }
}
