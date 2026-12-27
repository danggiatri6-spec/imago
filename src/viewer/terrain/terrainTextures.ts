import * as THREE from "three";

export type TerrainTexturePresetId =
  | "sand"
  | "grass"
  | "rock"
  | "snow"
  | "moss"
  | "sakura"
  | "basalt"
  | "cobble";

export interface TerrainTextureLayer {
  index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  name: string;
  preset: TerrainTexturePresetId;
  customUrl: string | null;
  normalUrl?: string | null;
  roughnessUrl?: string | null;
  aoUrl?: string | null;
  metallicUrl?: string | null;
  tileScale: number;
}

export interface TerrainElevationRanges {
  /** Seven independently adjustable height boundaries for eight material layers. */
  level1To2: number;
  level2To3: number;
  level3To4: number;
  level4To5: number;
  level5To6: number;
  level6To7: number;
  level7To8: number;
  /** Smooth gradient transition width between adjacent height layers (meters). */
  blendWidth: number;
}

export const TERRAIN_TEXTURE_PRESETS: Array<{ id: TerrainTexturePresetId; label: string }> = [
  { id: "sand", label: "海滩细沙 Sand" },
  { id: "grass", label: "青翠草地 Grass" },
  { id: "rock", label: "花岗岩土 Rock" },
  { id: "snow", label: "高山雪顶 Snow" },
  { id: "moss", label: "森林苔藓 Moss" },
  { id: "sakura", label: "樱花瓣地 Sakura" },
  { id: "basalt", label: "火山玄武岩 Basalt" },
  { id: "cobble", label: "古风石板 Cobble" },
];

export const DEFAULT_TERRAIN_LAYERS: TerrainTextureLayer[] = [
  { index: 0, name: "高度层 1（海岸/沙滩）", preset: "sand", customUrl: null, tileScale: 0.22 },
  { index: 1, name: "高度层 2（低地/草原）", preset: "grass", customUrl: null, tileScale: 0.20 },
  { index: 2, name: "高度层 3（森林/苔藓）", preset: "moss", customUrl: null, tileScale: 0.18 },
  { index: 3, name: "高度层 4（花地/樱花）", preset: "sakura", customUrl: null, tileScale: 0.18 },
  { index: 4, name: "高度层 5（石径/石板）", preset: "cobble", customUrl: null, tileScale: 0.16 },
  { index: 5, name: "高度层 6（山坡/岩石）", preset: "rock", customUrl: null, tileScale: 0.16 },
  { index: 6, name: "高度层 7（高山/玄武岩）", preset: "basalt", customUrl: null, tileScale: 0.14 },
  { index: 7, name: "高度层 8（雪线/雪顶）", preset: "snow", customUrl: null, tileScale: 0.12 },
];

export const DEFAULT_ELEVATION_RANGES: TerrainElevationRanges = {
  level1To2: 0.45,
  level2To3: 1.4,
  level3To4: 2.35,
  level4To5: 3.3,
  level5To6: 3.9,
  level6To7: 4.6,
  level7To8: 5.3,
  blendWidth: 0.55,
};

/**
 * Curated PBR layer preset for `forest_glade` (rich grass, mossy glade edges, soil, rock & alpine peaks).
 */
export const FOREST_GLADE_TERRAIN_LAYERS: TerrainTextureLayer[] = [
  { index: 0, name: "高度层 1（林间湿土/小径）", preset: "sand", customUrl: null, tileScale: 0.24 },
  { index: 1, name: "高度层 2（阳光草地）", preset: "grass", customUrl: null, tileScale: 0.22 },
  { index: 2, name: "高度层 3（森林苔藓）", preset: "moss", customUrl: null, tileScale: 0.20 },
  { index: 3, name: "高度层 4（林缘草坡）", preset: "grass", customUrl: null, tileScale: 0.16 },
  { index: 4, name: "高度层 5（碎石/石径）", preset: "cobble", customUrl: null, tileScale: 0.18 },
  { index: 5, name: "高度层 6（山坡/岩石）", preset: "rock", customUrl: null, tileScale: 0.16 },
  { index: 6, name: "高度层 7（高山/玄武岩）", preset: "basalt", customUrl: null, tileScale: 0.14 },
  { index: 7, name: "高度层 8（雪线/雪顶）", preset: "snow", customUrl: null, tileScale: 0.12 },
];

export const FOREST_GLADE_ELEVATION_RANGES: TerrainElevationRanges = {
  level1To2: 0.35,
  level2To3: 1.55,
  level3To4: 2.4,
  level4To5: 3.4,
  level5To6: 4.15,
  level6To7: 4.95,
  level7To8: 5.75,
  blendWidth: 0.72,
};

const ELEVATION_BOUNDARY_KEYS = [
  "level1To2", "level2To3", "level3To4", "level4To5",
  "level5To6", "level6To7", "level7To8",
] as const;

export function normalizeTerrainElevationRanges(
  input: TerrainElevationRanges,
): TerrainElevationRanges {
  const output = { ...DEFAULT_ELEVATION_RANGES, ...input };
  const values = ELEVATION_BOUNDARY_KEYS.map((key) =>
    Math.max(-1.5, Math.min(10, Number.isFinite(input[key]) ? input[key] : DEFAULT_ELEVATION_RANGES[key])),
  );
  for (let i = 1; i < values.length; i++) {
    values[i] = Math.max(values[i], values[i - 1] + 0.01);
  }
  for (let i = values.length - 2; i >= 0; i--) {
    values[i] = Math.min(values[i], values[i + 1] - 0.01);
  }
  if (values[values.length - 1] > 10) {
    const shift = values[values.length - 1] - 10;
    for (let i = 0; i < values.length; i++) values[i] -= shift;
  }
  if (values[0] < -1.5) {
    const shift = -1.5 - values[0];
    for (let i = 0; i < values.length; i++) values[i] += shift;
  }
  ELEVATION_BOUNDARY_KEYS.forEach((key, index) => {
    output[key] = Number(values[index].toFixed(2));
  });
  output.blendWidth = Math.max(0.01, Math.min(3, Number.isFinite(input.blendWidth) ? input.blendWidth : DEFAULT_ELEVATION_RANGES.blendWidth));
  return output;
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a tileable 256x256 procedural CanvasTexture for built-in SL terrain material presets
 * so every height layer looks richly textured even with zero external network assets.
 */
export function createProceduralTerrainTexture(preset: TerrainTexturePresetId): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const rand = seededRand(preset.split("").reduce((acc, c) => acc * 31 + c.charCodeAt(0), 7));

    if (preset === "sand") {
      ctx.fillStyle = "#d8c49b";
      ctx.fillRect(0, 0, size, size);
      // Soft wind-blown sand ripples (tileable)
      for (let y = 0; y < size; y += 2) {
        const wave = Math.sin((y / size) * Math.PI * 12) * 10;
        ctx.fillStyle = `rgba(182, 152, 108, ${0.08 + (wave + 10) * 0.004})`;
        ctx.fillRect(0, y, size, 2);
      }
      for (let i = 0; i < 3200; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const bright = rand() > 0.5;
        ctx.fillStyle = bright ? "rgba(255,248,225,0.28)" : "rgba(145,118,82,0.24)";
        ctx.fillRect(x, y, 2, 2);
      }
    } else if (preset === "grass") {
      ctx.fillStyle = "#4d8a42";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 8 + rand() * 20;
        ctx.fillStyle = rand() > 0.5 ? "rgba(108,168,78,0.22)" : "rgba(44,96,42,0.22)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine grass blades
      for (let i = 0; i < 2200; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = rand() > 0.45 ? "rgba(148,205,96,0.34)" : "rgba(38,78,34,0.34)";
        ctx.fillRect(x, y, 1.5, 4 + rand() * 3);
      }
    } else if (preset === "rock") {
      ctx.fillStyle = "#6e7275";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const w = 10 + rand() * 28;
        const h = 6 + rand() * 18;
        const shade = Math.floor(82 + rand() * 64);
        ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.35)`;
        ctx.fillRect(x, y, w, h);
      }
      // Subtle strata cracks
      ctx.strokeStyle = "rgba(40,42,46,0.35)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 48; i++) {
        ctx.beginPath();
        const x = rand() * size;
        const y = rand() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 44, y + (rand() - 0.5) * 24);
        ctx.stroke();
      }
    } else if (preset === "snow") {
      ctx.fillStyle = "#eaf3fa";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 180; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 10 + rand() * 26;
        ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.45)" : "rgba(182,208,232,0.22)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
      }
    } else if (preset === "moss") {
      ctx.fillStyle = "#356647";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 500; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 4 + rand() * 14;
        ctx.fillStyle = rand() > 0.4 ? "rgba(88,154,96,0.28)" : "rgba(28,64,44,0.32)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === "sakura") {
      ctx.fillStyle = "#5c9452";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 1200; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = rand() > 0.35 ? "rgba(255,198,220,0.72)" : "rgba(255,152,190,0.65)";
        ctx.beginPath();
        ctx.ellipse(x, y, 2.5 + rand() * 2, 1.5 + rand(), rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === "basalt") {
      ctx.fillStyle = "#2b2f38";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 600; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const shade = Math.floor(32 + rand() * 44);
        ctx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 10}, 0.42)`;
        ctx.fillRect(x, y, 6 + rand() * 16, 6 + rand() * 16);
      }
    } else {
      // Cobblestone
      ctx.fillStyle = "#6c6f73";
      ctx.fillRect(0, 0, size, size);
      const cell = 32;
      for (let row = 0; row < size / cell; row++) {
        for (let col = 0; col < size / cell; col++) {
          const ox = (row % 2) * (cell * 0.5);
          const x = (col * cell + ox) % size;
          const y = row * cell;
          const shade = Math.floor(118 + rand() * 48);
          ctx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 6})`;
          ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        }
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
