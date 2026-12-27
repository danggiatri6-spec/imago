import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { sampleTerrainHeight, TERRAIN_SIZE } from "./terrainEngine";
import {
  createBirchGeometrySet,
  createFernGeometrySet,
  createPineGeometrySet,
  createShrubGeometrySet,
  createSpruceGeometrySet,
  FOREST_GLADE_CLEAR_HALF,
  generateForestGladePlacements,
  type SpeciesGeometrySet,
  type TreeSpeciesId,
} from "./treegen";

export interface ForestGladeLayerProps {
  heightsRef: { current: Float32Array };
  terrainRevision: number;
  terrainSize?: number;
  seed?: number;
  sunDir: THREE.Vector3;
  sunColor: string;
  skyColor: string;
  fogColor: string;
  clearHalfMeters?: number;
  treeCount?: number;
  understoryCount?: number;
  enableShadows?: boolean;
}

const ALPINE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLocalHeight;

  void main() {
    vLocalHeight = position.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ALPINE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  uniform float uMaxPeakHeight;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLocalHeight;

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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec2(7.3, 11.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    float normH = clamp(vLocalHeight / max(uMaxPeakHeight, 1.0), 0.0, 1.0);
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);

    // Multi-scale noise perturbation avoids harsh horizontal elevation stripes.
    float bandNoise = (fbm(vWorldPos.xz * 0.022) - 0.5) * 0.24;
    float fineNoise = fbm(vWorldPos.xz * 0.085);
    float strataNoise = fbm(vec2(vWorldPos.x * 0.035 + vWorldPos.z * 0.028, vLocalHeight * 0.14));
    float hPerturbed = normH + bandNoise;

    // 1. Lower belt: Deep pine & spruce green forest belt
    vec3 forestDark = vec3(0.085, 0.175, 0.105);
    vec3 forestLight = vec3(0.165, 0.285, 0.145);
    vec3 forestCol = mix(forestDark, forestLight, smoothstep(0.28, 0.78, fineNoise));

    // 2. Middle belt: Stratified granite/slate gray rock belt with crevices
    vec3 rockDark = vec3(0.20, 0.215, 0.245);
    vec3 rockLight = vec3(0.42, 0.43, 0.46);
    float crevice = smoothstep(0.32, 0.72, strataNoise);
    vec3 rockCol = mix(rockDark, rockLight, crevice);

    // 3. Upper belt: Alpine snow belt (warm sunlit white vs cool blue shadow face)
    float NdotL = clamp(dot(N, L), 0.0, 1.0);
    vec3 snowSun = vec3(0.985, 0.96, 0.915);
    vec3 snowShadow = vec3(0.62, 0.73, 0.89);
    vec3 snowBase = mix(snowShadow, snowSun, smoothstep(0.08, 0.72, NdotL));

    // Blend Forest -> Rock using elevation + steep cliff slope + noise
    float rockFromHeight = smoothstep(0.24, 0.46, hPerturbed);
    float rockFromSlope = smoothstep(0.24, 0.52, slope + (fineNoise - 0.5) * 0.14);
    float rockMask = max(rockFromHeight, rockFromSlope * smoothstep(0.08, 0.22, normH));
    vec3 albedo = mix(forestCol, rockCol, rockMask);

    // Blend Rock -> Snow favoring high altitude and gentler snow-holding slopes/ridges
    float snowHeight = smoothstep(0.54, 0.74, hPerturbed - slope * 0.28 + (fineNoise - 0.5) * 0.08);
    float snowMask = clamp(snowHeight * smoothstep(0.68, 0.28, slope), 0.0, 1.0);
    // Subtle sunlit snow dusting on upper crags
    snowMask = max(snowMask, smoothstep(0.76, 0.94, hPerturbed) * 0.78);
    albedo = mix(albedo, snowBase, snowMask);

    // Warm direct sun + cool skylight hemisphere lighting
    float hemi = N.y * 0.5 + 0.5;
    vec3 coolAmbient = mix(vec3(0.18, 0.23, 0.30), uSkyColor * 0.82, hemi);
    float diffuse = max(dot(N, L), 0.0);
    // Extra snow sparkle/soft wrap so sunlit ridges glow naturally
    float wrapDiffuse = max((dot(N, L) + 0.18) / 1.18, 0.0);
    vec3 lit = albedo * (coolAmbient * 0.62 + uSunColor * mix(diffuse, wrapDiffuse, snowMask) * 0.98);

    // Slight ridge crevice darkening for crisp mountain silhouettes
    lit *= mix(0.84, 1.06, crevice * 0.5 + 0.5);

    // Atmospheric perspective / distant fog blending peaks softly into sky horizon
    float camDist = length(cameraPosition - vWorldPos);
    float distFog = smoothstep(uFogNear, uFogFar, camDist);
    float altitudeMist = (1.0 - smoothstep(0.0, 0.42, normH)) * 0.26;
    float fogAmt = clamp(distFog * 0.82 + altitudeMist * distFog, 0.0, 0.88);
    vec3 aerialTint = mix(uFogColor, uSkyColor, 0.34);
    vec3 finalCol = mix(lit, aerialTint, fogAmt);

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

function hash2D(ix: number, iz: number, seed: number): number {
  let n = ix * 374761393 + iz * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm2D(x: number, z: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, z * freq, seed + i * 71);
    let signal = 1 - Math.abs(n * 2 - 1);
    signal *= signal;
    signal *= weight;
    weight = Math.max(0.25, Math.min(1, signal * 1.65));
    sum += signal * amp;
    freq *= 2.08;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Generates a jagged Alpine mountain ring geometry encircling the land terrain.
 */
function buildAlpineMountainRingGeometry(
  innerRadius: number,
  outerRadius: number,
  radialSegs: number,
  angularSegs: number,
  maxPeakHeight: number,
  seed: number,
): THREE.BufferGeometry {
  const vertsX = angularSegs + 1;
  const vertsZ = radialSegs + 1;
  const positions = new Float32Array(vertsX * vertsZ * 3);
  const indices: number[] = [];

  for (let rz = 0; rz <= radialSegs; rz++) {
    const v = rz / radialSegs;
    const radius = innerRadius + (outerRadius - innerRadius) * v;
    // Asymmetric Alpine profile: rises steeply from foothills to dramatic jagged crest
    const bell = Math.sin(Math.pow(v, 0.78) * Math.PI);
    const crestEnvelope = Math.pow(Math.max(0, bell), 1.12);

    for (let ax = 0; ax <= angularSegs; ax++) {
      const u = ax / angularSegs;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;

      // Seamless polar sampling via 2D circle projection on ridged FBM
      const nx = Math.cos(theta) * (1.8 + v * 1.45) + 4.2;
      const nz = Math.sin(theta) * (1.8 + v * 1.45) - 2.7;
      const primary = ridgedFbm2D(nx, nz, seed, 5);
      const jagged = ridgedFbm2D(nx * 2.35 + 11.4, nz * 2.35 - 6.8, seed + 211, 3);
      // Angular silhouette variation creates dramatic soaring peaks & alpine passes
      const passMask = 0.58 + 0.42 * Math.pow(valueNoise2D(Math.cos(theta) * 2.1 + 3.0, Math.sin(theta) * 2.1 - 1.5, seed + 97), 0.8);

      const height = -1.6 + crestEnvelope * passMask * (primary * 0.72 + jagged * 0.36) * maxPeakHeight;
      const idx = (rz * vertsX + ax) * 3;
      positions[idx] = x;
      positions[idx + 1] = height;
      positions[idx + 2] = z;
    }
  }

  for (let rz = 0; rz < radialSegs; rz++) {
    for (let ax = 0; ax < angularSegs; ax++) {
      const a = rz * vertsX + ax;
      const b = a + 1;
      const c = (rz + 1) * vertsX + ax;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

const SPECIES_COLORS: Record<
  TreeSpeciesId,
  { trunk: number; foliageA: number; foliageB: number; roughness: number }
> = {
  spruce: { trunk: 0x4b382a, foliageA: 0x1d472e, foliageB: 0x2c633b, roughness: 0.88 },
  pine: { trunk: 0x5c402c, foliageA: 0x285432, foliageB: 0x3b713d, roughness: 0.86 },
  birch: { trunk: 0xd9d2c5, foliageA: 0x568b3e, foliageB: 0x86a944, roughness: 0.82 },
  shrub: { trunk: 0x4a3b2a, foliageA: 0x356834, foliageB: 0x54873e, roughness: 0.9 },
  fern: { trunk: 0x344a2a, foliageA: 0x3f7b37, foliageB: 0x67a348, roughness: 0.84 },
};

/**
 * Renders the `forest_glade` surrounding `treegen` woodland (strictly outside
 * the central 68×68m clearing) and the distant 3-layer Alpine mountain ring.
 */
export function ForestGladeLayer({
  heightsRef,
  terrainRevision,
  terrainSize = TERRAIN_SIZE,
  seed = 20261227,
  sunDir,
  sunColor,
  skyColor,
  fogColor,
  clearHalfMeters = FOREST_GLADE_CLEAR_HALF,
  treeCount = 132,
  understoryCount = 168,
  enableShadows = true,
}: ForestGladeLayerProps) {
  const maxPeakHeight = useMemo(() => Math.max(46, terrainSize * 0.56), [terrainSize]);

  const speciesGeoms = useMemo<Record<TreeSpeciesId, SpeciesGeometrySet>>(() => ({
    spruce: createSpruceGeometrySet(),
    pine: createPineGeometrySet(),
    birch: createBirchGeometrySet(),
    shrub: createShrubGeometrySet(),
    fern: createFernGeometrySet(),
  }), []);

  useEffect(() => () => {
    for (const key of Object.keys(speciesGeoms) as TreeSpeciesId[]) {
      speciesGeoms[key].trunk.dispose();
      speciesGeoms[key].foliage.dispose();
    }
  }, [speciesGeoms]);

  const speciesMaterials = useMemo(() => {
    const out = {} as Record<TreeSpeciesId, { trunk: THREE.MeshStandardMaterial; foliage: THREE.MeshStandardMaterial }>;
    for (const species of Object.keys(SPECIES_COLORS) as TreeSpeciesId[]) {
      const cfg = SPECIES_COLORS[species];
      out[species] = {
        trunk: new THREE.MeshStandardMaterial({
          color: cfg.trunk,
          vertexColors: true,
          roughness: species === "birch" ? 0.78 : 0.94,
          metalness: 0.0,
        }),
        foliage: new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: cfg.roughness,
          metalness: 0.0,
        }),
      };
    }
    return out;
  }, []);

  useEffect(() => () => {
    for (const key of Object.keys(speciesMaterials) as TreeSpeciesId[]) {
      speciesMaterials[key].trunk.dispose();
      speciesMaterials[key].foliage.dispose();
    }
  }, [speciesMaterials]);

  // Build GPU-instanced forest groups snapped tightly to current heightfield.
  const forestGroup = useMemo(() => {
    void terrainRevision;
    const heights = heightsRef.current;
    const resolution = Math.round(Math.sqrt(heights.length));
    const sampleHeight = (x: number, z: number) => sampleTerrainHeight(heights, resolution, terrainSize, x, z);

    const placements = generateForestGladePlacements({
      clearHalfMeters,
      terrainHalfBound: terrainSize * 0.5 - 1.5,
      treeCount,
      understoryCount,
      seed,
      sampleHeight,
    });

    const grouped: Record<TreeSpeciesId, typeof placements> = {
      spruce: [],
      pine: [],
      birch: [],
      shrub: [],
      fern: [],
    };
    for (const p of placements) grouped[p.species].push(p);

    const root = new THREE.Group();
    root.name = "ForestGladeTreegenGroup";

    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color();
    const colorB = new THREE.Color();
    const tint = new THREE.Color();

    for (const species of Object.keys(grouped) as TreeSpeciesId[]) {
      const list = grouped[species];
      if (list.length === 0) continue;
      const geoms = speciesGeoms[species];
      const mats = speciesMaterials[species];
      const palette = SPECIES_COLORS[species];
      const castsTreeShadow = enableShadows && (species === "spruce" || species === "pine" || species === "birch");

      const trunkInst = new THREE.InstancedMesh(geoms.trunk, mats.trunk, list.length);
      trunkInst.name = `ForestGlade-${species}-trunks`;
      trunkInst.castShadow = castsTreeShadow;
      trunkInst.receiveShadow = true;

      const foliageInst = new THREE.InstancedMesh(geoms.foliage, mats.foliage, list.length);
      foliageInst.name = `ForestGlade-${species}-foliage`;
      foliageInst.castShadow = castsTreeShadow;
      foliageInst.receiveShadow = true;

      colorA.setHex(palette.foliageA);
      colorB.setHex(palette.foliageB);

      for (let i = 0; i < list.length; i++) {
        const tf = list[i]!;
        dummy.position.set(tf.x, tf.y - 0.06, tf.z);
        dummy.rotation.set(tf.tiltX, tf.rotY, tf.tiltZ);
        dummy.scale.setScalar(tf.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        foliageInst.setMatrixAt(i, dummy.matrix);
        tint.copy(colorA).lerp(colorB, tf.tintMix);
        foliageInst.setColorAt(i, tint);
      }

      trunkInst.instanceMatrix.needsUpdate = true;
      foliageInst.instanceMatrix.needsUpdate = true;
      if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
      root.add(trunkInst);
      root.add(foliageInst);
    }

    return root;
  }, [heightsRef, terrainRevision, terrainSize, clearHalfMeters, treeCount, understoryCount, seed, speciesGeoms, speciesMaterials, enableShadows]);

  useEffect(() => () => {
    forestGroup.traverse((obj) => {
      const inst = obj as THREE.InstancedMesh;
      if (inst.isInstancedMesh) inst.dispose();
    });
  }, [forestGroup]);

  const alpineGeometry = useMemo(
    () => buildAlpineMountainRingGeometry(
      Math.max(terrainSize * 0.54, 62),
      Math.max(terrainSize * 1.95, 220),
      26,
      144,
      maxPeakHeight,
      seed + 503,
    ),
    [terrainSize, maxPeakHeight, seed],
  );

  useEffect(() => () => alpineGeometry.dispose(), [alpineGeometry]);

  const alpineMaterial = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: ALPINE_VERTEX_SHADER,
    fragmentShader: ALPINE_FRAGMENT_SHADER,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color(sunColor) },
      uSkyColor: { value: new THREE.Color(skyColor) },
      uFogColor: { value: new THREE.Color(fogColor) },
      uMaxPeakHeight: { value: maxPeakHeight },
      uFogNear: { value: Math.max(58, terrainSize * 0.58) },
      uFogFar: { value: Math.max(210, terrainSize * 2.15) },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  useEffect(() => () => alpineMaterial.dispose(), [alpineMaterial]);

  useEffect(() => {
    (alpineMaterial.uniforms.uSunDir!.value as THREE.Vector3).copy(sunDir).normalize();
    (alpineMaterial.uniforms.uSunColor!.value as THREE.Color).set(sunColor);
    (alpineMaterial.uniforms.uSkyColor!.value as THREE.Color).set(skyColor);
    (alpineMaterial.uniforms.uFogColor!.value as THREE.Color).set(fogColor);
    alpineMaterial.uniforms.uMaxPeakHeight!.value = maxPeakHeight;
    alpineMaterial.uniforms.uFogNear!.value = Math.max(58, terrainSize * 0.58);
    alpineMaterial.uniforms.uFogFar!.value = Math.max(210, terrainSize * 2.15);
  }, [alpineMaterial, sunDir, sunColor, skyColor, fogColor, maxPeakHeight, terrainSize]);

  return (
    <group name="ForestGladeEcosystem">
      <primitive object={forestGroup} />
      <mesh
        name="ForestGladeAlpineRing"
        geometry={alpineGeometry}
        material={alpineMaterial}
        receiveShadow={false}
        castShadow={false}
      />
    </group>
  );
}
