import { describe, expect, it } from "vitest";
import {
  createSceneManifestV2,
  createScenePackV2Archive,
  serializeWaterV2,
  type ScenePackEnvironmentV2,
} from "./scenePackV2";
import { createTerrainV2FromHeightfield } from "./terrainStudioV2";

const environment: ScenePackEnvironmentV2 = {
  skySource: "sl-native",
  weather: "clear",
  timeOfDay: 12,
  fogDensity: 0.01,
};

function createTerrain() {
  return createTerrainV2FromHeightfield(new Float32Array(256 * 256).fill(4), 256, 256, 0);
}

const water = serializeWaterV2({
  ocean: {
    enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b",
    waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
  },
  lakes: [],
  streams: [],
});

describe("Scene Pack v2 source assets", () => {
  it("declares and archives a self-contained source GLB without changing legacy manifests", async () => {
    const terrain = createTerrain();
    const glbBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00]);
    const assets = [{
      path: "assets/source-scene.glb",
      contentType: "model/gltf-binary",
      data: glbBytes,
    }];
    const sceneObjects = [{
      nodePath: [0, 2], name: "Pine_Tree", role: "vegetation" as const, action: "keep-object" as const,
      triangleCount: 128, materialNames: ["Bark", "Leaves"], boundsMeters: { x: 2, y: 8, z: 2 },
    }];
    const scene = createSceneManifestV2(terrain, [0, 4], environment, assets.map(({ path, contentType }) => ({ path, contentType })), sceneObjects);
    expect(scene.assets).toEqual([{ path: "assets/source-scene.glb", contentType: "model/gltf-binary" }]);
    expect(scene.sceneObjects).toEqual(sceneObjects);

    const archive = await createScenePackV2Archive(terrain, scene, water, assets);
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const archiveText = new TextDecoder().decode(bytes);
    expect(archiveText).toContain("assets/source-scene.glb");
    expect(archiveText).toContain("scene.json");
    expect(bytes).toContain(0x67);
    expect(bytes).toContain(0x46);
  });

  it("rejects manifests whose declared source assets are absent", async () => {
    const terrain = createTerrain();
    const scene = createSceneManifestV2(terrain, [0, 4], environment, [
      { path: "assets/source-scene.glb", contentType: "model/gltf-binary" },
    ]);
    await expect(createScenePackV2Archive(terrain, scene, water)).rejects.toThrow("资源与归档内资源不一致");
  });

  it("keeps old v2 manifests valid when no extra assets are provided", async () => {
    const terrain = createTerrain();
    const scene = createSceneManifestV2(terrain, [0, 4], environment);
    expect(scene.assets).toBeUndefined();
    await expect(createScenePackV2Archive(terrain, scene, water)).resolves.toBeInstanceOf(Blob);
  });
});
