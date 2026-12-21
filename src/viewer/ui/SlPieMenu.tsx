import { t } from "../../i18n";
import { useState } from "react";
import { showroomStore, useShowroomSelector } from "../store/useShowroomStore";
import { getPieSectors, getPieMoreSectors, isPieSectorLocked, type PieActionId } from "./slMenuSchema";

export interface SlPieMenuProps {
  landOwnerModeActive?: boolean;
  onAction: (action: PieActionId, context: { targetId?: string; targetName?: string; worldPoint?: { x: number; y: number; z: number } }) => void;
}

const OUTER_R = 112;
const INNER_R = 34;
const CENTER = 120;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function buildSectorPath(index: number, total: number): string {
  const span = 360 / total;
  const startAngle = index * span - span / 2;
  const endAngle = startAngle + span;
  const p1 = polarToCartesian(CENTER, CENTER, OUTER_R, startAngle);
  const p2 = polarToCartesian(CENTER, CENTER, OUTER_R, endAngle);
  const p3 = polarToCartesian(CENTER, CENTER, INNER_R, endAngle);
  const p4 = polarToCartesian(CENTER, CENTER, INNER_R, startAngle);
  return [
    `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
    `A ${OUTER_R} ${OUTER_R} 0 0 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    `L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
    `A ${INNER_R} ${INNER_R} 0 0 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}`,
    "Z",
  ].join(" ");
}

export function SlPieMenu({ onAction, landOwnerModeActive = false }: SlPieMenuProps) {
  const pieMenu = useShowroomSelector((s) => s.pieMenu);
  const role = useShowroomSelector((s) => s.role);
  const usePieMenu = useShowroomSelector((s) => s.usePieMenu);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [submenu, setSubmenu] = useState<"appearance" | "more" | null>(null);

  if (!pieMenu.open) return null;

  const APPEARANCE_SUB_SECTORS: Array<{ id: string; label: string; creatorOnly?: boolean; action: PieActionId }> = [
    { id: "hover-height", label: "Hover Height", action: "hoverHeight" },
    { id: "edit-shape", label: "Edit Shape", action: "editShape" },
    { id: "edit-skin", label: "Edit Skin", action: "editSkin" },
    { id: "edit-clothing", label: "Clothing", action: "editClothing" },
    { id: "edit-attachments", label: "Attachment", action: "editAttachments" },
  ];

  const isAttachmentTarget = pieMenu.targetType === "attachment_self";
  const attachmentDisplayName = isAttachmentTarget
    ? (pieMenu.targetName ?? "Attachment").replace(/^My Attachment\s*·\s*/i, "").trim()
    : "";

  const baseSectors = getPieSectors(pieMenu.targetType).map((sec) => {
    if (isAttachmentTarget && attachmentDisplayName) {
      if (sec.id === "detach") return { ...sec, label: `Detach ${attachmentDisplayName}` };
      if (sec.id === "edit") return { ...sec, label: `Edit ${attachmentDisplayName}` };
      if (sec.id === "touch") return { ...sec, label: `Touch ${attachmentDisplayName}` };
    }
    return sec;
  });
  const sectors = submenu === "appearance"
    ? APPEARANCE_SUB_SECTORS.map((s) => ({ id: s.id as PieActionId, label: s.label, creatorOnly: s.creatorOnly, mappedAction: s.action }))
    : submenu === "more"
      ? getPieMoreSectors(pieMenu.targetType).map((s) => ({ ...s, mappedAction: s.id }))
      : baseSectors.map((s) => ({ ...s, mappedAction: s.id }));
  const safeX =
    typeof window !== "undefined"
      ? Math.max(130, Math.min(window.innerWidth - 130, pieMenu.x))
      : pieMenu.x;
  const safeY =
    typeof window !== "undefined"
      ? Math.max(150, Math.min(window.innerHeight - 150, pieMenu.y))
      : pieMenu.y;

  const trigger = (rawId: PieActionId, locked: boolean, mappedAction?: PieActionId) => {
    if (locked) return;
    if (rawId === "more") {
      setSubmenu("more");
      setHoveredIdx(null);
      return;
    }
    if ((pieMenu.targetType === "self" || pieMenu.targetType === "attachment_self") && !submenu && /appearance|outfit|shape/i.test(String(rawId))) {
      setSubmenu("appearance");
      setHoveredIdx(null);
      return;
    }
    setSubmenu(null);
    showroomStore.closePieMenu();
    onAction(mappedAction ?? rawId, {
      targetId: pieMenu.targetId,
      targetName: pieMenu.targetName,
      worldPoint: pieMenu.worldPoint,
    });
  };

  if (!usePieMenu) {
    return (
      <div
        className="sl-pie-backdrop"
        onClick={() => showroomStore.closePieMenu()}
        onContextMenu={(e) => {
          e.preventDefault();
          showroomStore.closePieMenu();
        }}
      >
        <div
          className="sl-context-list"
          style={{ left: Math.min(safeX, window.innerWidth - 190), top: Math.min(safeY, window.innerHeight - 260) }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sl-context-list-title">
            {pieMenu.targetName ?? (pieMenu.targetType === "self" ? t("My Avatar") : pieMenu.targetType === "avatar_other" ? t("Avatar") : pieMenu.targetType === "attachment_self" ? t("My Attachment") : pieMenu.targetType === "object" ? t("Object") : t("Terrain / Parcel"))}
          </div>
          {sectors.map((sec) => {
            const locked = isPieSectorLocked(sec, role, landOwnerModeActive);
            return (
              <button
                key={sec.id}
                type="button"
                disabled={locked}
                className={locked ? "sl-menu-row disabled" : "sl-menu-row"}
                onClick={() => trigger(sec.id, locked, sec.mappedAction)}
              >
                <span>{t(sec.label)}</span>
                {locked && <span className="sl-lock-badge">🔒</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="sl-pie-backdrop"
      onClick={() => showroomStore.closePieMenu()}
      onContextMenu={(e) => {
        e.preventDefault();
        showroomStore.closePieMenu();
      }}
    >
      <div
        className="sl-pie-wheel"
        style={{ left: safeX - CENTER, top: safeY - CENTER, width: CENTER * 2, height: CENTER * 2 }}
        onClick={(e) => e.stopPropagation()}
        role="menu"
        aria-label="Firestorm Pie Menu"
      >
        <svg width={CENTER * 2} height={CENTER * 2} viewBox={`0 0 ${CENTER * 2} ${CENTER * 2}`}>
          {sectors.map((sec, idx) => {
            const locked = isPieSectorLocked(sec, role, landOwnerModeActive);
            const isHover = hoveredIdx === idx && !locked;
            const angle = idx * (360 / sectors.length);
            const labelPos = polarToCartesian(CENTER, CENTER, (OUTER_R + INNER_R) * 0.52, angle);
            return (
              <g
                key={sec.id}
                style={{ cursor: locked ? "not-allowed" : "pointer" }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => trigger(sec.id, locked, sec.mappedAction)}
              >
                <path
                  d={buildSectorPath(idx, sectors.length)}
                  fill={
                    locked
                      ? "rgba(23, 27, 36, 0.84)"
                      : isHover
                        ? "rgba(14, 116, 184, 0.94)"
                        : "rgba(26, 32, 44, 0.9)"
                  }
                  stroke="rgba(148, 163, 184, 0.36)"
                  strokeWidth={1}
                />
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={locked ? "#64748b" : isHover ? "#ffffff" : "#e2e8f0"}
                  fontSize="10.5"
                  fontWeight={isHover ? 700 : 500}
                >
                  {locked ? `${t(sec.label)} 🔒` : t(sec.label)}
                </text>
              </g>
            );
          })}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_R - 2}
            fill="rgba(15, 23, 42, 0.94)"
            stroke="rgba(56, 189, 248, 0.55)"
            strokeWidth={1.2}
            style={{ cursor: "pointer" }}
            onClick={() => {
              if (submenu) {
                setSubmenu(null);
                setHoveredIdx(null);
              } else {
                showroomStore.closePieMenu();
              }
            }}
          />
          <text
            x={CENTER}
            y={CENTER - 4}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#93c5fd"
            fontSize="9"
            fontWeight={700}
          >
            {submenu === "more" ? t("MORE") : submenu === "appearance" ? t("APPEARANCE") : pieMenu.targetType === "object" ? t("OBJECT") : pieMenu.targetType === "self" || pieMenu.targetType === "attachment_self" ? t("AVATAR") : pieMenu.targetType === "avatar_other" ? t("OTHER AVATAR") : t("LAND")}
          </text>
          <text
            x={CENTER}
            y={CENTER + 9}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#94a3b8"
            fontSize="8.5"
          >
            {submenu ? "← BACK" : t("Close")}
          </text>
        </svg>
      </div>
    </div>
  );
}
