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

function releaseProbeContext(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  // The probe must not keep a WebGL context alive alongside Three.js' renderer.
  gl.getExtension("WEBGL_lose_context")?.loseContext();
}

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
    // Three.js r172 (used by Imago) requires WebGL2. WebGL1 alone is not sufficient.
    const gl2 = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null;
    if (!gl2) {
      const gl1 = canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null;
      if (gl1) {
        const maxTextureSize = Number(gl1.getParameter(gl1.MAX_TEXTURE_SIZE)) || 0;
        releaseProbeContext(gl1);
        return {
          supported: false,
          version: "webgl1",
          rendererName: "WebGL 1 only",
          maxTextureSize,
          isSoftwareRenderer: false,
          lowMemoryDevice,
          reason: "检测到 WebGL 1，但 Imago 当前使用的 Three.js 需要 WebGL 2。请更新浏览器或启用兼容的图形加速。",
        };
      }
      return {
        supported: false,
        version: "none",
        rendererName: "unavailable",
        maxTextureSize: 0,
        isSoftwareRenderer: false,
        lowMemoryDevice,
        reason: "浏览器未能创建 WebGL 2 上下文。可能是硬件加速已关闭、显卡驱动不兼容，或浏览器限制了 WebGL。",
      };
    }

    let rendererName = "WebGL 2 Renderer";
    const debugInfo = gl2.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const raw = gl2.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === "string" && raw.trim()) rendererName = raw.trim();
    }
    const maxTextureSize = Number(gl2.getParameter(gl2.MAX_TEXTURE_SIZE)) || 2048;
    const isSoftwareRenderer = SOFTWARE_RENDERER_PATTERN.test(rendererName);
    releaseProbeContext(gl2);

    return {
      supported: true,
      version: "webgl2",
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
      reason: error instanceof Error ? error.message : "WebGL 2 初始化异常。",
    };
  }
}
