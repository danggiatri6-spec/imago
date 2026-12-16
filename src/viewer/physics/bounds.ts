import type { ScenePrimitiveSpec, SceneVector3, WorldBounds } from "../../types";

export const DEFAULT_WORLD_BOUNDS: WorldBounds = {
  minX: -46,
  maxX: 46,
  minZ: -46,
  maxZ: 46,
  floorY: 1.7,
};

const PLAYER_RADIUS = 0.55;

export interface DynamicCollider {
  id: string;
  shape: "obb" | "cylinder";
  x: number;
  z: number;
  /** Half extents for OBB, or radius in halfX for cylinder */
  halfX: number;
  halfZ: number;
  /** Yaw rotation in radians (used for OBB) */
  rotationY?: number;
}

export interface TerrainStepResult {
  x: number;
  y: number;
  z: number;
  blockedBySlope: boolean;
}

export interface WaterMovementModifier {
  speedMultiplier: number;
  floatingY: number | null;
  state: "dry" | "wading" | "swimming";
}

export function clampPlayerPosition(
  position: SceneVector3,
  bounds: WorldBounds = DEFAULT_WORLD_BOUNDS,
): SceneVector3 {
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, position.x)),
    y: bounds.floorY,
    z: Math.min(bounds.maxZ, Math.max(bounds.minZ, position.z)),
  };
}

/**
 * Resolves circle (player) vs rotated OBB (oriented bounding box) or cylinder obstacle.
 */
function resolveSingleDynamicCollider(
  pos: { x: number; z: number },
  col: DynamicCollider,
  playerRadius = PLAYER_RADIUS,
): { x: number; z: number } {
  if (col.shape === "cylinder") {
    const minDist = col.halfX + playerRadius;
    const dx = pos.x - col.x;
    const dz = pos.z - col.z;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) return pos;
    const dist = Math.sqrt(distSq);
    if (dist < 1e-5) {
      return { x: pos.x + minDist, z: pos.z };
    }
    return {
      x: col.x + (dx / dist) * minDist,
      z: col.z + (dz / dist) * minDist,
    };
  }

  // Rotated OBB: transform player center into OBB local frame
  const yaw = col.rotationY ?? 0;
  const cos = Math.cos(-yaw);
  const sin = Math.sin(-yaw);
  const rx = pos.x - col.x;
  const rz = pos.z - col.z;
  const localX = rx * cos - rz * sin;
  const localZ = rx * sin + rz * cos;

  const clampedX = Math.max(-col.halfX, Math.min(col.halfX, localX));
  const clampedZ = Math.max(-col.halfZ, Math.min(col.halfZ, localZ));
  const diffX = localX - clampedX;
  const diffZ = localZ - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= playerRadius * playerRadius) return pos;

  let pushLocalX = localX;
  let pushLocalZ = localZ;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = playerRadius - dist;
    pushLocalX += (diffX / dist) * push;
    pushLocalZ += (diffZ / dist) * push;
  } else {
    // Player center is inside the OBB: push out along minimum penetration axis
    const penX = col.halfX + playerRadius - Math.abs(localX);
    const penZ = col.halfZ + playerRadius - Math.abs(localZ);
    if (penX < penZ) {
      pushLocalX = (localX >= 0 ? 1 : -1) * (col.halfX + playerRadius);
    } else {
      pushLocalZ = (localZ >= 0 ? 1 : -1) * (col.halfZ + playerRadius);
    }
  }

  // Transform back to world frame
  const wCos = Math.cos(yaw);
  const wSin = Math.sin(yaw);
  return {
    x: col.x + (pushLocalX * wCos - pushLocalZ * wSin),
    z: col.z + (pushLocalX * wSin + pushLocalZ * wCos),
  };
}

/**
 * Multi-pass physics collision solver:
 * - World bounds clamping
 * - Static scene primitives (AABB)
 * - Dynamic placed objects & walls (rotated OBB + Cylinder)
 * Runs 2 solver iterations so corner-sliding between adjacent obstacles stays jitter-free.
 */
function resolveStepOnce(
  current: SceneVector3,
  proposed: SceneVector3,
  primitives: ScenePrimitiveSpec[],
  bounds: WorldBounds,
  dynamicColliders: readonly DynamicCollider[],
  playerRadius = PLAYER_RADIUS,
): SceneVector3 {
  let next = clampPlayerPosition(proposed, bounds);

  for (let iter = 0; iter < 2; iter++) {
    for (const spec of primitives) {
      if (spec.type === "plane" || spec.type === "torus") continue;
      const halfX = (spec.scale?.x ?? 1) * 0.5 + playerRadius;
      const halfZ = (spec.scale?.z ?? 1) * 0.5 + playerRadius;

      const dx = next.x - spec.position.x;
      const dz = next.z - spec.position.z;

      if (Math.abs(dx) < halfX && Math.abs(dz) < halfZ) {
        const overlapX = halfX - Math.abs(dx);
        const overlapZ = halfZ - Math.abs(dz);
        if (overlapX < overlapZ) {
          next = {
            ...next,
            x: spec.position.x + (current.x >= spec.position.x ? halfX : -halfX),
          };
        } else {
          next = {
            ...next,
            z: spec.position.z + (current.z >= spec.position.z ? halfZ : -halfZ),
          };
        }
      }
    }

    for (const col of dynamicColliders) {
      const resolved = resolveSingleDynamicCollider(next, col, playerRadius);
      next = { ...next, x: resolved.x, z: resolved.z };
    }
  }

  return clampPlayerPosition(next, bounds);
}

export function resolvePlayerMovement(
  current: SceneVector3,
  proposed: SceneVector3,
  primitives: ScenePrimitiveSpec[],
  bounds: WorldBounds = DEFAULT_WORLD_BOUNDS,
  dynamicColliders: readonly DynamicCollider[] = [],
  playerRadius = PLAYER_RADIUS,
): SceneVector3 {
  const dx = proposed.x - current.x;
  const dz = proposed.z - current.z;
  const dist = Math.hypot(dx, dz);
  if (primitives.length === 0 && dynamicColliders.length === 0) {
    return clampPlayerPosition(proposed, bounds);
  }
  const substeps = Math.max(1, Math.min(20, Math.ceil(dist / 0.12)));
  let cur = current;
  const stepX = dx / substeps;
  const stepZ = dz / substeps;
  let blocked = false;

  for (let s = 0; s < substeps; s++) {
    const t = (s + 1) / substeps;
    const stepTarget: SceneVector3 = blocked
      ? { x: cur.x + stepX, y: cur.y, z: cur.z + stepZ }
      : { x: current.x + dx * t, y: current.y, z: current.z + dz * t };
    const next = resolveStepOnce(cur, stepTarget, primitives, bounds, dynamicColliders, playerRadius);
    if (Math.abs(next.x - stepTarget.x) > 1e-6 || Math.abs(next.z - stepTarget.z) > 1e-6) {
      blocked = true;
    }
    cur = next;
  }
  return cur;
}

/**
 * Validates terrain slope & step-up climbing so avatars smoothly climb stairs/hills
 * up to maxSlopeDeg (default 48°) and reject steep cliff faces.
 */
export function resolveTerrainStep(
  current: SceneVector3,
  proposedXZ: { x: number; z: number },
  sampleGroundHeight: (x: number, z: number) => number,
  maxSlopeDeg = 58,
  maxStepHeight = 0.56,
): TerrainStepResult {
  const curY = sampleGroundHeight(current.x, current.z);
  const nextY = sampleGroundHeight(proposedXZ.x, proposedXZ.z);
  const rise = nextY - curY;
  const horizDist = Math.hypot(proposedXZ.x - current.x, proposedXZ.z - current.z);

  if (rise > maxStepHeight && horizDist > 1e-4) {
    const slopeDeg = (Math.atan2(rise, horizDist) * 180) / Math.PI;
    if (slopeDeg > maxSlopeDeg) {
      return { x: current.x, y: curY, z: current.z, blockedBySlope: true };
    }
  }
  return { x: proposedXZ.x, y: nextY, z: proposedXZ.z, blockedBySlope: false };
}

/**
 * Water physics drag & buoyancy bridge:
 * - Dry (< 0.15m): 1.0x speed
 * - Wading (0.15m..1.05m): progressive hydrodynamic drag (0.68x..0.95x)
 * - Swimming (> 1.05m): gentle buoyancy float at surfaceHeight - 0.95m & 0.62x swim speed
 */
export function computeWaterMovementModifier(
  groundY: number,
  waterSurfaceY: number,
): WaterMovementModifier {
  const depth = waterSurfaceY - groundY;
  if (depth < 0.15) {
    return { speedMultiplier: 1.0, floatingY: null, state: "dry" };
  }
  if (depth <= 1.05) {
    const t = (depth - 0.15) / 0.9;
    return {
      speedMultiplier: Number((0.95 - t * 0.27).toFixed(3)),
      floatingY: null,
      state: "wading",
    };
  }
  return {
    speedMultiplier: 0.62,
    floatingY: waterSurfaceY - 0.95,
    state: "swimming",
  };
}

export function findNearestInteractivePrimitive(
  playerPos: SceneVector3,
  primitives: ScenePrimitiveSpec[],
): ScenePrimitiveSpec | null {
  let nearest: ScenePrimitiveSpec | null = null;
  let nearestDistSq = Number.POSITIVE_INFINITY;

  for (const spec of primitives) {
    if (!spec.interactionPrompt) continue;
    const radius = spec.interactionRadius ?? 3.5;
    const dx = playerPos.x - spec.position.x;
    const dy = playerPos.y - spec.position.y;
    const dz = playerPos.z - spec.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq <= radius * radius && distSq < nearestDistSq) {
      nearest = spec;
      nearestDistSq = distSq;
    }
  }

  return nearest;
}
