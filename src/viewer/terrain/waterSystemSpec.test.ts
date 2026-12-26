import { describe, expect, it } from "vitest";
import { sampleSceneWaterSurface, type SceneWaterSystemState } from "./waterSystemSpec";

const emptyWater: SceneWaterSystemState = {
  version: 1,
  lakes: [],
  streams: [],
  waterfalls: [],
  waterfallSlopeThresholdDeg: 35,
  waterfallMinDropMeters: 1.5,
};

describe("sampleSceneWaterSurface", () => {
  it("samples an elliptical lake and rejects points outside its shoreline", () => {
    const state: SceneWaterSystemState = {
      ...emptyWater,
      lakes: [{
        id: "lake-a", name: "Lake A", centerX: 10, centerZ: 20,
        radiusX: 5, radiusZ: 2, waterLevelY: 3.25,
        shallowColor: "#65cce0", deepColor: "#176b8a", opacity: 0.8,
      }],
    };
    expect(sampleSceneWaterSurface(14, 20, state)).toMatchObject({ type: "lake", id: "lake-a", levelY: 3.25 });
    expect(sampleSceneWaterSurface(16, 20, state)).toBeNull();
  });

  it("interpolates stream height and respects its width", () => {
    const state: SceneWaterSystemState = {
      ...emptyWater,
      streams: [{
        id: "stream-a", name: "Stream A",
        points: [{ x: 0, y: 4, z: 0 }, { x: 10, y: 2, z: 0 }],
        widthMeters: 2, flowSpeed: 1.8, shallowColor: "#6ed7e8", foamColor: "#ffffff",
      }],
    };
    expect(sampleSceneWaterSurface(5, 0.5, state)).toMatchObject({
      type: "stream", id: "stream-a", levelY: 3, flowSpeed: 1.8,
    });
    expect(sampleSceneWaterSurface(5, 1.1, state)).toBeNull();
  });

  it("samples the rendered curved Catmull-Rom centerline rather than only control-point chords", () => {
    const state: SceneWaterSystemState = {
      ...emptyWater,
      streams: [{
        id: "curved-stream", name: "Curved Stream",
        points: [
          { x: -10, y: 2, z: 0 }, { x: 0, y: 2, z: 0 },
          { x: 10, y: 1, z: 0 }, { x: 10, y: 1, z: 10 },
        ],
        widthMeters: 1, flowSpeed: 1.4, shallowColor: "#6ed7e8", foamColor: "#ffffff",
      }],
    };
    expect(sampleSceneWaterSurface(5.625, -0.625, state)).toMatchObject({
      type: "stream", id: "curved-stream",
    });
  });

  it("ignores malformed persisted water records and non-finite query coordinates", () => {
    const malformed = {
      version: 1,
      lakes: [null, { centerX: 0, centerZ: 0, radiusX: Number.NaN, radiusZ: 3, waterLevelY: 2 }],
      streams: [null, { points: null, widthMeters: 2 }],
      waterfalls: [],
      waterfallSlopeThresholdDeg: 35,
      waterfallMinDropMeters: 1.5,
    } as unknown as SceneWaterSystemState;
    expect(sampleSceneWaterSurface(0, 0, malformed)).toBeNull();
    expect(sampleSceneWaterSurface(Number.NaN, 0, emptyWater)).toBeNull();
  });

  it("returns the highest surface where lakes and streams overlap", () => {
    const state: SceneWaterSystemState = {
      ...emptyWater,
      lakes: [{
        id: "lake-low", name: "Low Lake", centerX: 5, centerZ: 0,
        radiusX: 4, radiusZ: 4, waterLevelY: 1,
        shallowColor: "#65cce0", deepColor: "#176b8a", opacity: 0.8,
      }],
      streams: [{
        id: "stream-high", name: "High Stream",
        points: [{ x: 0, y: 2, z: 0 }, { x: 10, y: 2, z: 0 }],
        widthMeters: 2, flowSpeed: 1, shallowColor: "#6ed7e8", foamColor: "#ffffff",
      }],
    };
    expect(sampleSceneWaterSurface(5, 0, state)).toMatchObject({ id: "stream-high", levelY: 2 });
  });
});
