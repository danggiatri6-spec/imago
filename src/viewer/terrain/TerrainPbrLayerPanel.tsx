import { useEffect, useRef, useState } from "react";
import {
  TERRAIN_TEXTURE_PRESETS,
  type TerrainTextureLayer,
  type TerrainTexturePresetId,
} from "./terrainTextures";
import { loadSavedTerrainPbrLayers, saveTerrainPbrLayers, TERRAIN_PBR_SAVE_EVENT } from "./terrainPbrStorage";

type PbrSlotKey = "customUrl" | "normalUrl" | "roughnessUrl" | "aoUrl" | "metallicUrl";

const PBR_SLOTS: Array<{ key: PbrSlotKey; label: string; hint: string }> = [
  { key: "customUrl", label: "Albedo", hint: "漫反射颜色" },
  { key: "normalUrl", label: "Normal", hint: "切线空间 RGB 法线贴图" },
  { key: "roughnessUrl", label: "Roughness", hint: "灰度贴图 · 白色更粗糙" },
  { key: "aoUrl", label: "AO", hint: "灰度贴图 · 白色无遮挡" },
  { key: "metallicUrl", label: "Metallic", hint: "灰度贴图 · 白色为金属" },
];

export interface TerrainPbrLayerPanelProps {
  simId: string;
  onChange?: (layers: TerrainTextureLayer[]) => void;
}

export function TerrainPbrLayerPanel({ simId, onChange }: TerrainPbrLayerPanelProps) {
  const [layers, setLayers] = useState<TerrainTextureLayer[]>(() => loadSavedTerrainPbrLayers(simId));
  const [activeLayerIdx, setActiveLayerIdx] = useState<TerrainTextureLayer["index"]>(1);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const persist = (next: TerrainTextureLayer[]) => {
    setLayers(next);
    const saved = saveTerrainPbrLayers(simId, next);
    onChange?.(next);
    if (!saved) setNotice("贴图较大，当前会话已生效（浏览器本地缓存已满）");
  };

  useEffect(() => {
    const next = loadSavedTerrainPbrLayers(simId);
    setLayers(next);
    onChange?.(next);
    const handleExternalSave = (event: Event) => {
      const detail = (event as CustomEvent<{ simId?: string; layers?: TerrainTextureLayer[] }>).detail;
      if (detail?.simId !== simId || !Array.isArray(detail.layers) || detail.layers.length !== 8) return;
      setLayers(detail.layers);
      onChange?.(detail.layers);
    };
    window.addEventListener(TERRAIN_PBR_SAVE_EVENT, handleExternalSave);
    return () => window.removeEventListener(TERRAIN_PBR_SAVE_EVENT, handleExternalSave);
  }, [simId, onChange]);

  const activeLayer = layers[activeLayerIdx];

  const handleUpload = (slot: PbrSlotKey, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const next = layers.map((layer, idx) =>
        idx === activeLayerIdx ? { ...layer, [slot]: reader.result as string } : layer,
      );
      persist(next);
      setNotice(`已更新第 ${activeLayerIdx + 1} 层 ${PBR_SLOTS.find((s) => s.key === slot)?.label} 贴图`);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <strong style={{ fontSize: 13 }}>PBR 地形材质贴图（8 层）</strong>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
        {layers.map((layer, idx) => (
          <button
            key={layer.index}
            type="button"
            className={activeLayerIdx === idx ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "5px 4px" }}
            onClick={() => setActiveLayerIdx(idx as TerrainTextureLayer["index"])}
          >
            层 {idx + 1}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, color: "#94a3b8" }}>{activeLayer.name}</div>

      <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
        基础预设
        <select
          className="filter"
          style={{ fontSize: 11, padding: "5px 8px" }}
          value={activeLayer.preset}
          onChange={(e) => {
            const next = layers.map((layer, idx) =>
              idx === activeLayerIdx
                ? { ...layer, preset: e.target.value as TerrainTexturePresetId }
                : layer,
            );
            persist(next);
          }}
        >
          {TERRAIN_TEXTURE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <label style={{ fontSize: 11 }}>
        平铺倍率 (Tile Scale)：{activeLayer.tileScale.toFixed(2)}
        <input
          type="range"
          min={0.04}
          max={1.0}
          step={0.02}
          value={activeLayer.tileScale}
          onChange={(e) => {
            const val = Number(e.target.value);
            const next = layers.map((layer, idx) =>
              idx === activeLayerIdx ? { ...layer, tileScale: val } : layer,
            );
            persist(next);
          }}
          style={{ width: "100%" }}
        />
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {PBR_SLOTS.map((slot) => {
          const url = activeLayer[slot.key] ?? null;
          const refKey = `${activeLayerIdx}-${slot.key}`;
          return (
            <div
              key={slot.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 8px",
                borderRadius: 8,
                background: "rgba(19, 22, 41, 0.85)",
                border: "1px solid rgba(148, 163, 184, 0.18)",
              }}
            >
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 5,
                  border: "1px solid rgba(148,163,184,0.28)",
                  background: url ? `url(${url}) center/cover no-repeat` : "#1e293b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 9,
                  color: "#64748b",
                  flexShrink: 0,
                }}
              >
                {url ? "" : "—"}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: "#f8fafc" }}>{slot.label}</div>
                <div style={{ fontSize: 10, color: "#94a3b8" }}>{slot.hint}</div>
              </div>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 10, padding: "3px 8px" }}
                onClick={() => fileInputsRef.current[refKey]?.click()}
              >
                上传
              </button>
              {url && (
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 10, padding: "3px 6px" }}
                  onClick={() => {
                    const next = layers.map((layer, idx) =>
                      idx === activeLayerIdx ? { ...layer, [slot.key]: null } : layer,
                    );
                    persist(next);
                  }}
                >
                  ×
                </button>
              )}
              <input
                ref={(el) => {
                  fileInputsRef.current[refKey] = el;
                }}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUpload(slot.key, f);
                  e.target.value = "";
                }}
              />
            </div>
          );
        })}
      </div>

      {notice && (
        <div style={{ fontSize: 10, color: "#38bdf8" }}>{notice}</div>
      )}
    </div>
  );
}
