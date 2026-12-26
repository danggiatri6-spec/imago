/**
 * Global drag + position persistence + z-order manager for all Imago viewer
 * floaters / panels. Uses event delegation so every window works without
 * wiring a hook into each panel component.
 */

export const IMAGO_WINDOW_SELECTOR =
  ".avatar-panel, .sl-floater, .inrealm-sl-floater, [data-imago-window]";
export const IMAGO_WINDOW_HEADER_SELECTOR =
  ".avatar-panel-header, .sl-floater-header, [data-imago-window-header]";

const POSITIONS_KEY = "imago.windowPositions.v1";
const BASE_Z = 1100;
const NON_DRAG_SELECTOR =
  "button, input, select, textarea, a, label, [role='button'], [contenteditable='true'], [data-no-window-drag]";

export interface WindowPosition {
  left: number;
  top: number;
  z?: number;
}

export interface WindowDragManagerOptions {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  getBounds?: () => { left: number; top: number; right: number; bottom: number };
}

export function readWindowPositions(
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): Record<string, WindowPosition> {
  const store = storage === undefined ? safeLocalStorage() : storage;
  if (!store) return {};
  try {
    const raw = store.getItem(POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, WindowPosition> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const pos = value as Partial<WindowPosition>;
      if (typeof pos.left === "number" && Number.isFinite(pos.left) &&
          typeof pos.top === "number" && Number.isFinite(pos.top)) {
        result[key] = { left: pos.left, top: pos.top, z: typeof pos.z === "number" ? pos.z : undefined };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writeWindowPosition(
  key: string,
  position: WindowPosition,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): void {
  const store = storage === undefined ? safeLocalStorage() : storage;
  if (!store || !key) return;
  try {
    const all = readWindowPositions(store);
    all[key] = position;
    store.setItem(POSITIONS_KEY, JSON.stringify(all));
  } catch {
    // ignore quota / privacy mode errors
  }
}

function safeLocalStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getWindowKey(el: {
  getAttribute(name: string): string | null;
  classList?: Iterable<string>;
}): string {
  const explicit = el.getAttribute("data-imago-window");
  if (explicit) return explicit;
  const classes = el.classList
    ? Array.from(el.classList).filter((c) =>
        ["avatar-panel", "sl-floater", "inrealm-sl-floater"].includes(c),
      )
    : [];
  const label = el.getAttribute("aria-label") || "";
  return `${classes.join(".") || "window"}:${label}`;
}

/**
 * Clamp a fixed-position window so its titlebar stays inside the viewer bounds
 * and can never be dragged off-screen (the close ✕ remains reachable).
 */
export function clampWindowPosition(
  left: number,
  top: number,
  width: number,
  height: number,
  bounds: { left: number; top: number; right: number; bottom: number },
  minVisibleX = 48,
  minVisibleHeader = 32,
): { left: number; top: number } {
  const viewWidth = Math.max(1, bounds.right - bounds.left);
  const effectiveWidth = Math.min(Math.max(width, 0), viewWidth);
  const minLeft = bounds.left + Math.min(minVisibleX, effectiveWidth);
  const maxLeft = bounds.right - effectiveWidth;
  // Keep the whole window (and therefore its top-right ✕) inside the viewer.
  const clampedLeft =
    maxLeft < minLeft ? bounds.left : Math.min(Math.max(left, minLeft), maxLeft);
  const visibleY = Math.min(minVisibleHeader, Math.max(24, height));
  const clampedTop = Math.min(
    Math.max(top, bounds.top),
    bounds.bottom - visibleY,
  );
  return {
    left: Math.round(clampedLeft),
    top: Math.round(clampedTop),
  };
}

interface ElementLike {
  closest(selector: string): ElementLike | null;
  contains?(other: ElementLike): boolean;
}

export function findDraggableWindow(
  target: EventTarget | null,
): { root: HTMLElement; header: HTMLElement } | null {
  if (!target || typeof (target as unknown as ElementLike).closest !== "function") return null;
  const el = target as unknown as ElementLike;
  if (el.closest(NON_DRAG_SELECTOR)) return null;
  const header = el.closest(IMAGO_WINDOW_HEADER_SELECTOR);
  if (!header) return null;
  const root = header.closest(IMAGO_WINDOW_SELECTOR);
  if (!root) return null;
  if (root.contains && !root.contains(header)) return null;
  return { root: root as unknown as HTMLElement, header: header as unknown as HTMLElement };
}

const POSITIONED_CLASS = "imago-window-positioned";

/**
 * Apply a fixed viewport position using CSS custom properties so drag wins over
 * `!important` centering rules such as `.avatar-center-modal`.
 */
function positionWindow(root: HTMLElement, left: number, top: number, width?: number): void {
  root.classList.add(POSITIONED_CLASS);
  root.style.setProperty("--imago-window-left", `${Math.round(left)}px`);
  root.style.setProperty("--imago-window-top", `${Math.round(top)}px`);
  if (width && width > 0) {
    root.style.setProperty("--imago-window-width", `${Math.round(width)}px`);
  }
}

export function defaultBounds(): { left: number; top: number; right: number; bottom: number } {
  if (typeof document !== "undefined") {
    let minTop = 0;
    const topStack = document.querySelector(".fs-top-stack");
    if (topStack instanceof HTMLElement) {
      const tr = topStack.getBoundingClientRect();
      if (tr.height > 0) minTop = Math.ceil(tr.bottom + 6);
    }
    const viewer = document.querySelector(".viewer-runtime-container");
    if (viewer instanceof HTMLElement) {
      const rect = viewer.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { left: rect.left, top: Math.max(rect.top, minTop), right: rect.right, bottom: rect.bottom };
      }
    }
    return { left: 0, top: minTop, right: window.innerWidth, bottom: window.innerHeight };
  }
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

function promoteWindow(el: HTMLElement, z: number): void {
  const current = Number(el.getAttribute("data-imago-z") || el.style.zIndex) || 0;
  const next = Math.max(current, z);
  el.setAttribute("data-imago-z", String(next));
  el.style.zIndex = String(next);
  el.style.setProperty("--imago-window-z", String(next));
}

/**
 * Install the delegated drag manager. Returns a cleanup function.
 */
export function attachWindowDragManager(options: WindowDragManagerOptions = {}): () => void {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const getBounds = options.getBounds ?? defaultBounds;
  let zCounter = BASE_Z;
  const applied = new WeakSet<HTMLElement>();

  const applySavedPosition = (root: HTMLElement): void => {
    if (applied.has(root)) return;
    applied.add(root);
    const key = getWindowKey(root);
    const saved = readWindowPositions(storage)[key];
    if (!saved) return;
    const rect = root.getBoundingClientRect();
    const bounds = getBounds();
    const { left, top } = clampWindowPosition(saved.left, saved.top, rect.width || 280, rect.height || 160, bounds);
    positionWindow(root, left, top, rect.width);
    if (saved.z) {
      zCounter = Math.max(zCounter, saved.z);
      promoteWindow(root, saved.z);
    }
  };

  const syncAllWindows = (): void => {
    const bounds = getBounds();
    document.querySelectorAll<HTMLElement>(IMAGO_WINDOW_SELECTOR).forEach((root) => {
      applySavedPosition(root);
      if (!root.classList.contains(POSITIONED_CLASS)) return;
      const rect = root.getBoundingClientRect();
      const { left, top } = clampWindowPosition(rect.left, rect.top, rect.width, rect.height, bounds);
      positionWindow(root, left, top, rect.width);
    });
  };

  let cleanupDrag: (() => void) | null = null;

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const found = findDraggableWindow(event.target);
    if (!found) {
      // Still raise a clicked window so overlapping floaters behave normally.
      const clicked = event.target instanceof Element
        ? event.target.closest<HTMLElement>(IMAGO_WINDOW_SELECTOR)
        : null;
      if (clicked) promoteWindow(clicked, ++zCounter);
      return;
    }
    const { root, header } = found;
    applied.add(root);
    event.preventDefault();

    const startRect = root.getBoundingClientRect();
    const bounds = getBounds();
    const startX = event.clientX;
    const startY = event.clientY;
    const key = getWindowKey(root);
    const prevCursor = header.style.cursor;

    positionWindow(root, startRect.left, startRect.top, startRect.width);
    root.classList.add("imago-window-dragging");
    header.style.cursor = "grabbing";
    promoteWindow(root, ++zCounter);

    let lastLeft = startRect.left;
    let lastTop = startRect.top;

    const onMove = (moveEvent: PointerEvent): void => {
      const next = clampWindowPosition(
        startRect.left + (moveEvent.clientX - startX),
        startRect.top + (moveEvent.clientY - startY),
        startRect.width,
        startRect.height,
        bounds,
      );
      lastLeft = next.left;
      lastTop = next.top;
      positionWindow(root, next.left, next.top, startRect.width);
    };

    const finish = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      root.classList.remove("imago-window-dragging");
      header.style.cursor = prevCursor;
      writeWindowPosition(key, { left: lastLeft, top: lastTop, z: zCounter }, storage);
    };

    cleanupDrag = finish;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const observer = typeof MutationObserver !== "undefined"
    ? new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of Array.from(mutation.addedNodes)) {
            if (!(node instanceof Element)) continue;
            if (node.matches(IMAGO_WINDOW_SELECTOR)) applySavedPosition(node as HTMLElement);
            node.querySelectorAll<HTMLElement>(IMAGO_WINDOW_SELECTOR).forEach(applySavedPosition);
          }
        }
      })
    : null;

  document.addEventListener("pointerdown", onPointerDown, true);
  observer?.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", syncAllWindows);
  syncAllWindows();

  return () => {
    document.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("resize", syncAllWindows);
    observer?.disconnect();
    cleanupDrag?.();
  };
}
