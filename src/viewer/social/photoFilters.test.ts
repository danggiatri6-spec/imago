import { describe, expect, it } from "vitest";
import { getCaptureFilterCss, PHOTO_FILTERS } from "./CameraCapturePanel";

describe("Camera photo filters", () => {
  it("includes Miyazaki Ghibli and Semi-Realistic filters with valid CSS strings", () => {
    const ids = PHOTO_FILTERS.map((f) => f.id);
    expect(ids).toContain("ghibli");
    expect(ids).toContain("semi-realistic");
    expect(getCaptureFilterCss("ghibli")).toContain("saturate");
    expect(getCaptureFilterCss("semi-realistic")).toContain("contrast");
  });
});
