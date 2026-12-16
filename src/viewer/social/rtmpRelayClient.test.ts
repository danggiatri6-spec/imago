import { describe, expect, it } from "vitest";
import { computeCenterCropRect } from "./rtmpRelayClient";

describe("rtmpRelayClient", () => {
  it("center-crops a 16:9 landscape canvas cleanly into a 9:16 vertical Xiaohongshu frame", () => {
    const crop = computeCenterCropRect(1920, 1080, 720, 1280);
    expect(crop.sh).toBe(1080);
    expect(crop.sw).toBeCloseTo(607.5, 2);
    expect(crop.sx).toBeCloseTo((1920 - 607.5) / 2, 2);
    expect(crop.sy).toBe(0);
  });

  it("center-crops a portrait canvas cleanly into a 16:9 landscape frame", () => {
    const crop = computeCenterCropRect(720, 1280, 1280, 720);
    expect(crop.sw).toBe(720);
    expect(crop.sh).toBeCloseTo(405, 2);
    expect(crop.sy).toBeCloseTo((1280 - 405) / 2, 2);
  });
});
