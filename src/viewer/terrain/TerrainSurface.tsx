import { useFrame, useThree } from "@react-three/fiber";
import { type MutableRefObject, useEffect, useMemo, useRef, useState } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import {
  applyTerraformBrush,
  type LandParcel,
  sampleTerrainHeight,
  TERRAIN_SIZE,
  type TerraformTool,
} from "./terrainEngine";
import {
  buildTerrainChunkGeometryData,
  createTerrainChunks,
  getTerrainChunkSegments,
  getTerrainChunkSegmentsWithHysteresis,
  getTerrainChunkNeighborSegments,
  getTerrainChunkBoundaryNormal,
  getTerrainChunksIntersectingBrush,
  type TerrainChunkNeighborSegments,
} from "./terrainLod";
import {
  type TerrainElevationRanges,
  type TerrainTextureLayer,
} from "./terrainTextures";
import {
  buildTerrainPbrAtlases,
  disposeTerrainPbrAtlases,
  type TerrainPbrAtlases,
} from "./terrainPbrAtlas";

export interface TerrainSurfaceProps {
  heightsRef: MutableRefObject<Float32Array>;
  baseHeightsRef: MutableRefObject<Float32Array>;
  terrainRevision: number;
  waterLevelY: number;
  layers: TerrainTextureLayer[];
  elevationRanges: TerrainElevationRanges;
  sunDir: THREE.Vector3;
  sunColor: string;
  skyColor: string;
  fogColor: string;
  rainWetness?: number;
  rainGroundReflectivity?: number;
  forestGladeDetail?: boolean;
  editMode: boolean;
  tool: TerraformTool;
  brushRadius: number;
  brushStrength: number;
  parcels: LandParcel[];
  terrainSize?: number;
  selectedParcelId: string | null;
  showParcels: boolean;
  landSelectMode?: boolean;
  onSculptStart?: () => void;
  onSculptEnd?: () => void;
  onSelectParcel?: (parcelId: string) => void;
  onSelectLandArea?: (bounds: { minX: number; maxX: number; minZ: number; maxZ: number }) => void;
  onLongPressTerrain?: () => void;
  onClickTerrainPoint?: (point: { x: number; y: number; z: number }) => void;
}

const TERRAIN_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;



  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAlbedoAtlas;
  uniform sampler2D uNormalAtlas;
  uniform sampler2D uOrmAtlas;
  uniform vec4 uTileScalesA;
  uniform vec4 uTileScalesB;
  uniform vec4 uElevationLevelsA;
  uniform vec3 uElevationLevelsB;
  uniform float uBlendWidth;
  uniform float uWaterLevelY;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uRainWetness;
  uniform float uRainReflectivity;
  uniform float uForestGlade;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  vec2 terrainAtlasUv(vec2 worldUv, float layerIndex) {
    vec2 tile = fract(worldUv);
    vec2 tileOffset = vec2(mod(layerIndex, 4.0), floor(layerIndex * 0.25)) * vec2(0.25, 0.5);
    return tileOffset + vec2(8.5 / 2048.0, 8.5 / 1024.0) + tile * vec2(495.0 / 2048.0, 495.0 / 1024.0);
  }

  const float TERRAIN_PI = 3.14159265359;

  float distributionGGX(float nDotH, float roughnessValue) {
    float a = roughnessValue * roughnessValue;
    float a2 = a * a;
    float denominator = nDotH * nDotH * (a2 - 1.0) + 1.0;
    return a2 / max(TERRAIN_PI * denominator * denominator, 0.0001);
  }

  float geometrySchlickGGX(float nDotX, float roughnessValue) {
    float r = roughnessValue + 1.0;
    float k = (r * r) / 8.0;
    return nDotX / max(nDotX * (1.0 - k) + k, 0.0001);
  }

  vec3 fresnelSchlick(float cosine, vec3 f0) {
    return f0 + (1.0 - f0) * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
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
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(9.2, 5.7);
      a *= 0.5;
    }
    return v;
  }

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
  vec2 terrainRainRippleLayer(vec2 xz, float t, float scale) {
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
  vec2 computeTerrainRainRipple(vec2 xz, float t) {
    return terrainRainRippleLayer(xz, t, 2.0) * 0.65 + terrainRainRippleLayer(xz + vec2(3.7, 1.9), t * 1.15, 3.4) * 0.45;
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    vec3 baseN = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);

    // Eight independently tiled material layers share three packed GPU atlases.
    vec2 uv0 = terrainAtlasUv(xz * uTileScalesA.x, 0.0);
    vec2 uv1 = terrainAtlasUv(xz * uTileScalesA.y, 1.0);
    vec2 uv2 = terrainAtlasUv(xz * uTileScalesA.z, 2.0);
    vec2 uv3 = terrainAtlasUv(xz * uTileScalesA.w, 3.0);
    vec2 uv4 = terrainAtlasUv(xz * uTileScalesB.x, 4.0);
    vec2 uv5 = terrainAtlasUv(xz * uTileScalesB.y, 5.0);
    vec2 uv6 = terrainAtlasUv(xz * uTileScalesB.z, 6.0);
    vec2 uv7 = terrainAtlasUv(xz * uTileScalesB.w, 7.0);
    vec3 c0 = texture2D(uAlbedoAtlas, uv0).rgb;
    vec3 c1 = texture2D(uAlbedoAtlas, uv1).rgb;
    vec3 c2 = texture2D(uAlbedoAtlas, uv2).rgb;
    vec3 c3 = texture2D(uAlbedoAtlas, uv3).rgb;
    vec3 c4 = texture2D(uAlbedoAtlas, uv4).rgb;
    vec3 c5 = texture2D(uAlbedoAtlas, uv5).rgb;
    vec3 c6 = texture2D(uAlbedoAtlas, uv6).rgb;
    vec3 c7 = texture2D(uAlbedoAtlas, uv7).rgb;
    vec3 n0 = texture2D(uNormalAtlas, uv0).rgb * 2.0 - 1.0;
    vec3 n1 = texture2D(uNormalAtlas, uv1).rgb * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalAtlas, uv2).rgb * 2.0 - 1.0;
    vec3 n3 = texture2D(uNormalAtlas, uv3).rgb * 2.0 - 1.0;
    vec3 n4 = texture2D(uNormalAtlas, uv4).rgb * 2.0 - 1.0;
    vec3 n5 = texture2D(uNormalAtlas, uv5).rgb * 2.0 - 1.0;
    vec3 n6 = texture2D(uNormalAtlas, uv6).rgb * 2.0 - 1.0;
    vec3 n7 = texture2D(uNormalAtlas, uv7).rgb * 2.0 - 1.0;
    vec3 orm0 = texture2D(uOrmAtlas, uv0).rgb;
    vec3 orm1 = texture2D(uOrmAtlas, uv1).rgb;
    vec3 orm2 = texture2D(uOrmAtlas, uv2).rgb;
    vec3 orm3 = texture2D(uOrmAtlas, uv3).rgb;
    vec3 orm4 = texture2D(uOrmAtlas, uv4).rgb;
    vec3 orm5 = texture2D(uOrmAtlas, uv5).rgb;
    vec3 orm6 = texture2D(uOrmAtlas, uv6).rgb;
    vec3 orm7 = texture2D(uOrmAtlas, uv7).rgb;

    // Organic FBM height perturbation prevents artificial horizontal stripes
    float halfBlend = max(uBlendWidth * 0.5, 0.005);
    float organicNoise = (fbm(xz * 0.14) - 0.5) * uBlendWidth * 0.82;
    float h = vWorldPos.y + organicNoise;

    // Seven centimeter-adjustable boundaries blend eight terrain material layers.
    float b12 = smoothstep(uElevationLevelsA.x - halfBlend, uElevationLevelsA.x + halfBlend, h);
    float b23 = smoothstep(uElevationLevelsA.y - halfBlend, uElevationLevelsA.y + halfBlend, h);
    float b34 = smoothstep(uElevationLevelsA.z - halfBlend, uElevationLevelsA.z + halfBlend, h);
    float b45 = smoothstep(uElevationLevelsA.w - halfBlend, uElevationLevelsA.w + halfBlend, h);
    float b56 = smoothstep(uElevationLevelsB.x - halfBlend, uElevationLevelsB.x + halfBlend, h);
    float b67 = smoothstep(uElevationLevelsB.y - halfBlend, uElevationLevelsB.y + halfBlend, h);
    float b78 = smoothstep(uElevationLevelsB.z - halfBlend, uElevationLevelsB.z + halfBlend, h);

    vec3 albedo = mix(c0, c1, b12);
    albedo = mix(albedo, c2, b23);
    albedo = mix(albedo, c3, b34);
    albedo = mix(albedo, c4, b45);
    albedo = mix(albedo, c5, b56);
    albedo = mix(albedo, c6, b67);
    albedo = mix(albedo, c7, b78);

    vec3 tangentNormal = mix(n0, n1, b12);
    tangentNormal = mix(tangentNormal, n2, b23);
    tangentNormal = mix(tangentNormal, n3, b34);
    tangentNormal = mix(tangentNormal, n4, b45);
    tangentNormal = mix(tangentNormal, n5, b56);
    tangentNormal = mix(tangentNormal, n6, b67);
    tangentNormal = normalize(mix(tangentNormal, n7, b78));
    vec3 orm = mix(orm0, orm1, b12);
    orm = mix(orm, orm2, b23);
    orm = mix(orm, orm3, b34);
    orm = mix(orm, orm4, b45);
    orm = mix(orm, orm5, b56);
    orm = mix(orm, orm6, b67);
    orm = mix(orm, orm7, b78);
    float roughness = clamp(orm.g, 0.04, 1.0);
    float ambientOcclusion = clamp(orm.r, 0.0, 1.0);
    float metallic = clamp(orm.b, 0.0, 1.0);
    vec3 tangent = normalize(vec3(1.0, 0.0, 0.0) - baseN * baseN.x);
    vec3 bitangent = normalize(cross(tangent, baseN));
    vec3 N = normalize(tangent * tangentNormal.x + bitangent * tangentNormal.y + baseN * tangentNormal.z);

    // Subtle cliff slope blending toward Layer 3 rock on steep slopes above water
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float cliffMask = smoothstep(0.18, 0.45, slope) * smoothstep(uWaterLevelY + 0.1, uWaterLevelY + 1.2, vWorldPos.y);
    albedo = mix(albedo, c5 * 0.92, cliffMask * 0.72);

    // Wet shoreline darkening right around water level
    float wetBand = 1.0 - smoothstep(uWaterLevelY - 0.2, uWaterLevelY + 0.35, vWorldPos.y);
    albedo *= mix(1.0, 0.68, wetBand * 0.75);

    // Macro detail tint variation so wide landscapes never look repetitive
    float macroVar = 0.90 + 0.20 * fbm(xz * 0.045);
    albedo *= macroVar;

    // Rainy ground wetness & puddle reflection
    float puddleNoise = fbm(xz * 0.16);
    float flatMask = smoothstep(0.28, 0.04, slope);

    // Forest glade mottled grass / moss / warm soil ground enhancement (central 68x68m & rim)
    if (uForestGlade > 0.5) {
      float patchMacro = fbm(xz * 0.068 + vec2(3.1, -2.4));
      float patchMid = fbm(xz * 0.19 - vec2(5.7, 1.3));
      float microGrain = fbm(xz * 0.62 + vec2(9.4, 4.2));
      float mossBlend = smoothstep(0.42, 0.76, patchMacro * 0.7 + patchMid * 0.3) * flatMask;
      float soilBlend = smoothstep(0.68, 0.88, 1.0 - patchMacro * 0.6 + (microGrain - 0.5) * 0.38) * flatMask;
      float gladeEdge = smoothstep(24.0, 38.0, max(abs(xz.x), abs(xz.y)));

      vec3 lushGrass = vec3(0.28, 0.48, 0.20);
      vec3 mossyShade = vec3(0.16, 0.32, 0.15);
      vec3 warmSoil = vec3(0.32, 0.24, 0.16);
      vec3 gladeMix = mix(lushGrass, mossyShade, clamp(mossBlend * 0.68 + gladeEdge * 0.38, 0.0, 0.85));
      gladeMix = mix(gladeMix, warmSoil, soilBlend * 0.42 * (1.0 - gladeEdge * 0.5));
      albedo = mix(albedo, mix(albedo, gladeMix, 0.58), 0.72 * flatMask);

      // Dual-scale procedural normal perturbation & roughness breakup
      float bumpDx = (fbm((xz + vec2(0.18, 0.0)) * 0.52) - fbm((xz - vec2(0.18, 0.0)) * 0.52)) * 0.42;
      float bumpDz = (fbm((xz + vec2(0.0, 0.18)) * 0.52) - fbm((xz - vec2(0.0, 0.18)) * 0.52)) * 0.42;
      N = normalize(N + vec3(-bumpDx, 0.0, -bumpDz) * flatMask);
      roughness = clamp(mix(0.68, 0.94, soilBlend * 0.7 + microGrain * 0.3), 0.52, 0.96);
    }

    float aboveWater = smoothstep(uWaterLevelY + 0.02, uWaterLevelY + 0.25, vWorldPos.y);
    float puddleMask = smoothstep(0.42, 0.68, puddleNoise) * flatMask * aboveWater;
    float wetness = clamp(uRainWetness, 0.0, 1.0);
    albedo *= mix(1.0, 0.66, wetness * (0.35 + 0.65 * puddleMask));

    // Cook-Torrance GGX metallic-roughness lighting with tangent-space normal and AO.
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);
    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);
    vec3 hemiLight = mix(vec3(0.20, 0.25, 0.28), uSkyColor * 0.72, N.y * 0.5 + 0.5);
    vec3 F0 = mix(vec3(0.04), albedo, metallic);
    vec3 F = fresnelSchlick(VdotH, F0);
    float D = distributionGGX(NdotH, roughness);
    float G = geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(max(NdotL, 0.001), roughness);
    vec3 specular = (D * G * F) / max(4.0 * NdotV * max(NdotL, 0.001), 0.001);
    vec3 diffuseWeight = (vec3(1.0) - F) * (1.0 - metallic);
    vec3 diffuse = diffuseWeight * albedo / TERRAIN_PI;
    vec3 ambientLight = albedo * (1.0 - metallic) * hemiLight * 0.62 * mix(1.0, ambientOcclusion, 0.85);
    vec3 directLight = (diffuse + specular) * uSunColor * NdotL * 1.15;
    vec3 litColor = ambientLight + directLight;

    if (wetness > 0.01 && uRainReflectivity > 0.01) {
      vec2 rip = computeTerrainRainRipple(xz, uTime) * wetness * (0.35 + 0.65 * puddleMask) * flatMask * aboveWater;
      vec3 Nrip = normalize(N + vec3(rip.x * 0.48, 0.0, rip.y * 0.48));
      vec3 R = reflect(-V, Nrip);
      vec3 Hwet = normalize(L + V);
      float fresnel = 0.1 + 0.9 * pow(1.0 - max(dot(Nrip, V), 0.0), 2.1);
      float spec = pow(max(dot(Nrip, Hwet), 0.0), mix(96.0, 28.0, roughness));
      float reflStrength = wetness * clamp(uRainReflectivity, 0.0, 1.8) * (0.42 + 0.58 * puddleMask) * aboveWater;
      vec3 invertedSkyRefl = mix(uFogColor * 1.02, uSkyColor * 1.12, pow(clamp(R.y, 0.0, 1.0), 0.55));
      float sunDiscRefl = pow(max(dot(R, L), 0.0), 42.0);
      invertedSkyRefl += uSunColor * sunDiscRefl * 0.45;
      litColor = mix(litColor, invertedSkyRefl, clamp(fresnel * reflStrength * 0.92, 0.0, 0.88));
      litColor += mix(uSunColor, vec3(0.95, 0.98, 1.0), 0.55) * spec * reflStrength * 1.25;
    }

    // Distance atmospheric fog synced with SkyAtmosphere & WaterSurface
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(26.0, 135.0, camDist);
    vec3 finalColor = mix(litColor, uFogColor, fogFactor * 0.92);

    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

function ParcelBorders({
  parcels,
  terrainSize = TERRAIN_SIZE,
  selectedParcelId,
  heightsRef,
  revision,
}: {
  parcels: LandParcel[];
  terrainSize?: number;
  selectedParcelId: string | null;
  heightsRef: MutableRefObject<Float32Array>;
  revision: number;
}) {
  const lines = useMemo(() => {
    void revision;
    const heights = heightsRef.current;
    const sourceResolution = Math.round(Math.sqrt(heights.length));
    return parcels.map((parcel) => {
      const pts: THREE.Vector3[] = [];
      const steps = 18;
      const sampleY = (x: number, z: number) =>
        Math.max(sampleTerrainHeight(heights, sourceResolution, terrainSize, x, z), -0.15) + 0.14;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = parcel.minX + (parcel.maxX - parcel.minX) * t;
        pts.push(new THREE.Vector3(x, sampleY(x, parcel.minZ), parcel.minZ));
      }
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const z = parcel.minZ + (parcel.maxZ - parcel.minZ) * t;
        pts.push(new THREE.Vector3(parcel.maxX, sampleY(parcel.maxX, z), z));
      }
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = parcel.maxX - (parcel.maxX - parcel.minX) * t;
        pts.push(new THREE.Vector3(x, sampleY(x, parcel.maxZ), parcel.maxZ));
      }
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const z = parcel.maxZ - (parcel.maxZ - parcel.minZ) * t;
        pts.push(new THREE.Vector3(parcel.minX, sampleY(parcel.minX, z), z));
      }

      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      return {
        id: parcel.id,
        forSale: parcel.forSale,
        selected: parcel.id === selectedParcelId,
        geometry: geom,
      };
    });
  }, [parcels, selectedParcelId, heightsRef, revision, terrainSize]);

  useEffect(() => {
    return () => {
      for (const item of lines) {
        item.geometry.dispose();
      }
    };
  }, [lines]);

  return (
    <group name="SlParcelBorders">
      {lines.map((item) => (
        <lineLoop key={item.id} geometry={item.geometry} renderOrder={4}>
          <lineBasicMaterial
            color={item.selected ? "#facc15" : item.forSale ? "#38bdf8" : "#4ade80"}
            transparent
            opacity={item.selected ? 0.98 : 0.72}
          />
        </lineLoop>
      ))}
    </group>
  );
}

type TerrainChunkMeshProps = {
  chunk: ReturnType<typeof createTerrainChunks>[number];
  segments: number;
  neighborSegments: TerrainChunkNeighborSegments;
  rebuildToken: number;
  terrainRevision: number;
  heightsRef: MutableRefObject<Float32Array>;
  sourceResolution: number;
  terrainSize: number;
  material: THREE.Material;
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void;
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void;
  onPointerUp: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (event: ThreeEvent<PointerEvent>) => void;
};

function TerrainChunkMesh({ chunk, segments, neighborSegments, rebuildToken, terrainRevision, heightsRef, sourceResolution, terrainSize, material, onPointerDown, onPointerMove, onPointerUp, onPointerOut }: TerrainChunkMeshProps) {
  const geometry = useMemo(() => {
    const data = buildTerrainChunkGeometryData(heightsRef.current, sourceResolution, terrainSize, chunk, segments, 8, neighborSegments);
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    next.setIndex(Array.from(data.indices));
    next.computeVertexNormals();
    const normalAttribute = next.getAttribute("normal") as THREE.BufferAttribute;
    const setBoundaryNormal = (vertexIndex: number, edge: keyof TerrainChunkNeighborSegments, t: number) => {
      const normal = getTerrainChunkBoundaryNormal(
        heightsRef.current, sourceResolution, terrainSize, chunk, edge, t, segments, neighborSegments,
      );
      normalAttribute.setXYZ(vertexIndex, normal[0], normal[1], normal[2]);
    };
    const side = segments + 1;
    if (neighborSegments.west !== undefined) for (let z = 0; z <= segments; z++) setBoundaryNormal(z * side, "west", z / segments);
    if (neighborSegments.east !== undefined) for (let z = 0; z <= segments; z++) setBoundaryNormal(z * side + segments, "east", z / segments);
    if (neighborSegments.north !== undefined) for (let x = 0; x <= segments; x++) setBoundaryNormal(x, "north", x / segments);
    if (neighborSegments.south !== undefined) for (let x = 0; x <= segments; x++) setBoundaryNormal(segments * side + x, "south", x / segments);
    normalAttribute.needsUpdate = true;
    next.computeBoundingSphere();
    return next;
  }, [heightsRef, sourceResolution, terrainSize, chunk, segments, neighborSegments, rebuildToken, terrainRevision]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh name={"WorldSlTerrain-" + chunk.id} geometry={geometry} material={material} receiveShadow castShadow
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerOut={onPointerOut}
    />
  );
}
/**
 * Second Life-style sculpted heightmap terrain with:
 * - 4-Layer Elevation Custom Texture Splatting & organic gradient blending (GLSL)
 * - Real-time 6-brush radial sculpting & 3D glowing ring cursor
 * - 4m×4m Parcel boundary overlay
 */
export function TerrainSurface({
  heightsRef,
  baseHeightsRef,
  terrainRevision,
  waterLevelY,
  layers,
  elevationRanges,
  sunDir,
  sunColor,
  skyColor,
  fogColor,
  rainWetness = 0,
  rainGroundReflectivity = 0.85,
  forestGladeDetail = false,
  editMode,
  terrainSize = TERRAIN_SIZE,
  tool,
  brushRadius,
  brushStrength,
  parcels,
  selectedParcelId,
  showParcels,
  landSelectMode = false,
  onSculptStart,
  onSculptEnd,
  onSelectParcel,
  onSelectLandArea,
  onLongPressTerrain,
  onClickTerrainPoint,
}: TerrainSurfaceProps) {
  const sculptingRef = useRef(false);
  const flattenHeightRef = useRef(0.5);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const [cursorPos, setCursorPos] = useState<[number, number, number] | null>(null);
  const [landSelectionRect, setLandSelectionRect] = useState<{ minX: number; maxX: number; minZ: number; maxZ: number } | null>(null);
  const landSelectionStartRef = useRef<{ x: number; z: number } | null>(null);
  const [localRev, setLocalRev] = useState(0);
  const [chunkDirtyVersions, setChunkDirtyVersions] = useState<Record<string, number>>({});
  const sourceResolution = Math.round(Math.sqrt(heightsRef.current.length));
  const camera = useThree((state) => state.camera);
  const chunkSize = terrainSize > 512 ? 128 : terrainSize > 256 ? 64 : 32;
  const chunks = useMemo(() => createTerrainChunks(terrainSize, chunkSize), [terrainSize, chunkSize]);
  const lodCameraPositionRef = useRef(new THREE.Vector3());
  const lodCheckElapsedRef = useRef(0);
  const [chunkSegments, setChunkSegments] = useState<number[]>(() =>
    chunks.map((chunk) => getTerrainChunkSegments(
      camera.position.distanceTo(new THREE.Vector3(chunk.centerX, 0, chunk.centerZ)),
      sourceResolution,
      terrainSize,
      chunk,
    )),
  );

  // Reinitialize LOD when a different terrain or heightmap is loaded. The state
  // initializer only runs on mount, so relying on it alone leaves stale segment
  // counts when the chunk layout or source sample density changes.
  useEffect(() => {
    camera.getWorldPosition(lodCameraPositionRef.current);
    const cameraPosition = lodCameraPositionRef.current;
    setChunkSegments(chunks.map((chunk) => getTerrainChunkSegments(
      cameraPosition.distanceTo(new THREE.Vector3(chunk.centerX, 0, chunk.centerZ)),
      sourceResolution,
      terrainSize,
      chunk,
    )));
  }, [camera, chunks, sourceResolution, terrainSize]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  // Build one albedo atlas, one normal atlas and one packed AO/roughness/metallic atlas.
  const fallbackAtlases = useMemo<TerrainPbrAtlases>(() => {
    const make = (rgba: [number, number, number, number], colorSpace: THREE.ColorSpace) => {
      const texture = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
      texture.colorSpace = colorSpace;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      return texture;
    };
    return {
      albedo: make([128, 128, 128, 255], THREE.SRGBColorSpace),
      normal: make([128, 128, 255, 255], THREE.NoColorSpace),
      orm: make([255, 255, 0, 255], THREE.NoColorSpace),
    };
  }, []);
  const [resolvedAtlases, setResolvedAtlases] = useState<TerrainPbrAtlases>(fallbackAtlases);
  const atlasRef = useRef<TerrainPbrAtlases>(fallbackAtlases);
  const retiredAtlasesRef = useRef<TerrainPbrAtlases[]>([]);

  useEffect(() => {
    let cancelled = false;
    void buildTerrainPbrAtlases(layers).then((atlases) => {
      if (cancelled) {
        disposeTerrainPbrAtlases(atlases);
        return;
      }
      const previous = atlasRef.current;
      atlasRef.current = atlases;
      setResolvedAtlases(atlases);
      retiredAtlasesRef.current.push(previous);
    }).catch((error) => {
      if (!cancelled) console.warn("Terrain PBR atlas build failed; using previous textures.", error);
    });
    return () => {
      cancelled = true;
    };
  }, [
    layers[0].preset, layers[0].customUrl, layers[0].normalUrl, layers[0].roughnessUrl, layers[0].aoUrl, layers[0].metallicUrl,
    layers[1].preset, layers[1].customUrl, layers[1].normalUrl, layers[1].roughnessUrl, layers[1].aoUrl, layers[1].metallicUrl,
    layers[2].preset, layers[2].customUrl, layers[2].normalUrl, layers[2].roughnessUrl, layers[2].aoUrl, layers[2].metallicUrl,
    layers[3].preset, layers[3].customUrl, layers[3].normalUrl, layers[3].roughnessUrl, layers[3].aoUrl, layers[3].metallicUrl,
  ]);

  useEffect(() => () => {
    disposeTerrainPbrAtlases(atlasRef.current);
    for (const atlases of retiredAtlasesRef.current) disposeTerrainPbrAtlases(atlases);
    retiredAtlasesRef.current = [];
  }, []);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERTEX_SHADER,
      fragmentShader: TERRAIN_FRAGMENT_SHADER,
      uniforms: {
        uAlbedoAtlas: { value: resolvedAtlases.albedo },
        uNormalAtlas: { value: resolvedAtlases.normal },
        uOrmAtlas: { value: resolvedAtlases.orm },
        uTileScalesA: {
          value: new THREE.Vector4(layers[0].tileScale, layers[1].tileScale, layers[2].tileScale, layers[3].tileScale),
        },
        uTileScalesB: {
          value: new THREE.Vector4(layers[4].tileScale, layers[5].tileScale, layers[6].tileScale, layers[7].tileScale),
        },
        uElevationLevelsA: {
          value: new THREE.Vector4(
            elevationRanges.level1To2, elevationRanges.level2To3,
            elevationRanges.level3To4, elevationRanges.level4To5,
          ),
        },
        uElevationLevelsB: {
          value: new THREE.Vector3(
            elevationRanges.level5To6, elevationRanges.level6To7, elevationRanges.level7To8,
          ),
        },
        uBlendWidth: { value: elevationRanges.blendWidth },
        uWaterLevelY: { value: waterLevelY },
        uSunDir: { value: sunDir.clone().normalize() },
        uSunColor: { value: new THREE.Color(sunColor) },
        uSkyColor: { value: new THREE.Color(skyColor) },
        uFogColor: { value: new THREE.Color(fogColor) },
        uRainWetness: { value: rainWetness },
        uRainReflectivity: { value: rainGroundReflectivity },
        uForestGlade: { value: forestGladeDetail ? 1.0 : 0.0 },
        uTime: { value: 0 },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const neighborSegmentsByChunk = useMemo(() => {
    const segmentsById = Object.fromEntries(chunks.map((chunk, index) => [chunk.id, chunkSegments[index] ?? 8]));
    return Object.fromEntries(chunks.map((chunk) => [chunk.id, getTerrainChunkNeighborSegments(chunks, segmentsById, chunk)])) as Record<string, TerrainChunkNeighborSegments>;
  }, [chunks, chunkSegments]);

  useFrame(({ camera: activeCamera }, delta) => {
    material.uniforms.uTime.value += Math.min(delta, 0.05);
    lodCheckElapsedRef.current += delta;
    if (lodCheckElapsedRef.current < 0.25) return;
    lodCheckElapsedRef.current = 0;
    activeCamera.getWorldPosition(lodCameraPositionRef.current);
    const cameraPosition = lodCameraPositionRef.current;
    setChunkSegments((previous) => {
      const nextSegments = chunks.map((chunk, index) => getTerrainChunkSegmentsWithHysteresis(
        cameraPosition.distanceTo(new THREE.Vector3(chunk.centerX, 0, chunk.centerZ)),
        previous[index] ?? 8,
        sourceResolution,
        terrainSize,
        chunk,
      ));
      return previous.length === nextSegments.length && previous.every((value, index) => value === nextSegments[index])
        ? previous
        : nextSegments;
    });
  });

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  // Keep shader uniforms live-synced without recreating ShaderMaterial
  useEffect(() => {
    material.uniforms.uAlbedoAtlas.value = resolvedAtlases.albedo;
    material.uniforms.uNormalAtlas.value = resolvedAtlases.normal;
    material.uniforms.uOrmAtlas.value = resolvedAtlases.orm;
    (material.uniforms.uTileScalesA.value as THREE.Vector4).set(
      layers[0].tileScale, layers[1].tileScale, layers[2].tileScale, layers[3].tileScale,
    );
    (material.uniforms.uTileScalesB.value as THREE.Vector4).set(
      layers[4].tileScale, layers[5].tileScale, layers[6].tileScale, layers[7].tileScale,
    );
    (material.uniforms.uElevationLevelsA.value as THREE.Vector4).set(
      elevationRanges.level1To2, elevationRanges.level2To3,
      elevationRanges.level3To4, elevationRanges.level4To5,
    );
    (material.uniforms.uElevationLevelsB.value as THREE.Vector3).set(
      elevationRanges.level5To6, elevationRanges.level6To7, elevationRanges.level7To8,
    );
    material.uniforms.uBlendWidth.value = elevationRanges.blendWidth;
    material.uniforms.uWaterLevelY.value = waterLevelY;
    (material.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir).normalize();
    (material.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (material.uniforms.uSkyColor.value as THREE.Color).set(skyColor);
    (material.uniforms.uFogColor.value as THREE.Color).set(fogColor);
    material.uniforms.uRainWetness.value = rainWetness;
    material.uniforms.uRainReflectivity.value = rainGroundReflectivity;
    material.uniforms.uForestGlade.value = forestGladeDetail ? 1.0 : 0.0;
    for (const retired of retiredAtlasesRef.current) disposeTerrainPbrAtlases(retired);
    retiredAtlasesRef.current = [];
  }, [
    material,
    resolvedAtlases,
    layers,
    elevationRanges,
    waterLevelY,
    sunDir,
    sunColor,
    skyColor,
    fogColor,
    rainWetness,
    rainGroundReflectivity,
    forestGladeDetail,
  ]);

  useEffect(() => {
    const stopSculpting = () => {
      cancelLongPress();
      if (sculptingRef.current) {
        sculptingRef.current = false;
        onSculptEnd?.();
      }
    };
    window.addEventListener("pointerup", stopSculpting);
    return () => {
      cancelLongPress();
      window.removeEventListener("pointerup", stopSculpting);
    };
  }, [onSculptEnd]);

  const sculptAtPoint = (point: THREE.Vector3) => {
    const changed = applyTerraformBrush(
      heightsRef.current,
      baseHeightsRef.current,
      sourceResolution,
      terrainSize,
      point.x,
      point.z,
      tool,
      brushRadius,
      brushStrength,
      flattenHeightRef.current,
    );
    if (changed) {
      setLocalRev((r) => r + 1);
      const affectedChunkIds = getTerrainChunksIntersectingBrush(chunks, point.x, point.z, brushRadius);
      if (affectedChunkIds.length > 0) {
        setChunkDirtyVersions((previous) => {
          const next = { ...previous };
          for (const id of affectedChunkIds) next[id] = (previous[id] ?? 0) + 1;
          return next;
        });
      }
    }
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (landSelectMode) {
      cancelLongPress();
      e.stopPropagation();
      landSelectionStartRef.current = { x: e.point.x, z: e.point.z };
      setLandSelectionRect({ minX: e.point.x, maxX: e.point.x, minZ: e.point.z, maxZ: e.point.z });
      return;
    }
    if (!editMode) {
      if (e.button === 0 && !e.altKey && !e.ctrlKey && !e.metaKey && onClickTerrainPoint) {
        cancelLongPress();
        e.stopPropagation();
        onClickTerrainPoint({ x: e.point.x, y: e.point.y, z: e.point.z });
        return;
      }
      if (e.button === 0 && onLongPressTerrain) {
        cancelLongPress();
        longPressStartRef.current = { x: e.clientX, y: e.clientY };
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          longPressStartRef.current = null;
          onLongPressTerrain();
        }, 750);
      }
      if (showParcels && onSelectParcel) {
        const hit = parcels.find(
          (p) =>
            e.point.x >= p.minX &&
            e.point.x <= p.maxX &&
            e.point.z >= p.minZ &&
            e.point.z <= p.maxZ,
        );
        if (hit) {
          onSelectParcel(hit.id);
        }
      }
      return;
    }
    cancelLongPress();
    e.stopPropagation();
    sculptingRef.current = true;
    flattenHeightRef.current = e.point.y;
    onSculptStart?.();
    sculptAtPoint(e.point);
    setCursorPos([e.point.x, e.point.y + 0.12, e.point.z]);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (landSelectMode && landSelectionStartRef.current) {
      e.stopPropagation();
      const start = landSelectionStartRef.current;
      setLandSelectionRect({
        minX: Math.min(start.x, e.point.x),
        maxX: Math.max(start.x, e.point.x),
        minZ: Math.min(start.z, e.point.z),
        maxZ: Math.max(start.z, e.point.z),
      });
      return;
    }
    if (!editMode) {
      if (longPressStartRef.current) {
        const dist = Math.hypot(e.clientX - longPressStartRef.current.x, e.clientY - longPressStartRef.current.y);
        if (dist > 10) cancelLongPress();
      }
      if (cursorPos) setCursorPos(null);
      return;
    }
    e.stopPropagation();
    setCursorPos([e.point.x, e.point.y + 0.12, e.point.z]);
    if (sculptingRef.current) {
      sculptAtPoint(e.point);
    }
  };

  const handlePointerUp = (e?: ThreeEvent<PointerEvent>) => {
    cancelLongPress();
    if (landSelectionStartRef.current) {
      const start = landSelectionStartRef.current;
      const endX = e?.point.x ?? start.x;
      const endZ = e?.point.z ?? start.z;
      const minX = Math.min(start.x, endX);
      const maxX = Math.max(start.x, endX);
      const minZ = Math.min(start.z, endZ);
      const maxZ = Math.max(start.z, endZ);
      const bounds = maxX - minX < 0.25 && maxZ - minZ < 0.25
        ? { minX: start.x - 2, maxX: start.x + 2, minZ: start.z - 2, maxZ: start.z + 2 }
        : { minX, maxX, minZ, maxZ };
      landSelectionStartRef.current = null;
      setLandSelectionRect(null);
      onSelectLandArea?.(bounds);
      return;
    }
    if (sculptingRef.current) {
      sculptingRef.current = false;
      onSculptEnd?.();
    }
  };

  const handlePointerOut = () => {
    cancelLongPress();
    setCursorPos(null);
  };

  return (
    <>
      {chunks.map((chunk, index) => (
        <TerrainChunkMesh
          key={chunk.id}
          chunk={chunk}
          segments={chunkSegments[index] ?? 8}
          neighborSegments={neighborSegmentsByChunk[chunk.id] ?? {}}
          rebuildToken={chunkDirtyVersions[chunk.id] ?? 0}
          terrainRevision={terrainRevision}
          heightsRef={heightsRef}
          sourceResolution={sourceResolution}
          terrainSize={terrainSize}
          material={material}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerOut={handlePointerOut}
        />
      ))}

      {editMode && cursorPos && (
        <mesh position={cursorPos} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
          <ringGeometry args={[Math.max(0.2, brushRadius - 0.18), brushRadius, 48]} />
          <meshBasicMaterial
            color={
              tool === "lower"
                ? "#f87171"
                : tool === "flatten"
                  ? "#38bdf8"
                  : tool === "revert"
                    ? "#facc15"
                    : "#b8f36b"
            }
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      )}

      {landSelectionRect && (
        <mesh
          position={[
            (landSelectionRect.minX + landSelectionRect.maxX) * 0.5,
            sampleTerrainHeight(heightsRef.current, sourceResolution, terrainSize, (landSelectionRect.minX + landSelectionRect.maxX) * 0.5, (landSelectionRect.minZ + landSelectionRect.maxZ) * 0.5) + 0.18,
            (landSelectionRect.minZ + landSelectionRect.maxZ) * 0.5,
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={8}
        >
          <planeGeometry args={[
            Math.max(0.5, landSelectionRect.maxX - landSelectionRect.minX),
            Math.max(0.5, landSelectionRect.maxZ - landSelectionRect.minZ),
          ]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.24} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}

      {showParcels && (
        <ParcelBorders
          parcels={parcels}
          selectedParcelId={selectedParcelId}
          heightsRef={heightsRef}
          revision={terrainRevision + localRev}
        />
      )}
    </>
  );
}
