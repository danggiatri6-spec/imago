import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { OceanSim, defaultOceanParams } from "./vendor/water/OceanSim.js";
import { OceanSurface } from "./vendor/water/OceanSurface.js";
import { bakeShoreMap } from "./vendor/water/shoreMap.js";
import { bakeWaterTextures } from "./vendor/water/bakeTextures.js";
import { SkySystem } from "./vendor/scene/sky.js";
import { createTerrain, heroRock } from "./vendor/scene/terrain.js";
import { islandHeight, ISLAND_SIZE } from "./vendor/scene/islandHeight.js";
import { PlanarReflection } from "./vendor/engine/PlanarReflection.js";
import { PostFX } from "./vendor/engine/PostFX.js";
import { GpuTimer } from "./vendor/engine/gpuTimer.js";
import { WaterQuery } from "./vendor/water/WaterQuery.js";
import { UnderwaterPass } from "./vendor/water/UnderwaterPass.js";
import { Spray } from "./vendor/water/Spray.js";
import { MarineSnow } from "./vendor/water/MarineSnow.js";
import { Floaters } from "./vendor/scene/floaters.js";
import { FLOATER_KINDS } from "./vendor/scene/floaterMeshes.js";
import { FloaterShadow } from "./vendor/scene/floaterShadow.js";
import { WaveCaustics } from "./vendor/water/Caustics.js";
import { detectRenderPipelineProfile } from "../assets/renderPipelineTier";

export interface UltraWaterSimViewerProps {
  title: string;
  onBack: () => void;
}

type ViewPresetId =
  | "avatar"
  | "breakers"
  | "surf-rock"
  | "lagoon"
  | "golden-hour"
  | "underwater"
  | "aerial"
  | "open-ocean";

const VIEW_PRESETS: Array<{ id: ViewPresetId; label: string }> = [
  { id: "avatar", label: "🚶 Avatar" },
  { id: "breakers", label: "🌊 Breaking Waves" },
  { id: "surf-rock", label: "🪨 Rocky Reef" },
  { id: "lagoon", label: "🏝️ Lagoon" },
  { id: "golden-hour", label: "🌅 Golden Hour" },
  { id: "underwater", label: "🤿 Underwater" },
  { id: "aerial", label: "🦅 Aerial View" },
  { id: "open-ocean", label: "⛵ Open Ocean" },
];

const MENU_AUTO_HIDE_MS = 5000;
const LONG_PRESS_MS = 480;

interface AvatarRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  dispose: () => void;
}

function createUltraWaterAvatar(reflectLayer: number): AvatarRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const suitMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.45, metalness: 0.15 }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.4,
    }),
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65, metalness: 0.02 }),
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.05 }),
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.2 }),
  );

  const enableShadowsAndReflect = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.enable(reflectLayer);
    return mesh;
  };

  // Torso
  const torso = enableShadowsAndReflect(
    new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.21, 0.44, 6, 12)), suitMat),
  );
  torso.position.y = 1.08;
  body.add(torso);

  // Chest beacon
  const chest = enableShadowsAndReflect(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.06)), accentMat),
  );
  chest.position.set(0, 1.18, 0.2);
  body.add(chest);

  // Backpack / diving fin pack
  const pack = enableShadowsAndReflect(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.34, 0.14)), bootMat),
  );
  pack.position.set(0, 1.12, -0.2);
  body.add(pack);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.54, 0);
  const skull = enableShadowsAndReflect(
    new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 14, 12)), skinMat),
  );
  const hair = enableShadowsAndReflect(
    new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.168, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      hairMat,
    ),
  );
  hair.position.y = 0.02;
  const visor = enableShadowsAndReflect(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.21, 0.07, 0.08)), accentMat),
  );
  visor.position.set(0, 0.02, 0.13);
  head.add(skull, hair, visor);
  body.add(head);

  // Arms
  const armGeo = trackGeo(new THREE.CapsuleGeometry(0.065, 0.42, 4, 8));
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 1.32, 0);
  const leftArmMesh = enableShadowsAndReflect(new THREE.Mesh(armGeo, suitMat));
  leftArmMesh.position.y = -0.22;
  leftArm.add(leftArmMesh);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 1.32, 0);
  const rightArmMesh = enableShadowsAndReflect(new THREE.Mesh(armGeo, suitMat));
  rightArmMesh.position.y = -0.22;
  rightArm.add(rightArmMesh);
  body.add(rightArm);

  // Legs
  const legGeo = trackGeo(new THREE.CapsuleGeometry(0.08, 0.52, 4, 8));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.24));

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, 0.78, 0);
  const leftLegMesh = enableShadowsAndReflect(new THREE.Mesh(legGeo, suitMat));
  leftLegMesh.position.y = -0.34;
  const leftFoot = enableShadowsAndReflect(new THREE.Mesh(footGeo, bootMat));
  leftFoot.position.set(0, -0.72, 0.04);
  leftLeg.add(leftLegMesh, leftFoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, 0.78, 0);
  const rightLegMesh = enableShadowsAndReflect(new THREE.Mesh(legGeo, suitMat));
  rightLegMesh.position.y = -0.34;
  const rightFoot = enableShadowsAndReflect(new THREE.Mesh(footGeo, bootMat));
  rightFoot.position.set(0, -0.72, 0.04);
  rightLeg.add(rightLegMesh, rightFoot);
  body.add(rightLeg);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function UltraWaterSimViewer({ title, onBack }: UltraWaterSimViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const touchInputRef = useRef({ forward: 0, right: 0, up: 0 });
  const controllerRef = useRef<{
    applyView: (id: ViewPresetId) => void;
    spawnFlotsam: () => void;
    dropRandomProp: () => void;
    clearFloaters: () => void;
    setWindSpeed: (v: number) => void;
    setSunElevation: (deg: number) => void;
  } | null>(null);

  const [activeView, setActiveView] = useState<ViewPresetId>("avatar");
  const [windSpeed, setWindSpeed] = useState(11);
  const [sunElev, setSunElev] = useState(26);
  const [fpsText, setFpsText] = useState(t("Starting…"));
  const [avatarStateText, setAvatarStateText] = useState(t("🏖️ Beach Walk"));
  const [menuVisible, setMenuVisible] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const menuVisibleRef = useRef(menuVisible);
  menuVisibleRef.current = menuVisible;
  const hideTimerRef = useRef<number | null>(null);

  const clearAutoHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearAutoHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setMenuVisible(false);
    }, MENU_AUTO_HIDE_MS);
  }, [clearAutoHideTimer]);

  const showMenu = useCallback(() => {
    setMenuVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  const hideMenu = useCallback(() => {
    clearAutoHideTimer();
    setMenuVisible(false);
  }, [clearAutoHideTimer]);

  // Arm initial 5-second auto-hide countdown on mount
  useEffect(() => {
    scheduleAutoHide();
    return () => clearAutoHideTimer();
  }, [scheduleAutoHide, clearAutoHideTimer]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const REFLECT_LAYER = 1;
    const pipelineProfile = detectRenderPipelineProfile();
    const mobile = pipelineProfile.isMobileDevice;
    const quality = mobile
      ? { resolution: 0.6, msaa: 2, reflections: true, reflectionScale: 0.35 }
      : { resolution: 1, msaa: 4, reflections: true, reflectionScale: 0.5 };

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
      });
    } catch (err) {
      setInitError(err instanceof Error ? err.message : t("WebGL2 renderer initialization failed"));
      return;
    }

    const gl = renderer.getContext() as WebGL2RenderingContext | null;
    if (!gl || !(gl instanceof WebGL2RenderingContext)) {
      setInitError(t("This browser does not support WebGL2, so the Ultra-Water four-cascade FFT ocean cannot run."));
      renderer.dispose();
      return;
    }

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(55, 1, 0.25, 10000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 1600;
    controls.minDistance = 2.4;

    const scene = new THREE.Scene();
    const sky = new SkySystem(renderer);
    sky.background.layers.enable(REFLECT_LAYER);
    scene.add(sky.background);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -450;
    sunLight.shadow.camera.right = 450;
    sunLight.shadow.camera.top = 450;
    sunLight.shadow.camera.bottom = -450;
    sunLight.shadow.camera.near = 1000;
    sunLight.shadow.camera.far = 3200;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.2;
    scene.add(sunLight);

    const sunDepthTex = new THREE.DepthTexture(1024, 1024);
    sunDepthTex.type = THREE.UnsignedIntType;
    sunDepthTex.minFilter = THREE.LinearFilter;
    sunDepthTex.magFilter = THREE.LinearFilter;
    sunDepthTex.compareFunction = THREE.LessEqualCompare;
    const sunDepthRT = new THREE.WebGLRenderTarget(1024, 1024, {
      depthBuffer: true,
      depthTexture: sunDepthTex,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const shadowDepthMat = new THREE.MeshDepthMaterial();
    const sunShadowMatrix = new THREE.Matrix4();

    const hemi = new THREE.HemisphereLight(0x8ec5ff, 0x3a3228, 0.65);
    scene.add(hemi);

    const shore = bakeShoreMap(islandHeight, ISLAND_SIZE, mobile ? 256 : 512);
    const baked = bakeWaterTextures(renderer);
    const ocean = new OceanSim(renderer, { ...defaultOceanParams(), windSpeed: 11 });
    const caustics = new WaveCaustics(renderer, ocean);
    const floatShadow = new FloaterShadow(mobile ? 512 : 1024);

    const surface = new OceanSurface(ocean, shore, sky, floatShadow.uniforms);
    surface.uniforms.uFoamTex.value = baked.foam;
    surface.uniforms.uShadowMatrix.value = sunShadowMatrix;
    surface.uniforms.uShadowMap.value = sunDepthTex;
    surface.uniforms.uRock.value.set(heroRock.x, heroRock.z, 9.5, 0);

    const terrain = createTerrain({
      sky,
      caustics: caustics.uniforms,
      floatShadow: floatShadow.uniforms,
      water: surface.uniforms,
      absorption: surface.uniforms.uAbsorption.value,
      reflectionLayer: REFLECT_LAYER,
    });
    scene.add(terrain.group);

    // Articulated 3D Avatar that can walk on the island, wade through breakers, and swim in the ocean
    const avatar = createUltraWaterAvatar(REFLECT_LAYER);
    scene.add(avatar.root);

    const reflection = new PlanarReflection(REFLECT_LAYER);
    reflection.scale = quality.reflectionScale;

    const waterScene = new THREE.Scene();
    waterScene.add(surface.mesh);
    const spray = new Spray(surface, shore, terrain.shoreRocks, mobile ? 36000 : 100000);
    waterScene.add(spray.mesh);
    const snow = new MarineSnow(surface, mobile ? 2000 : 5000);
    waterScene.add(snow.mesh);

    const floaters = new Floaters({
      scene,
      heightAt: islandHeight,
      patchMaterial: terrain.patchProp,
    });

    const query = new WaterQuery(renderer, surface, 256);
    const underwater = new UnderwaterPass(surface, camera, caustics.uniforms);
    const post = new PostFX(renderer);
    const emptyReflection = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    emptyReflection.needsUpdate = true;

    const look = { underwater: 2.0 };
    let camWater = 0;
    let avatarWater = 0;
    let wasSubmerged = false;
    let uwComp = 1;
    let hdrRT: THREE.WebGLRenderTarget | null = null;

    function makeTargets() {
      const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
      const w = Math.max(1, sz.x);
      const h = Math.max(1, sz.y);
      hdrRT?.dispose();
      hdrRT = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: quality.msaa,
        depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
      });
      if (hdrRT.depthTexture) {
        hdrRT.depthTexture.minFilter = THREE.NearestFilter;
        hdrRT.depthTexture.magFilter = THREE.NearestFilter;
      }
      post.setSize(w, h);
      reflection.setSize(w, h);
      underwater.setSize(w, h);
      surface.uniforms.uSceneColor.value = hdrRT.texture;
      surface.uniforms.uSceneDepth.value = hdrRT.depthTexture;
      surface.uniforms.uResolution.value.set(w, h);
      surface.uniforms.uNearFar.value.set(camera.near, camera.far);
    }

    function resize() {
      const w = Math.max(1, container?.clientWidth || window.innerWidth);
      const h = Math.max(1, container?.clientHeight || window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * quality.resolution);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      makeTargets();
    }
    window.addEventListener("resize", resize);

    let sunDirty = true;
    function applySun() {
      sky.update();
      sunLight.position.copy(sky.sunDir).multiplyScalar(2000);
      sunLight.color
        .setRGB(sky.sunColor.x, sky.sunColor.y, sky.sunColor.z)
        .multiplyScalar(1 / Math.max(sky.sunColor.x, 1e-4));
      sunLight.intensity = Math.PI * Math.max(sky.sunColor.x, 1e-4);
      renderer.shadowMap.needsUpdate = true;

      const scam = sunLight.shadow.camera;
      scam.position.copy(sunLight.position);
      scam.lookAt(0, 0, 0);
      scam.updateProjectionMatrix();
      scam.updateMatrixWorld(true);
      sunShadowMatrix
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(scam.projectionMatrix)
        .multiply(scam.matrixWorldInverse);
      terrain.uniforms.uSunShadowMatrix.value.copy(sunShadowMatrix);

      const prevRT = renderer.getRenderTarget();
      const prevVis = sky.background.visible;
      sky.background.visible = false;
      scene.overrideMaterial = shadowDepthMat;
      renderer.setRenderTarget(sunDepthRT);
      renderer.clear(false, true, false);
      renderer.render(scene, scam);
      scene.overrideMaterial = null;
      sky.background.visible = prevVis;
      renderer.setRenderTarget(prevRT);
      sunDirty = false;
    }

    function coastPoint(bearingDeg: number) {
      const a = THREE.MathUtils.degToRad(bearingDeg);
      let r = 100;
      while (r < 900 && islandHeight(Math.cos(a) * r, Math.sin(a) * r) > 0) r += 4;
      return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    }

    // Spawn Avatar on the sandy beach facing the breaking waves
    const spawnCoast = coastPoint(110);
    const outwardDir = spawnCoast.clone().setY(0).normalize();
    const avatarPos = spawnCoast.clone().addScaledVector(outwardDir, -10);
    avatarPos.y = Math.max(0.5, islandHeight(avatarPos.x, avatarPos.z));
    let avatarYaw = Math.atan2(outwardDir.x, outwardDir.z);
    let avatarVelY = 0;
    let avatarDiveOffset = 0;
    let walkCycle = 0;
    let followAvatar = true;
    let lastAvatarMode = "land";

    avatar.root.position.copy(avatarPos);
    avatar.root.rotation.y = avatarYaw;

    const focusCameraOnAvatar = () => {
      const backX = -Math.sin(avatarYaw) * 7.2;
      const backZ = -Math.cos(avatarYaw) * 7.2;
      camera.position.set(avatarPos.x + backX, avatarPos.y + 3.1, avatarPos.z + backZ);
      controls.target.set(avatarPos.x, avatarPos.y + 1.45, avatarPos.z);
      controls.update();
    };

    const applyView = (id: ViewPresetId) => {
      setActiveView(id);
      if (id === "avatar") {
        followAvatar = true;
        sky.params.elevation = 26;
        sky.params.azimuth = 140;
        sunDirty = true;
        setSunElev(26);
        focusCameraOnAvatar();
        return;
      }
      followAvatar = false;
      if (id === "breakers") {
        sky.params.elevation = 26;
        sky.params.azimuth = 140;
        sunDirty = true;
        setSunElev(26);
        const c = coastPoint(110);
        camera.position.set(c.x + 18, 9, c.z + 52);
        controls.target.set(c.x - 16, 1.5, c.z - 8);
      } else if (id === "surf-rock") {
        sky.params.elevation = 24;
        sky.params.azimuth = 135;
        sunDirty = true;
        setSunElev(24);
        camera.position.set(heroRock.x + 28, 7.5, heroRock.z + 32);
        controls.target.set(heroRock.x, 1.2, heroRock.z);
      } else if (id === "lagoon") {
        sky.params.elevation = 46;
        sky.params.azimuth = 155;
        sunDirty = true;
        setSunElev(46);
        const c = coastPoint(225);
        camera.position.set(c.x - 24, 18, c.z - 28);
        controls.target.set(c.x + 12, 0.5, c.z + 10);
      } else if (id === "golden-hour") {
        sky.params.elevation = 6;
        sky.params.azimuth = 250;
        sunDirty = true;
        setSunElev(6);
        const c = coastPoint(75);
        camera.position.set(c.x + 42, 11, c.z + 36);
        controls.target.set(0, 8, 0);
      } else if (id === "underwater") {
        sky.params.elevation = 42;
        sky.params.azimuth = 150;
        sunDirty = true;
        setSunElev(42);
        const c = coastPoint(125);
        const dir = c.clone().normalize();
        const p = c.clone().addScaledVector(dir, 36);
        const floor = islandHeight(p.x, p.z);
        camera.position.set(p.x, Math.max(floor + 1.5, -4.5), p.z);
        controls.target.set(p.x - dir.x * 16, -2.2, p.z - dir.z * 16);
      } else if (id === "aerial") {
        sky.params.elevation = 38;
        sky.params.azimuth = 145;
        sunDirty = true;
        setSunElev(38);
        camera.position.set(420, 220, 420);
        controls.target.set(0, 10, 0);
      } else {
        sky.params.elevation = 28;
        sky.params.azimuth = 165;
        sunDirty = true;
        setSunElev(28);
        camera.position.set(780, 14, 780);
        controls.target.set(840, 2, 840);
      }
      controls.update();
    };

    // Main-screen gesture handling: long-press (>=480ms) opens compact menu; short tap hides menu
    let pressTimer: number | null = null;
    let pressStartX = 0;
    let pressStartY = 0;
    let pressStartTime = 0;
    let pressMoved = false;
    let longPressTriggered = false;

    const cancelPressTimer = () => {
      if (pressTimer !== null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      pressStartX = e.clientX;
      pressStartY = e.clientY;
      pressStartTime = performance.now();
      pressMoved = false;
      longPressTriggered = false;
      cancelPressTimer();
      pressTimer = window.setTimeout(() => {
        if (!pressMoved) {
          longPressTriggered = true;
          showMenu();
        }
      }, LONG_PRESS_MS);
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (pressTimer === null && pressStartTime === 0) return;
      const dist = Math.hypot(e.clientX - pressStartX, e.clientY - pressStartY);
      if (dist > 10) {
        pressMoved = true;
        cancelPressTimer();
      }
    };

    const onCanvasPointerUp = () => {
      cancelPressTimer();
      const elapsedPress = performance.now() - pressStartTime;
      if (!pressMoved && !longPressTriggered && elapsedPress < 340 && menuVisibleRef.current) {
        hideMenu();
      }
      pressStartTime = 0;
    };

    const onCanvasContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onCanvasPointerDown);
    domEl.addEventListener("pointermove", onCanvasPointerMove);
    domEl.addEventListener("pointerup", onCanvasPointerUp);
    domEl.addEventListener("pointercancel", cancelPressTimer);
    domEl.addEventListener("contextmenu", onCanvasContextMenu);

    // Keyboard WASD / Arrow controls drive the Avatar directly
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement | null)?.tagName ?? "")) return;
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    controllerRef.current = {
      applyView,
      spawnFlotsam: () => {
        const origin = followAvatar ? avatarPos.clone().add(new THREE.Vector3(0, 1.5, 0)) : camera.position;
        floaters.spawn(origin, camera.getWorldDirection(new THREE.Vector3()));
      },
      dropRandomProp: () => {
        const fwd = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
        const base = followAvatar ? avatarPos : camera.position;
        const pos = base.clone().addScaledVector(fwd, 10).setY(Math.max(avatarWater, 0) + 3.5);
        floaters.add(FLOATER_KINDS[Math.floor(Math.random() * FLOATER_KINDS.length)], pos);
      },
      clearFloaters: () => floaters.clear(),
      setWindSpeed: (v: number) => {
        ocean.params.windSpeed = v;
        ocean.rebuild();
      },
      setSunElevation: (deg: number) => {
        sky.params.elevation = deg;
        sunDirty = true;
      },
    };

    const timer = new GpuTimer(gl);
    const su = surface.uniforms;
    let elapsed = 0;
    let frames = 0;
    let last = performance.now();
    let lastHud = last;
    let rafId = 0;
    let disposed = false;

    const moveFwd = new THREE.Vector3();
    const moveRight = new THREE.Vector3();
    const moveDir = new THREE.Vector3();
    const prevAvatarPos = avatarPos.clone();

    function stepAvatarAndCamera(dt: number) {
      const touch = touchInputRef.current;
      const forwardInput =
        (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
        (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) +
        touch.forward;
      const rightInput =
        (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
        (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) +
        touch.right;
      const upInput =
        (keys.has("Space") || keys.has("KeyE") ? 1 : 0) -
        (keys.has("KeyQ") || keys.has("KeyC") ? 1 : 0) +
        touch.up;
      const hasMove = Math.abs(forwardInput) > 0.01 || Math.abs(rightInput) > 0.01;

      if (hasMove && !followAvatar) {
        followAvatar = true;
        setActiveView("avatar");
        focusCameraOnAvatar();
      }

      prevAvatarPos.copy(avatarPos);

      camera.getWorldDirection(moveFwd);
      moveFwd.y = 0;
      if (moveFwd.lengthSq() < 1e-5) moveFwd.set(0, 0, -1);
      moveFwd.normalize();
      moveRight.crossVectors(moveFwd, camera.up).normalize();

      moveDir.set(0, 0, 0);
      if (hasMove) {
        moveDir
          .addScaledVector(moveFwd, forwardInput)
          .addScaledVector(moveRight, rightInput);
        if (moveDir.lengthSq() > 1) moveDir.normalize();
      }

      const groundY = islandHeight(avatarPos.x, avatarPos.z);
      const waterDepth = avatarWater - groundY;
      const isSwimming = waterDepth > 1.05;
      const isWading = !isSwimming && waterDepth > 0.12;
      const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");

      const moveSpeed = isSwimming
        ? sprint
          ? 8.5
          : 5.2
        : isWading
          ? sprint
            ? 7.0
            : 4.5
          : sprint
            ? 10.5
            : 6.2;

      if (hasMove) {
        avatarPos.x += moveDir.x * moveSpeed * dt;
        avatarPos.z += moveDir.z * moveSpeed * dt;
        const targetYaw = Math.atan2(moveDir.x, moveDir.z);
        let diff = targetYaw - avatarYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        avatarYaw += diff * Math.min(1, dt * 11);
      }

      const nextGroundY = islandHeight(avatarPos.x, avatarPos.z);
      const nextDepth = avatarWater - nextGroundY;
      const nowSwimming = nextDepth > 1.05;

      if (nowSwimming) {
        // Swim at live FFT surface or dive underwater with Q/C and surface with Space/E
        if (upInput < -0.1) {
          avatarDiveOffset = Math.max(-14, avatarDiveOffset - 4.2 * dt);
        } else if (upInput > 0.1) {
          avatarDiveOffset = Math.min(0, avatarDiveOffset + 5.0 * dt);
        } else {
          // Gentle buoyancy back toward surface when not diving
          avatarDiveOffset += (0 - avatarDiveOffset) * Math.min(1, dt * 0.45);
        }
        const targetY = Math.max(nextGroundY + 0.35, avatarWater - 1.12 + avatarDiveOffset);
        avatarPos.y += (targetY - avatarPos.y) * Math.min(1, dt * 7);
        avatarVelY = 0;
      } else {
        avatarDiveOffset = 0;
        if (avatarPos.y <= nextGroundY + 0.06 && upInput > 0.1) {
          avatarVelY = 6.2;
        }
        avatarVelY -= 16.5 * dt;
        avatarPos.y += avatarVelY * dt;
        if (avatarPos.y < nextGroundY) {
          avatarPos.y = nextGroundY;
          avatarVelY = 0;
        }
      }

      // Animate Avatar limbs for walking, wading, or swimming
      const horizSpeed = Math.hypot(avatarPos.x - prevAvatarPos.x, avatarPos.z - prevAvatarPos.z) / Math.max(dt, 1e-4);
      walkCycle += dt * (nowSwimming ? (hasMove ? 6.5 : 2.6) : hasMove ? 9.5 : 1.8);

      avatar.root.position.copy(avatarPos);
      avatar.root.rotation.y = avatarYaw;

      if (nowSwimming) {
        const swimTilt = hasMove ? 0.62 : 0.14;
        avatar.body.rotation.x += (swimTilt - avatar.body.rotation.x) * Math.min(1, dt * 6);
        avatar.body.position.y = Math.sin(walkCycle) * 0.06;
        const armSwing = hasMove ? 0.95 : 0.35;
        avatar.leftArm.rotation.x = -0.6 + Math.sin(walkCycle) * armSwing;
        avatar.rightArm.rotation.x = -0.6 - Math.sin(walkCycle) * armSwing;
        avatar.leftArm.rotation.z = 0.35;
        avatar.rightArm.rotation.z = -0.35;
        avatar.leftLeg.rotation.x = Math.sin(walkCycle * 1.4) * 0.55;
        avatar.rightLeg.rotation.x = -Math.sin(walkCycle * 1.4) * 0.55;
      } else {
        avatar.body.rotation.x += (0 - avatar.body.rotation.x) * Math.min(1, dt * 8);
        const stride = Math.min(1, horizSpeed / 5.5);
        avatar.body.position.y = Math.abs(Math.sin(walkCycle)) * 0.055 * stride;
        avatar.leftArm.rotation.z = 0.08;
        avatar.rightArm.rotation.z = -0.08;
        avatar.leftArm.rotation.x = Math.sin(walkCycle) * 0.65 * stride;
        avatar.rightArm.rotation.x = -Math.sin(walkCycle) * 0.65 * stride;
        avatar.leftLeg.rotation.x = -Math.sin(walkCycle) * 0.72 * stride;
        avatar.rightLeg.rotation.x = Math.sin(walkCycle) * 0.72 * stride;
      }

      // Move follow camera smoothly along with Avatar while preserving user orbit angle
      if (followAvatar) {
        const dx = avatarPos.x - prevAvatarPos.x;
        const dy = avatarPos.y - prevAvatarPos.y;
        const dz = avatarPos.z - prevAvatarPos.z;
        camera.position.x += dx;
        camera.position.y += dy;
        camera.position.z += dz;
        controls.target.set(avatarPos.x, avatarPos.y + 1.42, avatarPos.z);
      }

      const modeKey = nowSwimming
        ? avatarDiveOffset < -1.2
          ? "dive"
          : "swim"
        : isWading
          ? "wade"
          : "land";
      if (modeKey !== lastAvatarMode) {
        lastAvatarMode = modeKey;
        setAvatarStateText(
          modeKey === "dive"
            ? t("🤿 Deep-Sea Swim")
            : modeKey === "swim"
              ? t("🏊 Surface Swim")
              : modeKey === "wade"
                ? t("🌊 Wading Through Waves")
                : t("🏖️ Beach Walk"),
        );
      }
    }

    function renderFrame(dt: number) {
      if (!hdrRT) return;
      elapsed += dt;
      if (sunDirty) applySun();
      timer.beginFrame();

      if (query.resultCount > 0) camWater = query.result[0];
      if (query.resultCount > 1) avatarWater = query.result[4];
      floaters.ingest(query, 2);
      floaters.step(dt);
      timer.begin("floatShadow");
      floatShadow.update(renderer, floaters.scene, floaters.bodies, sky.sunDir);
      for (let i = 0; i < 8; i++) {
        const e = floaters.impacts[i];
        const age = e ? floaters.time - e.t : 1e9;
        su.uImpact.value[i].set(e?.x ?? 0, e?.z ?? 0, age, age < 30 ? e.amp : 0);
        su.uImpactSize.value[i] = e?.size ?? 1;
      }

      ocean.update(dt, timer);
      timer.begin("caustics");
      caustics.update(sky.sunDir);
      surface.update(camera, elapsed % 3600);
      spray.update();
      timer.begin("query");
      const pts = floaters.collectPoints([camera.position, avatarPos]);
      query.submit(pts, floaters.count, floaters.layout, elapsed);

      const camY = camera.position.y;
      const submerged = camY < camWater - 0.3;
      const nearSurface = camY < camWater + 1.2;
      su.uCamSide.value = camY > camWater + 0.5 ? -1 : camY < camWater - 0.5 ? 1 : 0;
      snow.update(camera, hdrRT.height, nearSurface);
      uwComp += ((submerged ? look.underwater : 1) - uwComp) * Math.min(1, dt * 3);
      post.params.exposure = uwComp;
      post.params.droplets =
        wasSubmerged && !submerged
          ? 1
          : submerged
            ? 0
            : Math.max(0, post.params.droplets - dt / 5);
      wasSubmerged = submerged;

      timer.begin("reflection");
      if (quality.reflections && !submerged) {
        reflection.render(renderer, scene, camera);
        su.uReflection.value = reflection.target.texture;
        su.uReflMatrix.value.copy(reflection.textureMatrix);
      } else {
        su.uReflection.value = emptyReflection;
      }

      timer.begin("opaque");
      renderer.setRenderTarget(hdrRT);
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      timer.begin("water");
      su.uShadowMap.value = sunDepthTex;
      hdrRT.resolveDepthBuffer = nearSurface;
      renderer.render(waterScene, camera);
      hdrRT.resolveDepthBuffer = true;

      let frame: THREE.Texture = hdrRT.texture;
      if (nearSurface) {
        timer.begin("underwater");
        frame = underwater.render(renderer, hdrRT, camY < camWater - 0.8);
      }

      timer.begin("post");
      post.render(frame, dt);
      timer.endFrame();
    }

    function loop(now: number) {
      if (disposed) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      stepAvatarAndCamera(dt);
      controls.update();
      const floor = islandHeight(camera.position.x, camera.position.z) + 0.7;
      if (camera.position.y < floor) camera.position.y = floor;
      renderFrame(dt);
      frames++;
      if (now - lastHud > 600) {
        const fps = (frames * 1000) / (now - lastHud);
        setFpsText(`${fps.toFixed(0)} FPS`);
        frames = 0;
        lastHud = now;
      }
      rafId = requestAnimationFrame(loop);
    }

    resize();
    applySun();
    applyView("avatar");
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelPressTimer();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      domEl.removeEventListener("pointerdown", onCanvasPointerDown);
      domEl.removeEventListener("pointermove", onCanvasPointerMove);
      domEl.removeEventListener("pointerup", onCanvasPointerUp);
      domEl.removeEventListener("pointercancel", cancelPressTimer);
      domEl.removeEventListener("contextmenu", onCanvasContextMenu);
      controllerRef.current = null;
      avatar.dispose();
      controls.dispose();
      hdrRT?.dispose();
      sunDepthRT.dispose();
      sunDepthTex.dispose();
      shadowDepthMat.dispose();
      emptyReflection.dispose();
      renderer.dispose();
      if (domEl.parentElement === container) {
        container.removeChild(domEl);
      }
    };
  }, [showMenu, hideMenu]);

  const setTouchMove = (forward: number, right: number, up = 0) => {
    touchInputRef.current.forward = forward;
    touchInputRef.current.right = right;
    touchInputRef.current.up = up;
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#030b16", overflow: "hidden", userSelect: "none" }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

      {initError && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            background: "rgba(3,11,22,0.92)",
            color: "#fca5a5",
            padding: 24,
            textAlign: "center",
          }}
        >
          <div>
            <h2>{t("Ultra-Water WebGL2 Initialization Failed")}</h2>
            <p>{initError}</p>
            <button type="button" className="primary" onClick={onBack}>
              {t("Return to Discovery Plaza")}
            </button>
          </div>
        </div>
      )}

      {/* Subtle hint pill when menu is auto-hidden */}
      {!menuVisible && !initError && (
        <div
          style={{
            position: "absolute",
            top: 10,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "4px 10px",
            borderRadius: 999,
            background: "rgba(6, 18, 32, 0.42)",
            color: "rgba(224, 242, 254, 0.72)",
            fontSize: 10,
            letterSpacing: "0.02em",
            pointerEvents: "none",
            backdropFilter: "blur(6px)",
            whiteSpace: "nowrap",
          }}
        >
          {avatarStateText} · {t("hold the screen to open the menu")}
        </div>
      )}

      {/* Compact Auto-Hiding Menu (auto-hides after 5s idle or tapping main screen) */}
      {menuVisible && !initError && (
        <aside
          onPointerDown={(e) => {
            e.stopPropagation();
            scheduleAutoHide();
          }}
          onPointerMove={() => scheduleAutoHide()}
          onClick={(e) => {
            e.stopPropagation();
            scheduleAutoHide();
          }}
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            width: "min(232px, calc(100vw - 20px))",
            padding: 9,
            borderRadius: 12,
            background: "rgba(6, 18, 32, 0.78)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(56, 189, 248, 0.28)",
            color: "#e2e8f0",
            fontSize: 11,
            display: "flex",
            flexDirection: "column",
            gap: 7,
            boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          }}
        >
          {/* Compact Top Row */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <button
              type="button"
              className="filter"
              style={{
                padding: "3px 8px",
                fontSize: 10,
                background: "rgba(15, 23, 42, 0.75)",
                color: "#e2e8f0",
                border: "1px solid rgba(125, 211, 252, 0.3)",
              }}
              onClick={onBack}
            >
              {t("← Plaza")}
            </button>
            <span style={{ fontSize: 10, color: "#7dd3fc", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {title} · {fpsText}
            </span>
            <button
              type="button"
              className="filter"
              aria-label={t("Hide Menu")}
              style={{ padding: "2px 6px", fontSize: 10 }}
              onClick={hideMenu}
            >
              ×
            </button>
          </div>

          <div style={{ fontSize: 10, color: "#94a3b8", display: "flex", justifyContent: "space-between" }}>
            <span>{avatarStateText}</span>
            <span>{t("WASD to walk into the water · auto-hide after 5s")}</span>
          </div>

          {/* Compact View Presets */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {VIEW_PRESETS.map((vp) => (
              <button
                key={vp.id}
                type="button"
                className={activeView === vp.id ? "primary" : "filter"}
                style={{ fontSize: 10, padding: "4px 6px", borderRadius: 7 }}
                onClick={() => {
                  controllerRef.current?.applyView(vp.id);
                  scheduleAutoHide();
                }}
              >
                {vp.label}
              </button>
            ))}
          </div>

          {/* Compact Flotsam Row */}
          <div style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              className="filter"
              style={{ flex: 1, fontSize: 10, padding: "4px 5px", borderRadius: 7 }}
              onClick={() => {
                controllerRef.current?.spawnFlotsam();
                scheduleAutoHide();
              }}
            >
              {t("🪵 Floating Debris")}
            </button>
            <button
              type="button"
              className="filter"
              style={{ flex: 1, fontSize: 10, padding: "4px 5px", borderRadius: 7 }}
              onClick={() => {
                controllerRef.current?.dropRandomProp();
                scheduleAutoHide();
              }}
            >
              {t("🎲 Drop Object")}
            </button>
            <button
              type="button"
              className="filter"
              style={{ fontSize: 10, padding: "4px 6px", borderRadius: 7 }}
              onClick={() => {
                controllerRef.current?.clearFloaters();
                scheduleAutoHide();
              }}
            >
              {t("Clear")}
            </button>
          </div>

          {/* Compact Sliders */}
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
            <span style={{ width: 52, flexShrink: 0, color: "#cbd5e1" }}>{t("Wind")} {windSpeed.toFixed(0)}m/s</span>
            <input
              type="range"
              min={3}
              max={24}
              step={1}
              value={windSpeed}
              style={{ flex: 1, height: 4 }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setWindSpeed(v);
                controllerRef.current?.setWindSpeed(v);
                scheduleAutoHide();
              }}
            />
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
            <span style={{ width: 52, flexShrink: 0, color: "#cbd5e1" }}>{t("Sun")} {sunElev.toFixed(0)}°</span>
            <input
              type="range"
              min={2}
              max={75}
              step={1}
              value={sunElev}
              style={{ flex: 1, height: 4 }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSunElev(v);
                controllerRef.current?.setSunElevation(v);
                scheduleAutoHide();
              }}
            />
          </label>
        </aside>
      )}

      {/* Minimal Translucent Touch Walk/Swim Pad for Mobile & Quick Walking */}
      {!initError && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: 12,
            bottom: 14,
            display: "grid",
            gridTemplateColumns: "32px 32px 32px",
            gridTemplateRows: "32px 32px",
            gap: 4,
            opacity: 0.65,
          }}
        >
          <div />
          <button
            type="button"
            aria-label={t("Move Forward")}
            style={{
              borderRadius: 8,
              border: "1px solid rgba(125,211,252,0.3)",
              background: "rgba(6,18,32,0.65)",
              color: "#e0f2fe",
              fontSize: 12,
              cursor: "pointer",
            }}
            onPointerDown={() => setTouchMove(1, 0)}
            onPointerUp={() => setTouchMove(0, 0)}
            onPointerLeave={() => setTouchMove(0, 0)}
            onPointerCancel={() => setTouchMove(0, 0)}
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            aria-label={t("Move Left")}
            style={{
              borderRadius: 8,
              border: "1px solid rgba(125,211,252,0.3)",
              background: "rgba(6,18,32,0.65)",
              color: "#e0f2fe",
              fontSize: 12,
              cursor: "pointer",
            }}
            onPointerDown={() => setTouchMove(0, -1)}
            onPointerUp={() => setTouchMove(0, 0)}
            onPointerLeave={() => setTouchMove(0, 0)}
            onPointerCancel={() => setTouchMove(0, 0)}
          >
            ◀
          </button>
          <button
            type="button"
            aria-label={t("Move Backward")}
            style={{
              borderRadius: 8,
              border: "1px solid rgba(125,211,252,0.3)",
              background: "rgba(6,18,32,0.65)",
              color: "#e0f2fe",
              fontSize: 12,
              cursor: "pointer",
            }}
            onPointerDown={() => setTouchMove(-1, 0)}
            onPointerUp={() => setTouchMove(0, 0)}
            onPointerLeave={() => setTouchMove(0, 0)}
            onPointerCancel={() => setTouchMove(0, 0)}
          >
            ▼
          </button>
          <button
            type="button"
            aria-label={t("Move Right")}
            style={{
              borderRadius: 8,
              border: "1px solid rgba(125,211,252,0.3)",
              background: "rgba(6,18,32,0.65)",
              color: "#e0f2fe",
              fontSize: 12,
              cursor: "pointer",
            }}
            onPointerDown={() => setTouchMove(0, 1)}
            onPointerUp={() => setTouchMove(0, 0)}
            onPointerLeave={() => setTouchMove(0, 0)}
            onPointerCancel={() => setTouchMove(0, 0)}
          >
            ▶
          </button>
        </div>
      )}
    </div>
  );
}
