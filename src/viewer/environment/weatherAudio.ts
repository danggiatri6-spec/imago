import type { WeatherMode } from "./environmentConfig";

/**
 * Procedural Web Audio Engine for Realistic Rain Ambience & Random Low-Frequency Thunder.
 * Zero external audio assets required; handles browser autoplay unlock gracefully.
 */
export class WeatherStormAudioEngine {
  private ctx: AudioContext | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private currentWeather: WeatherMode = "clear";
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Pink-ish noise for natural rain & thunder texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    this.setRainWeather(this.currentWeather);
  }

  public setRainWeather(weather: WeatherMode): void {
    this.currentWeather = weather;
    const isLight = weather === "light-rain";
    const isHeavy = weather === "heavy-rain";
    if (!isLight && !isHeavy) {
      if (this.ctx && this.rainGain) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.rainSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = isHeavy ? 1450 : 1050;
      filter.Q.value = 0.55;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.rainSource = src;
      this.rainFilter = filter;
      this.rainGain = gain;
    }

    if (this.rainFilter && this.rainGain) {
      const targetFreq = isHeavy ? 1550 : 1020;
      const targetGain = isHeavy ? 0.26 : 0.11;
      this.rainFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.35);
      this.rainGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.35);
    }
  }

  public playThunder(volume01: number): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const now = ctx.currentTime;
    const vol = Math.max(0.15, Math.min(0.9, volume01));
    const duration = 2.0 + Math.random() * 1.8;

    // Rumble noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.playbackRate.value = 0.55 + Math.random() * 0.25;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(180 + Math.random() * 140, now);
    lowpass.frequency.exponentialRampToValueAtTime(52, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol * 0.85, now + 0.08 + Math.random() * 0.14);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.02, vol * 0.32), now + duration * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.05);

    // Sub-bass boom
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(58 + Math.random() * 18, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + duration * 0.65);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(vol * 0.28, now + 0.06);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.75);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration * 0.8);
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.rainSource?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.rainSource = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.ctx = null;
  }
}

/**
 * Generates a low-frequency random delay (in seconds) for thunder / lightning
 * so storms feel natural and never spammy.
 */
export function sampleNextStormDelaySec(minSec = 9, maxSec = 24): number {
  return minSec + Math.random() * Math.max(1, maxSec - minSec);
}
