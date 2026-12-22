import { useEffect, useMemo, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import * as THREE from "three";
import { collectPlacedObjectSnapEdges, collectPlacedObjectSnapVertices, snapSketchPoint, type SketchPoint2, type SketchSnapKind } from "./sketchModelingCore";

interface SketchDrawingLayerProps {
  active: boolean;
  planeY: number;
  shape: "rectangle" | "circle" | "polygon" | "line" | "arc";
  onComplete: (shape: "rectangle" | "circle", width: number, depth: number, centerX: number, centerZ: number) => void;
  onLineComplete?: (start: SketchPoint2, end: SketchPoint2) => void;
  onPolygonComplete?: (points: SketchPoint2[]) => void;
  onArcComplete?: (start: SketchPoint2, through: SketchPoint2, end: SketchPoint2) => void;
  onCancel?: () => void;
  snapPoints?: SketchPoint2[];
}

export function SketchDrawingLayer({
  active,
  planeY,
  shape,
  onComplete,
  onLineComplete,
  onPolygonComplete,
  onArcComplete,
  onCancel,
  snapPoints = [],
}: SketchDrawingLayerProps) {
  const { camera, gl, scene } = useThree();
  const [start, setStart] = useState<SketchPoint2 | null>(null);
  const [current, setCurrent] = useState<SketchPoint2 | null>(null);
  const [snapKind, setSnapKind] = useState<SketchSnapKind>("grid");
  const [polygonPoints, setPolygonPoints] = useState<SketchPoint2[]>([]);
  const [polygonCursor, setPolygonCursor] = useState<SketchPoint2 | null>(null);
  const [arcPoints, setArcPoints] = useState<SketchPoint2[]>([]);
  const [arcCursor, setArcCursor] = useState<SketchPoint2 | null>(null);
  const arcPointsRef = useRef<SketchPoint2[]>([]);
  const polygonPointsRef = useRef<SketchPoint2[]>([]);
  const startRef = useRef<SketchPoint2 | null>(null);
  const currentRef = useRef<SketchPoint2 | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const drawPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY),
    [planeY],
  );
  const hit = useMemo(() => new THREE.Vector3(), []);
  const geometrySnapPoints = useMemo(() => collectPlacedObjectSnapVertices(scene), [scene, snapPoints, active, shape]);
  const geometrySnapEdges = useMemo(() => collectPlacedObjectSnapEdges(scene), [scene, snapPoints, active, shape]);
  const allSnapPoints = useMemo(() => [...snapPoints, ...geometrySnapPoints], [snapPoints, geometrySnapPoints]);

  useEffect(() => {
    if (!active || shape === "polygon" || shape === "arc") {
      startRef.current = null;
      currentRef.current = null;
      setStart(null);
      setCurrent(null);
      setSnapKind("grid");
      return;
    }
    const canvas = gl.domElement;
    const pointFromEvent = (event: PointerEvent): SketchPoint2 | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const intersection = raycaster.ray.intersectPlane(drawPlane, hit);
      return intersection ? { x: intersection.x, z: intersection.z } : null;
    };
    const snapPoint = (point: SketchPoint2, origin: SketchPoint2) => {
      const dx = point.x - origin.x;
      const dz = point.z - origin.z;
      const axisLock = shape === "rectangle"
        ? Math.abs(dx) < 0.12 ? "z" : Math.abs(dz) < 0.12 ? "x" : null
        : null;
      return snapSketchPoint(point, {
        tolerance: 0.18,
        gridSize: 0.25,
        vertices: allSnapPoints,
        edges: geometrySnapEdges,
        axisOrigin: origin,
        axisLock,
      });
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const rawPoint = pointFromEvent(event);
      if (!rawPoint) return;
      const initialSnap = snapPoint(rawPoint, rawPoint);
      const point = initialSnap.point;
      event.preventDefault();
      event.stopImmediatePropagation();
      canvas.setPointerCapture?.(event.pointerId);
      startRef.current = point;
      currentRef.current = point;
      setStart(point);
      setCurrent(point);
      setSnapKind(initialSnap.kind);
    };
    const onMove = (event: PointerEvent) => {
      const activeStart = startRef.current;
      if (!activeStart) return;
      const rawPoint = pointFromEvent(event);
      if (!rawPoint) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const snapped = snapPoint(rawPoint, activeStart);
      currentRef.current = snapped.point;
      setSnapKind(snapped.kind);
      setCurrent(snapped.point);
    };
    const onUp = (event: PointerEvent) => {
      const activeStart = startRef.current;
      if (!activeStart) return;
      const rawPoint = pointFromEvent(event) ?? currentRef.current ?? activeStart;
      const point = snapPoint(rawPoint, activeStart).point;
      event.preventDefault();
      event.stopImmediatePropagation();
      const width = Math.abs(point.x - activeStart.x);
      const depth = Math.abs(point.z - activeStart.z);
      startRef.current = null;
      currentRef.current = null;
      setStart(null);
      setCurrent(null);
      const lineLength = Math.hypot(point.x - activeStart.x, point.z - activeStart.z);
      if (shape === "line") {
        if (lineLength >= 0.1) onLineComplete?.({ ...activeStart }, { ...point });
        return;
      }
      const validSize = shape === "circle"
        ? lineLength >= 0.05
        : width >= 0.1 && depth >= 0.1;
      if (validSize) {
        onComplete(
          shape as "rectangle" | "circle",
          shape === "circle" ? Math.hypot(point.x - activeStart.x, point.z - activeStart.z) * 2 : width,
          shape === "circle" ? Math.hypot(point.x - activeStart.x, point.z - activeStart.z) * 2 : depth,
          shape === "circle" ? activeStart.x : (point.x + activeStart.x) / 2,
          shape === "circle" ? activeStart.z : (point.z + activeStart.z) / 2,
        );
      }
    };
    const handlePointerCancel = () => {
      startRef.current = null;
      currentRef.current = null;
      setStart(null);
      setCurrent(null);
      onCancel?.();
    };
    canvas.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", handlePointerCancel, true);
    return () => {
      canvas.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", handlePointerCancel, true);
    };
  }, [active, camera, drawPlane, gl, hit, onCancel, onComplete, onLineComplete, pointer, raycaster, shape, snapPoints]);


  useEffect(() => {
    if (!active || shape !== "polygon") {
      polygonPointsRef.current = [];
      setPolygonPoints([]);
      setPolygonCursor(null);
      return;
    }
    const canvas = gl.domElement;
    const pointFromEvent = (event: PointerEvent): SketchPoint2 | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const intersection = raycaster.ray.intersectPlane(drawPlane, hit);
      return intersection ? { x: intersection.x, z: intersection.z } : null;
    };
    const snap = (point: SketchPoint2) => snapSketchPoint(point, {
      tolerance: 0.18,
      gridSize: 0.25,
      vertices: allSnapPoints,
      edges: geometrySnapEdges,
    }).point;
    const finish = () => {
      const points = polygonPointsRef.current;
      if (points.length < 3) return;
      onPolygonComplete?.(points.map(point => ({ ...point })));
      polygonPointsRef.current = [];
      setPolygonPoints([]);
      setPolygonCursor(null);
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const raw = pointFromEvent(event);
      if (!raw) return;
      const point = snap(raw);
      const points = polygonPointsRef.current;
      if (points.length >= 3 && Math.hypot(point.x - points[0]!.x, point.z - points[0]!.z) <= 0.3) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish();
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      const isDoubleClick = event.detail >= 2;
      const isDuplicateOfLast = points.length > 0
        && Math.hypot(point.x - points[points.length - 1]!.x, point.z - points[points.length - 1]!.z) <= 0.02;
      const next = isDuplicateOfLast ? points : [...points, point];
      polygonPointsRef.current = next;
      setPolygonPoints(next);
      setPolygonCursor(point);
      if (isDoubleClick && next.length >= 3) finish();
    };
    const onMove = (event: PointerEvent) => {
      if (polygonPointsRef.current.length === 0) return;
      const raw = pointFromEvent(event);
      if (raw) setPolygonCursor(snap(raw));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        const next = polygonPointsRef.current.slice(0, -1);
        polygonPointsRef.current = next;
        setPolygonPoints(next);
      } else if (event.key === "Escape") {
        polygonPointsRef.current = [];
        setPolygonPoints([]);
        setPolygonCursor(null);
        onCancel?.();
      }
    };
    canvas.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      canvas.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active, shape, gl, pointer, raycaster, camera, drawPlane, hit, allSnapPoints, geometrySnapEdges, onPolygonComplete, onCancel]);


  useEffect(() => {
    if (!active || shape !== "arc") {
      arcPointsRef.current = []; setArcPoints([]); setArcCursor(null); return;
    }
    const canvas = gl.domElement;
    const pointFromEvent = (event: PointerEvent): SketchPoint2 | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const intersection = raycaster.ray.intersectPlane(drawPlane, hit);
      return intersection ? { x: intersection.x, z: intersection.z } : null;
    };
    const snap = (point: SketchPoint2, origin?: SketchPoint2) => snapSketchPoint(point, {
      tolerance: 0.18, gridSize: 0.25, vertices: allSnapPoints, edges: geometrySnapEdges,
      ...(origin ? { axisOrigin: origin } : {}),
    }).point;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const raw = pointFromEvent(event); if (!raw) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const previous = arcPointsRef.current;
      const point = snap(raw, previous[0]);
      if (previous.length < 2) {
        if (previous.length === 1 && Math.hypot(point.x - previous[0]!.x, point.z - previous[0]!.z) <= 0.05) return;
        const next = [...previous, point]; arcPointsRef.current = next; setArcPoints(next); setArcCursor(point);
      } else {
        onArcComplete?.({ ...previous[0]! }, { ...previous[1]! }, { ...point });
        arcPointsRef.current = []; setArcPoints([]); setArcCursor(null);
      }
    };
    const onMove = (event: PointerEvent) => {
      if (!arcPointsRef.current.length) return;
      const raw = pointFromEvent(event);
      if (raw) setArcCursor(snap(raw, arcPointsRef.current[0]));
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); arcPointsRef.current = []; setArcPoints([]); setArcCursor(null); onCancel?.();
      } else if (event.key === "Backspace") {
        event.preventDefault(); const next = arcPointsRef.current.slice(0, -1);
        arcPointsRef.current = next; setArcPoints(next); setArcCursor(next[next.length - 1] ?? null);
      }
    };
    canvas.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      canvas.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active, shape, gl, pointer, raycaster, camera, drawPlane, hit, allSnapPoints, geometrySnapEdges, onArcComplete, onCancel]);

  if (active && shape === "arc") {
    const points = arcPoints.length === 2 && arcCursor ? [...arcPoints, arcCursor] : arcPoints;
    const [a, b, c] = points;
    let preview: [number, number, number][] = points.map(p => [p.x, planeY + 0.04, p.z]);
    if (a && b && c) {
      const d = 2 * (a.x * (b.z-c.z) + b.x * (c.z-a.z) + c.x * (a.z-b.z));
      if (Math.abs(d) > 1e-6) {
        const aa=a.x*a.x+a.z*a.z, bb=b.x*b.x+b.z*b.z, cc=c.x*c.x+c.z*c.z;
        const cx=(aa*(b.z-c.z)+bb*(c.z-a.z)+cc*(a.z-b.z))/d;
        const cz=(aa*(c.x-b.x)+bb*(a.x-c.x)+cc*(b.x-a.x))/d;
        const start=Math.atan2(a.z-cz,a.x-cx), mid=Math.atan2(b.z-cz,b.x-cx), end=Math.atan2(c.z-cz,c.x-cx);
        const tau=Math.PI*2, positive=(v:number)=>(v%tau+tau)%tau;
        const ccw=positive(end-start), sweep=positive(mid-start)<=ccw?ccw:ccw-tau;
        const radius=Math.hypot(a.x-cx,a.z-cz);
        preview=Array.from({length:33},(_,i)=>{const angle=start+sweep*i/32;return [cx+Math.cos(angle)*radius,planeY+0.04,cz+Math.sin(angle)*radius];});
      }
    }
    return <group>
      {preview.length>1 && <Line points={preview} color="#38bdf8" lineWidth={2} depthTest={false}/>}
      {arcPoints.map((p,i)=><mesh key={i} position={[p.x,planeY+0.05,p.z]}><sphereGeometry args={[0.07,8,8]}/><meshBasicMaterial color="#38bdf8" depthTest={false}/></mesh>)}
      {arcPoints.length>0 && <Html position={[arcPoints[0]!.x,planeY+0.2,arcPoints[0]!.z]} center style={{pointerEvents:"none",whiteSpace:"nowrap"}}>
        <div style={{padding:"4px 7px",borderRadius:4,background:"rgba(10, 20, 34, 0.9)",border:"1px solid #38bdf8",color:"#e0f2fe",fontSize:11}}>
          圆弧：依次点击起点、弧线上一点、终点 · Backspace 撤销 · Esc 取消
        </div>
      </Html>}
    </group>;
  }
  if (active && shape === "polygon") {
    const visiblePoints = polygonCursor && polygonPoints.length > 0
      ? [...polygonPoints, polygonCursor]
      : polygonPoints;
    const linePoints = visiblePoints.map(point => [point.x, planeY + 0.035, point.z] as [number, number, number]);
    return (
      <group>
        {visiblePoints.length > 1 && (
          <Line points={linePoints} color="#38bdf8" lineWidth={1} depthTest={false} />
        )}
        {polygonPoints.map((point, index) => (
          <mesh key={index} position={[point.x, planeY + 0.04, point.z]}>
            <sphereGeometry args={[0.07, 8, 8]} />
            <meshBasicMaterial color="#38bdf8" depthTest={false} />
          </mesh>
        ))}
        {polygonPoints.length > 0 && (
          <Html position={[polygonPoints[0]!.x, planeY + 0.2, polygonPoints[0]!.z]} center
            style={{ pointerEvents: "none", whiteSpace: "nowrap" }}>
            <div style={{ padding: "4px 7px", borderRadius: 4, background: "rgba(10, 20, 34, 0.9)", border: "1px solid #38bdf8", color: "#e0f2fe", fontSize: 11 }}>
              多边形：{polygonPoints.length} 个顶点 · 点击添加 · Enter / 双击 / 点击起点闭合 · Backspace 撤销
            </div>
          </Html>
        )}
      </group>
    );
  }
  if (!active || !start || !current) return null;
  const radius = Math.hypot(current.x - start.x, current.z - start.z);
  if (shape === "line") {
    const linePoints: [number, number, number][] = [
      [start.x, planeY + 0.04, start.z], [current.x, planeY + 0.04, current.z],
    ];
    return <group>
      <Line points={linePoints} color="#38bdf8" lineWidth={2} depthTest={false} />
      <Html position={[(start.x + current.x) / 2, planeY + 0.18, (start.z + current.z) / 2]} center distanceFactor={12} style={{ pointerEvents: "none", whiteSpace: "nowrap" }}>
        <div style={{ padding: "4px 7px", borderRadius: 4, background: "rgba(10, 20, 34, 0.9)", border: "1px solid #38bdf8", color: "#e0f2fe", fontSize: 11, fontFamily: "monospace" }}>
          线长 {radius.toFixed(2)} m · {snapKind} · 默认厚度 0.10 m
        </div>
      </Html>
    </group>;
  }
  const width = shape === "circle" ? radius * 2 : Math.abs(current.x - start.x);
  const depth = shape === "circle" ? radius * 2 : Math.abs(current.z - start.z);
  const centerX = shape === "circle" ? start.x : (current.x + start.x) / 2;
  const centerZ = shape === "circle" ? start.z : (current.z + start.z) / 2;
  return (
    <group position={[centerX, planeY + 0.025, centerZ]}>
      {shape === "circle" ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[Math.max(radius, 0.05), 48]} />
          <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.95} depthTest={false} />
        </mesh>
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[Math.max(width, 0.05), Math.max(depth, 0.05)]} />
          <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.95} depthTest={false} />
        </mesh>
      )}
      <Html position={[0, 0.04, 0]} center distanceFactor={12} style={{ pointerEvents: "none", whiteSpace: "nowrap" }}>
        <div style={{ padding: "4px 7px", borderRadius: 4, background: "rgba(10, 20, 34, 0.9)", border: "1px solid #38bdf8", color: "#e0f2fe", fontSize: 11, fontFamily: "monospace" }}>
          {shape === "circle" ? `直径 ${width.toFixed(2)} m` : `${width.toFixed(2)} × ${depth.toFixed(2)} m`} · {snapKind}
        </div>
      </Html>
    </group>
  );
}

