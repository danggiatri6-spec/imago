import { describe, expect, it } from "vitest";
import { createSceneManifestV2, createScenePackV2Archive, serializeWaterV2 } from "./scenePackV2";
import { createTerrainV2FromHeightfield } from "./terrainStudioV2";
import { applySceneObjectActions, loadScenePackV2Archive, resolveSceneObjectNode } from "./scenePackV2Loader";

const environment = { skySource: "sl-native" as const, weather: "clear" as const, timeOfDay: 12, fogDensity: 0.01 };
const water = serializeWaterV2({
  ocean: { enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b", waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true },
  lakes: [], streams: [],
});
function terrain() {
  return createTerrainV2FromHeightfield(new Float32Array(256 * 256).fill(0.25), 256, 256, 0);
}

describe("Scene Pack v2 loader", () => {
  it("round-trips terrain metadata, water and a self-contained GLB asset", async () => {
    const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]);
    const asset = { path: "assets/source-scene.glb", contentType: "model/gltf-binary", data: glb };
    const sceneObjects = [{
      nodePath: [0, 1, 2], name: "Pine_Tree", role: "vegetation" as const, action: "keep-object" as const,
      triangleCount: 20, materialNames: ["Bark"], boundsMeters: { x: 2, y: 6, z: 2 },
    }];
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 10], environment, [
      { path: asset.path, contentType: asset.contentType },
    ], sceneObjects);
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water, [asset]);
    const loaded = await loadScenePackV2Archive(archive);

    expect(loaded.scene.version).toBe(2);
    expect(loaded.scene.sceneObjects).toEqual(sceneObjects);
    expect(loaded.water.ocean).toBeTruthy();
    expect(loaded.sourceSceneAssets).toHaveLength(1);
    expect([...new Uint8Array(await loaded.sourceSceneAssets[0].blob.arrayBuffer())]).toEqual([...glb]);
    expect(loaded.files.has("terrain/heightmap.png")).toBe(true);
    expect(loaded.files.has("terrain/splatmap.png")).toBe(true);
  });

  it("keeps legacy v2 archives without source object metadata compatible", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.sceneObjects).toBeUndefined();
    expect(loaded.sourceSceneAssets).toEqual([]);
  });

  it("rejects a corrupt or non-ZIP archive", async () => {
    await expect(loadScenePackV2Archive(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow("不是有效的 Scene Pack ZIP");
  });

  it("resolves saved node paths and safely returns null for stale paths", () => {
    const root = { id: "root", children: [{ id: "a", children: [{ id: "b", children: [] }] }] };
    expect(resolveSceneObjectNode(root, { nodePath: [0, 0] })?.id).toBe("b");
    expect(resolveSceneObjectNode(root, { nodePath: [4, 0] })).toBeNull();
  });
  it("hides baked source terrain but restores non-terrain objects", () => {
    const root = { visible: true, children: [
      { visible: true, children: [] },
      { visible: true, children: [] },
    ] };
    const summary = applySceneObjectActions(root, [
      { nodePath: [0], name: "Ground", role: "terrain", action: "bake-terrain", triangleCount: 2, materialNames: [], boundsMeters: { x: 1, y: 1, z: 1 } },
      { nodePath: [1], name: "Tree", role: "vegetation", action: "keep-object", triangleCount: 2, materialNames: [], boundsMeters: { x: 1, y: 2, z: 1 } },
      { nodePath: [9], name: "Missing", role: "building", action: "keep-object", triangleCount: 2, materialNames: [], boundsMeters: { x: 1, y: 1, z: 1 } },
    ]);
    expect(root.children[0].visible).toBe(false);
    expect(root.children[1].visible).toBe(true);
    expect(summary).toEqual({ hiddenBakedTerrain: 1, visibleObjects: 1, unresolvedObjects: 1 });
  });
});
