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
  { id: "follow", label: "1. Follow", hint: "Follows your avatar; zoom in to enter first-person view" },
  { id: "mouselook", label: "2. First Person (Mouselook)", hint: "Press M to switch to your avatar's eye-level view" },
  { id: "alt-zoom", label: "3. Focus Zoom (Alt-Zoom)", hint: "Alt-click to select a focus, then orbit and zoom" },
  { id: "scripted", label: "4. Scripted Camera", hint: "Preset viewpoints / avatar portrait view" },
  { id: "flycam", label: "5. Flycam", hint: "Independent camera; move with WASD/QE" },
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
      style={{ right: 14, top: 64, width: 300 }}
      aria-label={t("Camera Controls")}
    >
      <div className="avatar-panel-header">
        <strong>{t("Camera Controls (Follow / First Person)")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close camera panel")}>
          ×
        </button>
      </div>

      <div className="avatar-panel-section">
        <p className="avatar-panel-label">{t("Camera Mode")}</p>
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
          <p className="avatar-panel-label">{t("Scripted Camera Presets")}</p>
          <div className="avatar-chip-row">
            {[
              ["harbor-overlook", "Harbor Overview"],
              ["avatar-portrait", "Avatar Portrait"],
              ["ocean-skim", "Ocean-level View"],
              ["island-birdseye", "Bird's-eye View"],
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
          <label className="avatar-panel-label">{t("Flycam Speed")} {flycamSpeed.toFixed(1)}</label>
          <input type="range" min={1} max={40} step={0.5} value={flycamSpeed} onChange={(e) => onChangeFlycamSpeed?.(Number(e.target.value))} />
          <label className="avatar-panel-label">{t("Flycam Smoothing")} {flycamSmoothing.toFixed(2)}</label>
          <input type="range" min={0} max={0.95} step={0.05} value={flycamSmoothing} onChange={(e) => onChangeFlycamSmoothing?.(Number(e.target.value))} />
        </div>
      )}
      {cameraMode === "follow" && (
        <div className="avatar-panel-section">
          <p className="avatar-panel-label">{t("Follow View Presets")}</p>
          <div className="avatar-chip-row">
            {(
              [
                ["rear", "Rear"],
                ["side", "Side"],
                ["front", "Front"],
                ["free", "Free View"],
              ] as const
            ).map(([presetId, label]) => (
              <button
                key={presetId}
                type="button"
                className={followPreset === presetId ? "filter active" : "filter"}
                onClick={() => onChangeFollowPreset(presetId)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 11, margin: "5px 0 0" }}>
            {t("Drag with the left mouse button to orbit · Ctrl+Alt+left-drag to rotate · Middle-drag or Ctrl+Alt+Shift+left-drag to pan · Alt+scroll to zoom")}
          </p>
        </div>
      )}

      <div className="avatar-panel-section">
        <button type="button" className="filter" style={{ width: "100%" }} onClick={onResetCamera}>
          {t("Esc: Reset camera · Shift+Esc: Reset angle · Ctrl+0/9/8: Reset / zoom")}
        </button>
      </div>
    </aside>
  );
}
