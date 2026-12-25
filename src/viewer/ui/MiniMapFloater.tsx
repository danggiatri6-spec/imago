import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../../i18n";
import type { PlacedWorldObject } from "../social/favoritesAndSearch";
import {
  mapPixelToWorldCoords,
  worldCoordsToMapPixel,
  type MapCoordinateTransform,
} from "../social/LocalMapModal";

export interface MiniMapFloaterProps {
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
  onOpenWorldMap: () => void;
}

const MINIMAP_PX = 188;

export function MiniMapFloater({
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
  onOpenWorldMap,
}: MiniMapFloaterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState<1 | 2 | 4>(2);

  const worldSpan = Math.max(64, terrainSize);

  const transform: MapCoordinateTransform = useMemo(
    () => ({
      mapPixelSize: MINIMAP_PX,
      worldSpan,
      centerX: avatarPos.x,
      centerZ: avatarPos.z,
      zoom,
    }),
    [worldSpan, avatarPos.x, avatarPos.z, zoom],
  );

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grid = 44;
    const cellPx = MINIMAP_PX / grid;
    const halfWorld = worldSpan * 0.5;

    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const { x: wx, z: wz } = mapPixelToWorldCoords(
          (gx + 0.5) * cellPx,
          (gy + 0.5) * cellPx,
          transform,
        );
        if (Math.abs(wx) > halfWorld || Math.abs(wz) > halfWorld) {
          ctx.fillStyle = "#081c2e";
        } else {
          const h = sampleGroundHeight(wx, wz);
          if (h < waterLevelY) {
            ctx.fillStyle = "#164e78";
          } else if (h < waterLevelY + 0.65) {
            ctx.fillStyle = "#c9b37e";
          } else if (h < 8) {
            ctx.fillStyle = "#3f7d4b";
          } else {
            ctx.fillStyle = "#6e8f6d";
          }
        }
        ctx.fillRect(gx * cellPx, gy * cellPx, cellPx + 0.6, cellPx + 0.6);
      }
    }

    // Placed objects
    for (const obj of placedObjects) {
      const { px, py } = worldCoordsToMapPixel(obj.x, obj.z, transform);
      if (px < -4 || px > MINIMAP_PX + 4 || py < -4 || py > MINIMAP_PX + 4) continue;
      ctx.fillStyle = obj.objectKind === "custom-glb" ? "#fbbf24" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Remote visitors (green dots, no name labels)
    for (const peer of remotePeers) {
      const { px, py } = worldCoordsToMapPixel(peer.x, peer.z, transform);
      if (px < -4 || px > MINIMAP_PX + 4 || py < -4 || py > MINIMAP_PX + 4) continue;
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Avatar marker at center
    const centerPx = MINIMAP_PX * 0.5;
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(centerPx, centerPx, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // North indicator
    ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.fillText("N", MINIMAP_PX / 2 - 4, 12);
  }, [open, placedObjects, remotePeers, sampleGroundHeight, transform, waterLevelY, worldSpan]);

  if (!open) return null;

  return (
    <aside
      className="sl-floater"
      data-imago-window="minimap"
      aria-label={t("Mini-Map")}
      style={{
        position: "fixed",
        right: 14,
        bottom: 58,
        zIndex: "var(--z-popover)" as unknown as number,
        width: MINIMAP_PX + 16,
        background: "rgba(15, 23, 42, 0.92)",
        border: "1px solid rgba(148, 163, 184, 0.35)",
        borderRadius: 8,
        padding: 8,
        color: "#e2e8f0",
        boxShadow: "0 10px 28px rgba(0,0,0,0.45)",
      }}
    >
      <div data-imago-window-header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "-8px -8px 6px", padding: "6px 8px", background: "var(--imago-window-header-bg)", borderBottom: "none", fontSize: 11 }}>
        <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 120 }}>
          {t("Mini-Map")} · {spaceLabel}
        </strong>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            className="filter"
            style={{ padding: "1px 5px", fontSize: 10 }}
            onClick={() => setZoom((z) => (z === 1 ? 2 : z === 2 ? 4 : 1))}
            title={t("Cycle Mini-Map Zoom")}
          >
            {zoom}x
          </button>
          <button
            type="button"
            className="filter"
            style={{ padding: "1px 5px", fontSize: 10 }}
            onClick={onOpenWorldMap}
            title={t("Open World Map (Ctrl+M)")}
          >
            🗺️
          </button>
          <button
            type="button"
            className="filter"
            data-imago-window-close
            style={{ padding: "1px 5px", fontSize: 10 }}
            onClick={onClose}
            aria-label={t("Close Mini-Map")}
          >
            ✕
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={MINIMAP_PX}
        height={MINIMAP_PX}
        style={{
          display: "block",
          width: MINIMAP_PX,
          height: MINIMAP_PX,
          borderRadius: 6,
          cursor: "crosshair",
          border: "1px solid rgba(148,163,184,0.28)",
        }}
        title={t("Click to teleport on Mini-Map")}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - rect.left;
          const py = e.clientY - rect.top;
          const world = mapPixelToWorldCoords(px, py, transform);
          onTeleportTo(world.x, world.z);
        }}
      />
      <div style={{ marginTop: 4, fontSize: 10, opacity: 0.78, display: "flex", justifyContent: "space-between" }}>
        <span>
          ({Math.round(avatarPos.x + 128)}, {Math.round(avatarPos.z + 128)}, {Math.round(avatarPos.y + 24)})
        </span>
        <span>Ctrl+Shift+M</span>
      </div>
    </aside>
  );
}
