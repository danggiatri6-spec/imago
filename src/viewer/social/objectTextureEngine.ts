import * as THREE from "three";

/**
 * Second Life 4-Layer glTF 2.0 PBR Material Standard:
 *  1. Base Color  (sRGB RGB/RGBA, albedo + baseColorFactor)
 *  2. Normal      (Linear Tangent-Space RGB, normalScale)
 *  3. ORM         (Linear Channel-Packed: R = Occlusion, G = Roughness, B = Metallic)
 *  4. Emissive    (sRGB RGB, emissiveColor * emissiveIntensity)
 * Plus KHR_texture_transform UV Repeat & Rotation shared across all 4 slots.
 */

export type BaseTextureLayerId =
  | "solid"
  | "wood"
  | "marble"
  | "checker"
  | "fabric"
  | "brushed-metal"
  | "star-gradient";

export type EmissivePatternId =
  | "none"
  | "full"
  | "cyber-grid"
  | "sakura-glow"
  | "star-runes"
  | "edge-trim";

export interface ObjectMaterialLayers {
  /** Slot 1: Base Color procedural pattern (when no customBaseDataUrl is uploaded) */
  baseLayer: BaseTextureLayerId;
  /** Optional per-object or per-face base color factor. */
  baseColorHex?: string;
  /** Slot 1: Direct uploaded glTF Base Color PNG/JPG/WebP (sRGB) */
  customBaseDataUrl?: string;
  /** Slot 1: Opacity (0.15..1.0) */
  opacity: number;

  /** Slot 2: Direct uploaded glTF Tangent-Space Normal Map PNG (Linear) */
  customNormalDataUrl?: string;
  /** Slot 2: Normal relief intensity (0..2.0) */
  normalScale: number;

  /** Slot 3: Direct uploaded glTF Channel-Packed ORM Map PNG (R=AO, G=Roughness, B=Metallic) */
  customOrmDataUrl?: string;
  /** Slot 3 (R): Ambient Occlusion intensity (0..1.0) */
  aoIntensity: number;
  /** Slot 3 (G): Roughness factor (0.05..1.0) */
  roughness: number;
  /** Slot 3 (B): Metallic factor (0.0..1.0) */
  metalness: number;

  /** Persisted baked lightmap PNG data URL (linear light data, sampled with uv2). */
  bakedLightmapDataUrl?: string;
  /** Multiplier applied to the baked lightmap. */
  bakedLightmapIntensity?: number;

  /** Slot 4: Procedural Emissive mask pattern (when no customEmissiveDataUrl is uploaded) */
  emissivePattern: EmissivePatternId;
  /** Slot 4: Direct uploaded glTF Emissive Map PNG (sRGB) */
  customEmissiveDataUrl?: string;
  /** Slot 4: Emissive tint color hex */
  emissiveColor: string;
  /** Slot 4: Emissive intensity (0..2.5) */
  emissiveIntensity: number;

  /** KHR_texture_transform: UV tiling repeat (0.5..6.0) */
  repeat: number;
  repeatU?: number;
  repeatV?: number;
  uvOffsetU?: number;
  uvOffsetV?: number;
  mappingType?: "default" | "planar";
  /** Blinn-Phong legacy material track. */
  legacySpecularColor?: string;
  legacyShininess?: number;
  /** KHR_texture_transform: UV rotation in degrees (0..360) */
  uvRotationDeg: number;
}

export const DEFAULT_OBJECT_MATERIAL_LAYERS: ObjectMaterialLayers = {
  baseLayer: "solid",
  opacity: 1.0,
  normalScale: 0.75,
  aoIntensity: 0.65,
  roughness: 0.52,
  metalness: 0.12,
  emissivePattern: "none",
  emissiveColor: "#a78bfa",
  emissiveIntensity: 0.45,
  legacySpecularColor: "#777777",
  legacyShininess: 30,
  repeat: 2,
  uvRotationDeg: 0,
};

export const BASE_LAYER_OPTIONS: Array<{ id: BaseTextureLayerId; label: string }> = [
  { id: "solid", label: "纯色 Albedo" },
  { id: "wood", label: "暖橡木" },
  { id: "marble", label: "釉面大理石" },
  { id: "checker", label: "棋盘瓷砖" },
  { id: "fabric", label: "针织布艺" },
  { id: "brushed-metal", label: "拉丝金属" },
  { id: "star-gradient", label: "星云渐变" },
];

export const EMISSIVE_PATTERN_OPTIONS: Array<{ id: EmissivePatternId; label: string }> = [
  { id: "none", label: "无自发光" },
  { id: "full", label: "整面柔光" },
  { id: "cyber-grid", label: "赛博光栅" },
  { id: "sakura-glow", label: "樱花萤光" },
  { id: "star-runes", label: "星辰符文" },
  { id: "edge-trim", label: "边缘灯带" },
];

export interface SlGltfPbrPreset {
  id: string;
  label: string;
  accentHex: string;
  layers: Partial<ObjectMaterialLayers>;
}

export const SL_GLTF_PBR_PRESETS: SlGltfPbrPreset[] = [
  {
    id: "oak-craft",
    label: "温润橡木",
    accentHex: "#d6a77a",
    layers: {
      baseLayer: "wood",
      normalScale: 0.9,
      aoIntensity: 0.75,
      roughness: 0.68,
      metalness: 0.02,
      emissivePattern: "none",
      emissiveIntensity: 0,
      repeat: 2,
    },
  },
  {
    id: "brushed-titanium",
    label: "拉丝钛金",
    accentHex: "#cbd5e1",
    layers: {
      baseLayer: "brushed-metal",
      normalScale: 0.65,
      aoIntensity: 0.5,
      roughness: 0.24,
      metalness: 0.92,
      emissivePattern: "edge-trim",
      emissiveColor: "#38bdf8",
      emissiveIntensity: 0.7,
      repeat: 2,
    },
  },
  {
    id: "marble-atelier",
    label: "奢石釉面",
    accentHex: "#f1f5f9",
    layers: {
      baseLayer: "marble",
      normalScale: 0.45,
      aoIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.06,
      emissivePattern: "none",
      emissiveIntensity: 0,
      repeat: 1.5,
    },
  },
  {
    id: "cyber-acg",
    label: "赛博光栅",
    accentHex: "#1e293b",
    layers: {
      baseLayer: "star-gradient",
      normalScale: 1.1,
      aoIntensity: 0.7,
      roughness: 0.3,
      metalness: 0.65,
      emissivePattern: "cyber-grid",
      emissiveColor: "#38bdf8",
      emissiveIntensity: 1.4,
      repeat: 2,
    },
  },
];

function drawBaseColorCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  accentHex: string,
  baseLayer: BaseTextureLayerId,
): void {
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, size, size);
  if (baseLayer === "solid") return;

  if (baseLayer === "wood") {
    ctx.fillStyle = "rgba(72, 38, 14, 0.24)";
    for (let y = 0; y < size; y += 6) {
      const wave = Math.sin(y * 0.09) * 8;
      ctx.fillRect(0, y, size, 2 + (y % 12 === 0 ? 2 : 0));
      ctx.fillStyle = "rgba(255, 226, 184, 0.14)";
      ctx.fillRect(wave, y + 2, size, 1.5);
      ctx.fillStyle = "rgba(72, 38, 14, 0.24)";
    }
    return;
  }

  if (baseLayer === "marble") {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      let y = (i / 8) * size;
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 16) {
        y += Math.sin(x * 0.05 + i * 1.7) * 5;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(30, 41, 59, 0.18)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((i * 43) % size, 0);
      ctx.bezierCurveTo(size * 0.3, size * 0.4, size * 0.7, size * 0.6, (i * 71 + 40) % size, size);
      ctx.stroke();
    }
    return;
  }

  if (baseLayer === "checker") {
    const cell = size / 4;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        ctx.fillStyle = (gx + gy) % 2 === 0 ? "rgba(255,255,255,0.3)" : "rgba(15,23,42,0.24)";
        ctx.fillRect(gx * cell, gy * cell, cell, cell);
      }
    }
    return;
  }

  if (baseLayer === "fabric") {
    for (let i = 0; i < size; i += 8) {
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(i, 0, 3, size);
      ctx.fillStyle = "rgba(15,23,42,0.14)";
      ctx.fillRect(0, i, size, 3);
    }
    return;
  }

  if (baseLayer === "brushed-metal") {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "rgba(255,255,255,0.36)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.03)");
    grad.addColorStop(1, "rgba(15,23,42,0.28)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    for (let y = 0; y < size; y += 3) {
      ctx.fillRect(0, y, size, 1);
    }
    return;
  }

  if (baseLayer === "star-gradient") {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, accentHex);
    grad.addColorStop(0.5, "#6366f1");
    grad.addColorStop(1, "#0ea5e9");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
}

function drawEmissiveCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  pattern: EmissivePatternId,
): void {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, size, size);
  if (pattern === "none") return;

  if (pattern === "full") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    return;
  }

  if (pattern === "cyber-grid") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    const step = size / 8;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    return;
  }

  if (pattern === "edge-trim") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    return;
  }

  if (pattern === "sakura-glow") {
    ctx.fillStyle = "#ffffff";
    const centers = [
      [48, 52],
      [152, 44],
      [208, 120],
      [84, 168],
      [182, 204],
    ];
    for (const [cx, cy] of centers) {
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(ang) * 11, cy + Math.sin(ang) * 11, 8, 5, ang, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (pattern === "star-runes") {
    ctx.fillStyle = "#ffffff";
    const stars = [
      [44, 48, 14],
      [132, 76, 18],
      [212, 54, 12],
      [78, 174, 15],
      [188, 162, 19],
    ];
    for (const [sx, sy, r] of stars) {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.32;
        const a = (i / 8) * Math.PI * 2;
        const px = sx + Math.cos(a) * rad;
        const py = sy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * Generates a true glTF 2.0 Tangent-Space Normal Map (RGB) using Sobel derivatives
 * computed from the grayscale heightfield of the base texture.
 */
function buildTangentSpaceNormalCanvas(heightData: Uint8ClampedArray, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const out = ctx.createImageData(size, size);
  const lumAt = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    const idx = (wy * size + wx) * 4;
    return (
      (heightData[idx]! * 0.299 + heightData[idx + 1]! * 0.587 + heightData[idx + 2]! * 0.114) / 255
    );
  };

  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = lumAt(x - 1, y - 1);
      const t = lumAt(x, y - 1);
      const tr = lumAt(x + 1, y - 1);
      const l = lumAt(x - 1, y);
      const r = lumAt(x + 1, y);
      const bl = lumAt(x - 1, y + 1);
      const b = lumAt(x, y + 1);
      const br = lumAt(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(-dX, -dY, 1);

      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = 1 * invLen;

      const idx = (y * size + x) * 4;
      out.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

/**
 * Generates a single mobile-GPU-friendly glTF 2.0 Channel-Packed ORM texture:
 *  - R channel: Ambient Occlusion (darker in crevices)
 *  - G channel: Roughness micro-variation (multiplied by material.roughness)
 *  - B channel: Metallic micro-variation (multiplied by material.metalness)
 */
function buildPackedOrmCanvas(heightData: Uint8ClampedArray, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const out = ctx.createImageData(size, size);
  for (let i = 0; i < heightData.length; i += 4) {
    const lum = (heightData[i]! * 0.299 + heightData[i + 1]! * 0.587 + heightData[i + 2]! * 0.114) / 255;
    // R = Ambient Occlusion (0.65..1.0 based on local cavity brightness)
    const ao = Math.round((0.62 + lum * 0.38) * 255);
    // G = Roughness multiplier (0.78..1.0 so roughness slider remains authoritative)
    const rough = Math.round((0.78 + (1 - lum) * 0.22) * 255);
    // B = Metallic multiplier (0.85..1.0 so metalness slider remains authoritative)
    const metal = Math.round((0.85 + lum * 0.15) * 255);

    out.data[i] = ao;
    out.data[i + 1] = rough;
    out.data[i + 2] = metal;
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

function configureSlotTexture(
  tex: THREE.CanvasTexture,
  repeatU: number,
  repeatV: number,
  rotationDeg: number,
  isSrgb: boolean,
  offsetU = 0,
  offsetV = 0,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatU, repeatV);
  tex.offset.set(offsetU, offsetV);
  tex.center.set(0.5, 0.5);
  tex.rotation = (rotationDeg * Math.PI) / 180;
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface CustomPbrSlotImages {
  base?: HTMLImageElement | null;
  normal?: HTMLImageElement | null;
  orm?: HTMLImageElement | null;
  emissive?: HTMLImageElement | null;
}

export interface BuiltSlGltfPbrTextures {
  /** Slot 1: Base Color (sRGB) */
  baseColorMap: THREE.CanvasTexture;
  /** Slot 2: Tangent-Space Normal Map (Linear) */
  normalMap: THREE.CanvasTexture;
  /** Slot 3: Single Channel-Packed ORM Map (R=Occlusion, G=Roughness, B=Metallic, Linear) */
  ormMap: THREE.CanvasTexture;
  /** Slot 4: Emissive Map (sRGB, null when emissivePattern === 'none' and no custom emissive image) */
  emissiveMap: THREE.CanvasTexture | null;
  dispose: () => void;
}

/**
 * Builds the 4-Layer Second Life glTF 2.0 PBR Texture Set (Base Color + Normal + ORM + Emissive).
 * Shares a single GPU texture for ORM across aoMap / roughnessMap / metalnessMap for mobile GPU efficiency.
 */
export function buildSlGltfPbrTextures(
  accentHex: string,
  layers: ObjectMaterialLayers,
  customImages: CustomPbrSlotImages = {},
): BuiltSlGltfPbrTextures {
  const size = 256;
  const repeatU = Math.max(0.1, Math.min(32, layers.repeatU ?? layers.repeat ?? 1));
  const repeatV = Math.max(0.1, Math.min(32, layers.repeatV ?? layers.repeat ?? 1));
  const rotDeg = layers.uvRotationDeg || 0;

  // 1. Base Color Slot (sRGB)
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = size;
  baseCanvas.height = size;
  const bCtx = baseCanvas.getContext("2d");
  if (bCtx) {
    if (customImages.base) {
      bCtx.drawImage(customImages.base, 0, 0, size, size);
    } else {
      drawBaseColorCanvas(bCtx, size, accentHex, layers.baseLayer);
    }
  }
  const basePixels = bCtx ? bCtx.getImageData(0, 0, size, size).data : new Uint8ClampedArray(size * size * 4);
  const baseColorMap = configureSlotTexture(new THREE.CanvasTexture(baseCanvas), repeatU, repeatV, rotDeg, true, layers.uvOffsetU ?? 0, layers.uvOffsetV ?? 0);

  // 2. Normal Map Slot (Linear Tangent-Space RGB)
  let normalCanvas: HTMLCanvasElement;
  if (customImages.normal) {
    normalCanvas = document.createElement("canvas");
    normalCanvas.width = size;
    normalCanvas.height = size;
    normalCanvas.getContext("2d")?.drawImage(customImages.normal, 0, 0, size, size);
  } else {
    normalCanvas = buildTangentSpaceNormalCanvas(basePixels, size);
  }
  const normalMap = configureSlotTexture(new THREE.CanvasTexture(normalCanvas), repeatU, repeatV, rotDeg, false, layers.uvOffsetU ?? 0, layers.uvOffsetV ?? 0);

  // 3. Channel-Packed ORM Slot (Linear: R=Occlusion, G=Roughness, B=Metallic)
  let ormCanvas: HTMLCanvasElement;
  if (customImages.orm) {
    ormCanvas = document.createElement("canvas");
    ormCanvas.width = size;
    ormCanvas.height = size;
    ormCanvas.getContext("2d")?.drawImage(customImages.orm, 0, 0, size, size);
  } else {
    ormCanvas = buildPackedOrmCanvas(basePixels, size);
  }
  const ormMap = configureSlotTexture(new THREE.CanvasTexture(ormCanvas), repeatU, repeatV, rotDeg, false, layers.uvOffsetU ?? 0, layers.uvOffsetV ?? 0);

  // 4. Emissive Slot (sRGB)
  let emissiveMap: THREE.CanvasTexture | null = null;
  if (customImages.emissive || layers.emissivePattern !== "none") {
    const emCanvas = document.createElement("canvas");
    emCanvas.width = size;
    emCanvas.height = size;
    const eCtx = emCanvas.getContext("2d");
    if (eCtx) {
      if (customImages.emissive) {
        eCtx.drawImage(customImages.emissive, 0, 0, size, size);
      } else {
        drawEmissiveCanvas(eCtx, size, layers.emissivePattern);
      }
    }
    emissiveMap = configureSlotTexture(new THREE.CanvasTexture(emCanvas), repeatU, repeatV, rotDeg, true, layers.uvOffsetU ?? 0, layers.uvOffsetV ?? 0);
  }

  return {
    baseColorMap,
    normalMap,
    ormMap,
    emissiveMap,
    dispose: () => {
      baseColorMap.dispose();
      normalMap.dispose();
      ormMap.dispose();
      emissiveMap?.dispose();
    },
  };
}
