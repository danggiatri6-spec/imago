import { describe, expect, it } from "vitest";
import { detectWebGLSupport } from "./webglSupport";

describe("detectWebGLSupport", () => {
  it("returns a structured capability report in non-browser/jsdom environments", () => {
    const report = detectWebGLSupport();
    expect(typeof report.supported).toBe("boolean");
    expect(["webgl2", "webgl1", "none"]).toContain(report.version);
    expect(typeof report.rendererName).toBe("string");
    expect(typeof report.lowMemoryDevice).toBe("boolean");
  });
});
