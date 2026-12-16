import { describe, expect, it } from "vitest";
import { mapPixelToWorldCoords, worldCoordsToMapPixel } from "./LocalMapModal";

describe("LocalMapModal coordinate transforms", () => {
  it("maps center pixel to center world coordinates and round-trips across zoom levels", () => {
    const t1 = { mapPixelSize: 440, worldSpan: 1024, centerX: 0, centerZ: 0, zoom: 1 };
    expect(mapPixelToWorldCoords(220, 220, t1)).toEqual({ x: 0, z: 0 });
    expect(mapPixelToWorldCoords(0, 0, t1)).toEqual({ x: -512, z: -512 });
    expect(mapPixelToWorldCoords(440, 440, t1)).toEqual({ x: 512, z: 512 });

    const tZoom = { mapPixelSize: 440, worldSpan: 1024, centerX: 120, centerZ: -80, zoom: 4 };
    const worldPt = mapPixelToWorldCoords(330, 110, tZoom);
    const backPx = worldCoordsToMapPixel(worldPt.x, worldPt.z, tZoom);
    expect(backPx.px).toBeCloseTo(330, 1);
    expect(backPx.py).toBeCloseTo(110, 1);
  });
});
