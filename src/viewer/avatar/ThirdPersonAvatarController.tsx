import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type {
  AssetLoadState,
  AvatarExpressionPreset,
  AvatarGesturePreset,
  ScenePrimitiveSpec,
  SceneVector3,
  VrmMetaSummary,
  WorldBounds,
} from "../../types";
import {
  mapKeyCodeToAction,
  type MovementAction,
  shouldIgnoreKeyboardEvent,
} from "../controls/keymap";
import {
  findNearestInteractivePrimitive,
  resolvePlayerMovement,
} from "../physics/bounds";
import { SL_SPRINT_MULTIPLIER, SL_WALK_SPEED } from "../physics/slScaleStandard";
import {
  createAvatarDefaultMachineState,
  stepAvatarDefaultStateMachine,
  type AvatarDefaultStateId,
} from "./core/avatarDefaultStateMachine";
import type { AvatarAccessoryId, OutfitThemeId } from "./freeAvatarCatalogue";
import { VrmAvatar } from "./VrmAvatar";

export interface ThirdPersonAvatarControllerProps {
  active: boolean;
  spawnPoint: SceneVector3;
  bounds?: WorldBounds;
  primitives: ScenePrimitiveSpec[];
  avatarPosRef?: MutableRefObject<THREE.Vector3>;
  sampleGroundHeight?: (x: number, z: number) => number;
  vrmUrl?: string | null;
  outfitTheme?: OutfitThemeId;
  accessories?: AvatarAccessoryId[];
  manualGesture: AvatarGesturePreset;
  expression: AvatarExpressionPreset;
  reducedMotion?: boolean;
  isTalking?: boolean;
  onDefaultStateChange?: (stateId: AvatarDefaultStateId) => void;
  onProximityChange?: (target: ScenePrimitiveSpec | null) => void;
  onInteract?: (target: ScenePrimitiveSpec) => void;
  onMetaLoaded?: (meta: VrmMetaSummary | null) => void;
  onVrmStateChange?: (state: AssetLoadState, error?: string) => void;
}

type InputFlags = Record<Exclude<MovementAction, "interact">, boolean>;

function createEmptyInput(): InputFlags {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
    sprint: false,
  };
}

const WALK_SPEED = SL_WALK_SPEED; // 3.2 m/s (Second Life standard walk)
const SPRINT_MULTIPLIER = SL_SPRINT_MULTIPLIER; // 5.13 m/s (Second Life standard run)
const TURN_SPEED = 2.0;

function mapDefaultStateToGesture(stateId: AvatarDefaultStateId, isSprinting: boolean): AvatarGesturePreset {
  switch (stateId) {
    case "sit":
    case "sit-ground":
      return "sit";
    case "walk":
      return isSprinting ? "run" : "walk";
    case "fly":
    case "fly-slow":
      return "fly";
    case "hover":
    case "hover-up":
    case "hover-down":
      return "hover";
    default:
      return "idle";
  }
}

/**
 * Third-person Avatar controller with smooth follow camera, terrain-following feet,
 * WASD movement, ArrowLeft/ArrowRight rotation, AABB obstacle sliding,
 * SL default-behavior state machine (4-Stand rotation, FlySlow, Hover Up/Down, Land/Soft Land, Sit/Talk/Turn),
 * and SL/MakeHuman avatar support.
 */
export function ThirdPersonAvatarController({
  active,
  spawnPoint,
  bounds,
  primitives,
  avatarPosRef,
  sampleGroundHeight,
  vrmUrl,
  outfitTheme = "original",
  accessories = [],
  manualGesture,
  expression,
  reducedMotion = false,
  isTalking = false,
  onDefaultStateChange,
  onProximityChange,
  onInteract,
  onMetaLoaded,
  onVrmStateChange,
}: ThirdPersonAvatarControllerProps) {
  const { camera } = useThree();
  const avatarGroupRef = useRef<THREE.Group>(null);
  const inputRef = useRef<InputFlags>(createEmptyInput());
  const yawRef = useRef(0);
  const posRef = useRef<THREE.Vector3>(new THREE.Vector3(spawnPoint.x, spawnPoint.y, spawnPoint.z));
  const nearestRef = useRef<ScenePrimitiveSpec | null>(null);
  const [locomotionGesture, setLocomotionGesture] = useState<AvatarGesturePreset>("idle");
  const lastLocomotionRef = useRef<AvatarGesturePreset>("idle");

  // SL Default Behavior State Machine refs
  const defaultMachineRef = useRef(createAvatarDefaultMachineState(0));
  const prevGroundedRef = useRef(true);
  const prevYRef = useRef(spawnPoint.y);

  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());
  const desiredCamPos = useRef(new THREE.Vector3());
  const lookTarget = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!active) {
      inputRef.current = createEmptyInput();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreKeyboardEvent(event.target)) return;
      const action = mapKeyCodeToAction(event.code);
      if (!action) return;
      if (action === "interact") {
        if (nearestRef.current) onInteract?.(nearestRef.current);
        return;
      }
      inputRef.current[action] = true;
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const action = mapKeyCodeToAction(event.code);
      if (!action || action === "interact") return;
      inputRef.current[action] = false;
    };

    const handleBlur = () => {
      inputRef.current = createEmptyInput();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [active, onInteract]);

  useFrame((_, delta) => {
    if (!active) return;
    const clampedDelta = Math.min(delta, 0.1);
    const input = inputRef.current;

    if (input.turnLeft) yawRef.current += TURN_SPEED * clampedDelta;
    if (input.turnRight) yawRef.current -= TURN_SPEED * clampedDelta;

    const yaw = yawRef.current;
    forwardVec.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    rightVec.current.set(Math.cos(yaw), 0, -Math.sin(yaw));
    moveVec.current.set(0, 0, 0);

    if (input.forward) moveVec.current.add(forwardVec.current);
    if (input.backward) moveVec.current.sub(forwardVec.current);
    if (input.right) moveVec.current.add(rightVec.current);
    if (input.left) moveVec.current.sub(rightVec.current);

    const isMoving = moveVec.current.lengthSq() > 0;
    let horizontalSpeed = 0;
    if (isMoving) {
      moveVec.current.normalize();
      horizontalSpeed = WALK_SPEED * (input.sprint ? SPRINT_MULTIPLIER : 1);
      const nextX = posRef.current.x + moveVec.current.x * horizontalSpeed * clampedDelta;
      const nextZ = posRef.current.z + moveVec.current.z * horizontalSpeed * clampedDelta;

      const resolved = resolvePlayerMovement(
        { x: posRef.current.x, y: 0, z: posRef.current.z },
        { x: nextX, y: 0, z: nextZ },
        primitives,
        bounds,
      );
      posRef.current.x = resolved.x;
      posRef.current.z = resolved.z;
    }

    const prevY = prevYRef.current;
    // Follow sculpted SL terrain elevation cleanly (wadeable in shallow water)
    if (sampleGroundHeight) {
      const groundY = Math.max(-0.55, sampleGroundHeight(posRef.current.x, posRef.current.z));
      posRef.current.y += (groundY - posRef.current.y) * Math.min(1, clampedDelta * 14);
    }
    const verticalSpeed = clampedDelta > 0 ? (posRef.current.y - prevY) / clampedDelta : 0;
    prevYRef.current = posRef.current.y;

    const isFlying = manualGesture === "fly" || manualGesture === "hover";
    const isSitting = manualGesture === "sit";
    const isGrounded = !isFlying;
    const justLandedImpactSpeed =
      !prevGroundedRef.current && isGrounded ? Math.max(1.5, Math.abs(verticalSpeed)) : 0;
    prevGroundedRef.current = isGrounded;

    const turningDirection: -1 | 0 | 1 = input.turnLeft ? -1 : input.turnRight ? 1 : 0;
    const prevDefaultState = defaultMachineRef.current.activeState;
    const nextMachine = stepAvatarDefaultStateMachine(defaultMachineRef.current, {
      isFlying,
      isGrounded,
      isSitting,
      isTalking,
      horizontalSpeed,
      verticalSpeed,
      turningDirection,
      justLandedImpactSpeed,
      nowMs: typeof performance !== "undefined" ? performance.now() : Date.now(),
    });
    defaultMachineRef.current = nextMachine;
    if (nextMachine.activeState !== prevDefaultState) {
      onDefaultStateChange?.(nextMachine.activeState);
    }

    const nextLocomotion = mapDefaultStateToGesture(nextMachine.activeState, input.sprint);
    if (nextLocomotion !== lastLocomotionRef.current) {
      lastLocomotionRef.current = nextLocomotion;
      setLocomotionGesture(nextLocomotion);
    }

    if (avatarPosRef) {
      avatarPosRef.current.copy(posRef.current);
    }
    if (avatarGroupRef.current) {
      avatarGroupRef.current.position.copy(posRef.current);
      avatarGroupRef.current.rotation.y = yaw;
    }

    const camDist = 4.2;
    const camHeight = 2.2;
    desiredCamPos.current.set(
      posRef.current.x + Math.sin(yaw) * camDist,
      posRef.current.y + camHeight,
      posRef.current.z + Math.cos(yaw) * camDist,
    );
    const lerpAlpha = reducedMotion ? 1 : 1 - Math.exp(-8 * clampedDelta);
    camera.position.lerp(desiredCamPos.current, lerpAlpha);
    lookTarget.current.set(posRef.current.x, posRef.current.y + 1.35, posRef.current.z);
    camera.lookAt(lookTarget.current);

    const nearest = findNearestInteractivePrimitive(
      { x: posRef.current.x, y: posRef.current.y + 1.2, z: posRef.current.z },
      primitives,
    );
    if (nearest?.id !== nearestRef.current?.id) {
      nearestRef.current = nearest;
      onProximityChange?.(nearest);
    }
  });

  // Preserve higher-priority manual gestures (e.g. sit) when idle, while allowing locomotion when standing
  const activeGesture: AvatarGesturePreset =
    manualGesture === "sit"
      ? "sit"
      : locomotionGesture !== "idle"
        ? locomotionGesture
        : manualGesture;

  return (
    <group
      ref={avatarGroupRef}
      position={[spawnPoint.x, spawnPoint.y, spawnPoint.z]}
      name="PlayerAvatarRoot"
    >
      <VrmAvatar
        vrmUrl={vrmUrl}
        outfitTheme={outfitTheme}
        accessories={accessories}
        gesture={activeGesture}
        expression={expression}
        reducedMotion={reducedMotion}
        onMetaLoaded={onMetaLoaded}
        onStateChange={onVrmStateChange}
      />
    </group>
  );
}
