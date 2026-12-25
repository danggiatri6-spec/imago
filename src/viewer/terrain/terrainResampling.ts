export function resampleHeightfield(
  source: Float32Array,
  sourceResolution: number,
  targetResolution: number,
): Float32Array {
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2 ||
      !Number.isInteger(targetResolution) || targetResolution < 2 ||
      source.length !== sourceResolution * sourceResolution) {
    throw new Error("高度场尺寸与分辨率不匹配");
  }
  if (sourceResolution === targetResolution) return new Float32Array(source);
  const output = new Float32Array(targetResolution * targetResolution);
  for (let y = 0; y < targetResolution; y++) {
    const sy = y * (sourceResolution - 1) / (targetResolution - 1);
    const y0 = Math.floor(sy), y1 = Math.min(sourceResolution - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < targetResolution; x++) {
      const sx = x * (sourceResolution - 1) / (targetResolution - 1);
      const x0 = Math.floor(sx), x1 = Math.min(sourceResolution - 1, x0 + 1), fx = sx - x0;
      const a = source[y0 * sourceResolution + x0] * (1 - fx) + source[y0 * sourceResolution + x1] * fx;
      const b = source[y1 * sourceResolution + x0] * (1 - fx) + source[y1 * sourceResolution + x1] * fx;
      output[y * targetResolution + x] = a * (1 - fy) + b * fy;
    }
  }
  return output;
}

export function resampleSplatWeights(
  source: Float32Array,
  sourceResolution: number,
  targetResolution: number,
): Float32Array {
  if (!Number.isInteger(sourceResolution) || sourceResolution < 2 ||
      !Number.isInteger(targetResolution) || targetResolution < 2 ||
      source.length !== sourceResolution * sourceResolution * 3) {
    throw new Error("材质权重图尺寸与分辨率不匹配");
  }
  for (let i = 0; i < source.length; i++) {
    if (!Number.isFinite(source[i]) || source[i] < 0) {
      throw new Error(`材质权重样本无效：索引 ${i}`);
    }
  }
  const output = new Float32Array(targetResolution * targetResolution * 3);
  for (let y = 0; y < targetResolution; y++) {
    const sy = y * (sourceResolution - 1) / (targetResolution - 1);
    const y0 = Math.floor(sy), y1 = Math.min(sourceResolution - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < targetResolution; x++) {
      const sx = x * (sourceResolution - 1) / (targetResolution - 1);
      const x0 = Math.floor(sx), x1 = Math.min(sourceResolution - 1, x0 + 1), fx = sx - x0;
      const target = (y * targetResolution + x) * 3;
      for (let channel = 0; channel < 3; channel++) {
        const a0 = source[(y0 * sourceResolution + x0) * 3 + channel];
        const a1 = source[(y0 * sourceResolution + x1) * 3 + channel];
        const b0 = source[(y1 * sourceResolution + x0) * 3 + channel];
        const b1 = source[(y1 * sourceResolution + x1) * 3 + channel];
        const a = a0 * (1 - fx) + a1 * fx;
        const b = b0 * (1 - fx) + b1 * fx;
        output[target + channel] = a * (1 - fy) + b * fy;
      }
      const total = output[target] + output[target + 1] + output[target + 2];
      if (total <= 1e-8) {
        output[target] = 0;
        output[target + 1] = 1;
        output[target + 2] = 0;
      } else {
        output[target] /= total;
        output[target + 1] /= total;
        output[target + 2] /= total;
      }
    }
  }
  return output;
}
