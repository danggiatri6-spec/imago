/**
 * Zero-script (No-LSL) declarative JSON behavior specification for
 * Second Life seller exhibits (houses, doors, windows, foliage & lights).
 */

export type ExhibitBehaviorConfig =
  | {
      type: "door_hinge";
      targetMeshName: string;
      axis: "x" | "y" | "z";
      openAngleDeg: number; // default 90
      autoCloseSec?: number; // default 5, 0 = stay open
      soundPreset?: "wood_creak" | "modern_soft" | "none";
    }
  | {
      type: "door_slide";
      targetMeshName: string;
      axis: "x" | "y" | "z";
      slideDistanceMeters: number; // default 1.1
      autoCloseSec?: number;
      soundPreset?: "slide_glass" | "none";
    }
  | {
      type: "window_privacy";
      targetMeshName: string;
      modes: Array<"clear" | "frosted" | "opaque">;
    }
  | {
      type: "light_toggle";
      targetMeshName: string;
      defaultOn: boolean;
      colorHex: string;
      intensity: number; // 0.5 ~ 3.0
      emissiveBoost: number;
    }
  | {
      type: "wind_sway";
      targetMeshNames: string[];
      strength: "gentle" | "medium" | "breeze";
      particles?: "none" | "petals" | "autumn_leaves" | "fireflies";
    }
  | {
      type: "texture_variants";
      targetMeshName: string;
      label: string;
      variants: Array<{
        id: string;
        name: string;
        textureUrl: string;
      }>;
    }
  | {
      type: "ambient_sound";
      preset: "birds" | "wind_forest" | "stream" | "fireplace";
      radiusMeters: number;
    };

export interface DetectedExhibitParts {
  doors: string[];
  windows: string[];
  foliage: string[];
  lights: string[];
}

const DOOR_REGEX = /door|gate|entry|sliding_door/i;
const WINDOW_REGEX = /window|glass|blind|curtain/i;
const FOLIAGE_REGEX = /leaf|leaves|foliage|flower|petal|grass|bush/i;
const LIGHT_REGEX = /lamp|light|chandelier|lantern|fireplace/i;

/**
 * Automatically scans GLB/DAE mesh and material names to detect interactive
 * house and landscape parts without requiring sellers to write any LSL script.
 */
export function detectExhibitPartsFromNames(names: readonly string[]): DetectedExhibitParts {
  const doors = new Set<string>();
  const windows = new Set<string>();
  const foliage = new Set<string>();
  const lights = new Set<string>();

  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    if (DOOR_REGEX.test(name)) doors.add(name);
    else if (WINDOW_REGEX.test(name)) windows.add(name);
    else if (FOLIAGE_REGEX.test(name)) foliage.add(name);
    else if (LIGHT_REGEX.test(name)) lights.add(name);
  }

  return {
    doors: [...doors],
    windows: [...windows],
    foliage: [...foliage],
    lights: [...lights],
  };
}

/**
 * Builds default zero-script JSON behaviors from detected parts for one-click enablement.
 */
export function buildDefaultExhibitBehaviors(parts: DetectedExhibitParts): ExhibitBehaviorConfig[] {
  const configs: ExhibitBehaviorConfig[] = [];

  for (const door of parts.doors) {
    if (/sliding/i.test(door)) {
      configs.push({
        type: "door_slide",
        targetMeshName: door,
        axis: "x",
        slideDistanceMeters: 1.1,
        autoCloseSec: 5,
        soundPreset: "slide_glass",
      });
    } else {
      configs.push({
        type: "door_hinge",
        targetMeshName: door,
        axis: "y",
        openAngleDeg: 90,
        autoCloseSec: 5,
        soundPreset: "modern_soft",
      });
    }
  }

  for (const win of parts.windows) {
    configs.push({
      type: "window_privacy",
      targetMeshName: win,
      modes: ["clear", "frosted", "opaque"],
    });
  }

  if (parts.foliage.length > 0) {
    configs.push({
      type: "wind_sway",
      targetMeshNames: parts.foliage,
      strength: "gentle",
      particles: "none",
    });
  }

  for (const light of parts.lights) {
    configs.push({
      type: "light_toggle",
      targetMeshName: light,
      defaultOn: true,
      colorHex: "#ffd8a8",
      intensity: 1.6,
      emissiveBoost: 0.8,
    });
  }

  return configs;
}
