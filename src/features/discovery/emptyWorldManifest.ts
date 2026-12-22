import type { WorldSceneManifest } from "../../types";

/** Neutral scene defaults used only when a real world has no optional scene overrides. */
export const EMPTY_WORLD_SCENE: WorldSceneManifest = {
  skyColor: "#101614",
  fogColor: "#101614",
  ambientIntensity: 0.72,
  spawnPoint: { x: 0, y: 1.7, z: 8.5 },
  cameraTarget: { x: 0, y: 1.4, z: 0 },
  bounds: { minX: -46, maxX: 46, minZ: -46, maxZ: 46, floorY: 1.7 },
  primitives: [],
};
