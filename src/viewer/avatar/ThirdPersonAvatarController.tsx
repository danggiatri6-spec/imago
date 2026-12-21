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
import type { AvatarAccessoryId, OutfitThemeId } from "./freeAvatarCatalogue";
import { VrmAvatar } from "./VrmAvatar";
import { chooseNextStandIndex, flightPhaseToDefaultMotion, resolveDefaultAvatarGesture, resolveSlFlightPhase } from "./core/slDefaultMotion";

export interface ThirdPersonAvatarControllerProps {
  active: boolean;
  spawnPoint: SceneVector3;
  bounds?: WorldBounds;
  primitives: ScenePrimitiveSpec[];
  avatarPosRef?: MutableRefObject<THREE.Vector3>;
  sampleGroundHeight?: (x: number, z: number) => number;
  vrmUrl?: string | null;
  vrmaUrl?: string | null;
  vrmaPlaying?: boolean;
  outfitTheme?: OutfitThemeId;
  accessories?: AvatarAccessoryId[];
  manualGesture: AvatarGesturePreset;
  expression: AvatarExpressionPreset;
  reducedMotion?: boolean;
  onProximityChange?: (target: ScenePrimitiveSpec | null) => void;
  onInteract?: (target: ScenePrimitiveSpec) => void;
  onMetaLoaded?: (meta: VrmMetaSummary | null) => void;
  onVrmStateChange?: (state: AssetLoadState, error?: string) => void;
  onVrmaStateChange?: (state: AssetLoadState, clipName?: string, error?: string) => void;
}

type InputFlags = Record<Exclude<MovementAction, "interact" | "toggleFly">, boolean>;

function createEmptyInput(): InputFlags {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
    sprint: false,
    flyUp: false,
    flyDown: false,
  };
}

import { SL_SPRINT_MULTIPLIER, SL_WALK_SPEED } from "../physics/slScaleStandard";

const WALK_SPEED = SL_WALK_SPEED; // 3.2 m/s (Second Life standard walk)
const SPRINT_MULTIPLIER = SL_SPRINT_MULTIPLIER; // 5.13 m/s (Second Life standard run)
const TURN_SPEED = 2.0;

/**
 * Third-person Avatar controller with smooth follow camera, terrain-following feet,
 * WASD movement, ArrowLeft/ArrowRight rotation, AABB obstacle sliding, and VRM/Outfit/VRMA support.
 */
export function ThirdPersonAvatarController({
  active,
  spawnPoint,
  bounds,
  primitives,
  avatarPosRef,
  sampleGroundHeight,
  vrmUrl,
  vrmaUrl,
  vrmaPlaying = true,
  outfitTheme = "original",
  accessories = [],
  manualGesture,
  expression,
  reducedMotion = false,
  onProximityChange,
  onInteract,
  onMetaLoaded,
  onVrmStateChange,
  onVrmaStateChange,
}: ThirdPersonAvatarControllerProps) {
  const { camera } = useThree();
  const avatarGroupRef = useRef<THREE.Group>(null);
  const inputRef = useRef<InputFlags>(createEmptyInput());
  const yawRef = useRef(0);
  const posRef = useRef<THREE.Vector3>(new THREE.Vector3(spawnPoint.x, spawnPoint.y, spawnPoint.z));
  const nearestRef = useRef<ScenePrimitiveSpec | null>(null);
  const [locomotionGesture, setLocomotionGesture] = useState<AvatarGesturePreset>("idle");
  const flightEnabledRef = useRef(false);
  const flightPhaseRef = useRef<import("./core/slDefaultMotion").SlFlightPhase>("grounded");
  const verticalVelocityRef = useRef(0);
  const landingUntilRef = useRef(0);
  const [flightGesture, setFlightGesture] = useState<AvatarGesturePreset | null>(null);
  const [standVariant, setStandVariant] = useState(0);
  const nextStandAtRef = useRef(0);
  const lastLocomotionRef = useRef<AvatarGesturePreset>("idle");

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
      if (action === "toggleFly") {
        flightEnabledRef.current = !flightEnabledRef.current;
        if (!flightEnabledRef.current && verticalVelocityRef.current > 0) verticalVelocityRef.current = 0;
        return;
      }
      if (action === "flyUp" || action === "flyDown") {
        event.preventDefault();
        inputRef.current[action] = true;
        return;
      }
      inputRef.current[action] = true;
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const action = mapKeyCodeToAction(event.code);
      if (!action || action === "interact" || action === "toggleFly") return;
      inputRef.current[action] = false;
    };

    const handleBlur = () => {
      inputRef.current = createEmptyInput();
      flightEnabledRef.current = false;
      verticalVelocityRef.current = 0;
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
    if (locomotionGesture === "idle" && flightPhaseRef.current === "grounded") {
      if (nextStandAtRef.current === 0) {
        nextStandAtRef.current = _.clock.elapsedTime + 8 + Math.random() * 8;
      } else if (_.clock.elapsedTime >= nextStandAtRef.current) {
        setStandVariant((current) => chooseNextStandIndex(current));
        nextStandAtRef.current = _.clock.elapsedTime + 8 + Math.random() * 8;
      }
    } else {
      nextStandAtRef.current = _.clock.elapsedTime + 8 + Math.random() * 8;
    }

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
    if (isMoving) {
      moveVec.current.normalize();
      const speed = WALK_SPEED * (input.sprint ? SPRINT_MULTIPLIER : 1);
      const nextX = posRef.current.x + moveVec.current.x * speed * clampedDelta;
      const nextZ = posRef.current.z + moveVec.current.z * speed * clampedDelta;

      const resolved = resolvePlayerMovement(
        { x: posRef.current.x, y: 0, z: posRef.current.z },
        { x: nextX, y: 0, z: nextZ },
        primitives,
        bounds,
      );
      posRef.current.x = resolved.x;
      posRef.current.z = resolved.z;
    }

    // SL flight: F toggles flight, Space ascends, C descends. Releasing the
    // flight toggle applies gravity and transitions through a soft landing.
    const groundY = sampleGroundHeight
      ? Math.max(-0.55, sampleGroundHeight(posRef.current.x, posRef.current.z))
      : spawnPoint.y;
    if (flightEnabledRef.current) {
      verticalVelocityRef.current = input.flyUp ? 2.8 : input.flyDown ? -2.8 : 0;
      posRef.current.y += verticalVelocityRef.current * clampedDelta;
    } else if (posRef.current.y > groundY + 0.025) {
      verticalVelocityRef.current -= 9.8 * clampedDelta;
      posRef.current.y = Math.max(groundY, posRef.current.y + verticalVelocityRef.current * clampedDelta);
      if (posRef.current.y <= groundY + 0.001) verticalVelocityRef.current = 0;
    } else {
      posRef.current.y += (groundY - posRef.current.y) * Math.min(1, clampedDelta * 14);
      verticalVelocityRef.current = 0;
    }

    const airborne = flightEnabledRef.current || posRef.current.y > groundY + 0.04;
    const nextFlightPhase = resolveSlFlightPhase({
      airborne,
      verticalVelocity: verticalVelocityRef.current,
      verticalDisplacement: posRef.current.y - groundY,
      horizontalSpeed: isMoving ? WALK_SPEED * (input.sprint ? SPRINT_MULTIPLIER : 1) : 0,
      previousPhase: flightPhaseRef.current,
    });
    flightPhaseRef.current = nextFlightPhase;
    if (nextFlightPhase === "landing") {
      landingUntilRef.current = Math.max(landingUntilRef.current, _.clock.elapsedTime + 0.45);
    }
    const nextFlightGesture: AvatarGesturePreset | null =
      nextFlightPhase === "landing" || (landingUntilRef.current > _.clock.elapsedTime && !airborne)
        ? "soft-land"
        : flightPhaseToDefaultMotion(nextFlightPhase) as AvatarGesturePreset | null;
    if (nextFlightGesture !== flightGesture) setFlightGesture(nextFlightGesture);
    if (!airborne && landingUntilRef.current <= _.clock.elapsedTime) {
      flightPhaseRef.current = "grounded";
      if (flightGesture !== null) setFlightGesture(null);
    }

    const nextLocomotion: AvatarGesturePreset = isMoving
      ? input.sprint
        ? "run"
        : "walk"
      : input.turnLeft
        ? "turn-left"
        : input.turnRight
          ? "turn-right"
          : "idle";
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

  const activeGesture = resolveDefaultAvatarGesture(
    flightGesture,
    manualGesture,
    (locomotionGesture === "idle" ? "stand" : locomotionGesture) as import("./core/slDefaultMotion").SlDefaultMotionState,
  ) as AvatarGesturePreset;

  return (
    <group
      ref={avatarGroupRef}
      position={[spawnPoint.x, spawnPoint.y, spawnPoint.z]}
      name="PlayerAvatarRoot"
    >
      <VrmAvatar
        vrmUrl={vrmUrl}
        vrmaUrl={vrmaUrl}
        vrmaPlaying={vrmaPlaying}
        outfitTheme={outfitTheme}
        accessories={accessories}
        gesture={activeGesture}
        expression={expression}
        reducedMotion={reducedMotion}
        standVariant={standVariant}
        onMetaLoaded={onMetaLoaded}
        onStateChange={onVrmStateChange}
        onVrmaStateChange={onVrmaStateChange}
      />
    </group>
  );
}
