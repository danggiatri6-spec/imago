import { useEffect, useRef } from "react";

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "W / A / S / D", action: "向前、左、后、右移动（漫游模式）" },
  { keys: "← / →", action: "左右旋转相机视角" },
  { keys: "Shift", action: "按住加速奔跑" },
  { keys: "E", action: "与附近高亮物体交互" },
  { keys: "长按物体 (420ms)", action: "打开场景物体编辑菜单" },
  { keys: "Esc", action: "关闭当前弹窗、取消选中或退出沉浸视角" },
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
            快捷键与键盘操作
          </h3>
          <button
            ref={closeButtonRef}
            type="button"
            className="filter"
            onClick={onClose}
            aria-label="关闭快捷键弹窗"
          >
            ×
          </button>
        </div>
        <p className="muted" style={{ margin: "8px 0 14px" }}>
          切换到 Walk (WASD) 模式即可使用键盘漫游，所有弹窗均支持按 Esc 键退出并恢复焦点。
        </p>
        <ul className="shortcuts-list">
          {SHORTCUTS.map((item) => (
            <li key={item.keys}>
              <kbd>{item.keys}</kbd>
              <span>{item.action}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
