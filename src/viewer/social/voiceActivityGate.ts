/**
 * Voice Activity Detection (VAD) + 200ms Pre-roll Ring Buffer Gate.
 *
 * Keeps microphone capture warm so there is no device-reopen latency,
 * runs band-pass (300–3400 Hz) energy gating with dual-threshold hysteresis
 * and 420ms hangover inside an AudioWorklet thread (with AnalyserNode fallback),
 * and flushes a 200ms circular pre-roll buffer on speech onset so the first
 * syllable is never clipped.
 */

export const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export interface VoiceGateConfig {
  sampleRate?: number;
  preRollMs?: number;
  openThresholdDb?: number;
  closeThresholdDb?: number;
  attackMs?: number;
  hangoverMs?: number;
}

export interface VoiceGateStepResult {
  speaking: boolean;
  opened: boolean;
  closed: boolean;
  dbfs: number;
  level: number;
  preRollSamples: Float32Array | null;
}

export function sensitivityToOpenThresholdDb(sensitivity: number): number {
  const clamped = Math.max(0, Math.min(100, sensitivity));
  // Higher sensitivity => lower threshold (easier to trigger)
  return -24 - (clamped / 100) * 28;
}

export class PreRollRingBuffer {
  private readonly buffer: Float32Array;
  private writeIndex = 0;
  private filled = 0;

  constructor(capacitySamples: number) {
    this.buffer = new Float32Array(Math.max(1, Math.floor(capacitySamples)));
  }

  get capacity(): number {
    return this.buffer.length;
  }

  get length(): number {
    return this.filled;
  }

  push(samples: Float32Array): void {
    const cap = this.buffer.length;
    if (samples.length >= cap) {
      this.buffer.set(samples.subarray(samples.length - cap));
      this.writeIndex = 0;
      this.filled = cap;
      return;
    }
    const firstPart = Math.min(samples.length, cap - this.writeIndex);
    this.buffer.set(samples.subarray(0, firstPart), this.writeIndex);
    if (firstPart < samples.length) {
      this.buffer.set(samples.subarray(firstPart), 0);
    }
    this.writeIndex = (this.writeIndex + samples.length) % cap;
    this.filled = Math.min(cap, this.filled + samples.length);
  }

  drain(): Float32Array {
    if (this.filled === 0) return new Float32Array(0);
    const cap = this.buffer.length;
    const out = new Float32Array(this.filled);
    if (this.filled < cap) {
      out.set(this.buffer.subarray(0, this.filled));
    } else {
      const tailLen = cap - this.writeIndex;
      out.set(this.buffer.subarray(this.writeIndex), 0);
      out.set(this.buffer.subarray(0, this.writeIndex), tailLen);
    }
    this.writeIndex = 0;
    this.filled = 0;
    return out;
  }

  clear(): void {
    this.writeIndex = 0;
    this.filled = 0;
  }
}

export function computeRmsDbfs(samples: Float32Array): { rms: number; dbfs: number } {
  if (samples.length === 0) return { rms: 0, dbfs: -120 };
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const dbfs = 20 * Math.log10(Math.max(rms, 1e-6));
  return { rms, dbfs };
}

export class VoiceGateStateMachine {
  private sampleRate: number;
  private openThresholdDb: number;
  private closeThresholdDb: number;
  private attackMs: number;
  private hangoverMs: number;
  private readonly ring: PreRollRingBuffer;

  private speaking = false;
  private attackAccMs = 0;
  private hangoverRemainingMs = 0;

  constructor(config: VoiceGateConfig = {}) {
    this.sampleRate = config.sampleRate ?? 48000;
    this.openThresholdDb = config.openThresholdDb ?? -38;
    this.closeThresholdDb = config.closeThresholdDb ?? this.openThresholdDb - 8;
    this.attackMs = config.attackMs ?? 15;
    this.hangoverMs = config.hangoverMs ?? 420;
    const preRollMs = config.preRollMs ?? 200;
    this.ring = new PreRollRingBuffer(Math.round((this.sampleRate * preRollMs) / 1000));
  }

  setThresholds(openThresholdDb: number, hysteresisDb = 8): void {
    this.openThresholdDb = openThresholdDb;
    this.closeThresholdDb = openThresholdDb - Math.abs(hysteresisDb);
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  processFrame(detectSamples: Float32Array, rawSamples: Float32Array = detectSamples): VoiceGateStepResult {
    const frameMs = (rawSamples.length / this.sampleRate) * 1000;
    const { dbfs } = computeRmsDbfs(detectSamples);
    const level = Math.max(0, Math.min(1, (dbfs + 60) / 48));

    let opened = false;
    let closed = false;
    let preRollSamples: Float32Array | null = null;

    if (!this.speaking) {
      if (dbfs >= this.openThresholdDb) {
        this.attackAccMs += frameMs;
        if (this.attackAccMs >= this.attackMs) {
          this.speaking = true;
          this.attackAccMs = 0;
          this.hangoverRemainingMs = this.hangoverMs;
          opened = true;
          preRollSamples = this.ring.drain();
        } else {
          this.ring.push(rawSamples);
        }
      } else {
        this.attackAccMs = 0;
        this.ring.push(rawSamples);
      }
    } else {
      if (dbfs >= this.closeThresholdDb) {
        this.hangoverRemainingMs = this.hangoverMs;
      } else {
        this.hangoverRemainingMs -= frameMs;
        if (this.hangoverRemainingMs <= 0) {
          this.speaking = false;
          this.hangoverRemainingMs = 0;
          closed = true;
        }
      }
    }

    return {
      speaking: this.speaking,
      opened,
      closed,
      dbfs,
      level,
      preRollSamples,
    };
  }
}

const WORKLET_PROCESSOR_SOURCE = `
class VoicePreRollGateProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.openThresholdDb = typeof opts.openThresholdDb === "number" ? opts.openThresholdDb : -38;
    this.closeThresholdDb = this.openThresholdDb - 8;
    this.attackMs = 15;
    this.hangoverMs = 420;
    this.vadEnabled = opts.vadEnabled !== false;
    this.manualMuted = Boolean(opts.manualMuted);

    const preRollCap = Math.max(128, Math.round(sampleRate * 0.2));
    this.ring = new Float32Array(preRollCap);
    this.ringWrite = 0;
    this.ringFilled = 0;

    // Outgoing queue for pre-roll + live samples
    this.outQueue = [];
    this.outOffset = 0;

    this.speaking = false;
    this.attackAccMs = 0;
    this.hangoverRemainingMs = 0;
    this.lastUiPostMs = 0;

    this.port.onmessage = (e) => {
      const msg = e.data || {};
      if (typeof msg.openThresholdDb === "number") {
        this.openThresholdDb = msg.openThresholdDb;
        this.closeThresholdDb = msg.openThresholdDb - 8;
      }
      if (typeof msg.vadEnabled === "boolean") {
        this.vadEnabled = msg.vadEnabled;
        if (!this.vadEnabled && !this.manualMuted && !this.speaking) {
          this.speaking = true;
          this.port.postMessage({ type: "state", speaking: true, level: 0 });
        }
      }
      if (typeof msg.manualMuted === "boolean") {
        this.manualMuted = msg.manualMuted;
        if (this.manualMuted && this.speaking) {
          this.speaking = false;
          this.outQueue = [];
          this.outOffset = 0;
          this.port.postMessage({ type: "state", speaking: false, level: 0 });
        }
      }
    };
  }

  pushRing(samples) {
    const cap = this.ring.length;
    if (samples.length >= cap) {
      this.ring.set(samples.subarray(samples.length - cap));
      this.ringWrite = 0;
      this.ringFilled = cap;
      return;
    }
    const first = Math.min(samples.length, cap - this.ringWrite);
    this.ring.set(samples.subarray(0, first), this.ringWrite);
    if (first < samples.length) {
      this.ring.set(samples.subarray(first), 0);
    }
    this.ringWrite = (this.ringWrite + samples.length) % cap;
    this.ringFilled = Math.min(cap, this.ringFilled + samples.length);
  }

  drainRing() {
    if (this.ringFilled === 0) return null;
    const cap = this.ring.length;
    const out = new Float32Array(this.ringFilled);
    if (this.ringFilled < cap) {
      out.set(this.ring.subarray(0, this.ringFilled));
    } else {
      const tail = cap - this.ringWrite;
      out.set(this.ring.subarray(this.ringWrite), 0);
      out.set(this.ring.subarray(0, this.ringWrite), tail);
    }
    this.ringWrite = 0;
    this.ringFilled = 0;
    return out;
  }

  process(inputs, outputs) {
    const rawIn = inputs[0] && inputs[0][0];
    const detectIn = (inputs[1] && inputs[1][0]) || rawIn;
    const out = outputs[0] && outputs[0][0];
    if (!rawIn || !out) return true;

    if (this.manualMuted) {
      out.fill(0);
      return true;
    }

    let sumSq = 0;
    for (let i = 0; i < detectIn.length; i++) {
      const v = detectIn[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, detectIn.length));
    const dbfs = 20 * Math.log10(Math.max(rms, 1e-6));
    const level = Math.max(0, Math.min(1, (dbfs + 60) / 48));
    const frameMs = (rawIn.length / sampleRate) * 1000;

    if (!this.vadEnabled) {
      out.set(rawIn);
      if (currentTime * 1000 - this.lastUiPostMs >= 90) {
        this.lastUiPostMs = currentTime * 1000;
        this.port.postMessage({ type: "level", level, speaking: true });
      }
      return true;
    }

    const prevSpeaking = this.speaking;
    if (!this.speaking) {
      if (dbfs >= this.openThresholdDb) {
        this.attackAccMs += frameMs;
        if (this.attackAccMs >= this.attackMs) {
          this.speaking = true;
          this.attackAccMs = 0;
          this.hangoverRemainingMs = this.hangoverMs;
          const preRoll = this.drainRing();
          if (preRoll && preRoll.length > 0) {
            this.outQueue.push(preRoll);
          }
          this.outQueue.push(new Float32Array(rawIn));
        } else {
          this.pushRing(rawIn);
        }
      } else {
        this.attackAccMs = 0;
        this.pushRing(rawIn);
      }
    } else {
      this.outQueue.push(new Float32Array(rawIn));
      if (dbfs >= this.closeThresholdDb) {
        this.hangoverRemainingMs = this.hangoverMs;
      } else {
        this.hangoverRemainingMs -= frameMs;
        if (this.hangoverRemainingMs <= 0) {
          this.speaking = false;
          this.hangoverRemainingMs = 0;
        }
      }
    }

    // Drain queued pre-roll + live samples smoothly (cap backlog at ~280ms to avoid drift)
    let written = 0;
    while (written < out.length && this.outQueue.length > 0) {
      const head = this.outQueue[0];
      const avail = head.length - this.outOffset;
      const take = Math.min(avail, out.length - written);
      out.set(head.subarray(this.outOffset, this.outOffset + take), written);
      written += take;
      this.outOffset += take;
      if (this.outOffset >= head.length) {
        this.outQueue.shift();
        this.outOffset = 0;
      }
    }
    if (written < out.length) {
      out.fill(0, written);
    }
    // Prevent unbounded queue growth
    while (this.outQueue.length > 105) {
      this.outQueue.shift();
      this.outOffset = 0;
    }

    const nowMs = currentTime * 1000;
    if (prevSpeaking !== this.speaking) {
      this.lastUiPostMs = nowMs;
      this.port.postMessage({ type: "state", speaking: this.speaking, level });
    } else if (nowMs - this.lastUiPostMs >= 90) {
      this.lastUiPostMs = nowMs;
      this.port.postMessage({ type: "level", level, speaking: this.speaking });
    }
    return true;
  }
}
registerProcessor("voice-preroll-gate", VoicePreRollGateProcessor);
`;

export interface VoiceActivityGateHandle {
  rawStream: MediaStream;
  gatedStream: MediaStream;
  usingWorklet: boolean;
  setVadEnabled: (enabled: boolean) => void;
  setSensitivity: (sensitivity: number) => void;
  setManualMuted: (muted: boolean) => void;
  destroy: () => void;
}

export interface CreateVoiceActivityGateOptions {
  vadEnabled?: boolean;
  sensitivity?: number;
  manualMuted?: boolean;
  onLevel?: (level: number) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export async function createVoiceActivityGate(
  rawStream: MediaStream,
  options: CreateVoiceActivityGateOptions = {},
): Promise<VoiceActivityGateHandle> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return {
      rawStream,
      gatedStream: rawStream,
      usingWorklet: false,
      setVadEnabled: () => {},
      setSensitivity: () => {},
      setManualMuted: (muted) => {
        rawStream.getAudioTracks().forEach((t) => {
          t.enabled = !muted;
        });
      },
      destroy: () => {
        rawStream.getTracks().forEach((t) => t.stop());
      },
    };
  }

  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(rawStream);
  const dest = ctx.createMediaStreamDestination();

  // Band-pass filter (300–3400 Hz) on detection branch so keyboard/fan rumble does not trigger VAD
  const bandpass = ctx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.value = 1200;
  bandpass.Q.value = 0.75;

  let vadEnabled = options.vadEnabled !== false;
  let manualMuted = Boolean(options.manualMuted);
  let openThresholdDb = sensitivityToOpenThresholdDb(options.sensitivity ?? 62);
  let lastSpeaking = !vadEnabled && !manualMuted;

  const syncTrackEnabled = (speaking: boolean) => {
    const active = !manualMuted && (!vadEnabled || speaking);
    dest.stream.getAudioTracks().forEach((t) => {
      t.enabled = active;
    });
  };
  syncTrackEnabled(lastSpeaking);

  if (ctx.audioWorklet && typeof Blob !== "undefined" && typeof URL.createObjectURL === "function") {
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_PROCESSOR_SOURCE], { type: "application/javascript" });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      const workletNode = new AudioWorkletNode(ctx, "voice-preroll-gate", {
        numberOfInputs: 2,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: {
          openThresholdDb,
          vadEnabled,
          manualMuted,
        },
      });

      source.connect(workletNode, 0, 0);
      source.connect(bandpass);
      bandpass.connect(workletNode, 0, 1);
      workletNode.connect(dest);

      workletNode.port.onmessage = (event: MessageEvent<{ type: string; speaking?: boolean; level?: number }>) => {
        const data = event.data;
        if (!data) return;
        if (typeof data.level === "number") {
          options.onLevel?.(data.level);
        }
        if (typeof data.speaking === "boolean" && data.speaking !== lastSpeaking) {
          lastSpeaking = data.speaking;
          syncTrackEnabled(data.speaking);
          options.onSpeakingChange?.(data.speaking);
        }
      };

      return {
        rawStream,
        gatedStream: dest.stream,
        usingWorklet: true,
        setVadEnabled: (enabled) => {
          vadEnabled = enabled;
          workletNode.port.postMessage({ vadEnabled: enabled });
          syncTrackEnabled(lastSpeaking);
        },
        setSensitivity: (sens) => {
          openThresholdDb = sensitivityToOpenThresholdDb(sens);
          workletNode.port.postMessage({ openThresholdDb });
        },
        setManualMuted: (muted) => {
          manualMuted = muted;
          workletNode.port.postMessage({ manualMuted: muted });
          syncTrackEnabled(lastSpeaking);
        },
        destroy: () => {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          workletNode.disconnect();
          bandpass.disconnect();
          source.disconnect();
          rawStream.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => {});
        },
      };
    } catch {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
  }

  // Fallback: AnalyserNode + GainNode when AudioWorklet is unavailable
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  const gain = ctx.createGain();
  gain.gain.value = !manualMuted && !vadEnabled ? 1 : 0;

  source.connect(bandpass);
  bandpass.connect(analyser);
  source.connect(gain);
  gain.connect(dest);

  const timeData = new Float32Array(analyser.fftSize);
  const gate = new VoiceGateStateMachine({
    sampleRate: ctx.sampleRate || 48000,
    openThresholdDb,
  });

  const timer = window.setInterval(() => {
    if (manualMuted) {
      gain.gain.value = 0;
      options.onLevel?.(0);
      if (lastSpeaking) {
        lastSpeaking = false;
        syncTrackEnabled(false);
        options.onSpeakingChange?.(false);
      }
      return;
    }
    analyser.getFloatTimeDomainData(timeData);
    const step = gate.processFrame(timeData);
    options.onLevel?.(step.level);
    const active = !vadEnabled || step.speaking;
    gain.gain.value = active ? 1 : 0;
    if (step.speaking !== lastSpeaking) {
      lastSpeaking = step.speaking;
      syncTrackEnabled(step.speaking);
      options.onSpeakingChange?.(step.speaking);
    }
  }, 45);

  return {
    rawStream,
    gatedStream: dest.stream,
    usingWorklet: false,
    setVadEnabled: (enabled) => {
      vadEnabled = enabled;
      syncTrackEnabled(lastSpeaking);
    },
    setSensitivity: (sens) => {
      openThresholdDb = sensitivityToOpenThresholdDb(sens);
      gate.setThresholds(openThresholdDb);
    },
    setManualMuted: (muted) => {
      manualMuted = muted;
      syncTrackEnabled(lastSpeaking);
    },
    destroy: () => {
      window.clearInterval(timer);
      gain.disconnect();
      analyser.disconnect();
      bandpass.disconnect();
      source.disconnect();
      rawStream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    },
  };
}
