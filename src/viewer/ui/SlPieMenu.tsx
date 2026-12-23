import { t } from "../../i18n";
import { useEffect, useState } from "react";
import { showroomStore, useShowroomSelector } from "../store/useShowroomStore";
import {
  getExplorerPieSectors,
  getPieSectorDisabledReason,
  getPieSectors,
  getPieSubmenuSectors,
  isPieSectorLocked,
  UNIMPLEMENTED_PIE_ACTIONS,
  type PieActionId,
  type PieSectorSpec,
} from "./slMenuSchema";

export interface SlPieMenuProps {
  landOwnerModeActive?: boolean;
  /** True when the current land belongs to the signed-in Player (scoped Creator rights). */
  landOwnerModeAvailable?: boolean;
  /** Signed-out Explorers never see creation slots; they are blanked out. */
  isSignedIn?: boolean;
  onAction: (action: PieActionId, context: { targetType: string; targetId?: string; targetName?: string; worldPoint?: { x: number; y: number; z: number }; isSitting?: boolean }) => void;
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

function getTargetTitle(targetType: string, targetName?: string): string {
  if (targetName) return targetName;
  switch (targetType) {
    case "self": return t("My Avatar");
    case "avatar_other": return t("Avatar");
    case "attachment_self": return t("My Attachment");
    case "attachment_other": return t("Avatar Attachment");
    case "mute_particle": return t("Particle Source");
    case "object": return t("Object");
    default: return t("Terrain / Parcel");
  }
}

export function SlPieMenu({ onAction, landOwnerModeActive = false, landOwnerModeAvailable = false, isSignedIn = true }: SlPieMenuProps) {
  const canCreatorOnThisLand = landOwnerModeActive || landOwnerModeAvailable;
  const pieMenu = useShowroomSelector((s) => s.pieMenu);
  const role = useShowroomSelector((s) => s.role);
  const usePieMenu = useShowroomSelector((s) => s.usePieMenu);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [submenuPath, setSubmenuPath] = useState<PieActionId[]>([]);

  useEffect(() => {
    if (pieMenu.open) setSubmenuPath([]);
  }, [pieMenu.open, pieMenu.targetId, pieMenu.targetType]);

  if (!pieMenu.open) return null;

  const sectors: PieSectorSpec[] = isSignedIn
    ? submenuPath.length
      ? getPieSubmenuSectors(pieMenu.targetType, submenuPath)
      : getPieSectors(pieMenu.targetType, { isSitting: pieMenu.isSitting })
    : getExplorerPieSectors(pieMenu.targetType, { isSitting: pieMenu.isSitting }, submenuPath);
  const currentParent = submenuPath[submenuPath.length - 1];
  const safeX = typeof window !== "undefined"
    ? Math.max(130, Math.min(window.innerWidth - 130, pieMenu.x))
    : pieMenu.x;
  const safeY = typeof window !== "undefined"
    ? Math.max(150, Math.min(window.innerHeight - 150, pieMenu.y))
    : pieMenu.y;

  const trigger = (item: PieSectorSpec, locked: boolean) => {
    if (locked || item.separator) return;
    if (item.children?.length) {
      setSubmenuPath((path) => [...path, item.id]);
      setHoveredIdx(null);
      return;
    }
    showroomStore.closePieMenu();
    setSubmenuPath([]);
    onAction(item.id, {
      targetType: pieMenu.targetType,
      targetId: pieMenu.targetId,
      targetName: pieMenu.targetName,
      worldPoint: pieMenu.worldPoint,
      isSitting: pieMenu.isSitting,
    });
  };

  const back = () => {
    if (submenuPath.length) {
      setSubmenuPath((path) => path.slice(0, -1));
      setHoveredIdx(null);
    } else {
      showroomStore.closePieMenu();
    }
  };

  if (!usePieMenu) {
    return (
      <div className="sl-pie-backdrop" onClick={() => showroomStore.closePieMenu()}
        onContextMenu={(e) => { e.preventDefault(); showroomStore.closePieMenu(); }}>
        <div className="sl-context-list"
          style={{ left: Math.min(safeX, window.innerWidth - 190), top: Math.min(safeY, window.innerHeight - 260) }}
          onClick={(e) => e.stopPropagation()}>
          <div className="sl-context-list-title">{getTargetTitle(pieMenu.targetType, pieMenu.targetName)}</div>
          {sectors.map((item, index) => {
            if (item.separator) return <div key={item.id + "-" + index} className="sl-menu-separator" aria-hidden="true" />;
            const locked = isPieSectorLocked(item, role, canCreatorOnThisLand);
            const reason = getPieSectorDisabledReason(item, role, canCreatorOnThisLand);
            const isUnimplemented = UNIMPLEMENTED_PIE_ACTIONS.has(item.id);
            return (
              <button key={item.id + "-" + index} type="button" disabled={locked}
                aria-disabled={locked}
                title={reason ? t(reason) : undefined}
                className={locked ? "sl-menu-row disabled" : "sl-menu-row"}
                onClick={() => trigger(item, locked)}>
                <span>{t(item.label)}</span>
                {item.children?.length && !locked ? <span aria-hidden="true">›</span> : null}
                {locked && <span className="sl-lock-badge">{isUnimplemented ? "—" : "🔒"}</span>}
              </button>
            );
          })}
          {submenuPath.length > 0 && <button type="button" className="sl-menu-row" onClick={back}>← {t("Back")}</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="sl-pie-backdrop" onClick={() => showroomStore.closePieMenu()}
      onContextMenu={(e) => { e.preventDefault(); showroomStore.closePieMenu(); }}>
      <div className="sl-pie-wheel"
        style={{ left: safeX - CENTER, top: safeY - CENTER, width: CENTER * 2, height: CENTER * 2 }}
        onClick={(e) => e.stopPropagation()} role="menu" aria-label="Firestorm Pie Menu">
        <svg width={CENTER * 2} height={CENTER * 2} viewBox={`0 0 ${CENTER * 2} ${CENTER * 2}`}>
          {sectors.map((item, idx) => {
            const locked = isPieSectorLocked(item, role, canCreatorOnThisLand);
            const reason = getPieSectorDisabledReason(item, role, canCreatorOnThisLand);
            const isUnimplemented = UNIMPLEMENTED_PIE_ACTIONS.has(item.id);
            const isHover = hoveredIdx === idx && !locked && !item.separator;
            const angle = idx * (360 / 8);
            const labelPos = polarToCartesian(CENTER, CENTER, (OUTER_R + INNER_R) * 0.52, angle);
            if (item.separator) {
              return (
                <g key={item.id + "-" + idx} pointerEvents="none" aria-hidden="true">
                  <path d={buildSectorPath(idx, 8)}
                    fill="rgba(15, 23, 42, 0.42)"
                    stroke="rgba(148, 163, 184, 0.24)" strokeWidth={1} />
                </g>
              );
            }
            return (
              <g key={item.id + "-" + idx}
                role="menuitem"
                aria-disabled={locked}
                style={{ cursor: locked ? "not-allowed" : "pointer" }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => trigger(item, locked)}>
                {reason && <title>{t(reason)}</title>}
                <path d={buildSectorPath(idx, 8)}
                  fill={locked ? "rgba(23, 27, 36, 0.84)" : isHover ? "rgba(14, 116, 184, 0.94)" : "rgba(26, 32, 44, 0.9)"}
                  stroke="rgba(148, 163, 184, 0.36)" strokeWidth={1} />
                <text x={labelPos.x} y={labelPos.y} textAnchor="middle" dominantBaseline="central"
                  pointerEvents="none"
                  fill={locked ? "#64748b" : isHover ? "#ffffff" : "#e2e8f0"}
                  fontSize="10.5" fontWeight={isHover ? 700 : 500}>
                  {locked
                    ? `${t(item.label)} ${isUnimplemented ? "—" : "🔒"}`
                    : item.children?.length
                      ? `${t(item.label)} ›`
                      : t(item.label)}
                </text>
              </g>
            );
          })}
          <g style={{ cursor: "pointer" }} onClick={back} role="button" aria-label={submenuPath.length ? t("Back") : t("Close")}>
            <circle cx={CENTER} cy={CENTER} r={INNER_R - 2} fill="rgba(15, 23, 42, 0.94)"
              stroke="rgba(56, 189, 248, 0.55)" strokeWidth={1.2} />
            <text x={CENTER} y={CENTER - 4} textAnchor="middle" dominantBaseline="central"
              pointerEvents="none"
              fill="#93c5fd" fontSize="9" fontWeight={700}>
              {currentParent ? t(String(currentParent).replace(/([A-Z])/g, " $1").toUpperCase()) : t(getTargetTitle(pieMenu.targetType))}
            </text>
            <text x={CENTER} y={CENTER + 9} textAnchor="middle" dominantBaseline="central"
              pointerEvents="none"
              fill="#94a3b8" fontSize="8.5">
              {submenuPath.length ? `← ${t("Back")}` : t("Close")}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
