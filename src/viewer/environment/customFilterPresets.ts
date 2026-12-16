import type { WorldFilterId } from "./environmentConfig";

export type CustomFilterKind = "world-shader" | "photo-grade";

export interface WorldShaderFilterParams {
  templateId: WorldFilterId;
  saturation: number;
  contrast: number;
  gamma: number;
  bloomIntensity: number;
  bloomThreshold: number;
  edgeStrength: number;
  edgeColor: string;
  shadowTint: string;
  shadowTintMix: number;
  highlightTint: string;
  highlightTintMix: number;
  chromaticAberration: number;
  vignette: number;
  grain: number;
  scanline: number;
}

export interface PhotoGradeFilterParams {
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
  hueRotateDeg: number;
}

export interface CustomFilterPreset {
  id: string;
  kind: CustomFilterKind;
  name: string;
  creatorName: string;
  description?: string;
  /** 0 = 免费分享，>0 = 商店定价（预留商业化字段） */
  price: number;
  visibility: "private" | "public";
  createdAtIso: string;
  thumbnailDataUrl?: string;
  worldParams?: WorldShaderFilterParams;
  photoParams?: PhotoGradeFilterParams;
}

const WORLD_TEMPLATE_PRESETS: Record<WorldFilterId, WorldShaderFilterParams> = {
  none: {
    templateId: "none",
    saturation: 1.0,
    contrast: 1.0,
    gamma: 1.0,
    bloomIntensity: 0.0,
    bloomThreshold: 0.5,
    edgeStrength: 0.0,
    edgeColor: "#141824",
    shadowTint: "#0b1020",
    shadowTintMix: 0.0,
    highlightTint: "#fff7e6",
    highlightTintMix: 0.0,
    chromaticAberration: 0.0,
    vignette: 0.0,
    grain: 0.0,
    scanline: 0.0,
  },
  "anime-clear": {
    templateId: "anime-clear",
    saturation: 1.28,
    contrast: 1.04,
    gamma: 0.92,
    bloomIntensity: 0.46,
    bloomThreshold: 0.46,
    edgeStrength: 0.34,
    edgeColor: "#141938",
    shadowTint: "#1a2b4c",
    shadowTintMix: 0.12,
    highlightTint: "#fff5e4",
    highlightTintMix: 0.18,
    chromaticAberration: 0.0,
    vignette: 0.08,
    grain: 0.0,
    scanline: 0.0,
  },
  cyberpunk: {
    templateId: "cyberpunk",
    saturation: 1.35,
    contrast: 1.24,
    gamma: 1.18,
    bloomIntensity: 0.68,
    bloomThreshold: 0.4,
    edgeStrength: 0.15,
    edgeColor: "#0a0518",
    shadowTint: "#082e47",
    shadowTintMix: 0.32,
    highlightTint: "#ff47d1",
    highlightTintMix: 0.26,
    chromaticAberration: 0.48,
    vignette: 0.25,
    grain: 0.02,
    scanline: 0.08,
  },
  dreamcore: {
    templateId: "dreamcore",
    saturation: 0.8,
    contrast: 0.94,
    gamma: 0.96,
    bloomIntensity: 0.42,
    bloomThreshold: 0.42,
    edgeStrength: 0.0,
    edgeColor: "#2e2438",
    shadowTint: "#2d1e40",
    shadowTintMix: 0.24,
    highlightTint: "#ffe8f5",
    highlightTintMix: 0.22,
    chromaticAberration: 0.12,
    vignette: 0.36,
    grain: 0.04,
    scanline: 0.0,
  },
  "dark-fantasy": {
    templateId: "dark-fantasy",
    saturation: 0.76,
    contrast: 1.28,
    gamma: 1.24,
    bloomIntensity: 0.18,
    bloomThreshold: 0.6,
    edgeStrength: 0.22,
    edgeColor: "#090612",
    shadowTint: "#140b29",
    shadowTintMix: 0.38,
    highlightTint: "#ffd57a",
    highlightTintMix: 0.24,
    chromaticAberration: 0.0,
    vignette: 0.48,
    grain: 0.03,
    scanline: 0.0,
  },
  manga: {
    templateId: "manga",
    saturation: 0.0,
    contrast: 1.45,
    gamma: 1.0,
    bloomIntensity: 0.0,
    bloomThreshold: 0.8,
    edgeStrength: 0.85,
    edgeColor: "#050608",
    shadowTint: "#0a0b0e",
    shadowTintMix: 0.15,
    highlightTint: "#f2ebd9",
    highlightTintMix: 0.25,
    chromaticAberration: 0.0,
    vignette: 0.1,
    grain: 0.03,
    scanline: 0.0,
  },
  "manga-color": {
    templateId: "manga-color",
    saturation: 1.24,
    contrast: 1.15,
    gamma: 0.98,
    bloomIntensity: 0.15,
    bloomThreshold: 0.65,
    edgeStrength: 0.72,
    edgeColor: "#0c0d14",
    shadowTint: "#1c2036",
    shadowTintMix: 0.14,
    highlightTint: "#fff8eb",
    highlightTintMix: 0.12,
    chromaticAberration: 0.0,
    vignette: 0.05,
    grain: 0.0,
    scanline: 0.0,
  },
  "vangogh-impression": {
    templateId: "vangogh-impression",
    saturation: 1.24,
    contrast: 1.1,
    gamma: 1.0,
    bloomIntensity: 0.16,
    bloomThreshold: 0.56,
    edgeStrength: 0.25,
    edgeColor: "#1a2f6e",
    shadowTint: "#1a2f6e",
    shadowTintMix: 0.16,
    highlightTint: "#ffe382",
    highlightTintMix: 0.18,
    chromaticAberration: 0.0,
    vignette: 0.08,
    grain: 0.03,
    scanline: 0.0,
  },
  "vangogh-dream": {
    templateId: "vangogh-dream",
    saturation: 1.62,
    contrast: 1.24,
    gamma: 1.04,
    bloomIntensity: 0.42,
    bloomThreshold: 0.42,
    edgeStrength: 0.48,
    edgeColor: "#0e1f5c",
    shadowTint: "#0e1f5c",
    shadowTintMix: 0.36,
    highlightTint: "#ffd24c",
    highlightTintMix: 0.42,
    chromaticAberration: 0.04,
    vignette: 0.22,
    grain: 0.05,
    scanline: 0.0,
  },
  vangogh: {
    templateId: "vangogh",
    saturation: 1.48,
    contrast: 1.18,
    gamma: 1.02,
    bloomIntensity: 0.22,
    bloomThreshold: 0.52,
    edgeStrength: 0.42,
    edgeColor: "#142970",
    shadowTint: "#142970",
    shadowTintMix: 0.28,
    highlightTint: "#ffd966",
    highlightTintMix: 0.32,
    chromaticAberration: 0.0,
    vignette: 0.15,
    grain: 0.04,
    scanline: 0.0,
  },
  "semi-realistic": {
    templateId: "semi-realistic",
    saturation: 0.94,
    contrast: 1.12,
    gamma: 1.0,
    bloomIntensity: 0.32,
    bloomThreshold: 0.45,
    edgeStrength: 0.0,
    edgeColor: "#141824",
    shadowTint: "#111827",
    shadowTintMix: 0.08,
    highlightTint: "#fff7ed",
    highlightTintMix: 0.1,
    chromaticAberration: 0.0,
    vignette: 0.1,
    grain: 0.0,
    scanline: 0.0,
  },
};

export function getWorldFilterTemplateParams(templateId: WorldFilterId): WorldShaderFilterParams {
  return { ...(WORLD_TEMPLATE_PRESETS[templateId] ?? WORLD_TEMPLATE_PRESETS.none) };
}

export function createDefaultWorldFilterPreset(
  name: string,
  templateId: WorldFilterId = "anime-clear",
  creatorName = "当前创作者",
): CustomFilterPreset {
  return {
    id: `cwf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: "world-shader",
    name: name.trim() || "自定义世界滤镜",
    creatorName,
    price: 0,
    visibility: "public",
    createdAtIso: new Date().toISOString(),
    worldParams: getWorldFilterTemplateParams(templateId),
  };
}

export function createDefaultPhotoFilterPreset(
  name: string,
  creatorName = "当前创作者",
): CustomFilterPreset {
  return {
    id: `cpf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: "photo-grade",
    name: name.trim() || "自定义拍照滤镜",
    creatorName,
    price: 0,
    visibility: "public",
    createdAtIso: new Date().toISOString(),
    photoParams: {
      brightness: 1.06,
      contrast: 1.08,
      saturate: 1.18,
      sepia: 0.06,
      hueRotateDeg: 0,
    },
  };
}

export function buildPhotoFilterCss(params: PhotoGradeFilterParams): string {
  return `brightness(${params.brightness.toFixed(2)}) contrast(${params.contrast.toFixed(2)}) saturate(${params.saturate.toFixed(2)}) sepia(${params.sepia.toFixed(2)}) hue-rotate(${Math.round(params.hueRotateDeg)}deg)`;
}

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0, 0, 0];
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const SHARE_PREFIX = "WF1:";

export function encodeFilterShareCode(preset: CustomFilterPreset): string {
  const payload: CustomFilterPreset = {
    ...preset,
    // Strip large thumbnail from share code so the string stays compact for copy/paste
    thumbnailDataUrl: undefined,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${SHARE_PREFIX}${b64}`;
}

export function decodeFilterShareCode(rawInput: string): CustomFilterPreset | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  try {
    let jsonStr = trimmed;
    if (trimmed.startsWith(SHARE_PREFIX)) {
      const b64 = trimmed.slice(SHARE_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      jsonStr = new TextDecoder().decode(bytes);
    }
    const parsed = JSON.parse(jsonStr) as Partial<CustomFilterPreset>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed.kind !== "world-shader" && parsed.kind !== "photo-grade") ||
      typeof parsed.name !== "string"
    ) {
      return null;
    }
    if (parsed.kind === "world-shader" && (!parsed.worldParams || typeof parsed.worldParams !== "object")) {
      return null;
    }
    if (parsed.kind === "photo-grade" && (!parsed.photoParams || typeof parsed.photoParams !== "object")) {
      return null;
    }
    return {
      id: `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind: parsed.kind,
      name: parsed.name.slice(0, 40),
      creatorName: typeof parsed.creatorName === "string" ? parsed.creatorName.slice(0, 32) : "分享创作者",
      description: typeof parsed.description === "string" ? parsed.description.slice(0, 140) : undefined,
      price: typeof parsed.price === "number" && Number.isFinite(parsed.price) ? Math.max(0, parsed.price) : 0,
      visibility: parsed.visibility === "private" ? "private" : "public",
      createdAtIso: typeof parsed.createdAtIso === "string" ? parsed.createdAtIso : new Date().toISOString(),
      worldParams: parsed.worldParams,
      photoParams: parsed.photoParams,
    };
  } catch {
    return null;
  }
}
