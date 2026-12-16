import { describe, expect, it } from "vitest";
import {
  SL_CAMERA_FOV,
  SL_RUN_SPEED,
  SL_STANDARD_REGION_SIZE,
  SL_WALK_SPEED,
  SL_WATER_LEVEL_Z,
  formatSlHudCoords,
  inRealmToSlPos,
  slScaleToInRealmScale,
  slToInRealmPos,
  snapToSlParcelGrid,
} from "./slScaleStandard";

describe("slScaleStandard", () => {
  it("maps SL region center (128, 128, 20) to InRealm origin (0, 0, 0) losslessly", () => {
    const ir = slToInRealmPos({ x: 128, y: 128, z: SL_WATER_LEVEL_Z }, SL_STANDARD_REGION_SIZE);
    expect(ir).toEqual({ x: 0, y: 0, z: -0 });

    const back = inRealmToSlPos({ x: 12.5, y: 4.2, z: -18 }, SL_STANDARD_REGION_SIZE);
    expect(back).toEqual({ x: 140.5, y: 146, z: 24.2 });

    const roundTrip = slToInRealmPos(back, SL_STANDARD_REGION_SIZE);
    expect(roundTrip.x).toBeCloseTo(12.5, 5);
    expect(roundTrip.y).toBeCloseTo(4.2, 5);
    expect(roundTrip.z).toBeCloseTo(-18, 5);
  });

  it("preserves 1:1 meter scale when swapping Z-Up to Y-Up and snaps to 4m parcel grid", () => {
    expect(slScaleToInRealmScale([10, 6, 4])).toEqual([10, 4, 6]);
    expect(snapToSlParcelGrid(14.3)).toBe(16);
    expect(snapToSlParcelGrid(64)).toBe(64);
    expect(formatSlHudCoords({ x: 0, y: 2, z: 0 })).toBe("128, 128, 22m");
    expect(SL_WALK_SPEED).toBe(3.2);
    expect(SL_RUN_SPEED).toBe(5.13);
    expect(SL_CAMERA_FOV).toBe(60);
  });
});
