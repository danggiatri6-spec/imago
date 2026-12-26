import { describe, expect, it } from "vitest";
import { createSceneManifestV2, createScenePackV2Archive, serializeWaterV2, type ScenePackWaterV2 } from "./scenePackV2";
import { createTerrainV2FromHeightfield } from "./terrainStudioV2";
import { DEFAULT_ELEVATION_RANGES } from "./terrainTextures";
import { applySceneObjectActions, decodeScenePackHeightmapFloat32, decodeScenePackSplatmapPixels, loadScenePackV2Archive, resolveSceneObjectNode } from "./scenePackV2Loader";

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
    expect(loaded.files.has("terrain/heightmap.f32")).toBe(true);
    expect(loaded.files.has("terrain/splatmap.png")).toBe(true);
  });

  it("round-trips local terrain center metadata", async () => {
    const sourceTerrain = terrain();
    sourceTerrain.centerMeters = { x: 23.75, z: -11.5 };
    sourceTerrain.footprintMeters = { minX: 20.75, maxX: 26.75, minZ: -14.5, maxZ: -8.5 };
    const manifest = createSceneManifestV2(sourceTerrain, [0, 10], environment);
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.terrain.centerMeters).toEqual({ x: 23.75, z: -11.5 });
    expect(loaded.scene.terrain.footprintMeters).toEqual({ minX: 20.75, maxX: 26.75, minZ: -14.5, maxZ: -8.5 });
  });

  it("decodes little-endian Float32 heightmaps and rejects invalid samples", async () => {
    const bytes = new ArrayBuffer(16);
    const view = new DataView(bytes);
    [0, 0.1234567, 0.5, 1].forEach((value, index) => view.setFloat32(index * 4, value, true));
    const decoded = await decodeScenePackHeightmapFloat32(new Blob([bytes]), 2);
    expect(Array.from(decoded)).toEqual([0, Math.fround(0.1234567), 0.5, 1]);

    const invalid = new ArrayBuffer(16);
    const invalidView = new DataView(invalid);
    [0, Number.NaN, 0.5, 1].forEach((value, index) => invalidView.setFloat32(index * 4, value, true));
    await expect(decodeScenePackHeightmapFloat32(new Blob([invalid]), 2)).rejects.toThrow("样本无效");
    await expect(decodeScenePackHeightmapFloat32(new Blob([bytes.slice(0, 8)]), 2)).rejects.toThrow("字节长度");
  });

  it("decodes RGB splatmap pixels into normalized beach, grass and rock weights", () => {
    const pixels = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 128, 128, 255,
      0, 0, 0, 255,
      0, 255, 0, 255,
    ]);
    const weights = decodeScenePackSplatmapPixels(pixels, 2, 2, 2);
    expect(Array.from(weights.slice(0, 3))).toEqual([1, 0, 0]);
    expect(weights[3]).toBe(0);
    expect(weights[4]).toBeCloseTo(0.5, 6);
    expect(weights[5]).toBeCloseTo(0.5, 6);
    expect(Array.from(weights.slice(6, 9))).toEqual([0, 1, 0]);
    expect(Array.from(weights.slice(9, 12))).toEqual([0, 1, 0]);
    expect(() => decodeScenePackSplatmapPixels(pixels, 1, 2, 2)).toThrow("尺寸不匹配");
  });

  it("round-trips Float32 height samples without 8-bit quantization loss", async () => {
    const sourceTerrain = terrain();
    sourceTerrain.heights[0] = 0.1234567;
    sourceTerrain.heights[1] = 0.5001234;
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    const blob = loaded.files.get("terrain/heightmap.f32");
    expect(blob).toBeTruthy();
    const view = new DataView(await blob!.arrayBuffer());
    expect(view.getFloat32(0, true)).toBeCloseTo(sourceTerrain.heights[0], 7);
    expect(view.getFloat32(4, true)).toBeCloseTo(sourceTerrain.heights[1], 7);
  });

  it("round-trips all eight active terrain material layers", async () => {
    const sourceTerrain = terrain();
    const materialLayers = [
      { index: 0 as const, name: "Sand", preset: "sand" as const, tileScale: 0.22 },
      { index: 1 as const, name: "Grass", preset: "grass" as const, tileScale: 0.2 },
      { index: 2 as const, name: "Moss", preset: "moss" as const, tileScale: 0.18 },
      { index: 3 as const, name: "Sakura", preset: "sakura" as const, tileScale: 0.18 },
      { index: 4 as const, name: "Cobble", preset: "cobble" as const, tileScale: 0.16 },
      { index: 5 as const, name: "Rock", preset: "rock" as const, tileScale: 0.16 },
      { index: 6 as const, name: "Basalt", preset: "basalt" as const, tileScale: 0.14 },
      { index: 7 as const, name: "Snow", preset: "snow" as const, tileScale: 0.12 },
    ];
    const manifest = createSceneManifestV2(
      sourceTerrain, [0, 1], environment, [], [], materialLayers, DEFAULT_ELEVATION_RANGES,
    );
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.terrain.materialLayers).toHaveLength(8);
    expect(loaded.scene.terrain.materialLayers?.[7].preset).toBe("snow");
    expect(loaded.scene.terrain.elevationRanges).toEqual(DEFAULT_ELEVATION_RANGES);
  });

  it("round-trips four PBR material layers and their referenced texture assets", async () => {
    const sourceTerrain = terrain();
    const textureAsset = {
      path: "assets/terrain-pbr/layer-0-normal.png",
      contentType: "image/png",
    };
    const materialLayers = [
      { index: 0 as const, name: "Sand", preset: "sand" as const, tileScale: 0.22, normal: textureAsset.path },
      { index: 1 as const, name: "Grass", preset: "grass" as const, tileScale: 0.2 },
      { index: 2 as const, name: "Rock", preset: "rock" as const, tileScale: 0.16 },
      { index: 3 as const, name: "Snow", preset: "snow" as const, tileScale: 0.18 },
    ];
    const manifest = createSceneManifestV2(
      sourceTerrain, [0, 1], environment, [textureAsset], [], materialLayers,
    );
    const archive = await createScenePackV2Archive(
      sourceTerrain, manifest, water,
      [{ ...textureAsset, data: new Uint8Array([10, 20, 30]) }],
    );
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.terrain.materialLayers).toHaveLength(4);
    expect(loaded.scene.terrain.materialLayers?.[0].normal).toBe(textureAsset.path);
    expect(Array.from(new Uint8Array(await loaded.files.get(textureAsset.path)!.arrayBuffer())))
      .toEqual([10, 20, 30]);
  });

  it("preserves a high-resolution mesh-baked heightmap above the editor preview resolution", async () => {
    const resolution = 1024;
    const source = new Float32Array(resolution * resolution).fill(0.25);
    source[0] = 0;
    source[1] = 1;
    source[source.length - 1] = 0.8765432;
    const highResolutionTerrain = createTerrainV2FromHeightfield(source, resolution, 256, 0);
    const manifest = createSceneManifestV2(highResolutionTerrain, [0, 100], environment);
    const archive = await createScenePackV2Archive(highResolutionTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.terrain.resolution).toBe(1024);
    const floatHeightmap = loaded.files.get("terrain/heightmap.f32");
    expect(floatHeightmap?.size).toBe(resolution * resolution * 4);
    const view = new DataView(await floatHeightmap!.arrayBuffer());
    expect(view.getFloat32(0, true)).toBeCloseTo(0, 6);
    expect(view.getFloat32(4, true)).toBeCloseTo(1, 6);
    expect(view.getFloat32((source.length - 1) * 4, true)).toBeCloseTo(0.8765432, 6);
  });

  it("round-trips extended lake, stream elevation and waterfall data", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const detailedWater = serializeWaterV2({
      ocean: { enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b", waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true },
      lakes: [{
        id: "lake-1", center: { x: 12, z: -8 }, radiusMeters: 20, radiusX: 12, radiusZ: 20,
        elevationMeters: 4.5, rippleStrength: 0.2, shallowColor: "#55bbdd", deepColor: "#124466", opacity: 0.72,
      }],
      streams: [{
        id: "stream-1", points: [{ x: -4, y: 8.25, z: 2 }, { x: 6, y: 5.5, z: 9 }],
        widthMeters: 3, flowSpeed: 1.4, foamIntensity: 0.5, shallowColor: "#33aacc", foamColor: "#ffffff", reverseFlow: true,
      }],
      waterfalls: [{
        id: "fall-1", name: "Waterfall", sourceStreamId: "stream-1",
        topX: 6, topY: 5.5, topZ: 9, bottomX: 7, bottomY: 1.5, bottomZ: 10,
        widthMeters: 3, dropHeightMeters: 4, slopeDeg: 70, flowSpeed: 2.2, mistEnabled: true, autoDetected: true,
      }],
      waterfallSlopeThresholdDeg: 52, waterfallMinDropMeters: 2.5,
    });
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, detailedWater);
    const loaded = await loadScenePackV2Archive(archive);
    const restoredWater = loaded.water as unknown as ScenePackWaterV2;
    expect(restoredWater.lakes[0]).toMatchObject({ radiusX: 12, radiusZ: 20, opacity: 0.72 });
    expect(restoredWater.streams[0].points[0]).toMatchObject({ x: -4, y: 8.25, z: 2 });
    expect(restoredWater.streams[0].reverseFlow).toBe(true);
    expect(restoredWater.waterfalls?.[0]).toMatchObject({ id: "fall-1", dropHeightMeters: 4, mistEnabled: true });
    expect(restoredWater.waterfallSlopeThresholdDeg).toBe(52);
    expect(restoredWater.waterfallMinDropMeters).toBe(2.5);
  });

  it("normalizes legacy flat ocean fields from older v2 archives", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const legacyWater = JSON.stringify({
      enabled: true,
      levelY: 3.5,
      shallowColor: "#55bbdd",
      deepColor: "#124466",
      lakes: [],
      streams: [],
    });
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, legacyWater);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.water.ocean).toMatchObject({
      enabled: true,
      levelMeters: 3.5,
      shallowColor: "#55bbdd",
      deepColor: "#124466",
      waveAmplitude: 0.4,
      waveFrequency: 1.2,
      horizonFog: true,
    });
  });

  it("rejects duplicate water IDs, zero-length streams and orphaned waterfalls", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const ocean = { enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b", waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true };
    const validLake = { id: "lake-1", center: { x: 0, z: 0 }, radiusMeters: 4, elevationMeters: 1, rippleStrength: 0.2 };
    const duplicateLakes = JSON.stringify({ ocean, lakes: [validLake, { ...validLake }], streams: [] });
    await expect(loadScenePackV2Archive(await createScenePackV2Archive(sourceTerrain, manifest, duplicateLakes)))
      .rejects.toThrow("湖泊参数无效");

    const validStream = { id: "stream-1", points: [{ x: 0, z: 0 }, { x: 4, z: 4 }], widthMeters: 2, flowSpeed: 1 };
    const duplicateStreams = JSON.stringify({ ocean, lakes: [], streams: [validStream, { ...validStream }] });
    await expect(loadScenePackV2Archive(await createScenePackV2Archive(sourceTerrain, manifest, duplicateStreams)))
      .rejects.toThrow("溪流参数无效");

    const duplicateWaterfalls = JSON.stringify({
      ocean, lakes: [], streams: [validStream],
      waterfalls: [{
        id: "fall-1", name: "Fall", sourceStreamId: "stream-1",
        topX: 0, topY: 5, topZ: 0, bottomX: 1, bottomY: 1, bottomZ: 1,
        widthMeters: 2, dropHeightMeters: 4, slopeDeg: 60, flowSpeed: 1,
        mistEnabled: true, autoDetected: false,
      }, {
        id: "fall-1", name: "Fall copy", sourceStreamId: "stream-1",
        topX: 4, topY: 5, topZ: 4, bottomX: 5, bottomY: 1, bottomZ: 5,
        widthMeters: 2, dropHeightMeters: 4, slopeDeg: 60, flowSpeed: 1,
        mistEnabled: true, autoDetected: false,
      }],
    });
    await expect(loadScenePackV2Archive(await createScenePackV2Archive(sourceTerrain, manifest, duplicateWaterfalls)))
      .rejects.toThrow("瀑布参数无效");

    const zeroLengthStream = JSON.stringify({
      ocean, lakes: [],
      streams: [{ id: "stream-1", points: [{ x: 1, z: 1 }, { x: 1, z: 1 }], widthMeters: 2, flowSpeed: 1 }],
    });
    await expect(loadScenePackV2Archive(await createScenePackV2Archive(sourceTerrain, manifest, zeroLengthStream)))
      .rejects.toThrow("溪流路径长度无效");

    const orphanedWaterfall = JSON.stringify({
      ocean, lakes: [],
      streams: [{ id: "stream-1", points: [{ x: 0, z: 0 }, { x: 4, z: 4 }], widthMeters: 2, flowSpeed: 1 }],
      waterfalls: [{
        id: "fall-1", name: "Fall", sourceStreamId: "missing-stream",
        topX: 0, topY: 5, topZ: 0, bottomX: 1, bottomY: 1, bottomZ: 1,
        widthMeters: 2, dropHeightMeters: 4, slopeDeg: 60, flowSpeed: 1,
        mistEnabled: true, autoDetected: false,
      }],
    });
    await expect(loadScenePackV2Archive(await createScenePackV2Archive(sourceTerrain, manifest, orphanedWaterfall)))
      .rejects.toThrow("瀑布参数无效");
  });

  it("rejects malformed lake and stream water data before restoring a scene", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const malformedWater = JSON.stringify({
      ocean: { enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b", waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true },
      lakes: [{ id: "bad-lake", center: { x: 0, z: 0 }, radiusMeters: -4, elevationMeters: 1, rippleStrength: 0.2 }],
      streams: [],
    });
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, malformedWater);
    await expect(loadScenePackV2Archive(archive)).rejects.toThrow("湖泊参数无效");
  });

  it("keeps legacy v2 archives without source object metadata compatible", async () => {
    const sourceTerrain = terrain();
    const manifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const archive = await createScenePackV2Archive(sourceTerrain, manifest, water);
    const loaded = await loadScenePackV2Archive(archive);
    expect(loaded.scene.sceneObjects).toBeUndefined();
    expect(loaded.sourceSceneAssets).toEqual([]);
  });

  it("rejects invalid mesh action metadata and duplicate asset declarations", async () => {
    const sourceTerrain = terrain();
    const baseManifest = createSceneManifestV2(sourceTerrain, [0, 1], environment);
    const invalidObjectManifest = {
      ...baseManifest,
      sceneObjects: [{
        nodePath: [0], name: "Tree", role: "vegetation" as const, action: "keep-object" as const,
        waterExtracted: true, triangleCount: 12, materialNames: ["Bark"],
        boundsMeters: { x: 1, y: 2, z: 1 },
      }],
    };
    const invalidObjectArchive = await createScenePackV2Archive(
      sourceTerrain, invalidObjectManifest, water,
    );
    await expect(loadScenePackV2Archive(invalidObjectArchive)).rejects.toThrow("对象分类清单无效");

    const asset = { path: "assets/source.glb", contentType: "model/gltf-binary" };
    const duplicateAssetManifest = {
      ...baseManifest,
      assets: [asset, asset],
    };
    await expect(createScenePackV2Archive(
      sourceTerrain, duplicateAssetManifest, water,
      [{ ...asset, data: new Uint8Array([1, 2, 3]) }],
    )).rejects.toThrow("重复路径");
  });

  it("rejects a corrupt or non-ZIP archive", async () => {
    await expect(loadScenePackV2Archive(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow("不是有效的 Scene Pack ZIP");
  });

  it("resolves saved node paths and safely returns null for stale paths", () => {
    const root = { id: "root", children: [{ id: "a", children: [{ id: "b", children: [] }] }] };
    expect(resolveSceneObjectNode(root, { nodePath: [0, 0] })?.id).toBe("b");
    expect(resolveSceneObjectNode(root, { nodePath: [4, 0] })).toBeNull();
  });
  it("hides only water meshes that were successfully extracted", () => {
    const root = { visible: true, children: [
      { visible: true, children: [] },
      { visible: true, children: [] },
      { visible: true, children: [] },
    ] };
    const summary = applySceneObjectActions(root, [
      { nodePath: [0], name: "LakeSurface", role: "water", action: "extract-water", waterExtracted: true, triangleCount: 20, materialNames: [], boundsMeters: { x: 10, y: 0, z: 8 } },
      { nodePath: [1], name: "Waterfall", role: "water", action: "extract-water", triangleCount: 20, materialNames: [], boundsMeters: { x: 4, y: 5, z: 2 } },
    ]);
    expect(root.children[0].visible).toBe(false);
    expect(root.children[1].visible).toBe(true);
    expect(summary.hiddenExtractedWater).toBe(1);
    expect(summary.visibleObjects).toBe(1);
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
    expect(summary).toEqual({ hiddenBakedTerrain: 1, visibleObjects: 1, hiddenExtractedWater: 0, unresolvedObjects: 1 });
  });
});
