export interface WebGLRestoreVerificationOptions {
  signal: AbortSignal;
  requestFrame: (callback: FrameRequestCallback) => number;
  cancelFrame: (handle: number) => void;
  isContextLost: () => boolean;
  onReady: () => void;
  onUnavailable: () => void;
}

/**
 * Wait for two browser animation frames after context restoration before
 * reporting recovery. This gives the renderer an opportunity to rebuild
 * state and submit a fresh frame; it does not claim every asset is resident.
 */
export function scheduleWebGLRestoreVerification({
  signal,
  requestFrame,
  cancelFrame,
  isContextLost,
  onReady,
  onUnavailable,
}: WebGLRestoreVerificationOptions): () => void {
  let firstFrame = 0;
  let secondFrame = 0;
  let cancelled = false;

  const cancel = () => {
    cancelled = true;
    signal.removeEventListener("abort", cancel);
    if (firstFrame) cancelFrame(firstFrame);
    if (secondFrame) cancelFrame(secondFrame);
    firstFrame = 0;
    secondFrame = 0;
  };

  if (signal.aborted) return cancel;

  firstFrame = requestFrame(() => {
    firstFrame = 0;
    if (cancelled || signal.aborted) return;

    secondFrame = requestFrame(() => {
      secondFrame = 0;
      if (cancelled || signal.aborted) return;
      signal.removeEventListener("abort", cancel);
      if (isContextLost()) {
        onUnavailable();
        return;
      }
      onReady();
    });
  });

  signal.addEventListener("abort", cancel, { once: true });
  return cancel;
}
