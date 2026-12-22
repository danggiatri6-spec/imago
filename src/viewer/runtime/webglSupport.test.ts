import { afterEach, describe, expect, it, vi } from "vitest";
import { detectWebGLSupport } from "./webglSupport";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("detectWebGLSupport", () => {
  it("returns a structured capability report in non-browser/jsdom environments", () => {
    const report = detectWebGLSupport();
    expect(typeof report.supported).toBe("boolean");
    expect(["webgl2", "webgl1", "none"]).toContain(report.version);
    expect(typeof report.rendererName).toBe("string");
    expect(typeof report.lowMemoryDevice).toBe("boolean");
  });

  it("does not treat WebGL1 as supported by the current Three.js renderer", () => {
    const loseContext = vi.fn();
    const gl1 = {
      MAX_TEXTURE_SIZE: 3379,
      getParameter: vi.fn(() => 4096),
      getExtension: vi.fn((name: string) => name === "WEBGL_lose_context" ? { loseContext } : null),
    };
    const canvas = {
      getContext: vi.fn((kind: string) => kind === "webgl" ? gl1 : null),
    };
    vi.stubGlobal("document", { createElement: () => canvas });

    const report = detectWebGLSupport();

    expect(report.supported).toBe(false);
    expect(report.version).toBe("webgl1");
    expect(report.reason).toContain("需要 WebGL 2");
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it("reports a missing WebGL2/WebGL1 context without claiming hardware acceleration is definitely disabled", () => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });

    const report = detectWebGLSupport();

    expect(report.supported).toBe(false);
    expect(report.version).toBe("none");
    expect(report.reason).toContain("显卡驱动不兼容");
  });
});
