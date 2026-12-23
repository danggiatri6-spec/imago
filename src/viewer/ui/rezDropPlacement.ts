/** Deterministic Rez placement shared by click-to-place and drag-and-drop. */

export interface WorldPoint3 {
  x: number;
  y: number;
  z: number;
}

export const REZ_WORLD_LIMIT = 44;
export const REZ_FRONT_DISTANCE = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Snap click-placement to a fine 0.25m grid so repeated Rez is predictable. */
export function snapRezCoordinate(value: number): number {
  return Math.round(value * 4) / 4;
}

/**
 * Resolve where an object should be rezzed.
 * - Drag-and-drop uses the exact raycast hit point chosen by the creator.
 * - Click-to-place uses a fixed point in front of the avatar (camera/avatar yaw),
 *   never an index-dependent rotating offset.
 */
export function resolveRezPlacement(
  avatar: { x: number; z: number },
  yaw: number,
  sampleGroundHeight: (x: number, z: number) => number,
  dropPos?: WorldPoint3,
  frontDistance = REZ_FRONT_DISTANCE,
): WorldPoint3 {
  let rx: number;
  let rz: number;
  if (dropPos && Number.isFinite(dropPos.x) && Number.isFinite(dropPos.z)) {
    rx = Number(clamp(dropPos.x, -REZ_WORLD_LIMIT, REZ_WORLD_LIMIT).toFixed(2));
    rz = Number(clamp(dropPos.z, -REZ_WORLD_LIMIT, REZ_WORLD_LIMIT).toFixed(2));
    return { x: rx, y: Number(Math.max(-0.4, dropPos.y).toFixed(2)), z: rz };
  }
  rx = snapRezCoordinate(
    clamp(avatar.x + Math.sin(yaw) * frontDistance, -REZ_WORLD_LIMIT, REZ_WORLD_LIMIT),
  );
  rz = snapRezCoordinate(
    clamp(avatar.z - Math.cos(yaw) * frontDistance, -REZ_WORLD_LIMIT, REZ_WORLD_LIMIT),
  );
  return {
    x: rx,
    y: Number(Math.max(-0.4, sampleGroundHeight(rx, rz)).toFixed(2)),
    z: rz,
  };
}
