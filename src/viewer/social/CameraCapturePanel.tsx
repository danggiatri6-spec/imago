import { t } from "../../i18n";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { RtmpRelayStreamer, type RtmpRelayTelemetry } from "./rtmpRelayClient";
import { ObsWebSocketClient, type ObsTelemetry } from "./obsWebSocketClient";
import { BUILTIN_EXPRESSION_PACKS } from "../avatar/expressionPackLibrary";
import type { SpaceTierId } from "./SpaceAndSafetyPanel";

export type CaptureMode = "photo" | "video" | "stream";

export type BroadcastPlatformId = "douyin" | "xiaohongshu" | "rtmp";
export type BroadcastBackdropId = "world" | "chroma-green" | "chroma-blue";

export interface BroadcastStudioConfig {
  active: boolean;
  platform: BroadcastPlatformId;
  aspect: "9:16" | "16:9";
  showSafeZone: boolean;
  backdrop: BroadcastBackdropId;
  cleanHud: boolean;
  streamEngine: "obs" | "relay";
  obsUrl: string;
  obsPassword: string;
  rtmpUrl: string;
  streamKey: string;
  relayApiBase: string;
  includeMic: boolean;
  fps: 30 | 60;
  bitrateKbps: 2500 | 4500 | 6000;
}

export const DEFAULT_BROADCAST_CONFIG: BroadcastStudioConfig = {
  active: false,
  platform: "douyin",
  aspect: "9:16",
  showSafeZone: true,
  backdrop: "world",
  cleanHud: false,
  streamEngine: "obs",
  obsUrl: "ws://127.0.0.1:4455",
  obsPassword: "",
  rtmpUrl: "",
  streamKey: "",
  relayApiBase: "http://localhost:3001",
  includeMic: true,
  fps: 30,
  bitrateKbps: 4500,
};

export type StudioLightingPresetId = "off" | "soft-beauty" | "natural-fill" | "sunset-rim" | "cyber-neon";

export interface StudioLightingSettings {
  preset: StudioLightingPresetId;
  enabled: boolean;
  keyIntensity: number;
  rimIntensity: number;
  angleDeg: number;
  keyColor: string;
  rimColor: string;
}

export const STUDIO_LIGHTING_PRESETS: Record<
  StudioLightingPresetId,
  { label: string; settings: StudioLightingSettings }
> = {
  off: {
    label: "Off",
    settings: {
      preset: "off",
      enabled: false,
      keyIntensity: 0,
      rimIntensity: 0,
      angleDeg: 35,
      keyColor: "#fff8ee",
      rimColor: "#bae6fd",
    },
  },
  "soft-beauty": {
    label: "✨ Creamy Beauty",
    settings: {
      preset: "soft-beauty",
      enabled: true,
      keyIntensity: 2.2,
      rimIntensity: 1.4,
      angleDeg: 32,
      keyColor: "#fff4eb",
      rimColor: "#fbcfe8",
    },
  },
  "natural-fill": {
    label: "☀️ Natural Fill Light",
    settings: {
      preset: "natural-fill",
      enabled: true,
      keyIntensity: 1.7,
      rimIntensity: 0.9,
      angleDeg: 48,
      keyColor: "#ffffff",
      rimColor: "#dbeafe",
    },
  },
  "sunset-rim": {
    label: "🌅 Sunset Rim Light",
    settings: {
      preset: "sunset-rim",
      enabled: true,
      keyIntensity: 1.3,
      rimIntensity: 2.8,
      angleDeg: 145,
      keyColor: "#ffedd5",
      rimColor: "#fb923c",
    },
  },
  "cyber-neon": {
    label: "💜 Cyber Neon",
    settings: {
      preset: "cyber-neon",
      enabled: true,
      keyIntensity: 2.4,
      rimIntensity: 2.6,
      angleDeg: 65,
      keyColor: "#38bdf8",
      rimColor: "#e879f9",
    },
  },
};

export const DEFAULT_STUDIO_LIGHTING: StudioLightingSettings = STUDIO_LIGHTING_PRESETS.off.settings;

export type PhotoFilterId = "none" | "airy" | "ghibli" | "semi-realistic" | "warm-film" | "cyber" | "mono";

export interface CapturedMediaItem {
  id: string;
  kind: "photo" | "live" | "video";
  title: string;
  createdAt: string;
  spaceLabel: string;
  coordsLabel: string;
  url: string;
  blob: Blob;
  mimeType: string;
  extension: string;
  posterUrl?: string;
  durationSec?: number;
}

export const PHOTO_FILTERS: Array<{ id: PhotoFilterId; label: string; cssFilter: string }> = [
  { id: "none", label: "Original", cssFilter: "none" },
  { id: "airy", label: "Airy Japanese", cssFilter: "brightness(1.12) contrast(0.94) saturate(1.22)" },
  { id: "ghibli", label: "Ghibli", cssFilter: "brightness(1.08) contrast(0.95) saturate(1.32) sepia(0.08) hue-rotate(-4deg)" },
  { id: "semi-realistic", label: "Semi-realistic", cssFilter: "brightness(0.98) contrast(1.18) saturate(0.92)" },
  { id: "warm-film", label: "Warm Film", cssFilter: "sepia(0.36) contrast(1.12) saturate(1.28) brightness(1.04)" },
  { id: "cyber", label: "Cyber Neon", cssFilter: "contrast(1.25) saturate(1.65) hue-rotate(-18deg)" },
  { id: "mono", label: "Black & White Cinema", cssFilter: "grayscale(1) contrast(1.24)" },
];

export function getCaptureFilterCss(filterId: PhotoFilterId): string {
  return PHOTO_FILTERS.find((f) => f.id === filterId)?.cssFilter ?? "none";
}

/**
 * Explicit pixel-level color grading that works 100% identically in EVERY browser
 * (never silently ignored like ctx.filter in some WebGL/Canvas implementations).
 */
function applyPixelFilter(ctx: CanvasRenderingContext2D, width: number, height: number, filterId: PhotoFilterId): void {
  if (filterId === "none") return;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;

    if (filterId === "mono") {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const c = (gray - 128) * 1.24 + 128;
      r = g = b = c;
    } else if (filterId === "airy") {
      // Bright, cool-pastel Japanese anime look
      r = r * 1.07 + 12;
      g = g * 1.09 + 14;
      b = b * 1.14 + 18;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 1.18;
      g = l + (g - l) * 1.18;
      b = l + (b - l) * 1.18;
    } else if (filterId === "ghibli") {
      // Sunlit hand-painted Studio Ghibli cel palette: warm lifted shadows + lush greens/blues
      r = r * 1.05 + 10;
      g = g * 1.09 + 12;
      b = b * 1.03 + 7;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 1.28;
      g = l + (g - l) * 1.3;
      b = l + (b - l) * 1.24;
      r = (r - 128) * 0.96 + 132;
      g = (g - 128) * 0.96 + 132;
      b = (b - 128) * 0.95 + 130;
    } else if (filterId === "semi-realistic") {
      // Grounded semi-realistic PBR grade: crisp micro-contrast + natural desaturated tones + subtle split-tone
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 0.92;
      g = l + (g - l) * 0.92;
      b = l + (b - l) * 0.92;
      r = (r - 128) * 1.18 + 126;
      g = (g - 128) * 1.18 + 126;
      b = (b - 128) * 1.18 + 126;
      if (l < 110) {
        b += 6;
      } else if (l > 165) {
        r += 5;
        g += 2;
      }
    } else if (filterId === "warm-film") {
      // Golden sunset film look
      const sr = r * 0.82 + g * 0.26 + b * 0.08 + 14;
      const sg = r * 0.14 + g * 0.86 + b * 0.06 + 6;
      const sb = r * 0.05 + g * 0.12 + b * 0.72 - 4;
      r = (sr - 128) * 1.1 + 128;
      g = (sg - 128) * 1.08 + 128;
      b = (sb - 128) * 1.05 + 128;
    } else if (filterId === "cyber") {
      // High-contrast magenta/cyan cyberpunk grade
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 1.55 + 16;
      g = l + (g - l) * 1.32 - 6;
      b = l + (b - l) * 1.65 + 24;
      r = (r - 128) * 1.2 + 128;
      g = (g - 128) * 1.16 + 128;
      b = (b - 128) * 1.22 + 128;
    }

    d[i] = Math.max(0, Math.min(255, r));
    d[i + 1] = Math.max(0, Math.min(255, g));
    d[i + 2] = Math.max(0, Math.min(255, b));
  }

  ctx.putImageData(img, 0, 0);
}

const SPACE_LABELS: Record<SpaceTierId, string> = {
  chatroom: "Private Chatroom",
  room: "Room · Private Ocean-view Room",
  town: "Town · Seaside Town Plaza",
  residential: "Residential Area",
  "private-land": "Private Land · Private Island",
  anna: "Anna Private Parcel (512×512㎡)",
  sandbox: "Sandbox (1024×1024㎡)",
};

function pickSupportedVideoMime(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "video/webm", extension: "webm" };
  }
  const candidates = [
    { mimeType: "video/webm;codecs=vp9", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
    { mimeType: "video/mp4", extension: "mp4" },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "video/webm", extension: "webm" };
}

export interface DepthCaptureResult {
  width: number;
  height: number;
  /** Normalized 8-bit linear depth, one byte per pixel. */
  data: Uint8Array;
}

function downloadPhototoolBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function makeDepthPng(depth: DepthCaptureResult): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = depth.width;
  canvas.height = depth.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error(t("Unable to create the depth-map canvas.")));
  const pixels = new Uint8ClampedArray(depth.width * depth.height * 4);
  for (let i = 0; i < depth.data.length; i += 1) {
    const value = depth.data[i];
    const offset = i * 4;
    pixels[offset] = value;
    pixels[offset + 1] = value;
    pixels[offset + 2] = value;
    pixels[offset + 3] = 255;
  }
  ctx.putImageData(new ImageData(pixels, depth.width, depth.height), 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("Depth-map encoding failed."))), "image/png"));
}

function compositeDepthOfField(canvas: HTMLCanvasElement, depth: DepthCaptureResult, focus: number, blur: number) {
  const blurred = document.createElement("canvas");
  blurred.width = canvas.width;
  blurred.height = canvas.height;
  const blurredContext = blurred.getContext("2d");
  const outputContext = canvas.getContext("2d");
  if (!blurredContext || !outputContext) return;
  blurredContext.filter = `blur(${Math.max(0, blur)}px)`;
  blurredContext.drawImage(canvas, 0, 0);
  blurredContext.filter = "none";
  const mask = document.createElement("canvas");
  mask.width = canvas.width;
  mask.height = canvas.height;
  const maskContext = mask.getContext("2d");
  if (!maskContext) return;
  const image = maskContext.createImageData(mask.width, mask.height);
  for (let y = 0; y < mask.height; y += 1) {
    const sy = Math.min(depth.height - 1, Math.floor((y / mask.height) * depth.height));
    for (let x = 0; x < mask.width; x += 1) {
      const sx = Math.min(depth.width - 1, Math.floor((x / mask.width) * depth.width));
      const depthValue = depth.data[sy * depth.width + sx] / 255;
      const alpha = Math.max(0, Math.min(210, Math.abs(depthValue - focus) * 520));
      const offset = (y * mask.width + x) * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
      image.data[offset + 3] = alpha;
    }
  }
  maskContext.putImageData(image, 0, 0);
  blurredContext.globalCompositeOperation = "destination-in";
  blurredContext.drawImage(mask, 0, 0);
  outputContext.drawImage(blurred, 0, 0);
}

export interface CameraCapturePanelProps {
  onCaptureDepthMap?: () => Promise<DepthCaptureResult>;
  onCapturePanorama?: (faceSize: number) => Promise<Blob>;
  onCaptureHighResolution?: (width: number, height: number) => Promise<Blob>;
  open: boolean;
  isMobileLayout?: boolean;
  onClose: () => void;
  canvasContainerRef: RefObject<HTMLDivElement | null>;
  spaceTier: SpaceTierId;
  activeFilterId: PhotoFilterId;
  onChangeFilterId: (next: PhotoFilterId) => void;
  studioLighting?: StudioLightingSettings;
  onChangeStudioLighting?: (next: StudioLightingSettings) => void;
  getAvatarCoords: () => { x: number; y: number; z: number };
  onStatusNotice: (message: string) => void;
  onRecordingStateChange?: (recording: { active: boolean; mode: "live" | "video"; seconds: number }) => void;
  onCountdownChange?: (count: number | null) => void;
  onShutterFlash?: () => void;
  onTriggerExpressionPack?: (packId: string | null) => void;
  broadcastConfig?: BroadcastStudioConfig;
  onChangeBroadcastConfig?: (next: BroadcastStudioConfig) => void;
  onApplyAnchorFrontCamera?: () => void;
  cameraMode?: "follow" | "mouselook" | "alt-zoom" | "scripted" | "flycam";
  followPreset?: "rear" | "front" | "side" | "free";
  onChangeCameraAngle?: (mode: "follow" | "mouselook", preset?: "rear" | "front" | "side" | "free") => void;
  onChangeCaptureMode?: (mode: CaptureMode) => void;
}

export function CameraCapturePanel({
  open,
  isMobileLayout = false,
  onClose,
  canvasContainerRef,
  spaceTier,
  activeFilterId,
  onChangeFilterId,
  studioLighting = DEFAULT_STUDIO_LIGHTING,
  onChangeStudioLighting,
  getAvatarCoords,
  onStatusNotice,
  onRecordingStateChange,
  onCountdownChange,
  onShutterFlash,
  onTriggerExpressionPack,
  broadcastConfig = DEFAULT_BROADCAST_CONFIG,
  onChangeBroadcastConfig,
  onApplyAnchorFrontCamera,
  cameraMode = "follow",
  followPreset = "rear",
  onChangeCameraAngle,
  onChangeCaptureMode,
  onCaptureDepthMap,
  onCapturePanorama,
  onCaptureHighResolution,
}: CameraCapturePanelProps) {
  const [mode, setMode] = useState<CaptureMode>("photo");
  const [depthOfFieldEnabled, setDepthOfFieldEnabled] = useState(false);
  const [focusDistance, setFocusDistance] = useState(0.5);
  const [focusLocked, setFocusLocked] = useState(false);
  const [blurAmount, setBlurAmount] = useState(12);
  const [snapshotResolution, setSnapshotResolution] = useState<"native" | "2k" | "4k">("native");
  const [panoramaFaceSize, setPanoramaFaceSize] = useState(1024);
  const [depthBusy, setDepthBusy] = useState(false);
  const [mobileToolTray, setMobileToolTray] = useState<"filter" | "light" | "expr" | "settings" | null>(null);
  const [lightExpertOpen, setLightExpertOpen] = useState(false);
  const [savePreview, setSavePreview] = useState<{ item: CapturedMediaItem; dataUrl: string } | null>(null);
  const selectMode = useCallback(
    (next: CaptureMode) => {
      setMode(next);
      onChangeCaptureMode?.(next);
    },
    [onChangeCaptureMode],
  );
  const [includeWatermark, setIncludeWatermark] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMode, setRecordingMode] = useState<"live" | "video">("video");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [gallery, setGallery] = useState<CapturedMediaItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [liveElapsedSec, setLiveElapsedSec] = useState(0);
  const [relayTelemetry, setRelayTelemetry] = useState<RtmpRelayTelemetry>({
    state: "idle",
    sessionId: null,
    kbSent: 0,
    chunksSent: 0,
    message: "",
  });
  const [obsTelemetry, setObsTelemetry] = useState<ObsTelemetry>({
    state: "idle",
    kbSent: 0,
    durationMs: 0,
    message: "",
  });
  const relayStreamerRef = useRef<RtmpRelayStreamer | null>(null);
  const obsClientRef = useRef<ObsWebSocketClient | null>(null);

  useEffect(() => {
    if (!broadcastConfig.active) {
      setLiveElapsedSec(0);
      if (relayStreamerRef.current) {
        relayStreamerRef.current.stop();
        relayStreamerRef.current = null;
      }
      if (obsClientRef.current) {
        void obsClientRef.current.stopStream();
      }
      setRelayTelemetry({ state: "idle", sessionId: null, kbSent: 0, chunksSent: 0, message: "" });
      return;
    }
    const timer = window.setInterval(() => {
      setLiveElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [broadcastConfig.active]);

  const formatDuration = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  };

  const buildObsBrowserSourceUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("broadcast", "1");
    url.searchParams.set("aspect", broadcastConfig.aspect);
    url.searchParams.set("backdrop", broadcastConfig.backdrop);
    return url.toString();
  };

  const getPlatformLabel = () =>
    broadcastConfig.platform === "douyin"
      ? t("Douyin")
      : broadcastConfig.platform === "xiaohongshu"
        ? t("Xiaohongshu")
        : t("Custom RTMP");

  const syncObsSceneAndSettings = async (): Promise<ObsWebSocketClient | null> => {
    setObsTelemetry({
      state: "connecting",
      kbSent: 0,
      durationMs: 0,
      message: `${t("Connecting to local OBS")} (${broadcastConfig.obsUrl || "ws://127.0.0.1:4455"})…`,
    });
    const client = obsClientRef.current ?? new ObsWebSocketClient();
    obsClientRef.current = client;
    try {
      if (!client.isOpen) {
        await client.connect(broadcastConfig.obsUrl, broadcastConfig.obsPassword);
      }
      await client.configureWorldBroadcast({
        obsUrl: broadcastConfig.obsUrl,
        obsPassword: broadcastConfig.obsPassword,
        browserSourceUrl: buildObsBrowserSourceUrl(),
        aspect: broadcastConfig.aspect,
        fps: broadcastConfig.fps,
        rtmpUrl: broadcastConfig.rtmpUrl,
        streamKey: broadcastConfig.streamKey,
        platform: broadcastConfig.platform,
      });
      const msg = broadcastConfig.rtmpUrl.trim()
        ? `${t("🟢 Connected to local OBS. Synced WORLD 3D broadcast scene")} (${broadcastConfig.aspect}) ${t("and streaming destination")} ${getPlatformLabel()}`
        : `${t("🟢 Connected to local OBS. Synced WORLD 3D broadcast scene")} (${broadcastConfig.aspect}). ${t("Enter an RTMP destination to start streaming.")}`;
      setObsTelemetry({ state: "connected", kbSent: 0, durationMs: 0, message: msg });
      onStatusNotice(msg);
      return client;
    } catch (err) {
      const reason = err instanceof Error ? err.message : t("Unable to connect to local OBS");
      const msg = `⚠️ ${reason} (${t("Enable the service in OBS Tools → WebSocket Server Settings. For HTTPS previews, open the app in a local browser.")})`;
      setObsTelemetry({ state: "error", kbSent: 0, durationMs: 0, message: msg });
      onStatusNotice(msg);
      return null;
    }
  };

  const toggleLiveBroadcast = async () => {
    if (!onChangeBroadcastConfig) return;
    if (broadcastConfig.active) {
      if (relayStreamerRef.current) {
        relayStreamerRef.current.stop();
        relayStreamerRef.current = null;
      }
      if (obsClientRef.current) {
        await obsClientRef.current.stopStream();
        obsClientRef.current.disconnect();
        obsClientRef.current = null;
      }
      setRelayTelemetry({ state: "idle", sessionId: null, kbSent: 0, chunksSent: 0, message: "" });
      setObsTelemetry({ state: "idle", kbSent: 0, durationMs: 0, message: "" });
      onChangeBroadcastConfig({ ...broadcastConfig, active: false, cleanHud: false });
      onStatusNotice(t("■ Live stream ended"));
      return;
    }

    if (broadcastConfig.streamEngine === "obs") {
      const client = await syncObsSceneAndSettings();
      if (!client) return;
      try {
        await client.startStream();
        const label = getPlatformLabel();
        const msg = `${t("🟢 Local OBS is now streaming to")} ${label} (${broadcastConfig.aspect} · ${broadcastConfig.fps}fps)`;
        setObsTelemetry({ state: "streaming", kbSent: 0, durationMs: 0, message: msg });
        client.startStatusPolling(label, (t) => setObsTelemetry(t));
        onChangeBroadcastConfig({ ...broadcastConfig, active: true });
        onStatusNotice(msg);
      } catch (err) {
        const reason = err instanceof Error ? err.message : t("OBS stream failed to start");
        const msg = `⚠️ ${reason}`;
        setObsTelemetry({ state: "error", kbSent: 0, durationMs: 0, message: msg });
        onStatusNotice(msg);
      }
      return;
    }

    onChangeBroadcastConfig({ ...broadcastConfig, active: true });
    const streamer = new RtmpRelayStreamer();
    relayStreamerRef.current = streamer;
    const result = await streamer.start({
      relayApiBase: broadcastConfig.relayApiBase || "http://localhost:3001",
      rtmpUrl: broadcastConfig.rtmpUrl,
      streamKey: broadcastConfig.streamKey,
      platform: broadcastConfig.platform,
      aspect: broadcastConfig.aspect,
      fps: broadcastConfig.fps,
      bitrateKbps: broadcastConfig.bitrateKbps,
      includeMic: broadcastConfig.includeMic,
      getSourceCanvas: () => canvasContainerRef.current?.querySelector("canvas") ?? null,
      onTelemetry: (t) => setRelayTelemetry(t),
    });
    onStatusNotice(result.message);
  };

  const copyObsSourceUrl = async () => {
    const urlStr = buildObsBrowserSourceUrl();
    try {
      await navigator.clipboard?.writeText(urlStr);
      onStatusNotice(t("🔗 Copied OBS / Douyin browser source URL (HUD auto-hidden)"));
    } catch {
      onStatusNotice(`${t("Browser source URL:")} ${urlStr}`);
    }
  };

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recIntervalRef = useRef<number | null>(null);
  const liveTimeoutRef = useRef<number | null>(null);
  const rafFrameRef = useRef<number | null>(null);
  const filterRef = useRef<PhotoFilterId>(activeFilterId);
  filterRef.current = activeFilterId;
  const watermarkRef = useRef<boolean>(includeWatermark);
  watermarkRef.current = includeWatermark;
  const galleryRef = useRef<CapturedMediaItem[]>([]);
  galleryRef.current = gallery;

  useEffect(() => {
    return () => {
      if (recIntervalRef.current) window.clearInterval(recIntervalRef.current);
      if (liveTimeoutRef.current) window.clearTimeout(liveTimeoutRef.current);
      if (rafFrameRef.current) window.cancelAnimationFrame(rafFrameRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      if (relayStreamerRef.current) {
        relayStreamerRef.current.stop();
        relayStreamerRef.current = null;
      }
      if (obsClientRef.current) {
        obsClientRef.current.disconnect();
        obsClientRef.current = null;
      }
      for (const item of galleryRef.current) {
        URL.revokeObjectURL(item.url);
        if (item.posterUrl) URL.revokeObjectURL(item.posterUrl);
      }
    };
  }, []);

  const getWebglCanvas = useCallback((): HTMLCanvasElement | null => {
    return canvasContainerRef.current?.querySelector("canvas") ?? null;
  }, [canvasContainerRef]);

  const drawFilteredFrame = useCallback(
    (
      srcCanvas: HTMLCanvasElement,
      dstCtx: CanvasRenderingContext2D,
      width: number,
      height: number,
      filterId: PhotoFilterId,
      withWatermark: boolean,
    ) => {
      dstCtx.drawImage(srcCanvas, 0, 0, width, height);
      applyPixelFilter(dstCtx, width, height, filterId);

      if (withWatermark) {
        const coords = getAvatarCoords();
        const label = `WORLD · ${t(SPACE_LABELS[spaceTier])} · (${coords.x.toFixed(1)}, ${coords.z.toFixed(1)})`;
        const pad = Math.max(10, Math.round(width * 0.014));
        const fontSize = Math.max(12, Math.round(width * 0.014));
        dstCtx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
        const textWidth = dstCtx.measureText(label).width;
        const boxW = textWidth + pad * 1.6;
        const boxH = fontSize + pad * 1.1;
        const bx = width - boxW - pad;
        const by = height - boxH - pad;

        dstCtx.fillStyle = "rgba(9, 13, 18, 0.72)";
        dstCtx.fillRect(bx, by, boxW, boxH);
        dstCtx.strokeStyle = "rgba(184, 243, 107, 0.78)";
        dstCtx.lineWidth = 1.5;
        dstCtx.strokeRect(bx, by, boxW, boxH);
        dstCtx.fillStyle = "#f1f5f9";
        dstCtx.fillText(label, bx + pad * 0.8, by + fontSize + pad * 0.36);
      }
    },
    [getAvatarCoords, spaceTier],
  );

  const renderSnapshotBlob = useCallback(
    async (canvas: HTMLCanvasElement): Promise<{ blob: Blob; url: string; dataUrl: string }> => {
      const offscreen = document.createElement("canvas");
      offscreen.width = canvas.width || 1280;
      offscreen.height = canvas.height || 720;
      const ctx = offscreen.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2D canvas context unavailable");
      drawFilteredFrame(canvas, ctx, offscreen.width, offscreen.height, filterRef.current, watermarkRef.current);
      if (depthOfFieldEnabled && onCaptureDepthMap) {
        const depth = await onCaptureDepthMap();
        compositeDepthOfField(offscreen, depth, focusDistance, blurAmount);
      }
      const dataUrl = offscreen.toDataURL("image/png");
      const blob = await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob((b) => (b ? resolve(b) : reject(new Error("Failed to encode PNG"))), "image/png");
      });
      return { blob, url: URL.createObjectURL(blob), dataUrl };
    },
    [drawFilteredFrame, depthOfFieldEnabled, onCaptureDepthMap, focusDistance, blurAmount],
  );

  const executePhotoCapture = useCallback(async () => {
    const canvas = getWebglCanvas();
    if (!canvas) {
      onStatusNotice(t("No 3D image detected. Please try again shortly."));
      return;
    }
    try {
      onShutterFlash?.();
      const { blob, url, dataUrl } = await renderSnapshotBlob(canvas);
      const coords = getAvatarCoords();
      const filterLabel = t(PHOTO_FILTERS.find((f) => f.id === filterRef.current)?.label ?? "Original");
      const item: CapturedMediaItem = {
        id: `cap-photo-${Date.now().toString(36)}`,
        kind: "photo",
        title: `${t("WORLD Photo")} (${filterLabel}) · ${t(SPACE_LABELS[spaceTier])}`,
        createdAt: new Date().toLocaleTimeString(),
        spaceLabel: t(SPACE_LABELS[spaceTier]),
        coordsLabel: `(${coords.x.toFixed(1)}, ${coords.z.toFixed(1)})`,
        url,
        blob,
        mimeType: "image/png",
        extension: "png",
      };
      setGallery((prev) => [item, ...prev]);
      setSelectedId(item.id);
      setSavePreview({ item, dataUrl });
      onStatusNotice(`${t("📷 Photo captured (filter:")} ${filterLabel})!`);
    } catch {
      onStatusNotice(t("Photo capture failed. Please try again."));
    }
  }, [getAvatarCoords, getWebglCanvas, isMobileLayout, onShutterFlash, onStatusNotice, renderSnapshotBlob, spaceTier]);

  const exportDepthMap = useCallback(async () => {
    if (!onCaptureDepthMap) {
      onStatusNotice(t("This scene does not provide a depth-rendering interface."));
      return;
    }
    setDepthBusy(true);
    try {
      const depth = await onCaptureDepthMap();
      const blob = await makeDepthPng(depth);
      downloadPhototoolBlob(blob, `imago-depth-${Date.now()}.png`);
      onStatusNotice(t("Depth-channel PNG exported."));
    } catch (error) {
      onStatusNotice(error instanceof Error ? error.message : t("Depth map export failed."));
    } finally {
      setDepthBusy(false);
    }
  }, [onCaptureDepthMap, onStatusNotice]);

  const lockCenterFocus = useCallback(async () => {
    if (!onCaptureDepthMap) return;
    setDepthBusy(true);
    try {
      const depth = await onCaptureDepthMap();
      const center = depth.data[Math.floor(depth.height / 2) * depth.width + Math.floor(depth.width / 2)] ?? 128;
      setFocusDistance(center / 255);
      setFocusLocked(true);
      setDepthOfFieldEnabled(true);
      onStatusNotice(t("Center focus locked."));
    } catch (error) {
      onStatusNotice(error instanceof Error ? error.message : t("Failed to lock focus."));
    } finally {
      setDepthBusy(false);
    }
  }, [onCaptureDepthMap, onStatusNotice]);

  useEffect(() => {
    const onPhototoolsShortcut = (event: KeyboardEvent) => {
      if (!open || mode !== "photo") return;
      if (!event.altKey || !event.shiftKey || event.code !== "KeyX") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT") return;
      event.preventDefault();
      if (depthOfFieldEnabled) {
        setDepthOfFieldEnabled(false);
        setFocusLocked(false);
      } else {
        void lockCenterFocus();
      }
    };
    window.addEventListener("keydown", onPhototoolsShortcut);
    return () => window.removeEventListener("keydown", onPhototoolsShortcut);
  }, [depthOfFieldEnabled, lockCenterFocus, open, mode]);

  const exportPanorama = useCallback(async () => {
    if (!onCapturePanorama) {
      onStatusNotice(t("This scene does not provide a panorama-rendering interface."));
      return;
    }
    setDepthBusy(true);
    try {
      const blob = await onCapturePanorama(panoramaFaceSize);
      downloadPhototoolBlob(blob, `imago-panorama-360-${Date.now()}.jpg`);
      onStatusNotice(t("Exported 360° equirectangular panorama."));
    } catch (error) {
      onStatusNotice(error instanceof Error ? error.message : t("Panorama export failed."));
    } finally {
      setDepthBusy(false);
    }
  }, [onCapturePanorama, onStatusNotice, panoramaFaceSize]);

  const exportHighResolution = useCallback(async () => {
    if (!onCaptureHighResolution) {
      onStatusNotice(t("This scene does not provide high-resolution rendering."));
      return;
    }
    const canvas = getWebglCanvas();
    if (!canvas) return;
    const aspect = (canvas.width || 16) / Math.max(1, canvas.height || 9);
    const width = snapshotResolution === "4k" ? 3840 : 2560;
    const height = Math.max(1, Math.round(width / aspect));
    setDepthBusy(true);
    try {
      const rawBlob = await onCaptureHighResolution(width, height);
      const bitmap = await createImageBitmap(rawBlob);
      const sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = width;
      sourceCanvas.height = height;
      const sourceContext = sourceCanvas.getContext("2d");
      const outputCanvas = document.createElement("canvas");
      outputCanvas.width = width;
      outputCanvas.height = height;
      const outputContext = outputCanvas.getContext("2d", { willReadFrequently: true });
      if (!sourceContext || !outputContext) throw new Error(t("Unable to create the high-resolution photo canvas."));
      sourceContext.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      drawFilteredFrame(sourceCanvas, outputContext, width, height, filterRef.current, watermarkRef.current);
      if (depthOfFieldEnabled && onCaptureDepthMap) {
        const depth = await onCaptureDepthMap();
        compositeDepthOfField(outputCanvas, depth, focusDistance, blurAmount);
      }
      const blob = await new Promise<Blob>((resolve, reject) => outputCanvas.toBlob((value) => value ? resolve(value) : reject(new Error(t("High-resolution photo encoding failed."))), "image/png"));
      downloadPhototoolBlob(blob, `imago-snapshot-${width}x${height}-${Date.now()}.png`);
      onStatusNotice(`${t("Exported high-resolution snapshot:")} ${width}×${height}`);
    } catch (error) {
      onStatusNotice(error instanceof Error ? error.message : t("High-resolution snapshot export failed."));
    } finally {
      setDepthBusy(false);
    }
  }, [getWebglCanvas, onCaptureHighResolution, onCaptureDepthMap, onStatusNotice, snapshotResolution, drawFilteredFrame, depthOfFieldEnabled, focusDistance, blurAmount]);

  const stopRecording = useCallback(() => {
    if (recIntervalRef.current) {
      window.clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
    if (liveTimeoutRef.current) {
      window.clearTimeout(liveTimeoutRef.current);
      liveTimeoutRef.current = null;
    }
    if (rafFrameRef.current) {
      window.cancelAnimationFrame(rafFrameRef.current);
      rafFrameRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setIsRecording(false);
    onRecordingStateChange?.({ active: false, mode: recordingMode, seconds: 0 });
  }, [onRecordingStateChange, recordingMode]);

  const startCanvasRecording = useCallback(
    async (kind: "live" | "video") => {
      const webglCanvas = getWebglCanvas();
      if (!webglCanvas || typeof MediaRecorder === "undefined") {
        onStatusNotice(t("This browser does not support video recording. Switched to filtered high-resolution photo capture."));
        void executePhotoCapture();
        return;
      }

      try {
        let posterUrl: string | undefined;
        if (kind === "live") {
          onShutterFlash?.();
          const snap = await renderSnapshotBlob(webglCanvas);
          posterUrl = snap.url;
        }

        // Composite every frame through an offscreen 2D canvas so pixel filters & watermark are 100% baked into Live/Video!
        const recCanvas = document.createElement("canvas");
        const scale = Math.min(1, 960 / Math.max(webglCanvas.width || 960, 1));
        recCanvas.width = Math.max(320, Math.round((webglCanvas.width || 960) * scale));
        recCanvas.height = Math.max(180, Math.round((webglCanvas.height || 540) * scale));
        const recCtx = recCanvas.getContext("2d", { willReadFrequently: true });
        if (!recCtx || typeof recCanvas.captureStream !== "function") {
          throw new Error("Compositor stream unavailable");
        }

        const pumpFrame = () => {
          drawFilteredFrame(
            webglCanvas,
            recCtx,
            recCanvas.width,
            recCanvas.height,
            filterRef.current,
            watermarkRef.current,
          );
          rafFrameRef.current = window.requestAnimationFrame(pumpFrame);
        };
        pumpFrame();

        const stream = recCanvas.captureStream(30);
        const { mimeType, extension } = pickSupportedVideoMime();
        const recorder = new MediaRecorder(stream, { mimeType });
        recordedChunksRef.current = [];
        recorderRef.current = recorder;

        const startedAt = Date.now();
        setRecordingMode(kind);
        setRecordingSeconds(0);
        setIsRecording(true);
        onRecordingStateChange?.({ active: true, mode: kind, seconds: 0 });

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            recordedChunksRef.current.push(e.data);
          }
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(recordedChunksRef.current, { type: mimeType });
          const url = URL.createObjectURL(blob);
          const durationSec = Math.max(1, Number(((Date.now() - startedAt) / 1000).toFixed(1)));
          const coords = getAvatarCoords();
          const filterLabel = t(PHOTO_FILTERS.find((f) => f.id === filterRef.current)?.label ?? "Original");
          const item: CapturedMediaItem = {
            id: `cap-${kind}-${Date.now().toString(36)}`,
            kind,
            title:
              kind === "live"
                ? `WORLD Live (${filterLabel}) · ${t(SPACE_LABELS[spaceTier])}`
                : `WORLD Video (${filterLabel}) · ${t(SPACE_LABELS[spaceTier])}`,
            createdAt: new Date().toLocaleTimeString(),
            spaceLabel: t(SPACE_LABELS[spaceTier]),
            coordsLabel: `(${coords.x.toFixed(1)}, ${coords.z.toFixed(1)})`,
            url,
            blob,
            mimeType,
            extension,
            posterUrl,
            durationSec,
          };
          setGallery((prev) => [item, ...prev]);
          setSelectedId(item.id);
          setSavePreview({ item, dataUrl: url });
          onStatusNotice(
            kind === "live"
              ? `${t("✨ 3-second Live photo created (filter:")} ${filterLabel})!`
              : `${t("🎬 Video recording complete")} (${durationSec}s · ${t("filter:")} ${filterLabel})!`,
          );
        };

        recorder.start(200);
        recIntervalRef.current = window.setInterval(() => {
          const sec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
          setRecordingSeconds(sec);
          onRecordingStateChange?.({ active: true, mode: kind, seconds: sec });
        }, 250);

        if (kind === "live") {
          liveTimeoutRef.current = window.setTimeout(() => {
            stopRecording();
          }, 3000);
        }
      } catch {
        setIsRecording(false);
        onRecordingStateChange?.({ active: false, mode: kind, seconds: 0 });
        onStatusNotice(t("Recording failed to start. Check that your browser allows screen capture."));
      }
    },
    [
      drawFilteredFrame,
      executePhotoCapture,
      getAvatarCoords,
      getWebglCanvas,
      onRecordingStateChange,
      onShutterFlash,
      onStatusNotice,
      renderSnapshotBlob,
      spaceTier,
      stopRecording,
    ],
  );

  const triggerPhoto = useCallback(() => {
    if (!timerEnabled) {
      void startCanvasRecording("live");
      return;
    }
    let remaining = 3;
    onCountdownChange?.(remaining);
    const id = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        onCountdownChange?.(remaining);
      } else {
        window.clearInterval(id);
        onCountdownChange?.(null);
        void startCanvasRecording("live");
      }
    }, 1000);
  }, [onCountdownChange, startCanvasRecording, timerEnabled]);

  const handleDownload = useCallback(
    async (item: CapturedMediaItem, _dataUrlOverride?: string) => {
      const filename = `${item.id}.${item.extension}`;

      // 1. Mobile OS native Save-to-Album via Web Share API Level 2 (Files)
      if (isMobileLayout) {
        try {
          const file = new File([item.blob], filename, { type: item.mimeType });
          if (
            typeof navigator !== "undefined" &&
            typeof navigator.share === "function" &&
            (!navigator.canShare || navigator.canShare({ files: [file] }))
          ) {
            await navigator.share({ title: item.title, files: [file] });
            onStatusNotice(t("✅ Choose Save Image / Add to Photos in the system dialog."));
            return;
          }
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") return;
        }
      }

      // 2. Standard browser Blob download (<a download> works in Chrome/Safari/Edge, unlike large data: URIs)
      const a = document.createElement("a");
      a.href = item.url;
      a.download = filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1500);

      if (isMobileLayout) {
        onStatusNotice(t("⬇️ Download requested. If the preview window blocks it, open the app in your system browser."));
      } else {
        onStatusNotice(`${t("⬇️ Download started:")} ${filename}`);
      }
    },
    [isMobileLayout, onStatusNotice],
  );

  const handleOneClickShare = useCallback(
    async (item: CapturedMediaItem) => {
      const shareUrl = `${window.location.origin}${window.location.pathname}#/worlds/demo-creator-plaza?space=${spaceTier}`;
      const shareText = `${t("I captured")} ${item.kind === "photo" ? t("a photo") : item.kind === "live" ? t("a Live photo") : t("a 3D video")} ${t("in WORLD")} “${t(item.spaceLabel)}” ${t("at coordinates")} ${item.coordsLabel}. ${t("Come explore!")} ${shareUrl}`;

      try {
        const file = new File([item.blob], `${item.id}.${item.extension}`, { type: item.mimeType });
        if (
          typeof navigator !== "undefined" &&
          typeof navigator.share === "function" &&
          (!navigator.canShare || navigator.canShare({ files: [file] }))
        ) {
          await navigator.share({ title: item.title, text: shareText, files: [file] });
          setShareFeedback(t("Opened the system share panel."));
          onStatusNotice(t("🔗 Shared the capture using the system share panel."));
          return;
        }
      } catch {
        // Fallback smoothly below
      }

      let copiedNote = "";
      try {
        if (item.kind === "photo" && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": item.blob })]);
          copiedNote = t("Filtered original copied to clipboard. Paste it to share!");
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareText);
          copiedNote = t("Copied the share text and teleport link; the capture was also saved.");
          handleDownload(item);
        }
      } catch {
        handleDownload(item);
        copiedNote = t("Downloaded the filtered capture. You can send it directly to friends.");
      }

      const finalMsg = copiedNote || t("Share file prepared and download started.");
      setShareFeedback(finalMsg);
      onStatusNotice(`🔗 ${finalMsg}`);
    },
    [handleDownload, onStatusNotice, spaceTier],
  );

  const handleDeleteItem = useCallback((item: CapturedMediaItem) => {
    URL.revokeObjectURL(item.url);
    if (item.posterUrl) URL.revokeObjectURL(item.posterUrl);
    setGallery((prev) => prev.filter((x) => x.id !== item.id));
    setSelectedId((prev) => (prev === item.id ? null : prev));
  }, []);

  if (!open) return null;

  const activeItem = gallery.find((g) => g.id === selectedId) ?? gallery[0] ?? null;

  const previewModal = savePreview ? (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        background: "rgba(9, 13, 18, 0.88)",
        backdropFilter: "blur(12px)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        padding: 20,
        pointerEvents: "auto",
        touchAction: "auto",
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {savePreview.item.kind === "photo" ? (
        <img
          src={savePreview.dataUrl}
          alt={savePreview.item.title}
          style={{
            maxWidth: "88vw",
            maxHeight: "66vh",
            borderRadius: 14,
            border: "1px solid rgba(255,255,255,0.2)",
            touchAction: "auto",
            userSelect: "auto",
            WebkitTouchCallout: "default",
          }}
        />
      ) : (
        <video
          src={savePreview.dataUrl}
          poster={savePreview.item.posterUrl}
          controls
          autoPlay
          loop
          playsInline
          style={{ maxWidth: "88vw", maxHeight: "66vh", borderRadius: 14, border: "1px solid rgba(255,255,255,0.2)" }}
        />
      )}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
        <button
          type="button"
          className="dy-cam-tray-chip active"
          onClick={() => void handleDownload(savePreview.item, savePreview.dataUrl)}
        >
          {t("💾 Save")}
        </button>
        <button
          type="button"
          className="dy-cam-tray-chip"
          onClick={() => setSavePreview(null)}
        >
          {t("↩️ Back")}
        </button>
      </div>
    </div>
  ) : null;

  if (isMobileLayout) {
    const toggleTray = (id: "filter" | "light" | "expr" | "settings") =>
      setMobileToolTray((prev) => (prev === id ? null : id));

    const handleMobileShutter = () => {
      if (mode === "photo") {
        if (!isRecording) triggerPhoto();
      } else if (mode === "video") {
        if (isRecording) stopRecording();
        else void startCanvasRecording("video");
      } else if (mode === "stream") {
        void toggleLiveBroadcast();
      }
    };

    const isActiveLiveOrRec = isRecording || (mode === "stream" && broadcastConfig.active);

    return (
      <div className="dy-cam-overlay" aria-label="Douyin-style mobile camera panel">
        {/* Top-Right Exit Capture Button */}
        <div className="dy-cam-top-right" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
          <button type="button" className="dy-cam-exit-pill" onClick={onClose} aria-label="Exit Camera">
            {t("× Exit")}
          </button>
        </div>

        {/* Right Vertical Translucent Effect & Settings Rail */}
        <div className="dy-cam-right-rail" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} aria-label="Capture Effects & Settings">
          <button
            type="button"
            className={mobileToolTray === "filter" ? "dy-cam-rail-btn active" : "dy-cam-rail-btn"}
            onClick={() => toggleTray("filter")}
          >
            <span>🎨</span>
            <small>Filters</small>
          </button>
          <button
            type="button"
            className={mobileToolTray === "light" ? "dy-cam-rail-btn active" : "dy-cam-rail-btn"}
            onClick={() => toggleTray("light")}
          >
            <span>💡</span>
            <small>Fill Light</small>
          </button>
          <button
            type="button"
            className={mobileToolTray === "expr" ? "dy-cam-rail-btn active" : "dy-cam-rail-btn"}
            onClick={() => toggleTray("expr")}
          >
            <span>🎭</span>
            <small>Expressions</small>
          </button>
          <button
            type="button"
            className={mobileToolTray === "settings" ? "dy-cam-rail-btn active" : "dy-cam-rail-btn"}
            onClick={() => toggleTray("settings")}
          >
            <span>⚙️</span>
            <small>Settings</small>
          </button>
        </div>

        {/* Translucent Option Tray Directly Above Shutter */}
        {mobileToolTray && (
          <div className="dy-cam-tray" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} role="region" aria-label="Current Effect Options">
            {mobileToolTray === "filter" && (
              <div className="dy-cam-tray-row">
                {PHOTO_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={activeFilterId === f.id ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                    onClick={() => onChangeFilterId(f.id)}
                  >
                    {t(f.label)}
                  </button>
                ))}
              </div>
            )}

            {mobileToolTray === "light" && onChangeStudioLighting && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="dy-cam-tray-row">
                  {(Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      className={!lightExpertOpen && studioLighting.preset === pid ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                      onClick={() => {
                        setLightExpertOpen(false);
                        onChangeStudioLighting({ ...STUDIO_LIGHTING_PRESETS[pid].settings });
                      }}
                    >
                      {t(STUDIO_LIGHTING_PRESETS[pid].label)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={lightExpertOpen ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                    onClick={() => {
                      setLightExpertOpen((v) => !v);
                      if (!studioLighting.enabled) {
                        onChangeStudioLighting({ ...studioLighting, enabled: true });
                      }
                    }}
                  >
                    🎛️ Expert Mode
                  </button>
                </div>
                {lightExpertOpen && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "6px 10px",
                      paddingTop: 6,
                      borderTop: "1px solid rgba(255,255,255,0.12)",
                      fontSize: 11,
                      color: "#f1f5f9",
                    }}
                  >
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span>Key Light Intensity: {studioLighting.keyIntensity.toFixed(1)}</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.1}
                        value={studioLighting.keyIntensity}
                        onChange={(e) =>
                          onChangeStudioLighting({
                            ...studioLighting,
                            enabled: true,
                            keyIntensity: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span>Rim Light: {studioLighting.rimIntensity.toFixed(1)}</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.1}
                        value={studioLighting.rimIntensity}
                        onChange={(e) =>
                          onChangeStudioLighting({
                            ...studioLighting,
                            enabled: true,
                            rimIntensity: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span>Lighting Angle: {Math.round(studioLighting.angleDeg)}°</span>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={5}
                        value={studioLighting.angleDeg}
                        onChange={(e) =>
                          onChangeStudioLighting({
                            ...studioLighting,
                            enabled: true,
                            angleDeg: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span>Key Color</span>
                        <input
                          type="color"
                          value={studioLighting.keyColor}
                          onChange={(e) =>
                            onChangeStudioLighting({ ...studioLighting, enabled: true, keyColor: e.target.value })
                          }
                          style={{ width: 26, height: 22, padding: 0, border: "none", background: "transparent" }}
                        />
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span>Rim Color</span>
                        <input
                          type="color"
                          value={studioLighting.rimColor}
                          onChange={(e) =>
                            onChangeStudioLighting({ ...studioLighting, enabled: true, rimColor: e.target.value })
                          }
                          style={{ width: 26, height: 22, padding: 0, border: "none", background: "transparent" }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {mobileToolTray === "expr" && onTriggerExpressionPack && (
              <div className="dy-cam-tray-row">
                <button
                  type="button"
                  className="dy-cam-tray-chip"
                  onClick={() => onTriggerExpressionPack(null)}
                >
                  🔄 Reset to Idle
                </button>
                {BUILTIN_EXPRESSION_PACKS.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className="dy-cam-tray-chip"
                    onClick={() => onTriggerExpressionPack(pack.id)}
                  >
                    {pack.emoji} {pack.name}
                  </button>
                ))}
              </div>
            )}

            {mobileToolTray === "settings" && (
              <div className="dy-cam-tray-row">
                <button
                  type="button"
                  className={timerEnabled ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                  onClick={() => setTimerEnabled((v) => !v)}
                >
                  ⏱️ 3s Timer {timerEnabled ? "On" : "Off"}
                </button>
                <button
                  type="button"
                  className={includeWatermark ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                  onClick={() => setIncludeWatermark((v) => !v)}
                >
                  🏷️ Watermark {includeWatermark ? "On" : "Off"}
                </button>
                {onChangeBroadcastConfig && (
                  <>
                    <button
                      type="button"
                      className={broadcastConfig.aspect === "9:16" ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                      onClick={() =>
                        onChangeBroadcastConfig({
                          ...broadcastConfig,
                          aspect: broadcastConfig.aspect === "9:16" ? "16:9" : "9:16",
                        })
                      }
                    >
                      📐 {broadcastConfig.aspect}
                    </button>
                    <button
                      type="button"
                      className={broadcastConfig.showSafeZone ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                      onClick={() =>
                        onChangeBroadcastConfig({ ...broadcastConfig, showSafeZone: !broadcastConfig.showSafeZone })
                      }
                    >
                      🟩 Safe Area
                    </button>
                    <button
                      type="button"
                      className={broadcastConfig.backdrop !== "world" ? "dy-cam-tray-chip active" : "dy-cam-tray-chip"}
                      onClick={() => {
                        const order: BroadcastBackdropId[] = ["world", "chroma-green", "chroma-blue"];
                        const next = order[(order.indexOf(broadcastConfig.backdrop) + 1) % order.length];
                        onChangeBroadcastConfig({ ...broadcastConfig, backdrop: next });
                      }}
                    >
                      🎬 {broadcastConfig.backdrop === "world" ? "World" : broadcastConfig.backdrop === "chroma-green" ? "Green Screen" : "Blue Screen"}
                    </button>
                  </>
                )}
              </div>
            )}


          </div>
        )}

        {/* Bottom Shutter + Mode Switch (Icons only; shifts clear of bottom-left joystick when active) */}
        <div
          className={mode === "video" || isRecording ? "dy-cam-bottom dy-cam-bottom--with-joystick" : "dy-cam-bottom"}
        >
          {isActiveLiveOrRec && (
            <div className="dy-cam-rec-badge">
              ● {mode === "stream" ? `LIVE ${formatDuration(liveElapsedSec)}` : `${recordingSeconds.toFixed(1)}s`}
            </div>
          )}

          <div className="dy-cam-shutter-row">
            <button
              type="button"
              className={`dy-cam-shutter dy-cam-shutter--${mode}${isActiveLiveOrRec ? " is-active" : ""}`}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={handleMobileShutter}
              aria-label="Capture Photo"
            >
              <span className="dy-cam-shutter-inner" />
            </button>
          </div>

          <div
            className="dy-cam-modes"
            role="tablist"
            aria-label="Capture Mode Selector"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {(
              [
                { id: "video", icon: "🎬", label: "Video" },
                { id: "photo", icon: "📸", label: "Photo" },
                { id: "stream", icon: "📡", label: "Live Stream" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                aria-label={tab.label}
                title={tab.label}
                disabled={isRecording}
                className={mode === tab.id ? "dy-cam-mode-btn active" : "dy-cam-mode-btn"}
                onClick={() => selectMode(tab.id)}
              >
                {tab.icon}
              </button>
            ))}
          </div>
        </div>

        {previewModal}
      </div>
    );
  }

  return (
    <aside className="avatar-panel" aria-label={t("Photo, Live Photo, Video Capture & One-Click Share")}>
      <div className="avatar-panel-header">
        <strong>📸 Photo · Video · Live Stream</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close capture panel")}>
          ×
        </button>
      </div>

      {/* Mode Switch */}
      <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={mode === "photo" ? "filter active" : "filter"}
          onClick={() => selectMode("photo")}
          disabled={isRecording}
          title="Photo"
          aria-label="Photo"
        >
          📸
        </button>
        <button
          type="button"
          className={mode === "video" ? "filter active" : "filter"}
          onClick={() => selectMode("video")}
          disabled={isRecording}
          title="Video"
          aria-label="Video"
        >
          🎬
        </button>
        <button
          type="button"
          className={mode === "stream" || broadcastConfig.active ? "filter active" : "filter"}
          onClick={() => selectMode("stream")}
          disabled={isRecording}
          title="Live Stream"
          aria-label="Live Stream"
        >
          {broadcastConfig.active ? `🔴 ${formatDuration(liveElapsedSec)}` : "📡"}
        </button>
      </div>

      {mode === "photo" && !isMobileLayout && (
        <div className="avatar-panel-section" style={{ display: "grid", gap: 8 }}>
          <p className="avatar-panel-label">📷 Phototools / Snapshot</p>
          <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11 }}>
            <input type="checkbox" checked={depthOfFieldEnabled} onChange={(event) => setDepthOfFieldEnabled(event.target.checked)} disabled={!onCaptureDepthMap} />
            Depth of Field (Alt+Shift+X)
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "74px 1fr auto", gap: 6, alignItems: "center", fontSize: 11 }}>
            Focus Distance
            <input type="range" min={0} max={1} step={0.01} value={focusDistance} onChange={(event) => { setFocusDistance(Number(event.target.value)); setFocusLocked(false); }} disabled={!onCaptureDepthMap} />
            <span>{focusDistance.toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "74px 1fr auto", gap: 6, alignItems: "center", fontSize: 11 }}>
            Depth Blur
            <input type="range" min={0} max={28} step={1} value={blurAmount} onChange={(event) => setBlurAmount(Number(event.target.value))} />
            <span>{blurAmount}px</span>
          </label>
          <div className="avatar-chip-row">
            <button type="button" className="filter" onClick={() => void lockCenterFocus()} disabled={!onCaptureDepthMap || depthBusy}>⌖ {focusLocked ? "Focus Locked" : "Lock Center Focus"}</button>
            <button type="button" className="filter" onClick={() => void exportDepthMap()} disabled={!onCaptureDepthMap || depthBusy}>Export Depth Map</button>
          </div>
          <div className="avatar-chip-row" style={{ alignItems: "center" }}>
            <label style={{ fontSize: 11 }}>Snapshot Size</label>
            <select value={snapshotResolution} onChange={(event) => setSnapshotResolution(event.target.value as "native" | "2k" | "4k")} style={{ flex: 1, minWidth: 0 }}>
              <option value="native">Current Window</option>
              <option value="2k">2K long edge · 2560px</option>
              <option value="4k">4K long edge · 3840px</option>
            </select>
            <button type="button" className="filter active" onClick={() => void exportHighResolution()} disabled={snapshotResolution === "native" || !onCaptureHighResolution || depthBusy}>Export High Resolution</button>
          </div>
          <div className="avatar-chip-row" style={{ alignItems: "center" }}>
            <label style={{ fontSize: 11 }}>Panorama Cube Face</label>
            <select value={panoramaFaceSize} onChange={(event) => setPanoramaFaceSize(Number(event.target.value))}>
              <option value={512}>512</option>
              <option value={1024}>1024</option>
              <option value={2048}>2048</option>
            </select>
            <button type="button" className="filter" onClick={() => void exportPanorama()} disabled={!onCapturePanorama || depthBusy}>360° Panorama</button>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 10, color: "#94a3b8" }}>
            <input type="checkbox" checked disabled readOnly />
            Hide UI / HUD (captures the 3D canvas without panels or HUD)
          </label>
          {depthBusy && <span role="status" style={{ fontSize: 10, color: "#67e8f9" }}>Rendering / encoding…</span>}
        </div>
      )}

      {/* Quick Camera Angle Controls (main viewport can be dragged/zoomed without closing this menu) */}
      {onChangeCameraAngle && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">🎥 Camera Angles (drag the viewport to look around · scroll to zoom)</p>
          <div className="avatar-chip-row">
            <button
              type="button"
              className={cameraMode === "follow" && followPreset === "front" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeCameraAngle("follow", "front")}
            >
              Front Close-up
            </button>
            <button
              type="button"
              className={cameraMode === "follow" && followPreset === "side" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeCameraAngle("follow", "side")}
            >
              Side View
            </button>
            <button
              type="button"
              className={cameraMode === "follow" && followPreset === "rear" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeCameraAngle("follow", "rear")}
            >
              Rear Follow
            </button>
            <button
              type="button"
              className={cameraMode === "follow" && followPreset === "free" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeCameraAngle("follow", "free")}
            >
              Free View
            </button>
            <button
              type="button"
              className={cameraMode === "mouselook" ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeCameraAngle("mouselook")}
            >
              First Person
            </button>
          </div>
        </div>
      )}

      {/* Quick Expression Pack Freeze Strip for Photo/Live/Video */}
      {onTriggerExpressionPack && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("🎭 Quick Expression Capture (click to freeze)")}</p>
          <div className="avatar-chip-row">
            {BUILTIN_EXPRESSION_PACKS.slice(0, 6).map((pack) => (
              <button
                key={pack.id}
                type="button"
                className="filter"
                style={{ fontSize: 11 }}
                onClick={() => onTriggerExpressionPack(pack.id)}
                title={pack.description}
              >
                {pack.emoji} {pack.name}
              </button>
            ))}
            <button
              type="button"
              className="filter"
              style={{ fontSize: 11 }}
              onClick={() => onTriggerExpressionPack(null)}
            >
              {t("Reset to Idle")}
            </button>
          </div>
        </div>
      )}

      {/* Studio Portrait Lighting Rig (Key + Fill + Rim around Avatar) */}
      {onChangeStudioLighting && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("💡 Portrait Studio Lighting (applies to photos, Live, video, and streaming)")}</p>
          <div className="avatar-chip-row" style={{ marginBottom: 6 }}>
            {(Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPresetId[]).map((pid) => (
              <button
                key={pid}
                type="button"
                className={studioLighting.preset === pid ? "filter active" : "filter"}
                style={{ fontSize: 11 }}
                onClick={() => onChangeStudioLighting({ ...STUDIO_LIGHTING_PRESETS[pid].settings })}
              >
                {t(STUDIO_LIGHTING_PRESETS[pid].label)}
              </button>
            ))}
          </div>
          {studioLighting.enabled && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 11 }}>
              <label>
                Key Light Intensity: {studioLighting.keyIntensity.toFixed(1)}
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.1}
                  value={studioLighting.keyIntensity}
                  onChange={(e) =>
                    onChangeStudioLighting({ ...studioLighting, keyIntensity: Number(e.target.value) })
                  }
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                {t("Rim Light Intensity:")} {studioLighting.rimIntensity.toFixed(1)}
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.1}
                  value={studioLighting.rimIntensity}
                  onChange={(e) =>
                    onChangeStudioLighting({ ...studioLighting, rimIntensity: Number(e.target.value) })
                  }
                  style={{ width: "100%" }}
                />
              </label>
              <label>
                Light Horizontal Angle: {Math.round(studioLighting.angleDeg)}°
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={studioLighting.angleDeg}
                  onChange={(e) =>
                    onChangeStudioLighting({ ...studioLighting, angleDeg: Number(e.target.value) })
                  }
                  style={{ width: "100%" }}
                />
              </label>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  Key Light Color
                  <input
                    type="color"
                    value={studioLighting.keyColor}
                    onChange={(e) =>
                      onChangeStudioLighting({ ...studioLighting, keyColor: e.target.value })
                    }
                    style={{ width: 24, height: 18, border: "none", padding: 0, background: "transparent" }}
                  />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {t("Rim Light Color")}
                  <input
                    type="color"
                    value={studioLighting.rimColor}
                    onChange={(e) =>
                      onChangeStudioLighting({ ...studioLighting, rimColor: e.target.value })
                    }
                    style={{ width: 24, height: 18, border: "none", padding: 0, background: "transparent" }}
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Shared Live Filter Bar (applies to LIVE 3D viewport + Photo + Live + Video!) */}
      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("Live Preview & Capture Filters (shared by photos, Live, video, and streaming)")}</p>
        <div className="avatar-chip-row" style={{ marginBottom: 6 }}>
          {PHOTO_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={activeFilterId === f.id ? "filter active" : "filter"}
              style={{ fontSize: 11 }}
              onClick={() => onChangeFilterId(f.id)}
            >
              {t(f.label)}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, fontSize: 11 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={includeWatermark}
              onChange={(e) => setIncludeWatermark(e.target.checked)}
            />
            Add Location Watermark
          </label>
          {mode === "photo" && (
            <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={timerEnabled}
                onChange={(e) => setTimerEnabled(e.target.checked)}
              />
              3-Second Self-Timer
            </label>
          )}
        </div>
      </div>

      {/* Primary Action Button */}
      <div className="avatar-panel-section">
        {mode === "photo" && (
          <button
            type="button"
            className="primary"
            style={{ width: "100%", padding: "8px 12px", fontSize: 13 }}
            disabled={isRecording}
            onClick={triggerPhoto}
          >
            {isRecording && recordingMode === "live"
              ? `✨ Recording LIVE… ${recordingSeconds.toFixed(1)}s / 3.0s`
              : timerEnabled
                ? "⏱️ Take Live Photo in 3 Seconds"
                : "📸 Capture Live Photo"}
          </button>
        )}
        {mode === "video" &&
          (!isRecording ? (
            <button
              type="button"
              className="primary"
              style={{ width: "100%", padding: "8px 12px", fontSize: 13 }}
              onClick={() => void startCanvasRecording("video")}
            >
              {t("● Start Video Recording (with Live Filters)")}
            </button>
          ) : (
            <button
              type="button"
              className="filter active"
              style={{
                width: "100%",
                padding: "8px 12px",
                fontSize: 13,
                borderColor: "#ef4444",
                color: "#fecaca",
                background: "rgba(185, 28, 28, 0.35)",
              }}
              onClick={stopRecording}
            >
              ■ Stop Recording ({recordingSeconds.toFixed(1)}s)
            </button>
          ))}
        {mode === "stream" && onChangeBroadcastConfig && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div>
              <p className="avatar-panel-label" style={{ marginBottom: 4 }}>{t("Streaming Platform")}</p>
              <div className="avatar-chip-row">
                {(
                  [
                    ["douyin", "🎵 Douyin"],
                    ["xiaohongshu", "📕 Xiaohongshu"],
                    ["rtmp", "📡 Generic RTMP"],
                  ] as const
                ).map(([pid, label]) => (
                  <button
                    key={pid}
                    type="button"
                    className={broadcastConfig.platform === pid ? "filter active" : "filter"}
                    style={{ fontSize: 11 }}
                    onClick={() =>
                      onChangeBroadcastConfig({
                        ...broadcastConfig,
                        platform: pid,
                        aspect: pid === "rtmp" ? broadcastConfig.aspect : "9:16",
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 10, margin: "4px 0 0" }}>
                {broadcastConfig.platform === "douyin"
                  ? t("Recommended: switch to Clean Broadcast View and add a window/browser source in Douyin Live Companion (no API required).")
                  : broadcastConfig.platform === "xiaohongshu"
                    ? t("Recommended: use 9:16 portrait mode with OBS, or enter your Xiaohongshu PC stream URL and key below.")
                    : t("Supports custom RTMP URLs and stream keys for OBS, SRS, and MediaMTX.")}
              </p>
            </div>

            <div>
              <p className="avatar-panel-label" style={{ marginBottom: 4 }}>{t("Aspect Ratio, Chroma-Key Background & Host Camera")}</p>
              <div className="avatar-chip-row" style={{ marginBottom: 5 }}>
                <button
                  type="button"
                  className={broadcastConfig.aspect === "9:16" ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, aspect: "9:16" })}
                >
                  📱 9:16 Portrait
                </button>
                <button
                  type="button"
                  className={broadcastConfig.aspect === "16:9" ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, aspect: "16:9" })}
                >
                  🖥️ 16:9 Landscape
                </button>
                {onApplyAnchorFrontCamera && (
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11 }}
                    onClick={onApplyAnchorFrontCamera}
                  >
                    👤 Host Front Camera
                  </button>
                )}
              </div>
              <div className="avatar-chip-row" style={{ marginBottom: 5 }}>
                {(
                  [
                    ["world", "🌄 3D World"],
                    ["chroma-green", "🟩 Green Screen"],
                    ["chroma-blue", "🟦 Blue Screen"],
                  ] as const
                ).map(([bid, label]) => (
                  <button
                    key={bid}
                    type="button"
                    className={broadcastConfig.backdrop === bid ? "filter active" : "filter"}
                    style={{ fontSize: 11 }}
                    onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, backdrop: bid })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={broadcastConfig.showSafeZone}
                  onChange={(e) =>
                    onChangeBroadcastConfig({ ...broadcastConfig, showSafeZone: e.target.checked })
                  }
                />
                {t("Show Douyin / Xiaohongshu safe-area guides (keep comments and gifts away from the face)")}
              </label>
            </div>


            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <p className="avatar-panel-label" style={{ margin: 0 }}>{t("Streaming Method")}</p>
              <div className="avatar-chip-row">
                <button
                  type="button"
                  className={broadcastConfig.streamEngine === "obs" ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, streamEngine: "obs" })}
                >
                  {t("🎬 Connect directly to local OBS (no backend)")}
                </button>
                <button
                  type="button"
                  className={broadcastConfig.streamEngine === "relay" ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, streamEngine: "relay" })}
                >
                  {t("⚡ Relay through backend")}
                </button>
              </div>

              <input
                type="text"
                className="auth-input"
                style={{ padding: "5px 8px", fontSize: 11 }}
                placeholder={t("RTMP server URL, e.g. rtmp://push.example.com/live")}
                value={broadcastConfig.rtmpUrl}
                onChange={(e) =>
                  onChangeBroadcastConfig({ ...broadcastConfig, rtmpUrl: e.target.value })
                }
              />
              <input
                type="password"
                className="auth-input"
                style={{ padding: "5px 8px", fontSize: 11 }}
                placeholder={t("Stream Key")}
                value={broadcastConfig.streamKey}
                onChange={(e) =>
                  onChangeBroadcastConfig({ ...broadcastConfig, streamKey: e.target.value })
                }
              />

              {broadcastConfig.streamEngine === "obs" ? (
                <>
                  <div style={{ display: "flex", gap: 5 }}>
                    <input
                      type="text"
                      className="auth-input"
                      style={{ flex: 1, padding: "5px 8px", fontSize: 11 }}
                      placeholder={t("OBS WebSocket URL (default ws://127.0.0.1:4455)")}
                      value={broadcastConfig.obsUrl}
                      onChange={(e) =>
                        onChangeBroadcastConfig({ ...broadcastConfig, obsUrl: e.target.value })
                      }
                    />
                    <input
                      type="password"
                      className="auth-input"
                      style={{ width: 96, padding: "5px 8px", fontSize: 11 }}
                      placeholder={t("OBS Password")}
                      value={broadcastConfig.obsPassword}
                      onChange={(e) =>
                        onChangeBroadcastConfig({ ...broadcastConfig, obsPassword: e.target.value })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="filter"
                    style={{ width: "100%", fontSize: 11, padding: "5px 8px" }}
                    onClick={() => void syncObsSceneAndSettings()}
                  >
                    {t("🔌 Connect to local OBS and sync the 3D scene and stream key")}
                  </button>
                  <p className="muted" style={{ fontSize: 10, margin: 0 }}>
                    {t("In OBS, open Tools → WebSocket Server Settings and enable the WebSocket server to connect directly.")}
                  </p>
                </>
              ) : (
                <>
                  <input
                    type="text"
                    className="auth-input"
                    style={{ padding: "5px 8px", fontSize: 11 }}
                    placeholder={t("RTMP relay backend URL (e.g. http://localhost:3001)")}
                    value={broadcastConfig.relayApiBase}
                    onChange={(e) =>
                      onChangeBroadcastConfig({ ...broadcastConfig, relayApiBase: e.target.value })
                    }
                  />
                  <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={broadcastConfig.includeMic}
                      onChange={(e) =>
                        onChangeBroadcastConfig({ ...broadcastConfig, includeMic: e.target.checked })
                      }
                    />
                    {t("🎙️ Include microphone audio (when off, a silent 44.1 kHz track is added to prevent Xiaohongshu black screens)")}
                  </label>
                </>
              )}
              <div className="avatar-chip-row">
                {([30, 60] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={broadcastConfig.fps === f ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, fps: f })}
                  >
                    {f} FPS
                  </button>
                ))}
                {([2500, 4500, 6000] as const).map((br) => (
                  <button
                    key={br}
                    type="button"
                    className={broadcastConfig.bitrateKbps === br ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => onChangeBroadcastConfig({ ...broadcastConfig, bitrateKbps: br })}
                  >
                    {(br / 1000).toFixed(1)} Mbps
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11, padding: "6px 8px" }}
                onClick={() => {
                  onChangeBroadcastConfig({ ...broadcastConfig, cleanHud: true });
                  onClose();
                  onStatusNotice(t("🎬 Clean broadcast view enabled (all menus hidden). Use the top-right button to exit."));
                }}
              >
                {t("🎬 Clean Broadcast View (No HUD)")}
              </button>
              <button
                type="button"
                className="filter"
                style={{ flex: 1, fontSize: 11, padding: "6px 8px" }}
                onClick={() => void copyObsSourceUrl()}
              >
                {t("🔗 Copy OBS Source URL")}
              </button>
            </div>

            {(() => {
              const isObs = broadcastConfig.streamEngine === "obs";
              const msg = isObs ? obsTelemetry.message : relayTelemetry.message;
              if (!msg) return null;
              const isGreen = isObs
                ? obsTelemetry.state === "streaming" || obsTelemetry.state === "connected"
                : relayTelemetry.state === "relay-live";
              return (
                <div
                  style={{
                    padding: "6px 8px",
                    borderRadius: 6,
                    fontSize: 11,
                    lineHeight: 1.45,
                    border: isGreen
                      ? "1px solid rgba(34, 197, 94, 0.55)"
                      : "1px solid rgba(250, 204, 21, 0.55)",
                    background: isGreen
                      ? "rgba(20, 83, 45, 0.35)"
                      : "rgba(113, 63, 18, 0.32)",
                    color: isGreen ? "#bbf7d0" : "#fef08a",
                  }}
                >
                  {msg}
                </div>
              );
            })()}

            <button
              type="button"
              className={broadcastConfig.active ? "filter active" : "primary"}
              style={
                broadcastConfig.active
                  ? {
                      width: "100%",
                      padding: "8px 12px",
                      fontSize: 13,
                      borderColor: "#ef4444",
                      color: "#fecaca",
                      background: "rgba(185, 28, 28, 0.35)",
                    }
                  : { width: "100%", padding: "8px 12px", fontSize: 13 }
              }
              onClick={() => void toggleLiveBroadcast()}
            >
              {broadcastConfig.active
                ? `■ ${t("End Live Stream")} (${formatDuration(liveElapsedSec)})`
                : t("🔴 Start Live Stream")}
            </button>
          </div>
        )}
      </div>

      {/* Active Capture Preview + One-Click Share */}
      {activeItem && (
        <div className="avatar-panel-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <p className="avatar-panel-label" style={{ margin: 0 }}>
              {t("Capture Preview")} · {activeItem.title}
            </p>
            <span className="muted" style={{ fontSize: 10 }}>
              {activeItem.createdAt}
            </span>
          </div>

          <div
            style={{
              position: "relative",
              borderRadius: 6,
              overflow: "hidden",
              border: "1px solid rgba(255,255,255,0.18)",
              background: "#090d11",
              marginBottom: 8,
            }}
          >
            {activeItem.kind === "photo" ? (
              <img
                src={activeItem.url}
                alt={activeItem.title}
                style={{ width: "100%", display: "block", maxHeight: 185, objectFit: "cover" }}
              />
            ) : (
              <video
                key={activeItem.id}
                src={activeItem.url}
                poster={activeItem.posterUrl}
                controls
                autoPlay
                loop
                muted
                playsInline
                style={{ width: "100%", display: "block", maxHeight: 185, background: "#000" }}
              />
            )}
            {activeItem.kind === "live" && (
              <span
                style={{
                  position: "absolute",
                  top: 8,
                  left: 8,
                  padding: "2px 7px",
                  borderRadius: 999,
                  background: "rgba(250, 204, 21, 0.92)",
                  color: "#111827",
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                }}
              >
                ◎ LIVE {activeItem.durationSec}s
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="primary"
              style={{ flex: 1, fontSize: 12, padding: "6px 10px" }}
              onClick={() => void handleOneClickShare(activeItem)}
            >
              {t("🔗 Share")}
            </button>
            <button
              type="button"
              className="filter"
              style={{ fontSize: 12 }}
              onClick={() => void handleDownload(activeItem)}
            >
              {t("⬇️ Download")}
            </button>
            <button
              type="button"
              className="filter"
              style={{ fontSize: 12 }}
              onClick={() => handleDeleteItem(activeItem)}
              title={t("Delete this capture")}
            >
              🗑️
            </button>
          </div>
          {shareFeedback && (
            <p style={{ fontSize: 11, color: "#b8f36b", margin: "6px 0 0" }}>{shareFeedback}</p>
          )}
        </div>
      )}

      {gallery.length > 1 && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("Capture History")} ({gallery.length})</p>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
            {gallery.map((item) => (
              <button
                key={item.id}
                type="button"
                className={activeItem?.id === item.id ? "filter active" : "filter"}
                style={{ fontSize: 10, padding: "4px 8px", whiteSpace: "nowrap" }}
                onClick={() => setSelectedId(item.id)}
              >
                {item.kind === "photo" ? "📷" : item.kind === "live" ? "✨LIVE" : "🎬"} {item.createdAt}
              </button>
            ))}
          </div>
        </div>
      )}
      {previewModal}
    </aside>
  );
}
