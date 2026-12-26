import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  attachWearableToSlAvatar,
  inspectWearableObject3D,
  type RiggedWearableReport,
} from "../viewer/avatar/riggedWearableImport";
import {
  type AuthSessionUser,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
} from "../services/worldApi";

export type ShowroomCategory = "fashion" | "nature" | "home";
export type FashionSlot = "outfit" | "hair" | "avatar";

export interface ShowroomItem {
  id: string;
  title: string;
  category: ShowroomCategory;
  avatarName: string;
  inrealmUsername: string;
  modelUrl?: string;
  localBlobKey?: string;
  localFileName?: string;
  marketplaceUrl?: string;
  mannequin?: "female" | "male" | "none";
  fashionSlot?: FashionSlot;
  skyboxMode?: boolean;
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

export function loadSavedItems(): ShowroomItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ShowroomItem[]) : [];
  } catch {
    return [];
  }
}

export function saveItems(items: ShowroomItem[]): void {
  try {
    localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items.slice(0, 100)));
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
  params.set("model", item.modelUrl);
  if (item.marketplaceUrl && isSafeHttpUrl(item.marketplaceUrl)) params.set("mp", item.marketplaceUrl);
  return `${origin}/showroom?${params.toString()}`;
}

export function ShowroomPage() {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlCat = initialParams.get("cat");
  const isEmbedPreview = initialParams.has("model");

  const [category, setCategory] = useState<ShowroomCategory>(
    urlCat === "fashion" || urlCat === "nature" || urlCat === "home" ? urlCat : "fashion",
  );

  // Real auth state (SL Avatar name + InRealm username + email verification + password)
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [slAvatarName, setSlAvatarName] = useState<string>(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
  const [sameAsSlAvatar, setSameAsSlAvatar] = useState<boolean>(true);
  const [inrealmUsername, setInrealmUsername] = useState<string>(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [authBusy, setAuthBusy] = useState<boolean>(false);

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
  const [items, setItems] = useState<ShowroomItem[]>(() => loadSavedItems());
  const [activeShareUrl, setActiveShareUrl] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [rigBadge, setRigBadge] = useState<{
    report: RiggedWearableReport;
    mode: "rigged" | "attached";
    reboundBoneCount: number;
    totalBoneCount: number;
  } | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [panelOpen, setPanelOpen] = useState<boolean>(!isEmbedPreview);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const frameFnRef = useRef<(() => void) | null>(null);
  const activeModelUrl = localObjectUrl || (isSafeHttpUrl(modelUrlInput) ? modelUrlInput : "");
  const meta = CATEGORY_META[category];

  useEffect(() => {
    void fetchCurrentUser()
      .then((user) => {
        setSessionUser(user);
        if (!slAvatarName && user.displayName) {
          setSlAvatarName(user.displayName);
          if (sameAsSlAvatar) setInrealmUsername(user.displayName);
        }
      })
      .catch(() => {
        setSessionUser(null);
      });
  }, []);

  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [localObjectUrl]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(meta.bgTop);

    const camera = new THREE.PerspectiveCamera(40, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.05, 500);
    camera.position.set(2.4, category === "home" ? 3.2 : 1.7, category === "home" ? 5.6 : 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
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

    const hemi = new THREE.HemisphereLight(meta.lightTint, meta.floorColor, 0.95);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(meta.lightTint, 1.85);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const rim = new THREE.DirectionalLight(new THREE.Color(meta.accent), 0.65);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    if (!(category === "home" && skyboxMode)) {
      const floorGeo = new THREE.CircleGeometry(category === "home" ? 24 : category === "nature" ? 10 : 3.2, 64);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        color: meta.floorColor,
        roughness: 0.85,
        metalness: 0.08,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.receiveShadow = true;
      scene.add(floor);
    }

    const showcaseGroup = new THREE.Group();
    scene.add(showcaseGroup);

    const mannequinObj =
      category === "fashion" && mannequin !== "none" ? buildMannequin(mannequin) : null;
    if (mannequinObj) {
      showcaseGroup.add(mannequinObj);
    }

    let cancelled = false;
    frameFnRef.current = () => {
      if (showcaseGroup.children.length > 0) {
        fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
      }
    };

    if (activeModelUrl) {
      setLoadState("loading");
      setRigBadge(null);
      const loader = new GLTFLoader();
      loader.load(
        activeModelUrl,
        (gltf) => {
          if (cancelled) return;
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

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
              });
            } else if (report.isRigged && autoSlot !== "avatar") {
              const attached = attachWearableToSlAvatar(root, mannequinObj, report);
              // Keep model centered above floor if source bind space wasn't normalized
              root.updateMatrixWorld(true);
              setRigBadge({
                report,
                mode: attached.mode,
                reboundBoneCount: attached.reboundBoneCount,
                totalBoneCount: attached.totalBoneCount,
              });
            } else {
              fitFashionItemToMannequin(root, autoSlot, title || localFileName);
              showcaseGroup.add(root);
              setRigBadge({
                report,
                mode: report.isRigged ? "rigged" : "attached",
                reboundBoneCount: report.mappedWeightedBoneCount,
                totalBoneCount: report.weightedBoneCount,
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
          // Automatically zoom & frame the whole object (panorama fit)
          fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
          setLoadState("ready");
        },
        undefined,
        () => {
          if (cancelled) return;
          setLoadState("error");
          setStatusMsg("模型加载失败，请确认 GLB 链接允许跨域访问（CORS）且为有效 .glb 文件。");
        },
      );
    } else {
      setLoadState("idle");
      if (category !== "fashion" || mannequin === "none") {
        const placeholder = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.9, 0.9),
          new THREE.MeshStandardMaterial({ color: meta.accent, roughness: 0.4, metalness: 0.2, wireframe: true }),
        );
        placeholder.position.y = 0.65;
        showcaseGroup.add(placeholder);
      }
      fitCameraToObject(camera, controls, showcaseGroup, skyboxMode);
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
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelled = true;
      frameFnRef.current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      scene.remove(showcaseGroup);
    };
  }, [activeModelUrl, category, mannequin, fashionSlot, skyboxMode, meta.accent, meta.bgTop, meta.floorColor, meta.lightTint]);

  const effectiveInRealmName = sameAsSlAvatar ? slAvatarName.trim() : inrealmUsername.trim();

  const handleRegister = async () => {
    const cleanSl = slAvatarName.trim();
    const cleanUser = effectiveInRealmName;
    if (!isValidAvatarName(cleanSl)) {
      setStatusMsg("请输入有效的 SL Avatar 名（2–63 位字母、数字、空格或 . - _）。");
      return;
    }
    if (!isValidAvatarName(cleanUser)) {
      setStatusMsg("请输入有效的 InRealm 用户名（或勾选与 SL Avatar 同名）。");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatusMsg("请输入有效的邮箱地址（用于接收验证邮件）。");
      return;
    }
    if (password.length < 8) {
      setStatusMsg("密码至少需要 8 位。");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await registerAccount({
        email: email.trim(),
        password,
        displayName: cleanUser,
      });
      localStorage.setItem(STORAGE_AVATAR_KEY, cleanSl);
      setStatusMsg(res.message || "验证邮件已发送，请到邮箱点击验证链接后再登录。");
      setAuthMode("login");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "注册失败，请稍后重试。");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setStatusMsg("请输入邮箱和密码登录。");
      return;
    }
    setAuthBusy(true);
    try {
      const user = await loginAccount(email.trim(), password);
      setSessionUser(user);
      const nextSl = slAvatarName.trim() || user.displayName || "";
      if (nextSl) {
        setSlAvatarName(nextSl);
        localStorage.setItem(STORAGE_AVATAR_KEY, nextSl);
      }
      setStatusMsg(`登录成功：${user.displayName || user.email}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "登录失败，请确认已完成邮箱验证且密码正确。");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await logoutAccount().catch(() => {});
    setSessionUser(null);
    setStatusMsg("已退出登录。");
  };

  const handleLocalFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setStatusMsg("请选择 .glb 或 .gltf 格式的 3D 模型文件。");
      return;
    }
    if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    const nextUrl = URL.createObjectURL(file);
    setLocalFile(file);
    setLocalObjectUrl(nextUrl);
    setLocalFileName(file.name);
    if (!title.trim()) setTitle(file.name.replace(/\.(glb|gltf)$/i, ""));
    setStatusMsg(`已加载本地模型：${file.name}（已自动缩放到全景）。点击「保存商品」会持久化到本机 IndexedDB。`);
  };

  const handlePreviewItem = useCallback(async (item: ShowroomItem) => {
    setCategory(item.category);
    setTitle(item.title);
    setModelUrlInput(item.modelUrl || "");
    setMarketplaceUrlInput(item.marketplaceUrl || "");
    if (item.mannequin) setMannequin(item.mannequin);
    setSkyboxMode(Boolean(item.skyboxMode));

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
    const avatar = (slAvatarName.trim() || sessionUser?.displayName || "").trim();
    if (!avatar) {
      setStatusMsg("请先填写 SL Avatar 名并完成注册/登录。");
      return;
    }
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
    if (localFile) {
      localBlobKey = itemId;
      try {
        await saveLocalModelBlob(localBlobKey, localFile);
      } catch {
        setStatusMsg("保存本地模型失败（浏览器存储空间不足），请改填公网 HTTPS GLB URL。");
        return;
      }
    }

    const item: ShowroomItem = {
      id: itemId,
      title: cleanTitle,
      category,
      avatarName: avatar,
      inrealmUsername: effectiveInRealmName || avatar,
      modelUrl: remoteUrl || undefined,
      localBlobKey,
      localFileName: localFile?.name,
      marketplaceUrl: isSafeHttpUrl(marketplaceUrlInput.trim()) ? marketplaceUrlInput.trim() : undefined,
      mannequin: category === "fashion" ? mannequin : "none",
      fashionSlot: category === "fashion" ? fashionSlot : undefined,
      skyboxMode: category === "home" ? skyboxMode : false,
      createdAt: Date.now(),
    };

    const nextItems = [item, ...items];
    setItems(nextItems);
    saveItems(nextItems);
    localStorage.setItem(STORAGE_AVATAR_KEY, avatar);

    const url = buildShowroomShareUrl(item);
    setActiveShareUrl(url);
    if (url) {
      setStatusMsg("已永久保存并生成 SL Showroom 链接，复制后直接贴到 SL Marketplace 即可。");
    } else {
      setStatusMsg("已持久化保存到本机 IndexedDB（刷新不丢）！注意：未填公网 HTTPS GLB URL 时无法生成给他人访问的 Marketplace 链接，请补充公网 URL 或等 upload.inrealm.cc R2 上传上线。");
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

  const displayTitle = title.trim() || initialParams.get("title") || `${meta.label} Showcase`;
  const displayAvatar = initialParams.get("avatar") || slAvatarName || sessionUser?.displayName || "";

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
      {/* Pure 3D Showroom Viewport */}
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <div ref={canvasHostRef} style={{ position: "absolute", inset: 0 }} />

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
            <a href="/" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 12 }}>
              ← Imago
            </a>
            <a href="/showroom/creator" style={{ color: "#94a3b8", textDecoration: "none", fontSize: 12 }}>
              创作者上传
            </a>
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
              {panelOpen ? "隐藏面板" : "上传 / 切换专区"}
            </button>
          </div>
        </div>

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
      </div>

      {/* Right Creator Sidebar */}
      {panelOpen && (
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

          {/* 1. Account Registration / Login with Email Verification */}
          <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 12 }}>1. 创作者账号</strong>
              {!sessionUser && (
                <div style={{ display: "flex", gap: 6, fontSize: 11 }}>
                  <button type="button" onClick={() => setAuthMode("register")} style={{ background: "none", border: "none", cursor: "pointer", color: authMode === "register" ? meta.accent : "#94a3b8", fontWeight: authMode === "register" ? 700 : 400 }}>注册</button>
                  <button type="button" onClick={() => setAuthMode("login")} style={{ background: "none", border: "none", cursor: "pointer", color: authMode === "login" ? meta.accent : "#94a3b8", fontWeight: authMode === "login" ? 700 : 400 }}>登录</button>
                </div>
              )}
            </div>

            {sessionUser ? (
              <div style={{ display: "grid", gap: 6, fontSize: 12 }}>
                <span style={{ color: "#34d399" }}>已登录：{sessionUser.displayName}（{sessionUser.email}）</span>
                <input
                  value={slAvatarName}
                  onChange={(e) => {
                    setSlAvatarName(e.target.value);
                    localStorage.setItem(STORAGE_AVATAR_KEY, e.target.value);
                  }}
                  placeholder="SL Avatar 名字"
                  style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
                />
                <button type="button" onClick={() => void handleLogout()} style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.18)", background: "transparent", color: "#cbd5e1", fontSize: 11, cursor: "pointer" }}>
                  退出登录
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 6 }}>
                <input
                  value={slAvatarName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSlAvatarName(v);
                    if (sameAsSlAvatar) setInrealmUsername(v);
                  }}
                  placeholder="SL Avatar 名字（必填，如 fashiona）"
                  style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
                />
                {authMode === "register" && (
                  <>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#cbd5e1", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={sameAsSlAvatar}
                        onChange={(e) => {
                          setSameAsSlAvatar(e.target.checked);
                          if (e.target.checked) setInrealmUsername(slAvatarName);
                        }}
                      />
                      InRealm 用户名与 SL Avatar 同名
                    </label>
                    <input
                      value={sameAsSlAvatar ? slAvatarName : inrealmUsername}
                      disabled={sameAsSlAvatar}
                      onChange={(e) => setInrealmUsername(e.target.value)}
                      placeholder="InRealm 用户名"
                      style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: sameAsSlAvatar ? "#1e293b" : "#0f172a", color: sameAsSlAvatar ? "#94a3b8" : "#f8fafc", fontSize: 12 }}
                    />
                  </>
                )}
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="邮箱（用于邮箱验证）"
                  style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === "register" ? "创建密码（至少 8 位）" : "密码"}
                  style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
                />
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void (authMode === "register" ? handleRegister() : handleLogin())}
                  style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: meta.accent, color: "#fff", fontSize: 12, fontWeight: 600, cursor: authBusy ? "wait" : "pointer" }}
                >
                  {authBusy ? "处理中…" : authMode === "register" ? "注册并发送验证邮件" : "登录"}
                </button>
              </div>
            )}
          </section>

          {/* 2. Upload & Configure Item */}
          <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
            <strong style={{ fontSize: 12 }}>2. 上传商品（自动缩放到全景）</strong>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>{meta.subtitle}</span>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="商品名称（例如：Summer Silk Dress）"
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
            />

            <label style={{ fontSize: 11, color: "#cbd5e1", display: "grid", gap: 4 }}>
              导入 `.glb` 模型（保存后写入本机 IndexedDB 持久化）
              <input type="file" accept=".glb,.gltf" onChange={(e) => handleLocalFile(e.target.files?.[0])} style={{ fontSize: 11 }} />
              {localFileName && <span style={{ color: "#38bdf8" }}>已选：{localFileName}</span>}
            </label>

            <input
              value={modelUrlInput}
              onChange={(e) => setModelUrlInput(e.target.value)}
              placeholder="公网 HTTPS GLB URL（用于生成 Marketplace 永久链接）"
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
            />

            <input
              value={marketplaceUrlInput}
              onChange={(e) => setMarketplaceUrlInput(e.target.value)}
              placeholder="SL Marketplace 商品链接（可选）"
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "#0f172a", color: "#f8fafc", fontSize: 12 }}
            />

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
                    <div style={{ color: "#93c5fd" }}>
                      {rigBadge.mode === "rigged"
                        ? `Rigged 蒙皮绑定（${rigBadge.report.rigProfile} · ${rigBadge.reboundBoneCount}/${rigBadge.totalBoneCount} 骨骼）`
                        : "刚性附件已挂载到对应 SL 骨骼"}
                    </div>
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

            <button
              type="button"
              onClick={() => void handlePublishItem()}
              style={{ padding: "9px 12px", borderRadius: 8, border: "none", background: meta.accent, color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
            >
              保存商品并生成展示链接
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
              {items.slice(0, 12).map((item) => {
                const url = buildShowroomShareUrl(item);
                return (
                  <div key={item.id} style={{ display: "grid", gap: 4, padding: 8, borderRadius: 8, background: "rgba(255,255,255,0.04)", fontSize: 11 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <strong>{item.title}</strong>
                      <span style={{ color: CATEGORY_META[item.category].accent }}>{CATEGORY_META[item.category].label}</span>
                    </div>
                    <span style={{ fontSize: 10, color: url ? "#34d399" : "#fbbf24" }}>
                      {url ? "永久公网链接已就绪" : "仅本机 IndexedDB 缓存（缺公网 GLB URL）"}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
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
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </aside>
      )}
    </div>
  );
}

export default ShowroomPage;
