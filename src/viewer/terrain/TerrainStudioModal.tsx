import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { offsetTerrainHeightfield, type TerrainPreset } from "./terrainEngine";
import { encodeSlRawHeightmap, decodeSlRawHeightmap } from "./slRawHeightmap";
import { TerrainPbrLayerPanel } from "./TerrainPbrLayerPanel";
import { DEFAULT_ELEVATION_RANGES, DEFAULT_TERRAIN_LAYERS, normalizeTerrainElevationRanges, type TerrainElevationRanges, type TerrainTextureLayer } from "./terrainTextures";
import { loadSavedTerrainPbrLayers, saveTerrainPbrLayers } from "./terrainPbrStorage";
import { carveLakeBasin, carveStreamChannel, generateTerrainV2, type TerrainV2Preset } from "./terrainStudioV2";
import { bakeObjectToTerrain, bakeObjectToTerrainAlbedo, getMeshBakeResolution, parseMeshFile } from "./meshToTerrainBaker";
import { classifyMeshScene, createMeshSelectionRoot, type MeshSceneAction, type MeshSceneCandidate } from "./meshSceneClassifier";
import { extractWaterFromMesh } from "./waterMeshExtractor";
import { createTerrainV2FromHeightfield } from "./terrainStudioV2";
import { resampleHeightfield, resampleSplatWeights } from "./terrainResampling";
import { createSceneManifestV2, createScenePackV2Archive, editorToSourceXZ, sourceToEditorXZ, transformSceneLengthToEditor, transformSceneLengthToSource, encodeHeightmapPng, encodeSplatmapPng, serializeWaterV2, type ScenePackAssetInput, type ScenePackSceneObjectV2, type ScenePackTerrainMaterialLayerV2, type ScenePackWaterV2, type ScenePackWaterfallV2 } from "./scenePackV2";
import { applySceneObjectActions, decodeScenePackHeightmap, decodeScenePackHeightmapFloat32, decodeScenePackSplatmap, loadScenePackV2Archive } from "./scenePackV2Loader";
import { listInRealmCloudScenes, uploadTerrainWaterRevision, type InRealmCloudScene } from "../../services/terrainWaterCloudApi";
import {
  detectWaterfallsFromStream,
  loadSceneWaterSystem,
  sampleHeightAtWorld,
  saveSceneWaterSystem,
  type LakeWaterBody,
  type SceneWaterSystemState,
  type StreamSplineWater,
} from "./waterSystemSpec";
import {
  applyRegionBatchOp,
  applySplineStroke,
  applyStudioBrush,
  applyTerrainStamp,
  buildPresetHeightfield,
  computeSlopeDeg,
  exportHeightfieldToPngDataUrl,
  importGrayscaleImageToHeightfield,
  type BrushFalloff,
  type TerrainStampKind,
} from "./terrainStudioOps";

export type StudioToolCategory = "brush" | "stamp" | "region" | "spline";
export type StudioViewMode = "2d" | "3d" | "split";

export interface TerrainStudioModalProps {
  open: boolean;
  onClose: () => void;
  simId: string;
  simTitle: string;
  terrainSize: number;
  initialPreset?: TerrainPreset;
  initialOceanEnabled?: boolean;
  onSave?: (heights: Float32Array, resolution: number, seaLevel: number, metadata?: { preset: TerrainPreset; seed: number; islandCount: number; mountainRangeCount: number; terrainFrame?: { sizeMeters: number; centerMeters: { x: number; z: number } } }) => void;
  onApplyPbrLayers?: (layers: TerrainTextureLayer[]) => void;
  pbrLayers?: TerrainTextureLayer[];
  elevationRanges?: TerrainElevationRanges;
  onApplyElevationRanges?: (ranges: TerrainElevationRanges) => void;
}

const STUDIO_STORAGE_PREFIX = "inrealm_terrain_studio_v1_";
const MAX_HISTORY_STEPS = 30;
const GRID_RES = 512; // 512×512 procedural generation and preview heightfield

function dataUrlToScenePackAsset(
  dataUrl: string | null | undefined,
  layerIndex: number,
  slot: "albedo" | "normal" | "roughness" | "ao" | "metallic",
): ScenePackAssetInput | null {
  if (!dataUrl?.startsWith("data:")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const metadata = dataUrl.slice(5, comma);
  const contentType = metadata.split(";")[0] || "application/octet-stream";
  if (!contentType.startsWith("image/")) return null;
  const isBase64 = metadata.split(";").includes("base64");
  const payload = dataUrl.slice(comma + 1);
  let bytes: Uint8Array;
  if (isBase64) {
    const binary = atob(payload);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(payload));
  }
  const extension = contentType === "image/jpeg" ? "jpg"
    : contentType === "image/webp" ? "webp" : "png";
  return {
    path: `assets/terrain-pbr/layer-${layerIndex}-${slot}.${extension}`,
    contentType,
    data: bytes,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("无法恢复 PBR 材质贴图"));
    reader.readAsDataURL(blob);
  });
}


const STAMP_LABELS: Array<{ id: TerrainStampKind; label: string; icon: string }> = [
  { id: "mountain", label: "主峰", icon: "⛰" },
  { id: "hill", label: "丘陵", icon: "🌄" },
  { id: "plateau", label: "平顶建地", icon: "🏗" },
  { id: "lake", label: "湖泊凹坑", icon: "💧" },
  { id: "bay", label: "海湾港口", icon: "🌊" },
  { id: "valley", label: "峡谷", icon: "🏞" },
];

const BRUSH_TOOLS: Array<{ id: "raise" | "lower" | "flatten" | "smooth" | "roughen" | "revert"; label: string }> = [
  { id: "raise", label: "抬高" },
  { id: "lower", label: "降低" },
  { id: "flatten", label: "推平" },
  { id: "smooth", label: "平滑" },
  { id: "roughen", label: "噪点" },
  { id: "revert", label: "还原" },
];

function splatmapColorRgb(weights: Float32Array, pixelIndex: number): [number, number, number] {
  const offset = pixelIndex * 3;
  const beach = weights[offset];
  const grass = weights[offset + 1];
  const rock = weights[offset + 2];
  return [
    218 * beach + 82 * grass + 116 * rock,
    202 * beach + 148 * grass + 118 * rock,
    148 * beach + 78 * grass + 126 * rock,
  ];
}

function heightColorRgb(h: number, seaLevel: number, slopeDeg: number, slopeThresholdDeg: number): [number, number, number] {
  if (h < seaLevel - 4) return [12, 54, 98];
  if (h < seaLevel - 0.5) return [24, 108, 152];
  if (h < seaLevel + 0.6) return [104, 184, 206];
  if (h < seaLevel + 1.8) return [218, 202, 148]; // sandy beach
  if (slopeDeg >= slopeThresholdDeg) return [116, 118, 126]; // auto rock cliff
  if (h < seaLevel + 9) return [82, 148, 78]; // lush grass
  if (h < seaLevel + 18) return [102, 126, 86]; // highland
  if (h < seaLevel + 28) return [136, 132, 128]; // alpine rock
  return [234, 240, 246]; // snow peak
}

export function TerrainStudioModal({
  open,
  onClose,
  simId,
  simTitle,
  terrainSize,
  initialPreset = "island",
  initialOceanEnabled = true,
  onSave,
  onApplyPbrLayers,
  pbrLayers,
  elevationRanges,
  onApplyElevationRanges,
}: TerrainStudioModalProps) {
  const maxBrushRadius = useMemo(() => Math.max(48, Math.round(terrainSize / 4)), [terrainSize]);

  const [viewMode, setViewMode] = useState<StudioViewMode>("split");
  const [preset, setPreset] = useState<TerrainPreset>(initialPreset);
  const [terrainV2Preset, setTerrainV2Preset] = useState<TerrainV2Preset>("coral-island");
  const [v2MaxHeight, setV2MaxHeight] = useState(80);
  const [v2RidgeWeight, setV2RidgeWeight] = useState(0.55);
  const [v2Smoothing, setV2Smoothing] = useState(2);
  const [v2WaterLevel, setV2WaterLevel] = useState(0.34);
  const [v2Resolution, setV2Resolution] = useState<256 | 512>(512);
  const [meshBakeCellSize, setMeshBakeCellSize] = useState(0.2);
  const [meshBakeLocalRegion, setMeshBakeLocalRegion] = useState(false);
  const [meshBakeLocalWidth, setMeshBakeLocalWidth] = useState(32);
  const [meshBakeLocalDepth, setMeshBakeLocalDepth] = useState(32);
  const [seed, setSeed] = useState(20261221);
  const [islandCount, setIslandCount] = useState(8);
  const [mountainRangeCount, setMountainRangeCount] = useState(3);
  const [oceanPreview, setOceanPreview] = useState(initialOceanEnabled);
  const [oceanPalette, setOceanPalette] = useState<"tropical" | "deep" | "dusk">("tropical");
  const [waveAmplitude, setWaveAmplitude] = useState(0.4);
  const [waveFrequency, setWaveFrequency] = useState(1.2);
  const [horizonFog, setHorizonFog] = useState(true);
  const [seaLevel, setSeaLevel] = useState(0);
  const [slopeThresholdDeg, setSlopeThresholdDeg] = useState(35);
  const [useSlNativeSky, setUseSlNativeSky] = useState(false);
  const [weather, setWeather] = useState<"clear" | "sunset" | "night" | "cloudy" | "light-rain" | "heavy-rain" | "snow">("clear");
  const [timeOfDay, setTimeOfDay] = useState(12);
  const [fogDensity, setFogDensity] = useState(0.01);

  const [toolMode, setToolMode] = useState<StudioToolCategory>("brush");
  const [brushTool, setBrushTool] = useState<"raise" | "lower" | "flatten" | "smooth" | "roughen" | "revert">("raise");
  const [falloff, setFalloff] = useState<BrushFalloff>("gaussian");
  const [brushRadius, setBrushRadius] = useState(() => Math.min(48, Math.max(12, Math.round(terrainSize / 16))));
  const [brushStrength, setBrushStrength] = useState(0.55);
  const [targetHeight, setTargetHeight] = useState(3.5);

  const [stampKind, setStampKind] = useState<TerrainStampKind>("plateau");
  const [stampDiameter, setStampDiameter] = useState(() => Math.min(180, Math.round(terrainSize / 4)));
  const [stampAmplitude, setStampAmplitude] = useState(12);
  const [stampRotation, setStampRotation] = useState(0);

  const [regionShape, setRegionShape] = useState<"rect" | "circle">("rect");
  const [regionFeather, setRegionFeather] = useState(12);
  const [regionSelection, setRegionSelection] = useState<{ x0: number; z0: number; x1: number; z1: number } | null>(null);

  const [splineMode, setSplineMode] = useState<"road" | "river">("road");
  const [splineWidth, setSplineWidth] = useState(12);
  const [splinePoints, setSplinePoints] = useState<Array<{ x: number; z: number }>>([]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [yaw3D, setYaw3D] = useState(0.7);
  const [pitch3D, setPitch3D] = useState(0.62);
  const [zoom3D, setZoom3D] = useState(1);
  const [globalElevationStep, setGlobalElevationStep] = useState(1);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [sourceSceneAsset, setSourceSceneAsset] = useState<File | null>(null);
  const [terrainAlbedoAsset, setTerrainAlbedoAsset] = useState<Blob | null>(null);
  const [sourceSceneObjects, setSourceSceneObjects] = useState<ScenePackSceneObjectV2[]>([]);
  const [restoredSceneRoot, setRestoredSceneRoot] = useState<THREE.Object3D | null>(null);
  const restoredSceneRootRef = useRef<THREE.Object3D | null>(null);
  const [meshImportCandidates, setMeshImportCandidates] = useState<MeshSceneCandidate[]>([]);
  const [meshCandidateActions, setMeshCandidateActions] = useState<Record<string, MeshSceneAction>>({});
  const [meshImportFileName, setMeshImportFileName] = useState<string | null>(null);
  const pendingMeshRootRef = useRef<THREE.Object3D | null>(null);
  const pendingMeshFileRef = useRef<File | null>(null);
  const [cloudPublishOpen, setCloudPublishOpen] = useState(false);
  const [cloudApiBase, setCloudApiBase] = useState("https://viewer.inrealm.cc");
  const [ownerApiKey, setOwnerApiKey] = useState("");
  const [cloudScenes, setCloudScenes] = useState<InRealmCloudScene[]>([]);
  const [targetSceneId, setTargetSceneId] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [waterSystem, setWaterSystem] = useState<SceneWaterSystemState>(() => loadSceneWaterSystem(simId));

  const baselineRef = useRef<Float32Array>(buildPresetHeightfield(GRID_RES, terrainSize, initialPreset, 20261221, 8, 3));
  const heightsRef = useRef<Float32Array>(new Float32Array(baselineRef.current));
  const splatWeightsRef = useRef<Float32Array | null>(null);
  const highResolutionSplatWeightsRef = useRef<Float32Array | null>(null);
  const terrainFrameRef = useRef<{ sizeMeters: number; centerMeters: { x: number; z: number } }>({ sizeMeters: terrainSize, centerMeters: { x: 0, z: 0 } });
  const sourceSceneTransformRef = useRef<{ scale: number; centerX: number; centerZ: number }>({ scale: 1, centerX: 0, centerZ: 0 });
  const highResolutionHeightmapRef = useRef<{ heights: Float32Array; resolution: number; heightRangeMeters: [number, number]; sizeMeters: number; centerMeters?: { x: number; z: number }; footprintMeters?: { minX: number; maxX: number; minZ: number; maxZ: number } } | null>(null);
  const historyRef = useRef<Float32Array[]>([]);
  const redoRef = useRef<Float32Array[]>([]);
  const historyFrameRef = useRef<Array<{ sizeMeters: number; centerMeters: { x: number; z: number } }>>([]);
  const redoFrameRef = useRef<Array<{ sizeMeters: number; centerMeters: { x: number; z: number } }>>([]);
  const [historyMeta, setHistoryMeta] = useState({ undo: 0, redo: 0 });

  const canvas2DRef = useRef<HTMLCanvasElement | null>(null);
  const canvas3DRef = useRef<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const meshInputRef = useRef<HTMLInputElement | null>(null);
  const scenePackInputRef = useRef<HTMLInputElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const panningRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const orbit3DRef = useRef<{ startX: number; startY: number; baseYaw: number; basePitch: number } | null>(null);
  const regionStartRef = useRef<{ x: number; z: number } | null>(null);

  const pushSnapshot = useCallback(() => {
    splatWeightsRef.current = null;
    highResolutionSplatWeightsRef.current = null;
    highResolutionHeightmapRef.current = null;
    historyRef.current.push(new Float32Array(heightsRef.current));
    historyFrameRef.current.push({ sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } });
    if (historyRef.current.length > MAX_HISTORY_STEPS) {
      historyRef.current.shift();
      historyFrameRef.current.shift();
    }
    redoRef.current = [];
    redoFrameRef.current = [];
    setHistoryMeta({ undo: historyRef.current.length, redo: 0 });
  }, []);

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    redoRef.current.push(new Float32Array(heightsRef.current));
    redoFrameRef.current.push({ sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } });
    const previousFrame = historyFrameRef.current.pop();
    if (previousFrame) terrainFrameRef.current = previousFrame;
    splatWeightsRef.current = null;
    highResolutionSplatWeightsRef.current = null;
    highResolutionHeightmapRef.current = null;
    heightsRef.current = prev;
    setHistoryMeta({ undo: historyRef.current.length, redo: redoRef.current.length });
    setRenderTick((t) => t + 1);
  }, []);

  const handleRedo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(new Float32Array(heightsRef.current));
    historyFrameRef.current.push({ sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } });
    const nextFrame = redoFrameRef.current.pop();
    if (nextFrame) terrainFrameRef.current = nextFrame;
    splatWeightsRef.current = null;
    highResolutionSplatWeightsRef.current = null;
    highResolutionHeightmapRef.current = null;
    heightsRef.current = next;
    setHistoryMeta({ undo: historyRef.current.length, redo: redoRef.current.length });
    setRenderTick((t) => t + 1);
  }, []);

  // Load persisted studio heightfield if present
  useEffect(() => {
    if (!open) return;
    historyRef.current = [];
    redoRef.current = [];
    historyFrameRef.current = [];
    redoFrameRef.current = [];
    setHistoryMeta({ undo: 0, redo: 0 });
    splatWeightsRef.current = null;
    highResolutionSplatWeightsRef.current = null;
    highResolutionHeightmapRef.current = null;
    terrainFrameRef.current = { sizeMeters: terrainSize, centerMeters: { x: 0, z: 0 } };
    const base = buildPresetHeightfield(GRID_RES, terrainSize, initialPreset, seed, islandCount, mountainRangeCount);
    baselineRef.current = base;
    try {
      const raw = window.localStorage.getItem(`${STUDIO_STORAGE_PREFIX}${simId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { heights?: number[]; seaLevel?: number; preset?: TerrainPreset; seed?: number; islandCount?: number; mountainRangeCount?: number; terrainFrame?: { sizeMeters?: number; centerMeters?: { x?: number; z?: number } } };
        if (Array.isArray(parsed.heights) && parsed.heights.length === GRID_RES * GRID_RES) {
          baselineRef.current = buildPresetHeightfield(
            GRID_RES,
            terrainSize,
            parsed.preset ?? initialPreset,
            parsed.seed ?? seed,
            parsed.islandCount ?? 8,
            parsed.mountainRangeCount ?? 3,
          );
          heightsRef.current = Float32Array.from(parsed.heights);
          const savedFrame = parsed.terrainFrame;
          if (savedFrame && Number.isFinite(savedFrame.sizeMeters) && Number(savedFrame.sizeMeters) > 0 &&
              Number.isFinite(savedFrame.centerMeters?.x) && Number.isFinite(savedFrame.centerMeters?.z)) {
            terrainFrameRef.current = { sizeMeters: Number(savedFrame.sizeMeters), centerMeters: { x: Number(savedFrame.centerMeters?.x), z: Number(savedFrame.centerMeters?.z) } };
          }
          if (typeof parsed.seaLevel === "number") setSeaLevel(parsed.seaLevel);
          if (parsed.preset) setPreset(parsed.preset);
          if (typeof parsed.seed === "number") setSeed(parsed.seed);
          if (typeof parsed.islandCount === "number") setIslandCount(parsed.islandCount);
          if (typeof parsed.mountainRangeCount === "number") setMountainRangeCount(parsed.mountainRangeCount);
          setStatusNotice("已载入上次保存的大地形数据");
          setRenderTick((t) => t + 1);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    heightsRef.current = new Float32Array(base);
    historyRef.current = [];
    redoRef.current = [];
    setHistoryMeta({ undo: 0, redo: 0 });
    setRenderTick((t) => t + 1);
  }, [open, simId, terrainSize, initialPreset]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y / [ / ] / Esc
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (e.key === "[") {
        setBrushRadius((r) => Math.max(4, Math.round(r * 0.8)));
      } else if (e.key === "]") {
        setBrushRadius((r) => Math.min(maxBrushRadius, Math.round(r * 1.25)));
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, handleUndo, handleRedo, maxBrushRadius, onClose]);

  // Render 2D Macro Top-Down Contour Map
  useEffect(() => {
    if (!open || viewMode === "3d") return;
    const canvas = canvas2DRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, w, h);

    const mapSize = Math.min(w, h) * 0.88 * zoom;
    const left = (w - mapSize) / 2 + pan.x;
    const top = (h - mapSize) / 2 + pan.y;
    const previewSizeMeters = terrainFrameRef.current.sizeMeters;
    const previewCenter = terrainFrameRef.current.centerMeters;
    const previewMapSize = mapSize * previewSizeMeters / terrainSize;
    const previewLeft = left + ((previewCenter.x - previewSizeMeters / 2 + terrainSize / 2) / terrainSize) * mapSize;
    const previewTop = top + ((previewCenter.z - previewSizeMeters / 2 + terrainSize / 2) / terrainSize) * mapSize;

    const off = document.createElement("canvas");
    off.width = GRID_RES;
    off.height = GRID_RES;
    const octx = off.getContext("2d");
    if (octx) {
      const img = octx.createImageData(GRID_RES, GRID_RES);
      const heights = heightsRef.current;
      for (let iz = 0; iz < GRID_RES; iz++) {
        for (let ix = 0; ix < GRID_RES; ix++) {
          const idx = iz * GRID_RES + ix;
          const elev = heights[idx];
          const slope = computeSlopeDeg(heights, GRID_RES, previewSizeMeters, ix, iz);
          let [r, g, b] = heightColorRgb(elev, oceanPreview ? seaLevel : -999, slope, slopeThresholdDeg);
          if (splatWeightsRef.current && !(oceanPreview && elev < seaLevel - 0.5)) {
            [r, g, b] = splatmapColorRgb(splatWeightsRef.current, idx);
          }
          // subtle contour lines every 4m
          if (Math.abs(((elev - seaLevel) % 4 + 4) % 4) < 0.22) {
            r = Math.max(0, r - 28);
            g = Math.max(0, g - 28);
            b = Math.max(0, b - 28);
          }
          img.data[idx * 4] = r;
          img.data[idx * 4 + 1] = g;
          img.data[idx * 4 + 2] = b;
          img.data[idx * 4 + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, previewLeft, previewTop, previewMapSize, previewMapSize);
    }

    // 64m grid overlay
    const stepCount = Math.max(2, Math.round(terrainSize / 64));
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= stepCount; i++) {
      const pos = i / stepCount;
      ctx.beginPath();
      ctx.moveTo(left + pos * mapSize, top);
      ctx.lineTo(left + pos * mapSize, top + mapSize);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(left, top + pos * mapSize);
      ctx.lineTo(left + mapSize, top + pos * mapSize);
      ctx.stroke();
    }

    // Draw Region Selection overlay
    if (regionSelection) {
      const toPx = (wx: number, wz: number) => ({
        x: left + ((wx + terrainSize / 2) / terrainSize) * mapSize,
        y: top + ((wz + terrainSize / 2) / terrainSize) * mapSize,
      });
      const p0 = toPx(regionSelection.x0, regionSelection.z0);
      const p1 = toPx(regionSelection.x1, regionSelection.z1);
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.lineWidth = 2;
      if (regionShape === "circle") {
        const cx = (p0.x + p1.x) / 2;
        const cy = (p0.y + p1.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.abs(p1.x - p0.x) / 2, Math.abs(p1.y - p0.y) / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
        ctx.strokeRect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
      }
      ctx.restore();
    }

    // Draw Spline preview
    if (splinePoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = splineMode === "river" ? "#38bdf8" : "#fbbf24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      splinePoints.forEach((pt, i) => {
        const px = left + ((pt.x + terrainSize / 2) / terrainSize) * mapSize;
        const py = top + ((pt.z + terrainSize / 2) / terrainSize) * mapSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      splinePoints.forEach((pt) => {
        const px = left + ((pt.x + terrainSize / 2) / terrainSize) * mapSize;
        const py = top + ((pt.z + terrainSize / 2) / terrainSize) * mapSize;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(124, 108, 255, 0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, mapSize, mapSize);

    // Draw independent Lakes, Streams & Auto-detected Waterfalls
    const worldToPx = (wx: number, wz: number) => ({
      x: left + ((wx + terrainSize / 2) / terrainSize) * mapSize,
      y: top + ((wz + terrainSize / 2) / terrainSize) * mapSize,
    });
    for (const lake of waterSystem.lakes) {
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.42)";
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (lake.boundaryPoints && lake.boundaryPoints.length >= 3) {
        lake.boundaryPoints.forEach((point, index) => {
          const p = worldToPx(point.x, point.z);
          if (index === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
      } else {
        const c = worldToPx(lake.centerX, lake.centerZ);
        const rxPx = (lake.radiusX / terrainSize) * mapSize;
        const rzPx = (lake.radiusZ / terrainSize) * mapSize;
        ctx.ellipse(c.x, c.y, Math.max(4, rxPx), Math.max(4, rzPx), 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const stream of waterSystem.streams) {
      if (stream.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = Math.max(2, (stream.widthMeters / terrainSize) * mapSize);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      stream.points.forEach((pt, idx) => {
        const p = worldToPx(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }
    for (const wf of waterSystem.waterfalls) {
      const p = worldToPx((wf.topX + wf.bottomX) / 2, (wf.topZ + wf.bottomZ) / 2);
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 6);
      ctx.lineTo(p.x + 6, p.y);
      ctx.lineTo(p.x, p.y + 6);
      ctx.lineTo(p.x - 6, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [open, viewMode, renderTick, zoom, pan, oceanPreview, seaLevel, slopeThresholdDeg, terrainSize, regionSelection, regionShape, splinePoints, splineMode, waterSystem]);

  // Render the editable heightfield with a real Three.js WebGL scene.
  useEffect(() => {
    if (!open || viewMode === "2d") return;
    const canvas = canvas3DRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      setStatusNotice("当前浏览器无法初始化 WebGL，无法显示真实 3D 地形预览。");
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#9db9ca");
    const oceanColors = oceanPalette === "deep"
      ? { shallow: "#167da0", deep: "#031d3d", preview: "#075477" }
      : oceanPalette === "dusk"
        ? { shallow: "#d28b79", deep: "#3b365d", preview: "#805f83" }
        : { shallow: "#38c9c0", deep: "#06466b", preview: "#238db8" };
    const skyColor = weather === "night" ? "#10172d"
      : weather === "sunset" ? "#d99a78"
      : weather === "cloudy" || weather === "heavy-rain" ? "#647586"
      : weather === "light-rain" ? "#8399a7"
      : weather === "snow" ? "#b8c8d2"
      : timeOfDay < 6 || timeOfDay > 19 ? "#263a5b"
      : "#9db9ca";
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(horizonFog ? skyColor : "#9db9ca", terrainSize * 0.5, terrainSize * (fogDensity > 0 ? Math.max(1.2, 1 / fogDensity) : 5.5));

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, terrainSize * 12);
    const heights = heightsRef.current;
    const previewSizeMeters = terrainFrameRef.current.sizeMeters;
    const previewCenter = terrainFrameRef.current.centerMeters;
    const positions = new Float32Array(GRID_RES * GRID_RES * 3);
    const colors = new Float32Array(GRID_RES * GRID_RES * 3);
    const indices = new Uint32Array((GRID_RES - 1) * (GRID_RES - 1) * 6);
    let indexCursor = 0;
    const terrainColor = new THREE.Color();
    let minHeight = Number.POSITIVE_INFINITY;
    let maxHeight = Number.NEGATIVE_INFINITY;
    let heightSum = 0;

    for (let iz = 0; iz < GRID_RES; iz++) {
      for (let ix = 0; ix < GRID_RES; ix++) {
        const index = iz * GRID_RES + ix;
        const elevation = heights[index];
        minHeight = Math.min(minHeight, elevation);
        maxHeight = Math.max(maxHeight, elevation);
        heightSum += elevation;
        const offset = index * 3;
        positions[offset] = (ix / (GRID_RES - 1) - 0.5) * previewSizeMeters;
        positions[offset + 1] = elevation;
        positions[offset + 2] = (iz / (GRID_RES - 1) - 0.5) * previewSizeMeters;
        const slope = computeSlopeDeg(heights, GRID_RES, previewSizeMeters, ix, iz);
        let [red, green, blue] = heightColorRgb(elevation, oceanPreview ? seaLevel : -999, slope, slopeThresholdDeg);
        if (splatWeightsRef.current && !(oceanPreview && elevation < seaLevel - 0.5)) {
          [red, green, blue] = splatmapColorRgb(splatWeightsRef.current, index);
        }
        terrainColor.setRGB(red / 255, green / 255, blue / 255, THREE.SRGBColorSpace);
        colors[offset] = terrainColor.r;
        colors[offset + 1] = terrainColor.g;
        colors[offset + 2] = terrainColor.b;
      }
    }

    for (let iz = 0; iz < GRID_RES - 1; iz++) {
      for (let ix = 0; ix < GRID_RES - 1; ix++) {
        const a = iz * GRID_RES + ix;
        const b = a + 1;
        const c = a + GRID_RES;
        const d = c + 1;
        indices[indexCursor++] = a;
        indices[indexCursor++] = c;
        indices[indexCursor++] = b;
        indices[indexCursor++] = b;
        indices[indexCursor++] = c;
        indices[indexCursor++] = d;
      }
    }

    const terrainGeometry = new THREE.BufferGeometry();
    terrainGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    terrainGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const terrainUvs = new Float32Array(GRID_RES * GRID_RES * 2);
    for (let iz = 0; iz < GRID_RES; iz++) for (let ix = 0; ix < GRID_RES; ix++) {
      const uvOffset = (iz * GRID_RES + ix) * 2;
      terrainUvs[uvOffset] = ix / (GRID_RES - 1);
      terrainUvs[uvOffset + 1] = iz / (GRID_RES - 1);
    }
    terrainGeometry.setAttribute("uv", new THREE.BufferAttribute(terrainUvs, 2));
    terrainGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    terrainGeometry.computeVertexNormals();

    const terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
    terrainMesh.position.set(previewCenter.x, 0, previewCenter.z);
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    const previewSceneRoot = restoredSceneRoot?.clone(true) ?? null;
    let terrainAlbedoTexture: THREE.Texture | null = null;
    let terrainAlbedoUrl: string | null = null;
    let terrainAlbedoLoadCancelled = false;
    if (terrainAlbedoAsset) {
      terrainAlbedoUrl = URL.createObjectURL(terrainAlbedoAsset);
      new THREE.TextureLoader().load(terrainAlbedoUrl, (texture) => {
        // The bake's top image row represents minimum world Z, matching UV v=0.
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        if (terrainAlbedoLoadCancelled) {
          texture.dispose();
          return;
        }
        terrainAlbedoTexture = texture;
        terrainMaterial.map = texture;
        terrainMaterial.vertexColors = false;
        terrainMaterial.needsUpdate = true;
      });
    }
    if (previewSceneRoot) scene.add(previewSceneRoot);

    // Animated ocean surface: vertical vertex displacement plus color/fog blending.
    let waterMesh: THREE.Mesh | null = null;
    let oceanMaterial: THREE.ShaderMaterial | null = null;
    if (oceanPreview) {
      const waterGeometry = new THREE.PlaneGeometry(terrainSize * 1.08, terrainSize * 1.08, 96, 96);
      waterGeometry.rotateX(-Math.PI / 2);
      oceanMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uWaveAmplitude: { value: waveAmplitude },
          uWaveFrequency: { value: waveFrequency },
          uShallow: { value: new THREE.Color(oceanColors.shallow) },
          uDeep: { value: new THREE.Color(oceanColors.deep) },
          uSky: { value: new THREE.Color(skyColor) },
          uHorizonFog: { value: horizonFog ? 1 : 0 },
          uFogDensity: { value: fogDensity },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uWaveAmplitude;
          uniform float uWaveFrequency;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            vUv = uv;
            float waveA = sin(position.x * uWaveFrequency + uTime * 0.85);
            float waveB = cos(position.z * uWaveFrequency * 0.72 - uTime * 0.63);
            vWave = waveA * waveB;
            vec3 displaced = position;
            displaced.y += vWave * uWaveAmplitude;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uShallow;
          uniform vec3 uDeep;
          uniform vec3 uSky;
          uniform float uHorizonFog;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            float depth = smoothstep(0.05, 0.95, vUv.y);
            vec3 water = mix(uShallow, uDeep, depth * 0.82);
            float crest = smoothstep(0.55, 0.96, vWave);
            water = mix(water, vec3(0.88, 0.97, 1.0), crest * 0.10);
            float fogAmount = uHorizonFog * clamp(uFogDensity * 4.0, 0.0, 1.0) * smoothstep(0.48, 1.0, vUv.y);
            water = mix(water, uSky, fogAmount * 0.42);
            gl_FragColor = vec4(water, 0.84);
          }
        `,
      });
      waterMesh = new THREE.Mesh(waterGeometry, oceanMaterial);
      waterMesh.position.y = seaLevel + 0.04;
      waterMesh.receiveShadow = true;
      scene.add(waterMesh);
    }

    const localWaterGeometries: THREE.BufferGeometry[] = [];
    const localWaterMaterials: THREE.Material[] = [];
    for (const lake of waterSystem.lakes) {
      let geometry: THREE.BufferGeometry;
      if (lake.boundaryPoints && lake.boundaryPoints.length >= 3) {
        const points = lake.boundaryPoints
          .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.z))
          .filter((point, index, all) => index === 0 ||
            Math.hypot(point.x - all[index - 1]!.x, point.z - all[index - 1]!.z) > 1e-4);
        if (points.length > 2 && Math.hypot(
          points[0]!.x - points[points.length - 1]!.x,
          points[0]!.z - points[points.length - 1]!.z,
        ) < 1e-4) points.pop();
        const contour = points.map((point) => new THREE.Vector2(point.x, point.z));
        const triangles = contour.length >= 3 ? THREE.ShapeUtils.triangulateShape(contour, []) : [];
        if (triangles.length > 0) {
          geometry = new THREE.BufferGeometry();
          // boundaryPoints are stored in Scene Root local X/Z coordinates.
          // The lake mesh itself is positioned at centerX/centerZ below, so its
          // geometry must be center-relative or the polygon is translated twice.
          geometry.setAttribute("position", new THREE.Float32BufferAttribute(
            points.flatMap((point) => [point.x - lake.centerX, 0, point.z - lake.centerZ]), 3,
          ));
          geometry.setIndex(triangles.flatMap((triangle) => triangle));
          geometry.computeVertexNormals();
        } else {
          geometry = new THREE.CircleGeometry(1, 48);
          geometry.rotateX(-Math.PI / 2);
          geometry.scale(Math.max(1, lake.radiusX), 1, Math.max(1, lake.radiusZ));
        }
      } else {
        geometry = new THREE.CircleGeometry(1, 48);
        geometry.rotateX(-Math.PI / 2);
        geometry.scale(Math.max(1, lake.radiusX), 1, Math.max(1, lake.radiusZ));
      }
      const material = new THREE.MeshPhysicalMaterial({
        color: lake.shallowColor, roughness: 0.16, metalness: 0.08,
        transparent: true, opacity: lake.opacity, clearcoat: 0.85,
        depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(lake.centerX, lake.waterLevelY + 0.035, lake.centerZ);
      scene.add(mesh);
      localWaterGeometries.push(geometry);
      localWaterMaterials.push(material);
    }

    const flowMaterials: THREE.ShaderMaterial[] = [];
    for (const stream of waterSystem.streams) {
      if (stream.points.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(stream.points.map((point) =>
        new THREE.Vector3(point.x, point.y + 0.06, point.z),
      ));
      const segments = Math.max(32, stream.points.length * 16);
      const positions = new Float32Array((segments + 1) * 2 * 3);
      const uvs = new Float32Array((segments + 1) * 2 * 2);
      const indices = new Uint32Array(segments * 6);
      const halfWidth = Math.max(0.5, stream.widthMeters * 0.5);
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const point = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t).setY(0).normalize();
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(halfWidth);
        const left = point.clone().add(side), right = point.clone().sub(side);
        positions.set([left.x, left.y, left.z, right.x, right.y, right.z], i * 6);
        uvs.set([0, t * 8, 1, t * 8], i * 4);
        if (i < segments) {
          const vertex = i * 2;
          const offset = i * 6;
          indices.set([vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2], offset);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeVertexNormals();
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: Math.max(0.1, stream.flowSpeed) },
          uFoam: { value: Math.max(0, Math.min(1, stream.foamIntensity ?? 0.35)) },
          uWater: { value: new THREE.Color(stream.shallowColor) },
          uFoamColor: { value: new THREE.Color(stream.foamColor) },
          uFogColor: { value: new THREE.Color(skyColor) },
          uFogNear: { value: terrainSize * 0.5 },
          uFogFar: { value: terrainSize * (fogDensity > 0 ? Math.max(1.2, 1 / fogDensity) : 5.5) },
          uFogEnabled: { value: horizonFog ? 1 : 0 },
        },
        vertexShader: `varying vec2 vUv; varying float vFogDepth; void main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vFogDepth = -mvPosition.z; gl_Position = projectionMatrix * mvPosition; }`,
        fragmentShader: `uniform float uTime; uniform float uSpeed; uniform float uFoam; uniform vec3 uWater; uniform vec3 uFoamColor; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uFogEnabled; varying vec2 vUv; varying float vFogDepth; void main() { float flow = fract(vUv.y * 1.8 - uTime * uSpeed * 0.22); float ripple = (1.0 - smoothstep(0.02, 0.18, flow)) * 0.18; float crest = sin(vUv.x * 31.0 + vUv.y * 5.0 - uTime * uSpeed * 1.8) * 0.5 + 0.5; float foam = smoothstep(0.78, 0.98, crest) * uFoam; vec3 color = mix(uWater, uFoamColor, clamp(ripple + foam, 0.0, 1.0)); float fog = uFogEnabled * smoothstep(uFogNear, uFogFar, vFogDepth); color = mix(color, uFogColor, fog); gl_FragColor = vec4(color, 0.88); }`,
      });
      const ribbon = new THREE.Mesh(geometry, material);
      ribbon.renderOrder = 3;
      scene.add(ribbon);
      localWaterGeometries.push(geometry);
      localWaterMaterials.push(material);
      flowMaterials.push(material);
    }

    // Render waterfall curtains in the 3D authoring preview as well as on the 2D map.
    for (const waterfall of waterSystem.waterfalls) {
      const dx = waterfall.bottomX - waterfall.topX;
      const dz = waterfall.bottomZ - waterfall.topZ;
      const horizontalLength = Math.hypot(dx, dz);
      if (waterfall.widthMeters <= 0 || waterfall.dropHeightMeters <= 0) continue;
      const halfWidth = waterfall.widthMeters * 0.5;
      // A near-vertical fall has no horizontal flow vector; use world X as
      // its width axis instead of suppressing the waterfall preview.
      const sideX = horizontalLength < 0.01 ? halfWidth : (-dz / horizontalLength) * halfWidth;
      const sideZ = horizontalLength < 0.01 ? 0 : (dx / horizontalLength) * halfWidth;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([
        waterfall.topX + sideX, waterfall.topY, waterfall.topZ + sideZ,
        waterfall.topX - sideX, waterfall.topY, waterfall.topZ - sideZ,
        waterfall.bottomX + sideX, waterfall.bottomY, waterfall.bottomZ + sideZ,
        waterfall.bottomX - sideX, waterfall.bottomY, waterfall.bottomZ - sideZ,
      ], 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
      geometry.setIndex([0, 2, 1, 2, 3, 1]);
      geometry.computeVertexNormals();
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: Math.max(0.1, waterfall.flowSpeed) },
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime; uniform float uSpeed; varying vec2 vUv; void main() { float streak = sin(vUv.x * 42.0 + vUv.y * 8.0 - uTime * uSpeed * 5.0) * 0.5 + 0.5; float flow = smoothstep(0.08, 0.9, fract(vUv.y * 2.8 - uTime * uSpeed * 0.32)); float alpha = 0.34 + streak * 0.22 + flow * 0.16; vec3 color = mix(vec3(0.45, 0.78, 0.91), vec3(0.88, 0.97, 1.0), streak * 0.65); gl_FragColor = vec4(color, alpha); }`,
      });
      const curtain = new THREE.Mesh(geometry, material);
      curtain.renderOrder = 4;
      scene.add(curtain);
      localWaterGeometries.push(geometry);
      localWaterMaterials.push(material);
      flowMaterials.push(material);
      if (waterfall.mistEnabled) {
        const mistGeometry = new THREE.BufferGeometry();
        const mistPositions: number[] = [];
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          const spread = (0.25 + t * 0.75) * halfWidth;
          const angle = i * 2.399963229728653;
          mistPositions.push(
            waterfall.bottomX + Math.cos(angle) * spread,
            waterfall.bottomY + 0.15 + (i % 5) * 0.12,
            waterfall.bottomZ + Math.sin(angle) * spread,
          );
        }
        mistGeometry.setAttribute("position", new THREE.Float32BufferAttribute(mistPositions, 3));
        const mistMaterial = new THREE.PointsMaterial({
          color: "#dff6ff", size: 0.22, transparent: true, opacity: 0.48,
          depthWrite: false, sizeAttenuation: true,
        });
        const mist = new THREE.Points(mistGeometry, mistMaterial);
        mist.renderOrder = 5;
        scene.add(mist);
        localWaterGeometries.push(mistGeometry);
        localWaterMaterials.push(mistMaterial);
      }
    }

    const groundGeometry = new THREE.PlaneGeometry(terrainSize * 2.8, terrainSize * 2.8);
    groundGeometry.rotateX(-Math.PI / 2);
    const groundMaterial = new THREE.MeshStandardMaterial({ color: "#344653", roughness: 1 });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.position.y = minHeight - Math.max(2, terrainSize * 0.015);
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(terrainSize, Math.max(8, Math.round(terrainSize / 16)), "#b9d0dc", "#718997");
    grid.position.y = ground.position.y + 0.025;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const material of gridMaterials) {
      material.transparent = true;
      material.opacity = 0.2;
    }
    scene.add(grid);

    const hemisphere = new THREE.HemisphereLight("#e8f6ff", "#4b5946", 2.0);
    scene.add(hemisphere);
    const sun = new THREE.DirectionalLight("#fff2d8", 3.2);
    sun.position.set(-terrainSize * 0.7, terrainSize * 1.25, terrainSize * 0.55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -terrainSize;
    sun.shadow.camera.right = terrainSize;
    sun.shadow.camera.top = terrainSize;
    sun.shadow.camera.bottom = -terrainSize;
    sun.shadow.bias = -0.00015;
    scene.add(sun);
    sun.target.position.set(previewCenter.x, heightSum / heights.length, previewCenter.z);
    scene.add(sun.target);

    const targetY = (minHeight + maxHeight) * 0.5;
    const distance = Math.max(terrainSize, previewSizeMeters) * 1.9 / zoom3D;
    const horizontal = Math.cos(pitch3D) * distance;
    camera.position.set(
      previewCenter.x + Math.sin(yaw3D) * horizontal,
      targetY + Math.sin(pitch3D) * distance,
      previewCenter.z + Math.cos(yaw3D) * horizontal,
    );
    camera.lookAt(previewCenter.x, targetY, previewCenter.z);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const resize = () => {
      const width = Math.max(1, canvas.clientWidth || canvas.width);
      const height = Math.max(1, canvas.clientHeight || canvas.height);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(canvas);
    resize();
    renderer.setAnimationLoop((time) => {
      const seconds = time * 0.001;
      if (oceanMaterial) oceanMaterial.uniforms.uTime.value = seconds;
      for (const material of flowMaterials) material.uniforms.uTime.value = seconds;
      renderer.render(scene, camera);
    });

    return () => {
      terrainAlbedoLoadCancelled = true;
      resizeObserver?.disconnect();
      terrainGeometry.dispose();
      terrainMaterial.dispose();
      waterMesh?.geometry.dispose();
      if (waterMesh?.material instanceof THREE.Material) waterMesh.material.dispose();
      for (const geometry of localWaterGeometries) geometry.dispose();
      for (const material of localWaterMaterials) material.dispose();
      if (previewSceneRoot) scene.remove(previewSceneRoot);
      terrainAlbedoTexture?.dispose();
      if (terrainAlbedoUrl) URL.revokeObjectURL(terrainAlbedoUrl);
      renderer.setAnimationLoop(null);
      groundGeometry.dispose();
      groundMaterial.dispose();
      grid.geometry.dispose();
      for (const material of gridMaterials) material.dispose();
      renderer.dispose();
    };
  }, [open, viewMode, renderTick, yaw3D, pitch3D, zoom3D, oceanPreview, seaLevel, slopeThresholdDeg, terrainSize, oceanPalette, waveAmplitude, horizonFog, fogDensity, weather, timeOfDay, waterSystem, restoredSceneRoot, terrainAlbedoAsset]);

  if (!open) return null;

  const clientToWorld2D = (clientX: number, clientY: number): { x: number; z: number } | null => {
    const canvas = canvas2DRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((clientY - rect.top) / rect.height) * canvas.height;
    const mapSize = Math.min(canvas.width, canvas.height) * 0.88 * zoom;
    const left = (canvas.width - mapSize) / 2 + pan.x;
    const top = (canvas.height - mapSize) / 2 + pan.y;
    const frame = terrainFrameRef.current;
    const patchSize = mapSize * frame.sizeMeters / terrainSize;
    const patchLeft = left + ((frame.centerMeters.x - frame.sizeMeters / 2 + terrainSize / 2) / terrainSize) * mapSize;
    const patchTop = top + ((frame.centerMeters.z - frame.sizeMeters / 2 + terrainSize / 2) / terrainSize) * mapSize;
    const u = (cx - patchLeft) / patchSize;
    const v = (cy - patchTop) / patchSize;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return { x: frame.centerMeters.x + (u - 0.5) * frame.sizeMeters, z: frame.centerMeters.z + (v - 0.5) * frame.sizeMeters };
  };

  const handle2DPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2 || e.button === 1) {
      panningRef.current = { startX: e.clientX, startY: e.clientY, baseX: pan.x, baseY: pan.y };
      return;
    }
    const world = clientToWorld2D(e.clientX, e.clientY);
    if (!world) return;

    if (toolMode === "brush") {
      pushSnapshot();
      draggingRef.current = true;
      const frame = terrainFrameRef.current;
      applyStudioBrush(heightsRef.current, baselineRef.current, GRID_RES, frame.sizeMeters, world.x - frame.centerMeters.x, world.z - frame.centerMeters.z, brushRadius, brushStrength, brushTool, falloff, targetHeight);
      setRenderTick((t) => t + 1);
    } else if (toolMode === "stamp") {
      pushSnapshot();
      const frame = terrainFrameRef.current;
      applyTerrainStamp(heightsRef.current, GRID_RES, frame.sizeMeters, world.x - frame.centerMeters.x, world.z - frame.centerMeters.z, stampKind, stampDiameter, stampAmplitude, stampRotation);
      if (stampKind === "lake") {
        const source = heightsRef.current;
        let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
        for (const value of source) { min = Math.min(min, value); max = Math.max(max, value); }
        const span = Math.max(0.0001, max - min);
        const terrain = createTerrainV2FromHeightfield(source, GRID_RES, frame.sizeMeters, seaLevel);
        terrain.centerMeters = { ...frame.centerMeters };
        carveLakeBasin(terrain, { center: world, radiusMeters: stampDiameter / 2, depthMeters: Math.max(1, Math.abs(stampAmplitude)) });
        heightsRef.current = Float32Array.from(terrain.heights, (value) => min + value * span);
        const localLevel = sampleHeightAtWorld(heightsRef.current, GRID_RES, frame.sizeMeters, world.x - frame.centerMeters.x, world.z - frame.centerMeters.z) + Math.abs(stampAmplitude) * 0.55;
        const lake: LakeWaterBody = {
          id: `lake-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          name: `湖泊 #${waterSystem.lakes.length + 1}`,
          centerX: world.x,
          centerZ: world.z,
          radiusX: stampDiameter / 2,
          radiusZ: stampDiameter / 2,
          waterLevelY: Number(localLevel.toFixed(2)),
          shallowColor: "#38bdf8",
          deepColor: "#0c4a6e",
          opacity: 0.85,
        };
        setWaterSystem((prev) => ({ ...prev, lakes: [...prev.lakes, lake] }));
        setStatusNotice(`已盖印湖泊并自动创建独立湖面（水位 ${lake.waterLevelY}m）`);
      } else {
        setStatusNotice(`已盖印「${STAMP_LABELS.find((s) => s.id === stampKind)?.label ?? stampKind}」`);
      }
      setRenderTick((t) => t + 1);
    } else if (toolMode === "region") {
      regionStartRef.current = world;
      setRegionSelection({ x0: world.x, z0: world.z, x1: world.x, z1: world.z });
    } else if (toolMode === "spline") {
      setSplinePoints((prev) => {
        if (prev.length >= 256) {
          setStatusNotice("自由水体岸线最多允许 256 个控制点，请完成当前印章或清空后重画。");
          return prev;
        }
        return [...prev, world];
      });
    }
  };

  const handle2DPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panningRef.current) {
      setPan({
        x: panningRef.current.baseX + (e.clientX - panningRef.current.startX),
        y: panningRef.current.baseY + (e.clientY - panningRef.current.startY),
      });
      return;
    }
    const world = clientToWorld2D(e.clientX, e.clientY);
    if (!world) return;
    if (draggingRef.current && toolMode === "brush") {
      const frame = terrainFrameRef.current;
      applyStudioBrush(heightsRef.current, baselineRef.current, GRID_RES, frame.sizeMeters, world.x - frame.centerMeters.x, world.z - frame.centerMeters.z, brushRadius, brushStrength, brushTool, falloff, targetHeight);
      setRenderTick((t) => t + 1);
    } else if (regionStartRef.current && toolMode === "region") {
      setRegionSelection({
        x0: regionStartRef.current.x,
        z0: regionStartRef.current.z,
        x1: world.x,
        z1: world.z,
      });
    }
  };

  const handle2DPointerUp = () => {
    draggingRef.current = false;
    panningRef.current = null;
    regionStartRef.current = null;
  };

  const handleGlobalElevation = (direction: 1 | -1) => {
    const amount = Math.max(0.1, Math.min(100, globalElevationStep));
    const delta = direction * amount;
    pushSnapshot();
    heightsRef.current = offsetTerrainHeightfield(heightsRef.current, delta);
    setRenderTick((tick) => tick + 1);
    setStatusNotice(`整张地形已${direction > 0 ? "抬高" : "降低"} ${amount.toFixed(1)} m；海平面保持不变，可撤销。`);
  };
  const activePbrLayers = pbrLayers ?? loadSavedTerrainPbrLayers(simId);
  const activeElevationRanges = elevationRanges ?? DEFAULT_ELEVATION_RANGES;

  const buildScenePackV2Payload = () => {
    const highResolutionSource = highResolutionHeightmapRef.current;
    const exportResolution = highResolutionSource?.resolution ?? v2Resolution;
    const exportHeights = highResolutionSource
      ? Float32Array.from(
          highResolutionSource.heights,
          (value) => highResolutionSource.heightRangeMeters[0] +
            value * (highResolutionSource.heightRangeMeters[1] - highResolutionSource.heightRangeMeters[0]),
        )
      : resampleHeightfield(heightsRef.current, GRID_RES, exportResolution);
    const sourceTransform = sourceSceneTransformRef.current;
    const toSourcePoint = (x: number, z: number) => editorToSourceXZ({ x, z }, sourceTransform);
    const toSourceLength = (value: number) => transformSceneLengthToSource(value, sourceTransform);
    const terrain = createTerrainV2FromHeightfield(exportHeights, exportResolution, toSourceLength(terrainFrameRef.current.sizeMeters), seaLevel);
    terrain.centerMeters = toSourcePoint(terrainFrameRef.current.centerMeters.x, terrainFrameRef.current.centerMeters.z);
    if (highResolutionSource) {
      terrain.heights = new Float32Array(highResolutionSource.heights);
      if (highResolutionSource.centerMeters) terrain.centerMeters = toSourcePoint(highResolutionSource.centerMeters.x, highResolutionSource.centerMeters.z);
      if (highResolutionSource.footprintMeters) {
        const footprint = highResolutionSource.footprintMeters;
        const corners = [
          toSourcePoint(footprint.minX, footprint.minZ),
          toSourcePoint(footprint.minX, footprint.maxZ),
          toSourcePoint(footprint.maxX, footprint.minZ),
          toSourcePoint(footprint.maxX, footprint.maxZ),
        ];
        terrain.footprintMeters = {
          minX: Math.min(...corners.map((point) => point.x)),
          maxX: Math.max(...corners.map((point) => point.x)),
          minZ: Math.min(...corners.map((point) => point.z)),
          maxZ: Math.max(...corners.map((point) => point.z)),
        };
      }
    }
    if (highResolutionSplatWeightsRef.current) {
      terrain.splatWeights = new Float32Array(highResolutionSplatWeightsRef.current);
    } else if (splatWeightsRef.current) {
      terrain.splatWeights = resampleSplatWeights(splatWeightsRef.current, GRID_RES, exportResolution);
    }
    let minHeight = highResolutionSource?.heightRangeMeters[0] ?? Number.POSITIVE_INFINITY;
    let maxHeight = highResolutionSource?.heightRangeMeters[1] ?? Number.NEGATIVE_INFINITY;
    if (!highResolutionSource) {
      for (const value of heightsRef.current) { minHeight = Math.min(minHeight, value); maxHeight = Math.max(maxHeight, value); }
    }
    const waterJson = serializeWaterV2({
      ocean: {
        enabled: oceanPreview, levelMeters: seaLevel,
        shallowColor: oceanPalette === "deep" ? "#167da0" : oceanPalette === "dusk" ? "#d28b79" : "#38c9c0",
        deepColor: oceanPalette === "deep" ? "#031d3d" : oceanPalette === "dusk" ? "#3b365d" : "#06466b",
        waveAmplitude, waveFrequency, horizonFog,
      },
      lakes: waterSystem.lakes.map((lake) => ({
        id: lake.id, center: toSourcePoint(lake.centerX, lake.centerZ),
        radiusMeters: toSourceLength(Math.max(lake.radiusX, lake.radiusZ)),
        radiusX: toSourceLength(lake.radiusX), radiusZ: toSourceLength(lake.radiusZ),
        elevationMeters: lake.waterLevelY, rippleStrength: 0.18,
        ...(lake.boundaryPoints?.length ? { boundaryPoints: lake.boundaryPoints.map((point) => ({ x: point.x, z: point.z })) } : {}),
        shallowColor: lake.shallowColor, deepColor: lake.deepColor, opacity: lake.opacity,
      })),
      streams: waterSystem.streams.map((stream) => ({
        id: stream.id, points: stream.points.map((point) => ({ ...toSourcePoint(point.x, point.z), y: point.y })),
        widthMeters: toSourceLength(stream.widthMeters), flowSpeed: stream.flowSpeed, foamIntensity: stream.foamIntensity ?? 0.35,
        shallowColor: stream.shallowColor, foamColor: stream.foamColor, reverseFlow: stream.reverseFlow,
      })),
      waterfalls: waterSystem.waterfalls.map((waterfall) => ({
        ...waterfall,
        topX: toSourcePoint(waterfall.topX, waterfall.topZ).x,
        topZ: toSourcePoint(waterfall.topX, waterfall.topZ).z,
        bottomX: toSourcePoint(waterfall.bottomX, waterfall.bottomZ).x,
        bottomZ: toSourcePoint(waterfall.bottomX, waterfall.bottomZ).z,
        widthMeters: toSourceLength(waterfall.widthMeters),
      })) as ScenePackWaterfallV2[],
      waterfallSlopeThresholdDeg: waterSystem.waterfallSlopeThresholdDeg,
      waterfallMinDropMeters: waterSystem.waterfallMinDropMeters,
    });
    const sceneAssets: ScenePackAssetInput[] = [
      ...(sourceSceneAsset ? [{ path: "assets/source-scene.glb", contentType: "model/gltf-binary", data: sourceSceneAsset }] : []),
      ...(terrainAlbedoAsset ? [{ path: "assets/terrain-albedo.png", contentType: "image/png", data: terrainAlbedoAsset }] : []),
    ];
    const savedPbrLayers = activePbrLayers;
    const materialLayers: ScenePackTerrainMaterialLayerV2[] = savedPbrLayers.map((layer, index) => {
      const descriptor: ScenePackTerrainMaterialLayerV2 = {
        index: index as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
        name: layer.name,
        preset: layer.preset,
        tileScale: layer.tileScale,
      };
      const maps = [
        ["albedo", layer.customUrl],
        ["normal", layer.normalUrl],
        ["roughness", layer.roughnessUrl],
        ["ao", layer.aoUrl],
        ["metallic", layer.metallicUrl],
      ] as const;
      for (const [slot, url] of maps) {
        const asset = dataUrlToScenePackAsset(url, index, slot);
        if (!asset) continue;
        sceneAssets.push(asset);
        descriptor[slot] = asset.path;
      }
      return descriptor;
    });
    const scene = createSceneManifestV2(terrain, [minHeight, Math.max(minHeight + 0.001, maxHeight)], {
      skySource: useSlNativeSky ? "sl-native" : "custom", weather, timeOfDay, fogDensity,
    }, sceneAssets.map(({ path, contentType }) => ({ path, contentType })), sourceSceneObjects, materialLayers, activeElevationRanges);
    return {
      terrain,
      scene,
      waterJson,
      sceneJson: JSON.stringify(scene, null, 2),
      heightmap: encodeHeightmapPng(terrain),
      splatmap: encodeSplatmapPng(terrain),
      assets: sceneAssets,
    };
  };

  const handleExportScenePackV2 = async () => {
    try {
      const payload = buildScenePackV2Payload();
      const archive = await createScenePackV2Archive(payload.terrain, payload.scene, payload.waterJson, payload.assets);
      const url = URL.createObjectURL(archive);
      const link = document.createElement("a");
      link.href = url; link.download = `${simTitle.replace(/[^a-z0-9_-]+/gi, "-") || "inrealm-scene"}.inrealm`;
      link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusNotice(payload.assets.length
        ? `已导出 Scene Pack v2：${payload.terrain.resolution}² Float32 高度图、原始 GLB、${sourceSceneObjects.length} 条网格用途记录和水体。`
        : `已导出 Scene Pack v2：${payload.terrain.resolution}² Float32 heightmap、兼容 PNG heightmap、splatmap、water.json 与 scene.json。未附带原始 GLB 场景资源。`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "Scene Pack v2 导出失败");
    }
  };

  const handleImportScenePack = async (file: File) => {
    try {
      const loaded = await loadScenePackV2Archive(file);
      const terrainBlob = loaded.files.get(loaded.scene.terrain.heightmap);
      if (!terrainBlob) throw new Error("Scene Pack 缺少高度图");
      const floatHeightmapBlob = loaded.scene.terrain.heightmapFloat32 ? loaded.files.get(loaded.scene.terrain.heightmapFloat32) : undefined;
      let normalized: Float32Array;
      if (floatHeightmapBlob) {
        normalized = await decodeScenePackHeightmapFloat32(floatHeightmapBlob, loaded.scene.terrain.resolution);
      } else {
        normalized = await decodeScenePackHeightmap(terrainBlob, loaded.scene.terrain.resolution);
      }
      const [minY, maxY] = loaded.scene.terrain.heightRangeMeters;
      const sourceHeights = resampleHeightfield(normalized, loaded.scene.terrain.resolution, GRID_RES);
      const restoredHeights = Float32Array.from(sourceHeights, (value) => minY + value * (maxY - minY));
      const splatmapBlob = loaded.files.get(loaded.scene.terrain.splatmap);
      if (!splatmapBlob) throw new Error("Scene Pack 缺少材质权重图");
      const sourceSplatWeights = await decodeScenePackSplatmap(splatmapBlob, loaded.scene.terrain.resolution);
      const restoredSplatWeights = resampleSplatWeights(sourceSplatWeights, loaded.scene.terrain.resolution, GRID_RES);

      if (loaded.scene.terrain.elevationRanges) {
        onApplyElevationRanges?.(normalizeTerrainElevationRanges(loaded.scene.terrain.elevationRanges));
      }
      let pbrLayerCount = 0;
      let pbrStorageSaved = true;
      if (loaded.scene.terrain.materialLayers?.length) {
        const materialLayerByIndex = new Map(
          loaded.scene.terrain.materialLayers.map((layer) => [layer.index, layer]),
        );
        const restoredPbrLayers = await Promise.all(DEFAULT_TERRAIN_LAYERS.map(async (defaults) => {
          const layer = materialLayerByIndex.get(defaults.index);
          if (!layer) return { ...defaults };
          const readTexture = async (assetPath?: string): Promise<string | null> => {
            if (!assetPath) return null;
            const blob = loaded.files.get(assetPath);
            if (!blob) throw new Error(`Scene Pack 缺少 PBR 贴图资源：${assetPath}`);
            return blobToDataUrl(blob);
          };
          return {
            ...defaults,
            index: layer.index,
            name: layer.name,
            preset: layer.preset,
            tileScale: layer.tileScale,
            customUrl: await readTexture(layer.albedo),
            normalUrl: await readTexture(layer.normal),
            roughnessUrl: await readTexture(layer.roughness),
            aoUrl: await readTexture(layer.ao),
            metallicUrl: await readTexture(layer.metallic),
          };
        }));
        pbrStorageSaved = saveTerrainPbrLayers(simId, restoredPbrLayers);
        onApplyPbrLayers?.(restoredPbrLayers);
        pbrLayerCount = restoredPbrLayers.length;
      }

      const water = loaded.water as unknown as ScenePackWaterV2;
      const hasSourceWorldTerrainFrame = loaded.scene.terrain.centerMeters !== undefined;
      let parsedRoot: THREE.Object3D | null = null;
      let restoreSummary = { hiddenBakedTerrain: 0, visibleObjects: 0, hiddenExtractedWater: 0, unresolvedObjects: 0 };
      let sourceCenterX = 0;
      let sourceCenterZ = 0;
      let sourceFitScale = 1;
      const glbAsset = loaded.sourceSceneAssets.find((asset) => asset.path.toLowerCase().endsWith(".glb"));
      if (glbAsset) {
        parsedRoot = await parseMeshFile(new File([glbAsset.blob], "restored-scene.glb", { type: glbAsset.contentType }));
        parsedRoot.updateMatrixWorld(true);
        restoreSummary = applySceneObjectActions(parsedRoot, loaded.scene.sceneObjects ?? []);
        const bounds = new THREE.Box3().setFromObject(parsedRoot);
        sourceCenterX = (bounds.min.x + bounds.max.x) * 0.5;
        sourceCenterZ = (bounds.min.z + bounds.max.z) * 0.5;
        const sourceSize = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
        sourceFitScale = sourceSize > 0 ? terrainSize / sourceSize : 1;
        sourceSceneTransformRef.current = hasSourceWorldTerrainFrame
          ? { scale: sourceFitScale, centerX: sourceCenterX, centerZ: sourceCenterZ }
          : { scale: 1, centerX: 0, centerZ: 0 };
        parsedRoot.scale.set(sourceFitScale, 1, sourceFitScale);
        parsedRoot.position.set(-sourceCenterX * sourceFitScale, 0, -sourceCenterZ * sourceFitScale);
        parsedRoot.updateMatrixWorld(true);
      }
      // New packs store terrain/water coordinates in the original GLB world frame.
      // The restored GLB is fitted to the editor's current workspace, so apply the
      // exact same XZ transform to every dependent item. Legacy packs keep their
      // historical origin-centred terrain convention.
      if (!glbAsset) sourceSceneTransformRef.current = { scale: 1, centerX: 0, centerZ: 0 };
      const sourceTransform = sourceSceneTransformRef.current;
      const transformSourcePoint = (x: number, z: number) => hasSourceWorldTerrainFrame && glbAsset
        ? sourceToEditorXZ({ x, z }, sourceTransform) : { x, z };
      const transformSourceLength = (value: number) => hasSourceWorldTerrainFrame && glbAsset
        ? transformSceneLengthToEditor(value, sourceTransform) : value;
      const sourceTerrainCenter = loaded.scene.terrain.centerMeters ?? { x: 0, z: 0 };
      const importedTerrainCenter = transformSourcePoint(sourceTerrainCenter.x, sourceTerrainCenter.z);
      const importedTerrainSize = transformSourceLength(loaded.scene.terrain.sizeMeters);
      const lakes: LakeWaterBody[] = water.lakes.map((lake) => ({
        id: lake.id, name: lake.id,
        centerX: transformSourcePoint(lake.center.x, lake.center.z).x, centerZ: transformSourcePoint(lake.center.x, lake.center.z).z,
        radiusX: transformSourceLength(lake.radiusX ?? lake.radiusMeters),
        radiusZ: transformSourceLength(lake.radiusZ ?? lake.radiusMeters),
        waterLevelY: lake.elevationMeters,
        shallowColor: lake.shallowColor ?? water.ocean.shallowColor,
        deepColor: lake.deepColor ?? water.ocean.deepColor, opacity: lake.opacity ?? 0.84,
      }));
      const streams: StreamSplineWater[] = water.streams.map((stream) => ({
        id: stream.id, name: stream.id,
        points: stream.points.map((point) => ({
          x: transformSourcePoint(point.x, point.z).x,
          y: Number.isFinite(point.y) ? point.y! : sampleHeightAtWorld(restoredHeights, GRID_RES, importedTerrainSize, transformSourcePoint(point.x, point.z).x - importedTerrainCenter.x, transformSourcePoint(point.x, point.z).z - importedTerrainCenter.z) - 0.12,
          z: transformSourcePoint(point.x, point.z).z,
        })),
        widthMeters: transformSourceLength(stream.widthMeters), flowSpeed: stream.flowSpeed, foamIntensity: stream.foamIntensity,
        reverseFlow: stream.reverseFlow,
        shallowColor: stream.shallowColor ?? water.ocean.shallowColor,
        foamColor: stream.foamColor ?? "#dffaff",
      }));
      const waterfalls = (water.waterfalls ?? []).map((waterfall) => ({
        ...waterfall,
        topX: transformSourcePoint(waterfall.topX, waterfall.topZ).x,
        topZ: transformSourcePoint(waterfall.topX, waterfall.topZ).z,
        bottomX: transformSourcePoint(waterfall.bottomX, waterfall.bottomZ).x,
        bottomZ: transformSourcePoint(waterfall.bottomX, waterfall.bottomZ).z,
        widthMeters: transformSourceLength(waterfall.widthMeters),
      }));
      const waterfallSlopeThresholdDeg = water.waterfallSlopeThresholdDeg ?? 45;
      const waterfallMinDropMeters = water.waterfallMinDropMeters ?? 1.5;

      pushSnapshot();
      heightsRef.current = restoredHeights;
      splatWeightsRef.current = restoredSplatWeights;
      highResolutionSplatWeightsRef.current = new Float32Array(sourceSplatWeights);
      highResolutionHeightmapRef.current = {
        heights: new Float32Array(normalized),
        resolution: loaded.scene.terrain.resolution,
        heightRangeMeters: [minY, maxY],
        sizeMeters: importedTerrainSize,
        centerMeters: importedTerrainCenter,
        ...(loaded.scene.terrain.footprintMeters ? (() => {
          const sourceFootprint = loaded.scene.terrain.footprintMeters!;
          const corners = [
            transformSourcePoint(sourceFootprint.minX, sourceFootprint.minZ),
            transformSourcePoint(sourceFootprint.minX, sourceFootprint.maxZ),
            transformSourcePoint(sourceFootprint.maxX, sourceFootprint.minZ),
            transformSourcePoint(sourceFootprint.maxX, sourceFootprint.maxZ),
          ];
          return { footprintMeters: {
            minX: Math.min(...corners.map((point) => point.x)),
            maxX: Math.max(...corners.map((point) => point.x)),
            minZ: Math.min(...corners.map((point) => point.z)),
            maxZ: Math.max(...corners.map((point) => point.z)),
          } };
        })() : {}),
      };
      terrainFrameRef.current = { sizeMeters: importedTerrainSize, centerMeters: importedTerrainCenter };
      baselineRef.current = new Float32Array(restoredHeights);
      setWaterSystem({
        version: 1, lakes, streams, waterfalls,
        waterfallSlopeThresholdDeg, waterfallMinDropMeters,
      });
      setOceanPreview(water.ocean.enabled);
      setSeaLevel(water.ocean.levelMeters);
      setWaveAmplitude(water.ocean.waveAmplitude);
      setWaveFrequency(water.ocean.waveFrequency);
      setHorizonFog(water.ocean.horizonFog);
      setOceanPalette("tropical");
      setWeather(loaded.scene.environment.weather);
      setTimeOfDay(loaded.scene.environment.timeOfDay);
      setFogDensity(loaded.scene.environment.fogDensity);
      setUseSlNativeSky(loaded.scene.environment.skySource === "sl-native");
      setV2Resolution(loaded.scene.terrain.resolution >= 512 ? 512 : 256);
      setSourceSceneAsset(glbAsset ? new File([glbAsset.blob], "source-scene.glb", { type: glbAsset.contentType }) : null);
      setTerrainAlbedoAsset(loaded.files.get("assets/terrain-albedo.png") ?? null);
      setSourceSceneObjects(loaded.scene.sceneObjects ?? []);

      if (restoredSceneRootRef.current) disposeImportedMeshRoot(restoredSceneRootRef.current);
      restoredSceneRootRef.current = parsedRoot;
      setRestoredSceneRoot(parsedRoot);
      setRenderTick((tick) => tick + 1);
      const scaleNote = Math.abs(importedTerrainSize - terrainSize) > 0.01
        ? `；地形补丁宽度 ${importedTerrainSize.toFixed(1)}m，当前编辑区域 ${terrainSize.toFixed(1)}m`
        : "";
      setStatusNotice(
        `已导入 Scene Pack v2：地形 ${loaded.scene.terrain.resolution}²、材质权重已恢复、PBR 材质层 ${pbrLayerCount || "未包含"}、湖泊 ${lakes.length}、溪流 ${streams.length}、恢复模型 ${restoreSummary.visibleObjects} 个、隐藏已烘焙地形 ${restoreSummary.hiddenBakedTerrain} 个、隐藏已提取水面源网格 ${restoreSummary.hiddenExtractedWater} 个。${restoreSummary.unresolvedObjects ? `有 ${restoreSummary.unresolvedObjects} 个网格路径失效，需复核。` : ""}${loaded.scene.sceneObjects?.some((item) => item.action === "extract-water" && !item.waterExtracted) ? "；发现旧版水体标记但缺少提取数据，源网格已保留显示。" : ""}${pbrLayerCount && !pbrStorageSaved ? "；PBR 贴图已应用到当前会话，但浏览器缓存已满，请保留导出的 Scene Pack。" : ""}${scaleNote}`,
      );
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "Scene Pack 导入失败");
    }
  };

  const handleLoadCloudScenes = async () => {
    setCloudBusy(true);
    try {
      const scenes = await listInRealmCloudScenes(cloudApiBase, ownerApiKey);
      setCloudScenes(scenes);
      setTargetSceneId((current) => current || scenes[0]?.id || "");
      setStatusNotice(`已读取 ${scenes.length} 个云端场景`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "读取云端场景失败");
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePublishTerrainWater = async () => {
    setCloudBusy(true);
    try {
      const payload = buildScenePackV2Payload();
      if (payload.assets.length > 0) {
        setStatusNotice("当前云端 terrain-water Revision 接口只接收地形与水体文件，不支持 GLB、烘焙地表贴图或 PBR 材质贴图。为避免资产静默丢失，请先导出完整本地 .inrealm；待云端资产上传接口接通后再发布完整场景。");
        return;
      }
      const result = await uploadTerrainWaterRevision(cloudApiBase, ownerApiKey, targetSceneId, {
        sceneJson: payload.sceneJson,
        waterJson: payload.waterJson,
        heightmap: payload.heightmap,
        splatmap: payload.splatmap,
      });
      setStatusNotice(`已创建云端 Revision #${result.revision_number}。该版本仍需 InRealm 管理员审核，不会自动公开。`);
      setCloudPublishOpen(false);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "云端上传失败");
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveAndClose = () => {
    try {
      window.localStorage.setItem(
        `${STUDIO_STORAGE_PREFIX}${simId}`,
        JSON.stringify({
          simId,
          terrainSize,
          resolution: GRID_RES,
          seaLevel,
          preset,
          seed,
          islandCount,
          mountainRangeCount,
          heights: Array.from(heightsRef.current),
          terrainFrame: { sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } },
          savedAtIso: new Date().toISOString(),
        }),
      );
      window.dispatchEvent(
        new CustomEvent("inrealm:terrain-studio-save", {
          detail: { simId, resolution: GRID_RES, seaLevel, preset, seed, islandCount, mountainRangeCount, heights: heightsRef.current, terrainFrame: { sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } } },
        }),
      );
      saveSceneWaterSystem(simId, waterSystem);
    } catch {
      // ignore quota error
    }
    onSave?.(new Float32Array(heightsRef.current), GRID_RES, seaLevel, {
      preset, seed, islandCount, mountainRangeCount,
      terrainFrame: { sizeMeters: terrainFrameRef.current.sizeMeters, centerMeters: { ...terrainFrameRef.current.centerMeters } },
    });
    onClose();
  };

  const handleImportFile = async (file: File) => {
    try {
      pushSnapshot();
      terrainFrameRef.current = { sizeMeters: terrainSize, centerMeters: { x: 0, z: 0 } };
      if (file.name.toLowerCase().endsWith(".raw")) {
        const buf = await file.arrayBuffer();
        heightsRef.current = decodeSlRawHeightmap(buf, GRID_RES);
      } else {
        heightsRef.current = await importGrayscaleImageToHeightfield(file, GRID_RES, 48, seaLevel - 8);
      }
      setStatusNotice(`已导入高度图：${file.name}`);
      setRenderTick((t) => t + 1);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "导入高度图失败");
    }
  };

  const handleGenerateTerrainV2 = () => {
    pushSnapshot();
    terrainFrameRef.current = { sizeMeters: terrainSize, centerMeters: { x: 0, z: 0 } };
    const generated = generateTerrainV2({
      resolution: v2Resolution,
      sizeMeters: terrainSize,
      seed,
      preset: terrainV2Preset,
      maxHeight: v2MaxHeight,
      ridgeWeight: v2RidgeWeight,
      smoothingIterations: v2Smoothing,
      waterLevel: v2WaterLevel,
    });
    const previewHeights = resampleHeightfield(generated.heights, v2Resolution, GRID_RES);
    heightsRef.current = Float32Array.from(previewHeights, (value) => value * v2MaxHeight);
    baselineRef.current = new Float32Array(heightsRef.current);
    setStatusNotice(`InRealm 地貌已生成：${terrainV2Preset} · Seed ${seed} · ${v2Resolution}² 源分辨率 / ${GRID_RES}² 编辑预览`);
    setRenderTick((t) => t + 1);
  };

  const disposeImportedMeshRoot = (root: THREE.Object3D | null) => {
    if (!root) return;
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) value.dispose();
        }
        material.dispose();
      }
    });
  };

  const handleInspectMeshFile = async (file: File) => {
    const previousRoots = new Set<THREE.Object3D>();
    if (pendingMeshRootRef.current) previousRoots.add(pendingMeshRootRef.current);
    if (restoredSceneRootRef.current) previousRoots.add(restoredSceneRootRef.current);
    previousRoots.forEach(disposeImportedMeshRoot);
    pendingMeshRootRef.current = null;
    restoredSceneRootRef.current = null;
    setRestoredSceneRoot(null);
    pendingMeshFileRef.current = null;
    sourceSceneTransformRef.current = { scale: 1, centerX: 0, centerZ: 0 };
    setSourceSceneAsset(null);
    setSourceSceneObjects([]);
    setMeshImportCandidates([]);
    setMeshCandidateActions({});
    setMeshImportFileName(null);
    let importedRoot: THREE.Object3D | null = null;
    try {
      const root = importedRoot = await parseMeshFile(file);
      root.updateMatrixWorld(true);
      const sourceBounds = new THREE.Box3().setFromObject(root);
      if (sourceBounds.isEmpty()) throw new Error("模型没有有效的空间范围。");
      const sourceCenterX = (sourceBounds.min.x + sourceBounds.max.x) * 0.5;
      const sourceCenterZ = (sourceBounds.min.z + sourceBounds.max.z) * 0.5;
      const sourceSize = Math.max(sourceBounds.max.x - sourceBounds.min.x, sourceBounds.max.z - sourceBounds.min.z);
      const fitScale = sourceSize > 0 ? terrainSize / sourceSize : 1;
      root.scale.set(fitScale, 1, fitScale);
      root.position.set(-sourceCenterX * fitScale, 0, -sourceCenterZ * fitScale);
      root.updateMatrixWorld(true);
      sourceSceneTransformRef.current = file.name.toLowerCase().endsWith(".glb")
        ? { scale: fitScale, centerX: sourceCenterX, centerZ: sourceCenterZ }
        : { scale: 1, centerX: 0, centerZ: 0 };
      const candidates = classifyMeshScene(root);
      if (!candidates.length) {
        disposeImportedMeshRoot(root);
        importedRoot = null;
        throw new Error("文件中没有可识别的网格对象。");
      }
      pendingMeshRootRef.current = root;
      importedRoot = null;
      pendingMeshFileRef.current = file;
      setMeshImportCandidates(candidates);
      setMeshCandidateActions(Object.fromEntries(candidates.map((candidate) => [candidate.id, candidate.action])));
      setMeshImportFileName(file.name);
      setStatusNotice(`已分析 ${file.name}：发现 ${candidates.length} 个网格。请逐项确认用途，再执行地形烘焙。`);
    } catch (err) {
      disposeImportedMeshRoot(importedRoot);
      sourceSceneTransformRef.current = { scale: 1, centerX: 0, centerZ: 0 };
      setStatusNotice(err instanceof Error ? err.message : "模型分析失败");
    }
  };

  const handleConfirmMeshBake = async () => {
    const root = pendingMeshRootRef.current;
    if (!root || !meshImportFileName) {
      setStatusNotice("请先导入 OBJ/GLB/glTF 模型并完成对象分类。");
      return;
    }
    const selectedTerrain = meshImportCandidates
      .filter((candidate) => meshCandidateActions[candidate.id] === "bake-terrain")
      .map((candidate) => ({ ...candidate, action: "bake-terrain" as const }));
    const selectedWater = meshImportCandidates.filter((candidate) => meshCandidateActions[candidate.id] === "extract-water");
    if (!selectedTerrain.length && !selectedWater.length) {
      setStatusNotice("尚未选择地形烘焙或水体提取对象。");
      return;
    }
    let keepPendingRootForPreview = false;
    try {
      const extractedLakes: LakeWaterBody[] = [];
      const extractedStreams: StreamSplineWater[] = [];
      const extractedIds = new Set<string>();
      const extractionNotes: string[] = [];
      for (const candidate of selectedWater) {
        const result = extractWaterFromMesh(candidate.node, { id: `mesh-water-${candidate.id}`, name: candidate.name });
        if (result.kind === "lake") {
          extractedLakes.push(result.water);
          extractedIds.add(candidate.id);
          extractionNotes.push(`${candidate.name} → 湖泊（${result.confidence}）`);
        } else if (result.kind === "stream") {
          extractedStreams.push(result.water);
          extractedIds.add(candidate.id);
          extractionNotes.push(`${candidate.name} → 溪流（${result.confidence}）`);
        } else {
          extractionNotes.push(`${candidate.name} 保留原模型：${result.reason}`);
        }
      }
      if (extractedLakes.length || extractedStreams.length) {
        setWaterSystem((prev) => ({
          ...prev,
          lakes: [...prev.lakes, ...extractedLakes],
          streams: [...prev.streams, ...extractedStreams],
        }));
      }

      let bakedWarning = "";
      let bakedResolutionUsed: number = v2Resolution;
      let bakedSizeMetersUsed = 0;
      let bakedAlbedo: Blob | null = null;
      if (selectedTerrain.length) {
        const bakeRoot = createMeshSelectionRoot(selectedTerrain);
        const bakeBounds = new THREE.Box3().setFromObject(bakeRoot);
        const bakeCenter = bakeBounds.getCenter(new THREE.Vector3());
        const bakeRegion = meshBakeLocalRegion ? {
          minX: bakeCenter.x - meshBakeLocalWidth * 0.5,
          maxX: bakeCenter.x + meshBakeLocalWidth * 0.5,
          minZ: bakeCenter.z - meshBakeLocalDepth * 0.5,
          maxZ: bakeCenter.z + meshBakeLocalDepth * 0.5,
        } : undefined;
        const bakeSizeMeters = bakeRegion
          ? Math.max(meshBakeLocalWidth, meshBakeLocalDepth)
          : Math.max(bakeBounds.max.x - bakeBounds.min.x, bakeBounds.max.z - bakeBounds.min.z);
        const bakeResolution = getMeshBakeResolution(bakeSizeMeters, meshBakeCellSize, v2Resolution, 2048);
        bakedResolutionUsed = bakeResolution;
        bakedSizeMetersUsed = bakeSizeMeters;
        const baked = await bakeObjectToTerrain(bakeRoot, bakeResolution, bakeRegion);
        try {
          bakedAlbedo = await bakeObjectToTerrainAlbedo(bakeRoot, bakeResolution, bakeRegion);
        } catch (textureError) {
          console.warn("Terrain albedo bake skipped:", textureError);
        }
        bakedWarning = baked.warning;
        setTerrainAlbedoAsset(bakedAlbedo);
        pushSnapshot();
        const [minY, maxY] = baked.heightRangeMeters;
        const bakedPreviewHeights = resampleHeightfield(baked.terrain.heights, bakeResolution, GRID_RES);
        heightsRef.current = Float32Array.from(bakedPreviewHeights, (value) => minY + value * (maxY - minY));
        highResolutionHeightmapRef.current = {
          heights: new Float32Array(baked.terrain.heights),
          resolution: bakeResolution,
          heightRangeMeters: [minY, maxY],
          sizeMeters: baked.sizeMeters,
          centerMeters: baked.terrain.centerMeters ?? { x: 0, z: 0 },
          ...(baked.terrain.footprintMeters ? { footprintMeters: { ...baked.terrain.footprintMeters } } : {}),
        };
        terrainFrameRef.current = { sizeMeters: baked.sizeMeters, centerMeters: baked.terrain.centerMeters ?? { x: 0, z: 0 } };
        baselineRef.current = new Float32Array(heightsRef.current);
      }
      if (meshImportFileName.toLowerCase().endsWith(".glb") && pendingMeshFileRef.current) {
        setSourceSceneAsset(pendingMeshFileRef.current);
        const sceneObjects = meshImportCandidates.map((candidate) => {
          const chosenAction = meshCandidateActions[candidate.id] ?? candidate.action;
          const action = chosenAction === "extract-water" && !extractedIds.has(candidate.id) ? "keep-object" : chosenAction;
          return {
            nodePath: candidate.nodePath, name: candidate.name, role: candidate.role,
            action, triangleCount: candidate.triangleCount, materialNames: candidate.materialNames,
            boundsMeters: candidate.boundsMeters,
            ...(action === "extract-water" && extractedIds.has(candidate.id) ? { waterExtracted: true } : {}),
          };
        });
        setSourceSceneObjects(sceneObjects);
        applySceneObjectActions(root, sceneObjects);
        if (restoredSceneRootRef.current) disposeImportedMeshRoot(restoredSceneRootRef.current);
        restoredSceneRootRef.current = root;
        setRestoredSceneRoot(root);
        keepPendingRootForPreview = true;
      }
      const preservedCount = meshImportCandidates.filter((candidate) => {
        const action = meshCandidateActions[candidate.id] ?? candidate.action;
        return action !== "bake-terrain" && !(action === "extract-water" && extractedIds.has(candidate.id));
      }).length;
      const terrainNote = selectedTerrain.length ? `已烘焙 ${selectedTerrain.length} 个地形网格${meshBakeLocalRegion ? `（局部 ${meshBakeLocalWidth}×${meshBakeLocalDepth}m）` : "（整个所选模型）"} · ${bakedResolutionUsed}²（目标分割 ${meshBakeCellSize.toFixed(2)}m，约 ${(bakedSizeMetersUsed / (bakedResolutionUsed - 1)).toFixed(3)}m/格）；高分辨率数据已保留用于 Scene Pack，当前编辑预览 ${GRID_RES}²。` : "未执行地形烘焙。";
      const waterNote = extractionNotes.length ? `水体处理：${extractionNotes.join("；")}。` : "未选择水体网格。";
      setStatusNotice(`${terrainNote}${waterNote}${extractedLakes.length} 个湖泊、${extractedStreams.length} 条溪流已加入水体系统。${bakedAlbedo ? "已生成顶视材质合成贴图。" : selectedTerrain.length ? "材质贴图烘焙失败，仍保留原始模型资源。" : ""} 其余 ${preservedCount} 个网格继续保留。${meshImportFileName.toLowerCase().endsWith(".glb") ? "原始 GLB 资源已保留。" : "当前格式不会随 Scene Pack 保留原始对象资源。"} ${bakedWarning}`);
      setRenderTick((t) => t + 1);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "模型烘焙失败");
    } finally {
      if (!keepPendingRootForPreview) disposeImportedMeshRoot(root);
      pendingMeshRootRef.current = null;
      pendingMeshFileRef.current = null;
    }
    setMeshImportCandidates([]);
    setMeshCandidateActions({});
    setMeshImportFileName(null);
  };

  useEffect(() => () => {
    disposeImportedMeshRoot(restoredSceneRootRef.current);
    restoredSceneRootRef.current = null;
    disposeImportedMeshRoot(pendingMeshRootRef.current);
    pendingMeshRootRef.current = null;
    pendingMeshFileRef.current = null;
  }, []);

  const previousSimIdRef = useRef(simId);
  useEffect(() => {
    if (previousSimIdRef.current === simId) return;
    previousSimIdRef.current = simId;

    const roots = new Set<THREE.Object3D>();
    if (pendingMeshRootRef.current) roots.add(pendingMeshRootRef.current);
    if (restoredSceneRootRef.current) roots.add(restoredSceneRootRef.current);
    roots.forEach(disposeImportedMeshRoot);
    pendingMeshRootRef.current = null;
    pendingMeshFileRef.current = null;
    restoredSceneRootRef.current = null;
    sourceSceneTransformRef.current = { scale: 1, centerX: 0, centerZ: 0 };
    setRestoredSceneRoot(null);
    setSourceSceneAsset(null);
    setSourceSceneObjects([]);
    setTerrainAlbedoAsset(null);
    setWaterSystem(loadSceneWaterSystem(simId));
    setMeshImportCandidates([]);
    setMeshCandidateActions({});
    setMeshImportFileName(null);
    historyRef.current = [];
    redoRef.current = [];
    historyFrameRef.current = [];
    redoFrameRef.current = [];
    setHistoryMeta({ undo: 0, redo: 0 });
  }, [simId]);

  useEffect(() => {
    if (!open) {
      if (pendingMeshRootRef.current && pendingMeshRootRef.current !== restoredSceneRootRef.current) {
        disposeImportedMeshRoot(pendingMeshRootRef.current);
      }
      pendingMeshRootRef.current = null;
      pendingMeshFileRef.current = null;
      setMeshImportCandidates([]);
      setMeshCandidateActions({});
      setMeshImportFileName(null);
    }
  }, [open]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Terrain Studio 大面积土地编辑工作台"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-modal)" as unknown as number,
        display: "flex",
        flexDirection: "column",
        background: "#090a14",
        color: "#f8fafc",
      }}
    >
      {/* Top Bar (48px) */}
      <header
        data-imago-window-header
        style={{
          height: 50,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "0 16px",
          background: "#131629",
          borderBottom: "1px solid rgba(148, 163, 184, 0.2)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <strong style={{ fontSize: 14, color: "#38bdf8" }}>Terrain Studio</strong>
          <span style={{ fontSize: 13, color: "#e2e8f0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {simTitle} · {terrainSize}×{terrainSize}㎡
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {(
            [
              { id: "2d", label: "上帝视角 · 俯视" },
              { id: "3d", label: "3D 地貌效果" },
              { id: "split", label: "双屏联动" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              className={viewMode === m.id ? "filter active" : "filter"}
              style={{ fontSize: 11, padding: "5px 10px" }}
              onClick={() => setViewMode(m.id)}
            >
              {m.label}
            </button>
          ))}
          <button
            type="button"
            className={oceanPreview ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "5px 10px" }}
            onClick={() => setOceanPreview((v) => !v)}
          >
            {oceanPreview ? "海平面：开" : "海平面：关"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" className="filter" style={{ fontSize: 11 }} disabled={historyMeta.undo === 0} onClick={handleUndo}>
            撤销 ({historyMeta.undo})
          </button>
          <button type="button" className="filter" style={{ fontSize: 11 }} disabled={historyMeta.redo === 0} onClick={handleRedo}>
            重做 ({historyMeta.redo})
          </button>
          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={onClose}>
            放弃改动
          </button>
          <button type="button" className="filter" style={{ fontSize: 11, padding: "6px 10px" }} onClick={() => void handleExportScenePackV2()}>导出 .inrealm v2</button>
          <button type="button" className="filter" style={{ fontSize: 11, padding: "6px 10px" }} onClick={() => setCloudPublishOpen(true)}>云端发布</button>
          <button type="button" className="primary" style={{ fontSize: 12, padding: "6px 14px" }} onClick={handleSaveAndClose}>
            应用地形并保存
          </button>
          <button type="button" className="filter" style={{ fontSize: 16, padding: "2px 8px", lineHeight: 1 }} onClick={onClose} aria-label="关闭 Terrain Studio">
            ×
          </button>
        </div>
      </header>

      {cloudPublishOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10050, display: "grid", placeItems: "center", background: "rgba(2,6,23,0.72)", padding: 16 }}>
          <section style={{ width: "min(460px, 100%)", padding: 18, borderRadius: 12, border: "1px solid rgba(56,189,248,0.35)", background: "#111827", color: "#e2e8f0", display: "flex", flexDirection: "column", gap: 10, boxShadow: "0 20px 70px rgba(0,0,0,0.5)" }}>
            <strong style={{ fontSize: 15 }}>发布 Terrain / Water Revision</strong>
            <label style={{ fontSize: 11 }}>Cloud API Base
              <input className="filter" value={cloudApiBase} onChange={(e) => setCloudApiBase(e.target.value)} placeholder="https://viewer.inrealm.cc" style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 11 }}>Owner API Key（仅保存在当前页面内存）
              <input className="filter" type="password" autoComplete="off" value={ownerApiKey} onChange={(e) => setOwnerApiKey(e.target.value)} placeholder="输入 Owner API Key" style={{ width: "100%", marginTop: 4 }} />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="filter" disabled={cloudBusy || !ownerApiKey.trim()} onClick={() => void handleLoadCloudScenes()} style={{ fontSize: 11 }}>
                {cloudBusy ? "处理中…" : "读取目标 Scene"}
              </button>
              <select className="filter" value={targetSceneId} onChange={(e) => setTargetSceneId(e.target.value)} style={{ flex: 1, minWidth: 0 }} disabled={cloudScenes.length === 0}>
                <option value="">选择目标 Scene</option>
                {cloudScenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.title} · r{scene.current_revision} / live r{scene.approved_revision ?? 0}</option>)}
              </select>
            </div>
            <div style={{ fontSize: 10, color: "#94a3b8", lineHeight: 1.5 }}>
              将上传 scene.json、water.json、heightmap.png 和 splatmap.png，并创建一个新 Revision。保存不等于发布；新版本仍需 InRealm 管理员审核。
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="filter" onClick={() => setCloudPublishOpen(false)}>取消</button>
              <button type="button" className="primary" disabled={cloudBusy || !ownerApiKey.trim() || !targetSceneId} onClick={() => void handlePublishTerrainWater()}>
                {cloudBusy ? "上传中…" : "上传并创建 Revision"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Main 3-column Workspace */}
      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* Left Toolbar (240px) */}
        <aside
          style={{
            width: 240,
            flexShrink: 0,
            overflowY: "auto",
            padding: 12,
            background: "#101324",
            borderRight: "1px solid rgba(148, 163, 184, 0.16)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>1. 宏观生成与高度图</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <select
                  className="filter"
                  value={preset}
                  onChange={(e) => setPreset(e.target.value as TerrainPreset)}
                  style={{ flex: 1, fontSize: 11 }}
                >
                  <option value="archipelago">群岛 Archipelago</option>
                  <option value="island">单体海岛</option>
                  <option value="flat-sandbox">平坦沙盒</option>
                  <option value="coastal-bay">海岸港湾</option>
                  <option value="alpine-valley">山林峡谷</option>
                </select>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    pushSnapshot();
                    const next = buildPresetHeightfield(GRID_RES, terrainSize, preset, seed, islandCount, mountainRangeCount);
                    terrainFrameRef.current = { sizeMeters: terrainSize, centerMeters: { x: 0, z: 0 } };
                    baselineRef.current = new Float32Array(next);
                    heightsRef.current = next;
                    setStatusNotice(`预览已生成：${preset} · Seed ${seed} · ${islandCount}岛 / ${mountainRangeCount}山脉 · ${GRID_RES}²`);
                    setRenderTick((t) => t + 1);
                  }}
                >
                  生成预览
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  世界种子
                  <input className="filter" type="number" value={seed} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} style={{ width: "100%", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  分辨率
                  <select className="filter" value={v2Resolution} onChange={(e) => setV2Resolution(Number(e.target.value) as 256 | 512)} style={{ width: "100%", marginTop: 4 }}>
                    <option value={256}>256 × 256</option>
                    <option value={512}>512 × 512</option>
                  </select>
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  海岛数量：{islandCount}
                  <input type="range" min={1} max={20} value={islandCount} onChange={(e) => setIslandCount(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  山脉数量：{mountainRangeCount}
                  <input type="range" min={0} max={8} value={mountainRangeCount} onChange={(e) => setMountainRangeCount(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7, padding: 8, borderRadius: 8, background: "rgba(56,189,248,0.07)", border: "1px solid rgba(56,189,248,0.24)" }}>
              <strong style={{ fontSize: 11, color: "#7dd3fc" }}>InRealm Terrain Studio v2</strong>
              <select className="filter" value={terrainV2Preset} onChange={(e) => setTerrainV2Preset(e.target.value as TerrainV2Preset)}>
                <option value="coral-island">珊瑚海岛</option>
                <option value="crescent-bay">新月海湾</option>
                <option value="alpine-lake">高山湖泊</option>
                <option value="coastal-cliff">海岸悬崖</option>
                <option value="floating-island">悬浮天空岛</option>
              </select>
              <label style={{ fontSize: 10 }}>山势起伏：{v2MaxHeight}m
                <input type="range" min={10} max={180} step={5} value={v2MaxHeight} onChange={(e) => setV2MaxHeight(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 10 }}>山脊锐度：{Math.round(v2RidgeWeight * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={v2RidgeWeight} onChange={(e) => setV2RidgeWeight(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 10 }}>自然风化：{v2Smoothing} 次
                <input type="range" min={0} max={3} step={1} value={v2Smoothing} onChange={(e) => setV2Smoothing(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 10 }}>局部水位：{Math.round(v2WaterLevel * 100)}%
                <input type="range" min={0.05} max={0.9} step={0.01} value={v2WaterLevel} onChange={(e) => setV2WaterLevel(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <button type="button" className="primary" style={{ fontSize: 11 }} onClick={handleGenerateTerrainV2}>生成 InRealm 地貌</button>
              <div style={{ display: "flex", gap: 6 }}><button type="button" className="filter" style={{ flex: 1, fontSize: 11 }} onClick={() => meshInputRef.current?.click()}>从 .OBJ / .GLB 烘焙地形</button><button type="button" className="filter" style={{ flex: 1, fontSize: 11 }} onClick={() => scenePackInputRef.current?.click()}>导入 .inrealm 场景包</button></div>
              <input ref={scenePackInputRef} type="file" accept=".inrealm,.zip" style={{ display: "none" }} onChange={(e) => { const file = e.target.files?.[0]; if (file) void handleImportScenePack(file); e.target.value = ""; }} />
              <input ref={meshInputRef} type="file" accept=".obj,.glb,.gltf" style={{ display: "none" }} onChange={(e) => { const file = e.target.files?.[0]; if (file) void handleInspectMeshFile(file); e.target.value = ""; }} />

               {meshImportCandidates.length > 0 && (
                 <div style={{ display: "flex", flexDirection: "column", gap: 7, padding: 8, borderRadius: 8, border: "1px solid rgba(56,189,248,0.28)", background: "rgba(15,23,42,0.72)" }}>
                   <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                     <strong style={{ fontSize: 11, color: "#bae6fd" }}>场景对象分类 · {meshImportFileName}</strong>
                     <span style={{ fontSize: 10, color: "#94a3b8" }}>{meshImportCandidates.length} 个网格</span>
                   </div>
                   <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                     {meshImportCandidates.map((candidate) => (
                       <div key={candidate.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 132px", gap: 6, alignItems: "center", padding: "6px 0", borderBottom: "1px solid rgba(148,163,184,0.12)" }}>
                         <div style={{ minWidth: 0 }}>
                           <div title={candidate.name} style={{ fontSize: 10, color: "#e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{candidate.name}</div>
                           <div style={{ fontSize: 9, color: "#94a3b8" }}>{candidate.triangleCount.toLocaleString()} triangles · {candidate.boundsMeters.x.toFixed(1)}×{candidate.boundsMeters.y.toFixed(1)}×{candidate.boundsMeters.z.toFixed(1)}m</div>
                           {candidate.materialNames.length > 0 && <div style={{ fontSize: 9, color: "#94a3b8" }}>材质：{candidate.materialNames.join(", ")}</div>}
                           {candidate.reasons.length > 0 && <div style={{ fontSize: 9, color: "#64748b" }}>{candidate.reasons.join(" · ")}</div>}
                         </div>
                         <select className="filter" aria-label={`设置 ${candidate.name} 的场景用途`} value={meshCandidateActions[candidate.id] ?? candidate.action}
                           onChange={(event) => setMeshCandidateActions((current) => ({ ...current, [candidate.id]: event.target.value as MeshSceneAction }))}
                           style={{ width: "100%", minWidth: 0, fontSize: 10 }}>
                           <option value="bake-terrain">烘焙为地形</option>
                           <option value="keep-object">保留为模型</option>
                           <option value="extract-water">标记为水体</option>
                           <option value="ignore-heightmap">忽略高度图</option>
                           <option value="review">待确认</option>
                         </select>
                       </div>
                     ))}
                   </div>
                   <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 10, color: "#cbd5e1" }}>
                      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 10, color: "#cbd5e1" }}>
                      <span>转换范围</span>
                      <select className="filter" value={meshBakeLocalRegion ? "local" : "whole"} onChange={(event) => setMeshBakeLocalRegion(event.target.value === "local")} style={{ width: 130, fontSize: 10 }}>
                        <option value="whole">整个所选模型</option>
                        <option value="local">局部地形区域</option>
                      </select>
                    </label>
                    {meshBakeLocalRegion && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <label style={{ fontSize: 10, color: "#cbd5e1" }}>局部宽度（米）
                        <input type="number" min={1} max={4096} step={1} value={meshBakeLocalWidth} onChange={(event) => setMeshBakeLocalWidth(Math.max(1, Number(event.target.value) || 1))} style={{ width: "100%" }} />
                      </label>
                      <label style={{ fontSize: 10, color: "#cbd5e1" }}>局部深度（米）
                        <input type="number" min={1} max={4096} step={1} value={meshBakeLocalDepth} onChange={(event) => setMeshBakeLocalDepth(Math.max(1, Number(event.target.value) || 1))} style={{ width: "100%" }} />
                      </label>
                      <div style={{ gridColumn: "1 / -1", fontSize: 9, color: "#94a3b8" }}>局部区域以所选模型包围盒中心为中心裁切；区域外模型部分不会进入高度图，仍可作为原始 GLB 对象保留。当前局部烘焙会保留所选模型的整体高度范围。</div>
                    </div>}
                    地面最小分割大小
                      <select className="filter" value={meshBakeCellSize} onChange={(event) => setMeshBakeCellSize(Number(event.target.value))} style={{ width: 110, fontSize: 10 }}>
                        <option value={1}>1.00 m（较粗）</option>
                        <option value={0.5}>0.50 m</option>
                        <option value={0.2}>0.20 m（默认）</option>
                        <option value={0.1}>0.10 m</option>
                        <option value={0.05}>0.05 m（精细）</option>
                        <option value={0.02}>0.02 m（极精细）</option>
                      </select>
                    </label>
                    <div style={{ fontSize: 9, color: "#94a3b8" }}>按模型水平尺寸自动计算高度图采样密度，最大 2048 × 2048；细分越小，烘焙耗时与内存占用越高。</div>
                    <div style={{ display: "flex", gap: 6 }}>
                     <button type="button" className="primary" style={{ flex: 1, fontSize: 10 }} onClick={() => void handleConfirmMeshBake()}>
                       处理选中对象（地形 {meshImportCandidates.filter((item) => meshCandidateActions[item.id] === "bake-terrain").length} / 水体 {meshImportCandidates.filter((item) => meshCandidateActions[item.id] === "extract-water").length}）
                     </button>
                     <button type="button" className="filter" style={{ fontSize: 10 }} onClick={() => {
                       disposeImportedMeshRoot(pendingMeshRootRef.current);
                       pendingMeshRootRef.current = null;
                       pendingMeshFileRef.current = null;
                       sourceSceneTransformRef.current = { scale: 1, centerX: 0, centerZ: 0 };
                       setMeshImportCandidates([]);
                       setMeshCandidateActions({});
                       setMeshImportFileName(null);
                     }}>取消</button>
                   </div>
                   <div style={{ fontSize: 9, color: "#fbbf24" }}>水体目前只做用途标记；原始 GLB 会完整保留，但水面提取/重建尚未接通。</div>
                 </div>
               )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="filter" style={{ flex: 1, fontSize: 11 }} onClick={() => importInputRef.current?.click()}>
                导入 PNG/.raw
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11 }}
                onClick={() => {
                  const url = exportHeightfieldToPngDataUrl(heightsRef.current, GRID_RES);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${simTitle}-heightmap.png`;
                  a.click();
                  setStatusNotice("已导出灰度 PNG 高度图");
                }}
              >
                导出 PNG
              </button>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 11 }}
                onClick={() => {
                  const raw = encodeSlRawHeightmap(heightsRef.current, GRID_RES);
                  const blob = new Blob([raw], { type: "application/octet-stream" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${simTitle}.raw`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  setStatusNotice("已导出 .raw 高度图");
                }}
              >
                .raw
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".raw,.png,.jpg,.jpeg,.webp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 8, border: "1px solid rgba(56,189,248,0.28)", background: "rgba(56,189,248,0.06)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7dd3fc", letterSpacing: "0.04em" }}>2. 整体地形高度</div>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, color: "#cbd5e1", fontSize: 11 }}>
              每次调整：{globalElevationStep.toFixed(1)} m
              <input type="range" min={0.1} max={20} step={0.1} value={globalElevationStep} onChange={(e) => setGlobalElevationStep(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => handleGlobalElevation(1)}>
                整体抬高 +{globalElevationStep.toFixed(1)} m
              </button>
              <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => handleGlobalElevation(-1)}>
                整体降低 −{globalElevationStep.toFixed(1)} m
              </button>
            </div>
            <span style={{ color: "#94a3b8", fontSize: 10, lineHeight: 1.5 }}>
              对所有高度采样点统一加减，不改变海岛轮廓、山脉和地貌起伏；海平面保持不变。支持撤销 / 重做。
            </span>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>3. 区域与一键图章</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {STAMP_LABELS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={toolMode === "stamp" && stampKind === s.id ? "filter active" : "filter"}
                  style={{ fontSize: 11, padding: "6px 6px" }}
                  onClick={() => {
                    setToolMode("stamp");
                    setStampKind(s.id);
                  }}
                >
                  {s.icon} {s.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={toolMode === "region" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => setToolMode("region")}
            >
              ▢ 框选区域批量整形
            </button>
            <button
              type="button"
              className={toolMode === "spline" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => {
                setToolMode("spline");
                setSplinePoints([]);
              }}
            >
              〰 道路 / 河流曲线
            </button>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>4. 精细雕刻笔刷</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {BRUSH_TOOLS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={toolMode === "brush" && brushTool === b.id ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    setToolMode("brush");
                    setBrushTool(b.id);
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </section>

          {statusNotice && (
            <div style={{ fontSize: 11, color: "#38bdf8", padding: "8px 10px", borderRadius: 8, background: "rgba(56,189,248,0.12)" }}>
              {statusNotice}
            </div>
          )}
        </aside>

        {/* Center Viewport(s) */}
        <main style={{ flex: 1, display: "flex", minWidth: 0, gap: 2, background: "#06080f" }}>
          {(viewMode === "2d" || viewMode === "split") && (
            <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <canvas
                ref={canvas2DRef}
                width={760}
                height={760}
                onContextMenu={(e) => e.preventDefault()}
                onWheel={(e) => {
                  setZoom((z) => Math.max(0.6, Math.min(5, z * (e.deltaY < 0 ? 1.12 : 0.89))));
                }}
                onPointerDown={handle2DPointerDown}
                onPointerMove={handle2DPointerMove}
                onPointerUp={handle2DPointerUp}
                onPointerLeave={handle2DPointerUp}
                style={{ width: "100%", height: "100%", objectFit: "contain", cursor: "crosshair" }}
              />
              <span style={{ position: "absolute", left: 10, bottom: 10, fontSize: 11, color: "#94a3b8", background: "rgba(9,10,20,0.78)", padding: "4px 8px", borderRadius: 6 }}>
                上帝视角 · 正上方俯视 · 滚轮缩放 ({Math.round(zoom * 100)}%) · 右键拖拽平移
              </span>
            </div>
          )}
          {(viewMode === "3d" || viewMode === "split") && (
            <div style={{ flex: 1, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <canvas
                ref={canvas3DRef}
                width={760}
                height={760}
                onWheel={(e) => {
                  setZoom3D((z) => Math.max(0.65, Math.min(2.5, z * (e.deltaY < 0 ? 1.1 : 0.91))));
                }}
                onPointerDown={(e) => {
                  orbit3DRef.current = { startX: e.clientX, startY: e.clientY, baseYaw: yaw3D, basePitch: pitch3D };
                }}
                onPointerMove={(e) => {
                  if (!orbit3DRef.current) return;
                  setYaw3D(orbit3DRef.current.baseYaw + (e.clientX - orbit3DRef.current.startX) * 0.008);
                  setPitch3D(Math.max(0.25, Math.min(1.25, orbit3DRef.current.basePitch + (e.clientY - orbit3DRef.current.startY) * 0.006)));
                }}
                onPointerUp={() => { orbit3DRef.current = null; }}
                onPointerLeave={() => { orbit3DRef.current = null; }}
                style={{ width: "100%", height: "100%", objectFit: "contain", cursor: "grab" }}
              />
              <span style={{ position: "absolute", left: 10, bottom: 10, fontSize: 11, color: "#94a3b8", background: "rgba(9,10,20,0.78)", padding: "4px 8px", borderRadius: 6 }}>
                3D 地貌效果 · 拖拽旋转 · 滚轮缩放
              </span>
            </div>
          )}
        </main>

        {/* Right Inspector Panel (280px) */}
        <aside
          style={{
            width: 280,
            flexShrink: 0,
            overflowY: "auto",
            padding: 14,
            background: "#101324",
            borderLeft: "1px solid rgba(148, 163, 184, 0.16)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {toolMode === "brush" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>笔刷参数（[ / ] 缩放）</strong>
              <label style={{ fontSize: 12 }}>
                半径：{brushRadius}m（最大 {maxBrushRadius}m）
                <input type="range" min={4} max={maxBrushRadius} value={brushRadius} onChange={(e) => setBrushRadius(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                强度：{Math.round(brushStrength * 100)}%
                <input type="range" min={0.05} max={1} step={0.05} value={brushStrength} onChange={(e) => setBrushStrength(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                目标高度：{targetHeight.toFixed(1)}m
                <input type="range" min={-12} max={32} step={0.5} value={targetHeight} onChange={(e) => setTargetHeight(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                {(["gaussian", "plateau", "sharp"] as BrushFalloff[]).map((f) => (
                  <button key={f} type="button" className={falloff === f ? "filter active" : "filter"} style={{ flex: 1, fontSize: 11 }} onClick={() => setFalloff(f)}>
                    {f === "gaussian" ? "高斯" : f === "plateau" ? "平顶" : "尖峰"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {toolMode === "stamp" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>一键地形图章</strong>
              <label style={{ fontSize: 12 }}>
                直径：{stampDiameter}m
                <input type="range" min={20} max={Math.min(400, terrainSize)} value={stampDiameter} onChange={(e) => setStampDiameter(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                高度幅度：{stampAmplitude}m
                <input type="range" min={2} max={36} value={stampAmplitude} onChange={(e) => setStampAmplitude(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                旋转角度：{stampRotation}°
                <input type="range" min={0} max={360} value={stampRotation} onChange={(e) => setStampRotation(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <p style={{ fontSize: 11, color: "#94a3b8", margin: 0 }}>在左侧 2D 俯视图上单击即可盖印成型，自动羽化融合。</p>
            </div>
          )}

          {toolMode === "spline" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>湖溪水体印章 · 溪流路径</strong>
              <label style={{ fontSize: 12 }}>溪流宽度：{splineWidth}m
                <input type="range" min={2} max={40} value={splineWidth} onChange={(e) => setSplineWidth(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>在俯视图逐点绘制溪流中心线（至少 2 点），完成后生成水体并写入 Scene Pack。</div>
              <button type="button" className="filter" disabled={splinePoints.length < 3 || splinePoints.length > 256} onClick={() => {
                pushSnapshot();
                const source = heightsRef.current;
                const terrain = createTerrainV2FromHeightfield(source, GRID_RES, terrainSize, seaLevel);
                const xs = splinePoints.map((p) => p.x), zs = splinePoints.map((p) => p.z);
                const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
                const centerZ = (Math.min(...zs) + Math.max(...zs)) / 2;
                const radiusX = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 2);
                const radiusZ = Math.max(1, (Math.max(...zs) - Math.min(...zs)) / 2);
                const waterLevelY = Math.max(...splinePoints.map((p) => sampleHeightAtWorld(source, GRID_RES, terrainSize, p.x, p.z)));
                carveLakeBasin(terrain, {
                  center: { x: centerX, z: centerZ },
                  radiusMeters: Math.max(radiusX, radiusZ),
                  depthMeters: Math.max(1, Math.abs(stampAmplitude)),
                  elevationMeters: waterLevelY,
                  boundaryPoints: splinePoints,
                  bankMeters: Math.max(2, Math.min(radiusX, radiusZ) * 0.18),
                });
                const minHeight = terrain.minHeightMeters ?? 0;
                const heightSpan = terrain.heightRangeMeters ?? 1;
                heightsRef.current = Float32Array.from(terrain.heights, (value) => minHeight + value * heightSpan);
                const lake: LakeWaterBody = {
                  id: "lake-poly-" + Date.now().toString(36), name: "自由湖泊 #" + (waterSystem.lakes.length + 1),
                  centerX, centerZ, radiusX, radiusZ, waterLevelY,
                  shallowColor: "#38bdf8", deepColor: "#0c4a6e", opacity: 0.85,
                  boundaryPoints: splinePoints.map((p) => ({ x: p.x, z: p.z })),
                };
                setWaterSystem((prev) => ({ ...prev, lakes: [...prev.lakes, lake] }));
                setSplinePoints([]);
                setRenderTick((tick) => tick + 1);
                setStatusNotice("已创建自由岸线湖泊，并按真实多边形雕刻湖盆与浅水岸坡；水位和岸线将写入 Scene Pack。");
              }}>完成自由湖泊印章 ({splinePoints.length} 点)</button>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="filter" style={{ flex: 1 }} disabled={splinePoints.length < 3 || splinePoints.length > 8} onClick={() => {
                  pushSnapshot();
                  const source = heightsRef.current;
                  const terrain = createTerrainV2FromHeightfield(source, GRID_RES, terrainSize, seaLevel);
                  carveStreamChannel(terrain, { points: splinePoints, widthMeters: splineWidth });
                  const minHeight = terrain.minHeightMeters ?? 0;
                  const heightSpan = terrain.heightRangeMeters ?? 1;
                  heightsRef.current = Float32Array.from(terrain.heights, (value) => minHeight + value * heightSpan);
                  const stream: StreamSplineWater = {
                    id: "stream-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
                    name: "溪流 #" + (waterSystem.streams.length + 1),
                    // Sample the newly carved channel so the preview ribbon follows the river bed.
                    points: splinePoints.map((p) => ({ x: p.x, y: sampleHeightAtWorld(heightsRef.current, GRID_RES, terrainSize, p.x, p.z) + 0.08, z: p.z })),
                    widthMeters: splineWidth, flowSpeed: 1.2, foamIntensity: 0.35,
                    reverseFlow:
                      sampleHeightAtWorld(heightsRef.current, GRID_RES, terrainSize, splinePoints[0]!.x, splinePoints[0]!.z) <
                      sampleHeightAtWorld(heightsRef.current, GRID_RES, terrainSize, splinePoints[splinePoints.length - 1]!.x, splinePoints[splinePoints.length - 1]!.z),
                    shallowColor: "#38bdf8", foamColor: "#e0f2fe",
                  };
                  setWaterSystem((prev) => ({ ...prev, streams: [...prev.streams, stream] }));
                  setSplinePoints([]);
                  setRenderTick((tick) => tick + 1);
                  setStatusNotice("已创建「" + stream.name + "」，并雕刻河床、刷写河岸材质；路径与流速将随水体数据保存");
                }}>完成溪流印章 ({splinePoints.length} 点)</button>
                <button type="button" className="filter" onClick={() => setSplinePoints([])}>清空路径</button>
              </div>
            </div>
          )}

          {toolMode === "region" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>区域框选批量整形</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className={regionShape === "rect" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setRegionShape("rect")}>矩形</button>
                <button type="button" className={regionShape === "circle" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setRegionShape("circle")}>圆形</button>
              </div>
              <label style={{ fontSize: 12 }}>
                边缘羽化：{regionFeather}m
                <input type="range" min={2} max={48} value={regionFeather} onChange={(e) => setRegionFeather(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                推平目标高度：{targetHeight.toFixed(1)}m
                <input type="range" min={-12} max={32} step={0.5} value={targetHeight} onChange={(e) => setTargetHeight(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {(["flatten", "dig-lake", "smooth", "revert"] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    className="filter active"
                    disabled={!regionSelection}
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      if (!regionSelection) return;
                      pushSnapshot();
                      applyRegionBatchOp(
                        heightsRef.current,
                        baselineRef.current,
                        GRID_RES,
                        terrainFrameRef.current.sizeMeters,
                        regionSelection.x0 - terrainFrameRef.current.centerMeters.x,
                        regionSelection.z0 - terrainFrameRef.current.centerMeters.z,
                        regionSelection.x1 - terrainFrameRef.current.centerMeters.x,
                        regionSelection.z1 - terrainFrameRef.current.centerMeters.z,
                        regionShape,
                        op,
                        targetHeight,
                        regionFeather,
                      );
                      setStatusNotice(`已执行区域批量：${op}`);
                      setRenderTick((t) => t + 1);
                    }}
                  >
                    {op === "flatten" ? "一键推平" : op === "dig-lake" ? "下挖成湖" : op === "smooth" ? "平滑" : "还原预设"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {toolMode === "spline" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>道路 / 河流曲线工具</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className={splineMode === "road" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setSplineMode("road")}>道路压平</button>
                <button type="button" className={splineMode === "river" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setSplineMode("river")}>河道下挖</button>
              </div>
              <label style={{ fontSize: 12 }}>
                宽度：{splineWidth}m
                <input type="range" min={4} max={48} value={splineWidth} onChange={(e) => setSplineWidth(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>已在 2D 图上点选 {splinePoints.length} 个控制点（溪流需 3–8 个）</div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="primary"
                  style={{ flex: 1, fontSize: 11 }}
                  disabled={splineMode === "river" ? splinePoints.length < 3 || splinePoints.length > 8 : splinePoints.length < 2}
                  onClick={() => {
                    pushSnapshot();
                    if (splineMode === "river") {
                      if (splinePoints.length < 3 || splinePoints.length > 8) {
                        setStatusNotice("溪流路径需要 3 到 8 个控制点");
                        return;
                      }
                      const source = heightsRef.current;
                      let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
                      for (const value of source) { min = Math.min(min, value); max = Math.max(max, value); }
                      const span = Math.max(0.0001, max - min);
                      const terrain = createTerrainV2FromHeightfield(source, GRID_RES, terrainSize, seaLevel);
                      carveStreamChannel(terrain, { points: splinePoints, widthMeters: splineWidth, depthMeters: 1.2 });
                      heightsRef.current = Float32Array.from(terrain.heights, (value) => min + value * span);
                    } else {
                      applySplineStroke(heightsRef.current, GRID_RES, terrainSize, splinePoints, splineWidth, splineMode);
                    }
                    if (splineMode === "river") {
                      if (splinePoints.length < 3 || splinePoints.length > 8) {
                        setStatusNotice("溪流路径需要 3 到 8 个控制点");
                        return;
                      }
                      const source = heightsRef.current;
                      let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
                      for (const value of source) { min = Math.min(min, value); max = Math.max(max, value); }
                      const span = Math.max(0.0001, max - min);
                      const frame = terrainFrameRef.current;
                      const terrain = createTerrainV2FromHeightfield(source, GRID_RES, frame.sizeMeters, seaLevel);
                      terrain.centerMeters = { ...frame.centerMeters };
                      carveStreamChannel(terrain, { points: splinePoints, widthMeters: splineWidth, depthMeters: 1.2 });
                      heightsRef.current = Float32Array.from(terrain.heights, (value) => min + value * span);
                    } else {
                      const frame = terrainFrameRef.current;
                      const localPoints = splinePoints.map((point) => ({ x: point.x - frame.centerMeters.x, z: point.z - frame.centerMeters.z }));
                      applySplineStroke(heightsRef.current, GRID_RES, frame.sizeMeters, localPoints, splineWidth, splineMode);
                    }
                    if (splineMode === "river") {
                      const frame = terrainFrameRef.current;
                      const enrichedPts = splinePoints.map((pt) => ({
                        x: pt.x,
                        y: sampleHeightAtWorld(heightsRef.current, GRID_RES, frame.sizeMeters, pt.x - frame.centerMeters.x, pt.z - frame.centerMeters.z),
                        z: pt.z,
                      }));
                      const stream: StreamSplineWater = {
                        id: `stream-${Date.now().toString(36)}`,
                        name: `溪流 #${waterSystem.streams.length + 1}`,
                        points: enrichedPts,
                        widthMeters: splineWidth,
                        flowSpeed: 1.0,
                        foamIntensity: 0.35,
                        reverseFlow:
                          enrichedPts.length >= 2 && enrichedPts[0].y < enrichedPts[enrichedPts.length - 1].y,
                        shallowColor: "#38bdf8",
                        foamColor: "#f0f9ff",
                      };
                      const localStream: StreamSplineWater = {
                        ...stream,
                        points: stream.points.map((point) => ({
                          ...point,
                          x: point.x - frame.centerMeters.x,
                          z: point.z - frame.centerMeters.z,
                        })),
                      };
                      const foundFalls = detectWaterfallsFromStream(
                        localStream,
                        heightsRef.current,
                        GRID_RES,
                        frame.sizeMeters,
                        waterSystem.waterfallSlopeThresholdDeg,
                        waterSystem.waterfallMinDropMeters,
                      ).map((fall) => ({
                        ...fall,
                        topX: fall.topX + frame.centerMeters.x,
                        topZ: fall.topZ + frame.centerMeters.z,
                        bottomX: fall.bottomX + frame.centerMeters.x,
                        bottomZ: fall.bottomZ + frame.centerMeters.z,
                      }));
                      setWaterSystem((prev) => ({
                        ...prev,
                        streams: [...prev.streams, stream],
                        waterfalls: [...prev.waterfalls, ...foundFalls],
                      }));
                      setStatusNotice(
                        foundFalls.length > 0
                          ? `已生成溪流，并自动检测到 ${foundFalls.length} 处悬崖瀑布`
                          : "已生成溪流（当前河道无陡峭悬崖落差）",
                      );
                    } else {
                      setStatusNotice("已生成道路并压平路基");
                    }
                    setSplinePoints([]);
                    setRenderTick((t) => t + 1);
                  }}
                >
                  生成曲线
                </button>
                <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => setSplinePoints([])}>
                  清空
                </button>
              </div>
            </div>
          )}

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>海洋 Ocean</strong>
            <label style={{ fontSize: 11 }}>海水颜色
              <select className="filter" value={oceanPalette} onChange={(e) => setOceanPalette(e.target.value as typeof oceanPalette)} style={{ width: "100%" }}>
                <option value="tropical">热带青</option><option value="deep">深海蓝</option><option value="dusk">暮色海</option>
              </select>
            </label>
            <label style={{ fontSize: 11 }}>波幅：{waveAmplitude.toFixed(2)}
              <input type="range" min={0} max={1.5} step={0.05} value={waveAmplitude} onChange={(e) => setWaveAmplitude(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ fontSize: 11 }}>波频：{waveFrequency.toFixed(1)}
              <input type="range" min={0.2} max={4} step={0.1} value={waveFrequency} onChange={(e) => setWaveFrequency(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
              <input type="checkbox" checked={horizonFog} onChange={(e) => setHorizonFog(e.target.checked)} /> 地平线雾融合
            </label>
          </section>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong style={{ fontSize: 13 }}>自动材质与海平面</strong>
            <label style={{ fontSize: 12 }}>
              坡度阈值（岩石自动铺装）：{slopeThresholdDeg}°
              <input type="range" min={15} max={65} value={slopeThresholdDeg} onChange={(e) => setSlopeThresholdDeg(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ fontSize: 12 }}>
              海平面基准：{seaLevel.toFixed(1)}m
              <input type="range" min={-8} max={12} step={0.5} value={seaLevel} onChange={(e) => setSeaLevel(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </div>

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>天空与天气（Scene Pack v2）</strong>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
              <input type="checkbox" checked={useSlNativeSky} onChange={(e) => setUseSlNativeSky(e.target.checked)} />
              同步 SL 原生天空 / 天气
            </label>
            <label style={{ fontSize: 11 }}>天气预设
              <select className="filter" value={weather} onChange={(e) => setWeather(e.target.value as typeof weather)} style={{ width: "100%", marginTop: 4 }}>
                <option value="clear">晴空</option><option value="sunset">暖黄昏</option>
                <option value="night">星空夜</option><option value="cloudy">阴天</option>
                <option value="light-rain">小雨</option><option value="heavy-rain">大雨</option>
                <option value="snow">下雪</option>
              </select>
            </label>
            <label style={{ fontSize: 11 }}>时段：{timeOfDay.toFixed(1)}:00
              <input type="range" min={0} max={24} step={0.5} value={timeOfDay} onChange={(e) => setTimeOfDay(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ fontSize: 11 }}>雾密度：{fogDensity.toFixed(3)}
              <input type="range" min={0} max={0.08} step={0.001} value={fogDensity} onChange={(e) => setFogDensity(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </section>

          <TerrainPbrLayerPanel simId={simId} onChange={onApplyPbrLayers} />

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>独立水体管理（湖 / 溪流 / 瀑布）</strong>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              湖泊 {waterSystem.lakes.length} · 溪流 {waterSystem.streams.length} · 瀑布 {waterSystem.waterfalls.length}
            </div>
            <label style={{ fontSize: 11 }}>
              瀑布自动检测坡度阈值：{waterSystem.waterfallSlopeThresholdDeg}°
              <input
                type="range"
                min={25}
                max={75}
                value={waterSystem.waterfallSlopeThresholdDeg}
                onChange={(e) =>
                  setWaterSystem((prev) => ({ ...prev, waterfallSlopeThresholdDeg: Number(e.target.value) }))
                }
                style={{ width: "100%" }}
              />
            </label>
            <label style={{ fontSize: 11 }}>
              瀑布最小落差：{waterSystem.waterfallMinDropMeters.toFixed(1)}m
              <input
                type="range"
                min={0.5}
                max={10}
                step={0.5}
                value={waterSystem.waterfallMinDropMeters}
                onChange={(e) =>
                  setWaterSystem((prev) => ({ ...prev, waterfallMinDropMeters: Number(e.target.value) }))
                }
                style={{ width: "100%" }}
              />
            </label>
            {waterSystem.lakes.map((lake) => (
              <div key={lake.id} style={{ padding: 8, borderRadius: 8, background: "rgba(19,22,41,0.85)", border: "1px solid rgba(56,189,248,0.2)", display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                  <strong>{lake.name}</strong>
                  <button type="button" className="filter" style={{ fontSize: 10 }} onClick={() => setWaterSystem((prev) => ({ ...prev, lakes: prev.lakes.filter((item) => item.id !== lake.id) }))}>删除</button>
                </div>
                <label style={{ fontSize: 10 }}>半径：{lake.radiusX.toFixed(0)}m
                  <input type="range" min={4} max={Math.max(8, terrainSize / 3)} value={lake.radiusX} onChange={(e) => { const radius = Number(e.target.value); setWaterSystem((prev) => ({ ...prev, lakes: prev.lakes.map((item) => item.id === lake.id ? { ...item, radiusX: radius, radiusZ: radius } : item) })); }} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 10 }}>独立水位：{lake.waterLevelY.toFixed(1)}m
                  <input type="range" min={-20} max={80} step={0.5} value={lake.waterLevelY} onChange={(e) => setWaterSystem((prev) => ({ ...prev, lakes: prev.lakes.map((item) => item.id === lake.id ? { ...item, waterLevelY: Number(e.target.value) } : item) }))} style={{ width: "100%" }} />
                </label>
              </div>
            ))}
            {waterSystem.streams.map((stream) => (
              <div key={stream.id} style={{ padding: 8, borderRadius: 8, background: "rgba(19,22,41,0.85)", border: "1px solid rgba(56,189,248,0.2)", display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                  <strong>{stream.name}</strong>
                  <button type="button" className="filter" style={{ fontSize: 10 }} onClick={() => setWaterSystem((prev) => ({ ...prev, streams: prev.streams.filter((item) => item.id !== stream.id), waterfalls: prev.waterfalls.filter((item) => item.sourceStreamId !== stream.id) }))}>删除</button>
                </div>
                <label style={{ fontSize: 10 }}>流速：{stream.flowSpeed.toFixed(1)}
                  <input type="range" min={0.1} max={5} step={0.1} value={stream.flowSpeed} onChange={(e) => setWaterSystem((prev) => ({ ...prev, streams: prev.streams.map((item) => item.id === stream.id ? { ...item, flowSpeed: Number(e.target.value) } : item) }))} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 10 }}>白沫强度：{(stream.foamIntensity ?? 0.35).toFixed(2)}
                  <input type="range" min={0} max={1} step={0.05} value={stream.foamIntensity ?? 0.35} onChange={(e) => setWaterSystem((prev) => ({ ...prev, streams: prev.streams.map((item) => item.id === stream.id ? { ...item, foamIntensity: Number(e.target.value) } : item) }))} style={{ width: "100%" }} />
                </label>
              </div>
            ))}
            {waterSystem.waterfalls.map((wf) => (
              <div
                key={wf.id}
                style={{
                  padding: "6px 8px",
                  borderRadius: 8,
                  background: "rgba(19,22,41,0.85)",
                  border: "1px solid rgba(56,189,248,0.28)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
                  <strong>{wf.name}</strong>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 10, padding: "2px 6px" }}
                    onClick={() =>
                      setWaterSystem((prev) => ({
                        ...prev,
                        waterfalls: prev.waterfalls.filter((item) => item.id !== wf.id),
                      }))
                    }
                  >
                    删除
                  </button>
                </div>
                <div style={{ fontSize: 10, color: "#94a3b8" }}>
                  落差 {wf.dropHeightMeters}m · 坡度 {wf.slopeDeg}° · 宽 {wf.widthMeters}m
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
