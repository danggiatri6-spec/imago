import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import type { MobileTouchInputState } from "./MobileTouchOverlay";

export interface DesktopRightJoystickProps {
  mobileInputRef: MutableRefObject<MobileTouchInputState>;
}

const STICK_RADIUS = 38;
const LONG_PRESS_MS = 680;
const DRAG_CANCEL_HOLD_PX = 10;

export function DesktopRightJoystick({ mobileInputRef }: DesktopRightJoystickProps) {
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean; sprint: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
  });
  const [flying, setFlying] = useState<boolean>(() => Boolean(mobileInputRef.current.flying));
  const [holdAction, setHoldAction] = useState<"none" | "ascend" | "descend">("none");

  const originRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef<boolean>(false);

  // Sync flying state if toggled via keyboard (F / PageUp / PageDown)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextFly = Boolean(mobileInputRef.current.flying);
      setFlying((prev) => (prev === nextFly ? prev : nextFly));
    }, 120);
    return () => window.clearInterval(timer);
  }, [mobileInputRef]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const resetStick = useCallback(() => {
    clearHoldTimer();
    originRef.current = null;
    pointerIdRef.current = null;
    longPressedRef.current = false;
    mobileInputRef.current.moveX = 0;
    mobileInputRef.current.moveZ = 0;
    mobileInputRef.current.sprint = false;
    mobileInputRef.current.jumpCharging = false;
    mobileInputRef.current.flyDown = false;
    setHoldAction("none");
    setKnob({ x: 0, y: 0, active: false, sprint: false });
  }, [clearHoldTimer, mobileInputRef]);

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, [clearHoldTimer]);

  const updateStick = useCallback(
    (clientX: number, clientY: number) => {
      const origin = originRef.current;
      if (!origin) return;
      const dx = clientX - origin.x;
      const dy = clientY - origin.y;
      const dist = Math.hypot(dx, dy);

      if (dist > DRAG_CANCEL_HOLD_PX && !longPressedRef.current) {
        clearHoldTimer();
      }

      const clamped = Math.min(dist, STICK_RADIUS);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      const normX = kx / STICK_RADIUS;
      const normZ = -ky / STICK_RADIUS;
      const sprint = clamped >= STICK_RADIUS * 0.82;

      mobileInputRef.current.moveX = Math.abs(normX) < 0.08 ? 0 : normX;
      mobileInputRef.current.moveZ = Math.abs(normZ) < 0.08 ? 0 : normZ;
      mobileInputRef.current.sprint = sprint;
      setKnob({ x: kx, y: ky, active: true, sprint });
    },
    [clearHoldTimer, mobileInputRef],
  );

  const speedScale = mobileInputRef.current.speedScale ?? 1;

  const speedScale = mobileInputRef.current.speedScale ?? 1;

  return (
    <div
      style={{
        position: "absolute",
        right: 18,
        bottom: 18,
        zIndex: 20,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        userSelect: "none",
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div style={{ width: 156, padding: "8px 10px", borderRadius: 12, background: "rgba(15, 23, 42, 0.86)", border: "1px solid rgba(148,163,184,0.28)", color: "#e2e8f0", backdropFilter: "blur(10px)" }}>
        <label htmlFor="imago-movement-speed" style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 5 }}>
          <span>移动速度倍数</span><strong>{speedScale.toFixed(1)}×</strong>
        </label>
        <input
          id="imago-movement-speed"
          aria-label="移动速度倍数"
          type="range"
          min={0.3}
          max={2.5}
          step={0.1}
          value={speedScale}
          onChange={(e) => { mobileInputRef.current.speedScale = Number(e.target.value); setKnob((prev) => ({ ...prev })); }}
          style={{ width: "100%", accentColor: "#a3e635" }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#94a3b8" }}><span>0.3×</span><span>2.5×</span></div>
      </div>

      <div style={{ width: 156, padding: "8px 10px", borderRadius: 12, background: "rgba(15, 23, 42, 0.86)", border: "1px solid rgba(148,163,184,0.28)", color: "#e2e8f0", backdropFilter: "blur(10px)" }}>
        <label htmlFor="imago-movement-speed" style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 5 }}>
          <span>移动速度倍数</span><strong>{speedScale.toFixed(1)}×</strong>
        </label>
        <input
          id="imago-movement-speed"
          aria-label="移动速度倍数"
          type="range"
          min={0.3}
          max={2.5}
          step={0.1}
          value={speedScale}
          onChange={(e) => { mobileInputRef.current.speedScale = Number(e.target.value); setKnob((prev) => ({ ...prev })); }}
          style={{ width: "100%", accentColor: "#a3e635" }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#94a3b8" }}><span>0.3×</span><span>2.5×</span></div>
      </div>

      {/* Quick PgUp / PgDn click-or-hold buttons */}
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            mobileInputRef.current.flying = true;
            mobileInputRef.current.jumpCharging = true;
            setFlying(true);
            setHoldAction("ascend");
          }}
          onPointerUp={() => {
            mobileInputRef.current.jumpCharging = false;
            setHoldAction("none");
          }}
          onPointerLeave={() => {
            if (holdAction === "ascend") {
              mobileInputRef.current.jumpCharging = false;
              setHoldAction("none");
            }
          }}
          onPointerCancel={() => {
            mobileInputRef.current.jumpCharging = false;
            setHoldAction("none");
          }}
          title="飞翔 / 上升 (键盘 PageUp)"
          style={{
            border: flying ? "1px solid rgba(56,189,248,0.7)" : "1px solid rgba(148,163,184,0.3)",
            borderRadius: 999,
            padding: "3px 9px",
            fontSize: 11,
            fontWeight: 600,
            background: holdAction === "ascend" ? "rgba(56,189,248,0.35)" : "rgba(15, 23, 42, 0.82)",
            color: flying ? "#7dd3fc" : "#e2e8f0",
            backdropFilter: "blur(10px)",
            cursor: "pointer",
          }}
        >
          🪽 PgUp 飞
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            mobileInputRef.current.flyDown = true;
            setHoldAction("descend");
          }}
          onPointerUp={() => {
            mobileInputRef.current.flyDown = false;
            setHoldAction("none");
          }}
          onPointerLeave={() => {
            if (holdAction === "descend") {
              mobileInputRef.current.flyDown = false;
              setHoldAction("none");
            }
          }}
          onPointerCancel={() => {
            mobileInputRef.current.flyDown = false;
            setHoldAction("none");
          }}
          title="下降 / 降落 (键盘 PageDown)"
          style={{
            border: "1px solid rgba(148,163,184,0.3)",
            borderRadius: 999,
            padding: "3px 9px",
            fontSize: 11,
            fontWeight: 600,
            background: holdAction === "descend" ? "rgba(251,146,60,0.35)" : "rgba(15, 23, 42, 0.82)",
            color: "#e2e8f0",
            backdropFilter: "blur(10px)",
            cursor: "pointer",
          }}
        >
          ⬇️ PgDn 降
        </button>
      </div>

      {/* Virtual Joystick Base */}
      <div
        role="application"
        aria-label="桌面端虚拟摇杆（拖动移动，长按飞翔，再长按下降）"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          originRef.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
          pointerIdRef.current = e.pointerId;
          longPressedRef.current = false;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          clearHoldTimer();
          holdTimerRef.current = window.setTimeout(() => {
            longPressedRef.current = true;
            if (!mobileInputRef.current.flying) {
              mobileInputRef.current.flying = true;
              mobileInputRef.current.jumpCharging = true;
              setFlying(true);
              setHoldAction("ascend");
            } else {
              mobileInputRef.current.flyDown = true;
              setHoldAction("descend");
            }
          }, LONG_PRESS_MS);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        onPointerCancel={resetStick}
        style={{
          position: "relative",
          width: 96,
          height: 96,
          borderRadius: "50%",
          background: flying ? "rgba(14, 116, 144, 0.28)" : "rgba(15, 23, 42, 0.65)",
          border: flying
            ? "2px solid rgba(56, 189, 248, 0.8)"
            : knob.active
              ? "2px solid rgba(184, 243, 107, 0.75)"
              : "1.5px solid rgba(148, 163, 184, 0.35)",
          backdropFilter: "blur(10px)",
          boxShadow: flying
            ? "0 0 18px rgba(56, 189, 248, 0.35), 0 8px 22px rgba(0,0,0,0.4)"
            : "0 8px 22px rgba(0,0,0,0.4)",
          touchAction: "none",
          cursor: "grab",
        }}
      >
        {/* Center Knob */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 38,
            height: 38,
            borderRadius: "50%",
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            background:
              holdAction === "ascend"
                ? "linear-gradient(135deg, #38bdf8, #818cf8)"
                : holdAction === "descend"
                  ? "linear-gradient(135deg, #fb923c, #f43f5e)"
                  : flying
                    ? "rgba(56, 189, 248, 0.9)"
                    : knob.sprint
                      ? "rgba(184, 243, 107, 0.95)"
                      : "rgba(226, 232, 240, 0.88)",
            boxShadow: "0 4px 12px rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 15,
            transition: knob.active ? "none" : "transform 140ms ease-out",
          }}
        >
          {holdAction === "descend" ? "⬇️" : flying ? "🪽" : "🕹️"}
        </div>
      </div>

      <span
        style={{
          fontSize: 10,
          color: flying ? "#7dd3fc" : "#cbd5e1",
          background: "rgba(15, 23, 42, 0.72)",
          padding: "2px 7px",
          borderRadius: 999,
          backdropFilter: "blur(6px)",
        }}
      >
        {holdAction === "ascend"
          ? "上升中..."
          : holdAction === "descend"
            ? "下降中..."
            : flying
              ? "飞行中 · 长按下降"
              : "拖动移动 · 长按飞翔"}
      </span>
    </div>
  );
}
