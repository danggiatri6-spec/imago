import { describe, expect, it } from "vitest";
import {
  PreRollRingBuffer,
  VoiceGateStateMachine,
  sensitivityToOpenThresholdDb,
} from "./voiceActivityGate";

function makeSine(length: number, amplitude: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((i / 48) * Math.PI * 2);
  }
  return out;
}

describe("PreRollRingBuffer", () => {
  it("retains the latest samples in chronological order across wrap-around", () => {
    const ring = new PreRollRingBuffer(5);
    ring.push(new Float32Array([1, 2, 3]));
    ring.push(new Float32Array([4, 5, 6, 7]));
    const drained = Array.from(ring.drain());
    expect(drained).toEqual([3, 4, 5, 6, 7]);
    expect(ring.length).toBe(0);
  });
});

describe("VoiceGateStateMachine", () => {
  it("stays closed during silence, flushes 200ms pre-roll on speech onset, and closes after hangover", () => {
    const gate = new VoiceGateStateMachine({
      sampleRate: 1000,
      preRollMs: 200,
      openThresholdDb: -30,
      closeThresholdDb: -38,
      attackMs: 20,
      hangoverMs: 100,
    });

    // Feed 150ms of quiet noise (buffered into pre-roll)
    const quiet = makeSine(50, 0.002); // ~ -57 dBFS
    for (let i = 0; i < 3; i++) {
      const res = gate.processFrame(quiet);
      expect(res.speaking).toBe(false);
      expect(res.opened).toBe(false);
    }

    // Loud speech frame (50ms >= 20ms attack)
    const loud = makeSine(50, 0.2); // ~ -17 dBFS
    const openRes = gate.processFrame(loud);
    expect(openRes.speaking).toBe(true);
    expect(openRes.opened).toBe(true);
    expect(openRes.preRollSamples).not.toBeNull();
    expect(openRes.preRollSamples!.length).toBe(150);

    // Brief 50ms pause (< 100ms hangover) should keep gate open
    const pause1 = gate.processFrame(quiet);
    expect(pause1.speaking).toBe(true);
    expect(pause1.closed).toBe(false);

    // Another 50ms pause reaches hangoverMs -> closes gate
    const pause2 = gate.processFrame(quiet);
    expect(pause2.speaking).toBe(false);
    expect(pause2.closed).toBe(true);
  });
});

describe("sensitivityToOpenThresholdDb", () => {
  it("lowers the opening threshold as sensitivity increases", () => {
    const lowSens = sensitivityToOpenThresholdDb(10);
    const highSens = sensitivityToOpenThresholdDb(90);
    expect(highSens).toBeLessThan(lowSens);
  });
});
