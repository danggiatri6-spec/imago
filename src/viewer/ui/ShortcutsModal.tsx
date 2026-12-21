import { useEffect, useRef } from "react";

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "W / A / S / D", action: "向前、左、后、右移动（漫游模式）" },
  { keys: "左键拖拽", action: "环绕视角 / Alt 拖拽选择焦点" },
  { keys: "Ctrl+Alt+左键拖拽", action: "独立旋转视角" },
  { keys: "中键拖拽 / Ctrl+Alt+Shift+左键拖拽", action: "平移视角" },
  { keys: "Alt+滚轮", action: "视角缩放 / 第一人称调整视野" },
  { keys: "Ctrl+0 / Ctrl+9 / Ctrl+8", action: "复位缩放 / 拉近 / 拉远" },
  { keys: "Esc / Shift+Esc", action: "复位视角 / 复位角度" },
  { keys: "Alt+Shift+F", action: "切换自由飞拍 Flycam" },
  { keys: "Ctrl+K", action: "打开或关闭视角控制面板" },
  { keys: "Shift", action: "按住临时跑步" },
  { keys: "Ctrl+R", action: "切换常驻跑步（步行 3.2 m/s，跑步 5.13 m/s）" },
  { keys: "Home", action: "切换飞行 / 着陆" },
  { keys: "Alt+Shift+S", action: "坐下 / 站起" },
  { keys: "Ctrl+Alt+S", action: "原地坐下" },
  { keys: "Ctrl+Alt+P", action: "切换 Movelock（锁定移动）" },
  { keys: "双击地面", action: "传送到点击位置" },
  { keys: "E", action: "与附近高亮物体交互" },
  { keys: "长按物体 (420ms)", action: "打开场景物体编辑菜单" },
  { keys: "Ctrl + 左键 / Shift + 点击", action: "增量多选场景物体" },
  { keys: "Shift + 拖动三轴 Gizmo", action: "原位复制并拖动副本" },
  { keys: "编辑态按住 Ctrl", action: "临时旋转工具，松开恢复" },
  { keys: "编辑态按住 Ctrl + Shift", action: "临时拉伸工具，松开恢复" },
  { keys: "G / Shift + G", action: "循环网格吸附 / 切换参考网格模式" },
  { keys: "Ctrl + L / Ctrl + Shift + L", action: "联结选中物体 / 解联当前 Linkset" },

  { keys: "Esc", action: "关闭弹窗优先；场景中重置视角" },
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
          切换到 Walk (WASD) 模式即可使用键盘漫游，弹窗中 Esc 优先关闭弹窗；在场景中可用 Esc 复位视角。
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
