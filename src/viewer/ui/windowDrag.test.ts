import { describe, expect, it } from "vitest";
import {
  clampWindowPosition,
  findDraggableWindow,
  getWindowKey,
  readWindowPositions,
  writeWindowPosition,
} from "./windowDrag";

const bounds = { left: 0, top: 0, right: 1280, bottom: 720 };

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
}

describe("window drag manager helpers", () => {
  it("clamps dragged windows so the titlebar and close button stay on screen", () => {
    expect(clampWindowPosition(1200, 10, 320, 400, bounds)).toEqual({ left: 960, top: 10 });
    expect(clampWindowPosition(-500, -80, 320, 400, bounds)).toEqual({ left: 48, top: 0 });
    expect(clampWindowPosition(500, 900, 320, 400, bounds)).toEqual({ left: 500, top: 688 });
    expect(clampWindowPosition(400, 200, 320, 400, bounds)).toEqual({ left: 400, top: 200 });
  });

  it("persists and reads window positions without failing on corrupt data", () => {
    const storage = makeStorage();
    storage.setItem("imago.windowPositions.v1", "{bad json");
    expect(readWindowPositions(storage)).toEqual({});
    writeWindowPosition("inventory-search", { left: 42, top: 88, z: 1102 }, storage);
    expect(readWindowPositions(storage)["inventory-search"]).toEqual({ left: 42, top: 88, z: 1102 });
    writeWindowPosition("minimap", { left: 700, top: 500 }, storage);
    expect(Object.keys(readWindowPositions(storage))).toEqual(["inventory-search", "minimap"]);
  });

  it("uses explicit window ids and falls back to class plus aria-label", () => {
    const attrs: Record<string, string> = { "aria-label": "Inventory" };
    const el = {
      getAttribute: (name: string) => attrs[name] ?? null,
      classList: ["avatar-panel", "imago-window-positioned"],
    };
    expect(getWindowKey(el)).toBe("avatar-panel:Inventory");
    attrs["data-imago-window"] = "inventory-search";
    expect(getWindowKey(el)).toBe("inventory-search");
  });

  it("only starts a drag from a titlebar, never from its buttons or inputs", () => {
    type Node = { closest(sel: string): Node | null; contains(other: Node): boolean };
    const root: Node = {
      closest(sel) { return sel.includes("avatar-panel") ? root : null; },
      contains(other) { return other === root || other === header || other === title || other === close || other === body; },
    };
    const header: Node = {
      closest(sel) { return sel.includes("avatar-panel-header") ? header : sel.includes("avatar-panel") ? root : null; },
      contains(other) { return other === header || other === title || other === close; },
    };
    const title: Node = { closest: (sel) => sel.includes("avatar-panel-header") ? header : null, contains: () => false };
    const close: Node = {
      closest: (sel) => sel.startsWith("button") ? close : sel.includes("avatar-panel-header") ? header : null,
      contains: () => false,
    };
    const body: Node = { closest: (sel) => sel.startsWith(".avatar-panel") && !sel.startsWith(".avatar-panel-header") ? root : null, contains: () => false };

    expect(findDraggableWindow(title)).toEqual({ root, header });
    expect(findDraggableWindow(close)).toBeNull();
    expect(findDraggableWindow(body)).toBeNull();
    expect(findDraggableWindow(null)).toBeNull();
  });
});
