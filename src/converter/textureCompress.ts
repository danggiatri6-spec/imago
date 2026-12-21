/**
 * Texture downscaling & WebP compression utilities running off-main-thread via
 * createImageBitmap + OffscreenCanvas.
 * - Any texture whose max(width, height) > maxDimension (default 1024) is scaled proportionally
 * - Encodes to image/webp (quality 0.8), falling back cleanly to image/png if WebP encoding is unsupported
 */

export interface TextureCompressOptions {
  maxDimension?: number;
  quality?: number;
  mimeType?: "image/webp" | "image/jpeg" | "image/png";
}

export interface CompressedTextureResult {
  buffer: ArrayBuffer;
  mimeType: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = 1024,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height };
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Compress an encoded image buffer (PNG/JPG/WebP/BMP) using createImageBitmap + OffscreenCanvas.
 */
export async function compressImageBuffer(
  inputBuffer: ArrayBuffer,
  sourceMime = "image/png",
  options: TextureCompressOptions = {},
): Promise<CompressedTextureResult> {
  const maxDimension = options.maxDimension ?? 1024;
  const quality = options.quality ?? 0.8;
  const targetMime = options.mimeType ?? "image/webp";

  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    return {
      buffer: inputBuffer,
      mimeType: sourceMime,
      width: 0,
      height: 0,
      originalWidth: 0,
      originalHeight: 0,
    };
  }

  const blob = new Blob([inputBuffer], { type: sourceMime });
  const bitmap = await createImageBitmap(blob);
  try {
    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;
    const { width, height } = computeTargetDimensions(originalWidth, originalHeight, maxDimension);

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        buffer: inputBuffer,
        mimeType: sourceMime,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
      };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    let outBlob: Blob;
    let outMime = targetMime;
    try {
      outBlob = await canvas.convertToBlob({ type: targetMime, quality });
      if (!outBlob || outBlob.size === 0) {
        outMime = "image/png";
        outBlob = await canvas.convertToBlob({ type: "image/png" });
      }
    } catch {
      outMime = "image/png";
      outBlob = await canvas.convertToBlob({ type: "image/png" });
    }

    const outBuffer = await outBlob.arrayBuffer();
    return {
      buffer: outBuffer,
      mimeType: outBlob.type || outMime,
      width,
      height,
      originalWidth,
      originalHeight,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Compress raw RGBA pixel data (e.g. decoded from TGALoader) into an OffscreenCanvas WebP image.
 */
export async function compressRgbaDataToWebp(
  rgba: Uint8Array | Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  options: TextureCompressOptions = {},
): Promise<CompressedTextureResult | null> {
  if (typeof OffscreenCanvas === "undefined" || srcWidth <= 0 || srcHeight <= 0) {
    return null;
  }
  const maxDimension = options.maxDimension ?? 1024;
  const quality = options.quality ?? 0.8;
  const targetMime = options.mimeType ?? "image/webp";

  const srcCanvas = new OffscreenCanvas(srcWidth, srcHeight);
  const srcCtx = srcCanvas.getContext("2d");
  if (!srcCtx) return null;

  const clamped = new Uint8ClampedArray(rgba.byteLength);
  clamped.set(rgba);
  const imageData = new ImageData(clamped, srcWidth, srcHeight);
  srcCtx.putImageData(imageData, 0, 0);

  const { width, height } = computeTargetDimensions(srcWidth, srcHeight, maxDimension);
  let targetCanvas = srcCanvas;
  if (width !== srcWidth || height !== srcHeight) {
    targetCanvas = new OffscreenCanvas(width, height);
    const dstCtx = targetCanvas.getContext("2d");
    if (dstCtx) {
      dstCtx.drawImage(srcCanvas, 0, 0, width, height);
    }
  }

  let outBlob: Blob;
  let outMime = targetMime;
  try {
    outBlob = await targetCanvas.convertToBlob({ type: targetMime, quality });
  } catch {
    outMime = "image/png";
    outBlob = await targetCanvas.convertToBlob({ type: "image/png" });
  }
  const outBuffer = await outBlob.arrayBuffer();
  return {
    buffer: outBuffer,
    mimeType: outBlob.type || outMime,
    width,
    height,
    originalWidth: srcWidth,
    originalHeight: srcHeight,
  };
}
