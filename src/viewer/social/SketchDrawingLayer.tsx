import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { SketchPoint2 } from "./sketchModelingCore";

interface SketchDrawingLayerProps {
  active: boolean;
  planeY: number;
  onComplete: (width: number, depth: number, centerX: number, centerZ: number) => void;
  onCancel?: () => void;
}

export function SketchDrawingLayer({
  active,
  planeY,
  onComplete,
  onCancel,
}: SketchDrawingLayerProps) {
  const { camera, gl } = useThree();
  const [start, setStart] = useState<SketchPoint2 | null>(null);
  const [current, setCurrent] = useState<SketchPoint2 | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const drawPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY),
    [planeY],
  );
  const hit = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    if (!active) {
      setStart(null);
      setCurrent(null);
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
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const point = pointFromEvent(event);
      if (!point) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      canvas.setPointerCapture?.(event.pointerId);
      setStart(point);
      setCurrent(point);
    };
    const onMove = (event: PointerEvent) => {
      if (!start) return;
      const point = pointFromEvent(event);
      if (!point) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setCurrent(point);
    };
    const onUp = (event: PointerEvent) => {
      if (!start) return;
      const point = pointFromEvent(event) ?? current ?? start;
      event.preventDefault();
      event.stopImmediatePropagation();
      const width = Math.abs(point.x - start.x);
      const depth = Math.abs(point.z - start.z);
      setStart(null);
      setCurrent(null);
      if (width >= 0.1 && depth >= 0.1) {
        onComplete(width, depth, (point.x + start.x) / 2, (point.z + start.z) / 2);
      }
    };
    const onCancel = () => {
      setStart(null);
      setCurrent(null);
      onCancel?.();
    };
    canvas.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    return () => {
      canvas.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
  }, [active, camera, canvasSizeKey(gl.domElement), current, drawPlane, gl, hit, onCancel, onComplete, pointer, raycaster, start]);

  if (!active || !start || !current) return null;
  const width = Math.abs(current.x - start.x);
  const depth = Math.abs(current.z - start.z);
  const centerX = (current.x + start.x) / 2;
  const centerZ = (current.z + start.z) / 2;
  return (
    <mesh position={[centerX, planeY + 0.025, centerZ]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[Math.max(width, 0.05), Math.max(depth, 0.05)]} />
      <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.95} depthTest={false} />
    </mesh>
  );
}

function canvasSizeKey(canvas: HTMLCanvasElement): string {
  return `${canvas.clientWidth}x${canvas.clientHeight}`;
}
