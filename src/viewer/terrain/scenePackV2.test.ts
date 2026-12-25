import { describe, expect, it } from "vitest";
import { createScenePackV2Archive, type ScenePackSceneV2 } from "./scenePackV2";
import type { TerrainV2Data } from "./terrainStudioV2";

function sampleTerrain(): TerrainV2Data {
  const count = 256 * 256;
  return {
    resolution: 256,
    sizeMeters: 256,
    seed: 7,
    preset: "coral-island",
    heights: new Float32Array(count),
    splatWeights: new Float32Array(count * 3),
  };
}

function sampleScene(): ScenePackSceneV2 {
  return {
    version: 2,
    terrain: {
      sizeMeters: 256,
      heightRangeMeters: [0, 100],
      heightmap: "terrain/heightmap.png",
      splatmap: "terrain/splatmap.png",
      resolution: 256,
    },
    water: "water/water.json",
    environment: { skySource: "sl-native", weather: "clear", timeOfDay: 12, fogDensity: 0.1 },
    assets: [{ path: "assets/models/house.glb", contentType: "model/gltf-binary" }],
  };
}

describe("Scene Pack v2 asset archive", () => {
  it("includes every declared model file in the ZIP", async () => {
    const archive = await createScenePackV2Archive(
      sampleTerrain(),
      sampleScene(),
      JSON.stringify({ ocean: { enabled: true }, lakes: [], streams: [] }),
      [{
        path: "assets/models/house.glb",
        contentType: "model/gltf-binary",
        data: new Uint8Array([0x67, 0x6c, 0x54, 0x46]),
      }],
    );
    const bytes = new Uint8Array(await archive.arrayBuffer());
    const zipText = new TextDecoder().decode(bytes);
    expect(zipText).toContain("assets/models/house.glb");
    expect(zipText).toContain('"assets"');
  });

  it("rejects a manifest that declares a model without supplying its bytes", async () => {
    await expect(createScenePackV2Archive(
      sampleTerrain(),
      sampleScene(),
      JSON.stringify({ ocean: { enabled: true }, lakes: [], streams: [] }),
    )).rejects.toThrow("资产声明与实际文件数量不一致");
  });

  it("rejects non-model and traversal asset paths", async () => {
    const scene = sampleScene();
    scene.assets = [{ path: "assets/models/../escape.glb", contentType: "model/gltf-binary" }];
    await expect(createScenePackV2Archive(
      sampleTerrain(),
      scene,
      "{}",
      [{ path: "assets/models/../escape.glb", contentType: "model/gltf-binary", data: new Uint8Array([1]) }],
    )).rejects.toThrow("资产路径或类型无效");
  });
});
