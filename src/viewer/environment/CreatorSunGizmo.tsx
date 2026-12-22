import { Html } from "@react-three/drei";
import { useEffect, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";

export interface CreatorSunGizmoProps {
  enabled: boolean;
  position: [number, number, number];
  azimuth: number;
  elevation: number;
  onDragStart: () => void;
  onChange: (azimuth: number, elevation: number) => void;
  onDragEnd: () => void;
}

interface ActiveSunDrag {
  pointerId: number;
  clientX: number;
  clientY: number;
  pointerTarget: EventTarget & { releasePointerCapture?: (pointerId: number) => void };
}

/**
 * In-world sun handle for Creator mode. Dragging the visible handle changes
 * the same environment values used by the live directional light and sky.
 */
export function CreatorSunGizmo({
  enabled,
  position,
  azimuth,
  elevation,
  onDragStart,
  onChange,
  onDragEnd,
}: CreatorSunGizmoProps) {
  const dragRef = useRef<ActiveSunDrag | null>(null);

  useEffect(() => {
    const cancelActiveDrag = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      try {
        drag.pointerTarget.releasePointerCapture?.(drag.pointerId);
      } catch {
        // The browser may already have released capture during focus loss.
      }
      onDragEnd();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") cancelActiveDrag();
    };
    window.addEventListener("blur", cancelActiveDrag);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (!enabled) cancelActiveDrag();
    return () => {
      window.removeEventListener("blur", cancelActiveDrag);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, onDragEnd]);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!enabled || event.button !== 0) return;
    event.stopPropagation();
    const pointerTarget = event.target as EventTarget & { setPointerCapture?: (pointerId: number) => void };
    pointerTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      pointerTarget,
    };
    onDragStart();
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current;
    if (!enabled || !drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const deltaX = event.clientX - drag.clientX;
    const deltaY = event.clientY - drag.clientY;
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    const nextAzimuth = ((azimuth + deltaX * 0.45) % 360 + 360) % 360;
    const nextElevation = Math.max(-5, Math.min(89, elevation - deltaY * 0.45));
    onChange(nextAzimuth, nextElevation);
  };

  const finishDrag = (event: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const pointerTarget = event.target as EventTarget & { releasePointerCapture?: (pointerId: number) => void };
    pointerTarget.releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
    onDragEnd();
  };

  if (!enabled) return null;

  return (
    <group
      position={position}
      name="CreatorSunGizmo"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <mesh>
        <sphereGeometry args={[1.05, 20, 16]} />
        <meshBasicMaterial color="#fff2a8" transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.72, 20, 16]} />
        <meshBasicMaterial color="#fff3b0" />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.35, 0.045, 8, 40]} />
        <meshBasicMaterial color="#fff8d8" />
      </mesh>
      <Html center distanceFactor={18} position={[0, 1.9, 0]} style={{ pointerEvents: "none" }}>
        <div style={{
          padding: "4px 8px",
          borderRadius: 6,
          color: "#fff8d8",
          background: "rgba(15, 23, 42, 0.82)",
          border: "1px solid rgba(255, 243, 176, 0.55)",
          fontSize: 11,
          whiteSpace: "nowrap",
          userSelect: "none",
        }}>
          拖动太阳调整光照
        </div>
      </Html>
    </group>
  );
}
