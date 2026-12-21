/**
 * OpenSim-compatible raw float32 terrain heightmap helpers.
 * .r32/.f32 files are square, row-major, little-endian IEEE-754 float32 samples.
 */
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

function inferSquareResolution(byteLength: number, bytesPerSample: number): number {
  if (!Number.isSafeInteger(byteLength) || byteLength <= 0 || byteLength % bytesPerSample !== 0) {
    throw new Error("地形文件大小无效，必须是正方形高度图数据。");
  }
  const sampleCount = byteLength / bytesPerSample;
  const resolution = Math.sqrt(sampleCount);
  if (!Number.isInteger(resolution) || resolution < 2 || resolution > 4096) {
    throw new Error("地形文件尺寸无效；支持 2×2 至 4096×4096 正方形高度图。");
  }
  return resolution;
}

function resample(source: Float32Array, sourceResolution: number, targetResolution: number): Float32Array {
  if (!Number.isInteger(targetResolution) || targetResolution < 2) {
    throw new Error("目标地形分辨率无效。");
  }
  const output = new Float32Array(targetResolution * targetResolution);
  for (let y = 0; y < targetResolution; y++) {
    const sy = (y / (targetResolution - 1)) * (sourceResolution - 1);
    for (let x = 0; x < targetResolution; x++) {
      const sx = (x / (targetResolution - 1)) * (sourceResolution - 1);
      output[y * targetResolution + x] = sampleBilinear(source, sourceResolution, sx, sy);
    }
  }
  return output;
}

export function decodeOpenSimFloatHeightmap(
  buffer: ArrayBuffer,
  targetResolution: number,
  inputResolution?: number,
): Float32Array {
  const resolution = inputResolution ?? inferSquareResolution(buffer.byteLength, 4);
  if (!Number.isInteger(resolution) || resolution < 2 || resolution > 4096 ||
      buffer.byteLength !== resolution * resolution * 4) {
    throw new Error("无效的 .r32/.f32 文件；必须是正方形 little-endian float32 高度图。");
  }
  const view = new DataView(buffer);
  const source = new Float32Array(resolution * resolution);
  for (let i = 0; i < source.length; i++) {
    const height = view.getFloat32(i * 4, true);
    if (!Number.isFinite(height) || height < -4000 || height > 4000) {
      throw new Error(`地形高度样本 ${i} 超出有效范围（-4000m 至 4000m）。`);
    }
    source[i] = height;
  }
  return resample(source, resolution, targetResolution);
}

export function encodeOpenSimFloatHeightmap(
  heights: ArrayLike<number>,
  sourceResolution: number,
  outputResolution = 256,
): ArrayBuffer {
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2 ||
      heights.length !== sourceResolution * sourceResolution ||
      !Number.isInteger(outputResolution) || outputResolution < 2 || outputResolution > 4096) {
    throw new Error("无效的高度图尺寸。");
  }
  const buffer = new ArrayBuffer(outputResolution * outputResolution * 4);
  const view = new DataView(buffer);
  for (let y = 0; y < outputResolution; y++) {
    const sy = (y / (outputResolution - 1)) * (sourceResolution - 1);
    for (let x = 0; x < outputResolution; x++) {
      const sx = (x / (outputResolution - 1)) * (sourceResolution - 1);
      const height = sampleBilinear(heights, sourceResolution, sx, sy);
      if (!Number.isFinite(height) || height < -4000 || height > 4000) {
        throw new Error("高度图包含超出 OpenSim 范围的数值。");
      }
      view.setFloat32((y * outputResolution + x) * 4, height, true);
    }
  }
  return buffer;
}

/** Decode grayscale PNG/BMP heightmaps via the browser image decoder. */
export async function decodeImageHeightmap(file: File, targetResolution: number): Promise<Float32Array> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("当前浏览器不支持 PNG/BMP 高度图解码。");
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width < 2 || bitmap.height < 2 || bitmap.width > 4096 || bitmap.height > 4096) {
      throw new Error("PNG/BMP 高度图尺寸必须在 2×2 至 4096×4096 范围内。");
    }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("无法创建高度图解码画布。");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const source = new Float32Array(bitmap.width * bitmap.height);
    for (let i = 0; i < source.length; i++) {
      const offset = i * 4;
      // Standard grayscale luminance, normalized to the SL terrain altitude interval.
      const luminance = (pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722) / 255;
      source[i] = -64 + luminance * 255;
    }
    // Image heightmaps may be rectangular; resample to a square by mapping the full image.
    const output = new Float32Array(targetResolution * targetResolution);
    for (let y = 0; y < targetResolution; y++) {
      const sy = (y / (targetResolution - 1)) * (bitmap.height - 1);
      for (let x = 0; x < targetResolution; x++) {
        const sx = (x / (targetResolution - 1)) * (bitmap.width - 1);
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        const x1 = Math.min(bitmap.width - 1, x0 + 1), y1 = Math.min(bitmap.height - 1, y0 + 1);
        const tx = sx - x0, ty = sy - y0;
        const a = source[y0 * bitmap.width + x0], b = source[y0 * bitmap.width + x1];
        const c = source[y1 * bitmap.width + x0], d = source[y1 * bitmap.width + x1];
        output[y * targetResolution + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
      }
    }
    return output;
  } finally {
    bitmap.close();
  }
}
