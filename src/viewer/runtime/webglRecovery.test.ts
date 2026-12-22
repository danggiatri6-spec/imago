import { describe, expect, it, vi } from "vitest";
import { scheduleWebGLRestoreVerification } from "./webglRecovery";

function createFrameQueue() {
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  return {
    requestFrame: vi.fn((callback: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    }),
    cancelFrame: vi.fn((id: number) => callbacks.delete(id)),
    flushOne() {
      const entry = callbacks.entries().next().value as [number, FrameRequestCallback] | undefined;
      if (!entry) throw new Error("No scheduled animation frame");
      callbacks.delete(entry[0]);
      entry[1](0);
    },
    get size() {
      return callbacks.size;
    },
  };
}

describe("scheduleWebGLRestoreVerification", () => {
  it("waits for two frames before reporting a healthy context", () => {
    const frames = createFrameQueue();
    const controller = new AbortController();
    const onReady = vi.fn();
    const onUnavailable = vi.fn();

    scheduleWebGLRestoreVerification({
      signal: controller.signal,
      requestFrame: frames.requestFrame,
      cancelFrame: frames.cancelFrame,
      isContextLost: () => false,
      onReady,
      onUnavailable,
    });

    expect(onReady).not.toHaveBeenCalled();
    frames.flushOne();
    expect(onReady).not.toHaveBeenCalled();
    frames.flushOne();
    expect(onReady).toHaveBeenCalledOnce();
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it("reports a context that becomes lost again before verification", () => {
    const frames = createFrameQueue();
    const controller = new AbortController();
    const onReady = vi.fn();
    const onUnavailable = vi.fn();

    scheduleWebGLRestoreVerification({
      signal: controller.signal,
      requestFrame: frames.requestFrame,
      cancelFrame: frames.cancelFrame,
      isContextLost: () => true,
      onReady,
      onUnavailable,
    });

    frames.flushOne();
    frames.flushOne();
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(onReady).not.toHaveBeenCalled();
  });

  it("cancels pending frames when the canvas event controller aborts", () => {
    const frames = createFrameQueue();
    const controller = new AbortController();
    const onReady = vi.fn();

    scheduleWebGLRestoreVerification({
      signal: controller.signal,
      requestFrame: frames.requestFrame,
      cancelFrame: frames.cancelFrame,
      isContextLost: () => false,
      onReady,
      onUnavailable: vi.fn(),
    });

    controller.abort();
    expect(frames.cancelFrame).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("cancels the second frame if the canvas is aborted between frames", () => {
    const frames = createFrameQueue();
    const controller = new AbortController();
    const onReady = vi.fn();

    scheduleWebGLRestoreVerification({
      signal: controller.signal,
      requestFrame: frames.requestFrame,
      cancelFrame: frames.cancelFrame,
      isContextLost: () => false,
      onReady,
      onUnavailable: vi.fn(),
    });

    frames.flushOne();
    expect(frames.size).toBe(1);
    controller.abort();
    expect(frames.cancelFrame).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    expect(onReady).not.toHaveBeenCalled();
  });

  it("does not schedule work for an already-aborted signal", () => {
    const frames = createFrameQueue();
    const controller = new AbortController();
    controller.abort();

    scheduleWebGLRestoreVerification({
      signal: controller.signal,
      requestFrame: frames.requestFrame,
      cancelFrame: frames.cancelFrame,
      isContextLost: () => false,
      onReady: vi.fn(),
      onUnavailable: vi.fn(),
    });

    expect(frames.requestFrame).not.toHaveBeenCalled();
  });
});
