import { useRef, useState } from "react";
import { t } from "../../i18n";
import {
  DEFAULT_TERRAIN_LAYERS,
  TERRAIN_TEXTURE_PRESETS,
  type TerrainTextureLayer,
  type TerrainTexturePresetId,
} from "./terrainTextures";

export const TERRAIN_PBR_STORAGE_PREFIX = "inrealm_terrain_pbr_v1_";
export const TERRAIN_PBR_SAVE_EVENT = "inrealm:terrain-pbr-save";

type PbrSlotKey = "customUrl" | "normalUrl" | "roughnessUrl" | "aoUrl" | "metallicUrl";

const PBR_SLOTS: Array<{ key: PbrSlotKey; label: string; hint: string }> = [
  { key: "customUrl", label: "Albedo", hint: "Diffuse color" },
  { key: "normalUrl", label: "Normal", hint: "Normal map" },
  { key: "roughnessUrl", label: "Roughness", hint: "Roughness" },
  { key: "aoUrl", label: "AO", hint: "Ambient occlusion" },
  { key: "metallicUrl", label: "Metallic", hint: "Metallic" },
];

export function loadSavedTerrainPbrLayers(simId: string): TerrainTextureLayer[] {
  if (typeof window === "undefined") return DEFAULT_TERRAIN_LAYERS.map((l) => ({ ...l }));
  try {
    const raw = window.localStorage.getItem(`${TERRAIN_PBR_STORAGE_PREFIX}${simId}`);
    if (!raw) return DEFAULT_TERRAIN_LAYERS.map((l) => ({ ...l }));
    const parsed = JSON.parse(raw) as TerrainTextureLayer[];
    if (!Array.isArray(parsed) || parsed.length !== 4) {
      return DEFAULT_TERRAIN_LAYERS.map((l) => ({ ...l }));
    }
    return parsed.map((l, idx) => ({
      ...DEFAULT_TERRAIN_LAYERS[idx],
      ...l,
    }));
  } catch {
    return DEFAULT_TERRAIN_LAYERS.map((l) => ({ ...l }));
  }
}

export interface TerrainPbrLayerPanelProps {
  simId: string;
}

export function TerrainPbrLayerPanel({ simId }: TerrainPbrLayerPanelProps) {
  const [layers, setLayers] = useState<TerrainTextureLayer[]>(() => loadSavedTerrainPbrLayers(simId));
  const [activeLayerIdx, setActiveLayerIdx] = useState<0 | 1 | 2 | 3>(1);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const persist = (next: TerrainTextureLayer[]) => {
    setLayers(next);
    try {
      window.localStorage.setItem(`${TERRAIN_PBR_STORAGE_PREFIX}${simId}`, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(TERRAIN_PBR_SAVE_EVENT, { detail: { simId, layers: next } }));
    } catch {
      setNotice("Texture is large; changes are active for this session, but browser storage is full.");
      window.dispatchEvent(new CustomEvent(TERRAIN_PBR_SAVE_EVENT, { detail: { simId, layers: next } }));
    }
  };

  const activeLayer = layers[activeLayerIdx];

  const handleUpload = (slot: PbrSlotKey, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const next = layers.map((layer, idx) =>
        idx === activeLayerIdx ? { ...layer, [slot]: reader.result as string } : layer,
      );
      persist(next);
      setNotice(`${t("Updated layer")} ${activeLayerIdx + 1} ${PBR_SLOTS.find((s) => s.key === slot)?.label} ${t("texture")}`);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <strong style={{ fontSize: 13 }}>{t("PBR Terrain Material Maps (4 Layers)")}</strong>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
        {([0, 1, 2, 3] as const).map((idx) => (
          <button
            key={idx}
            type="button"
            className={activeLayerIdx === idx ? "filter active" : "filter"}
            style={{ fontSize: 11, padding: "5px 4px" }}
            onClick={() => setActiveLayerIdx(idx)}
          >
            {t("Layer")} {idx + 1}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, color: "#94a3b8" }}>{t(activeLayer.name)}</div>

      <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
        {t("Base Preset")}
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
              {t(p.label)}
            </option>
          ))}
        </select>
      </label>

      <label style={{ fontSize: 11 }}>
        {t("Tile Scale")}: {activeLayer.tileScale.toFixed(2)}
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
                <div style={{ fontSize: 10, color: "#94a3b8" }}>{t(slot.hint)}</div>
              </div>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 10, padding: "3px 8px" }}
                onClick={() => fileInputsRef.current[refKey]?.click()}
              >
                {t("Upload")}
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
