import { afterEach, describe, expect, it, vi } from "vitest";
import { detectWebGLSupport } from "./webglSupport";

afterEach(() => {
  vi.unstubAllGlobals();
});

function installCanvasContext(context: WebGL2RenderingContext | null) {
  const canvas = {
    getContext: vi.fn((kind: string) => kind === "webgl2" ? context : null),
  };
  vi.stubGlobal("document", {
    createElement: vi.fn(() => canvas),
  });
  return canvas;
}

describe("detectWebGLSupport", () => {
  it("returns a structured capability report in non-browser environments", () => {
    vi.stubGlobal("document", undefined);
    const report = detectWebGLSupport();
    expect(report.supported).toBe(true);
    expect(report.version).toBe("webgl2");
    expect(typeof report.rendererName).toBe("string");
    expect(typeof report.lowMemoryDevice).toBe("boolean");
  });

  it("accepts WebGL2 and releases the temporary context", () => {
    const loseContext = vi.fn();
    const gl = {
      MAX_TEXTURE_SIZE: 0x0d33,
      getExtension: vi.fn((name: string) =>
        name === "WEBGL_lose_context" ? { loseContext } : null,
      ),
      getParameter: vi.fn(() => 8192),
    } as unknown as WebGL2RenderingContext;
    const canvas = installCanvasContext(gl);

    const report = detectWebGLSupport();

    expect(canvas.getContext).toHaveBeenCalledTimes(1);
    expect(canvas.getContext).toHaveBeenCalledWith("webgl2", {
      failIfMajorPerformanceCaveat: false,
    });
    expect(report).toMatchObject({
      supported: true,
      version: "webgl2",
      maxTextureSize: 8192,
    });
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it("does not advertise WebGL1-only browsers as 3D capable", () => {
    const canvas = installCanvasContext(null);
    // Even if a browser could provide WebGL1, the renderer in this app
    // requires WebGL2 and must remain on the supported fallback path.
    canvas.getContext.mockImplementation((kind: string) =>
      kind === "webgl" ? ({} as WebGLRenderingContext) : null,
    );

    const report = detectWebGLSupport();

    expect(report.supported).toBe(false);
    expect(report.version).toBe("none");
    expect(report.reason).toContain("WebGL2");
    expect(canvas.getContext).toHaveBeenCalledTimes(1);
  });

  it("returns a safe unsupported report when context creation throws", () => {
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => {
          throw new Error("GPU process unavailable");
        },
      }),
    });

    expect(detectWebGLSupport()).toMatchObject({
      supported: false,
      version: "none",
      reason: "GPU process unavailable",
    });
  });
});
