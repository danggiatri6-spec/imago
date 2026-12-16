import { type MutableRefObject, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import type { ScenePrimitiveSpec, WorldBounds } from "../../types";
import { mapKeyCodeToAction, shouldIgnoreKeyboardEvent, type MovementAction } from "../controls/keymap";
import {
  DEFAULT_WORLD_BOUNDS,
  findNearestInteractivePrimitive,
  resolvePlayerMovement,
} from "../physics/bounds";

export interface FirstPersonControllerProps {
  active: boolean;
  bounds?: WorldBounds;
  primitives: ScenePrimitiveSpec[];
  avatarPosRef?: MutableRefObject<THREE.Vector3>;
  onLockChange?: (locked: boolean) => void;
  onProximityChange?: (primitive: ScenePrimitiveSpec | null) => void;
  onInteract?: (primitive: ScenePrimitiveSpec) => void;
}

const WALK_SPEED = 2.3;
const SPRINT_MULTIPLIER = 1.75;
const TURN_SPEED = 1.9;

export function FirstPersonController({
  active,
  bounds = DEFAULT_WORLD_BOUNDS,
  primitives,
  avatarPosRef,
  onLockChange,
  onProximityChange,
  onInteract,
}: FirstPersonControllerProps) {
  const { camera } = useThree();
  const pressedRef = useRef<Set<MovementAction>>(new Set());
  const nearestRef = useRef<ScenePrimitiveSpec | null>(null);
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!active) {
      pressedRef.current.clear();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreKeyboardEvent(event.target)) return;
      const action = mapKeyCodeToAction(event.code);
      if (!action) return;
      if (action === "interact") {
        if (nearestRef.current) {
          onInteract?.(nearestRef.current);
        }
        return;
      }
      if (event.code.startsWith("Arrow")) {
        event.preventDefault();
      }
      pressedRef.current.add(action);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const action = mapKeyCodeToAction(event.code);
      if (action) {
        pressedRef.current.delete(action);
      }
    };

    const handleBlur = () => {
      pressedRef.current.clear();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      pressedRef.current.clear();
    };
  }, [active, onInteract]);

  useFrame((_state, delta) => {
    if (!active) return;

    const pressed = pressedRef.current;
    const clampedDelta = Math.min(delta, 0.1);
    const turnAmount = TURN_SPEED * clampedDelta;

    if (pressed.has("turnLeft")) {
      camera.rotation.order = "YXZ";
      camera.rotation.y += turnAmount;
    }
    if (pressed.has("turnRight")) {
      camera.rotation.order = "YXZ";
      camera.rotation.y -= turnAmount;
    }

    const speed = WALK_SPEED * (pressed.has("sprint") ? SPRINT_MULTIPLIER : 1) * clampedDelta;

    camera.getWorldDirection(forwardVec.current);
    forwardVec.current.y = 0;
    if (forwardVec.current.lengthSq() > 0) {
      forwardVec.current.normalize();
    }
    rightVec.current.crossVectors(forwardVec.current, camera.up).normalize();

    moveVec.current.set(0, 0, 0);
    if (pressed.has("forward")) moveVec.current.add(forwardVec.current);
    if (pressed.has("backward")) moveVec.current.sub(forwardVec.current);
    if (pressed.has("right")) moveVec.current.add(rightVec.current);
    if (pressed.has("left")) moveVec.current.sub(rightVec.current);

    if (avatarPosRef) {
      avatarPosRef.current.set(camera.position.x, 0, camera.position.z);
    }
    if (moveVec.current.lengthSq() > 0) {
      moveVec.current.normalize().multiplyScalar(speed);
      const next = resolvePlayerMovement(
        { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        {
          x: camera.position.x + moveVec.current.x,
          y: camera.position.y,
          z: camera.position.z + moveVec.current.z,
        },
        primitives,
        bounds,
      );
      camera.position.set(next.x, next.y, next.z);
    }

    const nearest = findNearestInteractivePrimitive(
      { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      primitives,
    );
    if (nearest?.id !== nearestRef.current?.id) {
      nearestRef.current = nearest;
      onProximityChange?.(nearest);
    }
  });

  if (!active) return null;

  return (
    <PointerLockControls
      onLock={() => onLockChange?.(true)}
      onUnlock={() => onLockChange?.(false)}
    />
  );
}
