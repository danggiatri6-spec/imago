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

function unavailableReport(lowMemoryDevice: boolean, reason: string): WebGLCapabilityReport {
  return {
    supported: false,
    version: "none",
    rendererName: "unavailable",
    maxTextureSize: 0,
    isSoftwareRenderer: false,
    lowMemoryDevice,
    reason,
  };
}

/**
 * Three.js 0.172's WebGLRenderer requires WebGL2. Do not advertise WebGL1
 * as supported: doing so lets the fallback screen disappear before the
 * actual renderer inevitably fails to initialize.
 *
 * This probe owns a temporary context, so it explicitly releases it after
 * reading the capability information.
 */
export function detectWebGLSupport(): WebGLCapabilityReport {
  const nav = typeof navigator !== "undefined"
    ? (navigator as Navigator & { deviceMemory?: number })
    : undefined;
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

  let gl: WebGL2RenderingContext | null = null;
  try {
    const canvas = document.createElement("canvas");
    gl = canvas.getContext("webgl2", {
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;

    if (!gl) {
      return unavailableReport(
        lowMemoryDevice,
        "当前浏览器未提供 WebGL2。Imago 使用的 3D 渲染引擎需要 WebGL2；可以开启浏览器图形加速、更新显卡驱动，或继续使用纯聊天模式。",
      );
    }

    let rendererName = "WebGL2 Renderer";
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === "string" && raw.trim()) {
        rendererName = raw.trim();
      }
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
    return {
      supported: true,
      version: "webgl2",
      rendererName,
      maxTextureSize,
      isSoftwareRenderer: SOFTWARE_RENDERER_PATTERN.test(rendererName),
      lowMemoryDevice,
    };
  } catch (error) {
    return unavailableReport(
      lowMemoryDevice,
      error instanceof Error ? error.message : "WebGL2 初始化异常。",
    );
  } finally {
    // Release the temporary probe context immediately. The actual R3F
    // renderer creates and owns its own context on the visible canvas.
    try {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // Context cleanup is best-effort; capability detection must not throw.
    }
  }
}
