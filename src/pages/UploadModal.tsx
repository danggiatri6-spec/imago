/**
 * Minimalist high-contrast monochrome upload & local-conversion modal.
 * Lazy-loaded via React.lazy() so conversion loaders/exporters never impact main Viewer first paint.
 *
 * Flow:
 *   1. Drag folder or pick folder (webkitGetAsEntry looped readEntries / webkitdirectory)
 *   2. Preflight check: multi-.dae size-sorted selector + missing texture list
 *   3. Pick category (Building / Foliage / Other) -> Web Worker DAE/OBJ -> GLB conversion
 *   4. Real-time Three.js preview with EnvironmentManager, ForestInstancer, and 1.8m ScaleReference
 *   5. Optional SLURL / Marketplace URL -> auto-capture thumb.webp -> direct R2 PUT -> copy /?item={id}
 */

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  inspectIngestedFolder,
  readDroppedItems,
  readFileList,
  type ExhibitCategory,
  type FolderInspectionResult,
  type IngestedFileEntry,
} from "../converter/folderReader";
import { convertFolderToGlb, type LocalConvertResult } from "../converter/converterClient";
import { EnvironmentManager, SHOWCASE_ENV_PRESETS, type ShowcaseEnvPresetId } from "../scene/EnvironmentManager";
import { ForestInstancer } from "../scene/ForestInstancer";
import { ScaleReference } from "../scene/ScaleReference";
import { uploadExhibitToR2, type R2UploadResult } from "../api/r2Upload";
import { getCurrentAppLanguage, type AppLanguage } from "../i18n";

export interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  /** Open the converted/uploaded GLB directly in the main Viewer without an iframe */
  onOpenInMainViewer?: (params: {
    modelUrl: string;
    category: ExhibitCategory;
    title: string;
    sceneJsonUrl?: string | null;
    itemId?: string;
  }) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadModal({ open, onClose, onOpenInMainViewer }: UploadModalProps) {
  const [language, setLanguage] = useState<AppLanguage>(() => getCurrentAppLanguage());
  const isEn = language === "en";
  const L = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  useEffect(() => {
    const sync = () => setLanguage(getCurrentAppLanguage());
    window.addEventListener("imago-language-change", sync);
    return () => window.removeEventListener("imago-language-change", sync);
  }, []);

  const [isDragging, setIsDragging] = useState(false);
  const [ingestedFiles, setIngestedFiles] = useState<IngestedFileEntry[]>([]);
  const [inspection, setInspection] = useState<FolderInspectionResult | null>(null);
  const [selectedModelPath, setSelectedModelPath] = useState<string>("");
  const [category, setCategory] = useState<ExhibitCategory>("building");

  const [converting, setConverting] = useState(false);
  const [progressStage, setProgressStage] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [converted, setConverted] = useState<LocalConvertResult | null>(null);

  // Live preview controls
  const [envPreset, setEnvPreset] = useState<ShowcaseEnvPresetId>("minimal-studio");
  const [forestMode, setForestMode] = useState(false);
  const [scaleRefVisible, setScaleRefVisible] = useState(true);

  // Metadata & R2 Upload
  const [title, setTitle] = useState("");
  const [slurl, setSlurl] = useState("");
  const [marketplaceUrl, setMarketplaceUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<R2UploadResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewEnvRef = useRef<EnvironmentManager | null>(null);
  const previewForestRef = useRef<ForestInstancer | null>(null);
  const previewScaleRef = useRef<ScaleReference | null>(null);
  const previewModelRef = useRef<THREE.Object3D | null>(null);

  // Cleanup preview ObjectURL on unmount or re-convert
  useEffect(() => {
    return () => {
      if (converted?.previewUrl) {
        URL.revokeObjectURL(converted.previewUrl);
      }
    };
  }, [converted?.previewUrl]);

  const runInspection = useCallback(async (files: IngestedFileEntry[], overrideModelPath?: string) => {
    setConvertError(null);
    setUploadError(null);
    setUploadResult(null);
    const result = await inspectIngestedFolder(files, overrideModelPath);
    setIngestedFiles(files);
    setInspection(result);
    setSelectedModelPath(result.primaryModel?.relativePath ?? "");
    if (result.primaryModel && !overrideModelPath) {
      setTitle(result.primaryModel.name.replace(/\.(dae|obj|glb)$/i, ""));
    }
    return result;
  }, []);

  const triggerConversion = useCallback(
    async (insp: FolderInspectionResult, cat: ExhibitCategory) => {
      if (!insp.primaryModel) return;
      setConverting(true);
      setConvertError(null);
      setUploadResult(null);
      setProgressPercent(2);
      setProgressStage(L("准备本地转换...", "Preparing local conversion..."));
      try {
        const res = await convertFolderToGlb(insp, cat, (ev) => {
          setProgressStage(ev.stage);
          setProgressPercent(ev.percent);
        });
        setConverted((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return res;
        });
      } catch (err) {
        setConvertError(err instanceof Error ? err.message : String(err));
      } finally {
        setConverting(false);
      }
    },
    [L],
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const files = await readDroppedItems(e.dataTransfer);
      if (files.length === 0) return;
      const insp = await runInspection(files);
      if (insp.primaryModel) {
        await triggerConversion(insp, category);
      }
    },
    [category, runInspection, triggerConversion],
  );

  const handleFolderInput = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const list = e.target.files;
      if (!list || list.length === 0) return;
      const files = readFileList(list);
      const insp = await runInspection(files);
      if (insp.primaryModel) {
        await triggerConversion(insp, category);
      }
    },
    [category, runInspection, triggerConversion],
  );

  const handleSwitchModel = useCallback(
    async (nextPath: string) => {
      setSelectedModelPath(nextPath);
      const insp = await runInspection(ingestedFiles, nextPath);
      if (insp.primaryModel) {
        await triggerConversion(insp, category);
      }
    },
    [ingestedFiles, category, runInspection, triggerConversion],
  );

  const handleChangeCategory = useCallback(
    async (nextCat: ExhibitCategory) => {
      setCategory(nextCat);
      if (nextCat !== "foliage") {
        setForestMode(false);
      }
      if (inspection?.primaryModel) {
        await triggerConversion(inspection, nextCat);
      }
    },
    [inspection, triggerConversion],
  );

  // Live lightweight Three.js preview canvas for converted GLB
  useEffect(() => {
    const container = previewContainerRef.current;
    if (!open || !converted?.previewUrl || !container) return;

    let disposed = false;
    let rafId = 0;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    previewCanvasRef.current = renderer.domElement;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 500);
    camera.position.set(3.2, 2.2, 4.2);

    const envMgr = new EnvironmentManager(scene, renderer);
    envMgr.attach(envPreset);
    previewEnvRef.current = envMgr;

    const scaleRef = new ScaleReference(scene);
    scaleRef.setVisible(scaleRefVisible);
    previewScaleRef.current = scaleRef;

    const forest = new ForestInstancer(scene);
    previewForestRef.current = forest;

    let controls: { update: () => void; dispose: () => void; target: THREE.Vector3 } | null = null;

    void (async () => {
      const [{ OrbitControls }, { GLTFLoader }] = await Promise.all([
        import("three/examples/jsm/controls/OrbitControls.js"),
        import("three/examples/jsm/loaders/GLTFLoader.js"),
      ]);
      if (disposed) return;

      const orbit = new OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = true;
      orbit.target.set(0, 1.0, 0);
      controls = orbit;

      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(converted.previewUrl);
      if (disposed) return;

      const root = gltf.scene;
      scene.add(root);
      previewModelRef.current = root;

      // Auto-frame camera to model bounding box
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 1.2);
      const dist = maxDim * 1.9;
      camera.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.85);
      orbit.target.copy(center);
      orbit.update();

      // Offset 1.8m scale figure neatly beside the exhibit
      scaleRef.setPosition(Math.max(1.2, size.x * 0.5 + 0.85), 0, 0);

      if (forestMode && category === "foliage") {
        forest.buildFromSource(root, { count: 48 });
      }
    })();

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      envMgr.update(dt);
      controls?.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      controls?.dispose();
      forest.dispose();
      scaleRef.dispose();
      envMgr.dispose();
      renderer.dispose();
      previewCanvasRef.current = null;
      previewEnvRef.current = null;
      previewForestRef.current = null;
      previewScaleRef.current = null;
      previewModelRef.current = null;
    };
  }, [open, converted?.previewUrl]);

  // Reactively sync environment, scale reference, and forest mode in preview
  useEffect(() => {
    previewEnvRef.current?.applyPreset(envPreset);
  }, [envPreset]);

  useEffect(() => {
    previewScaleRef.current?.setVisible(scaleRefVisible);
  }, [scaleRefVisible]);

  useEffect(() => {
    const fi = previewForestRef.current;
    const root = previewModelRef.current;
    if (!fi || !root) return;
    if (forestMode && category === "foliage") {
      fi.buildFromSource(root, { count: 48 });
    } else {
      fi.clear();
    }
  }, [forestMode, category]);

  const captureThumbnailWebp = useCallback(async (): Promise<Blob> => {
    const canvas = previewCanvasRef.current;
    if (!canvas) {
      throw new Error("Preview canvas is not ready for thumbnail capture.");
    }
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/webp", 0.84);
    });
    if (blob && blob.size > 0) return blob;
    const fallback = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/png");
    });
    if (!fallback) throw new Error("Failed to capture thumbnail from canvas.");
    return fallback;
  }, []);

  const handleConfirmUpload = useCallback(async () => {
    if (!converted) return;
    setUploading(true);
    setUploadError(null);
    setCopiedLink(false);
    try {
      setUploadStage(L("正在截取 thumb.webp 缩略图...", "Capturing thumb.webp thumbnail..."));
      const thumbBlob = await captureThumbnailWebp();
      const sceneJsonBlob = inspection?.sceneJsonFile ? inspection.sceneJsonFile.file : null;

      const res = await uploadExhibitToR2({
        title: title.trim() || inspection?.primaryModel?.name || "Untitled Exhibit",
        category,
        glbBlob: converted.glbBlob,
        thumbBlob,
        sceneJsonBlob,
        slurl,
        marketplaceUrl,
        onProgress: (stage) => setUploadStage(stage),
      });

      setUploadResult(res);
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(res.shareUrl).catch(() => {});
        setCopiedLink(true);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }, [converted, inspection, title, category, slurl, marketplaceUrl, captureThumbnailWebp, L]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={L("上传展品（本地转 GLB）", "Upload Exhibit (Local GLB Converter)")}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9990,
        background: "rgba(0, 0, 0, 0.82)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        color: "#f4f4f5",
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "min(980px, 100%)",
          maxHeight: "92vh",
          overflowY: "auto",
          background: "#09090b",
          border: "1px solid #27272a",
          borderRadius: 12,
          boxShadow: "0 24px 80px rgba(0, 0, 0, 0.85)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: "1px solid #27272a",
          }}
        >
          <div>
            <div style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#a1a1aa" }}>
              LOCAL WORKER PIPELINE · ZERO SERVER GPU
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 600, color: "#ffffff" }}>
              {L("上传展品 · 本地 DAE/OBJ 秒转 GLB", "Upload Exhibit · Local DAE/OBJ to GLB")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "#18181b",
              color: "#ffffff",
              border: "1px solid #3f3f46",
              borderRadius: 8,
              width: 34,
              height: 34,
              fontSize: 18,
              cursor: "pointer",
            }}
            aria-label={L("关闭", "Close")}
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, display: "grid", gridTemplateColumns: converted ? "1fr 1.15fr" : "1fr", gap: 20 }}>
          {/* Left Column: Folder Drop, Preflight, Category & Metadata */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: isDragging ? "1.5px solid #ffffff" : "1.5px dashed #3f3f46",
                background: isDragging ? "#18181b" : "#111113",
                borderRadius: 10,
                padding: "22px 16px",
                textAlign: "center",
                cursor: "pointer",
                transition: "border-color 140ms ease, background 140ms ease",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: "#ffffff" }}>
                {L("拖拽整个模型文件夹到此处，或点击选择文件夹", "Drop an entire model folder here, or click to select")}
              </div>
              <div style={{ fontSize: 12, color: "#a1a1aa", marginTop: 6 }}>
                {L(
                  "支持 .dae / .obj(+mtl) / .glb · 自动匹配 .tga/.png/.jpg 并压缩为 <=1024px WebP",
                  "Supports .dae / .obj(+mtl) / .glb · Auto-matches .tga/.png/.jpg and compresses to <=1024px WebP",
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                // @ts-expect-error webkitdirectory is standard in Chromium/Safari/Firefox
                webkitdirectory=""
                style={{ display: "none" }}
                onChange={handleFolderInput}
              />
            </div>

            {/* Category Selector */}
            <div>
              <div style={{ fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "#a1a1aa", marginBottom: 6 }}>
                {L("展品分类", "Exhibit Category")}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                {(
                  [
                    { id: "building", label: L("建筑", "Building") },
                    { id: "foliage", label: L("树木 / 花草", "Foliage") },
                    { id: "other", label: L("其他", "Other") },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void handleChangeCategory(opt.id)}
                    style={{
                      padding: "9px 10px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                      background: category === opt.id ? "#ffffff" : "#18181b",
                      color: category === opt.id ? "#09090b" : "#d4d4d8",
                      border: category === opt.id ? "1px solid #ffffff" : "1px solid #27272a",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Multi-DAE Model Dropdown */}
            {inspection && inspection.modelCandidates.length > 1 && (
              <div>
                <div style={{ fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "#a1a1aa", marginBottom: 6 }}>
                  {L("检测到多个模型文件（默认选中体积最大的主模型）", "Multiple models found (largest selected by default)")}
                </div>
                <select
                  value={selectedModelPath}
                  onChange={(e) => void handleSwitchModel(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#18181b",
                    color: "#ffffff",
                    border: "1px solid #3f3f46",
                    fontSize: 13,
                  }}
                >
                  {inspection.modelCandidates.map((m) => (
                    <option key={m.relativePath} value={m.relativePath}>
                      {m.name} ({formatBytes(m.size)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Missing Textures Warning */}
            {inspection && inspection.missingTextures.length > 0 && (
              <div
                style={{
                  background: "#18181b",
                  border: "1px solid #f59e0b",
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 600, color: "#fbbf24", marginBottom: 4 }}>
                  {L(
                    `检测到 ${inspection.missingTextures.length} 个缺失贴图文件：`,
                    `Missing ${inspection.missingTextures.length} referenced texture(s):`,
                  )}
                </div>
                <div style={{ color: "#e4e4e7", wordBreak: "break-all" }}>
                  {inspection.missingTextures.join(", ")}
                </div>
              </div>
            )}

            {/* Progress / Stats */}
            {converting && (
              <div style={{ background: "#18181b", border: "1px solid #27272a", borderRadius: 8, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                  <span>{progressStage}</span>
                  <span>{progressPercent}%</span>
                </div>
                <div style={{ height: 4, background: "#27272a", borderRadius: 999, overflow: "hidden" }}>
                  <div style={{ width: `${progressPercent}%`, height: "100%", background: "#ffffff", transition: "width 160ms ease" }} />
                </div>
              </div>
            )}

            {convertError && (
              <div style={{ background: "#18181b", border: "1px solid #ef4444", borderRadius: 8, padding: 10, fontSize: 12, color: "#fca5a5" }}>
                {convertError}
              </div>
            )}

            {converted && (
              <div
                style={{
                  background: "#111113",
                  border: "1px solid #27272a",
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 12,
                  color: "#d4d4d8",
                  display: "grid",
                  gridTemplateColumns: "repeat(2, 1fr)",
                  gap: 6,
                }}
              >
                <div>GLB: <strong style={{ color: "#fff" }}>{formatBytes(converted.stats.outputBytes)}</strong></div>
                <div>{L("原始体积", "Original")}: <strong style={{ color: "#fff" }}>{formatBytes(converted.stats.originalBytes)}</strong></div>
                <div>Meshes: <strong style={{ color: "#fff" }}>{converted.stats.meshCount}</strong></div>
                <div>{L("贴图压缩", "Textures")}: <strong style={{ color: "#fff" }}>{converted.stats.compressedTextureCount} WebP</strong></div>
              </div>
            )}

            {/* Optional Metadata */}
            {converted && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={L("展品名称", "Exhibit title")}
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                    color: "#ffffff",
                    fontSize: 13,
                  }}
                />
                <input
                  type="url"
                  value={slurl}
                  onChange={(e) => setSlurl(e.target.value)}
                  placeholder={L("可选：Second Life SLURL（如 http://maps.secondlife.com/...）", "Optional: Second Life SLURL")}
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                    color: "#ffffff",
                    fontSize: 13,
                  }}
                />
                <input
                  type="url"
                  value={marketplaceUrl}
                  onChange={(e) => setMarketplaceUrl(e.target.value)}
                  placeholder={L("可选：SL Marketplace 链接", "Optional: SL Marketplace URL")}
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                    color: "#ffffff",
                    fontSize: 13,
                  }}
                />
              </div>
            )}

            {/* Upload Actions */}
            {converted && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleConfirmUpload()}
                  style={{
                    flex: 1,
                    padding: "10px 14px",
                    borderRadius: 8,
                    border: "1px solid #ffffff",
                    background: "#ffffff",
                    color: "#09090b",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: uploading ? "wait" : "pointer",
                  }}
                >
                  {uploading ? uploadStage || L("上传中...", "Uploading...") : L("确认上传至 R2 并生成直达链接", "Upload to R2 & Generate Link")}
                </button>
                {onOpenInMainViewer && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInMainViewer({
                        modelUrl: uploadResult?.modelUrl ?? converted.previewUrl,
                        category,
                        title: title.trim() || inspection?.primaryModel?.name || "Exhibit",
                        sceneJsonUrl: uploadResult?.sceneJsonUrl ?? null,
                        itemId: uploadResult?.itemId,
                      });
                      onClose();
                    }}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 8,
                      border: "1px solid #3f3f46",
                      background: "#18181b",
                      color: "#ffffff",
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    {L("在主 Viewer 中查看", "Open in Main Viewer")}
                  </button>
                )}
              </div>
            )}

            {uploadError && (
              <div style={{ background: "#18181b", border: "1px solid #ef4444", borderRadius: 8, padding: 10, fontSize: 12, color: "#fca5a5" }}>
                {uploadError}
              </div>
            )}

            {uploadResult && (
              <div style={{ background: "#18181b", border: "1px solid #ffffff", borderRadius: 8, padding: 12, fontSize: 12 }}>
                <div style={{ fontWeight: 600, color: "#ffffff", marginBottom: 4 }}>
                  {copiedLink ? L("直达链接已复制到剪贴板：", "Direct link copied to clipboard:") : L("直达链接：", "Direct link:")}
                </div>
                <div style={{ wordBreak: "break-all", color: "#e4e4e7", fontFamily: "monospace" }}>
                  {uploadResult.shareUrl}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Live 3D Preview + Environment/Forest/ScaleReference Controls */}
          {converted && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                ref={previewContainerRef}
                style={{
                  width: "100%",
                  height: 360,
                  borderRadius: 10,
                  overflow: "hidden",
                  border: "1px solid #27272a",
                  background: "#141416",
                }}
              />

              {/* Environment Presets */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {SHOWCASE_ENV_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setEnvPreset(preset.id)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: "pointer",
                      background: envPreset === preset.id ? "#ffffff" : "#18181b",
                      color: envPreset === preset.id ? "#09090b" : "#d4d4d8",
                      border: "1px solid #27272a",
                    }}
                  >
                    {isEn ? preset.labelEn : preset.labelZh}
                  </button>
                ))}
              </div>

              {/* Scale Reference & One-Click Forest Toggles */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setScaleRefVisible((v) => !v)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: scaleRefVisible ? "#ffffff" : "#18181b",
                    color: scaleRefVisible ? "#09090b" : "#d4d4d8",
                    border: "1px solid #3f3f46",
                  }}
                >
                  {L("1.8m 人形比例尺", "1.8m Scale Ref")}: {scaleRefVisible ? "ON" : "OFF"}
                </button>
                {category === "foliage" && (
                  <button
                    type="button"
                    onClick={() => setForestMode((v) => !v)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      background: forestMode ? "#ffffff" : "#18181b",
                      color: forestMode ? "#09090b" : "#d4d4d8",
                      border: "1px solid #3f3f46",
                    }}
                  >
                    {forestMode ? L("当前：一键成林 (48棵)", "Mode: Forest (48 Trees)") : L("切换：一键成林", "Toggle: Forest Mode")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
