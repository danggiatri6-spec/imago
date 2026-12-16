export interface WebGLCapabilityReport {
  supported: boolean;
  version: "webgl2" | "webgl1" | "none";
  rendererName: string;
  maxTextureSize: number;
  isSoftwareRenderer: boolean;
  lowMemoryDevice: boolean;
  reason?: string;
}

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|software|microsoft basic render/i;

export function detectWebGLSupport(): WebGLCapabilityReport {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const lowMemoryDevice = typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 2;

  if (typeof document === "undefined") {
    return {
      supported: true,
      version: "webgl2",
      rendererName: "ssr-mock",
      maxTextureSize: 4096,
      isSoftwareRenderer: false,
      lowMemoryDevice,
    };
  }

  try {
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null;
    const gl1 = !gl2
      ? (canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null)
      : null;
    const gl = gl2 ?? gl1;

    if (!gl) {
      return {
        supported: false,
        version: "none",
        rendererName: "unavailable",
        maxTextureSize: 0,
        isSoftwareRenderer: false,
        lowMemoryDevice,
        reason: "当前浏览器或设备未开启 WebGL 硬件加速。",
      };
    }

    let rendererName = "WebGL Renderer";
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === "string" && raw.trim()) {
        rendererName = raw.trim();
      }
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    const isSoftwareRenderer = SOFTWARE_RENDERER_PATTERN.test(rendererName);

    return {
      supported: true,
      version: gl2 ? "webgl2" : "webgl1",
      rendererName,
      maxTextureSize,
      isSoftwareRenderer,
      lowMemoryDevice,
    };
  } catch (error) {
    return {
      supported: false,
      version: "none",
      rendererName: "unavailable",
      maxTextureSize: 0,
      isSoftwareRenderer: false,
      lowMemoryDevice,
      reason: error instanceof Error ? error.message : "WebGL 初始化异常。",
    };
  }
}
