import { describe, expect, it } from "vitest";
import {
  createSceneManifestV2,
  createScenePackV2Archive,
  editorToSourceXZ,
  editorToSourceTerrainFootprint,
  sourceToEditorXZ,
  sourceToEditorTerrainFootprint,
  transformSceneLengthToEditor,
  transformSceneLengthToSource,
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
  it("round-trips source GLB coordinates and dimensions through editor fitting", () => {
    const transform = { scale: 1.25, centerX: 42, centerZ: -18 };
    const sourcePoint = { x: 67.5, z: 31.25 };
    const editorPoint = sourceToEditorXZ(sourcePoint, transform);
    expect(editorPoint).toEqual({ x: 31.875, z: 61.5625 });
    expect(editorToSourceXZ(editorPoint, transform)).toEqual(sourcePoint);
    expect(transformSceneLengthToSource(transformSceneLengthToEditor(24, transform), transform)).toBeCloseTo(24);
  });

  it("round-trips local rectangular terrain footprints through source/editor fitting", () => {
    const transform = { scale: 1.25, centerX: 42, centerZ: -18 };
    const sourceFootprint = { minX: 40, maxX: 48, minZ: -22, maxZ: -10 };
    const editorFootprint = sourceToEditorTerrainFootprint(sourceFootprint, transform);
    expect(editorFootprint).toEqual({ minX: -2.5, maxX: 7.5, minZ: -5, maxZ: 10 });
    expect(editorToSourceTerrainFootprint(editorFootprint, transform)).toEqual(sourceFootprint);
    expect(() => sourceToEditorTerrainFootprint(
      { minX: 1, maxX: 1, minZ: 0, maxZ: 2 }, transform,
    )).toThrow("地形覆盖范围无效");
  });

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

  it("persists a non-origin terrain patch center and keeps legacy origin implicit", () => {
    const terrain = createTerrain();
    terrain.centerMeters = { x: 18.5, z: -42.25 };
    terrain.footprintMeters = { minX: 16.5, maxX: 20.5, minZ: -44.25, maxZ: -40.25 };
    const manifest = createSceneManifestV2(terrain, [0, 4], environment);
    expect(manifest.terrain.centerMeters).toEqual({ x: 18.5, z: -42.25 });
    expect(manifest.terrain.footprintMeters).toEqual({ minX: 16.5, maxX: 20.5, minZ: -44.25, maxZ: -40.25 });
    expect(() => serializeSceneV2({ ...manifest, terrain: { ...manifest.terrain, footprintMeters: { minX: 1, maxX: 1, minZ: 0, maxZ: 2 } } })).toThrow("地形尺寸或高度范围无效");
    expect(() => serializeSceneV2({ ...manifest, terrain: { ...manifest.terrain, footprintMeters: { minX: -130, maxX: -120, minZ: -2, maxZ: 2 } } })).toThrow("地形尺寸或高度范围无效");
    expect(() => serializeSceneV2({ ...manifest, terrain: { ...manifest.terrain, heightRangeMeters: [0, Number.POSITIVE_INFINITY] } })).toThrow("地形尺寸或高度范围无效");
    expect(() => serializeSceneV2({ ...manifest, terrain: { ...manifest.terrain, centerMeters: { x: Number.NaN, z: 0 } } })).toThrow("地形尺寸或高度范围无效");
    expect(createSceneManifestV2(createTerrain(), [0, 4], environment).terrain.centerMeters).toBeUndefined();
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


describe("Scene Pack v2 canonical water runtime", () => {
  it("exports lake and stream query bodies in the Viewer Z-up coordinate frame", () => {
    const json = JSON.parse(serializeWaterV2({
      ocean: {
        enabled: true, levelMeters: 20, shallowColor: "#38c9c0", deepColor: "#06466b",
        waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
      },
      lakes: [{
        id: "lake-01", center: { x: 12, z: -8 }, radiusMeters: 30,
        radiusX: 24, radiusZ: 18, elevationMeters: 26, rippleStrength: 0.4,
      }],
      streams: [{
        id: "stream-01",
        points: [{ x: 0, z: 0, y: 24 }, { x: 10, z: -5, y: 22 }],
        widthMeters: 6, flowSpeed: 2.5, foamIntensity: 0.3,
      }],
    }));

    expect(json.runtime.schemaVersion).toBe(1);
    expect(json.runtime.coordinateSystem).toBe("inrealm_z_up");
    expect(json.runtime.bodies).toHaveLength(3);
    expect(json.runtime.bodies[0]).toMatchObject({
      id: "ocean-global", type: "ocean", surfaceElevationZ: 20, boundary: { kind: "global" },
    });
    expect(json.runtime.bodies[1]).toMatchObject({
      id: "lake-01", type: "lake", surfaceElevationZ: 26,
      boundary: { kind: "ellipse", centerX: 12, centerY: 8, radiusX: 24, radiusY: 18 },
    });
    expect(json.runtime.bodies[2]).toMatchObject({
      id: "stream-01", type: "stream", surfaceElevationZ: 24,
      boundary: {
        kind: "river-spline",
        points: [
          { x: 0, y: 0, surfaceElevationZ: 24, widthMeters: 6, flowSpeedMps: 2.5 },
          { x: 10, y: 5, surfaceElevationZ: 22, widthMeters: 6, flowSpeedMps: 2.5 },
        ],
      },
    });
    expect(json.lakes[0].id).toBe("lake-01");
    expect(json.streams[0].id).toBe("stream-01");
  });

  it("honors reversed river flow and omits disabled global ocean", () => {
    const json = JSON.parse(serializeWaterV2({
      ocean: {
        enabled: false, levelMeters: 20, shallowColor: "#38c9c0", deepColor: "#06466b",
        waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
      },
      lakes: [],
      streams: [{
        id: "reverse-stream", points: [{ x: 0, z: 0, y: 2 }, { x: 8, z: 0, y: 1 }],
        widthMeters: 3, flowSpeed: 1.25, foamIntensity: 0.2, reverseFlow: true,
      }],
    }));
    expect(json.runtime.bodies).toHaveLength(1);
    expect(json.runtime.bodies[0].boundary.points[0]).toMatchObject({
      x: 8, y: 0, surfaceElevationZ: 1,
    });
    expect(json.runtime.bodies[0].boundary.points[1]).toMatchObject({
      x: 0, y: 0, surfaceElevationZ: 2,
    });
  });

  it("rejects malformed water geometry before it enters the archive", () => {
    expect(() => serializeWaterV2({
      ocean: {
        enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b",
        waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
      },
      lakes: [{
        id: "bad-lake", center: { x: 0, z: 0 }, radiusMeters: 0,
        elevationMeters: 0, rippleStrength: 0.2,
      }],
      streams: [],
    })).toThrow("湖泊水体数据无效");

    expect(() => serializeWaterV2({
      ocean: {
        enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b",
        waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
      },
      lakes: [],
      streams: [{
        id: "bad-stream", points: [{ x: 1, z: 1 }, { x: 1, z: 1 }],
        widthMeters: 0, flowSpeed: 1, foamIntensity: 0.2,
      }],
    })).toThrow("溪流水体数据无效");
  });

  it("exports waterfall curtains in canonical Viewer coordinates", () => {
    const json = JSON.parse(serializeWaterV2({
      ocean: {
        enabled: false, levelMeters: 20, shallowColor: "#38c9c0", deepColor: "#06466b",
        waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
      },
      lakes: [],
      streams: [],
      waterfalls: [{
        id: "fall-01", name: "Falls", sourceStreamId: "stream-01",
        topX: 10, topY: 30, topZ: -4,
        bottomX: 10.2, bottomY: 24, bottomZ: -4.1,
        widthMeters: 5, dropHeightMeters: 6, slopeDeg: 89,
        flowSpeed: 2.2, mistEnabled: true, autoDetected: true,
      }],
    }));
    expect(json.runtime.waterfalls).toHaveLength(1);
    expect(json.runtime.waterfalls[0]).toMatchObject({
      id: "fall-01", sourceStreamId: "stream-01",
      top: { x: 10, y: 4, z: 30 },
      bottom: { x: 10.2, y: 4.1, z: 24 },
      widthMeters: 5, dropHeightMeters: 6, flowSpeedMps: 2.2, mistEnabled: true,
    });
  });

  it("rejects invalid waterfall geometry and duplicate waterfall IDs", () => {
    const base = {
      id: "fall-01", name: "Falls",
      topX: 0, topY: 12, topZ: 0,
      bottomX: 0, bottomY: 8, bottomZ: 0,
      widthMeters: 4, dropHeightMeters: 4, slopeDeg: 90,
      flowSpeed: 1.5, mistEnabled: true, autoDetected: false,
    };
    const ocean = {
      enabled: false, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b",
      waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
    };
    expect(() => serializeWaterV2({
      ocean, lakes: [], streams: [],
      waterfalls: [{ ...base, topY: 6 }],
    })).toThrow("瀑布幕布数据无效");
    expect(() => serializeWaterV2({
      ocean, lakes: [], streams: [],
      waterfalls: [base, { ...base }],
    })).toThrow("水体 ID 为空或重复");
  });

  it("rejects duplicate water body IDs and non-finite ocean level", () => {
    const ocean = {
      enabled: true, levelMeters: 0, shallowColor: "#38c9c0", deepColor: "#06466b",
      waveAmplitude: 0.4, waveFrequency: 1.2, horizonFog: true,
    };
    const lake = {
      id: "same-id", center: { x: 0, z: 0 }, radiusMeters: 8,
      elevationMeters: 2, rippleStrength: 0.3,
    };
    expect(() => serializeWaterV2({
      ocean, lakes: [lake], streams: [{
        id: "same-id", points: [{ x: 0, z: 0 }, { x: 8, z: 0 }],
        widthMeters: 3, flowSpeed: 1, foamIntensity: 0.2,
      }],
    })).toThrow("水体 ID 为空或重复");

    expect(() => serializeWaterV2({
      ocean: { ...ocean, levelMeters: Number.NaN }, lakes: [], streams: [],
    })).toThrow("海平面高度无效");
  });
});
