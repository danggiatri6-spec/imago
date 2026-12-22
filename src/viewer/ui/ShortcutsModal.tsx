import { useEffect, useRef, useState } from "react";
import { getCurrentAppLanguage, t } from "../../i18n";
import {
  getEffectiveViewerShortcuts,
  resetCustomShortcutOverrides,
  saveCustomShortcutOverride,
  type ShortcutCategory,
  type ShortcutModifier,
  type ViewerShortcut,
} from "./viewerShortcuts";

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const MOUSE_SHORTCUTS: ReadonlyArray<{ displayKeys: string; labelZh: string; labelEn: string }> = [
  { displayKeys: "左键拖拽 / Left Drag", labelZh: "环绕视角 / Alt 拖拽选择焦点", labelEn: "Orbit camera / Alt+Drag focus" },
  { displayKeys: "Ctrl+Alt+左键拖拽", labelZh: "独立旋转视角", labelEn: "Independent camera orbit" },
  { displayKeys: "中键拖拽 / Ctrl+Alt+Shift+左键", labelZh: "平移视角", labelEn: "Pan camera" },
  { displayKeys: "Alt+滚轮 / Alt+Wheel", labelZh: "视角缩放 / 第一人称调整视野", labelEn: "Zoom camera / Adjust FOV" },
  { displayKeys: "双击地面 / Double-Click Ground", labelZh: "传送到点击位置", labelEn: "Teleport to clicked point" },
  { displayKeys: "Shift + 拖动三轴 Gizmo", labelZh: "原位复制并拖动副本", labelEn: "Duplicate and drag object" },
];

const CATEGORY_SECTIONS: ReadonlyArray<{ key: ShortcutCategory; titleZh: string; titleEn: string }> = [
  { key: "menu", titleZh: "PC 菜单与窗口快捷键（可自定义）", titleEn: "PC Menu & Window Shortcuts (Customizable)" },
  { key: "build", titleZh: "建造与编辑工具", titleEn: "Build & Edit Tools" },
  { key: "movement", titleZh: "移动与 Avatar 状态", titleEn: "Movement & Avatar State" },
  { key: "camera", titleZh: "视角与相机控制", titleEn: "Camera Controls" },
];

const MODIFIER_KEYS = new Set(["control", "shift", "alt", "meta"]);

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isZh = getCurrentAppLanguage().toLowerCase().startsWith("zh");

  const [shortcuts, setShortcuts] = useState<ViewerShortcut[]>(() => getEffectiveViewerShortcuts());
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    setShortcuts(getEffectiveViewerShortcuts());
    setCapturingId(null);
    setNotice("");
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (capturingId) {
        event.preventDefault();
        event.stopPropagation();
        const keyLower = event.key.toLowerCase();
        if (keyLower === "escape") {
          setCapturingId(null);
          return;
        }
        if (MODIFIER_KEYS.has(keyLower)) return;

        const modifiers: ShortcutModifier[] = [];
        if (event.ctrlKey) modifiers.push("ctrl");
        if (event.altKey) modifiers.push("alt");
        if (event.shiftKey) modifiers.push("shift");
        if (event.metaKey) modifiers.push("meta");

        const normalizedKey = event.code?.startsWith("Digit") && event.code.length === 6
          ? event.code.slice(5)
          : keyLower;

        const result = saveCustomShortcutOverride(capturingId, { key: normalizedKey, modifiers });
        if (result.ok) {
          setShortcuts(result.shortcuts);
          setNotice(isZh ? "已更新快捷键并同步至 PC 菜单。" : "Shortcut updated and synced with PC menus.");
        } else {
          setNotice(result.error);
        }
        setCapturingId(null);
        return;
      }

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
  }, [open, onClose, capturingId, isZh]);

  if (!open) return null;

  return (
    <div
      className="auth-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={onClose}
    >
      <div className="auth-modal" data-imago-window="shortcuts" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "82vh", overflowY: "auto" }}>
        <div data-imago-window-header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, margin: "-24px -24px 12px", padding: "16px 24px 10px", background: "var(--imago-window-header-bg)", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <h3 id="shortcuts-modal-title" style={{ margin: 0 }}>
            {t("快捷键与键盘操作")}
          </h3>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="filter"
              style={{ fontSize: 11 }}
              onClick={() => {
                setShortcuts(resetCustomShortcutOverrides());
                setCapturingId(null);
                setNotice(isZh ? "已恢复默认快捷键配置。" : "Reset shortcuts to defaults.");
              }}
            >
              {isZh ? "恢复默认" : "Reset Defaults"}
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className="filter"
              onClick={onClose}
              aria-label={t("关闭快捷键弹窗")}
            >
              ×
            </button>
          </div>
        </div>
        <p className="muted" style={{ margin: "8px 0 10px" }}>
          {isZh
            ? "以下快捷键由统一快捷键注册表自动生成，与 PC 菜单完全同步；支持点击「修改」自定义快捷键并自动检测冲突。"
            : "Shortcuts below are auto-generated from the unified registry and stay synced with PC menus; click Rebind to customize with conflict checks."}
        </p>
        {notice && (
          <div style={{ marginBottom: 10, fontSize: 12, color: "#93c5fd" }} role="status">
            {notice}
          </div>
        )}

        {CATEGORY_SECTIONS.map((section) => {
          const items = shortcuts.filter((item) => item.category === section.key);
          if (items.length === 0) return null;
          return (
            <div key={section.key} style={{ marginBottom: 12 }}>
              <h4 style={{ margin: "0 0 6px", fontSize: 12, opacity: 0.85 }}>
                {isZh ? section.titleZh : section.titleEn}
              </h4>
              <ul className="shortcuts-list">
                {items.map((item) => (
                  <li key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <kbd>{capturingId === item.id ? (isZh ? "请按下组合键…" : "Press keys…") : item.displayKeys}</kbd>
                      <span>{isZh ? item.labelZh : item.labelEn}</span>
                    </div>
                    {item.actionId && (
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 10.5, padding: "2px 6px" }}
                        onClick={() => {
                          setCapturingId((cur) => (cur === item.id ? null : item.id));
                          setNotice("");
                        }}
                      >
                        {capturingId === item.id ? (isZh ? "取消" : "Cancel") : (isZh ? "修改" : "Rebind")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        <div style={{ marginBottom: 4 }}>
          <h4 style={{ margin: "0 0 6px", fontSize: 12, opacity: 0.85 }}>
            {isZh ? "鼠标与场景交互" : "Mouse & Scene Controls"}
          </h4>
          <ul className="shortcuts-list">
            {MOUSE_SHORTCUTS.map((item) => (
              <li key={item.displayKeys}>
                <kbd>{item.displayKeys}</kbd>
                <span>{isZh ? item.labelZh : item.labelEn}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
