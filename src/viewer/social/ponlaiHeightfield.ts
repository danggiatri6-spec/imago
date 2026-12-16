/**
 * Shared analytical heightfield for the Ponlai Sea-Cliff Island Sim.
 * Sculpted to match the elongated flat-topped rocky sea-cliff island surrounded by
 * shallow turquoise rocky reef shelves and deep cobalt open ocean.
 *
 * Used identically by:
 *  - High-resolution 320x320 sculpted sea-cliff island terrain mesh
 *  - Ocean shader depth / caustics / shoreline foam DataTexture
 *  - Avatar walking & grounding (`sampleGroundHeight`)
 *  - Dense multi-tier bamboo forest, meadow grass, and submerged reef boulders
 */

function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff;
}

function smoothNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, octaves = 5): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise2D(x * freq, z * freq);
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx;
    z = nz;
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export const PONLAI_WATER_LEVEL_Y = 0.0;
export const PONLAI_TERRAIN_EXTENT = 220; // [-110, 110] meters

/**
 * Signed distance field (approximate) to the elongated Ponlai sea-cliff plateau.
 * Negative = inside grassy plateau, Positive = outside in the sea.
 */
export function samplePonlaiIslandSdf(x: number, z: number): number {
  // Slight diagonal orientation matching the reference island silhouette
  const cosA = 0.96;
  const sinA = 0.28;
  const lx = x * cosA + z * sinA;
  const lz = -x * sinA + z * cosA;

  // Elongated capsule-like backbone (half-length ~26m, width ~14m)
  const clampedX = Math.max(-24, Math.min(24, lx));
  const dx = lx - clampedX;
  const dz = lz;
  const baseDist = Math.hypot(dx, dz);

  // Organic indented sea-cliff coves & promontories
  const coveNoise =
    (fbm2D(lx * 0.075 + 5.2, lz * 0.075 - 3.1, 4) - 0.5) * 11.5 +
    Math.sin(lx * 0.19 + 0.8) * 2.1 +
    Math.cos(lx * 0.34 - 1.2) * 1.1;

  // Taper the eastern tip slightly narrower like a rocky headland
  const widthAlongX = 14.5 - smoothstep(10, 32, lx) * 4.2 + smoothstep(-28, -8, lx) * 1.6;
  return baseDist - (widthAlongX + coveNoise);
}

/**
 * High-detail Ponlai sea-cliff island elevation in meters:
 * - Grassy plateau: +3.3m to +4.6m (gentle rolling clearing & bamboo mound)
 * - Sheer stratified limestone sea cliffs: sharp drop from +3.2m to -0.6m
 * - Shallow turquoise rocky reef shelf: -0.7m to -2.8m (plus a detached western shoal)
 * - Deep cobalt open ocean floor: -11.5m
 */
export function samplePonlaiIslandHeight(x: number, z: number): number {
  const sdf = samplePonlaiIslandSdf(x, z);

  // Sharp, dramatic sea-cliff dropoff (narrow transition ~2.6m for steep rock cliffs)
  const cliffEdgeNoise = (fbm2D(x * 0.22 + 1.4, z * 0.22 + 8.6, 3) - 0.5) * 1.1;
  const plateauMask = 1.0 - smoothstep(-1.4, 1.35, sdf + cliffEdgeNoise);

  // Gentle natural undulation on top of the grassy plateau (+3.3m to +4.5m)
  const plateauUndulation =
    (fbm2D(x * 0.055 + 11.3, z * 0.055 - 4.7, 4) - 0.5) * 1.35 +
    (fbm2D(x * 0.18 - 2.1, z * 0.18 + 6.4, 3) - 0.5) * 0.24;
  // Slightly higher gentle swell in the central-north bamboo forest
  const bambooRise = Math.exp(-((x + 2) * (x + 2) + (z + 6) * (z + 6)) / 420.0) * 1.05;
  const plateauY = 3.55 + bambooRise + plateauUndulation;

  // Shallow turquoise underwater rocky shelf wrapping the south/west/east coast
  const shelfNoise = (fbm2D(x * 0.05 - 7.1, z * 0.05 + 3.9, 4) - 0.5) * 12.0;
  // Wider turquoise reef shelf on the south & west sides (just like the reference screenshot)
  const southWestBias = smoothstep(-12, 18, z) * 10.0 + smoothstep(10, -25, x) * 8.0;
  const shelfMask = 1.0 - smoothstep(2.0, 22.0 + southWestBias + shelfNoise, sdf);

  // Detached submerged reef shoal to the west (left side of the reference screenshot)
  const westShoalDist = Math.hypot((x + 42) * 1.35, (z - 4) * 0.72);
  const westShoalMask = 1.0 - smoothstep(4.5, 11.5 + shelfNoise * 0.35, westShoalDist);

  const reefBump = (fbm2D(x * 0.16 + 2.3, z * 0.16 - 5.1, 4) - 0.5) * 1.1;
  const combinedShelf = Math.max(shelfMask, westShoalMask * 0.92);
  const seabedY = -11.5 + combinedShelf * (9.7 + reefBump);

  // Blend plateau sharply down the sheer cliff wall into the shallow turquoise shelf
  return seabedY * (1.0 - plateauMask) + plateauY * plateauMask;
}
