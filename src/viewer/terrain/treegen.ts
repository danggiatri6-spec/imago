/**
 * Procedural tree & understory generator (`treegen`) for the `forest_glade` land ecosystem.
 *
 * Note: `danggiatri6-spec/imago` (`main`) did not contain a standalone `treegen` module;
 * this module provides the reusable `treegen` API and bridges with `ForestInstancer`
 * (`src/scene/ForestInstancer.ts`) conventions using deterministic Mulberry32 sampling
 * and GPU-friendly `THREE.InstancedMesh` geometry sets.
 */

import * as THREE from "three";
import { ForestInstancer, type ForestConfig } from "../../scene/ForestInstancer";

export const FOREST_GLADE_GROUND_TYPE = "forest_glade" as const;
/** Half-width of the central open sunny clearing (68m × 68m total). */
export const FOREST_GLADE_CLEAR_HALF = 34;

export type SceneKind = "base" | "full";
export type TreeSpeciesId = "spruce" | "pine" | "birch" | "shrub" | "fern";

/**
 * Contract aligned with `inrealm2.db` `scene_revisions.manifest_json`.
 */
export interface InRealmSceneManifest {
  scene_kind?: SceneKind;
  ground_type?: string;
  sky_preset?: string;
  env_settings?: Record<string, unknown>;
  glb_assets?: string[];
  [key: string]: unknown;
}

export interface ForestGladeResolvedConfig {
  isForestGlade: boolean;
  sceneKind: SceneKind;
  groundType: string;
  skyPreset: string;
  envSettings: Record<string, unknown>;
  clearHalfMeters: number;
  outerRadiusMeters: number;
  treeCount: number;
  understoryCount: number;
  seed: number;
}

export interface ForestGladePlacement {
  species: TreeSpeciesId;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  scale: number;
  tintMix: number;
}

export interface ForestGladePlacementConfig {
  /** Half-size of the central open square clearing in meters (default 34 => 68×68m). */
  clearHalfMeters?: number;
  /** Outer radius of the surrounding woodland ring in meters (default 92). */
  outerRadius?: number;
  /** Optional square terrain half-bound clamp so placements stay on valid terrain. */
  terrainHalfBound?: number;
  /** Number of trees (spruce, pine, birch) outside the clearing (default 140). */
  treeCount?: number;
  /** Number of understory shrubs and ferns outside the clearing (default 180). */
  understoryCount?: number;
  /** Deterministic seed (default 20261227). */
  seed?: number;
  /** Terrain height sampler callback for strict grounding. */
  sampleHeight?: (x: number, z: number) => number;
}

export interface SpeciesGeometrySet {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolves an `inrealm2.db` `scene_revisions.manifest_json`-compatible manifest object
 * into normalized `forest_glade` runtime configuration.
 */
export function resolveForestGladeConfig(
  manifest?: InRealmSceneManifest | null,
  overrides: Partial<Pick<ForestGladePlacementConfig, "terrainHalfBound" | "seed">> = {},
): ForestGladeResolvedConfig {
  const groundType = typeof manifest?.ground_type === "string"
    ? manifest.ground_type.trim().toLowerCase()
    : "";
  const sceneKind: SceneKind = manifest?.scene_kind === "full" ? "full" : "base";
  const skyPreset = typeof manifest?.sky_preset === "string" && manifest.sky_preset.trim().length > 0
    ? manifest.sky_preset.trim()
    : "sunny";
  const envSettings = manifest?.env_settings && typeof manifest.env_settings === "object"
    ? manifest.env_settings
    : {};
  const terrainHalf = overrides.terrainHalfBound ?? 47;

  return {
    isForestGlade: groundType === FOREST_GLADE_GROUND_TYPE,
    sceneKind,
    groundType: groundType || "island",
    skyPreset,
    envSettings,
    clearHalfMeters: FOREST_GLADE_CLEAR_HALF,
    outerRadiusMeters: Math.max(FOREST_GLADE_CLEAR_HALF + 28, terrainHalf * 1.45),
    treeCount: sceneKind === "base" ? 132 : 112,
    understoryCount: sceneKind === "base" ? 168 : 136,
    seed: overrides.seed ?? 20261227,
  };
}

/**
 * Checks whether world coordinate `(x, z)` lies strictly outside the central
 * square clearing (default 68×68m => `|x| > 34 || |z| > 34`).
 */
export function isOutsideForestGladeClearing(
  x: number,
  z: number,
  clearHalfMeters = FOREST_GLADE_CLEAR_HALF,
  margin = 0,
): boolean {
  const limit = clearHalfMeters + margin;
  return Math.abs(x) > limit || Math.abs(z) > limit;
}

/**
 * Generates deterministic, density-graded trees and understory plants strictly
 * outside the central 68×68m clearing, snapped tightly to `sampleHeight(x, z)`.
 */
export function generateForestGladePlacements(
  config: ForestGladePlacementConfig = {},
): ForestGladePlacement[] {
  const clearHalf = config.clearHalfMeters ?? FOREST_GLADE_CLEAR_HALF;
  const terrainHalfBound = config.terrainHalfBound;
  const maxCoord = terrainHalfBound !== undefined
    ? Math.max(clearHalf + 2, terrainHalfBound)
    : (config.outerRadius ?? clearHalf + 54);
  const outerRadius = Math.max(clearHalf + 4, config.outerRadius ?? maxCoord * 1.38);
  const treeCount = Math.max(0, Math.round(config.treeCount ?? 132));
  const understoryCount = Math.max(0, Math.round(config.understoryCount ?? 168));
  const sampleHeight = config.sampleHeight ?? (() => 0);
  const rand = createMulberry32(config.seed ?? 20261227);

  const placements: ForestGladePlacement[] = [];
  const treeSpecies: readonly TreeSpeciesId[] = ["spruce", "pine", "birch"];
  const understorySpecies: readonly TreeSpeciesId[] = ["shrub", "fern"];

  const pickOutsidePoint = (edgeMargin: number, densityBias: number): [number, number] | null => {
    for (let attempt = 0; attempt < 64; attempt++) {
      const r = Math.pow(rand(), densityBias);
      let x: number;
      let z: number;
      if (terrainHalfBound !== undefined) {
        // Sample inside the square terrain ring strictly outside the central clearing.
        const band = clearHalf + edgeMargin + r * Math.max(0.5, maxCoord - (clearHalf + edgeMargin));
        const side = Math.floor(rand() * 4);
        const along = (rand() * 2 - 1) * maxCoord;
        if (side === 0) {
          x = along;
          z = band;
        } else if (side === 1) {
          x = along;
          z = -band;
        } else if (side === 2) {
          x = band;
          z = along;
        } else {
          x = -band;
          z = along;
        }
        if (Math.abs(x) > maxCoord || Math.abs(z) > maxCoord) continue;
      } else {
        const theta = rand() * Math.PI * 2;
        const dist = clearHalf + edgeMargin + r * Math.max(1, outerRadius - (clearHalf + edgeMargin));
        x = Math.cos(theta) * dist;
        z = Math.sin(theta) * dist;
      }
      if (isOutsideForestGladeClearing(x, z, clearHalf, edgeMargin)) {
        return [x, z];
      }
    }
    return null;
  };

  for (let i = 0; i < treeCount; i++) {
    // Density bias < 1 pushes more conifers slightly deeper into the woodland belt
    // while keeping a natural feathered edge just outside the 68×68m glade.
    const point = pickOutsidePoint(1.2, 0.72);
    if (!point) continue;
    const [x, z] = point;
    const distFromClear = Math.max(Math.abs(x) - clearHalf, Math.abs(z) - clearHalf);
    const roll = rand();
    // Birches favor the sunlit glade rim; spruces & pines thicken further back.
    const species: TreeSpeciesId = distFromClear < 5.5 && roll > 0.56
      ? "birch"
      : roll < 0.48
        ? treeSpecies[0]!
        : roll < 0.84
          ? treeSpecies[1]!
          : treeSpecies[2]!;
    const baseScale = species === "birch" ? 0.78 + rand() * 0.42 : 0.82 + rand() * 0.56;
    const edgeFade = Math.min(1, 0.78 + distFromClear * 0.03);

    placements.push({
      species,
      x,
      y: sampleHeight(x, z),
      z,
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.055,
      tiltZ: (rand() - 0.5) * 0.055,
      scale: Number((baseScale * edgeFade).toFixed(4)),
      tintMix: rand(),
    });
  }

  for (let i = 0; i < understoryCount; i++) {
    // Understory hugs the outer glade edge and weaves beneath the outer canopy.
    const point = pickOutsidePoint(0.4, 1.35);
    if (!point) continue;
    const [x, z] = point;
    const species: TreeSpeciesId = rand() > 0.42 ? understorySpecies[0]! : understorySpecies[1]!;
    placements.push({
      species,
      x,
      y: sampleHeight(x, z),
      z,
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.08,
      tiltZ: (rand() - 0.5) * 0.08,
      scale: Number((species === "shrub" ? 0.7 + rand() * 0.75 : 0.65 + rand() * 0.65).toFixed(4)),
      tintMix: rand(),
    });
  }

  return placements;
}

/**
 * Convenience bridge wrapping `imago`'s existing `ForestInstancer` for external GLB foliage
 * while applying the `forest_glade` clearing radius convention.
 */
export function instantiateSourceForestAroundGlade(
  scene: THREE.Scene,
  sourceObject: THREE.Object3D,
  overrides: Partial<ForestConfig> = {},
): ForestInstancer {
  const instancer = new ForestInstancer(scene);
  instancer.buildFromSource(sourceObject, {
    count: overrides.count ?? 56,
    innerClearingRadius: overrides.innerClearingRadius ?? FOREST_GLADE_CLEAR_HALF,
    outerRadius: overrides.outerRadius ?? FOREST_GLADE_CLEAR_HALF + 28,
    minScale: overrides.minScale ?? 0.85,
    maxScale: overrides.maxScale ?? 1.25,
    seed: overrides.seed ?? 20261227,
  });
  return instancer;
}

/** Merges simple indexed/non-indexed BufferGeometries into a single draw-call geometry. */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    totalVerts += g.getAttribute("position").count;
    return g;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const norm = g.getAttribute("normal") as THREE.BufferAttribute;
    const col = g.getAttribute("color") as THREE.BufferAttribute | undefined;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (col) {
      colors.set(col.array as Float32Array, offset * 3);
    } else {
      for (let i = 0; i < pos.count * 3; i++) colors[offset * 3 + i] = 1;
    }
    offset += pos.count;
    g.dispose();
  }

  for (const raw of parts) raw.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

function paintVerticalAO(
  geom: THREE.BufferGeometry,
  minY: number,
  maxY: number,
  bottomShade: number,
  topShade: number,
): THREE.BufferGeometry {
  const pos = geom.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.001, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, (y - minY) / span));
    const shade = bottomShade + (topShade - bottomShade) * t;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geom;
}

export function createSpruceGeometrySet(): SpeciesGeometrySet {
  const trunkRaw = new THREE.CylinderGeometry(0.11, 0.24, 3.6, 7);
  trunkRaw.translate(0, 1.8, 0);
  paintVerticalAO(trunkRaw, 0, 3.6, 0.62, 1.0);

  const tier1 = new THREE.ConeGeometry(2.15, 3.0, 9);
  tier1.translate(0, 3.1, 0);
  paintVerticalAO(tier1, 1.6, 4.6, 0.56, 0.96);

  const tier2 = new THREE.ConeGeometry(1.75, 2.7, 9);
  tier2.translate(0, 4.7, 0);
  paintVerticalAO(tier2, 3.3, 6.05, 0.66, 1.02);

  const tier3 = new THREE.ConeGeometry(1.25, 2.35, 8);
  tier3.translate(0, 6.15, 0);
  paintVerticalAO(tier3, 4.95, 7.35, 0.78, 1.08);

  const tier4 = new THREE.ConeGeometry(0.72, 1.7, 7);
  tier4.translate(0, 7.35, 0);
  paintVerticalAO(tier4, 6.5, 8.2, 0.88, 1.12);

  return {
    trunk: mergeGeometries([trunkRaw]),
    foliage: mergeGeometries([tier1, tier2, tier3, tier4]),
  };
}

export function createPineGeometrySet(): SpeciesGeometrySet {
  const trunkRaw = new THREE.CylinderGeometry(0.14, 0.26, 5.2, 7);
  trunkRaw.translate(0, 2.6, 0);
  paintVerticalAO(trunkRaw, 0, 5.2, 0.62, 1.0);

  const crown1 = new THREE.DodecahedronGeometry(1.65, 0);
  crown1.scale(1.15, 0.58, 1.05);
  crown1.translate(0.15, 5.05, -0.05);
  paintVerticalAO(crown1, 4.1, 6.0, 0.62, 1.04);

  const crown2 = new THREE.DodecahedronGeometry(1.3, 0);
  crown2.scale(1.1, 0.55, 1.0);
  crown2.translate(-0.7, 4.55, 0.45);
  paintVerticalAO(crown2, 3.7, 5.3, 0.58, 0.98);

  const crown3 = new THREE.DodecahedronGeometry(1.15, 0);
  crown3.scale(1.05, 0.58, 1.1);
  crown3.translate(0.55, 5.75, 0.35);
  paintVerticalAO(crown3, 4.9, 6.45, 0.74, 1.1);

  return {
    trunk: mergeGeometries([trunkRaw]),
    foliage: mergeGeometries([crown1, crown2, crown3]),
  };
}

export function createBirchGeometrySet(): SpeciesGeometrySet {
  const trunkRaw = new THREE.CylinderGeometry(0.09, 0.16, 4.4, 7);
  trunkRaw.translate(0, 2.2, 0);
  paintVerticalAO(trunkRaw, 0, 4.4, 0.72, 1.02);

  const branch = new THREE.CylinderGeometry(0.04, 0.08, 1.5, 5);
  branch.rotateZ(0.58);
  branch.translate(0.38, 3.3, 0.05);
  paintVerticalAO(branch, 2.5, 4.0, 0.78, 1.02);

  const puff1 = new THREE.IcosahedronGeometry(1.45, 1);
  puff1.scale(1.02, 0.92, 0.96);
  puff1.translate(0, 4.9, 0);
  paintVerticalAO(puff1, 3.6, 6.2, 0.68, 1.08);

  const puff2 = new THREE.IcosahedronGeometry(1.05, 1);
  puff2.scale(1.05, 0.85, 0.95);
  puff2.translate(0.9, 4.2, 0.25);
  paintVerticalAO(puff2, 3.3, 5.1, 0.64, 1.05);

  const puff3 = new THREE.IcosahedronGeometry(0.92, 1);
  puff3.scale(1.0, 0.82, 1.0);
  puff3.translate(-0.75, 4.5, -0.35);
  paintVerticalAO(puff3, 3.6, 5.3, 0.66, 1.06);

  return {
    trunk: mergeGeometries([trunkRaw, branch]),
    foliage: mergeGeometries([puff1, puff2, puff3]),
  };
}

export function createShrubGeometrySet(): SpeciesGeometrySet {
  const b1 = new THREE.DodecahedronGeometry(0.62, 0);
  b1.scale(1.25, 0.78, 1.15);
  b1.translate(0, 0.36, 0);
  paintVerticalAO(b1, 0, 0.86, 0.56, 1.02);

  const b2 = new THREE.DodecahedronGeometry(0.45, 0);
  b2.scale(1.1, 0.72, 1.05);
  b2.translate(0.46, 0.28, 0.2);
  paintVerticalAO(b2, 0, 0.62, 0.56, 0.98);

  const b3 = new THREE.DodecahedronGeometry(0.4, 0);
  b3.scale(1.05, 0.68, 1.08);
  b3.translate(-0.38, 0.25, -0.22);
  paintVerticalAO(b3, 0, 0.56, 0.54, 0.96);

  return {
    trunk: mergeGeometries([new THREE.CylinderGeometry(0.03, 0.05, 0.22, 5)]),
    foliage: mergeGeometries([b1, b2, b3]),
  };
}

export function createFernGeometrySet(): SpeciesGeometrySet {
  const fronds: THREE.BufferGeometry[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const frond = new THREE.ConeGeometry(0.18, 0.95, 4);
    frond.scale(0.32, 1.0, 1.0);
    frond.rotateX(Math.PI * 0.34);
    frond.rotateY(angle);
    frond.translate(Math.sin(angle) * 0.32, 0.24, Math.cos(angle) * 0.32);
    paintVerticalAO(frond, 0, 0.58, 0.58, 1.06);
    fronds.push(frond);
  }
  return {
    trunk: mergeGeometries([new THREE.CylinderGeometry(0.02, 0.03, 0.08, 4)]),
    foliage: mergeGeometries(fronds),
  };
}
