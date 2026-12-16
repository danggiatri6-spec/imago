/**
 * Browser-to-RTMP Relay Streamer for Xiaohongshu / Douyin Live Streaming.
 * Crops the 3D WebGL canvas to exact 9:16 (720x1280) or 16:9 (1280x720) on an
 * offscreen 2D canvas (never stalling the live WebGL swapchain), mixes a mandatory
 * 44.1kHz audio track (mic or silent carrier so mobile RTMP players never black-screen),
 * and streams MediaRecorder chunks to the WORLD API FFmpeg RTMP relay.
 */

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function computeCenterCropRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): CropRect {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcW), sh: Math.max(1, srcH) };
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (srcAspect > dstAspect) {
    const sw = srcH * dstAspect;
    return { sx: (srcW - sw) * 0.5, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstAspect;
  return { sx: 0, sy: (srcH - sh) * 0.5, sw: srcW, sh };
}

export interface RtmpRelayTelemetry {
  state: "idle" | "connecting" | "relay-live" | "local-only" | "error";
  sessionId: string | null;
  kbSent: number;
  chunksSent: number;
  message: string;
}

export interface StartRtmpRelayParams {
  relayApiBase: string;
  rtmpUrl: string;
  streamKey: string;
  platform: "douyin" | "xiaohongshu" | "rtmp";
  aspect: "9:16" | "16:9";
  fps: 30 | 60;
  bitrateKbps: number;
  includeMic: boolean;
  getSourceCanvas: () => HTMLCanvasElement | null;
  onTelemetry: (t: RtmpRelayTelemetry) => void;
}

function normalizeBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "video/webm";
  const list = [
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=h264,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const m of list) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return "video/webm";
}

export class RtmpRelayStreamer {
  private sessionId: string | null = null;
  private relayApiBase = "";
  private recorder: MediaRecorder | null = null;
  private rafId: number | null = null;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private stopped = false;
  private kbSent = 0;
  private chunksSent = 0;

  async start(params: StartRtmpRelayParams): Promise<RtmpRelayTelemetry> {
    this.stop();
    this.stopped = false;
    this.kbSent = 0;
    this.chunksSent = 0;
    this.relayApiBase = normalizeBase(params.relayApiBase);

    const hasRtmp = /^rtmps?:\/\/.+/i.test(params.rtmpUrl.trim());
    if (!hasRtmp) {
      const t: RtmpRelayTelemetry = {
        state: "local-only",
        sessionId: null,
        kbSent: 0,
        chunksSent: 0,
        message: "仅本地直播画面模式（未填 RTMP 地址，请用 OBS / 抖音直播伴侣捕获「纯净无 HUD 画面」开播）",
      };
      params.onTelemetry(t);
      return t;
    }

    params.onTelemetry({
      state: "connecting",
      sessionId: null,
      kbSent: 0,
      chunksSent: 0,
      message: `正在连接转推服务 ${this.relayApiBase}…`,
    });

    try {
      const res = await fetch(`${this.relayApiBase}/api/v1/broadcast/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rtmpUrl: params.rtmpUrl.trim(),
          streamKey: params.streamKey.trim(),
          fps: params.fps,
          bitrateKbps: params.bitrateKbps,
          platform: params.platform,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { sessionId: string; state: string; lastError?: string | null };
      if (data.state === "error") {
        throw new Error(data.lastError || "服务端 FFmpeg 启动失败");
      }
      this.sessionId = data.sessionId;
    } catch (err) {
      const reason = err instanceof Error ? err.message : "无法连接转推后端";
      const t: RtmpRelayTelemetry = {
        state: "local-only",
        sessionId: null,
        kbSent: 0,
        chunksSent: 0,
        message: `未连上转推后端（${reason}）：手机端小红书暂收不到画面，请先启动 web3duvw-main 后端或改用 OBS 捕获「纯净无 HUD 画面」推流`,
      };
      params.onTelemetry(t);
      return t;
    }

    // Build dedicated 2D offscreen canvas (720x1280 for 9:16 Xiaohongshu/Douyin, 1280x720 for 16:9)
    const dstW = params.aspect === "9:16" ? 720 : 1280;
    const dstH = params.aspect === "9:16" ? 1280 : 720;
    const outCanvas = document.createElement("canvas");
    outCanvas.width = dstW;
    outCanvas.height = dstH;
    const ctx = outCanvas.getContext("2d");

    const pump = () => {
      if (this.stopped) return;
      const src = params.getSourceCanvas();
      if (src && ctx && src.width > 0 && src.height > 0) {
        const crop = computeCenterCropRect(src.width, src.height, dstW, dstH);
        ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, dstW, dstH);
      }
      this.rafId = window.requestAnimationFrame(pump);
    };
    pump();

    const videoStream = outCanvas.captureStream(params.fps);

    // Always attach a valid 44.1kHz audio track (mic or silent carrier) so Xiaohongshu never black-screens
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const actx = new AudioCtx({ sampleRate: 44100 });
      this.audioCtx = actx;
      const dest = actx.createMediaStreamDestination();

      // Silent keep-alive carrier so audio track is always valid even if mic is muted/denied
      const osc = actx.createOscillator();
      const silentGain = actx.createGain();
      silentGain.gain.value = 0.00001;
      osc.connect(silentGain);
      silentGain.connect(dest);
      osc.start();

      if (params.includeMic && navigator.mediaDevices?.getUserMedia) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          this.micStream = mic;
          const micSrc = actx.createMediaStreamSource(mic);
          micSrc.connect(dest);
        } catch {
          // Keep silent carrier
        }
      }
      tracks.push(...dest.stream.getAudioTracks());
    } catch {
      // Fallback to video-only if AudioContext unavailable
    }

    const combined = new MediaStream(tracks);
    const mimeType = pickRecorderMime();
    const recorder = new MediaRecorder(combined, {
      mimeType,
      videoBitsPerSecond: params.bitrateKbps * 1000,
    });
    this.recorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (this.stopped || !this.sessionId || !ev.data || ev.data.size === 0) return;
      const sid = this.sessionId;
      const base = this.relayApiBase;
      void ev.data
        .arrayBuffer()
        .then((buf) =>
          fetch(`${base}/api/v1/broadcast/sessions/${sid}/chunk`, {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: buf,
          }),
        )
        .then((r) => {
          if (!r.ok || this.stopped) return;
          this.kbSent += Math.round(ev.data.size / 1024);
          this.chunksSent += 1;
          params.onTelemetry({
            state: "relay-live",
            sessionId: sid,
            kbSent: this.kbSent,
            chunksSent: this.chunksSent,
            message: `🟢 已实时推流至${params.platform === "xiaohongshu" ? "小红书" : params.platform === "douyin" ? "抖音" : "RTMP"} (${dstW}×${dstH} · ${this.kbSent} KB)`,
          });
        })
        .catch(() => {
          // Transient chunk failure handled on next tick
        });
    };

    recorder.start(450);

    const liveTel: RtmpRelayTelemetry = {
      state: "relay-live",
      sessionId: this.sessionId,
      kbSent: 0,
      chunksSent: 0,
      message: `🟢 已连接转推服务，正在推送 ${dstW}×${dstH} 画面与音频轨…`,
    };
    params.onTelemetry(liveTel);
    return liveTel;
  }

  stop(): void {
    this.stopped = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.sessionId && this.relayApiBase) {
      const sid = this.sessionId;
      const base = this.relayApiBase;
      this.sessionId = null;
      void fetch(`${base}/api/v1/broadcast/sessions/${sid}`, { method: "DELETE" }).catch(() => {});
    }
  }
}
