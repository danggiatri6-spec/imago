/**
 * Second Life-compatible terrain RAW heightmap helpers.
 *
 * RAW payload: 256x256 unsigned 16-bit samples, little-endian, row-major.
 * Samples are normalized across the SL terrain altitude range [-64m, 191m].
 */
export const SL_RAW_TERRAIN_RESOLUTION = 256;
export const SL_RAW_TERRAIN_MIN_HEIGHT = -64;
export const SL_RAW_TERRAIN_MAX_HEIGHT = 191;

function sampleBilinear(data: ArrayLike<number>, resolution: number, x: number, y: number): number {
  const px = Math.max(0, Math.min(resolution - 1, x));
  const py = Math.max(0, Math.min(resolution - 1, y));
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(resolution - 1, x0 + 1);
  const y1 = Math.min(resolution - 1, y0 + 1);
  const tx = px - x0;
  const ty = py - y0;
  const a = data[y0 * resolution + x0] ?? 0;
  const b = data[y0 * resolution + x1] ?? a;
  const c = data[y1 * resolution + x0] ?? a;
  const d = data[y1 * resolution + x1] ?? a;
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

export function encodeSlRawHeightmap(
  heights: ArrayLike<number>,
  sourceResolution: number,
  outputResolution = SL_RAW_TERRAIN_RESOLUTION,
): ArrayBuffer {
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2 || heights.length !== sourceResolution * sourceResolution) {
    throw new Error("Invalid source heightmap dimensions.");
  }
  if (!Number.isInteger(outputResolution) || outputResolution < 2) {
    throw new Error("Invalid RAW output resolution.");
  }
  const buffer = new ArrayBuffer(outputResolution * outputResolution * 2);
  const view = new DataView(buffer);
  const range = SL_RAW_TERRAIN_MAX_HEIGHT - SL_RAW_TERRAIN_MIN_HEIGHT;
  for (let y = 0; y < outputResolution; y++) {
    const sy = (y / (outputResolution - 1)) * (sourceResolution - 1);
    for (let x = 0; x < outputResolution; x++) {
      const sx = (x / (outputResolution - 1)) * (sourceResolution - 1);
      const height = sampleBilinear(heights, sourceResolution, sx, sy);
      const normalized = Math.max(0, Math.min(1, (height - SL_RAW_TERRAIN_MIN_HEIGHT) / range));
      view.setUint16((y * outputResolution + x) * 2, Math.round(normalized * 65535), true);
    }
  }
  return buffer;
}

export function decodeSlRawHeightmap(
  buffer: ArrayBuffer,
  targetResolution: number,
  inputResolution = SL_RAW_TERRAIN_RESOLUTION,
): Float32Array {
  if (!Number.isInteger(targetResolution) || targetResolution < 2 ||
      !Number.isInteger(inputResolution) || inputResolution < 2 ||
      buffer.byteLength !== inputResolution * inputResolution * 2) {
    throw new Error(`Invalid SL RAW file. Expected ${inputResolution}x${inputResolution} 16-bit little-endian data.`);
  }
  const view = new DataView(buffer);
  const source = new Float32Array(inputResolution * inputResolution);
  const range = SL_RAW_TERRAIN_MAX_HEIGHT - SL_RAW_TERRAIN_MIN_HEIGHT;
  for (let i = 0; i < source.length; i++) {
    source[i] = SL_RAW_TERRAIN_MIN_HEIGHT + (view.getUint16(i * 2, true) / 65535) * range;
  }
  const output = new Float32Array(targetResolution * targetResolution);
  for (let y = 0; y < targetResolution; y++) {
    const sy = (y / (targetResolution - 1)) * (inputResolution - 1);
    for (let x = 0; x < targetResolution; x++) {
      const sx = (x / (targetResolution - 1)) * (inputResolution - 1);
      output[y * targetResolution + x] = sampleBilinear(source, inputResolution, sx, sy);
    }
  }
  return output;
}
