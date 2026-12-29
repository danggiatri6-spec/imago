import { type ComponentRef, type MutableRefObject, useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Html, OrbitControls } from "@react-three/drei";
import type {
  AssetLoadState,
  AvatarExpressionPreset,
  AvatarGesturePreset,
  ScenePrimitiveSpec,
  SceneVector3,
  VrmMetaSummary,
  WorldBounds,
} from "../../types";
import { classifyVrmWearableMesh, type AvatarAccessoryId, type OutfitThemeId, type VrmNativeWearableMesh } from "../avatar/freeAvatarCatalogue";
import { VrmAvatar } from "../avatar/VrmAvatar";
import type { AvatarStyleConfig } from "../avatar/avatarStyleConverter";
import type { RuthMaxVariant } from "../avatar/ruthMaxAvatarLoader";
import type { VrmLiveFaceState } from "../avatar/expressionPackLibrary";
import type { MobileTouchInputState } from "../controls/MobileTouchOverlay";
import {
  createForwardDoubleTapTracker,
  mapKeyCodeToAction,
  type MovementAction,
  shouldIgnoreKeyboardEvent,
} from "../controls/keymap";
import {
  computeWaterMovementModifier,
  type DynamicCollider,
  findNearestInteractivePrimitive,
  resolvePlayerMovement,
  resolveTerrainStep,
} from "../physics/bounds";
import { extractSceneCollisionData, sampleWalkableStepHeight, type StepSurfaceBox } from "../physics/sceneColliders";
import { collectWalkableMeshes, computeWalkableTopY, resolveWalkableMeshWallSlide, sampleWalkableMeshGround } from "../physics/walkableMeshSurface";
import { showroomStore } from "../store/useShowroomStore";
import {
  clampFlyAltitude,
  computeChatFaceFocusPose,
  computeAppearanceEditFocusPose,
  computeFlyVerticalSpeed,
  MAX_FLY_ALTITUDE_METERS,
  computeFollowCameraPose,
  type FollowPreset,
  type AppearanceEditFocus,
  MOUSELOOK_ZOOM_THRESHOLD,
  type ScriptedCameraParams,
  type SlCameraMode,
  stepSpringArmDistance,
} from "./slCamera";

export interface SlCameraControllerProps {
  cameraMode: SlCameraMode;
  followPreset: FollowPreset;
  altZoomTarget: SceneVector3;
  scriptedShot: ScriptedCameraParams;
  flycamSpeed: number;
  flycamSmoothing: number;
  isSculpting: boolean;
  captureActive?: boolean;
  spawnPoint: SceneVector3;
  teleportRequest?: { x: number; z: number; yaw?: number; nonce: number } | null;
  personalSpaceBubble?: boolean;
  topDownBuildFocus?: { x: number; y: number; z: number; tilted: boolean } | null;
  chatFaceFocusTarget?: { name: string; x: number; y: number; z: number } | null;
  appearanceEditFocus?: AppearanceEditFocus | null;
  mobileInputRef?: MutableRefObject<MobileTouchInputState>;
  liveFaceStateRef?: MutableRefObject<VrmLiveFaceState>;
  bounds?: WorldBounds;
  primitives: ScenePrimitiveSpec[];
  dynamicColliders?: readonly DynamicCollider[];
  waterLevelY?: number;
  avatarPosRef: MutableRefObject<THREE.Vector3>;
  sampleGroundHeight?: (x: number, z: number) => number;
  vrmUrl?: string | null;
  useSlBuiltinAvatar?: boolean;
  ruthMaxVariant?: RuthMaxVariant;
  outfitTheme?: OutfitThemeId;
  baseOutfitEquipped?: boolean;
  accessories?: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  hiddenVrmMeshIds?: string[];
  manualGesture: AvatarGesturePreset;
  expression: AvatarExpressionPreset;
  avatarStyle?: AvatarStyleConfig;
  reducedMotion?: boolean;
  avatarDisplayName?: string;
  overheadChatText?: string | null;
  onChangeCameraMode: (next: SlCameraMode) => void;
  onChangeFollowPreset: (next: FollowPreset) => void;
  onAltZoomPick: (point: SceneVector3) => void;
  onProximityChange?: (target: ScenePrimitiveSpec | null) => void;
  onInteract?: (target: ScenePrimitiveSpec) => void;
  onStandUp?: () => void;
  enclosedBounds?: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null;
  onMetaLoaded?: (meta: VrmMetaSummary | null) => void;
  onNativeWearablesDetected?: (meshes: VrmNativeWearableMesh[]) => void;
  onVrmStateChange?: (state: AssetLoadState, error?: string) => void;
  bodyShape?: { heightScale: number; widthScale: number };
  onSelfAvatarClick?: () => void;
  panoramaZoomRequest?: { factor: number; resetPos?: SceneVector3; nonce: number } | null;
}

type InputFlags = Record<Exclude<MovementAction, "interact">, boolean> & {
  flyUp: boolean;
  flyDown: boolean;
};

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

const WALK_SPEED = 3.2;
const SPRINT_SPEED = 5.13;
const SPRINT_MULTIPLIER = SPRINT_SPEED / WALK_SPEED;
const TURN_SPEED = 2.0;

/**
 * Unified Second Life 5-Mode Camera & Avatar Controller:
 * 1. Follow View (Rear / Front / Side) — scroll-in auto-enters Mouselook
 * 2. Mouselook (First-Person eye view, M key or scroll-in, mouse drag/lock look)
 * 3. Alt-Zoom / Object View (Alt + Left-Click anywhere in 3D scene to orbit-focus, Esc resets)
 * 4. Scripted Camera (llSetCameraParams-style dynamic shots & avatar-relative portrait)
 * 5. Flycam (smooth damped cinematic drone roaming with WASD + Q/E + mouse drag)
 */
function shouldIgnoreCameraOcclusion(obj: THREE.Object3D, playerAvatarRoot: THREE.Object3D | null): boolean {
  if (!obj.visible) return true;
  if ((obj as THREE.Points).isPoints || (obj as THREE.Line).isLine || (obj as THREE.Sprite).isSprite) {
    return true;
  }
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (
      cur === playerAvatarRoot ||
      cur.name === "PlayerAvatarRoot" ||
      cur.name === "PersonalSpaceBubble" ||
      cur.name.startsWith("RemotePeer") ||
      cur.userData?.ignoreCameraOcclusion
    ) {
      return true;
    }
    cur = cur.parent;
  }
  const mesh = obj as THREE.Mesh;
  const mat = mesh.material;
  if (mat) {
    const mats = Array.isArray(mat) ? mat : [mat];
    const allNonBlocking = mats.every(
      (m) => (m.transparent && m.opacity < 0.78) || m.depthWrite === false,
    );
    if (allNonBlocking) return true;
  }
  return false;
}

export function SlCameraController({
  cameraMode,
  followPreset,
  altZoomTarget,
  scriptedShot,
  flycamSpeed,
  flycamSmoothing,
  isSculpting,
  captureActive = false,
  spawnPoint,
  teleportRequest = null,
  personalSpaceBubble = false,
  topDownBuildFocus = null,
  chatFaceFocusTarget = null,
  appearanceEditFocus = null,
  mobileInputRef,
  liveFaceStateRef,
  bounds,
  primitives,
  dynamicColliders = [],
  waterLevelY = -10,
  avatarPosRef,
  sampleGroundHeight,
  vrmUrl,
  useSlBuiltinAvatar = true,
  ruthMaxVariant = "max",
  outfitTheme = "original",
  baseOutfitEquipped = true,
  accessories = [],
  equippedMakehumanIds = [],
  hiddenVrmMeshIds = [],
  manualGesture,
  expression,
  avatarStyle,
  reducedMotion = false,
  avatarDisplayName = "我",
  overheadChatText = null,
  onChangeCameraMode,
  onChangeFollowPreset,
  onAltZoomPick,
  onProximityChange,
  onInteract,
  onStandUp,
  enclosedBounds = null,
  onMetaLoaded,
  onNativeWearablesDetected,
  onVrmStateChange,
  bodyShape,
  onSelfAvatarClick,
  panoramaZoomRequest = null,
}: SlCameraControllerProps) {
  const { camera, gl, scene } = useThree();

  // Close-up avatar inspection needs a much smaller near plane; otherwise the
  // camera clips shoe/skin geometry when OrbitControls moves inside 1 metre.
  useEffect(() => {
    const perspectiveCamera = camera as THREE.PerspectiveCamera;
    const previousNear = perspectiveCamera.near;
    if (cameraMode === "alt-zoom") {
      perspectiveCamera.near = Math.min(previousNear, 0.01);
      perspectiveCamera.updateProjectionMatrix();
    }
    return () => {
      perspectiveCamera.near = previousNear;
      perspectiveCamera.updateProjectionMatrix();
    };
  }, [camera, cameraMode]);
  const avatarGroupRef = useRef<THREE.Group>(null);
  const inputRef = useRef<InputFlags>(createEmptyInput());
  const pressedForwardCodesRef = useRef<Set<string>>(new Set());
  const forwardDoubleTapRef = useRef(createForwardDoubleTapTracker(340));
  const yawRef = useRef(0);
  const visualYawRef = useRef(0);
  const lookPitchRef = useRef(0);
  const mouselookFovRef = useRef(50);
  const flycamFovRef = useRef(50);
  const mouselookPullOutRef = useRef(0);
  const followDistRef = useRef(4.4);
  const stanceOffsetRef = useRef(0);
  const jumpHeightRef = useRef(0);
  const jumpVelRef = useRef(0);
  const desktopFlyingRef = useRef(false);
  const wasFlyingRef = useRef(false);
  const jumpChargeSecRef = useRef(0);
  const wasJumpChargingRef = useRef(false);
  const forwardLeapVelRef = useRef(0);
  const followPitchRef = useRef(0.14);
  const followOrbitYawOffsetRef = useRef(0);
  const draggingLookRef = useRef(false);
  const dragModeRef = useRef<"orbit" | "rotate" | "pan" | "look">("look");
  const cameraPanRef = useRef(new THREE.Vector3());
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const raycasterRef = useRef(new THREE.Raycaster());
  const occlusionRaycasterRef = useRef(new THREE.Raycaster());
  const occlusionDirRef = useRef(new THREE.Vector3());
  const currentArmDistRef = useRef(4.4);
  const pointerNdcRef = useRef(new THREE.Vector2());
  const orbitControlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);

  // Flycam state
  const flyPosRef = useRef(new THREE.Vector3(spawnPoint.x, spawnPoint.y + 4.5, spawnPoint.z + 6));
  const flyVelRef = useRef(new THREE.Vector3());
  const flyYawRef = useRef(0);
  const flyPitchRef = useRef(-0.22);

  const posRef = useRef<THREE.Vector3>(new THREE.Vector3(spawnPoint.x, spawnPoint.y, spawnPoint.z));
  const nearestRef = useRef<ScenePrimitiveSpec | null>(null);
  const sceneCollidersRef = useRef<DynamicCollider[]>([]);
  const stepSurfacesRef = useRef<StepSurfaceBox[]>([]);
  const walkableMeshesRef = useRef<THREE.Mesh[]>([]);
  const prevWalkableMeshCountRef = useRef(0);
  const sceneColliderTimerRef = useRef(0);
  const [locomotionGesture, setLocomotionGesture] = useState<AvatarGesturePreset>("idle");
  const lastLocomotionRef = useRef<AvatarGesturePreset>("idle");

  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());
  const desiredCamPos = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const flyEuler = useRef(new THREE.Euler(0, 0, 0, "YXZ"));

  // Keep latest props in refs so keyboard/pointer listeners register once without teardown churn
  const cameraModeRef = useRef(cameraMode);
  const followPresetRef = useRef(followPreset);
  const isSculptingRef = useRef(isSculpting);
  const onChangeCameraModeRef = useRef(onChangeCameraMode);
  const onChangeFollowPresetRef = useRef(onChangeFollowPreset);
  const onAltZoomPickRef = useRef(onAltZoomPick);
  const onInteractRef = useRef(onInteract);
  const onStandUpRef = useRef(onStandUp);

  cameraModeRef.current = cameraMode;
  followPresetRef.current = followPreset;
  useEffect(() => {
    followOrbitYawOffsetRef.current = 0;
    followPitchRef.current = followPreset === "free" ? 0.14 : 0;
  }, [followPreset]);
  const captureActiveRef = useRef(captureActive);
  const persistentRunRef = useRef(false);
  const moveLockRef = useRef(false);
  const keyboardSitRef = useRef(false);
  captureActiveRef.current = captureActive;
  isSculptingRef.current = isSculpting;
  onChangeCameraModeRef.current = onChangeCameraMode;
  onChangeFollowPresetRef.current = onChangeFollowPreset;
  onAltZoomPickRef.current = onAltZoomPick;
  onInteractRef.current = onInteract;
  onStandUpRef.current = onStandUp;

  // Handle instant teleport from Landmarks, Local Map, Search, or Three-Tier Space Switch
  useEffect(() => {
    if (!teleportRequest) return;
    const terrainY = sampleGroundHeight
      ? Math.max(-0.55, sampleGroundHeight(teleportRequest.x, teleportRequest.z))
      : 0;
    if (walkableMeshesRef.current.length === 0) {
      walkableMeshesRef.current = collectWalkableMeshes(scene);
    }
    const tpTopY = computeWalkableTopY(walkableMeshesRef.current);
    const meshHit = sampleWalkableMeshGround(
      walkableMeshesRef.current,
      teleportRequest.x,
      tpTopY,
      teleportRequest.z,
      tpTopY,
    );
    const nextY = meshHit ? Math.max(terrainY, meshHit.y) : terrainY;
    posRef.current.set(teleportRequest.x, nextY, teleportRequest.z);
    avatarPosRef.current.copy(posRef.current);
    if (typeof teleportRequest.yaw === "number") {
      yawRef.current = teleportRequest.yaw;
      visualYawRef.current = teleportRequest.yaw;
    }
    if (avatarGroupRef.current) {
      avatarGroupRef.current.position.copy(posRef.current);
      avatarGroupRef.current.rotation.y = yawRef.current;
    }
  }, [teleportRequest, sampleGroundHeight, avatarPosRef]);



  useEffect(() => {
    if (!panoramaZoomRequest || cameraMode !== "alt-zoom") return;
    if (panoramaZoomRequest.resetPos) {
      camera.position.set(
        panoramaZoomRequest.resetPos.x,
        panoramaZoomRequest.resetPos.y,
        panoramaZoomRequest.resetPos.z,
      );
      orbitControlsRef.current?.update();
      return;
    }
    const targetVec = new THREE.Vector3(altZoomTarget.x, altZoomTarget.y, altZoomTarget.z);
    const offset = camera.position.clone().sub(targetVec);
    const currentDist = Math.max(1.0, offset.length());
    const nextDist = Math.max(1.2, Math.min(1400, currentDist * panoramaZoomRequest.factor));
    offset.normalize().multiplyScalar(nextDist);
    camera.position.copy(targetVec).add(offset);
    orbitControlsRef.current?.update();
  }, [panoramaZoomRequest, cameraMode, camera, altZoomTarget.x, altZoomTarget.y, altZoomTarget.z]);

  // Sync Flycam start position smoothly whenever entering Flycam
  useEffect(() => {
    if (cameraMode === "flycam") {
      flyPosRef.current.copy(camera.position);
      flyVelRef.current.set(0, 0, 0);
      flyEuler.current.setFromQuaternion(camera.quaternion, "YXZ");
      flyYawRef.current = flyEuler.current.y;
      flyPitchRef.current = flyEuler.current.x;
    } else if (cameraMode === "mouselook") {
      lookPitchRef.current = 0;
    }
  }, [cameraMode, camera]);

  // Keyboard bindings (WASD, Arrows, Q/E for Flycam, M for Mouselook, Esc to reset)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreKeyboardEvent(event.target, event.code)) return;

      const mode = cameraModeRef.current;

      // Quick local-avatar inspection targets while Alt-Zoom is active.
      // Keys 1-5 focus head, upper body, waist, feet/shoes, and full avatar.
      if (mode === "alt-zoom" && /^Digit[1-5]$/.test(event.code)) {
        event.preventDefault();
        const root = avatarGroupRef.current;
        if (root) {
          const heights: Record<string, number> = {
            Digit1: 1.52,
            Digit2: 1.18,
            Digit3: 0.88,
            Digit4: 0.075,
            Digit5: 0.88,
          };
          const target = root.localToWorld(new THREE.Vector3(0, heights[event.code], 0));
          onAltZoomPickRef.current({ x: target.x, y: target.y, z: target.z });
          if (event.code === "Digit5") {
            const offset = camera.position.clone().sub(target).normalize().multiplyScalar(2.8);
            camera.position.copy(target).add(offset);
          } else if (event.code === "Digit4") {
            const offset = camera.position.clone().sub(target).normalize().multiplyScalar(0.48);
            camera.position.copy(target).add(offset);
          }
          orbitControlsRef.current?.update();
        }
        return;
      }

      // SL-compatible movement state shortcuts. Keep these ahead of plain key mappings.
      if (event.code === "KeyR" && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        persistentRunRef.current = !persistentRunRef.current;
        inputRef.current.sprint = persistentRunRef.current;
        return;
      }
      if (event.code === "KeyF" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        const nextFly = !(mobileInputRef?.current.flying ?? desktopFlyingRef.current);
        desktopFlyingRef.current = nextFly;
        if (mobileInputRef?.current) mobileInputRef.current.flying = nextFly;
        return;
      }
      if (event.code === "KeyS" && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        keyboardSitRef.current = !keyboardSitRef.current;
        if (!keyboardSitRef.current) onStandUpRef.current?.();
        return;
      }
      if (event.code === "KeyS" && event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        keyboardSitRef.current = true;
        return;
      }
      if (event.code === "KeyP" && event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        moveLockRef.current = !moveLockRef.current;
        inputRef.current.forward = false;
        inputRef.current.backward = false;
        inputRef.current.left = false;
        inputRef.current.right = false;
        return;
      }

      if (event.code === "KeyM" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        onChangeCameraModeRef.current(mode === "mouselook" ? "follow" : "mouselook");
        return;
      }

      if (event.code === "Escape") {
        event.preventDefault();
        if (event.shiftKey) {
          // Shift+Esc restores the default follow angle without changing camera mode.
          followOrbitYawOffsetRef.current = 0;
          followPitchRef.current = 0.14;
          cameraPanRef.current.set(0, 0, 0);
          onChangeFollowPresetRef.current("rear");
        } else {
          // Esc restores the standard rear follow view.
          onChangeCameraModeRef.current("follow");
          onChangeFollowPresetRef.current("rear");
          followDistRef.current = 4.4;
          followOrbitYawOffsetRef.current = 0;
          followPitchRef.current = 0.14;
          cameraPanRef.current.set(0, 0, 0);
        }
        return;
      }

      if (event.code === "KeyF" && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        onChangeCameraModeRef.current(mode === "flycam" ? "follow" : "flycam");
        return;
      }

      if (event.code === "Digit0" && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        followDistRef.current = 4.4;
        return;
      }
      if ((event.code === "Digit9" || event.code === "Numpad9") && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        followDistRef.current = Math.max(1.2, followDistRef.current - 0.5);
        return;
      }
      if ((event.code === "Digit8" || event.code === "Numpad8") && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        followDistRef.current = Math.min(18, followDistRef.current + 0.5);
        return;
      }

      if (event.code === "KeyQ" || event.code === "Space") {
        if (event.code === "Space") {
          event.preventDefault();
        }
        inputRef.current.flyUp = true;
      }
      if (event.code === "KeyC" || event.code === "PageDown") {
        if (event.code === "PageDown") event.preventDefault();
        inputRef.current.flyDown = true;
      }
      if (event.code === "PageUp") {
        event.preventDefault();
        if (mode !== "flycam") {
          desktopFlyingRef.current = true;
          if (mobileInputRef?.current) {
            mobileInputRef.current.flying = true;
          }
        }
        inputRef.current.flyUp = true;
      }

      const action = mapKeyCodeToAction(event.code);
      if (!action) return;

      // Prevent arrow keys from scrolling panels or nudging focused range sliders
      if (
        event.code === "ArrowUp" ||
        event.code === "ArrowDown" ||
        event.code === "ArrowLeft" ||
        event.code === "ArrowRight"
      ) {
        event.preventDefault();
      }

      if (action === "interact") {
        if (mode !== "flycam" && nearestRef.current) {
          onInteractRef.current?.(nearestRef.current);
        }
        return;
      }
      if (action === "forward") {
        pressedForwardCodesRef.current.add(event.code);
        forwardDoubleTapRef.current.onForwardKeyDown(performance.now(), event.repeat);
      }
      inputRef.current[action] = true;
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "KeyQ" || event.code === "Space" || event.code === "PageUp") {
        inputRef.current.flyUp = false;
      }
      if (event.code === "KeyC" || event.code === "PageDown") {
        inputRef.current.flyDown = false;
      }
      const action = mapKeyCodeToAction(event.code);
      if (!action) return;
      if (action === "interact") {
        return;
      }
      if (action === "forward") {
        pressedForwardCodesRef.current.delete(event.code);
        if (pressedForwardCodesRef.current.size === 0) {
          forwardDoubleTapRef.current.onForwardKeyUp();
          inputRef.current.forward = false;
        }
        return;
      }
      inputRef.current[action] = false;
    };

    const handleBlur = () => {
      inputRef.current = createEmptyInput();
      pressedForwardCodesRef.current.clear();
      forwardDoubleTapRef.current.reset();
      draggingLookRef.current = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        inputRef.current = createEmptyInput();
        pressedForwardCodesRef.current.clear();
        forwardDoubleTapRef.current.reset();
        draggingLookRef.current = false;
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Pointer & Wheel interactions on Canvas: Alt+Click Focus, Scroll-in Mouselook, Drag Look
  useEffect(() => {
    const dom = gl.domElement;

    const handleDoubleClickTeleport = (event: MouseEvent) => {
      if (isSculptingRef.current || cameraModeRef.current === "flycam") return;
      const rect = dom.getBoundingClientRect();
      pointerNdcRef.current.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycasterRef.current.setFromCamera(pointerNdcRef.current, camera);
      raycasterRef.current.camera = camera;
      const hit = raycasterRef.current.intersectObjects(scene.children, true)
        .find((item) => item.distance > 0.1 && item.object.name !== "WorldSkyDome");
      if (!hit) return;
      const x = hit.point.x;
      const z = hit.point.z;
      const terrainY = sampleGroundHeight ? Math.max(-0.55, sampleGroundHeight(x, z)) : 0;
      if (walkableMeshesRef.current.length === 0) walkableMeshesRef.current = collectWalkableMeshes(scene);
      const dblTopY = computeWalkableTopY(walkableMeshesRef.current);
      const meshHit = sampleWalkableMeshGround(walkableMeshesRef.current, x, dblTopY, z, dblTopY);
      const y = meshHit ? Math.max(terrainY, meshHit.y) : terrainY;
      posRef.current.set(x, y, z);
      jumpHeightRef.current = 0;
      jumpVelRef.current = 0;
      avatarPosRef.current.copy(posRef.current);
      if (avatarGroupRef.current) avatarGroupRef.current.position.copy(posRef.current);
      keyboardSitRef.current = false;
    };

    const handlePointerDown = (event: PointerEvent) => {
      // Blur any focused HUD button/slider/input so keyboard movement always works immediately
      if (
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
      ) {
        document.activeElement.blur();
      }

      if (isSculptingRef.current) return;

      const mode = cameraModeRef.current;

      // Middle mouse or Ctrl+Alt+Shift+Left drag pans the camera.
      if (event.button === 1 || (event.button === 0 && event.ctrlKey && event.altKey && event.shiftKey)) {
        if (mode === "alt-zoom") return; // OrbitControls handles native Alt-Zoom pan.
        event.preventDefault();
        draggingLookRef.current = true;
        dragModeRef.current = "pan";
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        return;
      }
      // Ctrl+Alt+Left drag rotates the view independently of avatar heading.
      if (event.button === 0 && event.ctrlKey && event.altKey && !event.shiftKey) {
        event.preventDefault();
        draggingLookRef.current = true;
        dragModeRef.current = "rotate";
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        return;
      }
      // Shift+plain left drag remains reserved for marquee selection.
      if (event.shiftKey && event.button === 0 && !event.altKey && !event.ctrlKey) return;

      // Alt+Left drag orbits and picks an Alt-Zoom focus target.
      if (event.altKey && event.button === 0) {
        event.preventDefault();
        const rect = dom.getBoundingClientRect();
        pointerNdcRef.current.set(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        raycasterRef.current.setFromCamera(pointerNdcRef.current, camera);
        raycasterRef.current.camera = camera;
        const hits = raycasterRef.current.intersectObjects(scene.children, true);
        const validHit = hits.find(
          (h) => h.object.name !== "WorldSkyDome" && h.distance > 0.3 && h.distance < 120,
        );
        if (validHit) {
          onAltZoomPickRef.current({
            x: validHit.point.x,
            y: validHit.point.y,
            z: validHit.point.z,
          });
        }
        draggingLookRef.current = true;
        dragModeRef.current = "orbit";
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        return;
      }

      if (
        event.button === 0 &&
        (mode === "mouselook" || mode === "flycam" || mode === "follow" || mode === "alt-zoom")
      ) {
        draggingLookRef.current = true;
        dragModeRef.current = "look";
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!draggingLookRef.current || isSculptingRef.current) return;
      const dx = event.clientX - lastPointerRef.current.x;
      const dy = event.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: event.clientX, y: event.clientY };

      const mode = cameraModeRef.current;
      if (dragModeRef.current === "pan") {
        const panScale = Math.max(0.002, followDistRef.current * 0.0018);
        if (mode === "flycam") {
          flyPosRef.current.x -= dx * panScale;
          flyPosRef.current.y += dy * panScale;
        } else {
          cameraPanRef.current.x -= dx * panScale;
          cameraPanRef.current.y += dy * panScale;
        }
        return;
      }
      if (dragModeRef.current === "rotate" || dragModeRef.current === "orbit") {
        followOrbitYawOffsetRef.current -= dx * 0.0055;
        followPitchRef.current = Math.max(-0.32, Math.min(1.05, followPitchRef.current + dy * 0.0035));
        if (mode === "flycam") {
          flyYawRef.current -= dx * 0.0042;
          flyPitchRef.current = Math.max(-1.4, Math.min(1.4, flyPitchRef.current - dy * 0.0038));
        }
        return;
      }
      if (mode === "mouselook") {
        yawRef.current -= dx * 0.0045;
        lookPitchRef.current = Math.max(-1.2, Math.min(1.2, lookPitchRef.current - dy * 0.004));
      } else if (mode === "flycam") {
        flyYawRef.current -= dx * 0.0042;
        flyPitchRef.current = Math.max(-1.4, Math.min(1.4, flyPitchRef.current - dy * 0.0038));
      } else if (mode === "follow" || mode === "alt-zoom") {
        followOrbitYawOffsetRef.current -= dx * 0.0055;
        followPitchRef.current = Math.max(-0.32, Math.min(1.05, followPitchRef.current + dy * 0.0035));
      }
    };

    const handlePointerUp = () => {
      draggingLookRef.current = false;
    };

    const applyMouselookZoomDelta = (deltaDist: number) => {
      // First-person view: adjust FOV smoothly (24° telephoto .. 92° wide-angle) without ever switching to third-person follow
      mouselookPullOutRef.current = 0;
      mouselookFovRef.current = Math.max(24, Math.min(92, mouselookFovRef.current + deltaDist * 32));
    };

    const handleWheel = (event: WheelEvent) => {
      const mode = cameraModeRef.current;
      const deltaDist = event.deltaY * 0.004;
      if (event.altKey) {
        event.preventDefault();
        if (mode === "follow") {
          followDistRef.current = Math.max(0.55, Math.min(40, followDistRef.current + deltaDist * 1.4));
        } else if (mode === "mouselook") {
          applyMouselookZoomDelta(deltaDist);
        } else if (mode === "flycam") {
          flycamFovRef.current = Math.max(24, Math.min(92, flycamFovRef.current + deltaDist * 32));
        }
        return;
      }
      if (mode === "follow") {
        const nextDist = followDistRef.current + deltaDist;
        if (nextDist < MOUSELOOK_ZOOM_THRESHOLD && followPresetRef.current === "rear" && !captureActiveRef.current) {
          followDistRef.current = 1.6;
          mouselookFovRef.current = 50;
          mouselookPullOutRef.current = 0;
          onChangeCameraModeRef.current("mouselook");
        } else {
          followDistRef.current = Math.max(0.55, Math.min(40, nextDist));
        }
      } else if (mode === "mouselook") {
        applyMouselookZoomDelta(deltaDist);
      }
    };

    let lastPinchDist: number | null = null;
    const getTouchDist = (t1: Touch, t2: Touch) => Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        draggingLookRef.current = false;
        lastPinchDist = getTouchDist(e.touches[0]!, e.touches[1]!);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && lastPinchDist !== null) {
        e.preventDefault();
        draggingLookRef.current = false;
        const curDist = getTouchDist(e.touches[0]!, e.touches[1]!);
        const deltaDist = (lastPinchDist - curDist) * 0.012;
        lastPinchDist = curDist;

        const mode = cameraModeRef.current;
        if (mode === "follow") {
          const nextDist = followDistRef.current + deltaDist;
          if (nextDist < MOUSELOOK_ZOOM_THRESHOLD && followPresetRef.current === "rear" && !captureActiveRef.current) {
            followDistRef.current = 1.6;
            mouselookFovRef.current = 50;
            mouselookPullOutRef.current = 0;
            onChangeCameraModeRef.current("mouselook");
          } else {
            followDistRef.current = Math.max(0.55, Math.min(20, nextDist));
          }
        } else if (mode === "mouselook") {
          applyMouselookZoomDelta(deltaDist);
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        lastPinchDist = null;
        if (e.touches.length === 1) {
          draggingLookRef.current = false;
        }
      }
    };

    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("dblclick", handleDoubleClickTeleport);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    dom.addEventListener("wheel", handleWheel, { passive: false });
    dom.addEventListener("touchstart", handleTouchStart, { passive: false });
    dom.addEventListener("touchmove", handleTouchMove, { passive: false });
    dom.addEventListener("touchend", handleTouchEnd, { passive: true });
    dom.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    return () => {
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("dblclick", handleDoubleClickTeleport);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      dom.removeEventListener("wheel", handleWheel);
      dom.removeEventListener("touchstart", handleTouchStart);
      dom.removeEventListener("touchmove", handleTouchMove);
      dom.removeEventListener("touchend", handleTouchEnd);
      dom.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [gl, camera, scene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const input = inputRef.current;

    // 1. Update Avatar Movement (when not in Flycam)
    let isMoving = false;
    if (cameraMode !== "flycam") {
      if (input.turnLeft) yawRef.current += TURN_SPEED * dt;
      if (input.turnRight) yawRef.current -= TURN_SPEED * dt;

      const mobile = mobileInputRef?.current;
      const toCamX = camera.position.x - posRef.current.x;
      const toCamZ = camera.position.z - posRef.current.z;
      const toCamLen = Math.hypot(toCamX, toCamZ);
      const preYawFwdX = -Math.sin(yawRef.current);
      const preYawFwdZ = -Math.cos(yawRef.current);
      // Camera right vector in XZ plane: cross(camFwd, up) where camFwd = (-toCamX, 0, -toCamZ) / toCamLen => camRight = (toCamZ, 0, -toCamX) / toCamLen
      const facingDot =
        cameraMode !== "mouselook" && toCamLen > 0.25
          ? (preYawFwdX * toCamX + preYawFwdZ * toCamZ) / toCamLen
          : -1;
      const sideRightDot =
        cameraMode !== "mouselook" && toCamLen > 0.25
          ? (preYawFwdX * toCamZ + preYawFwdZ * -toCamX) / toCamLen
          : 0;
      const isFrontFacingCamera = facingDot > 0.35;
      const isSideCamera = !isFrontFacingCamera && Math.abs(sideRightDot) > 0.55;
      const sideSign = sideRightDot >= 0 ? 1 : -1;

      if (mobile) {
        if (isSideCamera) {
          // Side view: Up/Down on stick turns avatar toward screen-up (away from cam) / screen-down (toward cam)
          if (Math.abs(mobile.moveZ) > 0.01) {
            yawRef.current += mobile.moveZ * sideSign * TURN_SPEED * 1.15 * dt;
          }
        } else if (Math.abs(mobile.moveX) > 0.01) {
          // Rear / Front view: Left/Right turns avatar (reversed when facing camera)
          const effectiveMoveX = isFrontFacingCamera ? -mobile.moveX : mobile.moveX;
          yawRef.current -= effectiveMoveX * TURN_SPEED * 1.15 * dt;
        }
      }

      const yaw = yawRef.current;
      forwardVec.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      rightVec.current.set(Math.cos(yaw), 0, -Math.sin(yaw));
      moveVec.current.set(0, 0, 0);

      if (input.forward) moveVec.current.add(forwardVec.current);
      if (input.backward) moveVec.current.sub(forwardVec.current);
      if (input.right) moveVec.current.add(rightVec.current);
      if (input.left) moveVec.current.sub(rightVec.current);

      if (mobile) {
        if (isSideCamera) {
          // Side view: Right on stick walks forward, Left walks backward
          if (Math.abs(mobile.moveX) > 0.01) {
            moveVec.current.addScaledVector(forwardVec.current, mobile.moveX * sideSign);
          }
        } else if (Math.abs(mobile.moveZ) > 0.01) {
          const effectiveMoveZ = isFrontFacingCamera ? -mobile.moveZ : mobile.moveZ;
          moveVec.current.addScaledVector(forwardVec.current, effectiveMoveZ);
        }
        if (Math.abs(mobile.zoomDelta) > 0.01) {
          const zd = mobile.zoomDelta;
          mobile.zoomDelta = 0;
          if (cameraMode === "follow") {
            const nextDist = followDistRef.current + zd;
            if (nextDist < MOUSELOOK_ZOOM_THRESHOLD && followPreset === "rear" && !captureActiveRef.current) {
              followDistRef.current = 1.6;
              onChangeCameraMode("mouselook");
            } else {
              followDistRef.current = Math.max(0.55, Math.min(20, nextDist));
            }
          } else if (cameraMode === "mouselook") {
            mouselookFovRef.current = Math.max(24, Math.min(92, mouselookFovRef.current + zd * 28));
          }
        }
      }

      const autoSprint = persistentRunRef.current;

      sceneColliderTimerRef.current += dt;
      if (walkableMeshesRef.current.length === 0 || sceneCollidersRef.current.length === 0 || sceneColliderTimerRef.current >= 0.45) {
        sceneColliderTimerRef.current = 0;
        const scData = extractSceneCollisionData(scene, posRef.current.y + jumpHeightRef.current);
        sceneCollidersRef.current = scData.colliders;
        stepSurfacesRef.current = scData.stepSurfaces;
        walkableMeshesRef.current = collectWalkableMeshes(scene);
        // When async cloud GLB terrain finishes loading, lift avatar onto the top surface if currently underneath it
        if (walkableMeshesRef.current.length > prevWalkableMeshCountRef.current) {
          const snapTopY = computeWalkableTopY(walkableMeshesRef.current, 120);
          const topHit = sampleWalkableMeshGround(
            walkableMeshesRef.current,
            posRef.current.x,
            snapTopY,
            posRef.current.z,
            snapTopY,
          );
          if (topHit && topHit.y > posRef.current.y + 0.3) {
            posRef.current.y = topHit.y;
            jumpHeightRef.current = 0;
            jumpVelRef.current = 0;
          }
        }
        prevWalkableMeshCountRef.current = walkableMeshesRef.current.length;
      }
      const isFlyingNow = desktopFlyingRef.current || Boolean(mobileInputRef?.current.flying);
      isMoving = moveVec.current.lengthSq() > 0;
      if (isMoving && !moveLockRef.current && !keyboardSitRef.current) {
        moveVec.current.normalize();
        const isSprinting = input.sprint || forwardDoubleTapRef.current.isSprinting() || Boolean(mobileInputRef?.current.sprint) || autoSprint;
        if (isFlyingNow) {
          // Free 3D flight: bypass ground wall-slide & terrain-step so flying is never blocked by terrain below
          const flySpeed = WALK_SPEED * (isSprinting ? SPRINT_MULTIPLIER * 1.6 : 2.0) * (mobileInputRef?.current.speedScale ?? 1);
          const nextX = posRef.current.x + moveVec.current.x * flySpeed * dt;
          const nextZ = posRef.current.z + moveVec.current.z * flySpeed * dt;
          posRef.current.x = Math.max(-500, Math.min(500, nextX));
          posRef.current.z = Math.max(-500, Math.min(500, nextZ));
        } else {
        const rawCurGroundY = sampleGroundHeight ? sampleGroundHeight(posRef.current.x, posRef.current.z) : 0;
        const baseCurGroundY = sampleWalkableStepHeight(
          posRef.current.x,
          posRef.current.z,
          posRef.current.y,
          stepSurfacesRef.current,
          rawCurGroundY,
        );
        const curMeshGround = sampleWalkableMeshGround(
          walkableMeshesRef.current,
          posRef.current.x,
          posRef.current.y + jumpHeightRef.current,
          posRef.current.z,
        );
        const curGroundY = curMeshGround ? Math.max(baseCurGroundY, curMeshGround.y) : baseCurGroundY;
        const waterMod = computeWaterMovementModifier(curGroundY, waterLevelY);
        const activeStance = mobileInputRef?.current.stance ?? "stand";
        const stanceSpeed = activeStance === "prone" ? 0.45 : activeStance === "crouch" ? 0.68 : 1;
        const mobileSpeedScale = mobileInputRef?.current.speedScale ?? 1;
        const speed = WALK_SPEED * (isSprinting ? SPRINT_MULTIPLIER : 1) * waterMod.speedMultiplier * stanceSpeed * mobileSpeedScale;
        const nextX = posRef.current.x + moveVec.current.x * speed * dt;
        const nextZ = posRef.current.z + moveVec.current.z * speed * dt;
        const combinedColliders =
          dynamicColliders.length > 0
            ? [...dynamicColliders, ...sceneCollidersRef.current]
            : sceneCollidersRef.current;
        const resolvedBox = resolvePlayerMovement(
          { x: posRef.current.x, y: 0, z: posRef.current.z },
          { x: nextX, y: 0, z: nextZ },
          primitives,
          bounds,
          combinedColliders,
          0.26,
        );
        const resolved = resolveWalkableMeshWallSlide(
          walkableMeshesRef.current,
          posRef.current,
          resolvedBox,
          0.3,
        );
        if (sampleGroundHeight && waterMod.state !== "swimming") {
          const step = resolveTerrainStep(posRef.current, resolved, (sx, sz) => {
            const baseStepY = sampleWalkableStepHeight(
              sx,
              sz,
              posRef.current.y,
              stepSurfacesRef.current,
              sampleGroundHeight(sx, sz),
            );
            const meshHit = sampleWalkableMeshGround(
              walkableMeshesRef.current,
              sx,
              posRef.current.y + jumpHeightRef.current,
              sz,
            );
            return meshHit ? Math.max(baseStepY, meshHit.y) : baseStepY;
          });
          posRef.current.x = step.x;
          posRef.current.z = step.z;
        } else {
          posRef.current.x = resolved.x;
          posRef.current.z = resolved.z;
        }
        }
      }
    }

    // Smoothly hug SL terrain elevation + walkable mesh surfaces (stairs, ramps, roofs, GLB floors)
    if (sampleGroundHeight) {
      const worldFootY = posRef.current.y + jumpHeightRef.current;
      const isAirborne = jumpHeightRef.current > 0.06;
      const rawGroundY = sampleGroundHeight(posRef.current.x, posRef.current.z);
      const baseSteppedY = sampleWalkableStepHeight(
        posRef.current.x,
        posRef.current.z,
        worldFootY,
        stepSurfacesRef.current,
        rawGroundY,
      );
      const meshGroundHit = sampleWalkableMeshGround(
        walkableMeshesRef.current,
        posRef.current.x,
        worldFootY,
        posRef.current.z,
        isAirborne ? 0.24 : undefined,
      );
      const steppedGroundY = meshGroundHit ? Math.max(baseSteppedY, meshGroundHit.y) : baseSteppedY;
      const wMod = computeWaterMovementModifier(steppedGroundY, waterLevelY);
      const targetY = wMod.floatingY !== null ? wMod.floatingY : Math.max(-0.55, steppedGroundY);

      if (desktopFlyingRef.current || Boolean(mobileInputRef?.current.flying)) {
        // Preserve constant world flight altitude when flying over hills/buildings (never yank up/down by terrain below)
        const clampedGround = Math.min(worldFootY, targetY);
        posRef.current.y = clampedGround;
        jumpHeightRef.current = Math.max(0, worldFootY - clampedGround);
      } else if (isAirborne) {
        if (targetY > posRef.current.y + 0.02 && worldFootY >= targetY - 0.14 && jumpVelRef.current <= 0) {
          const remainingHeight = Math.max(0, worldFootY - targetY);
          posRef.current.y = targetY;
          jumpHeightRef.current = remainingHeight;
          if (remainingHeight <= 0.06) {
            jumpHeightRef.current = 0;
            jumpVelRef.current = 0;
            forwardLeapVelRef.current = 0;
          }
        } else if (targetY < posRef.current.y) {
          posRef.current.y += (targetY - posRef.current.y) * Math.min(1, dt * 10);
        }
      } else {
        const dropOrClimbSpeed = targetY < posRef.current.y - 0.25 ? 10 : 16;
        posRef.current.y += (targetY - posRef.current.y) * Math.min(1, dt * dropOrClimbSpeed);
      }
    }

    const isAvatarFlying = Boolean(mobileInputRef?.current.flying || desktopFlyingRef.current);
    const isJumpHeld = (input.flyUp && cameraMode !== "flycam") || Boolean(mobileInputRef?.current.jumpCharging);
    const isChargingJump = !isAvatarFlying && isJumpHeld && jumpHeightRef.current <= 0.08;
    const nextLocomotion: AvatarGesturePreset = isAvatarFlying
      ? "fly"
      : isChargingJump
        ? "jump-charge"
        : jumpHeightRef.current > 0.12
          ? "jump"
        : isMoving
          ? (input.sprint || forwardDoubleTapRef.current.isSprinting() || Boolean(mobileInputRef?.current.sprint))
            ? "run"
            : "walk"
          : "idle";
    if (nextLocomotion !== lastLocomotionRef.current) {
      lastLocomotionRef.current = nextLocomotion;
      setLocomotionGesture(nextLocomotion);
    }

    if (isMoving && manualGesture === "sit") {
      onStandUp?.();
    }
    const activeStance = mobileInputRef?.current.stance ?? "stand";
    const isSitting = manualGesture === "sit" && !isMoving;
    const chargeRatioPreview = Math.min(1, jumpChargeSecRef.current / 0.55);
    const targetStanceOffset = isChargingJump
      ? -0.14 - chargeRatioPreview * 0.22
      : isSitting
        ? -0.32
        : activeStance === "prone"
          ? -0.74
          : activeStance === "crouch"
            ? -0.38
            : 0;
    stanceOffsetRef.current += (targetStanceOffset - stanceOffsetRef.current) * Math.min(1, dt * 10);

    const isFlyDownHeld = input.flyDown || Boolean(mobileInputRef?.current.flyDown);
    if (isAvatarFlying) {
      const justTookOff = !wasFlyingRef.current;
      wasFlyingRef.current = true;
      jumpChargeSecRef.current = 0;
      wasJumpChargingRef.current = false;
      jumpVelRef.current = 0;
      forwardLeapVelRef.current = 0;
      if (justTookOff && jumpHeightRef.current < 0.8 && !isFlyDownHeld) {
        jumpHeightRef.current = 1.4;
      }
      const isFlySprinting = input.sprint || forwardDoubleTapRef.current.isSprinting() || Boolean(mobileInputRef?.current.sprint);
      const flyVertSpeed = computeFlyVerticalSpeed(jumpHeightRef.current, isFlySprinting);
      const maxRelativeFlyHeight = Math.max(0, MAX_FLY_ALTITUDE_METERS - posRef.current.y);
      if (isJumpHeld) {
        jumpHeightRef.current = Math.min(maxRelativeFlyHeight, clampFlyAltitude(jumpHeightRef.current + flyVertSpeed * dt));
      } else if (isFlyDownHeld) {
        jumpHeightRef.current = Math.max(0, jumpHeightRef.current - flyVertSpeed * dt);
        if (jumpHeightRef.current <= 0.04) {
          jumpHeightRef.current = 0;
          desktopFlyingRef.current = false;
          if (mobileInputRef?.current) {
            mobileInputRef.current.flying = false;
            mobileInputRef.current.flyDown = false;
          }
        }
      }
    } else {
      wasFlyingRef.current = false;
      if (isJumpHeld && jumpHeightRef.current <= 0.08) {
        jumpChargeSecRef.current = Math.min(0.65, jumpChargeSecRef.current + dt);
        wasJumpChargingRef.current = true;
      } else if (wasJumpChargingRef.current) {
        // Launch on release: hold duration (0..0.55s) determines jump height & leap distance
        const chargeRatio = Math.min(1, jumpChargeSecRef.current / 0.55);
        jumpVelRef.current = 4.2 + chargeRatio * 5.2;
        if (isMoving) {
          forwardLeapVelRef.current = 1.6 + chargeRatio * 4.2;
        }
        jumpChargeSecRef.current = 0;
        wasJumpChargingRef.current = false;
      }

      if (jumpHeightRef.current > 0 || jumpVelRef.current > 0) {
        jumpVelRef.current -= 15.5 * dt;
        jumpHeightRef.current = Math.max(0, jumpHeightRef.current + jumpVelRef.current * dt);
        if (jumpHeightRef.current === 0) {
          jumpVelRef.current = 0;
          forwardLeapVelRef.current = 0;
        } else if (forwardLeapVelRef.current > 0.05) {
          // Apply forward horizontal leap momentum while airborne (-sin/-cos matches forwardVec) with collision
          const fwdX = -Math.sin(yawRef.current);
          const fwdZ = -Math.cos(yawRef.current);
          const leapNextX = posRef.current.x + fwdX * forwardLeapVelRef.current * dt;
          const leapNextZ = posRef.current.z + fwdZ * forwardLeapVelRef.current * dt;
          const leapColliders =
            dynamicColliders.length > 0
              ? [...dynamicColliders, ...sceneCollidersRef.current]
              : sceneCollidersRef.current;
          const leapBox = resolvePlayerMovement(
            { x: posRef.current.x, y: 0, z: posRef.current.z },
            { x: leapNextX, y: 0, z: leapNextZ },
            primitives,
            bounds,
            leapColliders,
            0.26,
          );
          const leapResolved = resolveWalkableMeshWallSlide(
            walkableMeshesRef.current,
            { x: posRef.current.x, y: posRef.current.y + jumpHeightRef.current, z: posRef.current.z },
            leapBox,
            0.3,
          );
          posRef.current.x = leapResolved.x;
          posRef.current.z = leapResolved.z;
        }
      }
    }

    avatarPosRef.current.set(posRef.current.x, posRef.current.y + jumpHeightRef.current, posRef.current.z);
    const hoverOffset = showroomStore.getState().hoverHeight;
    if (avatarGroupRef.current) {
      avatarGroupRef.current.position.set(
        posRef.current.x,
        posRef.current.y + hoverOffset + stanceOffsetRef.current + jumpHeightRef.current + (isAvatarFlying ? 0.45 : 0),
        posRef.current.z,
      );
      avatarGroupRef.current.rotation.order = "YXZ";
      if (moveVec.current.lengthSq() > 1e-4) {
        const targetVisualYaw = Math.atan2(-moveVec.current.x, -moveVec.current.z);
        let diff = targetVisualYaw - visualYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        visualYawRef.current += diff * Math.min(1, dt * 12);
      } else if (cameraMode === "mouselook") {
        visualYawRef.current = yawRef.current;
      }
      avatarGroupRef.current.rotation.y = visualYawRef.current;
      avatarGroupRef.current.rotation.x = isAvatarFlying
        ? (isMoving ? -1.28 : -0.18)
        : isSitting
          ? 0
          : activeStance === "prone"
            ? 0.45
            : activeStance === "crouch"
              ? 0.14
              : 0;
      avatarGroupRef.current.visible = cameraMode !== "mouselook";
    }

    // 2. Apply Active SL Camera Mode
    const perspCam = camera as THREE.PerspectiveCamera;
    const targetFov = cameraMode === "scripted" && scriptedShot.fov ? scriptedShot.fov : cameraMode === "mouselook" ? mouselookFovRef.current : cameraMode === "flycam" ? flycamFovRef.current : 50;
    if (Math.abs(perspCam.fov - targetFov) > 0.05) {
      perspCam.fov += (targetFov - perspCam.fov) * Math.min(1, dt * 6);
      perspCam.updateProjectionMatrix();
    }

    if (topDownBuildFocus) {
      // Mobile Top-Down Build View: 90° overhead normally; smoothly tilts to ~52° oblique during 0.3s long-press vertical lift
      const height = topDownBuildFocus.tilted ? 7.4 : 11.2;
      const offsetZ = topDownBuildFocus.tilted ? 6.2 : 0.35;
      desiredCamPos.current.set(
        topDownBuildFocus.x,
        topDownBuildFocus.y + height,
        topDownBuildFocus.z + offsetZ,
      );
      desiredTarget.current.set(
        topDownBuildFocus.x,
        topDownBuildFocus.y + 0.6,
        topDownBuildFocus.z,
      );
      const alpha = reducedMotion ? 1 : 1 - Math.exp(-8 * dt);
      camera.position.lerp(desiredCamPos.current, alpha);
      camera.lookAt(desiredTarget.current);
    } else if (chatFaceFocusTarget && cameraMode === "follow") {
      const pose = computeChatFaceFocusPose(chatFaceFocusTarget, posRef.current, 1.45);
      desiredCamPos.current.set(pose.position.x, pose.position.y, pose.position.z);
      desiredTarget.current.set(pose.target.x, pose.target.y, pose.target.z);
      const alpha = reducedMotion ? 1 : 1 - Math.exp(-7.5 * dt);
      camera.position.lerp(desiredCamPos.current, alpha);
      camera.lookAt(desiredTarget.current);
    } else if (cameraMode === "follow") {
      const flyPitch = isAvatarFlying ? (isMoving ? -1.28 : -0.18) : 0;
      const avatarGroupY =
        posRef.current.y + hoverOffset + stanceOffsetRef.current + jumpHeightRef.current + (isAvatarFlying ? 0.45 : 0);
      const torsoDist = 0.92;
      const followAnchor = isAvatarFlying
        ? {
            x: posRef.current.x + -Math.sin(yawRef.current) * (-torsoDist * Math.sin(flyPitch)),
            y: avatarGroupY + torsoDist * Math.cos(flyPitch) - 1.36,
            z: posRef.current.z + -Math.cos(yawRef.current) * (-torsoDist * Math.sin(flyPitch)),
          }
        : {
            x: posRef.current.x,
            y: posRef.current.y + hoverOffset + jumpHeightRef.current + stanceOffsetRef.current * 0.85,
            z: posRef.current.z,
          };
      if (followPreset !== "free" && isMoving) {
        const returnAlpha = reducedMotion ? 1 : 1 - Math.exp(-8 * dt);
        followOrbitYawOffsetRef.current += (0 - followOrbitYawOffsetRef.current) * returnAlpha;
        followPitchRef.current += (0 - followPitchRef.current) * returnAlpha;
      }
      const pose = appearanceEditFocus
        ? computeAppearanceEditFocusPose(
            posRef.current,
            yawRef.current + followOrbitYawOffsetRef.current,
            appearanceEditFocus.zone,
            appearanceEditFocus.panelSide ?? "left",
          )
        : computeFollowCameraPose(
            followAnchor,
            yawRef.current + followOrbitYawOffsetRef.current,
            followPreset,
            followDistRef.current,
            followPitchRef.current,
          );
      desiredCamPos.current.set(pose.position.x, pose.position.y, pose.position.z);
      desiredCamPos.current.add(cameraPanRef.current);
      if (enclosedBounds) {
        desiredCamPos.current.x = Math.max(enclosedBounds.minX, Math.min(enclosedBounds.maxX, desiredCamPos.current.x));
        desiredCamPos.current.y = Math.max(enclosedBounds.minY, Math.min(enclosedBounds.maxY, desiredCamPos.current.y));
        desiredCamPos.current.z = Math.max(enclosedBounds.minZ, Math.min(enclosedBounds.maxZ, desiredCamPos.current.z));
      }
      desiredTarget.current.set(pose.target.x, pose.target.y, pose.target.z);
      desiredTarget.current.add(cameraPanRef.current);

      // Spring-Arm Camera Anti-Occlusion: pull camera forward if a wall/object blocks view of the avatar
      occlusionDirRef.current.subVectors(desiredCamPos.current, desiredTarget.current);
      const idealDist = occlusionDirRef.current.length();
      if (idealDist > 0.35) {
        occlusionDirRef.current.divideScalar(idealDist);
        occlusionRaycasterRef.current.set(desiredTarget.current, occlusionDirRef.current);
        occlusionRaycasterRef.current.near = 0.2;
        occlusionRaycasterRef.current.far = idealDist;
        occlusionRaycasterRef.current.camera = camera;
        const occHits = occlusionRaycasterRef.current.intersectObjects(scene.children, true);
        let targetArmDist = idealDist;
        for (let i = 0; i < occHits.length; i++) {
          const hit = occHits[i];
          if (hit.distance < 0.2) continue;
          if (shouldIgnoreCameraOcclusion(hit.object, avatarGroupRef.current)) continue;
          targetArmDist = Math.max(0.55, hit.distance - 0.28);
          break;
        }
        currentArmDistRef.current = stepSpringArmDistance(
          currentArmDistRef.current,
          targetArmDist,
          dt,
          reducedMotion,
        );
        desiredCamPos.current
          .copy(desiredTarget.current)
          .addScaledVector(occlusionDirRef.current, currentArmDistRef.current);
        if (sampleGroundHeight) {
          const minCamY = sampleGroundHeight(desiredCamPos.current.x, desiredCamPos.current.z) + 0.28;
          if (desiredCamPos.current.y < minCamY) {
            desiredCamPos.current.y = minCamY;
          }
        }
      }

      const alpha = reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
      camera.position.lerp(desiredCamPos.current, alpha);
      camera.lookAt(desiredTarget.current);
    } else if (cameraMode === "mouselook") {
      const eyeY = posRef.current.y + jumpHeightRef.current + (isAvatarFlying ? 0.85 : 1.56) + stanceOffsetRef.current;
      camera.position.set(posRef.current.x, eyeY, posRef.current.z);
      flyEuler.current.set(lookPitchRef.current, yawRef.current, 0, "YXZ");
      camera.quaternion.setFromEuler(flyEuler.current);
    } else if (cameraMode === "scripted") {
      const isAvatarPortrait = scriptedShot.id === "avatar-portrait";
      if (isAvatarPortrait) {
        const yaw = yawRef.current;
        desiredCamPos.current.set(
          posRef.current.x - Math.sin(yaw) * 1.9 + Math.cos(yaw) * 0.35,
          posRef.current.y + 1.48,
          posRef.current.z - Math.cos(yaw) * 1.9 - Math.sin(yaw) * 0.35,
        );
        desiredTarget.current.set(posRef.current.x, posRef.current.y + 1.38, posRef.current.z);
      } else {
        desiredCamPos.current.set(
          scriptedShot.position.x,
          scriptedShot.position.y,
          scriptedShot.position.z,
        );
        desiredTarget.current.set(scriptedShot.focus.x, scriptedShot.focus.y, scriptedShot.focus.z);
      }
      desiredCamPos.current.add(cameraPanRef.current);
      desiredTarget.current.add(cameraPanRef.current);
      const alpha = reducedMotion ? 1 : 1 - Math.exp(-(scriptedShot.lerpSpeed ?? 4.5) * dt);
      camera.position.lerp(desiredCamPos.current, alpha);
      camera.lookAt(desiredTarget.current);
    } else if (cameraMode === "flycam") {
      if (input.turnLeft) flyYawRef.current += 1.4 * dt;
      if (input.turnRight) flyYawRef.current -= 1.4 * dt;

      flyEuler.current.set(flyPitchRef.current, flyYawRef.current, 0, "YXZ");
      const targetQuat = new THREE.Quaternion().setFromEuler(flyEuler.current);
      camera.quaternion.slerp(targetQuat, Math.min(1, dt * (12 - flycamSmoothing * 8)));

      const flyForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const flyRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const accel = new THREE.Vector3();

      if (input.forward) accel.add(flyForward);
      if (input.backward) accel.sub(flyForward);
      if (input.right) accel.add(flyRight);
      if (input.left) accel.sub(flyRight);
      if (input.flyUp) accel.y += 1;
      if (input.flyDown) accel.y -= 1;

      if (accel.lengthSq() > 0) {
        accel.normalize().multiplyScalar(flycamSpeed * (input.sprint || forwardDoubleTapRef.current.isSprinting() ? 2.2 : 1));
      }
      const damp = Math.max(0.04, 1 - flycamSmoothing * 0.92);
      flyVelRef.current.lerp(accel, Math.min(1, dt * (2.5 + damp * 10)));
      flyPosRef.current.addScaledVector(flyVelRef.current, dt);
      flyPosRef.current.y = Math.max(0.2, Math.min(MAX_FLY_ALTITUDE_METERS, flyPosRef.current.y));
      camera.position.copy(flyPosRef.current);
    }

    // 3. Proximity interactive object check
    const nearest = findNearestInteractivePrimitive(
      { x: posRef.current.x, y: posRef.current.y + 1.2, z: posRef.current.z },
      primitives,
    );
    if (nearest?.id !== nearestRef.current?.id) {
      nearestRef.current = nearest;
      onProximityChange?.(nearest);
    }
  });

  const activeGesture: AvatarGesturePreset =
    keyboardSitRef.current ? "sit" : locomotionGesture !== "idle" ? locomotionGesture : manualGesture;

  return (
    <>
      <group
        ref={avatarGroupRef}
        position={[spawnPoint.x, spawnPoint.y, spawnPoint.z]}
        name="PlayerAvatarRoot"
        onContextMenu={(e) => {
          e.stopPropagation();
          e.nativeEvent.preventDefault();
          e.nativeEvent.stopPropagation();
          (e.nativeEvent as MouseEvent & { __inrealmPieHandled?: boolean }).__inrealmPieHandled = true;
          let node: THREE.Object3D | null = e.object;
          let attachmentNode: THREE.Object3D | null = null;
          while (node && node !== avatarGroupRef.current) {
            const isGeneratedAttachment = node.name.startsWith("WorldAccessory_");
            const isNativeAttachment =
              Boolean(node.userData?.__worldWearableId) &&
              classifyVrmWearableMesh(node.name) === "accessory";
            if (isGeneratedAttachment || isNativeAttachment) {
              attachmentNode = node;
              break;
            }
            node = node.parent;
          }
          const attachmentId = attachmentNode
            ? String(attachmentNode.userData?.__worldWearableId ?? attachmentNode.name)
            : undefined;
          showroomStore.openPieMenu({
            x: e.nativeEvent.clientX,
            y: e.nativeEvent.clientY,
            targetType: attachmentNode ? "attachment_self" : "self",
            targetId: attachmentNode ? `self-attachment:${attachmentId}` : "self",
            isSitting: activeGesture === "sit",
            targetName: attachmentNode
              ? `My Attachment · ${attachmentNode.name.replace(/^WorldAccessory_/, "")}`
              : avatarDisplayName || "My Avatar",
            worldPoint: { x: posRef.current.x, y: posRef.current.y, z: posRef.current.z },
          });
        }}
      >
        {personalSpaceBubble && (
          <group name="PersonalSpaceBubble">
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
              <ringGeometry args={[1.18, 1.26, 48]} />
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={0.72}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh position={[0, 0.95, 0]}>
              <sphereGeometry args={[1.25, 24, 18]} />
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={0.07}
                wireframe
              />
            </mesh>
          </group>
        )}
        {cameraMode !== "mouselook" && (avatarDisplayName || overheadChatText) && (
          <Html position={[0, 2.04, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                transform: "translateY(-40%)",
              }}
            >
              {overheadChatText && (
                <div
                  style={{
                    position: "relative",
                    // The absolutely-positioned Html wrapper shrinks to
                    // min-content; without an explicit width the bubble
                    // collapses into a narrow column and breaks words apart.
                    width: "max-content",
                    maxWidth: 188,
                    padding: "6px 10px",
                    borderRadius: 14,
                    background: "linear-gradient(180deg, #a7f37a 0%, #86e557 100%)",
                    border: "2px solid #0f172a",
                    boxShadow: "2px 3px 0 #0f172a",
                    color: "#0f172a",
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1.35,
                    textAlign: "center",
                    wordBreak: "break-word",
                  }}
                >
                  {overheadChatText}
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "50%",
                      bottom: -6,
                      width: 9,
                      height: 9,
                      background: "#86e557",
                      borderRight: "2px solid #0f172a",
                      borderBottom: "2px solid #0f172a",
                      transform: "translateX(-50%) rotate(45deg)",
                    }}
                  />
                </div>
              )}
              {avatarDisplayName && (
                <div
                  style={{
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: "rgba(15, 23, 42, 0.72)",
                    border: "1px solid rgba(52, 211, 153, 0.45)",
                    color: "#ecfdf5",
                    fontSize: 10,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
                  }}
                >
                  {avatarDisplayName}
                </div>
              )}
            </div>
          </Html>
        )}
        <group
          scale={[bodyShape?.widthScale ?? 1, bodyShape?.heightScale ?? 1, bodyShape?.widthScale ?? 1]}
          onClick={(e) => {
            e.stopPropagation();
            onSelfAvatarClick?.();
          }}
        >
          <VrmAvatar
            vrmUrl={vrmUrl}
            useSlBuiltinAvatar={useSlBuiltinAvatar}
            ruthMaxVariant={ruthMaxVariant}
            outfitTheme={outfitTheme}
            baseOutfitEquipped={baseOutfitEquipped}
            accessories={accessories}
            equippedMakehumanIds={equippedMakehumanIds}
            hiddenVrmMeshIds={hiddenVrmMeshIds}
            gesture={activeGesture}
            expression={expression}
            avatarStyle={avatarStyle}
            reducedMotion={reducedMotion}
            liveFaceStateRef={liveFaceStateRef}
            onMetaLoaded={onMetaLoaded}
            onNativeWearablesDetected={onNativeWearablesDetected}
            onStateChange={onVrmStateChange}
              />
        </group>
      </group>

      {cameraMode === "alt-zoom" && (
        <>
          <OrbitControls
            ref={orbitControlsRef}
            makeDefault
            enabled={!isSculpting}
            enableZoom
            enablePan
            zoomSpeed={1.45}
            target={[altZoomTarget.x, altZoomTarget.y, altZoomTarget.z]}
            minPolarAngle={0.02}
            maxPolarAngle={Math.PI - 0.02}
            minDistance={0.06}
            maxDistance={1400}
          />
          {/* Subtle focus reticle ring at Alt-Zoom target */}
          <mesh
            position={[altZoomTarget.x, altZoomTarget.y + 0.05, altZoomTarget.z]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={6}
          >
            <ringGeometry args={[0.28, 0.36, 32]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
              depthTest={false}
            />
          </mesh>
        </>
      )}
    </>
  );
}
