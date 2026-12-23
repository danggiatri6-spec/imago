import * as THREE from "three";

function smoothstep(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uz);
}

/** Tidewater island height query used by both the rendered terrain and avatar grounding. */
export function sampleTidewaterIslandHeight(x: number, z: number): number {
  const nx = x / 174;
  const nz = (z + 132) / 132;
  const radial = Math.sqrt(nx * nx + nz * nz);
  const coastNoise = (noise(x * 0.018, z * 0.018) - 0.5) * 0.09
    + (noise(x * 0.055 + 19, z * 0.055 - 7) - 0.5) * 0.035;
  const land = 1 - smoothstep(0.91 + coastNoise, 1.045 + coastNoise, radial);
  if (land <= 0.001) return -3.5;
  const inland = smoothstep(0.08, 0.88, 1 - radial);
  const foothills = 4 + inland * 15;
  const ridgeA = Math.exp(-(((x + 22) / 72) ** 2 + ((z + 194) / 63) ** 2)) * 49;
  const ridgeB = Math.exp(-(((x - 94) / 48) ** 2 + ((z + 176) / 54) ** 2)) * 27;
  const relief = (noise(x * 0.035, z * 0.035) - 0.5) * 5
    + (noise(x * 0.11, z * 0.11) - 0.5) * 1.4;
  const beach = smoothstep(0.76, 0.98, radial);
  return THREE.MathUtils.lerp(foothills + ridgeA + ridgeB + relief, 1.1 + relief * 0.18, beach) * land;
}
