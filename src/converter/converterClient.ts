/**
 * Lazy main-thread bridge to convert.worker.ts.
 * Reads File objects into ArrayBuffers and hands ownership to the Web Worker via Transferable Objects.
 */

import type { ExhibitCategory, FolderInspectionResult } from "./folderReader";
import type {
  ConvertWorkerRequest,
  ConvertWorkerResponse,
  ConvertWorkerSuccess,
  WorkerTransferFile,
} from "./convert.worker";

export interface ConvertProgressEvent {
  stage: string;
  percent: number;
}

export interface LocalConvertResult {
  glbBlob: Blob;
  glbBuffer: ArrayBuffer;
  previewUrl: string;
  stats: ConvertWorkerSuccess["stats"];
}

export async function convertFolderToGlb(
  inspection: FolderInspectionResult,
  category: ExhibitCategory,
  onProgress?: (ev: ConvertProgressEvent) => void,
): Promise<LocalConvertResult> {
  if (!inspection.primaryModel || !inspection.format) {
    throw new Error("No supported .dae, .obj, or .glb model found in the selected folder.");
  }

  onProgress?.({ stage: "Reading local files into memory...", percent: 4 });

  const primaryBuffer = await inspection.primaryModel.file.arrayBuffer();
  const primaryFile: WorkerTransferFile = {
    relativePath: inspection.primaryModel.relativePath,
    name: inspection.primaryModel.name,
    basenameLower: inspection.primaryModel.basenameLower,
    buffer: primaryBuffer,
  };

  let mtlFile: WorkerTransferFile | null = null;
  if (inspection.mtlFile) {
    mtlFile = {
      relativePath: inspection.mtlFile.relativePath,
      name: inspection.mtlFile.name,
      basenameLower: inspection.mtlFile.basenameLower,
      buffer: await inspection.mtlFile.file.arrayBuffer(),
    };
  }

  const companionFiles: WorkerTransferFile[] = [];
  for (const tex of inspection.textureFiles) {
    companionFiles.push({
      relativePath: tex.relativePath,
      name: tex.name,
      basenameLower: tex.basenameLower,
      buffer: await tex.file.arrayBuffer(),
    });
  }

  const transferables: Transferable[] = [primaryFile.buffer];
  if (mtlFile) transferables.push(mtlFile.buffer);
  for (const cf of companionFiles) {
    transferables.push(cf.buffer);
  }

  const worker = new Worker(new URL("./convert.worker.ts", import.meta.url), {
    type: "module",
  });

  const jobId = `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    const result = await new Promise<ConvertWorkerSuccess>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<ConvertWorkerResponse>) => {
        const msg = event.data;
        if (!msg || msg.id !== jobId) return;
        if (msg.type === "progress") {
          onProgress?.({ stage: msg.stage, percent: msg.percent });
        } else if (msg.type === "result") {
          resolve(msg);
        } else if (msg.type === "error") {
          reject(new Error(msg.message || "Model conversion failed inside Web Worker."));
        }
      };
      worker.onerror = (err) => {
        reject(new Error(err.message || "Web Worker crashed during model conversion."));
      };

      const request: ConvertWorkerRequest = {
        id: jobId,
        format: inspection.format!,
        category,
        primaryFile,
        mtlFile,
        companionFiles,
        maxTextureSize: 1024,
        webpQuality: 0.8,
      };
      worker.postMessage(request, transferables);
    });

    const glbBlob = new Blob([result.glbBuffer], { type: "model/gltf-binary" });
    const previewUrl = URL.createObjectURL(glbBlob);
    onProgress?.({ stage: "Conversion complete", percent: 100 });

    return {
      glbBlob,
      glbBuffer: result.glbBuffer,
      previewUrl,
      stats: result.stats,
    };
  } finally {
    worker.terminate();
  }
}
