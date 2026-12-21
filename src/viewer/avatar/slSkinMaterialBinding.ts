import * as THREE from "three";
import type { SlSkinSlots } from "./SlShapeAndSkinEditor";

export type SlSkinZoneId = "head" | "upper" | "lower";

const ZONE_PATTERNS: Record<SlSkinZoneId, RegExp> = {
  head: /head|face|neck|eye|ear|jaw|brow|lash/i,
  upper: /torso|chest|spine|shoulder|upper.?arm|lower.?arm|arm|hand|wrist/i,
  lower: /pelvis|hip|thigh|upper.?leg|lower.?leg|knee|ankle|foot|feet|lower[ _-]?(body|torso|part)/i,
};

/** Resolve only unambiguous SL body regions; generic "body"/"skin" labels are not guessed. */
export function resolveSlSkinZone(
  meshName: string,
  materialName = "",
  userData?: Record<string, unknown>,
): SlSkinZoneId | null {
  const explicit = userData?.slSkinZone ?? userData?.skinZone;
  if (explicit === "head" || explicit === "upper" || explicit === "lower") return explicit;
  const label = `${meshName} ${materialName}`;
  const matches = (Object.keys(ZONE_PATTERNS) as SlSkinZoneId[]).filter((zone) => ZONE_PATTERNS[zone].test(label));
  return matches.length === 1 ? matches[0] : null;
}

type OriginalMaterialState = {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
  aoMap: THREE.Texture | null;
  roughness: number;
  metalness: number;
  color: THREE.Color;
};

const MAP_CHANNELS = [
  ["albedoUrl", "map", true],
  ["normalUrl", "normalMap", false],
  ["roughnessUrl", "roughnessMap", false],
  ["metallicUrl", "metalnessMap", false],
  ["aoUrl", "aoMap", false],
] as const;

export interface SlSkinMaterialBinding {
  apply(slots: SlSkinSlots): void;
  dispose(): void;
}

/**
 * Applies SL BOM Head/Upper/Lower PBR maps to matching Bento materials.
 * Original GLTF maps are restored when a slot is cleared or the binding is disposed.
 */
export function createSlSkinMaterialBinding(
  root: THREE.Object3D,
  textureLoader = new THREE.TextureLoader(),
): SlSkinMaterialBinding {
  const originals = new Map<THREE.Material, OriginalMaterialState>();
  const loaded = new Set<THREE.Texture>();
  let generation = 0;
  let disposed = false;

  const remember = (material: THREE.Material): OriginalMaterialState => {
    const existing = originals.get(material);
    if (existing) return existing;
    const std = material as THREE.MeshStandardMaterial;
    const state: OriginalMaterialState = {
      map: std.map ?? null,
      normalMap: std.normalMap ?? null,
      roughnessMap: std.roughnessMap ?? null,
      metalnessMap: std.metalnessMap ?? null,
      aoMap: std.aoMap ?? null,
      roughness: std.roughness ?? 1,
      metalness: std.metalness ?? 0,
      color: std.color?.clone() ?? new THREE.Color("#ffffff"),
    };
    originals.set(material, state);
    return state;
  };

  const restore = (material: THREE.Material) => {
    const std = material as THREE.MeshStandardMaterial;
    const state = originals.get(material);
    if (!state) return;
    std.map = state.map;
    std.normalMap = state.normalMap;
    std.roughnessMap = state.roughnessMap;
    std.metalnessMap = state.metalnessMap;
    std.aoMap = state.aoMap;
    std.roughness = state.roughness;
    std.metalness = state.metalness;
    std.color.copy(state.color);
    std.needsUpdate = true;
  };

  const clearLoaded = () => {
    for (const texture of loaded) texture.dispose();
    loaded.clear();
  };

  const apply = (slots: SlSkinSlots) => {
    if (disposed) return;
    generation += 1;
    const currentGeneration = generation;
    clearLoaded();
    const roughness = THREE.MathUtils.clamp((slots.params?.skinRoughness ?? 52) / 100, 0.05, 1);
    const metallic = THREE.MathUtils.clamp((slots.params?.skinMetallic ?? 2) / 100, 0, 1);

    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => {
        if (!(material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
        const std = material as THREE.MeshStandardMaterial;
        const zone = resolveSlSkinZone(mesh.name, std.name, { ...mesh.userData, ...std.userData });
        if (!zone) return;
        const original = remember(std);
        restore(std);
        std.roughness = roughness;
        std.metalness = metallic;
        const maps = slots.pbr?.[zone];
        const legacyAlbedo = zone === "head" ? slots.headDataUrl : zone === "upper" ? slots.upperDataUrl : slots.lowerDataUrl;

        for (const [slotKey, materialKey, srgb] of MAP_CHANNELS) {
          const url = slotKey === "albedoUrl" ? (maps?.albedoUrl ?? legacyAlbedo) : maps?.[slotKey];
          if (!url) continue;
          const texture = textureLoader.load(url, (ready) => {
            if (disposed || currentGeneration !== generation) {
              ready.dispose();
              return;
            }
            const target = std as unknown as Record<string, unknown>;
            target[materialKey] = ready;
            if (materialKey === "map") std.color.set("#ffffff");
            std.needsUpdate = true;
          });
          texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          texture.flipY = false;
          loaded.add(texture);
          // TextureLoader mutates the returned texture after onLoad; retain it for deterministic disposal.
          const target = std as unknown as Record<string, unknown>;
          target[materialKey] = texture;
          if (materialKey === "map") std.color.set("#ffffff");
        }
        std.needsUpdate = true;
        void original;
      });
    });
  };

  return {
    apply,
    dispose() {
      if (disposed) return;
      disposed = true;
      generation += 1;
      clearLoaded();
      for (const material of originals.keys()) restore(material);
      originals.clear();
    },
  };
}
