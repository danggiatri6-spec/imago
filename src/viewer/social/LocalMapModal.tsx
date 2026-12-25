import { t } from "../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PlacedWorldObject } from "./favoritesAndSearch";

export interface MapCoordinateTransform {
  mapPixelSize: number;
  worldSpan: number;
  centerX: number;
  centerZ: number;
  zoom: number;
}

export function mapPixelToWorldCoords(
  px: number,
  py: number,
  t: MapCoordinateTransform,
): { x: number; z: number } {
  const halfPx = t.mapPixelSize * 0.5;
  const visibleSpan = t.worldSpan / Math.max(1, t.zoom);
  const nx = (px - halfPx) / t.mapPixelSize;
  const nz = (py - halfPx) / t.mapPixelSize;
  return {
    x: Number((t.centerX + nx * visibleSpan).toFixed(2)),
    z: Number((t.centerZ + nz * visibleSpan).toFixed(2)),
  };
}

export function worldCoordsToMapPixel(
  wx: number,
  wz: number,
  t: MapCoordinateTransform,
): { px: number; py: number } {
  const halfPx = t.mapPixelSize * 0.5;
  const visibleSpan = t.worldSpan / Math.max(1, t.zoom);
  return {
    px: halfPx + ((wx - t.centerX) / visibleSpan) * t.mapPixelSize,
    py: halfPx + ((wz - t.centerZ) / visibleSpan) * t.mapPixelSize,
  };
}

export interface LocalMapModalProps {
  open: boolean;
  onClose: () => void;
  spaceLabel: string;
  terrainSize: number;
  waterLevelY: number;
  avatarPos: { x: number; y: number; z: number };
  placedObjects: PlacedWorldObject[];
  remotePeers?: Array<{ userId: string; x: number; z: number }>;
  sampleGroundHeight: (x: number, z: number) => number;
  onTeleportTo: (x: number, z: number) => void;
}

const MAP_SIZE = 440;

export function LocalMapModal({
  open,
  onClose,
  spaceLabel,
  terrainSize,
  waterLevelY,
  avatarPos,
  placedObjects,
  remotePeers = [],
  sampleGroundHeight,
  onTeleportTo,
}: LocalMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [hoverWorld, setHoverWorld] = useState<{ x: number; z: number; y: number } | null>(null);
  const [closeOnTeleport, setCloseOnTeleport] = useState(true);

  const worldSpan = Math.max(64, terrainSize);

  const transform: MapCoordinateTransform = useMemo(
    () => ({
      mapPixelSize: MAP_SIZE,
      worldSpan,
      centerX: center.x,
      centerZ: center.z,
      zoom,
    }),
    [worldSpan, center.x, center.z, zoom],
  );

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 1. Sample terrain heightfield onto a crisp 88x88 grid
    const grid = 88;
    const cellPx = MAP_SIZE / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const { x: wx, z: wz } = mapPixelToWorldCoords(
          (gx + 0.5) * cellPx,
          (gy + 0.5) * cellPx,
          transform,
        );
        const halfWorld = worldSpan * 0.5;
        if (Math.abs(wx) > halfWorld || Math.abs(wz) > halfWorld) {
          ctx.fillStyle = "#081c2e";
        } else {
          const h = sampleGroundHeight(wx, wz);
          if (h < waterLevelY) {
            const depth = Math.min(1, (waterLevelY - h) / 6);
            const r = Math.round(28 - depth * 18);
            const g = Math.round(92 - depth * 45);
            const b = Math.round(146 - depth * 46);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          } else if (h < waterLevelY + 0.65) {
            ctx.fillStyle = "#c9b37e"; // shoreline sand
          } else if (h < 8) {
            ctx.fillStyle = "#4d8a55"; // lush meadow
          } else {
            const peak = Math.min(1, (h - 8) / 24);
            const r = Math.round(90 + peak * 70);
            const g = Math.round(125 + peak * 45);
            const b = Math.round(88 + peak * 65);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          }
        }
        ctx.fillRect(gx * cellPx, gy * cellPx, cellPx + 0.6, cellPx + 0.6);
      }
    }

    // 2. Coordinate grid lines
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    const step = worldSpan >= 512 ? 128 : worldSpan >= 200 ? 64 : 20;
    const minCoord = -Math.floor(worldSpan * 0.5 / step) * step;
    const maxCoord = Math.floor(worldSpan * 0.5 / step) * step;
    for (let c = minCoord; c <= maxCoord; c += step) {
      const p1 = worldCoordsToMapPixel(c, -worldSpan * 0.5, transform);
      const p2 = worldCoordsToMapPixel(c, worldSpan * 0.5, transform);
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p2.px, p2.py);
      ctx.stroke();

      const q1 = worldCoordsToMapPixel(-worldSpan * 0.5, c, transform);
      const q2 = worldCoordsToMapPixel(worldSpan * 0.5, c, transform);
      ctx.beginPath();
      ctx.moveTo(q1.px, q1.py);
      ctx.lineTo(q2.px, q2.py);
      ctx.stroke();
    }

    // 3. Placed objects & imported GLBs
    ctx.font = "10px system-ui, sans-serif";
    for (const obj of placedObjects) {
      const { px, py } = worldCoordsToMapPixel(obj.x, obj.z, transform);
      if (px < -12 || px > MAP_SIZE + 12 || py < -12 || py > MAP_SIZE + 12) continue;
      ctx.fillStyle = obj.objectKind === "custom-glb" ? "#fbbf24" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(px, py, obj.objectKind === "custom-glb" ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (obj.objectKind === "custom-glb") {
        ctx.fillStyle = "rgba(15,23,42,0.8)";
        ctx.fillRect(px + 6, py - 8, Math.min(96, obj.name.length * 8 + 8), 14);
        ctx.fillStyle = "#fde68a";
        ctx.fillText(obj.name.slice(0, 12), px + 9, py + 2);
      }
    }

    // 3b. Remote visitors (green dots, no name labels)
    for (const peer of remotePeers) {
      const { px, py } = worldCoordsToMapPixel(peer.x, peer.z, transform);
      if (px < -6 || px > MAP_SIZE + 6 || py < -6 || py > MAP_SIZE + 6) continue;
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    // 4. Current Avatar Marker
    const av = worldCoordsToMapPixel(avatarPos.x, avatarPos.z, transform);
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(av.px, av.py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }, [open, transform, worldSpan, waterLevelY, placedObjects, remotePeers, avatarPos.x, avatarPos.z, sampleGroundHeight]);

  if (!open) return null;

  const getMapCoordsFromEvent = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * MAP_SIZE;
    const py = ((clientY - rect.top) / rect.height) * MAP_SIZE;
    return mapPixelToWorldCoords(px, py, transform);
  };

  return (
    <div
      className="auth-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="本地地图"
      onClick={onClose}
    >
      <div
        className="auth-modal"
        data-imago-window="local-map"
        style={{ width: "min(490px, 94vw)", padding: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div data-imago-window-header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "-16px -16px 10px", padding: "12px 16px 8px", background: "var(--imago-window-header-bg)", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>🗺️ 本地地图 · {spaceLabel}</h3>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 11 }}>
              {t("点击地图任意位置即可立即传送过去（绿点：当前位置 · 黄点：导入 GLB）")}
            </p>
          </div>
          <button type="button" className="filter" onClick={onClose} aria-label="关闭本地地图">
            ×
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, fontSize: 11, color: "#cbd5e1" }}>
          <span>缩放 {zoom.toFixed(1)}×</span>
          <input
            type="range"
            min={1}
            max={8}
            step={0.5}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "4px 8px" }}
            onClick={() => {
              setCenter({ x: avatarPos.x, z: avatarPos.z });
              setZoom((z) => (z < 2 ? 3 : z));
            }}
          >
            定位到我
          </button>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "4px 8px" }}
            onClick={() => {
              setCenter({ x: 0, z: 0 });
              setZoom(1);
            }}
          >
            全景
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={MAP_SIZE}
          height={MAP_SIZE}
          style={{
            width: "100%",
            aspectRatio: "1 / 1",
            borderRadius: 10,
            border: "1px solid rgba(148,163,184,0.35)",
            cursor: "crosshair",
            display: "block",
          }}
          onMouseMove={(e) => {
            const coords = getMapCoordsFromEvent(e.clientX, e.clientY);
            if (coords) {
              setHoverWorld({ ...coords, y: Number(sampleGroundHeight(coords.x, coords.z).toFixed(1)) });
            }
          }}
          onMouseLeave={() => setHoverWorld(null)}
          onClick={(e) => {
            const coords = getMapCoordsFromEvent(e.clientX, e.clientY);
            if (!coords) return;
            onTeleportTo(coords.x, coords.z);
            if (closeOnTeleport) onClose();
          }}
        />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, fontSize: 11, color: "#cbd5e1" }}>
          <span>
            {hoverWorld
              ? `瞄准坐标：(${hoverWorld.x}, ${hoverWorld.y}, ${hoverWorld.z})`
              : `当前坐标：(${avatarPos.x.toFixed(1)}, ${avatarPos.y.toFixed(1)}, ${avatarPos.z.toFixed(1)})`}
          </span>
          <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={closeOnTeleport}
              onChange={(e) => setCloseOnTeleport(e.target.checked)}
            />
            <span>{t("传送后关闭地图")}</span>
          </label>
        </div>
      </div>
    </div>
  );
}
