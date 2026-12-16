/**
 * Second Life (SL) <-> InRealm 1:1 Metric Scale & Coordinate Standard.
 *
 * Both Second Life / OpenSim and InRealm (Three.js / glTF) use 1 unit = 1 meter.
 * The differences are:
 *  - Axis: SL is Right-Handed Z-Up (+X East, +Y North, +Z Up);
 *          InRealm is Right-Handed Y-Up (+X East, +Y Up, -Z North).
 *  - Origin: SL region coordinates span [0, regionSize] from SW corner with water at Z = 20m;
 *            InRealm centers the region at (0, 0) spanning [-regionSize/2, +regionSize/2] with water at Y = 0m.
 *  - Perceptual Baseline: SL avatars average ~1.95m tall, walk at 3.2 m/s, run at 5.13 m/s,
 *    and use a 60-degree vertical FOV third-person camera.
 */

export const SL_METERS_PER_UNIT = 1.0;
export const SL_STANDARD_REGION_SIZE = 256;
export const SL_PARCEL_GRID_METERS = 4;
export const SL_WATER_LEVEL_Z = 20;
export const SL_MAX_PRIM_SIZE = 64;

export const SL_AVATAR_HEIGHT_METERS = 1.95;
export const SL_EYE_HEIGHT_METERS = 1.78;
export const SL_WALK_SPEED = 3.2;
export const SL_RUN_SPEED = 5.13;
export const SL_SPRINT_MULTIPLIER = SL_RUN_SPEED / SL_WALK_SPEED;
export const SL_FLY_SPEED = 14.0;

export const SL_CAMERA_FOV = 60;
export const SL_CAMERA_FOLLOW_DISTANCE = 4.0;
export const SL_CAMERA_HEIGHT_OFFSET = 0.5;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Convert Second Life Z-Up region coordinates [0..regionSize] (water at Z=waterLevelZ)
 * into InRealm Y-Up centered world coordinates [-regionSize/2..+regionSize/2] (water at Y=0).
 */
export function slToInRealmPos(
  sl: Vec3,
  regionSize = SL_STANDARD_REGION_SIZE,
  waterLevelZ = SL_WATER_LEVEL_Z,
): Vec3 {
  const half = regionSize * 0.5;
  return {
    x: sl.x - half,
    y: sl.z - waterLevelZ,
    z: -(sl.y - half),
  };
}

/**
 * Convert InRealm Y-Up centered world coordinates into Second Life Z-Up region coordinates.
 */
export function inRealmToSlPos(
  ir: Vec3,
  regionSize = SL_STANDARD_REGION_SIZE,
  waterLevelZ = SL_WATER_LEVEL_Z,
): Vec3 {
  const half = regionSize * 0.5;
  return {
    x: ir.x + half,
    y: half - ir.z,
    z: ir.y + waterLevelZ,
  };
}

/**
 * Convert a Second Life Z-Up object scale [sx, sy, sz] (in meters)
 * to an InRealm Y-Up scale [sx, sz, sy] with strict 1:1 metric fidelity.
 */
export function slScaleToInRealmScale(scale: [number, number, number]): [number, number, number] {
  return [
    Math.max(0.01, Math.min(SL_MAX_PRIM_SIZE, scale[0] * SL_METERS_PER_UNIT)),
    Math.max(0.01, Math.min(SL_MAX_PRIM_SIZE, scale[2] * SL_METERS_PER_UNIT)),
    Math.max(0.01, Math.min(SL_MAX_PRIM_SIZE, scale[1] * SL_METERS_PER_UNIT)),
  ];
}

/** Snap any length/coordinate in meters to Second Life's 4m parcel grid. */
export function snapToSlParcelGrid(meters: number): number {
  return Math.round(meters / SL_PARCEL_GRID_METERS) * SL_PARCEL_GRID_METERS;
}

/** Format an InRealm position as a standard Second Life HUD coordinate string (X, Y, Z). */
export function formatSlHudCoords(
  ir: Vec3,
  regionSize = SL_STANDARD_REGION_SIZE,
  waterLevelZ = SL_WATER_LEVEL_Z,
): string {
  const sl = inRealmToSlPos(ir, regionSize, waterLevelZ);
  return `${Math.round(sl.x)}, ${Math.round(sl.y)}, ${Math.round(sl.z)}m`;
}
