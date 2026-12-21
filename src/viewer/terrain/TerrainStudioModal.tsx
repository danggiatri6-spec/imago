import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "../../i18n";
import * as THREE from "three";
import { offsetTerrainHeightfield, type TerrainPreset } from "./terrainEngine";
import { encodeSlRawHeightmap, decodeSlRawHeightmap } from "./slRawHeightmap";
import { TerrainPbrLayerPanel } from "./TerrainPbrLayerPanel";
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
  onSave?: (heights: Float32Array, resolution: number, seaLevel: number, metadata?: { preset: TerrainPreset; seed: number; islandCount: number; mountainRangeCount: number }) => void;
}

const STUDIO_STORAGE_PREFIX = "inrealm_terrain_studio_v1_";
const MAX_HISTORY_STEPS = 30;
const GRID_RES = 512; // 512×512 procedural generation and preview heightfield

const STAMP_LABELS: Array<{ id: TerrainStampKind; label: string; icon: string }> = [
  { id: "mountain", label: "Main Peak", icon: "⛰" },
  { id: "hill", label: "Hills", icon: "🌄" },
  { id: "plateau", label: "Flat Building Plateau", icon: "🏗" },
  { id: "lake", label: "Lake Basin", icon: "💧" },
  { id: "bay", label: "Bay Harbor", icon: "🌊" },
  { id: "valley", label: "Canyon", icon: "🏞" },
];

const BRUSH_TOOLS: Array<{ id: "raise" | "lower" | "flatten" | "smooth" | "roughen" | "revert"; label: string }> = [
  { id: "raise", label: "Raise" },
  { id: "lower", label: "Lower" },
  { id: "flatten", label: "Flatten" },
  { id: "smooth", label: "Smooth" },
  { id: "roughen", label: "Roughen" },
  { id: "revert", label: "Reset" },
];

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
}: TerrainStudioModalProps) {
  const maxBrushRadius = useMemo(() => Math.max(48, Math.round(terrainSize / 4)), [terrainSize]);

  const [viewMode, setViewMode] = useState<StudioViewMode>("split");
  const [preset, setPreset] = useState<TerrainPreset>(initialPreset);
  const [seed, setSeed] = useState(20261221);
  const [islandCount, setIslandCount] = useState(8);
  const [mountainRangeCount, setMountainRangeCount] = useState(3);
  const [oceanPreview, setOceanPreview] = useState(initialOceanEnabled);
  const [seaLevel, setSeaLevel] = useState(0);
  const [slopeThresholdDeg, setSlopeThresholdDeg] = useState(35);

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
  const [renderTick, setRenderTick] = useState(0);
  const [waterSystem, setWaterSystem] = useState<SceneWaterSystemState>(() => loadSceneWaterSystem(simId));

  const baselineRef = useRef<Float32Array>(buildPresetHeightfield(GRID_RES, terrainSize, initialPreset, 20261221, 8, 3));
  const heightsRef = useRef<Float32Array>(new Float32Array(baselineRef.current));
  const historyRef = useRef<Float32Array[]>([]);
  const redoRef = useRef<Float32Array[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ undo: 0, redo: 0 });

  const canvas2DRef = useRef<HTMLCanvasElement | null>(null);
  const canvas3DRef = useRef<HTMLCanvasElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const panningRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const orbit3DRef = useRef<{ startX: number; startY: number; baseYaw: number; basePitch: number } | null>(null);
  const regionStartRef = useRef<{ x: number; z: number } | null>(null);

  const pushSnapshot = useCallback(() => {
    historyRef.current.push(new Float32Array(heightsRef.current));
    if (historyRef.current.length > MAX_HISTORY_STEPS) historyRef.current.shift();
    redoRef.current = [];
    setHistoryMeta({ undo: historyRef.current.length, redo: 0 });
  }, []);

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    redoRef.current.push(new Float32Array(heightsRef.current));
    heightsRef.current = prev;
    setHistoryMeta({ undo: historyRef.current.length, redo: redoRef.current.length });
    setRenderTick((t) => t + 1);
  }, []);

  const handleRedo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(new Float32Array(heightsRef.current));
    heightsRef.current = next;
    setHistoryMeta({ undo: historyRef.current.length, redo: redoRef.current.length });
    setRenderTick((t) => t + 1);
  }, []);

  // Load persisted studio heightfield if present
  useEffect(() => {
    if (!open) return;
    const base = buildPresetHeightfield(GRID_RES, terrainSize, initialPreset, seed, islandCount, mountainRangeCount);
    baselineRef.current = base;
    try {
      const raw = window.localStorage.getItem(`${STUDIO_STORAGE_PREFIX}${simId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { heights?: number[]; seaLevel?: number; preset?: TerrainPreset; seed?: number; islandCount?: number; mountainRangeCount?: number };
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
          if (typeof parsed.seaLevel === "number") setSeaLevel(parsed.seaLevel);
          if (parsed.preset) setPreset(parsed.preset);
          if (typeof parsed.seed === "number") setSeed(parsed.seed);
          if (typeof parsed.islandCount === "number") setIslandCount(parsed.islandCount);
          if (typeof parsed.mountainRangeCount === "number") setMountainRangeCount(parsed.mountainRangeCount);
          setStatusNotice("Loaded the previously saved terrain data");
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
          const slope = computeSlopeDeg(heights, GRID_RES, terrainSize, ix, iz);
          let [r, g, b] = heightColorRgb(elev, oceanPreview ? seaLevel : -999, slope, slopeThresholdDeg);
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
      ctx.drawImage(off, left, top, mapSize, mapSize);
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
      const c = worldToPx(lake.centerX, lake.centerZ);
      const rxPx = (lake.radiusX / terrainSize) * mapSize;
      const rzPx = (lake.radiusZ / terrainSize) * mapSize;
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.42)";
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, Math.max(4, rxPx), Math.max(4, rzPx), 0, 0, Math.PI * 2);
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
      setStatusNotice("This browser could not initialize WebGL, so the real 3D terrain preview is unavailable.");
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#9db9ca");
    scene.fog = new THREE.Fog("#9db9ca", terrainSize * 1.8, terrainSize * 5.5);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, terrainSize * 12);
    const heights = heightsRef.current;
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
        positions[offset] = (ix / (GRID_RES - 1) - 0.5) * terrainSize;
        positions[offset + 1] = elevation;
        positions[offset + 2] = (iz / (GRID_RES - 1) - 0.5) * terrainSize;
        const slope = computeSlopeDeg(heights, GRID_RES, terrainSize, ix, iz);
        const [red, green, blue] = heightColorRgb(elevation, oceanPreview ? seaLevel : -999, slope, slopeThresholdDeg);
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
    terrainGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    terrainGeometry.computeVertexNormals();

    const terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // A translucent, reflective water plane makes coastlines and submerged areas legible.
    let waterMesh: THREE.Mesh | null = null;
    if (oceanPreview) {
      const waterGeometry = new THREE.PlaneGeometry(terrainSize * 1.08, terrainSize * 1.08, 1, 1);
      waterGeometry.rotateX(-Math.PI / 2);
      const waterMaterial = new THREE.MeshPhysicalMaterial({
        color: "#238db8",
        roughness: 0.2,
        metalness: 0.12,
        transparent: true,
        opacity: 0.68,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        depthWrite: false,
      });
      waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
      waterMesh.position.y = seaLevel + 0.04;
      waterMesh.receiveShadow = true;
      scene.add(waterMesh);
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
    sun.target.position.set(0, heightSum / heights.length, 0);
    scene.add(sun.target);

    const targetY = (minHeight + maxHeight) * 0.5;
    const distance = terrainSize * 1.9 / zoom3D;
    const horizontal = Math.cos(pitch3D) * distance;
    camera.position.set(
      Math.sin(yaw3D) * horizontal,
      targetY + Math.sin(pitch3D) * distance,
      Math.cos(yaw3D) * horizontal,
    );
    camera.lookAt(0, targetY, 0);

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
    renderer.render(scene, camera);

    return () => {
      resizeObserver?.disconnect();
      terrainGeometry.dispose();
      terrainMaterial.dispose();
      waterMesh?.geometry.dispose();
      if (waterMesh?.material instanceof THREE.Material) waterMesh.material.dispose();
      groundGeometry.dispose();
      groundMaterial.dispose();
      grid.geometry.dispose();
      for (const material of gridMaterials) material.dispose();
      renderer.dispose();
    };
  }, [open, viewMode, renderTick, yaw3D, pitch3D, zoom3D, oceanPreview, seaLevel, slopeThresholdDeg, terrainSize]);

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
    const u = (cx - left) / mapSize;
    const v = (cy - top) / mapSize;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return { x: (u - 0.5) * terrainSize, z: (v - 0.5) * terrainSize };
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
      applyStudioBrush(heightsRef.current, baselineRef.current, GRID_RES, terrainSize, world.x, world.z, brushRadius, brushStrength, brushTool, falloff, targetHeight);
      setRenderTick((t) => t + 1);
    } else if (toolMode === "stamp") {
      pushSnapshot();
      applyTerrainStamp(heightsRef.current, GRID_RES, terrainSize, world.x, world.z, stampKind, stampDiameter, stampAmplitude, stampRotation);
      if (stampKind === "lake") {
        const localLevel = sampleHeightAtWorld(heightsRef.current, GRID_RES, terrainSize, world.x, world.z) + Math.abs(stampAmplitude) * 0.55;
        const lake: LakeWaterBody = {
          id: `lake-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          name: `Lakes #${waterSystem.lakes.length + 1}`,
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
        setStatusNotice(`${t("Stamped a lake and created an independent water surface")} (water level ${lake.waterLevelY}m)`);
      } else {
        setStatusNotice(`${t("Stamped")} ${t(STAMP_LABELS.find((s) => s.id === stampKind)?.label ?? stampKind)}`);
      }
      setRenderTick((t) => t + 1);
    } else if (toolMode === "region") {
      regionStartRef.current = world;
      setRegionSelection({ x0: world.x, z0: world.z, x1: world.x, z1: world.z });
    } else if (toolMode === "spline") {
      setSplinePoints((prev) => [...prev, world]);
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
      applyStudioBrush(heightsRef.current, baselineRef.current, GRID_RES, terrainSize, world.x, world.z, brushRadius, brushStrength, brushTool, falloff, targetHeight);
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
    setStatusNotice(`The entire terrain was ${direction > 0 ? "Raise" : "Lower"} ${amount.toFixed(1)} m; sea level is unchanged. This action can be undone.`);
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
          savedAtIso: new Date().toISOString(),
        }),
      );
      window.dispatchEvent(
        new CustomEvent("inrealm:terrain-studio-save", {
          detail: { simId, resolution: GRID_RES, seaLevel, preset, seed, islandCount, mountainRangeCount, heights: heightsRef.current },
        }),
      );
      saveSceneWaterSystem(simId, waterSystem);
    } catch {
      // ignore quota error
    }
    onSave?.(new Float32Array(heightsRef.current), GRID_RES, seaLevel, { preset, seed, islandCount, mountainRangeCount });
    onClose();
  };

  const handleImportFile = async (file: File) => {
    try {
      pushSnapshot();
      if (file.name.toLowerCase().endsWith(".raw")) {
        const buf = await file.arrayBuffer();
        heightsRef.current = decodeSlRawHeightmap(buf, GRID_RES);
      } else {
        heightsRef.current = await importGrayscaleImageToHeightfield(file, GRID_RES, 48, seaLevel - 8);
      }
      setStatusNotice(`Heightmap imported: ${file.name}`);
      setRenderTick((t) => t + 1);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : "Heightmap import failed");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("Terrain Studio Large-Area Land Editing Workspace")}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        display: "flex",
        flexDirection: "column",
        background: "#090a14",
        color: "#f8fafc",
      }}
    >
      {/* Top Bar (48px) */}
      <header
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
              { id: "2d", label: "Top-Down View" },
              { id: "3d", label: "3D Terrain Preview" },
              { id: "split", label: "Split View" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              className={viewMode === m.id ? "filter active" : "filter"}
              style={{ fontSize: 11, padding: "5px 10px" }}
              onClick={() => setViewMode(m.id)}
            >
              {t(m.label)}
            </button>
          ))}
          <button
            type="button"
            className={oceanPreview ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "5px 10px" }}
            onClick={() => setOceanPreview((v) => !v)}
          >
            {oceanPreview ? "Ocean: On" : "Ocean: Off"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" className="filter" style={{ fontSize: 11 }} disabled={historyMeta.undo === 0} onClick={handleUndo}>
            Undo ({historyMeta.undo})
          </button>
          <button type="button" className="filter" style={{ fontSize: 11 }} disabled={historyMeta.redo === 0} onClick={handleRedo}>
            Redo ({historyMeta.redo})
          </button>
          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={onClose}>
            Discard Changes
          </button>
          <button type="button" className="primary" style={{ fontSize: 12, padding: "6px 14px" }} onClick={handleSaveAndClose}>
            Apply Terrain & Save
          </button>
        </div>
      </header>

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
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>1. Terrain Generation & Heightmap</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <select
                  className="filter"
                  value={preset}
                  onChange={(e) => setPreset(e.target.value as TerrainPreset)}
                  style={{ flex: 1, fontSize: 11 }}
                >
                  <option value="archipelago">Archipelago</option>
                  <option value="island">Single Island</option>
                  <option value="flat-sandbox">Flat Sandbox</option>
                  <option value="coastal-bay">Coastal Bay</option>
                  <option value="alpine-valley">{t("Alpine Valley")}</option>
                </select>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    pushSnapshot();
                    const next = buildPresetHeightfield(GRID_RES, terrainSize, preset, seed, islandCount, mountainRangeCount);
                    baselineRef.current = new Float32Array(next);
                    heightsRef.current = next;
                    setStatusNotice(`Terrain preview generated: ${preset} · Seed ${seed} · ${islandCount}islands / ${mountainRangeCount}mountain ranges · ${GRID_RES}²`);
                    setRenderTick((t) => t + 1);
                  }}
                >
                  Generate Preview
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  World Seed
                  <input className="filter" type="number" value={seed} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} style={{ width: "100%", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  Resolution
                  <input className="filter" value="512 × 512" readOnly style={{ width: "100%", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  {t("Island Count:")} {islandCount}
                  <input type="range" min={1} max={20} value={islandCount} onChange={(e) => setIslandCount(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 11, color: "#cbd5e1" }}>
                  {t("Mountain Range Count:")} {mountainRangeCount}
                  <input type="range" min={0} max={8} value={mountainRangeCount} onChange={(e) => setMountainRangeCount(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="filter" style={{ flex: 1, fontSize: 11 }} onClick={() => importInputRef.current?.click()}>
                Import PNG/.raw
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
                  setStatusNotice("Grayscale PNG heightmap exported");
                }}
              >
                Export PNG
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
                  setStatusNotice("SL .raw heightmap exported");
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
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7dd3fc", letterSpacing: "0.04em" }}>2. Global Terrain Elevation</div>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, color: "#cbd5e1", fontSize: 11 }}>
              Step per adjustment: {globalElevationStep.toFixed(1)} m
              <input type="range" min={0.1} max={20} step={0.1} value={globalElevationStep} onChange={(e) => setGlobalElevationStep(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => handleGlobalElevation(1)}>
                {t("Raise Entire Terrain")} +{globalElevationStep.toFixed(1)} m
              </button>
              <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => handleGlobalElevation(-1)}>
                {t("Lower Entire Terrain")} −{globalElevationStep.toFixed(1)} m
              </button>
            </div>
            <span style={{ color: "#94a3b8", fontSize: 10, lineHeight: 1.5 }}>
              {t("Adjusts all height samples without changing island outlines, mountain ranges, or terrain features. Sea level remains unchanged. Undo and redo are supported.")}
            </span>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>3. Regions & Terrain Stamps</div>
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
                  {s.icon} {t(s.label)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={toolMode === "region" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => setToolMode("region")}
            >
              ▢ Select Region for Batch Shaping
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
              〰 Road / River Spline
            </button>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: "0.06em" }}>4. Fine Sculpting Brush</div>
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
                  {t(b.label)}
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
                Top-down view · scroll to zoom ({Math.round(zoom * 100)}%) · right-drag to pan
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
                {t("3D terrain preview · drag to rotate · scroll to zoom")}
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
              <strong style={{ fontSize: 13 }}>Brush Settings ([ / ] to resize)</strong>
              <label style={{ fontSize: 12 }}>
                Radius: {brushRadius}m (max  {maxBrushRadius}m）
                <input type="range" min={4} max={maxBrushRadius} value={brushRadius} onChange={(e) => setBrushRadius(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Strength: {Math.round(brushStrength * 100)}%
                <input type="range" min={0.05} max={1} step={0.05} value={brushStrength} onChange={(e) => setBrushStrength(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Target Height: {targetHeight.toFixed(1)}m
                <input type="range" min={-12} max={32} step={0.5} value={targetHeight} onChange={(e) => setTargetHeight(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                {(["gaussian", "plateau", "sharp"] as BrushFalloff[]).map((f) => (
                  <button key={f} type="button" className={falloff === f ? "filter active" : "filter"} style={{ flex: 1, fontSize: 11 }} onClick={() => setFalloff(f)}>
                    {f === "gaussian" ? "Gaussian" : f === "plateau" ? "Plateau" : "Sharp Peak"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {toolMode === "stamp" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>Terrain Stamp</strong>
              <label style={{ fontSize: 12 }}>
                Diameter: {stampDiameter}m
                <input type="range" min={20} max={Math.min(400, terrainSize)} value={stampDiameter} onChange={(e) => setStampDiameter(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Height Amplitude: {stampAmplitude}m
                <input type="range" min={2} max={36} value={stampAmplitude} onChange={(e) => setStampAmplitude(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Rotation: {stampRotation}°
                <input type="range" min={0} max={360} value={stampRotation} onChange={(e) => setStampRotation(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <p style={{ fontSize: 11, color: "#94a3b8", margin: 0 }}>Click in the left 2D top-down view to stamp the shape; edges are feathered automatically.</p>
            </div>
          )}

          {toolMode === "region" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>Batch Shape Selected Region</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className={regionShape === "rect" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setRegionShape("rect")}>Rectangle</button>
                <button type="button" className={regionShape === "circle" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setRegionShape("circle")}>Circle</button>
              </div>
              <label style={{ fontSize: 12 }}>
                Edge Feather: {regionFeather}m
                <input type="range" min={2} max={48} value={regionFeather} onChange={(e) => setRegionFeather(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>
                FlattenTarget Height: {targetHeight.toFixed(1)}m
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
                        terrainSize,
                        regionSelection.x0,
                        regionSelection.z0,
                        regionSelection.x1,
                        regionSelection.z1,
                        regionShape,
                        op,
                        targetHeight,
                        regionFeather,
                      );
                      setStatusNotice(`Applied region operation: ${op}`);
                      setRenderTick((t) => t + 1);
                    }}
                  >
                    {op === "flatten" ? t("Flatten") : op === "dig-lake" ? t("Carve Lake") : op === "smooth" ? t("Smooth") : t("Restore Baseline")}
                  </button>
                ))}
              </div>
            </div>
          )}

          {toolMode === "spline" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontSize: 13 }}>{t("Road / River Spline Tool")}</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className={splineMode === "road" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setSplineMode("road")}>Flatten Road</button>
                <button type="button" className={splineMode === "river" ? "filter active" : "filter"} style={{ flex: 1 }} onClick={() => setSplineMode("river")}>Carve River Channel</button>
              </div>
              <label style={{ fontSize: 12 }}>
                Width: {splineWidth}m
                <input type="range" min={4} max={48} value={splineWidth} onChange={(e) => setSplineWidth(Number(e.target.value))} style={{ width: "100%" }} />
              </label>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>Selected {splinePoints.length} control points on the 2D map</div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="primary"
                  style={{ flex: 1, fontSize: 11 }}
                  disabled={splinePoints.length < 2}
                  onClick={() => {
                    pushSnapshot();
                    applySplineStroke(heightsRef.current, GRID_RES, terrainSize, splinePoints, splineWidth, splineMode);
                    if (splineMode === "river") {
                      const enrichedPts = splinePoints.map((pt) => ({
                        x: pt.x,
                        y: sampleHeightAtWorld(heightsRef.current, GRID_RES, terrainSize, pt.x, pt.z),
                        z: pt.z,
                      }));
                      const stream: StreamSplineWater = {
                        id: `stream-${Date.now().toString(36)}`,
                        name: `Creek #${waterSystem.streams.length + 1}`,
                        points: enrichedPts,
                        widthMeters: splineWidth,
                        flowSpeed: 1.0,
                        reverseFlow:
                          enrichedPts.length >= 2 && enrichedPts[0].y < enrichedPts[enrichedPts.length - 1].y,
                        shallowColor: "#38bdf8",
                        foamColor: "#f0f9ff",
                      };
                      const foundFalls = detectWaterfallsFromStream(
                        stream,
                        heightsRef.current,
                        GRID_RES,
                        terrainSize,
                        waterSystem.waterfallSlopeThresholdDeg,
                        waterSystem.waterfallMinDropMeters,
                      );
                      setWaterSystem((prev) => ({
                        ...prev,
                        streams: [...prev.streams, stream],
                        waterfalls: [...prev.waterfalls, ...foundFalls],
                      }));
                      setStatusNotice(
                        foundFalls.length > 0
                          ? `Creek generated; automatically detected  ${foundFalls.length}  cliff waterfalls`
                          : "Creek generated (no steep waterfall drops detected along this channel)",
                      );
                    } else {
                      setStatusNotice("Road generated and roadbed flattened");
                    }
                    setSplinePoints([]);
                    setRenderTick((t) => t + 1);
                  }}
                >
                  Generate Spline
                </button>
                <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => setSplinePoints([])}>
                  Clear
                </button>
              </div>
            </div>
          )}

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong style={{ fontSize: 13 }}>Automatic Materials & Sea Level</strong>
            <label style={{ fontSize: 12 }}>
              Slope Threshold (automatic rock coverage): {slopeThresholdDeg}°
              <input type="range" min={15} max={65} value={slopeThresholdDeg} onChange={(e) => setSlopeThresholdDeg(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Sea Level: {seaLevel.toFixed(1)}m
              <input type="range" min={-8} max={12} step={0.5} value={seaLevel} onChange={(e) => setSeaLevel(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
          </div>

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <TerrainPbrLayerPanel simId={simId} />

          <hr style={{ borderColor: "rgba(148,163,184,0.16)", width: "100%" }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>Independent Water Management (Lakes / Streams / Waterfalls)</strong>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              Lakes {waterSystem.lakes.length} · Streams {waterSystem.streams.length} · Waterfalls {waterSystem.waterfalls.length}
            </div>
            <label style={{ fontSize: 11 }}>
              {t("Waterfall Detection Slope Threshold:")} {waterSystem.waterfallSlopeThresholdDeg}°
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
              {t("Minimum Waterfall Drop:")} {waterSystem.waterfallMinDropMeters.toFixed(1)}m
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
                    Delete
                  </button>
                </div>
                <div style={{ fontSize: 10, color: "#94a3b8" }}>
                  Drop {wf.dropHeightMeters}m · Slope {wf.slopeDeg}° · Width {wf.widthMeters}m
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
