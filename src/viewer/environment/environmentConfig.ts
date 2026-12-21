import * as THREE from "three";
import type { WaterMode } from "../../types";

export type EnvironmentMoodId =
  | "sunny"
  | "sunset"
  | "moonlit"
  | "rainy"
  | "sl-calwl"
  | "sl-nams-skin"
  | "sl-strawberry-airy"
  | "sl-annan-golden"
  | "sl-torley-lagoon"
  | "sl-midnight-indigo";

export type WeatherMode = "clear" | "overcast" | "fog" | "light-rain" | "heavy-rain" | "snow";

export type WorldFilterId = "none" | "manga" | "manga-color" | "anime-clear" | "cyberpunk" | "dreamcore" | "dark-fantasy" | "vangogh-impression" | "vangogh" | "vangogh-dream" | "semi-realistic";

export interface EnvironmentSettings {
  mood: EnvironmentMoodId;
  /** Sun elevation angle in degrees (5 = low horizon sunset, 75 = high noon) */
  /** Whether the sun disc & directional sunlight are enabled */
  sunEnabled?: boolean;
  /** Whether the moon disc & moonlight are enabled */
  moonEnabled?: boolean;
  sunElevation: number;
  /** Sun azimuth angle in degrees (0..360) */
  sunAzimuth: number;
  /** Sun disc size multiplier (0.5..2.6) */
  sunSize?: number;
  /** Sun color temperature in Kelvin (2200..10000) */
  sunColorTemp?: number;
  /** Night/twilight starfield density (0..1) */
  starDensity?: number;
  /** Star point size multiplier (0.5..2.5) */
  starSize?: number;
  /** Moon elevation angle in degrees (5..80) */
  moonElevation?: number;
  /** Moon azimuth angle in degrees (0..360) */
  moonAzimuth?: number;
  /** Moon phase (0 = New, 0.25 = First Quarter, 0.5 = Full, 0.75 = Last Quarter) */
  moonPhase?: number;
  /** Moon disc size multiplier (0.6..2.4) */
  moonSize?: number;
  /** Moonlight directional illumination multiplier (0..2.5) */
  moonIntensity?: number;
  /** Cloud coverage density (0..1) */
  cloudDensity: number;
  /** Cloud drift speed multiplier (0..4) */
  cloudSpeed: number;
  /** Scene weather state (clear / overcast / fog / light-rain / heavy-rain / snow) */
  weather: WeatherMode;
  /** Independent thunder sound toggle (can coexist with rain & lightning) */
  thunderEnabled?: boolean;
  /** Independent lightning flash toggle (can coexist with rain & thunder) */
  lightningEnabled?: boolean;
  /** Raindrop ground/water splash intensity multiplier (0..2) */
  rainSplashIntensity?: number;
  /** Rainy wet-ground & puddle reflectivity multiplier (0..1.5) */
  rainGroundReflectivity?: number;
  /** Main directional sunlight intensity */
  sunIntensity: number;
  /** SL EEP Ambient light intensity (0.1..2.0) */
  ambientIntensity: number;
  /** SL EEP Ambient light tint hex */
  ambientColor: string;
  /** SL EEP Main directional sun light tint hex */
  sunColor: string;
  /** Water rendering mode */
  waterMode: WaterMode | "off";
  /** Editable ocean/sea wave height in meters (0.0 = mirror calm, 1.2 = storm swells) */
  waveHeight: number;
  /** Wave animation speed multiplier */
  waveSpeed: number;
  /** Coastal shoreline surf & foam intensity (0..1.5) */
  coastalFoam: number;
  /** Sea surface Y height relative to terrain */
  waterLevelY: number;
  /** Custom water opacity (0.15 = crystal clear, 1.0 = solid) */
  waterOpacity: number;
  /** Custom water surface reflectivity multiplier (0.0 = matte, 1.5 = mirror-like) */
  waterReflectivity: number;
  /** Custom water hue stop (0.0..1.0) matching SL InRealm Viewer */
  waterHue?: number;
  /** Blend water tint toward sky horizon color (0.0..1.0) */
  waterSkySync?: number;
  /** Aurora Borealis intensity (0.0..1.5) */
  auroraIntensity?: number;
  /** Global WebGL post-processing world filter */
  worldFilter?: WorldFilterId;
  /** World stylization intensity (0..1) */
  worldFilterStrength?: number;
  /** Character/avatar stylization intensity (0..1) */
  avatarFilterStrength?: number;
}

export interface EnvironmentMoodPreset {
  id: EnvironmentMoodId;
  label: string;
  author?: string;
  category: "world" | "sl-blogger";
  note: string;
  zenith: string;
  horizon: string;
  sunColor: string;
  fogColor: string;
  ambientIntensity: number;
  defaults: Partial<EnvironmentSettings>;
}

export interface SavedCustomEnvironmentPreset {
  id: string;
  name: string;
  createdAt: string;
  settings: EnvironmentSettings;
}

export interface ResolvedAtmosphere {
  zenith: string;
  horizon: string;
  sunColor: string;
  ambientColor: string;
  fogColor: string;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  sunIntensity: number;
  moonLightIntensity: number;
  ambientIntensity: number;
  cloudDensity: number;
  cloudSpeed: number;
  starDensity: number;
  starSize: number;
  sunSize: number;
  moonPhase: number;
  moonSize: number;
  auroraIntensity?: number;
  sunVisible: boolean;
  moonVisible: boolean;
}

export const SL_ENVIRONMENT_TIPS: Array<{ title: string; detail: string }> = [
  {
    title: "EEP（环境增强项目 / 旧称 Windlight）",
    detail:
      "Second Life 将天空（Sky）、海水（Water）与昼夜循环（Day Cycle）拆成独立资产；拍照或穿搭时可开启本地个人环境覆写，不影响他人视角。",
  },
  {
    title: "CalWL / Nam's 为什么是拍照神器？",
    detail:
      "高漫反射环境光 + 柔和低反差主光能消除二次元角色脸部生硬鼻影与黑眼圈，让肤色与服装材质在任意角度都通透干净。",
  },
  {
    title: "海面水位与近岸拍岸浪联动",
    detail:
      "SL 经典海平面默认在 20m（本场景映射为 Y=-0.22m）；微调水位与波浪高度会实时重算近岸浅滩透光深度与拍岸白沫线。",
  },
];

export const ENVIRONMENT_MOOD_PRESETS: Record<EnvironmentMoodId, EnvironmentMoodPreset> = {
  sunny: {
    id: "sunny",
    label: "Clear-Sky Island",
    category: "world",
    note: "Clear sunny sea breeze, ideal for everyday exploration and terrain editing",
    zenith: "#1a68c4",
    horizon: "#a4dcff",
    sunColor: "#fff4d6",
    fogColor: "#b4deff",
    ambientIntensity: 0.78,
    defaults: {
      sunElevation: 34,
      sunAzimuth: 52,
      starDensity: 0.08,
      moonElevation: 10,
      moonAzimuth: 16,
      moonPhase: 0.32,
      moonSize: 1.25,
      cloudDensity: 0.45,
      sunIntensity: 2.15,
      waveHeight: 0.42,
      waveSpeed: 1.05,
      coastalFoam: 1.0,
    },
  },
  sunset: {
    id: "sunset",
    label: "Sunset Amber Ocean",
    category: "world",
    note: "Warm low-angle sunset with golden-orange reflections across the water",
    zenith: "#1b2852",
    horizon: "#ff9966",
    sunColor: "#ffbe7b",
    fogColor: "#f29d76",
    ambientIntensity: 0.65,
    defaults: {
      sunElevation: 11,
      sunAzimuth: 76,
      starDensity: 0.48,
      moonElevation: 10,
      moonAzimuth: 16,
      moonPhase: 0.28,
      moonSize: 1.35,
      cloudDensity: 0.55,
      sunIntensity: 2.25,
      waveHeight: 0.48,
      waveSpeed: 0.95,
      coastalFoam: 1.05,
    },
  },
  moonlit: {
    id: "moonlit",
    label: "Starry Moonlit Sea",
    category: "world",
    note: "Cool moonlit seascape, ideal for idle spaces, sleep rooms, and night photography",
    zenith: "#071024",
    horizon: "#1c3358",
    sunColor: "#b8d7ff",
    fogColor: "#14243e",
    ambientIntensity: 0.72,
    defaults: {
      sunElevation: -8,
      sunAzimuth: 135,
      starDensity: 0.96,
      moonElevation: 10,
      moonAzimuth: 15,
      moonPhase: 0.5,
      moonSize: 1.5,
      cloudDensity: 0.3,
      sunIntensity: 1.1,
      waveHeight: 0.28,
      waveSpeed: 0.75,
      coastalFoam: 0.75,
    },
  },
  rainy: {
    id: "rainy",
    label: "Stormy Night Coast",
    category: "world",
    note: "Dense clouds, strong waves, and heavy mist create a stormy bay atmosphere",
    zenith: "#243242",
    horizon: "#697d91",
    sunColor: "#d3e1ee",
    fogColor: "#586b7d",
    ambientIntensity: 0.62,
    defaults: {
      sunElevation: 22,
      sunAzimuth: 40,
      cloudDensity: 0.85,
      sunIntensity: 1.15,
      waveHeight: 0.78,
      waveSpeed: 1.35,
      coastalFoam: 1.35,
    },
  },
  // --- Well-Known Second Life Blogger / Windlight / EEP Presets ---
  "sl-calwl": {
    id: "sl-calwl",
    label: "CalWL Classic Portrait",
    author: "Caliah Lyon",
    category: "sl-blogger",
    note: "A classic SL soft-light white balance that lifts harsh shadows for reliable avatar and outfit photography",
    zenith: "#5a8ec9",
    horizon: "#dbeeff",
    sunColor: "#ffffff",
    fogColor: "#d2e8fb",
    ambientIntensity: 1.02,
    defaults: {
      sunElevation: 48,
      sunAzimuth: 28,
      cloudDensity: 0.25,
      sunIntensity: 1.85,
      waveHeight: 0.24,
      waveSpeed: 0.85,
      coastalFoam: 0.85,
    },
  },
  "sl-nams-skin": {
    id: "sl-nams-skin",
    label: "Nam's Best Skin Tone",
    author: "Namssor",
    category: "sl-blogger",
    note: "A favorite among anime and portrait creators; soft frontal light keeps faces clear and vibrant",
    zenith: "#4c82c4",
    horizon: "#e6f2ff",
    sunColor: "#fff8f0",
    fogColor: "#d9ecfa",
    ambientIntensity: 1.08,
    defaults: {
      sunElevation: 38,
      sunAzimuth: 18,
      cloudDensity: 0.2,
      sunIntensity: 1.78,
      waveHeight: 0.22,
      waveSpeed: 0.8,
      coastalFoam: 0.8,
    },
  },
  "sl-strawberry-airy": {
    id: "sl-strawberry-airy",
    label: "Strawberry Clear Air",
    author: "Strawberry Singh",
    category: "sl-blogger",
    note: "A well-known SL fashion-blogger look: bright, clear, slightly warm atmosphere for polished photos",
    zenith: "#65a3e0",
    horizon: "#fff3e6",
    sunColor: "#fff6e5",
    fogColor: "#f3e7dc",
    ambientIntensity: 0.98,
    defaults: {
      sunElevation: 30,
      sunAzimuth: 44,
      cloudDensity: 0.35,
      sunIntensity: 2.05,
      waveHeight: 0.3,
      waveSpeed: 0.9,
      coastalFoam: 0.92,
    },
  },
  "sl-annan-golden": {
    id: "sl-annan-golden",
    label: "Annan Golden Cinematic Sunset",
    author: "Annan Adored",
    category: "sl-blogger",
    note: "Classic SL cinematic backlit sunset, with dramatic rim light and golden reflections on the sea",
    zenith: "#2c3466",
    horizon: "#ffac75",
    sunColor: "#ffd099",
    fogColor: "#f0a67c",
    ambientIntensity: 0.72,
    defaults: {
      sunElevation: 9,
      sunAzimuth: 82,
      cloudDensity: 0.48,
      sunIntensity: 2.35,
      waveHeight: 0.38,
      waveSpeed: 0.9,
      coastalFoam: 1.0,
    },
  },
  "sl-torley-lagoon": {
    id: "sl-torley-lagoon",
    label: "Torley Tropical Emerald Lagoon",
    author: "Torley",
    category: "sl-blogger",
    note: "A vivid, iconic SL tropical look: high-contrast blue skies and luminous emerald shallows",
    zenith: "#0c5ec7",
    horizon: "#8be8ff",
    sunColor: "#fff7db",
    fogColor: "#9ee5fa",
    ambientIntensity: 0.86,
    defaults: {
      sunElevation: 56,
      sunAzimuth: 64,
      cloudDensity: 0.38,
      sunIntensity: 2.3,
      waveHeight: 0.36,
      waveSpeed: 1.0,
      coastalFoam: 1.15,
    },
  },
  "sl-midnight-indigo": {
    id: "sl-midnight-indigo",
    label: "Indigo Serene Deep-Blue Moonlit Night",
    author: "SL Places EEP",
    category: "sl-blogger",
    note: "Designed for night scenes and sleep rooms; a low-glare indigo sky makes glowing accessories and lanterns stand out",
    zenith: "#0a1633",
    horizon: "#233d6b",
    sunColor: "#c5dfff",
    fogColor: "#172947",
    ambientIntensity: 0.74,
    defaults: {
      sunElevation: -6,
      sunAzimuth: 145,
      starDensity: 1.0,
      moonElevation: 11,
      moonAzimuth: 16,
      moonPhase: 0.42,
      moonSize: 1.45,
      cloudDensity: 0.28,
      sunIntensity: 1.2,
      waveHeight: 0.2,
      waveSpeed: 0.7,
      coastalFoam: 0.7,
    },
  },
};

export const DEFAULT_ENVIRONMENT_SETTINGS: EnvironmentSettings = {
  mood: "sunny",
  sunEnabled: true,
  moonEnabled: false,
  sunElevation: 34,
  sunAzimuth: 52,
  sunSize: 1.0,
  sunColorTemp: 5500,
  starDensity: 0.12,
  starSize: 1.0,
  moonElevation: 10,
  moonAzimuth: 16,
  moonPhase: 0.38,
  moonSize: 1.35,
  moonIntensity: 1.25,
  cloudDensity: 0.45,
  cloudSpeed: 1.0,
  weather: "clear",
  thunderEnabled: false,
  lightningEnabled: false,
  rainSplashIntensity: 1.0,
  rainGroundReflectivity: 0.85,
  sunIntensity: 2.15,
  ambientIntensity: 0.78,
  ambientColor: "#dbeafe",
  sunColor: "#fff4d6",
  waterMode: "ocean",
  waveHeight: 0.42,
  waveSpeed: 1.05,
  coastalFoam: 1.0,
  waterLevelY: -0.22,
  waterOpacity: 0.88,
  waterReflectivity: 0.95,
  worldFilter: "none",
  worldFilterStrength: 1.0,
  avatarFilterStrength: 1.0,
};

const CUSTOM_ENV_PRESETS_KEY = "world_custom_env_presets_v1";

export function loadSavedEnvironmentPresets(): SavedCustomEnvironmentPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_ENV_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedCustomEnvironmentPreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveEnvironmentPresetsToStorage(presets: SavedCustomEnvironmentPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_ENV_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}



const HIDDEN_CLASSIC_ENV_PRESETS_KEY = "world_hidden_classic_env_presets_v1";

export function loadHiddenClassicPresetIds(): EnvironmentMoodId[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HIDDEN_CLASSIC_ENV_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as EnvironmentMoodId[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHiddenClassicPresetIds(ids: EnvironmentMoodId[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HIDDEN_CLASSIC_ENV_PRESETS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function kelvinToSunHex(kelvin: number): string {
  const temp = Math.max(1800, Math.min(12000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;
  if (temp <= 66) {
    r = 255;
    g = Math.max(0, Math.min(255, 99.4708025861 * Math.log(temp) - 161.1195681661));
    b = temp <= 19 ? 0 : Math.max(0, Math.min(255, 138.5177312231 * Math.log(temp - 10) - 305.0447927307));
  } else {
    r = Math.max(0, Math.min(255, 329.698727446 * Math.pow(temp - 60, -0.1332047592)));
    g = Math.max(0, Math.min(255, 288.1221695283 * Math.pow(temp - 60, -0.0755148492)));
    b = 255;
  }
  const toHex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function resolveAtmosphereFromEnvironment(env: EnvironmentSettings): ResolvedAtmosphere {
  const preset = ENVIRONMENT_MOOD_PRESETS[env.mood] ?? ENVIRONMENT_MOOD_PRESETS.sunny;
  const elevRad = THREE.MathUtils.degToRad(Math.max(-12, Math.min(85, env.sunElevation)));
  const azimRad = THREE.MathUtils.degToRad(env.sunAzimuth);

  const cosElev = Math.cos(elevRad);
  const sunDir = new THREE.Vector3(
    Math.sin(azimRad) * cosElev,
    Math.sin(elevRad),
    -Math.cos(azimRad) * cosElev,
  ).normalize();

  const moonElevRad = THREE.MathUtils.degToRad(Math.max(-12, Math.min(85, env.moonElevation ?? 10)));
  const moonAzimRad = THREE.MathUtils.degToRad(env.moonAzimuth ?? 16);
  const cosMoonElev = Math.cos(moonElevRad);
  const moonDir = new THREE.Vector3(
    Math.sin(moonAzimRad) * cosMoonElev,
    Math.sin(moonElevRad),
    -Math.cos(moonAzimRad) * cosMoonElev,
  ).normalize();

  const isOvercastOrStorm = env.weather === "overcast" || env.weather === "heavy-rain";
  const isFogWeather = env.weather === "fog";
  const isSnowWeather = env.weather === "snow";
  const isNightMood = env.mood === "moonlit" || env.mood === "sl-midnight-indigo";
  const sunVisible =
    env.sunEnabled !== undefined
      ? env.sunEnabled
      : env.moonEnabled !== undefined
        ? !env.moonEnabled
        : !isNightMood && env.sunElevation > 0;
  const moonVisible =
    env.moonEnabled !== undefined
      ? env.moonEnabled
      : env.sunEnabled !== undefined
        ? !env.sunEnabled
        : isNightMood || env.sunElevation <= 0;

  const defaultStars = isNightMood ? 0.95 : env.mood === "sunset" ? 0.45 : 0.12;
  const rawStars = env.starDensity ?? preset.defaults.starDensity ?? defaultStars;
  return {
    zenith: isOvercastOrStorm ? "#64748b" : isFogWeather ? "#94a3b8" : isSnowWeather ? "#94a3b8" : preset.zenith,
    horizon: isOvercastOrStorm ? "#94a3b8" : isFogWeather ? "#cbd5e1" : isSnowWeather ? "#e2e8f0" : preset.horizon,
    sunColor: isOvercastOrStorm ? "#cbd5e1" : (env.sunColor || preset.sunColor),
    ambientColor: isOvercastOrStorm ? "#cbd5e1" : (env.ambientColor || "#dbeafe"),
    fogColor: isOvercastOrStorm ? "#94a3b8" : isFogWeather ? "#cbd5e1" : isSnowWeather ? "#dbeafe" : preset.fogColor,
    sunDir,
    moonDir,
    sunIntensity: sunVisible
      ? (isOvercastOrStorm ? env.sunIntensity * 0.45 : isFogWeather ? env.sunIntensity * 0.42 : isSnowWeather ? env.sunIntensity * 0.65 : env.sunIntensity) *
        THREE.MathUtils.clamp((env.sunElevation + 6) / 14, 0.04, 1)
      : 0,
    moonLightIntensity: moonVisible
      ? (moonDir.y > -0.04 ? THREE.MathUtils.clamp((moonDir.y + 0.04) * 3.2, 0, 1) : 0) *
        (0.45 + 0.55 * Math.sin(THREE.MathUtils.clamp(env.moonPhase ?? 0.45, 0, 1) * Math.PI)) *
        (isOvercastOrStorm ? 0.45 : 1.15) *
        (isNightMood || env.sunElevation <= 5 ? 1.25 : 0.35) *
        (env.moonIntensity ?? 1.25)
      : 0,
    ambientIntensity: env.ambientIntensity ?? preset.ambientIntensity,
    cloudDensity: env.cloudDensity,
    cloudSpeed: env.cloudSpeed ?? 1.0,
    starDensity: isOvercastOrStorm ? rawStars * 0.15 : rawStars,
    starSize: env.starSize ?? 1.0,
    sunSize: env.sunSize ?? 1.0,
    moonPhase: env.moonPhase ?? preset.defaults.moonPhase ?? 0.45,
    moonSize: env.moonSize ?? preset.defaults.moonSize ?? 1.0,
    auroraIntensity: env.auroraIntensity,
    sunVisible,
    moonVisible,
  };
}
