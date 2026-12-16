import { t } from "../../i18n";
import {
  type FollowPreset,
  type ScriptedCameraParams,
  type SlCameraMode,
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
];

export function CameraControlsPanel({
  open,
  onClose,
  cameraMode,
  followPreset,
  onChangeMode,
  onChangeFollowPreset,
  onResetCamera,
}: CameraControlsPanelProps) {
  if (!open) return null;

  return (
    <aside
      className="avatar-panel"
      style={{ right: 14, top: 64, width: 300 }}
      aria-label={t("Camera Controls")}
    >
      <div className="avatar-panel-header">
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

      {cameraMode === "follow" && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("跟随预设 (Follow View Presets)")}</p>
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
            {t("左键拖拽旋转视角 · 滚轮拉到最近自动切入第一人称")}
          </p>
        </div>
      )}

      <div className="avatar-panel-section">
        <button type="button" className="filter" style={{ width: "100%" }} onClick={onResetCamera}>
          {t("复位默认跟随视角 (Reset Camera)")}
        </button>
      </div>
    </aside>
  );
}
