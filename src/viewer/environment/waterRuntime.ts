import type { SceneVector3, WaterMode, WorldWaterSpec } from "../../types";
import { TERRAIN_RESOLUTION, TERRAIN_SIZE, sampleTerrainHeight } from "../terrain/terrainEngine";

export const WATER_SCHEMA_VERSION = 1 as const;

export type WaterBodyId = string;
export type WaterBodyType = "ocean" | "river" | "lake" | "pond" | "pool" | "custom";

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface RiverSplinePoint {
  x: number;
  z: number;
  y?: number;
  widthMeters: number;
  flowSpeedMps: number;
}

export type WaterBoundary =
  | { kind: "global" }
  | { kind: "box"; minX: number; maxX: number; minZ: number; maxZ: number }
  | { kind: "circle"; center: Vec2XZ; radiusMeters: number }
  | { kind: "polygon"; points: Vec2XZ[] }
  | { kind: "river-spline"; points: RiverSplinePoint[] };

export interface GerstnerWaveComponent {
  direction: Vec2XZ;
  wavelengthMeters: number;
  amplitudeMeters: number;
  steepness: number;
  speed: number;
}

export interface WaterSurfaceProfile {
  levelY: number;
  waveSeed: number;
  waveHeightScale: number;
  waveSpeedScale: number;
  shallowAttenuationDepthMeters: number;
  waves: GerstnerWaveComponent[];
}

export interface WaterOpticalProfile {
  deepColorHex: string;
  shallowColorHex: string;
  foamColorHex: string;
  absorptionRgb: [number, number, number];
  scatteringRgb: [number, number, number];
  anisotropyG: number;
  visibilityMeters: number;
  opacity: number;
  fresnelPower: number;
  causticsIntensity: number;
}

export interface WaterPhysicsProfile {
  densityKgPerM3: number;
  linearDrag: number;
  quadraticDrag: number;
  baseFlowVelocity: Vec2XZ;
}

export interface WaterRenderProfile {
  rendererMode: WaterMode;
  planarReflection: boolean;
  coastalFoam: number;
  rainIntensity: number;
}

export interface WaterBodyDefinition {
  id: WaterBodyId;
  schemaVersion: number;
  name: string;
  type: WaterBodyType;
  priority: number;
  boundary: WaterBoundary;
  surface: WaterSurfaceProfile;
  optical: WaterOpticalProfile;
  physics: WaterPhysicsProfile;
  render: WaterRenderProfile;
  flowFieldRef?: string;
  bathymetryRef?: string;
}

export interface WaterSurfaceSample {
  heightMeters: number;
  normalWorld: SceneVector3;
  velocityWorld: SceneVector3;
  foamPotential: number;
  riverCoords?: {
    sMeters: number;
    tNormalized: number;
  };
  valid: boolean;
}

export interface WaterQueryResult {
  insideWater: boolean;
  bodyId: WaterBodyId | null;
  bodyType: WaterBodyType | null;
  surfaceHeightMeters: number;
  waterDepthMeters: number;
  surfaceNormalWorld: SceneVector3;
  flowVelocityWorld: SceneVector3;
  densityKgPerM3: number;
  foamPotential: number;
}

export type TerrainHeightProvider = (worldX: number, worldZ: number) => number;

export interface IWaterQuery {
  resolveBodyAt(worldXZ: Vec2XZ): WaterBodyDefinition | null;
  sampleSurface(bodyId: WaterBodyId, worldXZ: Vec2XZ, simulationTimeSeconds: number): WaterSurfaceSample;
  sample(worldPosition: SceneVector3, simulationTimeSeconds: number): WaterQueryResult;
}

export interface WaterValidationIssue {
  field: string;
  message: string;
}

export interface WaterValidationResult {
  valid: boolean;
  issues: WaterValidationIssue[];
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

export const DEFAULT_OCEAN_WAVES: readonly GerstnerWaveComponent[] = [
  { direction: { x: 0.86, z: 0.51 }, wavelengthMeters: 18.0, amplitudeMeters: 0.14, steepness: 0.35, speed: 1.0 },
  { direction: { x: -0.45, z: 0.89 }, wavelengthMeters: 11.5, amplitudeMeters: 0.09, steepness: 0.28, speed: 1.25 },
  { direction: { x: 0.24, z: -0.97 }, wavelengthMeters: 6.4, amplitudeMeters: 0.05, steepness: 0.22, speed: 1.55 },
  { direction: { x: -0.92, z: -0.39 }, wavelengthMeters: 3.8, amplitudeMeters: 0.025, steepness: 0.16, speed: 1.85 },
];

export function createDefaultOceanWaterBody(overrides?: Partial<WaterBodyDefinition>): WaterBodyDefinition {
  return {
    id: overrides?.id ?? "water-ocean-default",
    schemaVersion: WATER_SCHEMA_VERSION,
    name: overrides?.name ?? "Default Coastal Ocean",
    type: overrides?.type ?? "ocean",
    priority: overrides?.priority ?? 0,
    boundary: overrides?.boundary ?? { kind: "global" },
    surface: overrides?.surface ?? {
      levelY: 0,
      waveSeed: 1337,
      waveHeightScale: 1.0,
      waveSpeedScale: 1.0,
      shallowAttenuationDepthMeters: 2.5,
      waves: DEFAULT_OCEAN_WAVES.map((w) => ({ ...w, direction: { ...w.direction } })),
    },
    optical: overrides?.optical ?? {
      deepColorHex: "#0b4f6c",
      shallowColorHex: "#20bf9f",
      foamColorHex: "#f1f9fc",
      absorptionRgb: [0.42, 0.12, 0.06],
      scatteringRgb: [0.04, 0.08, 0.09],
      anisotropyG: 0.72,
      visibilityMeters: 24,
      opacity: 0.88,
      fresnelPower: 3.4,
      causticsIntensity: 0.65,
    },
    physics: overrides?.physics ?? {
      densityKgPerM3: 1025,
      linearDrag: 1.4,
      quadraticDrag: 0.45,
      baseFlowVelocity: { x: 0.15, z: 0.05 },
    },
    render: overrides?.render ?? {
      rendererMode: "ocean",
      planarReflection: true,
      coastalFoam: 0.75,
      rainIntensity: 0,
    },
    flowFieldRef: overrides?.flowFieldRef,
    bathymetryRef: overrides?.bathymetryRef,
  };
}

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function migrateLegacyWorldWaterSpec(
  spec: WorldWaterSpec,
  id = "water-legacy-primary",
): WaterBodyDefinition {
  const mode = spec.mode ?? "ocean";
  const typeMap: Record<WaterMode, WaterBodyType> = {
    ocean: "ocean",
    lake: "lake",
    river: "river",
    "rain-ground": "custom",
  };
  const half = Math.max(4, Math.min(spec.size, 2000) / 2);
  const base = createDefaultOceanWaterBody({
    id,
    name: `Migrated ${mode} water`,
    type: typeMap[mode],
    priority: mode === "ocean" ? 0 : 10,
    boundary:
      mode === "ocean"
        ? { kind: "global" }
        : { kind: "box", minX: -half, maxX: half, minZ: -half, maxZ: half },
  });

  base.surface.levelY = Number.isFinite(spec.levelY) ? spec.levelY : 0;
  base.surface.waveHeightScale = clampFinite(spec.waveHeight / 0.14, 0, 2, 1);
  base.surface.waveSpeedScale = clampFinite(spec.waveSpeed, 0, 3, 1);
  base.optical.deepColorHex = HEX_COLOR_RE.test(spec.deepColor) ? spec.deepColor : base.optical.deepColorHex;
  base.optical.shallowColorHex = HEX_COLOR_RE.test(spec.shallowColor)
    ? spec.shallowColor
    : base.optical.shallowColorHex;
  if (spec.foamColor && HEX_COLOR_RE.test(spec.foamColor)) {
    base.optical.foamColorHex = spec.foamColor;
  }
  base.optical.opacity = clampFinite(spec.opacity, 0.1, 1, 0.88);
  base.optical.fresnelPower = clampFinite(spec.fresnelPower ?? 3.4, 0.5, 10, 3.4);
  base.physics.densityKgPerM3 = mode === "ocean" ? 1025 : 1000;
  if (spec.flowDirection) {
    const speed = clampFinite(spec.flowSpeed ?? 1, 0, 12, 1);
    const len = Math.hypot(spec.flowDirection.x, spec.flowDirection.z) || 1;
    base.physics.baseFlowVelocity = {
      x: (spec.flowDirection.x / len) * speed,
      z: (spec.flowDirection.z / len) * speed,
    };
  }
  base.render.rendererMode = mode;
  base.render.planarReflection = spec.planarReflection ?? true;
  base.render.rainIntensity = clampFinite(spec.rainIntensity ?? 0, 0, 1, 0);

  return base;
}

function segmentsIntersect(a: Vec2XZ, b: Vec2XZ, c: Vec2XZ, d: Vec2XZ): boolean {
  const cross = (p: Vec2XZ, q: Vec2XZ, r: Vec2XZ) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function hasPolygonSelfIntersection(points: Vec2XZ[]): boolean {
  const n = points.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = points[j]!;
      const d = points[(j + 1) % n]!;
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

export function validateWaterBodyDefinition(def: WaterBodyDefinition): WaterValidationResult {
  const issues: WaterValidationIssue[] = [];
  if (!def.id || !def.id.trim()) {
    issues.push({ field: "id", message: "WaterBody id must be a non-empty string." });
  }
  if (def.schemaVersion !== WATER_SCHEMA_VERSION) {
    issues.push({
      field: "schemaVersion",
      message: `Unsupported schemaVersion ${def.schemaVersion}; expected ${WATER_SCHEMA_VERSION}.`,
    });
  }
  if (!Number.isInteger(def.priority)) {
    issues.push({ field: "priority", message: "priority must be an integer." });
  }
  switch (def.boundary.kind) {
    case "global":
      break;
    case "box":
      if (def.boundary.minX >= def.boundary.maxX || def.boundary.minZ >= def.boundary.maxZ) {
        issues.push({ field: "boundary", message: "Box boundary requires minX < maxX and minZ < maxZ." });
      }
      break;
    case "circle":
      if (def.boundary.radiusMeters <= 0) {
        issues.push({ field: "boundary.radiusMeters", message: "Circle radiusMeters must be > 0." });
      }
      break;
    case "polygon":
      if (def.boundary.points.length < 3 || hasPolygonSelfIntersection(def.boundary.points)) {
        issues.push({ field: "boundary.points", message: "Polygon requires >= 3 non-self-intersecting points." });
      }
      break;
    case "river-spline":
      if (def.boundary.points.length < 2) {
        issues.push({ field: "boundary.points", message: "River spline requires >= 2 points." });
      }
      break;
  }
  for (let c = 0; c < 3; c++) {
    if (def.optical.absorptionRgb[c] < 0 || def.optical.scatteringRgb[c] < 0) {
      issues.push({ field: `optical[${c}]`, message: "Optical coefficients must be >= 0." });
    }
  }
  if (def.physics.densityKgPerM3 <= 0) {
    issues.push({ field: "physics.densityKgPerM3", message: "densityKgPerM3 must be > 0." });
  }
  return { valid: issues.length === 0, issues };
}

export function serializeWaterBodyDefinition(def: WaterBodyDefinition): string {
  const check = validateWaterBodyDefinition(def);
  if (!check.valid) {
    throw new Error(`Invalid WaterBodyDefinition: ${check.issues.map((i) => i.message).join("; ")}`);
  }
  return JSON.stringify(def);
}

export function deserializeWaterBodyDefinition(json: string): WaterBodyDefinition {
  const parsed = JSON.parse(json) as WaterBodyDefinition;
  const check = validateWaterBodyDefinition(parsed);
  if (!check.valid) {
    throw new Error(`Invalid WaterBodyDefinition payload: ${check.issues.map((i) => i.message).join("; ")}`);
  }
  return parsed;
}

function pointInPolygonXZ(pt: Vec2XZ, vertices: Vec2XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const vi = vertices[i]!;
    const vj = vertices[j]!;
    const intersects =
      vi.z > pt.z !== vj.z > pt.z &&
      pt.x < ((vj.x - vi.x) * (pt.z - vi.z)) / (vj.z - vi.z + 1e-12) + vi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function projectOntoRiverSpline(pt: Vec2XZ, points: RiverSplinePoint[]) {
  let bestDistSq = Number.POSITIVE_INFINITY;
  let result = {
    inside: false,
    sMeters: 0,
    tNormalized: 0,
    flowDirXZ: { x: 1, z: 0 },
    flowSpeedMps: 0,
  };
  let cumulativeS = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLenSq = dx * dx + dz * dz;
    const segLen = Math.sqrt(segLenSq);
    if (segLen < 1e-6) continue;
    const u = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / segLenSq));
    const offX = pt.x - (a.x + dx * u);
    const offZ = pt.z - (a.z + dz * u);
    const distSq = offX * offX + offZ * offZ;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      const halfWidth = (a.widthMeters + (b.widthMeters - a.widthMeters) * u) * 0.5;
      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const signedCross = offX * -dirZ + offZ * dirX;
      result = {
        inside: Math.sqrt(distSq) <= halfWidth,
        sMeters: cumulativeS + segLen * u,
        tNormalized: Math.max(-1, Math.min(1, halfWidth > 1e-6 ? signedCross / halfWidth : 0)),
        flowDirXZ: { x: dirX, z: dirZ },
        flowSpeedMps: a.flowSpeedMps + (b.flowSpeedMps - a.flowSpeedMps) * u,
      };
    }
    cumulativeS += segLen;
  }
  return result;
}

function boundaryAreaRank(boundary: WaterBoundary): number {
  switch (boundary.kind) {
    case "global":
      return Number.POSITIVE_INFINITY;
    case "box":
      return (boundary.maxX - boundary.minX) * (boundary.maxZ - boundary.minZ);
    case "circle":
      return Math.PI * boundary.radiusMeters * boundary.radiusMeters;
    case "polygon": {
      let area2 = 0;
      for (let i = 0; i < boundary.points.length; i++) {
        const a = boundary.points[i]!;
        const b = boundary.points[(i + 1) % boundary.points.length]!;
        area2 += a.x * b.z - b.x * a.z;
      }
      return Math.abs(area2) * 0.5;
    }
    case "river-spline": {
      let area = 0;
      for (let i = 0; i < boundary.points.length - 1; i++) {
        const a = boundary.points[i]!;
        const b = boundary.points[i + 1]!;
        area += Math.hypot(b.x - a.x, b.z - a.z) * ((a.widthMeters + b.widthMeters) * 0.5);
      }
      return area;
    }
  }
}

export function isPointInsideBoundary(worldXZ: Vec2XZ, boundary: WaterBoundary): boolean {
  switch (boundary.kind) {
    case "global":
      return true;
    case "box":
      return (
        worldXZ.x >= boundary.minX &&
        worldXZ.x <= boundary.maxX &&
        worldXZ.z >= boundary.minZ &&
        worldXZ.z <= boundary.maxZ
      );
    case "circle": {
      const dx = worldXZ.x - boundary.center.x;
      const dz = worldXZ.z - boundary.center.z;
      return dx * dx + dz * dz <= boundary.radiusMeters * boundary.radiusMeters;
    }
    case "polygon":
      return pointInPolygonXZ(worldXZ, boundary.points);
    case "river-spline":
      return projectOntoRiverSpline(worldXZ, boundary.points).inside;
  }
}

export class WaterQueryEngine implements IWaterQuery {
  private readonly bodies: WaterBodyDefinition[] = [];
  private readonly bodyMap = new Map<WaterBodyId, WaterBodyDefinition>();
  private readonly getTerrainHeight: TerrainHeightProvider;

  constructor(
    definitions: readonly WaterBodyDefinition[] = [],
    getTerrainHeight: TerrainHeightProvider = () => -10,
  ) {
    this.getTerrainHeight = getTerrainHeight;
    for (const def of definitions) {
      this.registerBody(def);
    }
  }

  registerBody(def: WaterBodyDefinition): void {
    const check = validateWaterBodyDefinition(def);
    if (!check.valid) {
      throw new Error(`Invalid WaterBodyDefinition "${def.id}"`);
    }
    if (this.bodyMap.has(def.id)) {
      const idx = this.bodies.findIndex((b) => b.id === def.id);
      if (idx >= 0) this.bodies[idx] = def;
    } else {
      this.bodies.push(def);
    }
    this.bodyMap.set(def.id, def);
  }

  resolveBodyAt(worldXZ: Vec2XZ): WaterBodyDefinition | null {
    let winner: WaterBodyDefinition | null = null;
    let winnerArea = Number.POSITIVE_INFINITY;
    for (const body of this.bodies) {
      if (!isPointInsideBoundary(worldXZ, body.boundary)) continue;
      if (!winner) {
        winner = body;
        winnerArea = boundaryAreaRank(body.boundary);
        continue;
      }
      if (body.priority !== winner.priority) {
        if (body.priority > winner.priority) {
          winner = body;
          winnerArea = boundaryAreaRank(body.boundary);
        }
        continue;
      }
      const area = boundaryAreaRank(body.boundary);
      if (area !== winnerArea) {
        if (area < winnerArea) {
          winner = body;
          winnerArea = area;
        }
        continue;
      }
      if (body.id < winner.id) {
        winner = body;
        winnerArea = area;
      }
    }
    return winner;
  }

  sampleSurface(bodyId: WaterBodyId, worldXZ: Vec2XZ, simulationTimeSeconds: number): WaterSurfaceSample {
    const body = this.bodyMap.get(bodyId);
    if (!body) {
      return {
        heightMeters: 0,
        normalWorld: { x: 0, y: 1, z: 0 },
        velocityWorld: { x: 0, y: 0, z: 0 },
        foamPotential: 0,
        valid: false,
      };
    }

    const terrainY = this.getTerrainHeight(worldXZ.x, worldXZ.z);
    const baseDepth = Math.max(0, body.surface.levelY - terrainY);
    const attenDepth = body.surface.shallowAttenuationDepthMeters;
    const shallowFactor = attenDepth > 1e-4 ? Math.max(0.12, Math.min(1, baseDepth / attenDepth)) : 1;

    const ampScale = body.surface.waveHeightScale * shallowFactor;
    const speedScale = body.surface.waveSpeedScale;
    const seedPhase = (body.surface.waveSeed % 1024) * 0.0173;

    let dispY = 0;
    let dHdX = 0;
    let dHdZ = 0;
    let crestSum = 0;

    for (let i = 0; i < body.surface.waves.length; i++) {
      const w = body.surface.waves[i]!;
      const len = Math.hypot(w.direction.x, w.direction.z) || 1;
      const dx = w.direction.x / len;
      const dz = w.direction.z / len;
      const k = (2 * Math.PI) / Math.max(0.25, w.wavelengthMeters);
      const omega = Math.sqrt(9.81 * k) * w.speed * speedScale;
      const phase = k * (dx * worldXZ.x + dz * worldXZ.z) - omega * simulationTimeSeconds + seedPhase * (i + 1);
      const amp = w.amplitudeMeters * ampScale;

      const sinP = Math.sin(phase);
      const cosP = Math.cos(phase);
      dispY += amp * sinP;
      dHdX += amp * k * dx * cosP;
      dHdZ += amp * k * dz * cosP;
      crestSum += Math.max(0, sinP) * w.steepness;
    }

    const nLen = Math.hypot(-dHdX, 1, -dHdZ) || 1;
    let flowX = body.physics.baseFlowVelocity.x;
    let flowZ = body.physics.baseFlowVelocity.z;
    let riverCoords: { sMeters: number; tNormalized: number } | undefined;

    if (body.boundary.kind === "river-spline") {
      const proj = projectOntoRiverSpline(worldXZ, body.boundary.points);
      const bankFactor = 1 - 0.35 * proj.tNormalized * proj.tNormalized;
      flowX = proj.flowDirXZ.x * proj.flowSpeedMps * bankFactor;
      flowZ = proj.flowDirXZ.z * proj.flowSpeedMps * bankFactor;
      riverCoords = { sMeters: proj.sMeters, tNormalized: proj.tNormalized };
    }

    const shoreFoam = baseDepth < 1.2 ? (1 - baseDepth / 1.2) * body.render.coastalFoam : 0;
    return {
      heightMeters: body.surface.levelY + dispY,
      normalWorld: { x: -dHdX / nLen, y: 1 / nLen, z: -dHdZ / nLen },
      velocityWorld: { x: flowX, y: 0, z: flowZ },
      foamPotential: Math.max(0, Math.min(1, crestSum * 0.65 + shoreFoam)),
      riverCoords,
      valid: true,
    };
  }

  sample(worldPosition: SceneVector3, simulationTimeSeconds: number): WaterQueryResult {
    const body = this.resolveBodyAt({ x: worldPosition.x, z: worldPosition.z });
    if (!body) {
      return {
        insideWater: false,
        bodyId: null,
        bodyType: null,
        surfaceHeightMeters: 0,
        waterDepthMeters: 0,
        surfaceNormalWorld: { x: 0, y: 1, z: 0 },
        flowVelocityWorld: { x: 0, y: 0, z: 0 },
        densityKgPerM3: 0,
        foamPotential: 0,
      };
    }
    const surface = this.sampleSurface(body.id, { x: worldPosition.x, z: worldPosition.z }, simulationTimeSeconds);
    const terrainY = this.getTerrainHeight(worldPosition.x, worldPosition.z);
    const waterDepthMeters = Math.max(0, surface.heightMeters - terrainY);
    return {
      insideWater: waterDepthMeters > 0 && worldPosition.y <= surface.heightMeters,
      bodyId: body.id,
      bodyType: body.type,
      surfaceHeightMeters: surface.heightMeters,
      waterDepthMeters,
      surfaceNormalWorld: surface.normalWorld,
      flowVelocityWorld: surface.velocityWorld,
      densityKgPerM3: body.physics.densityKgPerM3,
      foamPotential: surface.foamPotential,
    };
  }
}

/**
 * Water Terrain Bridge (ADR-W3): connects M1 WaterQueryEngine directly to terrainEngine heightfields.
 */
export function createTerrainWaterQueryEngine(
  heights: Float32Array,
  definitions: readonly WaterBodyDefinition[],
  resolution = TERRAIN_RESOLUTION,
  size = TERRAIN_SIZE,
): WaterQueryEngine {
  return new WaterQueryEngine(definitions, (x, z) =>
    sampleTerrainHeight(heights, resolution, size, x, z),
  );
}
