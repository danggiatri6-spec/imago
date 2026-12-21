import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import {
  createVRMAnimationClip,
  type VRMAnimation,
  VRMAnimationLoaderPlugin,
} from "@pixiv/three-vrm-animation";
import type {
  AssetLoadState,
  AvatarExpressionPreset,
  AvatarGesturePreset,
  VrmMetaSummary,
} from "../../types";
import builtinJumpVrmaUrl from "../../../public/vrma/Jump.vrma?url";
import builtinFlyVrmaUrl from "../../../public/vrma/Fly.vrma?url";
import { worldAssetCache } from "../assets/assetCache";
import { configureCompressedGltfLoader } from "../assets/compressedAssetLoaders";
import {
  getMakeHumanEntryById,
  loadMakeHumanBodyGroup,
  loadMakeHumanWearableGroup,
  parseMakeHumanBodyIdFromUri,
  type MakeHumanNormalization,
} from "./makehumanLoader";
import {
  applyMakeHumanSlAnimationFrame,
  bindMakeHumanGroupToRig,
  createMakeHumanRig,
  preloadMakeHumanSlRigData,
  type MakeHumanRigInstance,
} from "./makehumanRig";
import {
  type AvatarAccessoryId,
  classifyVrmWearableMesh,
  getOutfitTheme,
  getWearableSpec,
  type OutfitThemeId,
  type VrmNativeWearableMesh,
} from "./freeAvatarCatalogue";
import { applyVrmProceduralFrame, computeAutoBlinkWeight } from "./vrmPose";
import { createEmptyVrmLiveFaceState, lerpVrmFaceState, type VrmLiveFaceState } from "./expressionPackLibrary";
import {
  applyRuthMaxStyleAndOutfit,
  applySlBentoPoseFrame,
  buildBuiltinRuthMaxAvatar,
  loadRuthMaxAvatarFromRepo,
  parseRuthMaxVariantFromUri,
  RUTH_MAX_GITHUB_REPO,
  type RuthMaxRigInstance,
  type RuthMaxVariant,
} from "./ruthMaxAvatarLoader";
import {
  SL_SHAPE_EVENT,
  SL_SKIN_EVENT,
  computeSlAppearanceRigMetrics,
  loadSavedSlShape,
  loadSavedSlSkin,
  type SlShapeParams,
  type SlSkinSlots,
} from "./SlShapeAndSkinEditor";
import { extractVrmMeta } from "./vrmUtils";
import {
  applyAvatarRenderStyleToScene,
  applyAnimeBeautyProportionsToVrm,
  AVATAR_STYLE_SPECS,
  DEFAULT_AVATAR_STYLE,
  getToonGradientMap,
  SKIN_TONE_HEX,
  type AvatarStyleConfig,
} from "./avatarStyleConverter";

export interface VrmAvatarProps {
  vrmUrl?: string | null;
  useSlBuiltinAvatar?: boolean;
  ruthMaxVariant?: RuthMaxVariant;
  vrmaUrl?: string | null;
  vrmaPlaying?: boolean;
  outfitTheme?: OutfitThemeId;
  baseOutfitEquipped?: boolean;
  accessories?: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  hiddenVrmMeshIds?: string[];
  gesture: AvatarGesturePreset;
  expression: AvatarExpressionPreset;
  reducedMotion?: boolean;
  avatarStyle?: AvatarStyleConfig;
  liveFaceStateRef?: MutableRefObject<VrmLiveFaceState>;
  onMetaLoaded?: (meta: VrmMetaSummary | null) => void;
  onNativeWearablesDetected?: (meshes: VrmNativeWearableMesh[]) => void;
  onStateChange?: (state: AssetLoadState, error?: string) => void;
  onVrmaStateChange?: (state: AssetLoadState, clipName?: string, error?: string) => void;
}

const FACE_OR_SKIN_REGEX = /face|skin|body|eye|iris|mouth|brow|lash|teeth|tongue|hair|ear/i;

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m.dispose());
    } else if (mesh.material) {
      mesh.material.dispose();
    }
  });
}

function buildAccessoryMeshGroup(
  id: AvatarAccessoryId,
  primaryHex: string,
  accentHex: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `WorldAccessory_${id}`;
  const primary = new THREE.Color(primaryHex);
  const accent = new THREE.Color(accentHex);

  if (id === "hair-bob" || id === "hair-long") {
    const hairMat = new THREE.MeshStandardMaterial({
      color: "#231b18",
      roughness: 0.46,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const isLong = id === "hair-long";
    // Crown cap
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.112, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat,
    );
    crown.position.set(0, 0.088, -0.008);
    crown.scale.set(1.0, 1.04, 1.08);
    // Back volume
    const back = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106, isLong ? 0.145 : 0.115, isLong ? 0.38 : 0.18, 20, 1, true, Math.PI * 0.55, Math.PI * 0.9),
      hairMat,
    );
    back.position.set(0, isLong ? -0.08 : 0.02, -0.015);
    group.add(crown, back);
    // Side locks framing face
    for (const side of [-1, 1]) {
      const lock = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.026, isLong ? 0.28 : 0.12, 6, 12),
        hairMat,
      );
      lock.position.set(side * 0.092, isLong ? -0.03 : 0.04, 0.028);
      lock.rotation.z = side * 0.08;
      group.add(lock);
    }
    // Forehead bangs
    const bangs = new THREE.Mesh(
      new THREE.SphereGeometry(0.106, 18, 12, -Math.PI * 0.35, Math.PI * 0.7, Math.PI * 0.18, Math.PI * 0.28),
      hairMat,
    );
    bangs.position.set(0, 0.092, 0.012);
    bangs.rotation.y = Math.PI / 2;
    group.add(bangs);
  } else if (id === "sneakers" || id === "boots") {
    const isBoot = id === "boots";
    const upperMat = new THREE.MeshStandardMaterial({
      color: isBoot ? "#1e1b18" : primary,
      roughness: isBoot ? 0.42 : 0.55,
      metalness: isBoot ? 0.15 : 0.05,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: isBoot ? "#0f172a" : "#f1f5f9",
      roughness: 0.75,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.4,
    });
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.026, 0.245), soleMat);
    sole.position.set(0, -0.072, 0.055);
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.046, 0.135, 8, 14),
      upperMat,
    );
    upper.rotation.x = Math.PI / 2;
    upper.scale.set(1.04, 1.0, 0.85);
    upper.position.set(0, -0.045, 0.06);
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.054, isBoot ? 0.14 : 0.055, 16),
      upperMat,
    );
    cuff.position.set(0, isBoot ? 0.01 : -0.025, -0.005);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.014, 0.09), trimMat);
    stripe.position.set(0, -0.052, 0.045);
    group.add(sole, upper, cuff, stripe);
  } else if (id === "cat-ears") {
    const outerMat = new THREE.MeshStandardMaterial({ color: "#232533", roughness: 0.45 });
    const innerMat = new THREE.MeshStandardMaterial({
      color: "#ffb4cc",
      emissive: "#ff7aa8",
      emissiveIntensity: 0.2,
      roughness: 0.5,
    });
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.085, 0.21, 0.01);
      ear.rotation.z = -side * 0.28;
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 4), outerMat);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.075, 4), innerMat);
      inner.position.set(0, -0.005, 0.014);
      ear.add(outer, inner);
      group.add(ear);
    }
  } else if (id === "angel-halo") {
    const mat = new THREE.MeshStandardMaterial({
      color: "#fff4b8",
      emissive: "#ffd559",
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.4,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 12, 32), mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.3, -0.01);
    group.add(ring);
  } else if (id === "witch-hat") {
    const hatMat = new THREE.MeshStandardMaterial({ color: "#241d3a", roughness: 0.65 });
    const bandMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.018, 28), hatMat);
    brim.position.set(0, 0.2, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.036, 24), bandMat);
    band.position.set(0, 0.225, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.28, 24), hatMat);
    cone.position.set(0, 0.36, -0.015);
    cone.rotation.x = -0.14;
    group.add(brim, band, cone);
  } else if (id === "academy-ribbon") {
    const mat = new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.4,
      metalness: 0.1,
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), mat);
    knot.position.set(0, 0.08, 0.115);
    const leftWing = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.095, 4), mat);
    leftWing.position.set(-0.05, 0.08, 0.115);
    leftWing.rotation.z = -Math.PI / 2;
    const rightWing = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.095, 4), mat);
    rightWing.position.set(0.05, 0.08, 0.115);
    rightWing.rotation.z = Math.PI / 2;
    group.add(knot, leftWing, rightWing);
  } else if (id === "fairy-wings") {
    const wingMat = new THREE.MeshStandardMaterial({
      color: "#d9f9ff",
      emissive: accent,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.68,
      roughness: 0.15,
      side: THREE.DoubleSide,
    });
    for (const side of [-1, 1]) {
      const upper = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18), wingMat);
      upper.scale.set(1.35, 0.62, 1);
      upper.position.set(side * 0.24, 0.14, -0.16);
      upper.rotation.y = side * 0.42;
      upper.rotation.z = side * 0.32;

      const lower = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), wingMat);
      lower.scale.set(1.15, 0.58, 1);
      lower.position.set(side * 0.18, -0.02, -0.15);
      lower.rotation.y = side * 0.38;
      lower.rotation.z = -side * 0.25;
      group.add(upper, lower);
    }
  } else if (id === "cape-cloak") {
    // Flowing starry shoulder cape attached to upperChest
    const cloakMat = new THREE.MeshStandardMaterial({
      color: primary,
      roughness: 0.55,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.3,
      roughness: 0.35,
    });
    const mantle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.38, 0.68, 20, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      cloakMat,
    );
    mantle.position.set(0, -0.22, -0.05);
    mantle.rotation.x = 0.14;
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.016, 8, 24), trimMat);
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(0, 0.13, 0.0);
    group.add(mantle, clasp);
  } else if (id === "pleated-skirt") {
    // Stylized pleated academy skirt attached to hips
    const skirtMat = new THREE.MeshStandardMaterial({
      color: primary,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.31, 0.34, 24, 1, true), skirtMat);
    skirt.position.set(0, -0.16, 0);
    const hemStripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.285, 0.308, 0.04, 24, 1, true),
      stripeMat,
    );
    hemStripe.position.set(0, -0.3, 0);
    group.add(skirt, hemStripe);
  } else if (id === "cyber-backpack") {
    const packMat = new THREE.MeshStandardMaterial({
      color: "#1e2436",
      roughness: 0.38,
      metalness: 0.35,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.12), packMat);
    body.position.set(0, -0.02, -0.19);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.02), glowMat);
    strip.position.set(0, 0.05, -0.255);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.05), packMat);
    pocket.position.set(0, -0.08, -0.26);
    group.add(body, strip, pocket);
  } else if (id === "glow-wand") {
    // Handheld magical star wand (rightHand)
    const shaftMat = new THREE.MeshStandardMaterial({
      color: "#e2e8f0",
      metalness: 0.55,
      roughness: 0.25,
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: "#fff8d6",
      emissive: accent,
      emissiveIntensity: 1.25,
      roughness: 0.15,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.62, 12), shaftMat);
    shaft.position.set(0, 0.22, 0.04);
    shaft.rotation.x = 0.25;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), orbMat);
    gem.position.set(0, 0.54, 0.12);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 10, 24), orbMat);
    halo.position.set(0, 0.54, 0.12);
    group.add(shaft, gem, halo);
  } else if (id === "parasol") {
    // Handheld Wagasa parasol (rightHand)
    const woodMat = new THREE.MeshStandardMaterial({ color: "#4a2e1d", roughness: 0.65 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: primary,
      emissive: accent,
      emissiveIntensity: 0.15,
      roughness: 0.55,
      side: THREE.DoubleSide,
    });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.85, 10), woodMat);
    handle.position.set(0, 0.36, -0.02);
    handle.rotation.x = -0.18;
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.22, 20, 1, true), canopyMat);
    canopy.position.set(0, 0.78, -0.1);
    canopy.rotation.x = -0.18;
    group.add(handle, canopy);
  } else if (id === "lantern") {
    // Handheld glowing sea-star lantern (leftHand)
    const frameMat = new THREE.MeshStandardMaterial({ color: "#2b211a", metalness: 0.4, roughness: 0.45 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: "#ffefba",
      emissive: "#ffb347",
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.9,
      roughness: 0.2,
    });
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 16), frameMat);
    handle.position.set(0, -0.04, 0.03);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.16, 12), lightMat);
    body.position.set(0, -0.15, 0.03);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.055, 12), frameMat);
    cap.position.set(0, -0.06, 0.03);
    group.add(handle, body, cap);
  }

  return group;
}

/**
 * Stylized WORLD humanoid fallback rendered when no .vrm file is selected yet,
 * allowing immediate third-person traversal, outfit toggle/coloring, and accessory/prop equip & unequip.
 */
function DefaultHumanoidAvatar({
  gesture,
  expression,
  outfitTheme = "original",
  baseOutfitEquipped = true,
  accessories = [],
  reducedMotion = false,
  liveFaceStateRef,
  avatarStyle = DEFAULT_AVATAR_STYLE,
}: {
  gesture: AvatarGesturePreset;
  expression: AvatarExpressionPreset;
  outfitTheme?: OutfitThemeId;
  baseOutfitEquipped?: boolean;
  accessories?: AvatarAccessoryId[];
  reducedMotion?: boolean;
  liveFaceStateRef?: MutableRefObject<VrmLiveFaceState>;
  avatarStyle?: AvatarStyleConfig;
}) {
  const smoothedFallbackFaceRef = useRef<VrmLiveFaceState>(createEmptyVrmLiveFaceState());
  const rootRef = useRef<THREE.Group>(null);
  const headAnchorRef = useRef<THREE.Group>(null);
  const chestAnchorRef = useRef<THREE.Group>(null);
  const hipsAnchorRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftHandAnchorRef = useRef<THREE.Group>(null);
  const rightHandAnchorRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const theme = getOutfitTheme(outfitTheme);
  const torsoColor = baseOutfitEquipped ? theme.primaryColor : "#e2d6cc";
  const sleeveColor = baseOutfitEquipped ? theme.primaryColor : "#e2d6cc";
  const legColor = baseOutfitEquipped ? "#18202b" : "#cbd5e1";

  const visorColor =
    expression === "happy"
      ? "#b8f36b"
      : expression === "angry"
        ? "#f87171"
        : expression === "sad"
          ? "#60a5fa"
          : expression === "surprised"
            ? "#facc15"
            : theme.accentColor;

  useEffect(() => {
    const anchors = {
      head: headAnchorRef.current,
      upperChest: chestAnchorRef.current,
      hips: hipsAnchorRef.current,
      rightHand: rightHandAnchorRef.current,
      leftHand: leftHandAnchorRef.current,
    };
    const mounted: THREE.Group[] = [];

    for (const accId of accessories) {
      const spec = getWearableSpec(accId);
      if (spec?.bone === "feet") continue;
      const grp = buildAccessoryMeshGroup(accId, theme.primaryColor, theme.accentColor);
      const target = anchors[spec?.bone ?? "head"];
      if (target) {
        target.add(grp);
        mounted.push(grp);
      }
    }

    return () => {
      for (const grp of mounted) {
        grp.parent?.remove(grp);
        disposeObject3D(grp);
      }
    };
  }, [accessories, theme.primaryColor, theme.accentColor]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (liveFaceStateRef) {
      const spd = liveFaceStateRef.current.activeWeight > 0.5 ? 14 : 6.5;
      lerpVrmFaceState(smoothedFallbackFaceRef.current, liveFaceStateRef.current, Math.min(1, delta * spd));
    }
    const fFace = smoothedFallbackFaceRef.current;
    if (headAnchorRef.current) {
      const flyHeadPitchOffset = gesture === "fly" ? 1.12 : 0;
      headAnchorRef.current.rotation.x = flyHeadPitchOffset + fFace.headPitch * fFace.activeWeight;
      headAnchorRef.current.rotation.y = fFace.headYaw * fFace.activeWeight;
      headAnchorRef.current.rotation.z = fFace.headRoll * fFace.activeWeight;
    }
    const scale = reducedMotion ? 0.25 : 1;
    if (rootRef.current) {
      rootRef.current.rotation.x =
        gesture === "bow"
          ? 0.45 * scale
          : gesture === "fly"
            ? 0
            : gesture === "jump-charge"
              ? 0.32 * scale
              : gesture === "jump"
                ? 0.16 * scale
              : gesture === "run"
                ? 0.12 * scale
            : gesture === "shock"
              ? -0.2 * scale
              : gesture === "laugh"
                ? (-0.1 + Math.sin(t * 10) * 0.06) * scale
                : 0;
      rootRef.current.rotation.z =
        gesture === "dance"
          ? Math.sin(t * 6.4) * 0.12 * scale
          : gesture === "shy"
            ? Math.sin(t * 2.4) * 0.08 * scale
            : 0;
      rootRef.current.rotation.y = gesture === "pout" ? -0.24 * scale : 0;
    }
    const swing =
      gesture === "walk"
        ? Math.sin(t * 6.5) * 0.45 * scale
        : gesture === "run"
          ? Math.sin(t * 9.5) * 0.72 * scale
          : gesture === "dance"
            ? Math.sin(t * 6.4) * 0.28 * scale
            : 0;

    if (gesture === "jump-charge") {
      if (leftLegRef.current) leftLegRef.current.rotation.x = -0.95;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -0.95;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = 1.65;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = 1.65;
    } else if (gesture === "jump") {
      if (leftLegRef.current) leftLegRef.current.rotation.x = -0.88;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -0.52;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = 1.52;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = 1.15;
    } else if (gesture === "fly") {
      const hover = Math.sin(t * 2.8) * 0.06 * scale;
      if (leftLegRef.current) leftLegRef.current.rotation.x = 0.1 + hover;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0.2 - hover;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = 0.15;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = 0.42;
    } else {
      if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = Math.max(0, -swing * 0.55);
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = Math.max(0, swing * 0.55);
    }
    if (leftArmRef.current) {
      if (gesture === "cheer") {
        leftArmRef.current.rotation.x = -2.5;
        leftArmRef.current.rotation.z = Math.sin(t * 7.2) * 0.28 * scale + 0.32;
      } else if (gesture === "shock") {
        leftArmRef.current.rotation.x = -1.65;
        leftArmRef.current.rotation.z = 0.28;
      } else if (gesture === "shy" || gesture === "pout") {
        leftArmRef.current.rotation.x = -0.85;
        leftArmRef.current.rotation.z = -0.35;
      } else if (gesture === "laugh") {
        leftArmRef.current.rotation.x = -0.75 + Math.sin(t * 10) * 0.18 * scale;
        leftArmRef.current.rotation.z = -0.2;
      } else if (gesture === "jump-charge") {
        leftArmRef.current.rotation.x = 0.72;
        leftArmRef.current.rotation.z = 0.25;
      } else if (gesture === "jump") {
        leftArmRef.current.rotation.x = -2.15;
        leftArmRef.current.rotation.z = 0.48;
      } else if (gesture === "fly") {
        leftArmRef.current.rotation.x = 0.36;
        leftArmRef.current.rotation.z = 0.88 + Math.sin(t * 4.2) * 0.16 * scale;
      } else if (gesture === "dance") {
        leftArmRef.current.rotation.x = -1.1 + Math.sin(t * 6.4) * 0.65 * scale;
        leftArmRef.current.rotation.z = 0.35;
      } else {
        leftArmRef.current.rotation.x = -swing * 0.85;
        leftArmRef.current.rotation.z = 0;
      }
    }
    if (rightArmRef.current) {
      if (gesture === "wave") {
        rightArmRef.current.rotation.x = -2.4;
        rightArmRef.current.rotation.z = Math.sin(t * 8) * 0.35 * scale - 0.3;
      } else if (gesture === "cheer") {
        rightArmRef.current.rotation.x = -2.5;
        rightArmRef.current.rotation.z = -Math.sin(t * 7.2) * 0.28 * scale - 0.32;
      } else if (gesture === "shock") {
        rightArmRef.current.rotation.x = -1.65;
        rightArmRef.current.rotation.z = -0.28;
      } else if (gesture === "shy" || gesture === "pout") {
        rightArmRef.current.rotation.x = -0.85;
        rightArmRef.current.rotation.z = 0.35;
      } else if (gesture === "laugh") {
        rightArmRef.current.rotation.x = -0.75 - Math.sin(t * 10) * 0.18 * scale;
        rightArmRef.current.rotation.z = 0.2;
      } else if (gesture === "jump-charge") {
        rightArmRef.current.rotation.x = 0.72;
        rightArmRef.current.rotation.z = -0.25;
      } else if (gesture === "jump") {
        rightArmRef.current.rotation.x = -2.15;
        rightArmRef.current.rotation.z = -0.48;
      } else if (gesture === "fly") {
        rightArmRef.current.rotation.x = 0.36;
        rightArmRef.current.rotation.z = -0.88 - Math.sin(t * 4.2) * 0.16 * scale;
      } else if (gesture === "dance") {
        rightArmRef.current.rotation.x = -1.1 - Math.sin(t * 6.4) * 0.65 * scale;
        rightArmRef.current.rotation.z = -0.35;
      } else {
        rightArmRef.current.rotation.x = swing * 0.85;
        rightArmRef.current.rotation.z = 0;
      }
    }
  });

  const skinColor = SKIN_TONE_HEX[avatarStyle.skinTone].hex;
  const hairColor = "#1f2437";
  const eyeIrisColor = visorColor;
  const beautyOn = Boolean(avatarStyle.animeBeautyFilter);
  const avatarStrength = Math.max(0, Math.min(1, avatarStyle.styleStrength ?? 1.0));
  const beautyHeadScale: [number, number, number] = beautyOn ? [1.10, 1.12, 1.08] : [1, 1, 1];
  const beautyFaceScale: [number, number, number] = beautyOn ? [0.88, 1.08, 0.89] : [0.96, 1.05, 0.92];
  const beautyEyeScale: [number, number, number] = beautyOn ? [1.18, 1.24, 1.0] : [1, 1, 1];
  const beautyTorsoScale: [number, number, number] = beautyOn ? [0.85, 0.98, 0.72] : [1.0, 1.0, 0.78];
  const beautyLegScale: [number, number, number] = beautyOn ? [0.92, 1.14, 0.92] : [1, 1, 1];
  const beautyYOffset = beautyOn ? 0.11 : 0;

  return (
    <group ref={rootRef} name="DefaultHumanoidAvatar" userData={{ isAvatar: true }}>
      {/* Anime / Manga Head (larger head-to-body ratio, expressive big eyes, bangs & hair) */}
      <group ref={headAnchorRef} position={[0, 1.49 + beautyYOffset, 0]} scale={beautyHeadScale}>
        {/* Main Face / Head */}
        <mesh castShadow scale={beautyFaceScale}>
          <sphereGeometry args={[0.215, 24, 24]} />
          {avatarStyle.style === "comic" ? (
            <meshToonMaterial
              color={skinColor}
              gradientMap={getToonGradientMap(AVATAR_STYLE_SPECS.comic.toonBands)}
              emissive={AVATAR_STYLE_SPECS.comic.emissiveTint}
              emissiveIntensity={AVATAR_STYLE_SPECS.comic.emissiveIntensity * avatarStrength}
            />
          ) : (
            <meshStandardMaterial
              color={skinColor}
              roughness={AVATAR_STYLE_SPECS[avatarStyle.style].roughness}
              metalness={AVATAR_STYLE_SPECS[avatarStyle.style].metalness}
              emissive={AVATAR_STYLE_SPECS[avatarStyle.style].emissiveTint}
              emissiveIntensity={AVATAR_STYLE_SPECS[avatarStyle.style].emissiveIntensity}
            />
          )}
        </mesh>
        {avatarStyle.style === "comic" && (
          <mesh scale={[0.96 * 1.05, 1.05 * 1.05, 0.92 * 1.05]}>
            <sphereGeometry args={[0.215, 24, 24]} />
            <meshBasicMaterial color="#171422" side={THREE.BackSide} />
          </mesh>
        )}

        {/* Anime Hair Crown & Back Hair */}
        <mesh position={[0, 0.04, 0.032]} castShadow scale={[1.02, 1.02, 1.0]}>
          <sphereGeometry args={[0.222, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>
        {/* Side Hair Locks framing the cheeks */}
        <mesh position={[-0.175, -0.05, -0.06]} rotation={[0.1, 0, 0.14]} castShadow>
          <capsuleGeometry args={[0.042, 0.16, 6, 10]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>
        <mesh position={[0.175, -0.05, -0.06]} rotation={[0.1, 0, -0.14]} castShadow>
          <capsuleGeometry args={[0.042, 0.16, 6, 10]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>
        {/* Front Manga Bangs */}
        <mesh position={[-0.085, 0.11, -0.172]} rotation={[-0.38, 0.22, 0.18]} castShadow>
          <coneGeometry args={[0.065, 0.14, 6]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>
        <mesh position={[0.0, 0.115, -0.184]} rotation={[-0.42, 0, 0]} castShadow>
          <coneGeometry args={[0.072, 0.15, 6]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>
        <mesh position={[0.085, 0.11, -0.172]} rotation={[-0.38, -0.22, -0.18]} castShadow>
          <coneGeometry args={[0.065, 0.14, 6]} />
          <meshStandardMaterial color={hairColor} roughness={0.55} />
        </mesh>

        {/* Big Expressive Manga Eyes (facing -Z) */}
        {([-1, 1] as const).map((side) => (
          <group key={side} position={[side * 0.076, -0.008, -0.182]} rotation={[0, side * -0.22, 0]} scale={beautyEyeScale}>
            {/* Sclera (large anime eye white) */}
            <mesh scale={[1.0, 1.28, 0.35]}>
              <sphereGeometry args={[0.043, 16, 14]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Upper Eyelash / Ink Arch */}
            <mesh position={[0, 0.042, -0.006]} rotation={[0.15, 0, side * -0.08]}>
              <boxGeometry args={[0.088, 0.016, 0.022]} />
              <meshBasicMaterial color="#14151e" />
            </mesh>
            {/* Colored Iris */}
            <mesh position={[0, -0.002, -0.012]} scale={[0.92, 1.18, 0.35]}>
              <sphereGeometry args={[0.031, 16, 14]} />
              <meshBasicMaterial color={eyeIrisColor} />
            </mesh>
            {/* Deep Pupil */}
            <mesh position={[0, -0.002, -0.017]} scale={[0.85, 1.1, 0.35]}>
              <sphereGeometry args={[0.018, 12, 12]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            {/* Primary Anime Eye Highlight */}
            <mesh position={[-0.012, 0.016, -0.022]} scale={[1.0, 1.0, 0.4]}>
              <sphereGeometry args={[0.0095, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Secondary Lower Sparkle */}
            <mesh position={[0.011, -0.014, -0.021]} scale={[1.0, 1.0, 0.4]}>
              <sphereGeometry args={[0.0055, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Eyebrow */}
            <mesh position={[0, 0.068, -0.004]} rotation={[0, 0, side * 0.08]}>
              <boxGeometry args={[0.068, 0.009, 0.012]} />
              <meshBasicMaterial color={hairColor} />
            </mesh>
            {/* Soft Cheek Blush */}
            <mesh position={[side * 0.02, -0.055, 0.008]} scale={[1.4, 0.75, 0.3]}>
              <sphereGeometry args={[0.022, 10, 10]} />
              <meshBasicMaterial color="#fda4af" transparent opacity={0.55} />
            </mesh>
          </group>
        ))}

        {/* Small Manga Nose & Cute Mouth */}
        <mesh position={[0, -0.048, -0.198]}>
          <sphereGeometry args={[0.008, 8, 8]} />
          <meshBasicMaterial color="#d48c70" />
        </mesh>
        <mesh position={[0, -0.092, -0.186]}>
          <boxGeometry args={[0.036, 0.008, 0.01]} />
          <meshBasicMaterial color="#b45353" />
        </mesh>

        {/* Slim Anime Neck */}
        <mesh position={[0, -0.22, 0]} castShadow>
          <cylinderGeometry args={[0.046, 0.054, 0.14, 12]} />
          <meshStandardMaterial color={skinColor} roughness={0.45} />
        </mesh>
      </group>

      {/* Slim Anime Torso (narrower than head for authentic manga silhouette) */}
      <group ref={chestAnchorRef} position={[0, 1.11 + beautyYOffset, 0]}>
        <mesh castShadow scale={beautyTorsoScale}>
          <capsuleGeometry args={[0.128, 0.28, 8, 16]} />
          {avatarStyle.style === "comic" ? (
            <meshToonMaterial
              color={torsoColor}
              gradientMap={getToonGradientMap(AVATAR_STYLE_SPECS.comic.toonBands)}
            />
          ) : (
            <meshStandardMaterial
              color={torsoColor}
              roughness={avatarStyle.style === "semi-realistic" ? 0.38 : 0.45}
              metalness={avatarStyle.style === "semi-realistic" ? 0.08 : 0.14}
            />
          )}
        </mesh>
        {avatarStyle.style === "comic" && (
          <mesh scale={[1.045, 1.045, 0.78 * 1.045]}>
            <capsuleGeometry args={[0.128, 0.28, 8, 16]} />
            <meshBasicMaterial color="#171422" side={THREE.BackSide} />
          </mesh>
        )}
        {baseOutfitEquipped && (
          <mesh position={[0, 0.16, 0]} castShadow scale={[1.0, 1.0, 0.8]}>
            <cylinderGeometry args={[0.118, 0.142, 0.075, 16]} />
            <meshStandardMaterial color={theme.accentColor} roughness={0.4} />
          </mesh>
        )}
      </group>

      <group ref={hipsAnchorRef} position={[0, 0.86, 0]} />

      {/* Slender Anime Arms & Hands */}
      <group ref={leftArmRef} position={[-0.195, 1.23, 0]}>
        <mesh position={[0, -0.12, 0]} castShadow>
          <capsuleGeometry args={[0.046, 0.33, 6, 12]} />
          <meshStandardMaterial color={sleeveColor} roughness={0.45} />
        </mesh>
        <mesh position={[0, -0.32, 0]} castShadow>
          <sphereGeometry args={[0.044, 10, 10]} />
          <meshStandardMaterial color={skinColor} roughness={0.45} />
        </mesh>
        <group ref={leftHandAnchorRef} position={[0, -0.32, 0.02]} />
      </group>
      <group ref={rightArmRef} position={[0.195, 1.23, 0]}>
        <mesh position={[0, -0.12, 0]} castShadow>
          <capsuleGeometry args={[0.046, 0.33, 6, 12]} />
          <meshStandardMaterial color={sleeveColor} roughness={0.45} />
        </mesh>
        <mesh position={[0, -0.32, 0]} castShadow>
          <sphereGeometry args={[0.044, 10, 10]} />
          <meshStandardMaterial color={skinColor} roughness={0.45} />
        </mesh>
        <group ref={rightHandAnchorRef} position={[0, -0.32, 0.02]} />
      </group>

      {/* Slender Anime Legs & Shoes */}
      <group ref={leftLegRef} position={[-0.082, 0.80 + beautyYOffset, 0]} scale={beautyLegScale}>
        <mesh position={[0, -0.17, 0]} castShadow>
          <capsuleGeometry args={[0.056, 0.25, 6, 12]} />
          <meshStandardMaterial color={legColor} roughness={0.6} />
        </mesh>
        <group ref={leftKneeRef} position={[0, -0.36, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.048, 0.27, 6, 12]} />
            <meshStandardMaterial color={legColor} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.36, -0.025]} castShadow>
            <boxGeometry args={[0.095, 0.065, 0.16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.5} />
          </mesh>
        </group>
      </group>
      <group ref={rightLegRef} position={[0.082, 0.80 + beautyYOffset, 0]} scale={beautyLegScale}>
        <mesh position={[0, -0.17, 0]} castShadow>
          <capsuleGeometry args={[0.056, 0.25, 6, 12]} />
          <meshStandardMaterial color={legColor} roughness={0.6} />
        </mesh>
        <group ref={rightKneeRef} position={[0, -0.36, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.048, 0.27, 6, 12]} />
            <meshStandardMaterial color={legColor} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.36, -0.025]} castShadow>
            <boxGeometry args={[0.095, 0.065, 0.16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.5} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/**
 * Loads and animates a VRM 0.x or VRM 1.0 avatar via @pixiv/three-vrm,
 * with external VRMA animation playback, dynamic outfit material tinting,
 * native VRM clothing mesh toggling, bone-attached 3D garments/accessories/props,
 * SpringBone physics, expression presets, and GPU disposal.
 */
export function VrmAvatar({
  vrmUrl,
  useSlBuiltinAvatar = true,
  ruthMaxVariant = "max",
  vrmaUrl,
  vrmaPlaying = true,
  outfitTheme = "original",
  baseOutfitEquipped = true,
  accessories = [],
  equippedMakehumanIds = [],
  hiddenVrmMeshIds = [],
  gesture,
  expression,
  reducedMotion = false,
  avatarStyle = DEFAULT_AVATAR_STYLE,
  liveFaceStateRef,
  onMetaLoaded,
  onNativeWearablesDetected,
  onStateChange,
  onVrmaStateChange,
}: VrmAvatarProps) {
  const [vrmInstance, setVrmInstance] = useState<VRM | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const makehumanBodyId = parseMakeHumanBodyIdFromUri(vrmUrl);
  const effectiveRuthMaxVariant: RuthMaxVariant =
    parseRuthMaxVariantFromUri(vrmUrl) ?? ruthMaxVariant;
  const resolvedExternalVrmUrl =
    vrmUrl && !parseRuthMaxVariantFromUri(vrmUrl) && !makehumanBodyId ? vrmUrl : null;
  const [ruthMaxRig, setRuthMaxRig] = useState<RuthMaxRigInstance | null>(null);
  const ruthMaxRigRef = useRef<RuthMaxRigInstance | null>(null);
  const [makehumanGroup, setMakehumanGroup] = useState<THREE.Group | null>(null);
  const [makehumanRig, setMakehumanRig] = useState<MakeHumanRigInstance | null>(null);
  const makehumanRigRef = useRef<MakeHumanRigInstance | null>(null);
  const [makehumanNorm, setMakehumanNorm] = useState<MakeHumanNormalization | undefined>(undefined);
  const [makehumanWearablesGroup, setMakehumanWearablesGroup] = useState<THREE.Group | null>(null);
  const slBuiltinGroupRef = useRef<THREE.Group | null>(null);
  const smoothedRuthMaxFaceRef = useRef<VrmLiveFaceState>(createEmptyVrmLiveFaceState());
  const slGestureClockRef = useRef({ gesture, startedAt: 0 });
  const getSlGestureElapsed = (now: number) => {
    if (slGestureClockRef.current.gesture !== gesture) {
      slGestureClockRef.current = { gesture, startedAt: now };
    }
    return Math.max(0, now - slGestureClockRef.current.startedAt);
  };

  const activeMakehumanSkinId =
    [...equippedMakehumanIds].reverse().find((id) => getMakeHumanEntryById(id)?.category === "skins") ?? null;

  // MakeHuman CC0 Body (.obj) loader + SL Bento runtime skeleton — reloads only when body or active skin changes
  useEffect(() => {
    if (!makehumanBodyId) {
      makehumanRigRef.current = null;
      setMakehumanRig(null);
      setMakehumanGroup(null);
      return;
    }
    let cancelled = false;
    const activeSkinId = activeMakehumanSkinId;
    onStateChange?.("loading");
    void Promise.all([
      preloadMakeHumanSlRigData(),
      loadMakeHumanBodyGroup(makehumanBodyId, activeSkinId),
    ])
      .then(([, { root, normalization }]) => {
        if (cancelled) return;
        const rig = makehumanRigRef.current ?? createMakeHumanRig();
        makehumanRigRef.current = rig;
        const skinnedBody = bindMakeHumanGroupToRig(root, rig);
        setMakehumanRig(rig);
        setMakehumanGroup(skinnedBody);
        setMakehumanNorm(normalization);
        const entry = getMakeHumanEntryById(makehumanBodyId);
        onMetaLoaded?.({
          title: entry?.name ?? "MakeHuman Base Body",
          version: "unknown",
          authors: ["MakeHuman Community (CC0)"],
        });
        onStateChange?.("loaded");
      })
      .catch((err) => {
        if (cancelled) return;
        onStateChange?.("failed", err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [makehumanBodyId, activeMakehumanSkinId, onMetaLoaded, onStateChange]);

  // MakeHuman Wearables (.obj clothes, hair, eyes) loader — attaches skinned to MakeHuman rig, or static overlay on RuthMax/VRM
  useEffect(() => {
    const wearableIds = equippedMakehumanIds.filter((id) => {
      const entry = getMakeHumanEntryById(id);
      return entry && entry.category !== "skins" && entry.category !== "bodies" && entry.objPath;
    });
    if (wearableIds.length === 0) {
      setMakehumanWearablesGroup(null);
      return;
    }
    let cancelled = false;
    const activeRig = makehumanBodyId ? makehumanRig : null;
    const container = new THREE.Group();
    container.name = "MakeHumanWearablesOverlay";
    void Promise.all(
      wearableIds.map(async (id) => {
        const entry = getMakeHumanEntryById(id);
        if (!entry) return null;
        const raw = await loadMakeHumanWearableGroup(entry, makehumanNorm, Boolean(activeRig));
        if (!raw) return null;
        return activeRig ? bindMakeHumanGroupToRig(raw, activeRig) : raw;
      }),
    ).then((loaded) => {
      if (cancelled) return;
      for (const item of loaded) {
        if (item) container.add(item);
      }
      setMakehumanWearablesGroup(container);
    });
    return () => {
      cancelled = true;
    };
  }, [equippedMakehumanIds, makehumanNorm, makehumanBodyId, makehumanRig]);

  // Built-in default avatar: GitHub RuthAndRoth/Max (SL Bento)
  // Renders built-in sculpted SL Bento rig immediately, then upgrades in-place to GitHub RuthAndRoth/Max .dae/.glb when available.
  useEffect(() => {
    if (resolvedExternalVrmUrl || makehumanBodyId || !useSlBuiltinAvatar) {
      if (ruthMaxRigRef.current) {
        ruthMaxRigRef.current.dispose();
        ruthMaxRigRef.current = null;
      }
      setRuthMaxRig(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const builtinRig = buildBuiltinRuthMaxAvatar(effectiveRuthMaxVariant);
    if (ruthMaxRigRef.current) {
      ruthMaxRigRef.current.dispose();
    }
    ruthMaxRigRef.current = builtinRig;
    setRuthMaxRig(builtinRig);
    onMetaLoaded?.({
      title: `RuthAndRoth/Max (${effectiveRuthMaxVariant})`,
      version: "unknown",
      authors: [RUTH_MAX_GITHUB_REPO],
    });
    onStateChange?.("loaded");

    void loadRuthMaxAvatarFromRepo(effectiveRuthMaxVariant, controller.signal).then((repoRig) => {
      if (cancelled || !repoRig) {
        repoRig?.dispose();
        return;
      }
      if (ruthMaxRigRef.current) {
        ruthMaxRigRef.current.dispose();
      }
      ruthMaxRigRef.current = repoRig;
      setRuthMaxRig(repoRig);
      onMetaLoaded?.({
        title: repoRig.sourceLabel,
        version: "unknown",
        authors: [RUTH_MAX_GITHUB_REPO],
      });
    });

    return () => {
      cancelled = true;
      controller.abort();
      if (ruthMaxRigRef.current) {
        ruthMaxRigRef.current.dispose();
        ruthMaxRigRef.current = null;
      }
    };
  }, [resolvedExternalVrmUrl, useSlBuiltinAvatar, effectiveRuthMaxVariant, onMetaLoaded, onStateChange]);

  // Apply live SL Shape sliders & BOM Head/Upper/Lower Skin textures to active Base Avatar rig
  useEffect(() => {
    const rig = ruthMaxRig;
    if (!rig) return;

    const applyShape = (shape: SlShapeParams) => {
      const m = computeSlAppearanceRigMetrics(shape);
      rig.root.scale.set(m.rootScale[0], m.rootScale[1], m.rootScale[2]);
      rig.root.position.y = m.hoverOffsetY;
      if (rig.bones.head) rig.bones.head.scale.set(m.headScale[0], m.headScale[1], m.headScale[2]);
      if (rig.bones.neck) rig.bones.neck.scale.set(m.neckScale[0], m.neckScale[1], m.neckScale[2]);
      if (rig.bones.chest) rig.bones.chest.scale.set(m.chestScale[0], m.chestScale[1], m.chestScale[2]);
      if (rig.bones.pelvis) rig.bones.pelvis.scale.set(m.pelvisScale[0], m.pelvisScale[1], m.pelvisScale[2]);
      if (rig.bones.leftUpperArm) rig.bones.leftUpperArm.scale.set(1, m.armScaleY, 1);
      if (rig.bones.rightUpperArm) rig.bones.rightUpperArm.scale.set(1, m.armScaleY, 1);
      if (rig.bones.leftUpperLeg) rig.bones.leftUpperLeg.scale.set(1, m.legScaleY, 1);
      if (rig.bones.rightUpperLeg) rig.bones.rightUpperLeg.scale.set(1, m.legScaleY, 1);
      if (rig.bones.leftHand) rig.bones.leftHand.scale.setScalar(m.handScale);
      if (rig.bones.rightHand) rig.bones.rightHand.scale.setScalar(m.handScale);
      if (rig.bones.leftFoot) rig.bones.leftFoot.scale.setScalar(m.footScale);
      if (rig.bones.rightFoot) rig.bones.rightFoot.scale.setScalar(m.footScale);
    };

    const texLoader = new THREE.TextureLoader();
    const loadMap = (url: string | null | undefined, isSrgb: boolean): THREE.Texture | null => {
      if (!url) return null;
      const tex = texLoader.load(url);
      tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.flipY = false;
      return tex;
    };
    const applySkin = (slots: SlSkinSlots) => {
      const roughnessVal = Math.max(0.05, Math.min(1, (slots.params?.skinRoughness ?? 52) / 100));
      const metallicVal = Math.max(0, Math.min(1, (slots.params?.skinMetallic ?? 2) / 100));
      const assignZone = (
        zoneMaps: { albedoUrl?: string | null; normalUrl?: string | null; roughnessUrl?: string | null; metallicUrl?: string | null; aoUrl?: string | null },
        match: RegExp,
      ) => {
        const albedo = loadMap(zoneMaps.albedoUrl, true);
        const normal = loadMap(zoneMaps.normalUrl, false);
        const rough = loadMap(zoneMaps.roughnessUrl, false);
        const metal = loadMap(zoneMaps.metallicUrl, false);
        const ao = loadMap(zoneMaps.aoUrl, false);
        if (!albedo && !normal && !rough && !metal && !ao && !slots.params) return;

        rig.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mat) => {
            const std = mat as THREE.MeshStandardMaterial;
            const lname = `${mesh.name} ${std?.name ?? ""}`.toLowerCase();
            if (!match.test(lname) || !std) return;
            if (albedo) {
              std.map = albedo;
              std.color.set("#ffffff");
            }
            if (normal) std.normalMap = normal;
            if (rough) std.roughnessMap = rough;
            if (metal) std.metalnessMap = metal;
            if (ao) std.aoMap = ao;
            std.roughness = roughnessVal;
            std.metalness = metallicVal;
            std.needsUpdate = true;
          });
        });
      };
      assignZone(
        { ...(slots.pbr?.head ?? {}), albedoUrl: slots.pbr?.head?.albedoUrl ?? slots.headDataUrl },
        /head|face|neck/,
      );
      assignZone(
        { ...(slots.pbr?.upper ?? {}), albedoUrl: slots.pbr?.upper?.albedoUrl ?? slots.upperDataUrl },
        /upper|torso|chest|arm|hand|body/,
      );
      assignZone(
        { ...(slots.pbr?.lower ?? {}), albedoUrl: slots.pbr?.lower?.albedoUrl ?? slots.lowerDataUrl },
        /lower|pelvis|hip|leg|foot|feet/,
      );
    };

    applyShape(loadSavedSlShape());
    applySkin(loadSavedSlSkin());

    const onShape = (e: Event) => applyShape((e as CustomEvent<SlShapeParams>).detail);
    const onSkin = (e: Event) => applySkin((e as CustomEvent<SlSkinSlots>).detail);
    window.addEventListener(SL_SHAPE_EVENT, onShape);
    window.addEventListener(SL_SKIN_EVENT, onSkin);
    return () => {
      window.removeEventListener(SL_SHAPE_EVENT, onShape);
      window.removeEventListener(SL_SKIN_EVENT, onSkin);
    };
  }, [ruthMaxRig]);

  // Apply outfit theme, BOM skin tone, render style & accessories to active RuthAndRoth/Max rig
  useEffect(() => {
    const rig = ruthMaxRig;
    if (!rig) return;
    applyRuthMaxStyleAndOutfit(rig, outfitTheme, baseOutfitEquipped, avatarStyle, expression);

    const theme = getOutfitTheme(outfitTheme);
    const isZUpBone = rig.source === "local-asset" || rig.source === "github-dae";
    const zUpAdapter = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 0),
    );
    const mounted: THREE.Group[] = [];
    for (const accId of accessories) {
      const spec = getWearableSpec(accId);
      if (spec?.bone === "feet") {
        for (const footKey of ["leftFoot", "rightFoot"] as const) {
          const target = rig.anchors[footKey];
          if (!target) continue;
          const grp = buildAccessoryMeshGroup(accId, theme.primaryColor, theme.accentColor);
          if (isZUpBone) {
            const adapter = new THREE.Group();
            adapter.quaternion.setFromRotationMatrix(zUpAdapter);
            adapter.add(grp);
            target.add(adapter);
            mounted.push(adapter);
          } else {
            target.add(grp);
            mounted.push(grp);
          }
        }
        continue;
      }
      const grp = buildAccessoryMeshGroup(accId, theme.primaryColor, theme.accentColor);
      if (isZUpBone) {
        const adapter = new THREE.Group();
        adapter.quaternion.setFromRotationMatrix(zUpAdapter);
        adapter.add(grp);
        const target = rig.anchors[spec?.bone ?? "head"] ?? rig.root;
        target.add(adapter);
        mounted.push(adapter);
      } else {
        const target = rig.anchors[spec?.bone ?? "head"] ?? rig.root;
        target.add(grp);
        mounted.push(grp);
      }
    }
    return () => {
      for (const grp of mounted) {
        grp.parent?.remove(grp);
        disposeObject3D(grp);
      }
    };
  }, [ruthMaxRig, outfitTheme, baseOutfitEquipped, avatarStyle, expression, accessories]);

  useFrame((state, delta) => {
    const rig = ruthMaxRigRef.current;
    if (!rig || !slBuiltinGroupRef.current) return;
    const clampedDelta = Math.min(delta, 0.05);
    const t = getSlGestureElapsed(state.clock.elapsedTime);
    if (liveFaceStateRef) {
      const spd = liveFaceStateRef.current.activeWeight > 0.5 ? 14 : 6.5;
      lerpVrmFaceState(smoothedRuthMaxFaceRef.current, liveFaceStateRef.current, Math.min(1, clampedDelta * spd));
    }
    applySlBentoPoseFrame(
      rig,
      gesture,
      t,
      reducedMotion,
      Math.min(1, clampedDelta * 12),
      smoothedRuthMaxFaceRef.current,
    );
    const moving = gesture === "walk" || gesture === "run";
    slBuiltinGroupRef.current.position.y =
      moving && !reducedMotion ? Math.abs(Math.sin(t * (gesture === "run" ? 9.5 : 6.2))) * 0.035 : 0;
  });
  const smoothedVrmFaceRef = useRef<VrmLiveFaceState>(createEmptyVrmLiveFaceState());
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const activeVrmaRef = useRef<boolean>(false);
  const locomotionMixerRef = useRef<THREE.AnimationMixer | null>(null);
  const builtinVrmaClipsRef = useRef<Partial<Record<'jump' | 'fly', THREE.AnimationClip>>>({});
  const activeLocomotionVrmaRef = useRef<'jump' | 'fly' | null>(null);

  // 1. Load VRM 0.x / 1.0 model
  useEffect(() => {
    if (!resolvedExternalVrmUrl) {
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      activeVrmaRef.current = false;
      if (vrmRef.current) {
        VRMUtils.deepDispose(vrmRef.current.scene);
        vrmRef.current = null;
      }
      setVrmInstance(null);
      if (!useSlBuiltinAvatar) onMetaLoaded?.(null);
      onNativeWearablesDetected?.([]);
      onStateChange?.("loaded");
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const loader = new GLTFLoader();
    const compressedHandles = configureCompressedGltfLoader(loader);
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const handleParsedGltf = (gltf: { userData: Record<string, unknown> }) => {
      const loadedVrm = gltf.userData.vrm as VRM | undefined;
      if (!loadedVrm) {
        if (!cancelled) {
          onStateChange?.("failed", "The selected file is not a valid VRM 0.x / 1.0 avatar.");
        }
        return;
      }

      if (cancelled) {
        VRMUtils.deepDispose(loadedVrm.scene);
        return;
      }

      VRMUtils.removeUnnecessaryVertices(loadedVrm.scene);
      VRMUtils.combineSkeletons(loadedVrm.scene);
      VRMUtils.rotateVRM0(loadedVrm);
      if (loadedVrm.meta?.metaVersion === "1") {
        // VRM 1.0 faces +Z in Three.js; rotate 180deg Y so all avatars face -Z (Rear camera behind, Front camera ahead)
        loadedVrm.scene.rotation.y = Math.PI;
      }

      const detectedWearables: VrmNativeWearableMesh[] = [];
      let meshIdx = 0;

      loadedVrm.scene.traverse((obj) => {
        obj.frustumCulled = false;
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const meshId = `${obj.name || "mesh"}#${meshIdx++}`;
          obj.userData.__worldWearableId = meshId;
          const category = classifyVrmWearableMesh(obj.name);
          if (category) {
            detectedWearables.push({
              id: meshId,
              name: obj.name || `Part ${meshIdx}`,
              category,
            });
          }
        }
      });

      vrmRef.current = loadedVrm;
      setVrmInstance(loadedVrm);
      onMetaLoaded?.(extractVrmMeta(loadedVrm));
      onNativeWearablesDetected?.(detectedWearables);
      onStateChange?.("loaded");
    };

    const parseBuffer = (buffer: ArrayBuffer) => {
      loader.parse(
        buffer,
        "",
        handleParsedGltf,
        (parseErr) => {
          if (cancelled) return;
          onStateChange?.(
            "failed",
            parseErr instanceof Error ? parseErr.message : "Failed to parse VRM file.",
          );
        },
      );
    };

    const externalUrl = resolvedExternalVrmUrl;
    if (!externalUrl) return;
    const isBlobUrl = externalUrl.startsWith("blob:");
    const cached = !isBlobUrl ? worldAssetCache.get(externalUrl) : null;

    if (cached) {
      onStateChange?.("loading");
      parseBuffer(cached);
    } else {
      onStateChange?.("loading");
      fetch(externalUrl, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`VRM asset returned HTTP ${response.status}`);
          }
          const buffer = await response.arrayBuffer();
          if (cancelled) return;
          if (!isBlobUrl) {
            worldAssetCache.set(externalUrl, buffer);
          }
          parseBuffer(buffer);
        })
        .catch((error: unknown) => {
          if (cancelled || (error instanceof Error && error.name === "AbortError")) {
            onStateChange?.("cancelled");
            return;
          }
          onStateChange?.(
            "failed",
            error instanceof Error ? error.message : "Failed to download VRM avatar.",
          );
        });
    }

    return () => {
      cancelled = true;
      controller.abort();
      compressedHandles.dispose();
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      activeVrmaRef.current = false;
      if (vrmRef.current) {
        VRMUtils.deepDispose(vrmRef.current.scene);
        vrmRef.current = null;
      }
      setVrmInstance(null);
    };
  }, [resolvedExternalVrmUrl, onMetaLoaded, onNativeWearablesDetected, onStateChange]);

  // 2. Toggle native VRM clothing/accessory mesh visibility (equip / unequip)
  useEffect(() => {
    if (!vrmInstance) return;
    const hiddenSet = new Set(hiddenVrmMeshIds);
    vrmInstance.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData.__worldWearableId) {
        const wearableId = obj.userData.__worldWearableId as string;
        obj.visible = !hiddenSet.has(wearableId);
      }
    });
  }, [vrmInstance, hiddenVrmMeshIds]);

  // 3. Apply outfit material color theme onto clothing meshes of the loaded VRM
  useEffect(() => {
    if (!vrmInstance) return;
    const theme = getOutfitTheme(outfitTheme);
    const tint = theme.vrmTintHex ? new THREE.Color(theme.vrmTintHex) : null;

    vrmInstance.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || !("color" in mat)) continue;
        const coloredMat = mat as THREE.Material & { color: THREE.Color };
        const nameCheck = `${mesh.name} ${mat.name}`;
        if (FACE_OR_SKIN_REGEX.test(nameCheck)) continue;

        if (!mat.userData.__origColor) {
          mat.userData.__origColor = coloredMat.color.clone();
        }
        const orig = mat.userData.__origColor as THREE.Color;
        if (tint) {
          coloredMat.color.copy(orig).lerp(tint, 0.58);
        } else {
          coloredMat.color.copy(orig);
        }
      }
    });
  }, [vrmInstance, outfitTheme]);

  // 4. Attach 3D modular garments, accessories, and handheld props directly to VRM humanoid bones
  useEffect(() => {
    if (!vrmInstance) return;
    const theme = getOutfitTheme(outfitTheme);
    const boneTargets = {
      head: vrmInstance.humanoid?.getNormalizedBoneNode("head"),
      upperChest:
        vrmInstance.humanoid?.getNormalizedBoneNode("upperChest") ??
        vrmInstance.humanoid?.getNormalizedBoneNode("chest"),
      hips: vrmInstance.humanoid?.getNormalizedBoneNode("hips"),
      rightHand: vrmInstance.humanoid?.getNormalizedBoneNode("rightHand"),
      leftHand: vrmInstance.humanoid?.getNormalizedBoneNode("leftHand"),
      leftFoot: vrmInstance.humanoid?.getNormalizedBoneNode("leftFoot"),
      rightFoot: vrmInstance.humanoid?.getNormalizedBoneNode("rightFoot"),
    };
    const mounted: THREE.Group[] = [];

    for (const accId of accessories) {
      const spec = getWearableSpec(accId);
      if (spec?.bone === "feet") {
        for (const footKey of ["leftFoot", "rightFoot"] as const) {
          const target = boneTargets[footKey];
          if (!target) continue;
          const grp = buildAccessoryMeshGroup(accId, theme.primaryColor, theme.accentColor);
          target.add(grp);
          mounted.push(grp);
        }
        continue;
      }
      const grp = buildAccessoryMeshGroup(accId, theme.primaryColor, theme.accentColor);
      const target = boneTargets[spec?.bone ?? "head"];
      if (target) {
        target.add(grp);
        mounted.push(grp);
      }
    }

    return () => {
      for (const grp of mounted) {
        grp.parent?.remove(grp);
        disposeObject3D(grp);
      }
    };
  }, [vrmInstance, accessories, outfitTheme]);

  // 4b. Preload built-in real VRMA clips (Jump.vrma & Fly.vrma) for loaded VRM
  useEffect(() => {
    if (!vrmInstance) {
      locomotionMixerRef.current?.stopAllAction();
      locomotionMixerRef.current = null;
      builtinVrmaClipsRef.current = {};
      activeLocomotionVrmaRef.current = null;
      return;
    }

    let cancelled = false;
    const mixer = new THREE.AnimationMixer(vrmInstance.scene);
    locomotionMixerRef.current = mixer;

    const loadBuiltin = async (key: "jump" | "fly", url: string) => {
      try {
        let buffer = worldAssetCache.get(url);
        if (!buffer) {
          const res = await fetch(url);
          if (!res.ok) return;
          buffer = await res.arrayBuffer();
          worldAssetCache.set(url, buffer);
        }
        if (cancelled) return;
        const loader = new GLTFLoader();
        loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
        loader.parse(buffer, "", (gltf) => {
          if (cancelled) return;
          const anims = gltf.userData.vrmAnimations as VRMAnimation[] | undefined;
          const first = anims?.[0];
          if (!first) return;
          builtinVrmaClipsRef.current[key] = createVRMAnimationClip(first, vrmInstance);
        });
      } catch {
        // Fallback silently to procedural jump/fly pose if offline/unavailable
      }
    };

    void loadBuiltin("jump", builtinJumpVrmaUrl);
    void loadBuiltin("fly", builtinFlyVrmaUrl);

    return () => {
      cancelled = true;
      mixer.stopAllAction();
      locomotionMixerRef.current = null;
      builtinVrmaClipsRef.current = {};
      activeLocomotionVrmaRef.current = null;
    };
  }, [vrmInstance]);

  // 5. Load external VRMA (.vrma) animation clip onto the loaded VRM
  useEffect(() => {
    if (!vrmaUrl || !vrmInstance) {
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      activeVrmaRef.current = false;
      if (!vrmaUrl) {
        onVrmaStateChange?.("loaded", undefined);
      }
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

    const applyParsedVrma = (gltf: { userData: Record<string, unknown> }) => {
      const animations = gltf.userData.vrmAnimations as VRMAnimation[] | undefined;
      const firstAnim = animations?.[0];
      if (!firstAnim) {
        if (!cancelled) {
          onVrmaStateChange?.("failed", undefined, "File does not contain a valid VRM Animation (.vrma) track.");
        }
        return;
      }
      if (cancelled) return;

      const clip = createVRMAnimationClip(firstAnim, vrmInstance);
      const mixer = new THREE.AnimationMixer(vrmInstance.scene);
      const action = mixer.clipAction(clip);
      action.reset().fadeIn(0.25).play();

      mixerRef.current = mixer;
      activeVrmaRef.current = true;
      onVrmaStateChange?.("loaded", clip.name || "VRMA Clip");
    };

    const parseVrmaBuffer = (buffer: ArrayBuffer) => {
      loader.parse(
        buffer,
        "",
        applyParsedVrma,
        (parseErr) => {
          if (cancelled) return;
          onVrmaStateChange?.(
            "failed",
            undefined,
            parseErr instanceof Error ? parseErr.message : "Failed to parse .vrma animation.",
          );
        },
      );
    };

    const isBlobUrl = vrmaUrl.startsWith("blob:");
    const cached = !isBlobUrl ? worldAssetCache.get(vrmaUrl) : null;

    if (cached) {
      onVrmaStateChange?.("loading");
      parseVrmaBuffer(cached);
    } else {
      onVrmaStateChange?.("loading");
      fetch(vrmaUrl, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`VRMA asset returned HTTP ${response.status}`);
          }
          const buffer = await response.arrayBuffer();
          if (cancelled) return;
          if (!isBlobUrl) {
            worldAssetCache.set(vrmaUrl, buffer);
          }
          parseVrmaBuffer(buffer);
        })
        .catch((error: unknown) => {
          if (cancelled || (error instanceof Error && error.name === "AbortError")) {
            onVrmaStateChange?.("cancelled");
            return;
          }
          onVrmaStateChange?.(
            "failed",
            undefined,
            error instanceof Error ? error.message : "Failed to download VRMA animation.",
          );
        });
    }

    return () => {
      cancelled = true;
      controller.abort();
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      activeVrmaRef.current = false;
    };
  }, [vrmaUrl, vrmInstance, onVrmaStateChange]);

  useFrame((state, delta) => {
    const vrm = vrmRef.current;
    if (!vrm) {
      if (makehumanRigRef.current) {
        applyMakeHumanSlAnimationFrame(
          makehumanRigRef.current,
          gesture,
          getSlGestureElapsed(state.clock.elapsedTime),
          reducedMotion,
          Math.min(1, delta * 14),
        );
      }
      return;
    }
    const clampedDelta = Math.min(delta, 0.1);

    if (activeVrmaRef.current && mixerRef.current) {
      if (vrmaPlaying) {
        mixerRef.current.update(clampedDelta);
      }
      const exprManager = vrm.expressionManager;
      if (exprManager) {
        const blink = reducedMotion ? 0 : computeAutoBlinkWeight(state.clock.elapsedTime);
        exprManager.setValue("blink", blink);
      }
    } else if (
      (gesture === "jump" || gesture === "fly") &&
      locomotionMixerRef.current &&
      builtinVrmaClipsRef.current[gesture]
    ) {
      const mixer = locomotionMixerRef.current;
      if (activeLocomotionVrmaRef.current !== gesture) {
        mixer.stopAllAction();
        const clip = builtinVrmaClipsRef.current[gesture]!;
        const action = mixer.clipAction(clip);
        action.reset();
        if (gesture === "jump") {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.timeScale = 1.25;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.timeScale = 1.0;
        }
        action.fadeIn(0.1).play();
        activeLocomotionVrmaRef.current = gesture;
      }
      mixer.update(clampedDelta);
      const exprManager = vrm.expressionManager;
      if (exprManager) {
        const blink = reducedMotion ? 0 : computeAutoBlinkWeight(state.clock.elapsedTime);
        exprManager.setValue("blink", blink);
      }
    } else {
      if (activeLocomotionVrmaRef.current) {
        locomotionMixerRef.current?.stopAllAction();
        activeLocomotionVrmaRef.current = null;
      }
      applyVrmProceduralFrame(vrm, gesture, expression, state.clock.elapsedTime, reducedMotion, clampedDelta);
    }

    if (gesture === "fly" && activeLocomotionVrmaRef.current !== "fly") {
      const headBone = vrm.humanoid?.getNormalizedBoneNode("head");
      if (headBone) {
        headBone.rotation.x += 1.05;
      }
    }
    if (liveFaceStateRef) {
      // 0.35s-0.45s smooth release lerp back to idle, crisp tracking when active
      const speed = liveFaceStateRef.current.activeWeight > 0.5 ? 14 : 6.5;
      lerpVrmFaceState(smoothedVrmFaceRef.current, liveFaceStateRef.current, Math.min(1, clampedDelta * speed));
      const f = smoothedVrmFaceRef.current;
      if (f.activeWeight > 0.01) {
        const em = vrm.expressionManager;
        if (em) {
          em.setValue("happy", f.happy * f.activeWeight);
          em.setValue("aa", f.aa * f.activeWeight);
          em.setValue("ou", f.ou * f.activeWeight);
          em.setValue("blinkLeft", f.blinkLeft * f.activeWeight);
          em.setValue("blinkRight", f.blinkRight * f.activeWeight);
          em.setValue("surprised", f.surprised * f.activeWeight);
          em.setValue("angry", f.angry * f.activeWeight);
        }
        const headBone = vrm.humanoid?.getNormalizedBoneNode("head");
        if (headBone) {
          headBone.rotation.x += f.headPitch * f.activeWeight;
          headBone.rotation.y += f.headYaw * f.activeWeight;
          headBone.rotation.z += f.headRoll * f.activeWeight;
        }
      }
    }

    vrm.update(clampedDelta);
  });

  useEffect(() => {
    if (!vrmInstance) return;
    applyAvatarRenderStyleToScene(vrmInstance.scene, avatarStyle);
    applyAnimeBeautyProportionsToVrm(vrmInstance, Boolean(avatarStyle.animeBeautyFilter), avatarStyle.styleStrength ?? 1.0);
  }, [vrmInstance, avatarStyle]);

  if (!vrmInstance) {
    if (makehumanBodyId && makehumanGroup && makehumanRig) {
      return (
        <group name="MakeHumanAvatarRoot" rotation={[0, Math.PI, 0]} userData={{ isAvatar: true }}>
          <primitive object={makehumanRig.root} />
          <primitive object={makehumanGroup} />
          {makehumanWearablesGroup && <primitive object={makehumanWearablesGroup} />}
        </group>
      );
    }
    if (useSlBuiltinAvatar && ruthMaxRig) {
      return (
        <group ref={slBuiltinGroupRef} name="SlBuiltinAvatarRoot" userData={{ isAvatar: true }}>
          <primitive object={ruthMaxRig.root} />
          {makehumanWearablesGroup && <primitive object={makehumanWearablesGroup} />}
        </group>
      );
    }
    return (
      <DefaultHumanoidAvatar
        gesture={gesture}
        expression={expression}
        outfitTheme={outfitTheme}
        baseOutfitEquipped={baseOutfitEquipped}
        accessories={accessories}
        reducedMotion={reducedMotion}
        avatarStyle={avatarStyle}
        liveFaceStateRef={liveFaceStateRef}
      />
    );
  }

  return (
    <group name="VrmAvatarRoot" userData={{ isAvatar: true }}>
      <primitive object={vrmInstance.scene} />
      {makehumanWearablesGroup && <primitive object={makehumanWearablesGroup} />}
    </group>
  );
}
