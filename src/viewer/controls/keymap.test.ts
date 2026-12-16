import { describe, expect, it } from "vitest";
import { createForwardDoubleTapTracker, mapKeyCodeToAction, shouldIgnoreKeyboardEvent } from "./keymap";

describe("viewer keymap", () => {
  it("maps WASD movement, ArrowLeft/ArrowRight turning, Shift, and E cleanly", () => {
    expect(mapKeyCodeToAction("KeyW")).toBe("forward");
    expect(mapKeyCodeToAction("KeyA")).toBe("left");
    expect(mapKeyCodeToAction("ArrowLeft")).toBe("turnLeft");
    expect(mapKeyCodeToAction("ArrowRight")).toBe("turnRight");
    expect(mapKeyCodeToAction("ShiftLeft")).toBe("sprint");
    expect(mapKeyCodeToAction("KeyE")).toBe("interact");
    expect(mapKeyCodeToAction("KeyQ")).toBeNull();
  });

  it("ignores text inputs but keeps WASD/Arrow movement active on buttons and range sliders", () => {
    expect(shouldIgnoreKeyboardEvent({ tagName: "INPUT", type: "text" } as unknown as EventTarget, "KeyW")).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: "INPUT" } as unknown as EventTarget, "KeyW")).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: "TEXTAREA" } as unknown as EventTarget, "KeyW")).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: "INPUT", type: "range" } as unknown as EventTarget, "KeyW")).toBe(false);
    expect(shouldIgnoreKeyboardEvent({ tagName: "BUTTON" } as unknown as EventTarget, "KeyW")).toBe(false);
    expect(shouldIgnoreKeyboardEvent({ tagName: "BUTTON" } as unknown as EventTarget, "Space")).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget, "KeyW")).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: "CANVAS" } as unknown as EventTarget, "KeyW")).toBe(false);
  });

  it("maps arrow keys and triggers sprint on double-tap forward", () => {
    expect(mapKeyCodeToAction("ArrowUp")).toBe("forward");
    expect(mapKeyCodeToAction("ArrowDown")).toBe("backward");
    expect(mapKeyCodeToAction("ArrowLeft")).toBe("turnLeft");
    expect(mapKeyCodeToAction("ArrowRight")).toBe("turnRight");

    const tracker = createForwardDoubleTapTracker(340);
    expect(tracker.onForwardKeyDown(1000, false)).toBe(false);
    tracker.onForwardKeyUp();
    expect(tracker.onForwardKeyDown(1220, false)).toBe(true);
    expect(tracker.isSprinting()).toBe(true);
    tracker.onForwardKeyUp();
    expect(tracker.isSprinting()).toBe(false);
    expect(tracker.onForwardKeyDown(2000, false)).toBe(false);
  });
});
