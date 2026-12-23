import { describe, expect, it } from "vitest";
import { sampleTidewaterIslandHeight } from "./tidewaterHeightfield";

describe("Tidewater island heightfield", () => {
  it("keeps the pier-side avatar spawn above sea level", () => {
    expect(sampleTidewaterIslandHeight(16, -20)).toBeGreaterThan(0);
  });

  it("returns a submerged seabed height outside the island", () => {
    expect(sampleTidewaterIslandHeight(16, 100)).toBeLessThan(0);
  });

  it("provides a positive height on the inland village area", () => {
    expect(sampleTidewaterIslandHeight(29, -62)).toBeGreaterThan(0);
  });
});
