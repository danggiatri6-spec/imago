import { t } from "../../i18n";
import {
  type FollowPreset,
  type ScriptedCameraParams,
  type SlCameraMode,
  SCRIPTED_CAMERA_PRESETS,
} from "./slCamera";

export interface CameraControlsPanelProps {
  open: boolean;
  onClose: () => void;
  cameraMode: SlCameraMode;
  followPreset: FollowPreset;
  scriptedShot?: ScriptedCameraParams;
  flycamSpeed?: number;
  flycamSmoothing?: number;
  onChangeMode: (mode: SlCameraMode) => void;
  onChangeFollowPreset: (preset: FollowPreset) => void;
  onSelectScriptedShot?: (shot: ScriptedCameraParams) => void;
  onChangeFlycamSpeed?: (speed: number) => void;
  onChangeFlycamSmoothing?: (smoothing: number) => void;
  onResetCamera: () => void;
}

const MODES: Array<{ id: SlCameraMode; label: string; hint: string }> = [
  { id: "follow", label: "1. 跟随视角 Follow", hint: "角色周围跟随，滚轮拉近可进第一人称" },
  { id: "mouselook", label: "2. 第一人称 Mouselook", hint: "按 M 键切换，角色双眼视角" },
  { id: "alt-zoom", label: "3. 自由焦点 Alt-Zoom", hint: "Alt+左键选焦点，环绕观察与缩放" },
  { id: "scripted", label: "4. 脚本视角 Scripted", hint: "预设视角 / 角色肖像视角" },
  { id: "flycam", label: "5. 自由飞拍 Flycam", hint: "独立视角，WASD/QE 移动" },
];

export function CameraControlsPanel({
  open,
  onClose,
  cameraMode,
  followPreset,
  onChangeMode,
  onChangeFollowPreset,
  scriptedShot,
  flycamSpeed = 9,
  flycamSmoothing = 0.65,
  onSelectScriptedShot,
  onChangeFlycamSpeed,
  onChangeFlycamSmoothing,
  onResetCamera,
}: CameraControlsPanelProps) {
  if (!open) return null;

  return (
    <aside
      className="avatar-panel"
      data-imago-window="camera-controls"
      style={{ right: 14, top: 64, width: 300 }}
      aria-label={t("视角控制")}
    >
      <div className="avatar-panel-header" data-imago-window-header>
        <strong>{t("视角控制 (跟随 / 第一人称)")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close camera panel")}>
          ×
        </button>
      </div>

      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("视角模式")}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cameraMode === item.id ? "filter active" : "filter"}
              style={{ textAlign: "left", fontSize: 12 }}
              onClick={() => onChangeMode(item.id)}
            >
              <div>{t(item.label)}</div>
              <div style={{ fontSize: 10, opacity: 0.72, marginTop: 1 }}>{t(item.hint)}</div>
            </button>
          ))}
        </div>
      </div>

      {cameraMode === "scripted" && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("脚本视角预设")}</p>
          <div className="avatar-chip-row">
            {[
              ["harbor-overlook", "海湾全景"],
              ["avatar-portrait", "角色肖像"],
              ["ocean-skim", "贴海镜头"],
              ["island-birdseye", "高空俯瞰"],
            ].map(([id, label]) => {
              const preset = SCRIPTED_CAMERA_PRESETS.find((item) => item.id === id);
              return preset ? (
                <button key={id} type="button" className={scriptedShot?.id === id ? "filter active" : "filter"} onClick={() => onSelectScriptedShot?.(preset)}>{t(label)}</button>
              ) : null;
            })}
          </div>
        </div>
      )}
      {cameraMode === "flycam" && (
        <div className="avatar-panel-section">
          <label className="avatar-panel-label">{t("飞拍速度")} {flycamSpeed.toFixed(1)}</label>
          <input type="range" min={1} max={40} step={0.5} value={flycamSpeed} onChange={(e) => onChangeFlycamSpeed?.(Number(e.target.value))} />
          <label className="avatar-panel-label">{t("飞拍平滑度")} {flycamSmoothing.toFixed(2)}</label>
          <input type="range" min={0} max={0.95} step={0.05} value={flycamSmoothing} onChange={(e) => onChangeFlycamSmoothing?.(Number(e.target.value))} />
        </div>
      )}
      {cameraMode === "follow" && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("跟随视角预设")}</p>
          <div className="avatar-chip-row">
            {(
              [
                ["rear", "后视 Rear"],
                ["side", "侧视 Side"],
                ["front", "正视 Front"],
                ["free", "自由视角 Free"],
              ] as const
            ).map(([presetId, label]) => (
              <button
                key={presetId}
                type="button"
                className={followPreset === presetId ? "filter active" : "filter"}
                onClick={() => onChangeFollowPreset(presetId)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 11, margin: "5px 0 0" }}>
            {t("左键拖拽环绕 · Ctrl+Alt+左键旋转 · 中键或 Ctrl+Alt+Shift+左键平移 · Alt+滚轮缩放")}
          </p>
        </div>
      )}

      <div className="avatar-panel-section">
        <button type="button" className="filter" style={{ width: "100%" }} onClick={onResetCamera}>
          {t("Esc：复位视角 · Shift+Esc：复位角度 · Ctrl+0/9/8：复位/缩放")}
        </button>
      </div>
    </aside>
  );
}
