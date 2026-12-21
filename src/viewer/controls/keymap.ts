export type MovementAction =
  | "forward"
  | "backward"
  | "left"
  | "right"
  | "turnLeft"
  | "turnRight"
  | "sprint"
  | "interact"
  | "flyUp"
  | "flyDown"
  | "toggleFly";

const CODE_TO_ACTION: Record<string, MovementAction> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "backward",
  ArrowDown: "backward",
  KeyA: "left",
  KeyD: "right",
  ArrowLeft: "turnLeft",
  ArrowRight: "turnRight",
  ShiftLeft: "sprint",
  ShiftRight: "sprint",
  KeyE: "interact",
  Space: "flyUp",
  KeyC: "flyDown",
  KeyF: "toggleFly",
};

const NON_TEXT_INPUT_TYPES = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "color",
  "file",
]);

export function mapKeyCodeToAction(code: string): MovementAction | null {
  return CODE_TO_ACTION[code] ?? null;
}

/**
 * Returns true only when the user is actively focused on a text-entry control
 * (text input, textarea, select, or contentEditable).
 * Clicking HUD buttons or dragging range sliders will NOT hijack WASD / Arrow movement.
 */
export function shouldIgnoreKeyboardEvent(target: EventTarget | null, code?: string): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const inputType = (el.type ?? "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  if (tag === "BUTTON") {
    // Allow Enter/Space to activate focused buttons, but never block WASD/Arrow movement
    return code === "Enter" || code === "Space";
  }
  return false;
}

export interface ForwardDoubleTapTracker {
  onForwardKeyDown: (nowMs: number, isRepeat?: boolean) => boolean;
  onForwardKeyUp: () => void;
  reset: () => void;
  isSprinting: () => boolean;
}

export function createForwardDoubleTapTracker(thresholdMs = 340): ForwardDoubleTapTracker {
  let lastDownAt = 0;
  let held = false;
  let sprinting = false;

  return {
    onForwardKeyDown(nowMs: number, isRepeat = false) {
      if (isRepeat || held) return sprinting;
      held = true;
      if (lastDownAt > 0 && nowMs - lastDownAt <= thresholdMs) {
        sprinting = true;
      }
      lastDownAt = nowMs;
      return sprinting;
    },
    onForwardKeyUp() {
      held = false;
      sprinting = false;
    },
    reset() {
      lastDownAt = 0;
      held = false;
      sprinting = false;
    },
    isSprinting() {
      return sprinting;
    },
  };
}
