import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ColladaLoader } from "three/examples/jsm/loaders/ColladaLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { uploadExhibitToR2 } from "../api/r2Upload";
import { createSlBvhRigBinding, validateSlBentoRig, applySlBvhAnimation, preloadSlBvhAnimation, type SlBvhRigBinding } from "../viewer/avatar/core/slGltfAnimationRetarget";
import { completeSlBentoHierarchy } from "../viewer/avatar/core/slSkeleton";

import type { ExhibitCategory } from "../converter/folderReader";
import {
  attachWearableToSlAvatar,
  inspectWearableObject3D,
  type RiggedWearableReport,
} from "../viewer/avatar/riggedWearableImport";
import { importSlWearableBatch, bindImportedSlWearableBatch, disposeSlWearable, validateSlWearableBatchFiles } from "../viewer/avatar/riggedWearableSet";
export type ShowroomCategory = "fashion" | "nature" | "home";
export type FashionSlot = "outfit" | "hair" | "avatar";

export interface ShowroomSceneObject {
  id: string; title: string; fileName: string; blobKey: string; modelUrl?: string;
  position: [number, number, number]; rotation: [number, number, number];
  scale: [number, number, number]; visible: boolean;
}
const STORAGE_SCENE_OBJECTS_KEY = "inrealm.showroom.sceneObjects";
export function loadSavedSceneObjects(ownerKey?: string): ShowroomSceneObject[] {
  try {
    const storageKey = ownerKey ? `${STORAGE_SCENE_OBJECTS_KEY}.${encodeURIComponent(ownerKey.trim().toLowerCase())}` : STORAGE_SCENE_OBJECTS_KEY;
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) as unknown : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is ShowroomSceneObject =>
      Boolean(item && typeof item.id === "string" && typeof item.blobKey === "string" &&
      Array.isArray(item.position) && item.position.length === 3 &&
      Array.isArray(item.rotation) && item.rotation.length === 3 &&
      Array.isArray(item.scale) && item.scale.length === 3)) : [];
  } catch { return []; }
}
export function saveSceneObjects(objects: ShowroomSceneObject[], ownerKey?: string): void {
  try {
    const storageKey = ownerKey ? `${STORAGE_SCENE_OBJECTS_KEY}.${encodeURIComponent(ownerKey.trim().toLowerCase())}` : STORAGE_SCENE_OBJECTS_KEY;
    localStorage.setItem(storageKey, JSON.stringify(objects.slice(0, 40)));
  } catch { /* storage quota */ }
}
function disposeSceneObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((material) => material.dispose());
    }
  });
}


export interface ShowroomItem {
  id: string;
  title: string;
  category: ShowroomCategory;
  avatarName: string;
  inrealmUsername: string;
  modelUrl?: string;
  localBlobKey?: string;
  localFileName?: string;
  thumbUrl?: string;
  marketplaceUrl?: string;
  mannequin?: "female" | "male" | "none";
  fashionSlot?: FashionSlot;
  skyboxMode?: boolean;
  lightIntensity?: number;
  lightAngle?: number;
  pedestalScale?: number;
  offsetY?: number;
  offsetZ?: number;
  wearableScale?: number;
  createdAt: number;
}

export const STORAGE_AVATAR_KEY = "inrealm.showroom.avatarName";
export const STORAGE_ITEMS_KEY = "inrealm.showroom.items";
const IDB_NAME = "inrealm-showroom-glb-v1";
const IDB_STORE = "models";

const CATEGORY_META: Record<
  ShowroomCategory,
  { label: string; subtitle: string; bgTop: string; bgBottom: string; floorColor: number; lightTint: number; accent: string }
> = {
  fashion: {
    label: "Fashion",
    subtitle: "衣服 / 头发 / Avatar 3D 展示",
    bgTop: "#1e1b2e",
    bgBottom: "#3a2f52",
    floorColor: 0x2d263d,
    lightTint: 0xfff5f0,
    accent: "#ec4899",
  },
  nature: {
    label: "Nature",
    subtitle: "植物 / Landscaping 展示",
    bgTop: "#102820",
    bgBottom: "#1e4b3c",
    floorColor: 0x244232,
    lightTint: 0xf4ffe8,
    accent: "#10b981",
  },
  home: {
    label: "Home",
    subtitle: "房屋 / 家具 / Skybox 展示",
    bgTop: "#101c2e",
    bgBottom: "#223b5c",
    floorColor: 0x1e2c40,
    lightTint: 0xf0f7ff,
    accent: "#38bdf8",
  },
};

export function isValidAvatarName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 63 && /^[A-Za-z0-9._\-\s]+$/.test(trimmed);
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function openModelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalModelBlob(key: string, blob: Blob): Promise<void> {
  const db = await openModelDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadLocalModelBlob(key: string): Promise<Blob | null> {
  const db = await openModelDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return blob;
}

export async function deleteLocalModelBlob(key: string): Promise<void> {
  const db = await openModelDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

const MANNEQUIN_GLB_URLS: Record<"female" | "male", string> = {
  female: "/models/mannequins/female-ak-mannequin-sl.glb",
  male: "/models/mannequins/male-ak-mannequin-sl.glb",
};
const mannequinBufferCache = new Map<"female" | "male", Promise<ArrayBuffer>>();


const BASE_BODY_GLB_URLS: Record<"female" | "male", string> = {
  female: "/models/avatars/female-ak-final-sl.glb",
  male: "/models/avatars/male-ak-final-sl.glb",
};
const baseBodyBufferCache = new Map<"female" | "male", Promise<ArrayBuffer>>();

async function loadSlRuthRothAvatar(kind: "female" | "male", targetHeight: number): Promise<THREE.Group> {
  let bufferPromise = baseBodyBufferCache.get(kind);
  if (!bufferPromise) {
    const url = BASE_BODY_GLB_URLS[kind];
    bufferPromise = fetch(url).then((res) => {
      if (!res.ok) throw new Error("素体资源加载失败（" + res.status + "）：" + url);
      return res.arrayBuffer();
    });
    bufferPromise.catch(() => baseBodyBufferCache.delete(kind));
    baseBodyBufferCache.set(kind, bufferPromise);
  }
  const buffer = await bufferPromise;
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buffer, "", (parsed) => resolve(parsed), reject);
  });
  const group = new THREE.Group();
  group.name = "showroom-sl-" + (kind === "female" ? "ruth" : "roth") + "-ak-head";
  const model = gltf.scene;
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; }
  });
  group.add(model);
  // SL avatars face +X; orient toward the showroom camera (+Z).
  group.rotation.y = -Math.PI / 2;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const height = Math.max(0.01, box.max.y - box.min.y);
  group.userData.slSkeletonLocalScale = height / 1.7;
  group.scale.setScalar(targetHeight / height);
  group.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(group);
  const center = new THREE.Vector3();
  fitted.getCenter(center);
  group.position.set(-center.x, -fitted.min.y, -center.z);
  group.userData.showroomHeightCm = Math.round(targetHeight * 100);
  group.userData.showroomGender = kind;
  group.updateMatrixWorld(true);
  return group;
}

function fetchMannequinBuffer(kind: "female" | "male"): Promise<ArrayBuffer> {
  const cached = mannequinBufferCache.get(kind);
  if (cached) return cached;
  const url = MANNEQUIN_GLB_URLS[kind];
  const req = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Failed to fetch mannequin (${res.status}): ${url}`);
    return res.arrayBuffer();
  });
  req.catch(() => mannequinBufferCache.delete(kind));
  mannequinBufferCache.set(kind, req);
  return req;
}

async function loadAkMannequin(kind: "female" | "male"): Promise<THREE.Group> {
  const buf = await fetchMannequinBuffer(kind);
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buf.slice(0), "", (parsed) => resolve(parsed), reject);
  });
  const group = new THREE.Group();
  group.name = `showroom-mannequin-${kind}`;
  const model = gltf.scene;
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  group.add(model);
  // SL Ruth/Roth bodies face +X; rotate -PI/2 around Y so they face +Z (camera).
  group.rotation.y = -Math.PI / 2;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const center = new THREE.Vector3();
  box.getCenter(center);
  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= box.min.y;
  group.updateMatrixWorld(true);
  return group;
}

function buildMannequin(kind: "female" | "male"): THREE.Group {
  const group = new THREE.Group();
  group.name = `showroom-mannequin-${kind}`;
  const skinMat = new THREE.MeshStandardMaterial({
    color: kind === "female" ? 0xd9c7ba : 0xcbb9ac,
    roughness: 0.65,
    metalness: 0.05,
  });

  const shoulderW = kind === "female" ? 0.36 : 0.44;
  const waistW = kind === "female" ? 0.24 : 0.30;
  const hipW = kind === "female" ? 0.34 : 0.32;

  // Named SL Bento bone hierarchy so uploaded rigged wearables bind directly
  // and rigid accessories auto-attach to the matching SL body bone.
  const makeBone = (name: string, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Bone => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    parent.add(bone);
    return bone;
  };
  const mPelvis = makeBone("mPelvis", 0, 0.98, 0, group);
  const mTorso = makeBone("mTorso", 0, 0.14, 0, mPelvis);
  const mChest = makeBone("mChest", 0, 0.15, 0, mTorso);
  const mNeck = makeBone("mNeck", 0, 0.22, 0, mChest);
  makeBone("mHead", 0, 0.13, 0, mNeck);

  const mCollarLeft = makeBone("mCollarLeft", shoulderW * 0.22, 0.17, 0, mChest);
  const mShoulderLeft = makeBone("mShoulderLeft", shoulderW * 0.30, -0.02, 0, mCollarLeft);
  const mElbowLeft = makeBone("mElbowLeft", shoulderW * 0.06, -0.26, 0, mShoulderLeft);
  makeBone("mWristLeft", shoulderW * 0.04, -0.24, 0, mElbowLeft);

  const mCollarRight = makeBone("mCollarRight", -shoulderW * 0.22, 0.17, 0, mChest);
  const mShoulderRight = makeBone("mShoulderRight", -shoulderW * 0.30, -0.02, 0, mCollarRight);
  const mElbowRight = makeBone("mElbowRight", -shoulderW * 0.06, -0.26, 0, mShoulderRight);
  makeBone("mWristRight", -shoulderW * 0.04, -0.24, 0, mElbowRight);

  const mHipLeft = makeBone("mHipLeft", hipW * 0.26, -0.06, 0, mPelvis);
  const mKneeLeft = makeBone("mKneeLeft", 0, -0.44, 0, mHipLeft);
  const mAnkleLeft = makeBone("mAnkleLeft", 0, -0.40, 0, mKneeLeft);
  makeBone("mFootLeft", 0, -0.08, 0.06, mAnkleLeft);

  const mHipRight = makeBone("mHipRight", -hipW * 0.26, -0.06, 0, mPelvis);
  const mKneeRight = makeBone("mKneeRight", 0, -0.44, 0, mHipRight);
  const mAnkleRight = makeBone("mAnkleRight", 0, -0.40, 0, mKneeRight);
  makeBone("mFootRight", 0, -0.08, 0.06, mAnkleRight);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 24), skinMat);
  head.position.y = 1.62;
  head.scale.set(0.92, 1.08, 0.95);
  group.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.10, 16), skinMat);
  neck.position.y = 1.49;
  group.add(neck);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(shoulderW * 0.48, waistW * 0.5, 0.36, 20), skinMat);
  chest.position.y = 1.27;
  chest.scale.set(1.0, 1.0, 0.65);
  group.add(chest);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(waistW * 0.5, hipW * 0.52, 0.24, 20), skinMat);
  pelvis.position.y = 0.98;
  pelvis.scale.set(1.0, 1.0, 0.68);
  group.add(pelvis);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.042, 0.86, 16), skinMat);
    leg.position.set(side * (hipW * 0.26), 0.43, 0);
    group.add(leg);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.58, 16), skinMat);
    arm.position.set(side * (shoulderW * 0.58), 1.15, 0);
    arm.rotation.z = side * 0.08;
    group.add(arm);
  }

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return group;
}

function fitFashionItemToMannequin(
  root: THREE.Object3D,
  slot: FashionSlot,
  titleHint: string,
): FashionSlot {
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return slot;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Detect hair automatically when filename/title hints at hair.
  let resolvedSlot = slot;
  if (slot === "outfit" && /hair|wig|ponytail|bob|bangs|发|发型/i.test(titleHint)) {
    resolvedSlot = "hair";
  }

  // Center X/Z around mannequin midline first.
  root.position.x -= center.x;
  root.position.z -= center.z;

  if (resolvedSlot === "hair") {
    // Fit hair crown around mannequin head (head center y=1.62, radius ~0.12).
    const targetSpan = 0.28;
    const horizSpan = Math.max(0.01, size.x, size.z);
    const s = THREE.MathUtils.clamp(targetSpan / horizSpan, 0.25, 4.0);
    root.scale.multiplyScalar(s);
    const scaledBox = new THREE.Box3().setFromObject(root);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    root.position.x -= scaledCenter.x;
    root.position.z -= scaledCenter.z;
    root.position.y += 1.67 - scaledBox.max.y + 0.08;
    return "hair";
  }

  if (resolvedSlot === "avatar") {
    const targetHeight = 1.72;
    const s = targetHeight / Math.max(0.05, size.y);
    root.scale.multiplyScalar(s);
    const scaledBox = new THREE.Box3().setFromObject(root);
    root.position.y -= scaledBox.min.y;
    return "avatar";
  }

  // Default: outfit / clothing auto-fitted to mannequin torso & legs (0.28m..1.46m).
  const targetHeight = size.y > 1.2 ? 1.38 : 0.72;
  const s = THREE.MathUtils.clamp(targetHeight / Math.max(0.05, size.y), 0.2, 5.0);
  root.scale.multiplyScalar(s);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const targetTopY = size.y > 1.2 ? 1.46 : 1.42;
  root.position.y += targetTopY - scaledBox.max.y;
  return "outfit";
}

function fitCameraToObject(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  targetObject: THREE.Object3D,
  skyboxMode: boolean,
): void {
  const box = new THREE.Box3().setFromObject(targetObject);
  if (box.isEmpty()) return;
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const center = sphere.center;
  const radius = Math.max(0.15, sphere.radius);

  const fovV = THREE.MathUtils.degToRad(camera.fov);
  const fovH = 2 * Math.atan(Math.tan(fovV / 2) * Math.max(0.5, camera.aspect));
  const limitingFov = Math.min(fovV, fovH);
  const baseDist = radius / Math.sin(limitingFov / 2);
  const dist = skyboxMode ? baseDist * 0.65 : baseDist * 1.18;

  camera.near = Math.max(0.01, radius / 200);
  camera.far = Math.max(200, radius * 40);
  camera.updateProjectionMatrix();

  const dir = new THREE.Vector3(0.7, 0.42, 1.0).normalize();
  camera.position.copy(center).addScaledVector(dir, dist);
  controls.target.copy(center);
  controls.minDistance = Math.max(0.15, radius * 0.2);
  controls.maxDistance = Math.max(30, radius * 10);
  controls.update();
}

function stripNonRenderables(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj !== root && (obj instanceof THREE.Camera || obj instanceof THREE.Light)) {
      toRemove.push(obj);
    }
  });
  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }
}

async function convertGltfFileToGlb(gltfFile: File): Promise<File> {
  const jsonText = await gltfFile.text();
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => { loader.parse(jsonText, "", (parsed) => resolve(parsed), reject); });
  stripNonRenderables(gltf.scene);
  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(gltf.scene, (result) => { if (result instanceof ArrayBuffer) resolve(result); else reject(new Error("GLTFExporter did not return binary GLB data.")); },
      (err) => reject(err instanceof Error ? err : new Error(String(err))), { binary: true });
  });
  return new File([glbBuffer], gltfFile.name.replace(/\.gltf$/i, ".glb"), { type: "model/gltf-binary" });
}
async function convertDaeFileToGlb(daeFile: File): Promise<File> {
  const xmlText = await daeFile.text();
  const loader = new ColladaLoader();
  const collada = loader.parse(xmlText, "");
  const root = collada.scene;
  stripNonRenderables(root);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error("GLTFExporter did not return binary GLB data."));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true },
    );
  });

  const glbName = daeFile.name.replace(/\.dae$/i, ".glb");
  return new File([glbBuffer], glbName, { type: "model/gltf-binary" });
}

function toExhibitCategory(cat: ShowroomCategory): ExhibitCategory {
  if (cat === "home") return "building";
  if (cat === "nature") return "foliage";
  return "other";
}

async function captureCanvasThumbBlob(host: HTMLDivElement | null): Promise<Blob> {
  const sourceCanvas = host?.querySelector("canvas");
  const thumb = document.createElement("canvas");
  thumb.width = 512;
  thumb.height = 384;
  const ctx = thumb.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#14182a";
    ctx.fillRect(0, 0, thumb.width, thumb.height);
    if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      try {
        ctx.drawImage(sourceCanvas, 0, 0, thumb.width, thumb.height);
      } catch {
        // Keep solid background if canvas readback fails
      }
    }
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    thumb.toBlob((b) => resolve(b), "image/webp", 0.85),
  );
  if (blob && blob.size > 0) return blob;
  const pngBlob = await new Promise<Blob | null>((resolve) =>
    thumb.toBlob((b) => resolve(b), "image/png"),
  );
  return pngBlob ?? new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
}

export function loadSavedItems(ownerKey?: string): ShowroomItem[] {
  try {
    const storageKey = ownerKey ? `${STORAGE_ITEMS_KEY}.${encodeURIComponent(ownerKey.trim().toLowerCase())}` : STORAGE_ITEMS_KEY;
    const raw = localStorage.getItem(storageKey) || (ownerKey ? localStorage.getItem(STORAGE_ITEMS_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const items = Array.isArray(parsed) ? (parsed as ShowroomItem[]) : [];
    return ownerKey && !localStorage.getItem(storageKey)
      ? items.filter((item) => (item.inrealmUsername || "").trim().toLowerCase() === ownerKey.trim().toLowerCase())
      : items;
  } catch {
    return [];
  }
}

export function saveItems(items: ShowroomItem[], ownerKey?: string): void {
  try {
    const storageKey = ownerKey ? `${STORAGE_ITEMS_KEY}.${encodeURIComponent(ownerKey.trim().toLowerCase())}` : STORAGE_ITEMS_KEY;
    localStorage.setItem(storageKey, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage quota errors.
  }
}

export function buildShowroomShareUrl(item: ShowroomItem): string {
  if (!item.modelUrl || !isSafeHttpUrl(item.modelUrl)) return "";
  const origin = typeof window !== "undefined" ? window.location.origin : "https://inrealm.cc";
  const params = new URLSearchParams();
  params.set("cat", item.category);
  params.set("title", item.title);
  params.set("avatar", item.avatarName);
  if (item.mannequin && item.category === "fashion") params.set("mannequin", item.mannequin);
  if (item.fashionSlot && item.category === "fashion") params.set("slot", item.fashionSlot);
  if (item.skyboxMode && item.category === "home") params.set("skybox", "1");
  if (typeof item.lightIntensity === "number" && Math.abs(item.lightIntensity - 1) > 0.01) {
    params.set("li", item.lightIntensity.toFixed(2));
  }
  if (typeof item.lightAngle === "number" && Math.abs(item.lightAngle - 40) > 0.5) {
    params.set("la", String(Math.round(item.lightAngle)));
  }
  if (typeof item.pedestalScale === "number" && Math.abs(item.pedestalScale - 1) > 0.01) {
    params.set("ps", item.pedestalScale.toFixed(2));
  }
  if (typeof item.offsetY === "number" && Math.abs(item.offsetY) > 0.005) {
    params.set("oy", item.offsetY.toFixed(2));
  }
  if (typeof item.offsetZ === "number" && Math.abs(item.offsetZ) > 0.005) {
    params.set("oz", item.offsetZ.toFixed(2));
  }
  if (typeof item.wearableScale === "number" && Math.abs(item.wearableScale - 1) > 0.005) {
    params.set("ws", item.wearableScale.toFixed(2));
  }
  params.set("model", item.modelUrl);
  if (item.marketplaceUrl && isSafeHttpUrl(item.marketplaceUrl)) params.set("mp", item.marketplaceUrl);
  return `${origin}/showroom?${params.toString()}`;
}

export interface ShowroomPageProps {
  creatorMode?: boolean;
  creatorAccount?: {
    avatarName: string;
    inrealmUsername?: string;
    balanceL?: number;
    onLogout: () => void;
  };
}

export function ShowroomPage({ creatorMode = false, creatorAccount }: ShowroomPageProps = {}) {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlCat = initialParams.get("cat");
  const isBaseBodyPreview = initialParams.get("preview") === "base-body";
  const publicCreatorUsername = (initialParams.get("creator") || "").trim();
  const creatorStorageKey = creatorMode ? (creatorAccount?.inrealmUsername || creatorAccount?.avatarName || "").trim().toLowerCase() || undefined : undefined;
  const isEmbedPreview = initialParams.has("model") || isBaseBodyPreview || Boolean(publicCreatorUsername);

  const [category, setCategory] = useState<ShowroomCategory>(
    urlCat === "fashion" || urlCat === "nature" || urlCat === "home" ? urlCat : "fashion",
  );

  // Creator auth lives only at /showroom/creator; the viewer just remembers the avatar name.
  const [slAvatarName] = useState<string>(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
  const effectiveAvatarName = (creatorAccount?.avatarName || slAvatarName).trim();

  // Item & viewer state
  const [title, setTitle] = useState<string>(initialParams.get("title") || "");
  const [modelUrlInput, setModelUrlInput] = useState<string>(initialParams.get("model") || "");
  const [marketplaceUrlInput, setMarketplaceUrlInput] = useState<string>(initialParams.get("mp") || "");
  const [mannequin, setMannequin] = useState<"female" | "male" | "none">(
    initialParams.get("mannequin") === "male"
      ? "male"
      : initialParams.get("mannequin") === "none"
        ? "none"
        : "female",
  );
  const [fashionSlot, setFashionSlot] = useState<FashionSlot>(
    initialParams.get("slot") === "hair"
      ? "hair"
      : initialParams.get("slot") === "avatar"
        ? "avatar"
        : "outfit",
  );
  const [skyboxMode, setSkyboxMode] = useState<boolean>(initialParams.get("skybox") === "1");
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string>("");
  const [batchWearableFiles, setBatchWearableFiles] = useState<File[]>([]);
  const [batchWearableStatus, setBatchWearableStatus] = useState<string>("");
  const [sceneObjects, setSceneObjects] = useState<ShowroomSceneObject[]>(() => publicCreatorUsername ? [] : loadSavedSceneObjects(creatorStorageKey));
  const [selectedSceneObjectId, setSelectedSceneObjectId] = useState<string>("");
  const [sceneReadyToken, setSceneReadyToken] = useState(0);
  const [isSavingScene, setIsSavingScene] = useState(false);
  const [sceneCloudLoaded, setSceneCloudLoaded] = useState(false);
  const [items, setItems] = useState<ShowroomItem[]>(() => publicCreatorUsername ? [] : loadSavedItems(creatorStorageKey));
  const [activeShareUrl, setActiveShareUrl] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [rigBadge, setRigBadge] = useState<{
    report: RiggedWearableReport;
    mode: "rigged" | "attached";
    reboundBoneCount: number;
    totalBoneCount: number;
    unmappedBones: string[];
  } | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [baseBodyGesture, setBaseBodyGesture] = useState<"idle" | "walk" | "run" | "fly" | "jump" | "jump-charge" | "sit" | "wave" | "bow" | "cheer" | "laugh" | "dance" | "crouch" | "hover">("idle");
  const baseBodyGestureRef = useRef(baseBodyGesture);
  const baseBodyGestureStartRef = useRef<number | null>(null);
  const baseBodyReadyRef = useRef(false);
  useEffect(() => {
    baseBodyGestureRef.current = baseBodyGesture;
    let cancelled = false;
    baseBodyGestureStartRef.current = null;
    void preloadSlBvhAnimation(baseBodyGesture).then((clip) => {
      if (!cancelled && clip && baseBodyReadyRef.current) baseBodyGestureStartRef.current = performance.now() / 1000;
    });
    return () => { cancelled = true; };
  }, [baseBodyGesture]);
  const [baseBodyGender, setBaseBodyGender] = useState<"female" | "male">("female");
  const [lightIntensity, setLightIntensity] = useState<number>(() => {
    const raw = initialParams.get("li");
    if (raw === null || raw.trim() === "") return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? THREE.MathUtils.clamp(v, 0.3, 2.5) : 1;
  });
  const [lightAngle, setLightAngle] = useState<number>(() => {
    const raw = initialParams.get("la");
    if (raw === null || raw.trim() === "") return 40;
    const v = Number(raw);
    return Number.isFinite(v) ? ((v % 360) + 360) % 360 : 40;
  });
  const [pedestalScale, setPedestalScale] = useState<number>(() => {
    const raw = initialParams.get("ps");
    if (raw === null || raw.trim() === "") return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? THREE.MathUtils.clamp(v, 0.3, 3.0) : 1;
  });
  const [offsetY, setOffsetY] = useState<number>(() => {
    const raw = initialParams.get("oy");
    if (raw === null || raw.trim() === "") return 0;
    const v = Number(raw);
    return Number.isFinite(v) ? THREE.MathUtils.clamp(v, -1.2, 1.2) : 0;
  });
  const [offsetZ, setOffsetZ] = useState<number>(() => {
    const raw = initialParams.get("oz");
    if (raw === null || raw.trim() === "") return 0;
    const v = Number(raw);
    return Number.isFinite(v) ? THREE.MathUtils.clamp(v, -0.5, 0.5) : 0;
  });
  const [wearableScale, setWearableScale] = useState<number>(() => {
    const raw = initialParams.get("ws");
    if (raw === null || raw.trim() === "") return 1;
    const v = Number(raw);
    return Number.isFinite(v) ? THREE.MathUtils.clamp(v, 0.5, 1.5) : 1;
  });
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [panelOpen, setPanelOpen] = useState<boolean>(!isEmbedPreview || isBaseBodyPreview);
  const [billingPolicy, setBillingPolicy] = useState<{ freeDays: number; weeklyFeeL: number; graceDays: number }>({
    freeDays: 14,
    weeklyFeeL: 5,
    graceDays: 14,
  });

  useEffect(() => {
    const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
    fetch(`${apiBase}/api/showroom/settings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { freeDays?: number; weeklyFeeL?: number; graceDays?: number } | null) => {
        if (data && typeof data.freeDays === "number" && typeof data.weeklyFeeL === "number" && typeof data.graceDays === "number") {
          setBillingPolicy({ freeDays: data.freeDays, weeklyFeeL: data.weeklyFeeL, graceDays: data.graceDays });
        }
      })
      .catch(() => {});
  }, []);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const frameFnRef = useRef<(() => void) | null>(null);
  const wearableRootRef = useRef<THREE.Object3D | null>(null);
  const wearableBaseTransformRef = useRef<{ pos: THREE.Vector3; scale: THREE.Vector3 } | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const floorMeshRef = useRef<THREE.Mesh | null>(null);
  const showcaseGroupRef = useRef<THREE.Group | null>(null);
  const sceneObjectsGroupRef = useRef<THREE.Group | null>(null);
  const skipNextOffsetResetRef = useRef<boolean>(true);
  const activeModelUrl = localObjectUrl || (isSafeHttpUrl(modelUrlInput) ? modelUrlInput : "");
  const meta = CATEGORY_META[category];
  const selectedSceneObject = sceneObjects.find((object) => object.id === selectedSceneObjectId) || null;
  const sceneObjectAssetKey = useMemo(() => sceneObjects.map((item) => item.id + ":" + item.blobKey + ":" + (item.modelUrl || "")).join("|"), [sceneObjects]);

  useEffect(() => {
    if (!creatorMode || !creatorAccount?.avatarName || sceneCloudLoaded) return;
    let cancelled = false;
    const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
    void fetch(apiBase + "/api/showroom/scene", { credentials: "include" })
      .then(async (response) => { if (!response.ok) throw new Error("HTTP " + response.status); return response.json() as Promise<{ objects?: ShowroomSceneObject[]; updatedAt?: string }>; })
      .then((data) => { if (cancelled) return; const restored = Array.isArray(data.objects) ? data.objects.map((item) => ({ ...item, blobKey: item.blobKey || item.id })) : []; if (restored.length || data.updatedAt) setSceneObjects(restored); setSceneCloudLoaded(true); })
      .catch(() => { if (!cancelled) setSceneCloudLoaded(true); });
    return () => { cancelled = true; };
  }, [creatorMode, creatorAccount?.avatarName, sceneCloudLoaded]);

  useEffect(() => {
    if (!publicCreatorUsername) return;
    let cancelled = false;
    const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
    const endpoint = apiBase + "/api/showroom/public/" + encodeURIComponent(publicCreatorUsername) + "/items";
    void fetch(endpoint)
      .then(async (response) => { if (!response.ok) throw new Error("HTTP " + response.status); return response.json() as Promise<{ items?: Array<Record<string, unknown>> }>; })
      .then((data) => {
        if (cancelled) return;
        const catalog = Array.isArray(data.items) ? data.items.flatMap((raw) => {
          const category = raw.category === "nature" || raw.category === "home" ? raw.category : raw.category === "fashion" ? "fashion" : null;
          if (!category || typeof raw.id !== "string" || typeof raw.title !== "string" || typeof raw.modelUrl !== "string") return [];
          return [{ id: raw.id, title: raw.title, category, avatarName: String(raw.avatarName || ""), inrealmUsername: String(raw.inrealmUsername || ""), modelUrl: raw.modelUrl, thumbUrl: typeof raw.thumbUrl === "string" ? raw.thumbUrl : undefined, marketplaceUrl: typeof raw.marketplaceUrl === "string" ? raw.marketplaceUrl : undefined, mannequin: raw.mannequin === "male" || raw.mannequin === "none" ? raw.mannequin : "female", fashionSlot: raw.fashionSlot === "hair" || raw.fashionSlot === "avatar" ? raw.fashionSlot : "outfit", skyboxMode: Boolean(raw.skyboxMode), createdAt: typeof raw.createdAt === "string" ? Date.parse(raw.createdAt) : Date.now() } as ShowroomItem];
        }) : [];
        setItems(catalog);
      })
      .catch(() => { if (!cancelled) setStatusMsg("创作者商品册暂时无法加载。"); });
    return () => { cancelled = true; };
  }, [publicCreatorUsername]);
  useEffect(() => {
    if (!publicCreatorUsername || creatorMode) return;
    let cancelled = false;
    const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
    const endpoint = apiBase + "/api/showroom/public/" + encodeURIComponent(publicCreatorUsername) + "/scene";
    void fetch(endpoint)
      .then(async (response) => { if (!response.ok) throw new Error("HTTP " + response.status); return response.json() as Promise<{ objects?: ShowroomSceneObject[] }>; })
      .then((data) => { if (!cancelled && Array.isArray(data.objects)) setSceneObjects(data.objects.map((item) => ({ ...item, blobKey: item.blobKey || item.id }))); })
      .catch(() => { if (!cancelled) setStatusMsg("创作者 3D 展台场景暂时无法加载。"); });
    return () => { cancelled = true; };
  }, [publicCreatorUsername, creatorMode]);
  useEffect(() => {
    if (!publicCreatorUsername) saveSceneObjects(sceneObjects, creatorStorageKey);
    if (selectedSceneObjectId && !sceneObjects.some((object) => object.id === selectedSceneObjectId)) setSelectedSceneObjectId("");
  }, [sceneObjects, selectedSceneObjectId, publicCreatorUsername, creatorStorageKey]);

  useEffect(() => {
    const hostGroup = showcaseGroupRef.current;
    if (!hostGroup || sceneReadyToken === 0) return;
    let cancelled = false;
    const previous = sceneObjectsGroupRef.current;
    if (previous) { disposeSceneObject(previous); hostGroup.remove(previous); }
    const group = new THREE.Group();
    group.name = "creator-environment-objects";
    sceneObjectsGroupRef.current = group;
    hostGroup.add(group);
    const urls: string[] = [];
    const loader = new GLTFLoader();
    void Promise.all(sceneObjects.map(async (item) => {
      if (item.modelUrl && isSafeHttpUrl(item.modelUrl)) {
        return new Promise<{ item: ShowroomSceneObject; root: THREE.Group }>((resolve, reject) => {
          loader.load(item.modelUrl as string, (gltf) => resolve({ item, root: gltf.scene }), undefined, reject);
        });
      }
      const blob = await loadLocalModelBlob(item.blobKey);
      if (!blob) throw new Error("找不到本机模型缓存：" + item.fileName);
      const url = URL.createObjectURL(blob); urls.push(url);
      return new Promise<{ item: ShowroomSceneObject; root: THREE.Group }>((resolve, reject) => {
        loader.load(url, (gltf) => resolve({ item, root: gltf.scene }), undefined, reject);
      });
    })).then((loaded) => {
      if (cancelled) { loaded.forEach(({ root }) => disposeSceneObject(root)); return; }
      for (const { item, root } of loaded) {
        root.name = item.title;
        root.userData.showroomSceneObjectId = item.id;
        root.position.set(...item.position); root.rotation.set(...item.rotation); root.scale.set(...item.scale);
        root.visible = item.visible;
        root.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
        group.add(root);
      }
      hostGroup.updateMatrixWorld(true);
      frameFnRef.current?.();
    }).catch((error) => { if (!cancelled) setStatusMsg(error instanceof Error ? `环境构件加载失败：${error.message}` : "环境构件加载失败。"); });
    return () => { cancelled = true; urls.forEach((url) => URL.revokeObjectURL(url)); disposeSceneObject(group); };
  }, [sceneObjectAssetKey, sceneReadyToken]);

  useEffect(() => {
    const group = sceneObjectsGroupRef.current;
    if (!group) return;
    for (const root of group.children) {
      const item = sceneObjects.find((entry) => entry.id === root.userData.showroomSceneObjectId);
      if (!item) continue;
      root.position.set(...item.position);
      root.rotation.set(...item.rotation);
      root.scale.set(...item.scale);
      root.visible = item.visible;
    }
    group.updateMatrixWorld(true);
  }, [sceneObjects, sceneReadyToken]);

  useEffect(() => {
    if (skipNextOffsetResetRef.current) {
      skipNextOffsetResetRef.current = false;
      return;
    }
    setOffsetY(0);
    setOffsetZ(0);
    setWearableScale(1);
  }, [activeModelUrl, mannequin]);

  useEffect(() => {
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    const floor = floorMeshRef.current;
    if (hemi) hemi.intensity = 0.95 * lightIntensity;
    if (key) {
      key.intensity = 1.85 * lightIntensity;
      const rad = (lightAngle * Math.PI) / 180;
      key.position.set(Math.sin(rad) * 6.4, 7, Math.cos(rad) * 6.4);
    }
    if (rim) rim.intensity = 0.65 * lightIntensity;
    if (floor) floor.scale.set(pedestalScale, 1, pedestalScale);
  }, [lightIntensity, lightAngle, pedestalScale]);

  useEffect(() => {
    const root = wearableRootRef.current;
    const base = wearableBaseTransformRef.current;
    if (!root || !base) return;
    root.position.set(base.pos.x, base.pos.y + offsetY, base.pos.z + offsetZ);
    root.scale.set(
      base.scale.x * wearableScale,
      base.scale.y * wearableScale,
      base.scale.z * wearableScale,
    );
  }, [offsetY, offsetZ, wearableScale]);

  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [localObjectUrl]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    baseBodyReadyRef.current = false;
    baseBodyGestureStartRef.current = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(meta.bgTop);

    const camera = new THREE.PerspectiveCamera(40, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.05, 500);
    camera.position.set(2.4, category === "home" ? 3.2 : 1.7, category === "home" ? 5.6 : 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, category === "fashion" ? 0.95 : 0.6, 0);
    controls.maxPolarAngle = skyboxMode ? Math.PI : Math.PI * 0.495;

    const movementKeys = new Set<string>();
    const movementKeyNames = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright", "shift"]);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.style.outline = "none";
    const focusShowroomCanvas = () => renderer.domElement.focus();
    const clearMovementKeys = () => movementKeys.clear();
    const onMovementKeyDown = (event: KeyboardEvent) => {
      if (category !== "fashion" || activeModelUrl || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || (target && ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName))) return;
      if (!host.contains(document.activeElement)) return;
      const key = event.key.toLowerCase();
      if (!movementKeyNames.has(key)) return;
      movementKeys.add(key);
      if (key !== "shift") event.preventDefault();
    };
    const onMovementKeyUp = (event: KeyboardEvent) => movementKeys.delete(event.key.toLowerCase());
    renderer.domElement.addEventListener("pointerdown", focusShowroomCanvas);
    window.addEventListener("keydown", onMovementKeyDown);
    window.addEventListener("keyup", onMovementKeyUp);
    window.addEventListener("blur", clearMovementKeys);

    const hemi = new THREE.HemisphereLight(meta.lightTint, meta.floorColor, 0.95 * lightIntensity);
    scene.add(hemi);
    hemiLightRef.current = hemi;
    const key = new THREE.DirectionalLight(meta.lightTint, 1.85 * lightIntensity);
    const keyRad = (lightAngle * Math.PI) / 180;
    key.position.set(Math.sin(keyRad) * 6.4, 7, Math.cos(keyRad) * 6.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    keyLightRef.current = key;
    const rim = new THREE.DirectionalLight(new THREE.Color(meta.accent), 0.65 * lightIntensity);
    rim.position.set(-4, 3, -4);
    scene.add(rim);
    rimLightRef.current = rim;

    if (!(category === "home" && skyboxMode)) {
      const floorGeo = new THREE.CircleGeometry(creatorMode || publicCreatorUsername ? 24 : category === "home" ? 24 : category === "nature" ? 10 : 3.2, 64);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        color: meta.floorColor,
        roughness: 0.85,
        metalness: 0.08,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.scale.set(pedestalScale, 1, pedestalScale);
      floor.receiveShadow = true;
      scene.add(floor);
      floorMeshRef.current = floor;
    } else {
      floorMeshRef.current = null;
    }

    const showcaseGroup = new THREE.Group();
    scene.add(showcaseGroup);
    showcaseGroupRef.current = showcaseGroup;
    setSceneReadyToken((value) => value + 1);
    const baseBodyModels: THREE.Group[] = [];
    const baseBodyAnimationBindings: SlBvhRigBinding[] = [];
    const importedWearableRoots: THREE.Object3D[] = [];

    let cancelled = false;
    frameFnRef.current = () => {
      if (showcaseGroup.children.length > 0) {
        fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
      }
    };

    // Load the user's final SL Ruth/Roth body with AK mesh head as the showroom base avatar.
    if (category === "fashion" && !activeModelUrl) {
      const selectedHeight = baseBodyGender === "female" ? 1.65 : 1.78;
      setStatusMsg("正在加载 SL " + (baseBodyGender === "female" ? "Ruth" : "Roth") + " + AK Mesh Head…");
      loadSlRuthRothAvatar(baseBodyGender, selectedHeight).then((body) => {
        if (cancelled) return;
        showcaseGroup.add(body);
        baseBodyModels.push(body);
        baseBodyReadyRef.current = true;
        if (batchWearableFiles.length > 0 && !activeModelUrl) {
          setBatchWearableStatus(`正在将 ${batchWearableFiles.length} 件穿戴物绑定到当前 SL 骨架…`);
          void importSlWearableBatch(batchWearableFiles)
            .then((imported) => {
              if (cancelled) {
                imported.forEach((item) => disposeSlWearable(item.root));
                return;
              }
              try {
                const bound = bindImportedSlWearableBatch(imported, body);
                importedWearableRoots.push(...imported.map((item) => item.root));
                for (const result of bound) {
                  result.root.traverse((obj) => {
                    if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; }
                  });
                }
                setBatchWearableStatus(`批量绑定完成：${bound.length} 件 · ${bound.filter((item) => item.mode === "rigged").length} 件 Rigged 共用 SL 骨架 · ${bound.reduce((sum, item) => sum + item.unmappedBones.length, 0)} 个未映射骨骼`);
                fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
              } catch (error) {
                imported.forEach((item) => disposeSlWearable(item.root));
                throw error;
              }
            })
            .catch((err) => {
              if (!cancelled) setBatchWearableStatus(`批量绑定失败：${err instanceof Error ? err.message : "模型解析或绑定错误"}`);
            });
        }
        void preloadSlBvhAnimation(baseBodyGestureRef.current).then((clip) => {
          if (!cancelled && clip && baseBodyReadyRef.current) baseBodyGestureStartRef.current = performance.now() / 1000;
        });
        const sourceRigBinding = createSlBvhRigBinding(body);
        const sourceRigReport = validateSlBentoRig(body, sourceRigBinding);
        const skeletonCompletion = completeSlBentoHierarchy(
          body,
          Number(body.userData.slSkeletonLocalScale) || 1,
        );
        const animationBinding = createSlBvhRigBinding(body);
        const rigReport = validateSlBentoRig(body, animationBinding);
        baseBodyAnimationBindings.push(animationBinding);
        body.userData.slBentoSourceWeightedBoneCount = sourceRigReport.weightedBoneCount;
        body.userData.slBentoSourceWeightedBoneNames = sourceRigReport.weightedBoneNames;
        body.userData.slBentoMappedBoneCount = animationBinding.mappedBoneCount;
        body.userData.slBentoMappedBoneNames = animationBinding.mappedNames;
        body.userData.slBentoMissingBoneIds = rigReport.missingCoreJointIds;
        body.userData.slBentoSynthesizedBoneCount = skeletonCompletion.synthesizedBoneCount;
        body.userData.slBentoHierarchyReparentedCount = skeletonCompletion.reparentedCount;
        body.userData.slBentoRigValidation = rigReport;
        void preloadSlBvhAnimation("idle");
        void preloadSlBvhAnimation("walk");
        void preloadSlBvhAnimation("run");
        void preloadSlBvhAnimation("fly");
        void preloadSlBvhAnimation("jump");
        void preloadSlBvhAnimation("sit");
        void preloadSlBvhAnimation("bow");
        void preloadSlBvhAnimation("cheer");
        void preloadSlBvhAnimation("laugh");
        void preloadSlBvhAnimation("jump-charge");
        setStatusMsg("SL " + (baseBodyGender === "female" ? "Ruth" : "Roth") + " + AK Mesh Head 已就绪：" + (baseBodyGender === "female" ? "女性 165 cm" : "男性 178 cm") + " · 原始核心关节 " + sourceRigReport.mappedCoreJointCount + "/19" + (sourceRigReport.missingCoreJointIds.length ? " · 原始缺骨骼：" + sourceRigReport.missingCoreJointIds.join(", ") : " · 原始核心关节齐全") + " · 运行时 " + animationBinding.mappedBoneCount + "/19" + " · SkinnedMesh " + rigReport.skinnedMeshCount + " · 有权重关节 " + sourceRigReport.weightedBoneCount + " · 骨骼 " + sourceRigReport.skeletonBoneCount + "→" + rigReport.skeletonBoneCount + " · Bento 扩展 " + sourceRigReport.bentoExtendedBoneCount + " · 新建关节 " + skeletonCompletion.synthesizedBoneCount + " · 层级重排 " + skeletonCompletion.reparentedCount + " · 层级异常 " + rigReport.hierarchyIssues.length);
        fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
      }).catch((err) => {
        if (!cancelled) setStatusMsg(err instanceof Error ? "SL Ruth/Roth + AK Mesh Head 加载失败：" + err.message : "SL Ruth/Roth + AK Mesh Head 素体加载失败");
      });
    }

    const mannequinPromise: Promise<THREE.Group | null> =
      category === "fashion" && (isBaseBodyPreview || mannequin !== "none") && Boolean(activeModelUrl)
        ? (() => {
            const avatarKind: "female" | "male" = isBaseBodyPreview ? baseBodyGender : mannequin === "male" ? "male" : "female";
            setStatusMsg(isBaseBodyPreview
              ? `正在加载真实 SL ${avatarKind === "female" ? "Ruth" : "Roth"} + AK Mesh Head…`
              : `正在加载${avatarKind === "female" ? "女" : "男"}性人台模型…`);
            const avatarPromise = isBaseBodyPreview
              ? loadSlRuthRothAvatar(avatarKind, avatarKind === "female" ? 1.65 : 1.78)
              : loadAkMannequin(avatarKind);
            return avatarPromise
              .then((loaded) => {
                if (cancelled) return null;
                showcaseGroup.add(loaded);
                if (isBaseBodyPreview) {
                  const completion = completeSlBentoHierarchy(
                    loaded,
                    Number(loaded.userData.slSkeletonLocalScale) || 1,
                  );
                  const binding = createSlBvhRigBinding(loaded);
                  const report = validateSlBentoRig(loaded, binding);
                  baseBodyModels.push(loaded);
                  baseBodyAnimationBindings.push(binding);
                  baseBodyReadyRef.current = true;
                  loaded.userData.slBentoRigValidation = report;
                  loaded.userData.slBentoSynthesizedBoneCount = completion.synthesizedBoneCount;
                  loaded.userData.slBentoHierarchyReparentedCount = completion.reparentedCount;
                  void preloadSlBvhAnimation(baseBodyGestureRef.current).then((clip) => {
                    if (!cancelled && clip && baseBodyReadyRef.current) {
                      baseBodyGestureStartRef.current = performance.now() / 1000;
                    }
                  });
                  void preloadSlBvhAnimation("idle");
                  void preloadSlBvhAnimation("walk");
                  void preloadSlBvhAnimation("run");
                  setStatusMsg(
                    `真实 SL ${avatarKind === "female" ? "Ruth" : "Roth"} + AK Mesh Head 已就绪 · ${avatarKind === "female" ? "女性 165 cm" : "男性 178 cm"} · 运行时 ${binding.mappedBoneCount}/19 SL 骨骼 · 层级异常 ${report.hierarchyIssues.length} · 新建关节 ${completion.synthesizedBoneCount}`,
                  );
                } else {
                  setStatusMsg((prev) => (prev.startsWith("正在加载") ? "" : prev));
                }
                if (!activeModelUrl) fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
                return loaded;
              })
              .catch((err) => {
                if (isBaseBodyPreview) {
                  if (!cancelled) setStatusMsg(err instanceof Error ? "真实 SL 素体加载失败：" + err.message : "真实 SL 素体加载失败");
                  return null;
                }
                console.warn("[Showroom] AK mannequin load failed, falling back to primitive mannequin:", err);
                if (cancelled) return null;
                const fallback = buildMannequin(avatarKind);
                showcaseGroup.add(fallback);
                setStatusMsg((prev) => (prev.startsWith("正在加载") ? "" : prev));
                if (!activeModelUrl) fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
                return fallback;
              });
          })()
        : Promise.resolve(null);

    if (activeModelUrl) {
      setLoadState("loading");
      setRigBadge(null);
      const loader = new GLTFLoader();
      Promise.all([
        mannequinPromise,
        new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          loader.load(activeModelUrl, (gltf) => resolve(gltf), undefined, reject);
        }),
      ])
        .then(([mannequinObj, gltf]) => {
          if (cancelled) return;
          if (isBaseBodyPreview && !mannequinObj) {
            setLoadState("error");
            setStatusMsg("真实 SL 素体未能加载，已阻止穿戴物脱离骨架单独显示。");
            return;
          }
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          let preserveRiggedAvatarBinding = false;
          if (category === "fashion" && mannequinObj) {
            const report = inspectWearableObject3D(root, title || localFileName);
            const autoSlot: FashionSlot =
              fashionSlot === "avatar"
                ? "avatar"
                : report.bodySlot === "hair" || report.bodySlot === "head"
                  ? "hair"
                  : fashionSlot;
            if (!report.isRigged && autoSlot !== "avatar") {
              fitFashionItemToMannequin(root, autoSlot, title || localFileName);
              showcaseGroup.add(root);
              showcaseGroup.updateMatrixWorld(true);
              const attached = attachWearableToSlAvatar(root, mannequinObj, report);
              setRigBadge({
                report,
                mode: attached.mode,
                reboundBoneCount: attached.reboundBoneCount,
                totalBoneCount: attached.totalBoneCount,
                unmappedBones: attached.unmappedBones,
              });
            } else if (report.isRigged && autoSlot !== "avatar") {
              const attached = attachWearableToSlAvatar(root, mannequinObj, report);
              // A rebound SkinnedMesh now uses the avatar's live skeleton. Scaling or
              // offsetting its wrapper would invalidate the shared avatar bind space.
              preserveRiggedAvatarBinding = attached.mode === "rigged";
              root.updateMatrixWorld(true);
              setRigBadge({
                report,
                mode: attached.mode,
                reboundBoneCount: attached.reboundBoneCount,
                totalBoneCount: attached.totalBoneCount,
                unmappedBones: attached.unmappedBones,
              });
            } else {
              fitFashionItemToMannequin(root, autoSlot, title || localFileName);
              showcaseGroup.add(root);
              setRigBadge({
                report,
                mode: report.isRigged ? "rigged" : "attached",
                reboundBoneCount: report.mappedWeightedBoneCount,
                totalBoneCount: report.weightedBoneCount,
                unmappedBones: report.missingWeightedBones,
              });
            }
          } else {
            root.position.sub(center);
            root.position.y += size.y * 0.5;
            showcaseGroup.add(root);
          }
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          wearableRootRef.current = root;
          wearableBaseTransformRef.current = {
            pos: root.position.clone(),
            scale: root.scale.clone(),
          };
          if (!preserveRiggedAvatarBinding) {
            root.position.set(
              wearableBaseTransformRef.current.pos.x,
              wearableBaseTransformRef.current.pos.y + offsetY,
              wearableBaseTransformRef.current.pos.z + offsetZ,
            );
            root.scale.set(
              wearableBaseTransformRef.current.scale.x * wearableScale,
              wearableBaseTransformRef.current.scale.y * wearableScale,
              wearableBaseTransformRef.current.scale.z * wearableScale,
            );
          }
          // Automatically zoom & frame the whole object (panorama fit)
          fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
          setLoadState("ready");
        })
        .catch(() => {
          if (cancelled) return;
          setLoadState("error");
          setStatusMsg("模型加载失败，请确认 GLB 链接允许跨域访问（CORS）且为有效 .glb 文件。");
        });
    } else {
      setLoadState("idle");
      if (category !== "fashion" || mannequin === "none") {
        const placeholder = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.9, 0.9),
          new THREE.MeshStandardMaterial({ color: meta.accent, roughness: 0.4, metalness: 0.2, wireframe: true }),
        );
        placeholder.position.y = 0.65;
        showcaseGroup.add(placeholder);
        fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
      }
    }

    const onResize = () => {
      if (!host) return;
      camera.aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      if (showcaseGroup.children.length > 0) {
        fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
      }
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let previousFrameTime = performance.now();
    let autoLocomotionActive = false;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const now = performance.now();
      const deltaSeconds = Math.min(0.05, Math.max(0, (now - previousFrameTime) / 1000));
      previousFrameTime = now;

      if (baseBodyModels.length > 0 && movementKeys.size > 0) {
        const forward = camera.getWorldDirection(new THREE.Vector3());
        forward.y = 0;
        if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
        forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        const movement = new THREE.Vector3();
        if (movementKeys.has("w") || movementKeys.has("arrowup")) movement.add(forward);
        if (movementKeys.has("s") || movementKeys.has("arrowdown")) movement.sub(forward);
        if (movementKeys.has("d") || movementKeys.has("arrowright")) movement.add(right);
        if (movementKeys.has("a") || movementKeys.has("arrowleft")) movement.sub(right);
        if (movement.lengthSq() > 0.0001) {
          movement.normalize();
          const running = movementKeys.has("shift");
          movement.multiplyScalar((running ? 5.13 : 3.2) * deltaSeconds);
          for (const body of baseBodyModels) {
            body.position.add(movement);
            body.rotation.y = Math.atan2(-movement.z, movement.x);
          }
          camera.position.add(movement);
          controls.target.add(movement);
          const nextGesture = running ? "run" : "walk";
          if (!autoLocomotionActive || baseBodyGestureRef.current !== nextGesture) {
            autoLocomotionActive = true;
            setBaseBodyGesture(nextGesture);
          }
        } else if (autoLocomotionActive) {
          autoLocomotionActive = false;
          setBaseBodyGesture("idle");
        }
      } else if (autoLocomotionActive) {
        autoLocomotionActive = false;
        setBaseBodyGesture("idle");
      }

      const gestureStartedAt = baseBodyGestureStartRef.current;
      const gestureElapsed = gestureStartedAt === null ? 0 : Math.max(0, now / 1000 - gestureStartedAt);
      for (const binding of baseBodyAnimationBindings) applySlBvhAnimation(binding, baseBodyGestureRef.current, gestureElapsed, 0.35);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelled = true;
      baseBodyReadyRef.current = false;
      baseBodyGestureStartRef.current = null;
      frameFnRef.current = null;
      showcaseGroupRef.current = null;
      sceneObjectsGroupRef.current = null;
      wearableRootRef.current = null;
      wearableBaseTransformRef.current = null;
      hemiLightRef.current = null;
      keyLightRef.current = null;
      rimLightRef.current = null;
      floorMeshRef.current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", focusShowroomCanvas);
      window.removeEventListener("keydown", onMovementKeyDown);
      window.removeEventListener("keyup", onMovementKeyUp);
      window.removeEventListener("blur", clearMovementKeys);
      controls.dispose();
      renderer.dispose();
      for (const root of importedWearableRoots) disposeSlWearable(root);
      for (const body of baseBodyModels) { body.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); const mats = Array.isArray(obj.material) ? obj.material : [obj.material]; for (const mat of mats) mat.dispose(); } }); }
      scene.remove(showcaseGroup);
    };
  }, [activeModelUrl, category, mannequin, fashionSlot, skyboxMode, meta.accent, meta.bgTop, meta.floorColor, meta.lightTint, baseBodyGender, batchWearableFiles]);

  const effectiveInRealmName = (creatorAccount?.inrealmUsername || effectiveAvatarName).trim();

  const handleEnvironmentFiles = async (files: File[]) => {
    if (!files.length) return;
    if (sceneObjects.length + files.length > 40) { setStatusMsg("一个 Showroom 场景最多保存 40 件环境构件，请先删除部分物件。"); return; }
    if (files.some((file) => !/\.(glb|gltf|dae)$/i.test(file.name))) { setStatusMsg("环境构件只接受 .glb、.gltf 或 .dae 文件。"); return; }
    if (files.some((file) => file.size > 100 * 1024 * 1024)) { setStatusMsg("单个环境构件不能超过 100 MB。"); return; }
    setStatusMsg(`正在导入 ${files.length} 件环境构件…`);
    const added: ShowroomSceneObject[] = [];
    try {
      for (const [index, sourceFile] of files.entries()) {
        const file = /\.dae$/i.test(sourceFile.name) ? await convertDaeFileToGlb(sourceFile) : /\.gltf$/i.test(sourceFile.name) ? await convertGltfFileToGlb(sourceFile) : sourceFile;
        const id = `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        await saveLocalModelBlob(id, file);
        added.push({ id, title: sourceFile.name.replace(/\.(glb|gltf|dae)$/i, ""), fileName: sourceFile.name, blobKey: id,
          position: [((sceneObjects.length + index) % 5 - 2) * 1.25, 0, Math.floor((sceneObjects.length + index) / 5) * 1.25],
          rotation: [0, 0, 0], scale: [1, 1, 1], visible: true });
      }
      setSceneObjects((current) => [...current, ...added]);
      if (added.length) setSelectedSceneObjectId(added[added.length - 1].id);
      setStatusMsg(`已添加 ${added.length} 件环境构件。可逐件调整位置、旋转和缩放。`);
    } catch (error) {
      await Promise.all(added.map((item) => deleteLocalModelBlob(item.blobKey).catch(() => {})));
      setStatusMsg(error instanceof Error ? `导入失败：${error.message}` : "环境构件导入失败。");
    }
  };
  const handleSaveSceneToCloud = async () => {
    if (!creatorMode || !creatorAccount) { setStatusMsg("请先登录 Creator 账号，再保存场景到云端。"); return; }
    setIsSavingScene(true);
    try {
      const thumbBlob = await captureCanvasThumbBlob(canvasHostRef.current);
      const uploadedObjects: ShowroomSceneObject[] = [];
      for (const item of sceneObjects) {
        let modelUrl = item.modelUrl || "";
        if (!modelUrl) {
          const blob = await loadLocalModelBlob(item.blobKey);
          if (!blob) throw new Error("本机缓存缺失：" + item.fileName);
          setStatusMsg("正在上传环境构件：" + item.title);
          const uploaded = await uploadExhibitToR2({ title: item.title, category: toExhibitCategory(category), glbBlob: blob, thumbBlob,
            onProgress: (stage, pct) => setStatusMsg(item.title + " · " + stage + " (" + pct + "%)") });
          modelUrl = isSafeHttpUrl(uploaded.modelUrl) ? uploaded.modelUrl : new URL(uploaded.modelUrl, window.location.origin).toString();
        }
        uploadedObjects.push({ ...item, modelUrl });
      }
      const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
      const response = await fetch(apiBase + "/api/showroom/scene", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ objects: uploadedObjects }) });
      if (!response.ok) throw new Error("云端保存失败 (" + response.status + ") " + await response.text().catch(() => ""));
      setSceneObjects(uploadedObjects); setSceneCloudLoaded(true);
      setStatusMsg("场景已保存到云端：" + uploadedObjects.length + " 件构件。登录同一 Creator 账号可恢复。");
    } catch (error) { setStatusMsg(error instanceof Error ? "场景保存失败：" + error.message : "场景保存失败。"); }
    finally { setIsSavingScene(false); }
  };
  const updateSceneObject = (id: string, patch: Partial<ShowroomSceneObject>) => {
    setSceneObjects((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  };
  const duplicateSceneObject = async (item: ShowroomSceneObject) => {
    if (sceneObjects.length >= 40) { setStatusMsg("一个 Showroom 场景最多保存 40 件环境构件。"); return; }
    const id = `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    let blobKey = id;
    if (!item.modelUrl) {
      const blob = await loadLocalModelBlob(item.blobKey);
      if (!blob) { setStatusMsg(`复制失败：找不到 ${item.fileName} 的缓存。`); return; }
      await saveLocalModelBlob(id, blob);
    } else {
      // Cloud-restored objects already have a durable model URL; reuse it instead
      // of requiring a browser-local IndexedDB copy.
      blobKey = item.blobKey || id;
    }
    const copy = { ...item, id, title: `${item.title} 副本`, blobKey,
      position: [item.position[0] + 1, item.position[1], item.position[2] + 1] as [number, number, number] };
    setSceneObjects((current) => [...current, copy]); setSelectedSceneObjectId(id);
  };
  const deleteSceneObject = (item: ShowroomSceneObject) => {
    setSceneObjects((current) => current.filter((entry) => entry.id !== item.id));
    void deleteLocalModelBlob(item.blobKey).catch(() => {}); setStatusMsg(`已删除环境构件：${item.title}`);
  };

  const handleLocalFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf|dae)$/i.test(file.name)) {
      setStatusMsg("请选择 .dae、.glb 或 .gltf 格式的 3D 模型文件。");
      return;
    }

    let preparedFile = file;
    if (/\.dae$/i.test(file.name)) {
      setStatusMsg(`正在用本机浏览器将 ${file.name} 转换为 .glb…（不消耗服务器算力）`);
      try {
        preparedFile = await convertDaeFileToGlb(file);
        const srcKb = Math.max(1, Math.round(file.size / 1024));
        const outKb = Math.max(1, Math.round(preparedFile.size / 1024));
        setStatusMsg(`已用本机算力完成转换：${file.name} (${srcKb} KB) → ${preparedFile.name} (${outKb} KB)，已自动缩放全景预览。`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "未知错误";
        setStatusMsg(`转换 .dae 失败：${msg}。请确认是有效的 Collada (.dae) 文件（若含外挂贴图建议先打包或导出 .glb）。`);
        return;
      }
    } else {
      setStatusMsg(`已加载本地模型：${file.name}（已自动缩放到全景）。`);
    }

    if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    setBatchWearableFiles([]);
    setBatchWearableStatus("");
    const nextUrl = URL.createObjectURL(preparedFile);
    setLocalFile(preparedFile);
    setLocalObjectUrl(nextUrl);
    setLocalFileName(preparedFile.name);
    if (!title.trim()) setTitle(file.name.replace(/\.(glb|gltf|dae)$/i, ""));
  };

  const handlePreviewItem = useCallback(async (item: ShowroomItem) => {
    setCategory(item.category);
    setTitle(item.title);
    setModelUrlInput(item.modelUrl || "");
    setMarketplaceUrlInput(item.marketplaceUrl || "");
    if (item.mannequin) setMannequin(item.mannequin);
    setSkyboxMode(Boolean(item.skyboxMode));
    setLightIntensity(typeof item.lightIntensity === "number" ? item.lightIntensity : 1);
    setLightAngle(typeof item.lightAngle === "number" ? item.lightAngle : 40);
    setPedestalScale(typeof item.pedestalScale === "number" ? item.pedestalScale : 1);
    skipNextOffsetResetRef.current = true;
    setOffsetY(typeof item.offsetY === "number" ? item.offsetY : 0);
    setOffsetZ(typeof item.offsetZ === "number" ? item.offsetZ : 0);
    setWearableScale(typeof item.wearableScale === "number" ? item.wearableScale : 1);

    if (item.localBlobKey && !item.modelUrl) {
      try {
        const blob = await loadLocalModelBlob(item.localBlobKey);
        if (blob) {
          setLocalObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          setLocalFileName(item.localFileName || `${item.title}.glb`);
          setActiveShareUrl("");
          setStatusMsg(`已从本机永久缓存恢复模型：${item.title}（要生成给 SL Marketplace 买家访问的 URL，请填写公网 HTTPS GLB URL）。`);
          return;
        }
      } catch {
        setStatusMsg("本机模型缓存读取失败，请重新选择 .glb 文件。");
      }
    }
    const shareUrl = buildShowroomShareUrl(item);
    setActiveShareUrl(shareUrl);
    if (!shareUrl) {
      setStatusMsg("该商品还没有公网 HTTPS GLB URL，暂时无法生成给 Marketplace 买家打开的链接。");
    }
  }, []);

  const handlePublishItem = async () => {
    const avatar = effectiveAvatarName || "creator";
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setStatusMsg("请输入商品名称。");
      return;
    }
    const remoteUrl = modelUrlInput.trim();
    if (remoteUrl && !isSafeHttpUrl(remoteUrl)) {
      setStatusMsg("GLB 模型地址必须是合法的 http:// 或 https:// URL。");
      return;
    }
    if (!remoteUrl && !localFile) {
      setStatusMsg("请先上传本地 .glb 模型，或填写公网 HTTPS GLB URL。");
      return;
    }

    const itemId = `sr_${Date.now().toString(36)}`;
    let localBlobKey: string | undefined;
    let resolvedModelUrl = remoteUrl || "";
    let resolvedThumbUrl = "";
    let uploadErrorMsg = "";

    setIsPublishing(true);
    try {
      if (localFile && !resolvedModelUrl) {
        setStatusMsg("正在自动上传模型到云端服务器（Cloudflare R2）…");
        try {
          const thumbBlob = await captureCanvasThumbBlob(canvasHostRef.current);
          const uploaded = await uploadExhibitToR2({
            title: cleanTitle,
            category: toExhibitCategory(category),
            glbBlob: localFile,
            thumbBlob,
            marketplaceUrl: isSafeHttpUrl(marketplaceUrlInput.trim()) ? marketplaceUrlInput.trim() : undefined,
            onProgress: (stage, pct) => setStatusMsg(`${stage} (${pct}%)`),
          });
          resolvedModelUrl = uploaded.modelUrl;
          resolvedThumbUrl = isSafeHttpUrl(uploaded.thumbUrl) ? uploaded.thumbUrl : new URL(uploaded.thumbUrl, window.location.origin).toString();
        } catch (err) {
          uploadErrorMsg = err instanceof Error ? err.message : String(err);
        }
      }

      if (localFile) {
        localBlobKey = itemId;
        try {
          await saveLocalModelBlob(localBlobKey, localFile);
        } catch {
          if (!resolvedModelUrl) {
            setStatusMsg("云端上传失败且本机缓存写入失败，请稍后重试。");
            return;
          }
        }
      }

      const item: ShowroomItem = {
        id: itemId,
        title: cleanTitle,
        category,
        avatarName: avatar,
        inrealmUsername: effectiveInRealmName || avatar,
        modelUrl: resolvedModelUrl || undefined,
        thumbUrl: resolvedThumbUrl || undefined,
        localBlobKey,
        localFileName: localFile?.name,
        marketplaceUrl: isSafeHttpUrl(marketplaceUrlInput.trim()) ? marketplaceUrlInput.trim() : undefined,
        mannequin: category === "fashion" ? mannequin : "none",
        fashionSlot: category === "fashion" ? fashionSlot : undefined,
        skyboxMode: category === "home" ? skyboxMode : false,
        lightIntensity,
        lightAngle,
        pedestalScale,
        offsetY: category === "fashion" ? offsetY : 0,
        offsetZ: category === "fashion" ? offsetZ : 0,
        wearableScale: category === "fashion" ? wearableScale : 1,
        createdAt: Date.now(),
      };

      const nextItems = [item, ...items];
      setItems(nextItems);
      saveItems(nextItems, creatorStorageKey);
      localStorage.setItem(STORAGE_AVATAR_KEY, avatar);

      const url = buildShowroomShareUrl(item);
      setActiveShareUrl(url);
      if (url) {
        setModelUrlInput(resolvedModelUrl);
        const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
        void fetch(`${apiBase}/api/showroom/items`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: item.id,
            title: item.title,
            category: item.category,
            avatarName: item.avatarName,
            modelUrl: resolvedModelUrl,
            thumbUrl: item.thumbUrl || "",
            marketplaceUrl: item.marketplaceUrl || "",
            mannequin: item.mannequin || "none",
            fashionSlot: item.fashionSlot || "",
            skyboxMode: Boolean(item.skyboxMode),
          }),
        }).catch(() => {});
        setStatusMsg("已上传至云端并生成 SL Marketplace 永久展示链接，直接复制粘贴即可。");
      } else {
        setStatusMsg(
          uploadErrorMsg
            ? `云端上传失败：${uploadErrorMsg}。已暂存本机预览（买家暂时无法访问），待 upload.inrealm.cc 部署完成后重试。`
            : "已暂存本机 IndexedDB（未上传云端，买家无法访问）。",
        );
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setStatusMsg("链接已复制到剪贴板，可直接粘贴到 SL Marketplace。");
    } catch {
      setStatusMsg("请手动复制下方链接。");
    }
  };

  const handleDeleteItem = useCallback((target: ShowroomItem) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== target.id);
      saveItems(next, creatorStorageKey);
      return next;
    });
    if (target.localBlobKey) {
      void deleteLocalModelBlob(target.localBlobKey).catch(() => {});
    }
    const apiBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || "").replace(/\/+$/, "");
    void fetch(`${apiBase}/api/showroom/items/${encodeURIComponent(target.id)}`, {
      method: "DELETE",
      credentials: "include",
    }).catch(() => {});
    setStatusMsg(`已删除商品：${target.title}`);
  }, []);

  const displayTitle = title.trim() || initialParams.get("title") || `${meta.label} Showcase`;
  const displayAvatar = initialParams.get("avatar") || publicCreatorUsername || effectiveAvatarName || "";

  // Bare /showroom (no ?model= and not in /showroom/creator): render a clean entry hub
  // instead of an empty mannequin + duplicate upload form.
  if (!creatorMode && !isEmbedPreview) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: 24,
          background: "linear-gradient(180deg, #12121f 0%, #1a1530 100%)",
          color: "#f8fafc",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: 520,
            width: "100%",
            padding: 32,
            borderRadius: 20,
            background: "rgba(19,22,41,0.92)",
            border: "1px solid rgba(124,108,255,0.32)",
            display: "grid",
            gap: 16,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 12, color: "#ec4899", fontWeight: 700, letterSpacing: "0.08em" }}>
            INREALM SL SHOWROOM
          </div>
          <h1 style={{ fontSize: 26, margin: 0, lineHeight: 1.25 }}>3D 商品展示链接生成器</h1>
          <p style={{ fontSize: 14, color: "#94a3b8", margin: 0, lineHeight: 1.65 }}>
            买家通过具体商品链接直接打开全屏 3D 预览（无需登录）。创作者请在 Creator Studio 上传 `.dae` 或 `.glb` 模型，自动生成可贴入 SL Marketplace 的永久展示 URL。
          </p>
          <div
            style={{
              fontSize: 12,
              color: "#fbbf24",
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(251,191,36,0.08)",
              border: "1px solid rgba(251,191,36,0.22)",
            }}
          >
            每件商品前 <strong>{billingPolicy.freeDays}</strong> 天免费 · 期满后每周 <strong>{billingPolicy.weeklyFeeL} L$</strong> · 欠费保留 <strong>{billingPolicy.graceDays}</strong> 天后自动清除
          </div>
          <div style={{ display: "grid", gap: 10, marginTop: 4 }}>
            <a
              href="/showroom?preview=base-body"
              style={{
                padding: "12px 18px",
                borderRadius: 12,
                background: "#2563eb",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              进入男女 SL 素体展示 →
            </a>
            <a
              href="/showroom/creator"
              style={{
                padding: "12px 18px",
                borderRadius: 12,
                background: "#ec4899",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              进入 Creator Studio 上传 / 管理商品 →
            </a>
            <a
              href="/imago"
              style={{
                padding: "10px 16px",
                borderRadius: 12,
                border: "1px solid rgba(255,255,255,0.16)",
                color: "#cbd5e1",
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              ← 返回 Imago 首页
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        background: `linear-gradient(180deg, ${meta.bgTop} 0%, ${meta.bgBottom} 100%)`,
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      }}
    >
      {items.length > 0 && !isBaseBodyPreview && (
        <aside style={{ width: 248, maxWidth: "38vw", flexShrink: 0, overflowY: "auto", background: "#f8fafc", color: "#0f172a", borderRight: "1px solid #cbd5e1", padding: 12, display: "grid", alignContent: "start", gap: 12 }}>
          <div style={{ display: "grid", gap: 3 }}>
            <strong style={{ fontSize: 15, letterSpacing: "-0.02em" }}>商品册</strong>
            <span style={{ fontSize: 10, color: "#64748b" }}>{items.length} 件商品 · 选择商品在 3D 展台预览</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {items.map((item) => (
              <button key={item.id} type="button" onClick={() => void handlePreviewItem(item)} style={{ minWidth: 0, padding: 0, overflow: "hidden", textAlign: "left", border: "1px solid #e2e8f0", borderRadius: 9, background: "#fff", color: "#0f172a", cursor: "pointer", boxShadow: "0 1px 2px rgba(15,23,42,0.06)" }}>
                {item.thumbUrl ? <img src={item.thumbUrl} alt={item.title} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", display: "block", background: "#e2e8f0" }} /> : <div style={{ width: "100%", aspectRatio: "1 / 1", display: "grid", placeItems: "center", background: item.category === "fashion" ? "linear-gradient(135deg,#fce7f3,#fbcfe8)" : item.category === "nature" ? "linear-gradient(135deg,#d1fae5,#a7f3d0)" : "linear-gradient(135deg,#dbeafe,#bfdbfe)", color: "#475569", fontSize: 11 }}>{CATEGORY_META[item.category].label}</div>}
                <span style={{ display: "block", padding: "6px 7px 2px", fontSize: 10, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>{item.title}</span>
                <span style={{ display: "block", padding: "0 7px 7px", fontSize: 9, color: "#64748b" }}>{CATEGORY_META[item.category].label}</span>
              </button>
            ))}
          </div>
        </aside>
      )}

      {/* Pure 3D Showroom Viewport */}
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <div ref={canvasHostRef} style={{ position: "absolute", inset: 0 }} />
        {category === "fashion" && !activeModelUrl && (
          <div style={{ position: "absolute", left: 12, bottom: 12, zIndex: 2, pointerEvents: "none", padding: "6px 9px", borderRadius: 7, background: "rgba(7,12,24,0.72)", color: "#e2e8f0", fontSize: 10, backdropFilter: "blur(6px)" }}>
            点击展台后使用 WASD / 方向键移动 · Shift 奔跑 · 鼠标拖动调整视角
          </div>
        )}

        <div
          style={{
            position: "absolute",
            top: 14,
            left: 14,
            right: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            pointerEvents: "none",
            gap: 12,
          }}
        >
          <div
            style={{
              pointerEvents: "auto",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 14px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.72)",
              border: "1px solid rgba(255,255,255,0.12)",
              backdropFilter: "blur(8px)",
            }}
          >
            <a href="/imago" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 12 }}>
              ← Imago
            </a>
            {creatorMode ? (
              <span style={{ color: meta.accent, fontSize: 12, fontWeight: 600 }}>
                Creator Studio
              </span>
            ) : (
              <a href="/showroom/creator" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 12 }}>
                创作者上传
              </a>
            )}
            <span style={{ opacity: 0.35 }}>|</span>
            <strong style={{ fontSize: 14 }}>{displayTitle}</strong>
            {displayAvatar && <span style={{ fontSize: 12, color: meta.accent }}>by {displayAvatar}</span>}
            {loadState === "loading" && <span style={{ fontSize: 11, color: "#fbbf24" }}>加载中…</span>}
          </div>

          <div style={{ pointerEvents: "auto", display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => frameFnRef.current?.()}
              style={{
                padding: "8px 12px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(15, 23, 42, 0.75)",
                color: "#f8fafc",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              重置全景
            </button>
            {isSafeHttpUrl(marketplaceUrlInput) && (
              <a
                href={marketplaceUrlInput}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: "8px 14px",
                  borderRadius: 999,
                  background: meta.accent,
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                前往 SL Marketplace ↗
              </a>
            )}
            {!isEmbedPreview && (
              <button
                type="button"
                onClick={() => setPanelOpen((v) => !v)}
                style={{
                  padding: "8px 12px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: "rgba(15, 23, 42, 0.75)",
                  color: "#f8fafc",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {panelOpen ? "隐藏面板" : "显示面板"}
              </button>
            )}
          </div>
        </div>

        {!isEmbedPreview && (
          <div
            style={{
              position: "absolute",
              bottom: 16,
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              gap: 8,
              padding: 6,
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.72)",
              border: "1px solid rgba(255,255,255,0.12)",
              backdropFilter: "blur(8px)",
            }}
          >
            {(["fashion", "nature", "home"] as ShowroomCategory[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    border: "none",
                    cursor: "pointer",
                    fontSize: 12,
                    fontWeight: 600,
                    background: active ? CATEGORY_META[cat].accent : "transparent",
                    color: active ? "#fff" : "#cbd5e1",
                  }}
                >
                  {CATEGORY_META[cat].label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Creator Sidebar */}
      {panelOpen && !isBaseBodyPreview && (
        <aside
          style={{
            width: 356,
            maxWidth: "92vw",
            overflowY: "auto",
            background: "rgba(10, 14, 24, 0.94)",
            borderLeft: "1px solid rgba(255,255,255,0.10)",
            padding: 16,
            display: "grid",
            gap: 14,
            alignContent: "start",
          }}
        >
          <div>
            <h1 style={{ fontSize: 18, margin: 0 }}>SL Showroom</h1>
            <p style={{ fontSize: 12, color: "#94a3b8", margin: "4px 0 0" }}>
              轻量 3D 商品展示（不加载场景）· 导入自动缩放全景
            </p>
          </div>

          {/* Creator account: signed-in bar in /showroom/creator, or link from /showroom */}
          {creatorMode && creatorAccount ? (
            <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
                  <strong style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {creatorAccount.avatarName}
                  </strong>
                  {creatorAccount.inrealmUsername && (
                    <span style={{ fontSize: 11, color: "#94a3b8" }}>@{creatorAccount.inrealmUsername}</span>
                  )}
                </div>
                <span
                  title="InRealm 钱包余额（Linden Dollar）"
                  style={{ padding: "3px 8px", borderRadius: 999, border: "1px solid rgba(251,191,36,0.35)", background: "rgba(251,191,36,0.10)", color: "#fbbf24", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}
                >
                  L$ {(creatorAccount.balanceL ?? 0).toLocaleString()}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <a
                  href="/showroom"
                  style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", color: "#cbd5e1", fontSize: 11, textAlign: "center", textDecoration: "none" }}
                >
                  公开 Showroom
                </a>
                <a
                  href={"/showroom?creator=" + encodeURIComponent(creatorAccount.inrealmUsername || creatorAccount.avatarName)}
                  style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", color: "#cbd5e1", fontSize: 11, textAlign: "center", textDecoration: "none" }}
                >
                  公开商品册
                </a>
                <button
                  type="button"
                  onClick={creatorAccount.onLogout}
                  style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", background: "transparent", color: "#cbd5e1", fontSize: 11, cursor: "pointer" }}
                >
                  退出登录
                </button>
              </div>
            </section>
          ) : (
            <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
              <strong style={{ fontSize: 12 }}>创作者账号</strong>
              <span style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>
                注册、登录与作品上传请前往 Creator Studio。
              </span>
              <a
                href="/showroom/creator"
                style={{ padding: "8px 12px", borderRadius: 8, background: meta.accent, color: "#fff", fontSize: 12, fontWeight: 600, textAlign: "center", textDecoration: "none" }}
              >
                前往 Creator 登录 / 上传 →
              </a>
            </section>
          )}

          {creatorMode && (
            <section style={{ display: "grid", gap: 9, padding: 12, borderRadius: 12, background: "rgba(56,189,248,0.07)", border: "1px solid rgba(56,189,248,0.2)" }}>
              <strong style={{ fontSize: 12 }}>环境构件编辑器</strong>
              <span style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5 }}>家具、灯具、植物、建筑和装饰可反复导入同一场景，不会覆盖已有物件。支持 GLB / GLTF / DAE；GLTF 请确保贴图已内嵌。</span>
              <label style={{ display: "grid", gap: 5, padding: 9, border: "1px dashed rgba(148,163,184,0.45)", borderRadius: 8, fontSize: 11, cursor: "pointer" }}>
                <span>＋ 多次导入环境构件（最多 40 件，每件 100 MB）</span>
                <input type="file" multiple accept=".glb,.gltf,.dae" onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; void handleEnvironmentFiles(files); }} />
              </label>
              {(sceneObjects.length > 0 || sceneCloudLoaded) && <div style={{ display: "grid", gap: 7 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 11 }}>场景对象（{sceneObjects.length}）</strong>
                  <button type="button" disabled={isSavingScene} onClick={() => void handleSaveSceneToCloud()} style={{ padding: "5px 8px", border: 0, borderRadius: 6, background: meta.accent, color: "#fff", fontSize: 10, fontWeight: 700, cursor: isSavingScene ? "wait" : "pointer", opacity: isSavingScene ? 0.65 : 1 }}>{isSavingScene ? "正在保存…" : "保存场景到云端"}</button>
                </div>
                <div style={{ display: "grid", gap: 5, maxHeight: 190, overflowY: "auto" }}>
                  {sceneObjects.map((item) => <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 5, padding: 6, borderRadius: 6, background: selectedSceneObjectId === item.id ? "rgba(56,189,248,0.16)" : "rgba(15,23,42,0.7)" }}>
                    <button type="button" onClick={() => setSelectedSceneObjectId(item.id)} style={{ flex: 1, minWidth: 0, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", border: 0, background: "transparent", color: "#e2e8f0", fontSize: 11, cursor: "pointer" }}>{item.title}</button>
                    <button type="button" onClick={() => updateSceneObject(item.id, { visible: !item.visible })} style={{ border: 0, background: "transparent", color: "#94a3b8", cursor: "pointer" }}>{item.visible ? "隐藏" : "显示"}</button>
                    <button type="button" onClick={() => void duplicateSceneObject(item)} style={{ border: 0, background: "transparent", color: "#94a3b8", cursor: "pointer" }}>复制</button>
                    <button type="button" onClick={() => deleteSceneObject(item)} style={{ border: 0, background: "transparent", color: "#fca5a5", cursor: "pointer" }}>×</button>
                  </div>)}
                </div>
                {selectedSceneObject && <div style={{ display: "grid", gap: 7, padding: 8, borderRadius: 8, background: "rgba(15,23,42,0.72)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><strong style={{ fontSize: 11 }}>变换：{selectedSceneObject.title}</strong><button type="button" onClick={() => updateSceneObject(selectedSceneObject.id, { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })} style={{ border: 0, background: "transparent", color: "#7dd3fc", fontSize: 10, cursor: "pointer" }}>重置</button></div>
                  {(["位置 X", "位置 Y", "位置 Z"] as const).map((label, axis) => <label key={label} style={{ display: "grid", gridTemplateColumns: "48px 1fr 42px", alignItems: "center", gap: 5, fontSize: 10 }}><span>{label}</span><input type="range" min={-20} max={20} step={0.05} value={selectedSceneObject.position[axis]} onChange={(event) => { const next = [...selectedSceneObject.position] as [number, number, number]; next[axis] = Number(event.target.value); updateSceneObject(selectedSceneObject.id, { position: next }); }} /><span style={{ textAlign: "right", color: "#94a3b8" }}>{selectedSceneObject.position[axis].toFixed(2)}</span></label>)}
                  {(["旋转 X", "旋转 Y", "旋转 Z"] as const).map((label, axis) => <label key={label} style={{ display: "grid", gridTemplateColumns: "48px 1fr 42px", alignItems: "center", gap: 5, fontSize: 10 }}><span>{label}</span><input type="range" min={-180} max={180} step={1} value={THREE.MathUtils.radToDeg(selectedSceneObject.rotation[axis])} onChange={(event) => { const next = [...selectedSceneObject.rotation] as [number, number, number]; next[axis] = THREE.MathUtils.degToRad(Number(event.target.value)); updateSceneObject(selectedSceneObject.id, { rotation: next }); }} /><span style={{ textAlign: "right", color: "#94a3b8" }}>{Math.round(THREE.MathUtils.radToDeg(selectedSceneObject.rotation[axis]))}°</span></label>)}
                  {(["缩放 X", "缩放 Y", "缩放 Z"] as const).map((label, axis) => <label key={label} style={{ display: "grid", gridTemplateColumns: "48px 1fr 42px", alignItems: "center", gap: 5, fontSize: 10 }}><span>{label}</span><input type="range" min={0.05} max={5} step={0.05} value={selectedSceneObject.scale[axis]} onChange={(event) => { const next = [...selectedSceneObject.scale] as [number, number, number]; next[axis] = Number(event.target.value); updateSceneObject(selectedSceneObject.id, { scale: next }); }} /><span style={{ textAlign: "right", color: "#94a3b8" }}>{selectedSceneObject.scale[axis].toFixed(2)}x</span></label>)}
                  <span style={{ fontSize: 10, color: "#64748b" }}>变换与对象清单自动保存在本机浏览器。</span>
                </div>}
              </div>}
            </section>
          )}

          {/* 2. Upload & Configure Item */}
          <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
            <strong style={{ fontSize: 12 }}>上传商品（自动缩放到全景）</strong>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>{meta.subtitle}</span>
            <div style={{ fontSize: 11, color: "#fbbf24", padding: "6px 8px", borderRadius: 6, background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.22)", lineHeight: 1.45 }}>
              收费规则：每件商品前 <strong>{billingPolicy.freeDays}</strong> 天免费，到期后每件每周 <strong>{billingPolicy.weeklyFeeL} L$</strong>（欠费保留 <strong>{billingPolicy.graceDays}</strong> 天后自动清除）
            </div>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="商品名称（例如：Summer Silk Dress）"
              style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
            />

            <label style={{ fontSize: 11, color: "#cbd5e1", display: "grid", gap: 4 }}>
              导入 `.dae` / `.glb` 模型（`.dae` 在本机浏览器自动转 `.glb`）
              <input type="file" accept=".dae,.glb,.gltf" onChange={(e) => void handleLocalFile(e.target.files?.[0])} style={{ fontSize: 11 }} />
              {localFileName && <span style={{ color: "#38bdf8" }}>已就绪：{localFileName}</span>}
            </label>

            <details style={{ fontSize: 11, color: "#94a3b8" }}>
              <summary style={{ cursor: "pointer", userSelect: "none", marginBottom: 6 }}>
                高级选项：已有公网模型 URL（可选）
              </summary>
              <input
                value={modelUrlInput}
                onChange={(e) => setModelUrlInput(e.target.value)}
                placeholder="https://.../model.glb（可选）"
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
              />
            </details>

            <input
              value={marketplaceUrlInput}
              onChange={(e) => setMarketplaceUrlInput(e.target.value)}
              placeholder="SL Marketplace 商品链接（可选）"
              style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
            />

            {category === "fashion" && !activeModelUrl && (
              <section style={{ display: "grid", gap: 8, padding: 10, borderRadius: 8, background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.22)" }}>
                <strong style={{ fontSize: 11 }}>选择 Base Body 素体</strong>
                <div style={{ display: "flex", gap: 8 }}>
                  {([{ id: "female", label: "女性 · 165 cm" }, { id: "male", label: "男性 · 178 cm" }] as const).map((option) => (
                    <button key={option.id} type="button" onClick={() => setBaseBodyGender(option.id)} style={{ flex: 1, padding: "7px 10px", borderRadius: 7, border: baseBodyGender === option.id ? `1px solid ${meta.accent}` : "1px solid rgba(255,255,255,0.16)", background: baseBodyGender === option.id ? meta.accent : "#0f172a", color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>{option.label}</button>
                  ))}
                </div>
                <label style={{ display: "grid", gap: 5, fontSize: 11 }}>
                  SL 默认动作
                  <select value={baseBodyGesture} onChange={(e) => setBaseBodyGesture(e.target.value as typeof baseBodyGesture)} style={{ width: "100%", padding: "7px 8px", borderRadius: 6, background: "#0f172a", color: "#e2e8f0", border: "1px solid #334155" }}>
                    <option value="idle">站立（Stand）</option>
                    <option value="walk">行走（Walk）</option>
                    <option value="run">奔跑（Run）</option>
                    <option value="fly">飞行（Fly）</option>
                    <option value="jump-charge">起跳准备（Pre-jump）</option>
                    <option value="jump">跳跃（Jump）</option>
                    <option value="sit">坐姿（Sit）</option>
                    <option value="wave">挥手（Hello）</option>
                    <option value="bow">鞠躬（Bow）</option>
                    <option value="cheer">欢呼（Jump for joy）</option>
                    <option value="laugh">短笑（Laugh）</option>
                    <option value="dance">舞蹈（Dance）</option>
                    <option value="crouch">蹲伏（Crouch）</option>
                    <option value="hover">悬停（Hover）</option>
                  </select>
                </label>
              </section>
            )}



            {category === "fashion" && (
              <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span>展示人台：</span>
                  {(["female", "male", "none"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMannequin(m)}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 6,
                        border: "1px solid rgba(255,255,255,0.16)",
                        background: mannequin === m ? meta.accent : "#0f172a",
                        color: "#fff",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {m === "female" ? "女" : m === "male" ? "男" : "无"}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span>自动适配：</span>
                  {(["outfit", "hair", "avatar"] as const).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setFashionSlot(slot)}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 6,
                        border: "1px solid rgba(255,255,255,0.16)",
                        background: fashionSlot === slot ? meta.accent : "#0f172a",
                        color: "#fff",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {slot === "outfit" ? "衣服" : slot === "hair" ? "头发" : "全身 Avatar"}
                    </button>
                  ))}
                </div>
                {activeModelUrl && (
                  <div
                    style={{
                      display: "grid",
                      gap: 5,
                      padding: "6px 8px",
                      borderRadius: 6,
                      background: "rgba(15,23,42,0.65)",
                      border: "1px solid rgba(255,255,255,0.12)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: "#cbd5e1" }}>位置微调</span>
                      <button
                        type="button"
                        onClick={() => {
                          setOffsetY(0);
                          setOffsetZ(0);
                          setWearableScale(1);
                        }}
                        style={{
                          padding: "2px 6px",
                          borderRadius: 4,
                          border: "1px solid rgba(255,255,255,0.16)",
                          background: "#1e293b",
                          color: "#e2e8f0",
                          fontSize: 10,
                          cursor: "pointer",
                        }}
                      >
                        重置
                      </button>
                    </div>
                    <label style={{ display: "grid", gridTemplateColumns: "48px 1fr 38px", alignItems: "center", gap: 6, fontSize: 10 }}>
                      <span>高度 Y</span>
                      <input type="range" min={-1.2} max={1.2} step={0.02} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} />
                      <span style={{ textAlign: "right", color: "#94a3b8" }}>{offsetY.toFixed(2)}</span>
                    </label>
                    <label style={{ display: "grid", gridTemplateColumns: "48px 1fr 38px", alignItems: "center", gap: 6, fontSize: 10 }}>
                      <span>前后 Z</span>
                      <input type="range" min={-0.5} max={0.5} step={0.02} value={offsetZ} onChange={(e) => setOffsetZ(Number(e.target.value))} />
                      <span style={{ textAlign: "right", color: "#94a3b8" }}>{offsetZ.toFixed(2)}</span>
                    </label>
                    <label style={{ display: "grid", gridTemplateColumns: "48px 1fr 38px", alignItems: "center", gap: 6, fontSize: 10 }}>
                      <span>缩放</span>
                      <input type="range" min={0.5} max={1.5} step={0.02} value={wearableScale} onChange={(e) => setWearableScale(Number(e.target.value))} />
                      <span style={{ textAlign: "right", color: "#94a3b8" }}>{wearableScale.toFixed(2)}</span>
                    </label>
                  </div>
                )}
                {rigBadge && (
                  <div
                    role="status"
                    style={{
                      padding: "6px 8px",
                      borderRadius: 6,
                      background: "rgba(56,189,248,0.10)",
                      border: "1px solid rgba(56,189,248,0.28)",
                      color: "#e2e8f0",
                      lineHeight: 1.45,
                    }}
                  >
                    <div>
                      自动挂载：<strong>{rigBadge.report.attachmentLabel}</strong>
                    </div>
                    <div style={{ color: rigBadge.unmappedBones.length ? "#fca5a5" : "#93c5fd" }}>
                      {rigBadge.mode === "rigged"
                        ? `Rigged 蒙皮绑定（${rigBadge.report.rigProfile} · ${rigBadge.reboundBoneCount}/${rigBadge.totalBoneCount} 骨骼）`
                        : "刚性附件已挂载到对应 SL 骨骼"}
                    </div>
                    {rigBadge.unmappedBones.length > 0 && (
                      <div style={{ color: "#fca5a5", fontSize: 10 }}>
                        注意：{rigBadge.unmappedBones.length} 个未映射骨骼（{rigBadge.unmappedBones.slice(0, 8).join(", ")}）。相关蒙皮区域可能不会跟随 SL 动作。
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {category === "home" && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, cursor: "pointer" }}>
                <input type="checkbox" checked={skyboxMode} onChange={(e) => setSkyboxMode(e.target.checked)} />
                Skybox 模式（隐藏地面底座，支持室内外自由环视）
              </label>
            )}

            <div
              style={{
                display: "grid",
                gap: 5,
                padding: "6px 8px",
                borderRadius: 6,
                background: "rgba(15,23,42,0.65)",
                border: "1px solid rgba(255,255,255,0.12)",
                fontSize: 11,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#cbd5e1" }}>展台与灯光（同步给访客）</span>
                <button
                  type="button"
                  onClick={() => {
                    setLightIntensity(1);
                    setLightAngle(40);
                    setPedestalScale(1);
                  }}
                  style={{
                    padding: "2px 6px",
                    borderRadius: 4,
                    border: "1px solid rgba(255,255,255,0.16)",
                    background: "#1e293b",
                    color: "#e2e8f0",
                    fontSize: 10,
                    cursor: "pointer",
                  }}
                >
                  重置
                </button>
              </div>
              <label style={{ display: "grid", gridTemplateColumns: "54px 1fr 40px", alignItems: "center", gap: 6, fontSize: 10 }}>
                <span>整体亮度</span>
                <input type="range" min={0.3} max={2.5} step={0.05} value={lightIntensity} onChange={(e) => setLightIntensity(Number(e.target.value))} />
                <span style={{ textAlign: "right", color: "#94a3b8" }}>{lightIntensity.toFixed(2)}</span>
              </label>
              <label style={{ display: "grid", gridTemplateColumns: "54px 1fr 40px", alignItems: "center", gap: 6, fontSize: 10 }}>
                <span>日光方向</span>
                <input type="range" min={0} max={360} step={5} value={lightAngle} onChange={(e) => setLightAngle(Number(e.target.value))} />
                <span style={{ textAlign: "right", color: "#94a3b8" }}>{Math.round(lightAngle)}°</span>
              </label>
              <label style={{ display: "grid", gridTemplateColumns: "54px 1fr 40px", alignItems: "center", gap: 6, fontSize: 10 }}>
                <span>基座大小</span>
                <input type="range" min={0.3} max={3.0} step={0.05} value={pedestalScale} onChange={(e) => setPedestalScale(Number(e.target.value))} />
                <span style={{ textAlign: "right", color: "#94a3b8" }}>{pedestalScale.toFixed(2)}x</span>
              </label>
            </div>

            <button
              type="button"
              disabled={isPublishing}
              onClick={() => void handlePublishItem()}
              style={{ padding: "9px 12px", borderRadius: 8, border: "none", background: meta.accent, color: "#fff", fontSize: 12, fontWeight: 600, cursor: isPublishing ? "wait" : "pointer", opacity: isPublishing ? 0.7 : 1 }}
            >
              {isPublishing ? "正在上传到云端…" : "保存商品并生成展示链接"}
            </button>
          </section>

          {activeShareUrl && (
            <section style={{ display: "grid", gap: 6, padding: 12, borderRadius: 12, background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)" }}>
              <strong style={{ fontSize: 12, color: "#34d399" }}>可贴入 SL Marketplace 的永久链接</strong>
              <textarea
                readOnly
                rows={3}
                value={activeShareUrl}
                style={{ width: "100%", fontSize: 11, background: "#0b1220", color: "#e2e8f0", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: 6 }}
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl(activeShareUrl)}
                style={{ padding: "6px 10px", borderRadius: 6, border: "none", background: "#10b981", color: "#06281e", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                复制链接
              </button>
            </section>
          )}

          {statusMsg && (
            <div style={{ fontSize: 11, color: "#cbd5e1", padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,0.06)", lineHeight: 1.5 }}>
              {statusMsg}
            </div>
          )}

          {items.length > 0 && (
            <section style={{ display: "grid", gap: 6 }}>
              <strong style={{ fontSize: 12 }}>已保存商品（{items.length}）</strong>
              {items.map((item) => {
                const url = buildShowroomShareUrl(item);
                return (
                  <div key={item.id} style={{ display: "grid", gap: 4, padding: 8, borderRadius: 8, background: "rgba(255,255,255,0.04)", fontSize: 11 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <strong style={{ wordBreak: "break-word" }}>{item.title}</strong>
                      <span style={{ color: CATEGORY_META[item.category].accent, whiteSpace: "nowrap" }}>{CATEGORY_META[item.category].label}</span>
                    </div>
                    <span style={{ fontSize: 10, color: url ? "#34d399" : "#fbbf24" }}>
                      {url ? "云端永久链接已就绪" : "仅本机缓存（未上传云端）"}
                    </span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => void handlePreviewItem(item)}
                        style={{ fontSize: 10, padding: "3px 8px", borderRadius: 4, border: "1px solid rgba(255,255,255,0.16)", background: "transparent", color: "#e2e8f0", cursor: "pointer" }}
                      >
                        预览
                      </button>
                      {url && (
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(url)}
                          style={{ fontSize: 10, padding: "3px 8px", borderRadius: 4, border: "none", background: "rgba(255,255,255,0.12)", color: "#fff", cursor: "pointer" }}
                        >
                          复制 URL
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        style={{ fontSize: 10, padding: "3px 8px", borderRadius: 4, border: "1px solid rgba(248,113,113,0.45)", background: "rgba(239,68,68,0.14)", color: "#fca5a5", cursor: "pointer", marginLeft: "auto" }}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </aside>
      )}

      {panelOpen && isBaseBodyPreview && (
        <aside
          style={{
            width: 320,
            maxWidth: "92vw",
            overflowY: "auto",
            background: "rgba(10, 14, 24, 0.96)",
            borderLeft: "1px solid rgba(255,255,255,0.10)",
            padding: 18,
            display: "grid",
            gap: 16,
            alignContent: "start",
          }}
        >
          <div>
            <h1 style={{ fontSize: 18, margin: 0 }}>SL Base Body Showroom</h1>
            <p style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
              官方 Ruth / Roth 身体 + AK Mesh Head，共用 SL Bento 骨架。
            </p>
          </div>

          <section style={{ display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>Rigged 穿戴测试（单件 / 多件）</strong>
            <p style={{ fontSize: 11, color: "#94a3b8", margin: 0, lineHeight: 1.5 }}>
              上传 Rigged 衣服、鞋子或头发 GLB/GLTF/DAE，直接绑定到当前真实 SL Bento 素体并测试动作。
            </p>
            <label style={{ display: "grid", gap: 6, padding: 10, border: "1px dashed rgba(148,163,184,0.45)", borderRadius: 8, color: "#e2e8f0", fontSize: 12, cursor: "pointer" }}>
              <span>{localFileName ? `当前穿戴测试：${localFileName}` : "选择 Rigged 穿戴模型"}</span>
              <input
                aria-label="上传 Rigged 衣服鞋子或头发"
                type="file"
                accept=".glb,.gltf,.dae"
                onChange={(event) => { void handleLocalFile(event.target.files?.[0]); event.currentTarget.value = ""; }}
                style={{ width: "100%", fontSize: 11, color: "#94a3b8" }}
              />
            </label>
            <label style={{ display: "grid", gap: 6, padding: 10, border: "1px dashed rgba(148,163,184,0.45)", borderRadius: 8, color: "#e2e8f0", fontSize: 12, cursor: "pointer" }}>
              <span>一次选择多件衣服、鞋子、头发（推荐 GLB；GLTF 请确保资源内嵌）</span>
              <span style={{ color: "#94a3b8", fontSize: 10 }}>最多 12 件，每件不超过 100 MB。选中文件后会自动解析并绑定；切换男女素体会重新绑定。</span>
              <input type="file" multiple accept=".glb,.gltf" aria-label="批量上传 SL Rigged 穿戴模型" style={{ width: "100%", fontSize: 11, color: "#94a3b8" }} onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; const validation = validateSlWearableBatchFiles(files); if (validation) { setBatchWearableStatus(validation); return; } if (localObjectUrl) URL.revokeObjectURL(localObjectUrl); setLocalObjectUrl(null); setLocalFile(null); setLocalFileName(""); setModelUrlInput(""); setBatchWearableFiles(files); setBatchWearableStatus(files.length ? `正在解析并绑定 ${files.length} 件穿戴模型…` : "已清空批量选择。"); }} />
            </label>
            {batchWearableFiles.length > 0 && <div style={{ display: "grid", gap: 6, fontSize: 11, color: "#cbd5e1" }}>{batchWearableFiles.map((file, index) => <div key={`${file.name}-${index}`} style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{index + 1}. {file.name}</span><button type="button" aria-label={`移除 ${file.name}`} onClick={() => { const next = batchWearableFiles.filter((_, fileIndex) => fileIndex !== index); setBatchWearableFiles(next); setBatchWearableStatus(next.length ? `已移除 ${file.name}，正在重新绑定剩余 ${next.length} 件。` : `已移除 ${file.name}，批量列表为空。`); }} style={{ padding: "3px 6px", borderRadius: 5, border: "1px solid rgba(248,113,113,0.4)", background: "rgba(127,29,29,0.2)", color: "#fecaca", fontSize: 10, cursor: "pointer" }}>移除</button></div>)}<button type="button" onClick={() => { setBatchWearableFiles([]); setBatchWearableStatus("已清除批量穿戴列表。"); }} style={{ padding: "6px 9px", borderRadius: 6, border: "1px solid rgba(248,113,113,0.4)", background: "rgba(127,29,29,0.2)", color: "#fecaca", fontSize: 11, cursor: "pointer" }}>清除批量列表</button></div>}
            {batchWearableStatus && <div role="status" style={{ fontSize: 11, color: "#93c5fd" }}>{batchWearableStatus}</div>}
            {activeModelUrl && (
              <button
                type="button"
                onClick={() => {
                  if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
                  setLocalObjectUrl(null);
                  setLocalFile(null);
                  setLocalFileName("");
                  setTitle("");
                  setStatusMsg("已移除穿戴测试模型。");
                }}
                style={{ padding: "6px 9px", borderRadius: 6, border: "1px solid rgba(248,113,113,0.4)", background: "rgba(127,29,29,0.2)", color: "#fecaca", fontSize: 11, cursor: "pointer" }}
              >
                移除穿戴模型
              </button>
            )}
          </section>

          {rigBadge && (
            <section role="status" style={{ display: "grid", gap: 5, padding: 10, borderRadius: 8, background: "rgba(56,189,248,0.10)", border: "1px solid rgba(56,189,248,0.28)", fontSize: 11, lineHeight: 1.5 }}>
              <strong>穿戴绑定结果：{rigBadge.report.bodySlot === "hair" ? "头发" : rigBadge.report.bodySlot === "feet" ? "鞋子" : rigBadge.report.bodySlot === "head" ? "头部附件" : "服装"}</strong>
              <span>挂接点：{rigBadge.report.attachmentLabel}</span>
              <span style={{ color: rigBadge.unmappedBones.length ? "#fca5a5" : "#93c5fd" }}>
                {rigBadge.mode === "rigged" ? `SL Rigged：${rigBadge.reboundBoneCount}/${rigBadge.totalBoneCount} 骨骼已重绑定` : "刚性附件已挂接"}
              </span>
              {rigBadge.unmappedBones.length > 0 && (
                <span style={{ color: "#fca5a5" }}>
                  {rigBadge.unmappedBones.length} 个未映射骨骼：{rigBadge.unmappedBones.slice(0, 8).join(", ")}
                </span>
              )}
            </section>
          )}

          <section style={{ display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>选择素体</strong>
            <div style={{ display: "flex", gap: 8 }}>
              {([{ id: "female", label: "女性 · 165 cm" }, { id: "male", label: "男性 · 178 cm" }] as const).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setBaseBodyGender(option.id)}
                  style={{
                    flex: 1,
                    padding: "9px 8px",
                    borderRadius: 8,
                    border: baseBodyGender === option.id ? `1px solid ${meta.accent}` : "1px solid rgba(255,255,255,0.16)",
                    background: baseBodyGender === option.id ? meta.accent : "#0f172a",
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
              SL 默认动作
              <select
                value={baseBodyGesture}
                onChange={(e) => setBaseBodyGesture(e.target.value as typeof baseBodyGesture)}
                style={{ width: "100%", padding: "9px 10px", borderRadius: 8, background: "#0f172a", color: "#e2e8f0", border: "1px solid #334155" }}
              >
                <option value="idle">站立（Stand）</option>
                <option value="walk">行走（Walk）</option>
                <option value="run">奔跑（Run）</option>
                <option value="fly">飞行（Fly）</option>
                <option value="jump-charge">起跳准备（Pre-jump）</option>
                <option value="jump">跳跃（Jump）</option>
                <option value="sit">坐姿（Sit）</option>
                <option value="wave">挥手（Hello）</option>
                <option value="bow">鞠躬（Bow）</option>
                <option value="cheer">欢呼（Jump for joy）</option>
                <option value="laugh">短笑（Laugh）</option>
                <option value="dance">舞蹈（Dance）</option>
                <option value="crouch">蹲伏（Crouch）</option>
                <option value="hover">悬停（Hover）</option>
              </select>
            </label>
          </section>

          <section style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 12 }}>日光与亮度</strong>
              <button
                type="button"
                onClick={() => { setLightIntensity(1); setLightAngle(40); }}
                style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.16)", background: "#1e293b", color: "#e2e8f0", fontSize: 11 }}
              >
                重置
              </button>
            </div>
            <label style={{ display: "grid", gridTemplateColumns: "70px 1fr 42px", alignItems: "center", gap: 6, fontSize: 11 }}>
              <span>整体亮度</span>
              <input aria-label="整体亮度" type="range" min={0.3} max={2.5} step={0.05} value={lightIntensity} onChange={(e) => setLightIntensity(Number(e.target.value))} />
              <span style={{ textAlign: "right", color: "#94a3b8" }}>{lightIntensity.toFixed(2)}</span>
            </label>
            <label style={{ display: "grid", gridTemplateColumns: "70px 1fr 42px", alignItems: "center", gap: 6, fontSize: 11 }}>
              <span>日光方向</span>
              <input aria-label="日光方向" type="range" min={0} max={360} step={5} value={lightAngle} onChange={(e) => setLightAngle(Number(e.target.value))} />
              <span style={{ textAlign: "right", color: "#94a3b8" }}>{Math.round(lightAngle)}°</span>
            </label>
          </section>

          {statusMsg && (
            <div style={{ fontSize: 11, color: "#cbd5e1", padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,0.06)", lineHeight: 1.5 }}>
              {statusMsg}
            </div>
          )}
          <a href="/showroom" style={{ color: "#94a3b8", fontSize: 12, textDecoration: "none" }}>← 返回 Showroom</a>
        </aside>
      )}
    </div>
  );
}

export default ShowroomPage;
