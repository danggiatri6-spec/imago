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
  getTerrainHeightfieldNormal,
  getTerrainChunksIntersectingBrush,
  type TerrainChunkNeighborSegments,
} from "./terrainLod";
import {
  createProceduralTerrainTexture,
  type TerrainElevationRanges,
  type TerrainTextureLayer,
} from "./terrainTextures";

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
  uniform sampler2D uTex0;
  uniform sampler2D uTex1;
  uniform sampler2D uTex2;
  uniform sampler2D uTex3;
  uniform vec4 uTileScales;   // x=L1, y=L2, z=L3, w=L4
  uniform vec3 uLevels;       // x=L1->L2, y=L2->L3, z=L3->L4
  uniform float uBlendWidth;
  uniform float uWaterLevelY;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uRainWetness;
  uniform float uRainReflectivity;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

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
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);

    // Sample all 4 SL elevation terrain textures with per-layer tiling
    vec3 c0 = texture2D(uTex0, xz * uTileScales.x).rgb;
    vec3 c1 = texture2D(uTex1, xz * uTileScales.y).rgb;
    vec3 c2 = texture2D(uTex2, xz * uTileScales.z).rgb;
    vec3 c3 = texture2D(uTex3, xz * uTileScales.w).rgb;

    // Organic FBM height perturbation prevents artificial horizontal stripes
    float halfBlend = max(uBlendWidth * 0.5, 0.05);
    float organicNoise = (fbm(xz * 0.14) - 0.5) * uBlendWidth * 0.82;
    float h = vWorldPos.y + organicNoise;

    // SL 4-layer smooth elevation blending: Layer 1 -> Layer 2 -> Layer 3 -> Layer 4
    float b12 = smoothstep(uLevels.x - halfBlend, uLevels.x + halfBlend, h);
    float b23 = smoothstep(uLevels.y - halfBlend, uLevels.y + halfBlend, h);
    float b34 = smoothstep(uLevels.z - halfBlend, uLevels.z + halfBlend, h);

    vec3 albedo = mix(c0, c1, b12);
    albedo = mix(albedo, c2, b23);
    albedo = mix(albedo, c3, b34);

    // Subtle cliff slope blending toward Layer 3 rock on steep slopes above water
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float cliffMask = smoothstep(0.18, 0.45, slope) * smoothstep(uWaterLevelY + 0.1, uWaterLevelY + 1.2, vWorldPos.y);
    albedo = mix(albedo, c2 * 0.92, cliffMask * 0.72);

    // Wet shoreline darkening right around water level
    float wetBand = 1.0 - smoothstep(uWaterLevelY - 0.2, uWaterLevelY + 0.35, vWorldPos.y);
    albedo *= mix(1.0, 0.68, wetBand * 0.75);

    // Macro detail tint variation so wide landscapes never look repetitive
    float macroVar = 0.90 + 0.20 * fbm(xz * 0.045);
    albedo *= macroVar;

    // Rainy ground wetness & puddle reflection
    float puddleNoise = fbm(xz * 0.16);
    float flatMask = smoothstep(0.28, 0.04, slope);
    float aboveWater = smoothstep(uWaterLevelY + 0.02, uWaterLevelY + 0.25, vWorldPos.y);
    float puddleMask = smoothstep(0.42, 0.68, puddleNoise) * flatMask * aboveWater;
    float wetness = clamp(uRainWetness, 0.0, 1.0);
    albedo *= mix(1.0, 0.66, wetness * (0.35 + 0.65 * puddleMask));

    // Physically balanced hemisphere + directional sun lighting
    float NdotL = max(dot(N, L), 0.0);
    vec3 hemiLight = mix(vec3(0.20, 0.25, 0.28), uSkyColor * 0.72, N.y * 0.5 + 0.5);
    vec3 directLight = uSunColor * NdotL * 1.15;
    vec3 litColor = albedo * (hemiLight * 0.62 + directLight * 0.85);

    if (wetness > 0.01 && uRainReflectivity > 0.01) {
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec2 rip = computeTerrainRainRipple(xz, uTime) * wetness * (0.35 + 0.65 * puddleMask) * flatMask * aboveWater;
      vec3 Nrip = normalize(N + vec3(rip.x * 0.48, 0.0, rip.y * 0.48));
      vec3 R = reflect(-V, Nrip);
      vec3 H = normalize(L + V);
      float fresnel = 0.1 + 0.9 * pow(1.0 - max(dot(Nrip, V), 0.0), 2.1);
      float spec = pow(max(dot(Nrip, H), 0.0), mix(28.0, 96.0, puddleMask));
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
      const coarseSegments = neighborSegments[edge];
      const normalAt = (edgeT: number) => {
        const x = edge === "west" ? chunk.minX : edge === "east" ? chunk.maxX : chunk.minX + chunk.width * edgeT;
        const z = edge === "north" ? chunk.minZ : edge === "south" ? chunk.maxZ : chunk.minZ + chunk.depth * edgeT;
        return getTerrainHeightfieldNormal(heightsRef.current, sourceResolution, terrainSize, x, z);
      };
      let normal: [number, number, number];
      if (coarseSegments !== undefined && coarseSegments < segments && segments % coarseSegments === 0) {
        const scaled = t * coarseSegments;
        const lower = Math.min(coarseSegments - 1, Math.floor(scaled));
        const fraction = Math.max(0, Math.min(1, scaled - lower));
        const a = normalAt(lower / coarseSegments);
        const b = normalAt((lower + 1) / coarseSegments);
        const mixed: [number, number, number] = [
          a[0] * (1 - fraction) + b[0] * fraction,
          a[1] * (1 - fraction) + b[1] * fraction,
          a[2] * (1 - fraction) + b[2] * fraction,
        ];
        const length = Math.hypot(...mixed) || 1;
        normal = [mixed[0] / length, mixed[1] / length, mixed[2] / length];
      } else {
        normal = normalAt(t);
      }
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

  // Build & manage 4 textures (procedural preset or user-uploaded custom image per height layer)
  const [resolvedTextures, setResolvedTextures] = useState<THREE.Texture[]>(() =>
    layers.map((layer) => createProceduralTerrainTexture(layer.preset)),
  );

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const created: THREE.Texture[] = [];

    const nextTextures: THREE.Texture[] = layers.map((layer) => {
      const fallback = createProceduralTerrainTexture(layer.preset);
      created.push(fallback);
      return fallback;
    });

    setResolvedTextures(nextTextures);

    layers.forEach((layer, idx) => {
      if (!layer.customUrl) return;
      loader.load(
        layer.customUrl,
        (loadedTex) => {
          if (cancelled) {
            loadedTex.dispose();
            return;
          }
          loadedTex.wrapS = THREE.RepeatWrapping;
          loadedTex.wrapT = THREE.RepeatWrapping;
          loadedTex.colorSpace = THREE.SRGBColorSpace;
          loadedTex.needsUpdate = true;
          created.push(loadedTex);
          setResolvedTextures((prev) => {
            const copy = [...prev];
            copy[idx] = loadedTex;
            return copy;
          });
        },
        undefined,
        () => {
          // Keep procedural preset fallback if custom texture fails to decode
        },
      );
    });

    return () => {
      cancelled = true;
      for (const tex of created) {
        tex.dispose();
      }
    };
  }, [
    layers[0].preset,
    layers[0].customUrl,
    layers[1].preset,
    layers[1].customUrl,
    layers[2].preset,
    layers[2].customUrl,
    layers[3].preset,
    layers[3].customUrl,
  ]);


  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERTEX_SHADER,
      fragmentShader: TERRAIN_FRAGMENT_SHADER,
      uniforms: {
        uTex0: { value: resolvedTextures[0] },
        uTex1: { value: resolvedTextures[1] },
        uTex2: { value: resolvedTextures[2] },
        uTex3: { value: resolvedTextures[3] },
        uTileScales: {
          value: new THREE.Vector4(
            layers[0].tileScale,
            layers[1].tileScale,
            layers[2].tileScale,
            layers[3].tileScale,
          ),
        },
        uLevels: {
          value: new THREE.Vector3(
            elevationRanges.level1To2,
            elevationRanges.level2To3,
            elevationRanges.level3To4,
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
    material.uniforms.uTex0.value = resolvedTextures[0];
    material.uniforms.uTex1.value = resolvedTextures[1];
    material.uniforms.uTex2.value = resolvedTextures[2];
    material.uniforms.uTex3.value = resolvedTextures[3];
    (material.uniforms.uTileScales.value as THREE.Vector4).set(
      layers[0].tileScale,
      layers[1].tileScale,
      layers[2].tileScale,
      layers[3].tileScale,
    );
    (material.uniforms.uLevels.value as THREE.Vector3).set(
      elevationRanges.level1To2,
      elevationRanges.level2To3,
      elevationRanges.level3To4,
    );
    material.uniforms.uBlendWidth.value = elevationRanges.blendWidth;
    material.uniforms.uWaterLevelY.value = waterLevelY;
    (material.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir).normalize();
    (material.uniforms.uSunColor.value as THREE.Color).set(sunColor);
    (material.uniforms.uSkyColor.value as THREE.Color).set(skyColor);
    (material.uniforms.uFogColor.value as THREE.Color).set(fogColor);
    material.uniforms.uRainWetness.value = rainWetness;
    material.uniforms.uRainReflectivity.value = rainGroundReflectivity;
  }, [
    material,
    resolvedTextures,
    layers,
    elevationRanges,
    waterLevelY,
    sunDir,
    sunColor,
    skyColor,
    fogColor,
    rainWetness,
    rainGroundReflectivity,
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
