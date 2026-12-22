/**
 * 100% client-side lazy multi-format export toolkit:
 * - USDZ (.usdz) for Apple iOS / iPadOS AR Quick Look
 * - OBJ (.obj) for universal 3D editing tools
 * - Binary STL (.stl) for 3D printing
 * - 360-degree turntable showcase video (.webm) via Canvas captureStream + MediaRecorder
 */

import * as THREE from "three";

async function parseGlbBufferToScene(glbBuffer: ArrayBuffer): Promise<THREE.Group> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(glbBuffer.slice(0), "", resolve, reject);
  });
  return gltf.scene;
}

/**
 * Export a converted GLB buffer to Apple USDZ (.usdz) for iOS AR Quick Look.
 */
export async function exportGlbToUsdz(glbBuffer: ArrayBuffer): Promise<Blob> {
  const [scene, { USDZExporter }] = await Promise.all([
    parseGlbBufferToScene(glbBuffer),
    import("three/examples/jsm/exporters/USDZExporter.js"),
  ]);
  const exporter = new USDZExporter();
  const bytes = await exporter.parseAsync(scene);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: "model/vnd.usdz+zip" });
}

/**
 * Export a converted GLB buffer to Wavefront OBJ (.obj).
 */
export async function exportGlbToObj(glbBuffer: ArrayBuffer): Promise<Blob> {
  const [scene, { OBJExporter }] = await Promise.all([
    parseGlbBufferToScene(glbBuffer),
    import("three/examples/jsm/exporters/OBJExporter.js"),
  ]);
  const exporter = new OBJExporter();
  const objText = exporter.parse(scene);
  return new Blob([objText], { type: "text/plain;charset=utf-8" });
}

/**
 * Export a converted GLB buffer to binary STL (.stl) for 3D printing.
 */
export async function exportGlbToStl(glbBuffer: ArrayBuffer): Promise<Blob> {
  const [scene, { STLExporter }] = await Promise.all([
    parseGlbBufferToScene(glbBuffer),
    import("three/examples/jsm/exporters/STLExporter.js"),
  ]);
  const exporter = new STLExporter();
  const dataView = exporter.parse(scene, { binary: true });
  return new Blob([dataView.buffer as ArrayBuffer], { type: "model/stl" });
}

/**
 * Record a 360-degree turntable showcase video (.webm) directly from the live WebGL preview canvas
 * using client-side captureStream + MediaRecorder (0 server rendering cost).
 */
export async function recordTurntableWebm(
  canvas: HTMLCanvasElement,
  rotateTarget: THREE.Object3D | null,
  durationMs = 4000,
): Promise<Blob> {
  if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
    throw new Error("当前浏览器不支持前端 Canvas 视频录制（MediaRecorder）。");
  }

  const stream = canvas.captureStream(30);
  const mimeCandidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_800_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const initialRotY = rotateTarget ? rotateTarget.rotation.y : 0;
  const startTime = performance.now();

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;

    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      if (rotateTarget) rotateTarget.rotation.y = initialRotY;
      reject(new Error("录制 360° 展示视频失败。"));
    };

    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      if (rotateTarget) rotateTarget.rotation.y = initialRotY;
      for (const track of stream.getTracks()) track.stop();
      resolve(new Blob(chunks, { type: mimeType }));
    };

    const tick = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / durationMs);
      if (rotateTarget) {
        rotateTarget.rotation.y = initialRotY + t * Math.PI * 2;
      }
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (recorder.state === "recording") {
        recorder.stop();
      }
    };

    recorder.start(100);
    rafId = requestAnimationFrame(tick);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
