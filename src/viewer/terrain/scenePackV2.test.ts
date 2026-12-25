import { describe, expect, it } from "vitest";
import {
  createSceneManifestV2,
  createScenePackV2Archive,
  serializeSceneV2,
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

  it("rejects terrain data that does not match the manifest resolution or footprint", async () => {
    const terrain = createTerrain();
    const scene = createSceneManifestV2(terrain, [0, 4], environment);
    const mismatchedResolution = {
      ...scene,
      terrain: { ...scene.terrain, resolution: 512 },
    };
    await expect(createScenePackV2Archive(
      terrain, mismatchedResolution, water,
    )).rejects.toThrow("分辨率或尺寸不一致");

    const mismatchedSize = {
      ...scene,
      terrain: { ...scene.terrain, sizeMeters: 128 },
    };
    await expect(createScenePackV2Archive(
      terrain, mismatchedSize, water,
    )).rejects.toThrow("分辨率或尺寸不一致");
  });

  it("rejects malformed height and splat samples before encoding", async () => {
    const terrain = createTerrain();
    const scene = createSceneManifestV2(terrain, [0, 4], environment);
    terrain.heights[0] = Number.NaN;
    await expect(createScenePackV2Archive(terrain, scene, water)).rejects.toThrow("高度样本");

    const secondTerrain = createTerrain();
    secondTerrain.splatWeights[0] = -0.1;
    await expect(createScenePackV2Archive(
      secondTerrain, createSceneManifestV2(secondTerrain, [0, 4], environment), water,
    )).rejects.toThrow("材质权重样本");
  });

  it("rejects PBR material layers that reference undeclared texture assets", () => {
    const terrain = createTerrain();
    const materialLayers = [
      { index: 0 as const, name: "Sand", preset: "sand" as const, tileScale: 0.22, normal: "assets/missing-normal.png" },
      { index: 1 as const, name: "Grass", preset: "grass" as const, tileScale: 0.2 },
      { index: 2 as const, name: "Rock", preset: "rock" as const, tileScale: 0.16 },
      { index: 3 as const, name: "Snow", preset: "snow" as const, tileScale: 0.18 },
    ];
    const manifest = createSceneManifestV2(
      terrain, [0, 4], environment, [], [], materialLayers,
    );
    expect(() => serializeSceneV2(manifest)).toThrow("PBR 材质贴图引用不存在");
  });

  it("rejects unsafe source asset paths and mismatched content types", async () => {
    const terrain = createTerrain();
    const unsafePath = "assets/../outside.glb";
    const unsafeScene = createSceneManifestV2(terrain, [0, 4], environment, [
      { path: unsafePath, contentType: "model/gltf-binary" },
    ]);
    await expect(createScenePackV2Archive(
      terrain, unsafeScene, water,
      [{ path: unsafePath, contentType: "model/gltf-binary", data: new Uint8Array([1]) }],
    )).rejects.toThrow("资源清单无效");

    const declared = createSceneManifestV2(terrain, [0, 4], environment, [
      { path: "assets/source.glb", contentType: "model/gltf-binary" },
    ]);
    await expect(createScenePackV2Archive(
      terrain, declared, water,
      [{ path: "assets/source.glb", contentType: "image/png", data: new Uint8Array([1]) }],
    )).rejects.toThrow("资源与归档内资源不一致");
  });

  it("keeps old v2 manifests valid when no extra assets are provided", async () => {
    const terrain = createTerrain();
    const scene = createSceneManifestV2(terrain, [0, 4], environment);
    expect(scene.assets).toBeUndefined();
    await expect(createScenePackV2Archive(terrain, scene, water)).resolves.toBeInstanceOf(Blob);
  });
});
