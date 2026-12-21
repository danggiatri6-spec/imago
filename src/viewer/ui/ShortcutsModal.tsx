import { useEffect, useRef } from "react";
import { t } from "../../i18n";

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "W / A / S / D", action: "Move forward, left, backward, and right (Walk mode)" },
  { keys: "Left-drag", action: "Orbit the camera / hold Alt and drag to select a focus" },
  { keys: "Ctrl+Alt+left-drag", action: "Rotate the camera independently" },
  { keys: "Middle-drag / Ctrl+Alt+Shift+left-drag", action: "Pan the camera" },
  { keys: "Alt+scroll", action: "Zoom the camera / adjust first-person field of view" },
  { keys: "Ctrl+0 / Ctrl+9 / Ctrl+8", action: "Reset zoom / zoom in / zoom out" },
  { keys: "Esc / Shift+Esc", action: "Reset camera / reset camera angle" },
  { keys: "Alt+Shift+F", action: "Toggle Flycam" },
  { keys: "Ctrl+K", action: "Open or close the camera controls" },
  { keys: "Shift", action: "Hold to run temporarily" },
  { keys: "Ctrl+R", action: "Toggle always-run (walk 3.2 m/s, run 5.13 m/s)" },
  { keys: "Home", action: "Toggle flying / land" },
  { keys: "Alt+Shift+S", action: "Sit / stand" },
  { keys: "Ctrl+Alt+S", action: "Sit in place" },
  { keys: "Ctrl+Alt+P", action: "Toggle Movement Lock" },
  { keys: "Double-click ground", action: "Teleport to the clicked location" },
  { keys: "E", action: "Interact with a nearby highlighted object" },
  { keys: "Long-press object (420ms)", action: "Open the scene object editing menu" },
  { keys: "Ctrl + left-click / Shift + click", action: "Add or remove scene objects from the selection" },
  { keys: "Shift + drag the 3-axis gizmo", action: "Duplicate in place and drag the copy" },
  { keys: "Hold Ctrl while editing", action: "Temporarily switch to the Rotate tool; release to restore" },
  { keys: "Hold Ctrl + Shift while editing", action: "Temporarily switch to the Stretch tool; release to restore" },
  { keys: "G / Shift + G", action: "Cycle grid snapping / switch reference grid mode" },
  { keys: "Ctrl + L / Ctrl + Shift + L", action: "Link selected objects / unlink the current linkset" },

  { keys: "Esc", action: "Close the dialog first; in the scene, reset the camera" },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="auth-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={onClose}
    >
      <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 id="shortcuts-modal-title" style={{ margin: 0 }}>
            {t("Keyboard Shortcuts")}
          </h3>
          <button
            ref={closeButtonRef}
            type="button"
            className="filter"
            onClick={onClose}
            aria-label={t("Close keyboard shortcuts dialog")}
          >
            ×
          </button>
        </div>
        <p className="muted" style={{ margin: "8px 0 14px" }}>
          {t("Switch to Walk (WASD) mode to navigate with the keyboard. Esc closes this dialog first; in the scene, Esc resets the camera.")}
        </p>
        <ul className="shortcuts-list">
          {SHORTCUTS.map((item) => (
            <li key={item.keys}>
              <kbd>{item.keys}</kbd>
              <span>{t(item.action)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
