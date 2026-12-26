import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type ShowroomCategory = "fashion" | "nature" | "home";

export interface ShowroomItem {
  id: string;
  title: string;
  category: ShowroomCategory;
  avatarName: string;
  modelUrl?: string;
  marketplaceUrl?: string;
  mannequin?: "female" | "male" | "none";
  skyboxMode?: boolean;
  createdAt: number;
}

const STORAGE_AVATAR_KEY = "inrealm.showroom.avatarName";
const STORAGE_ITEMS_KEY = "inrealm.showroom.items";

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

function isValidAvatarName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 63 && /^[A-Za-z0-9._\-\s]+$/.test(trimmed);
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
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

function loadSavedItems(): ShowroomItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ShowroomItem[]) : [];
  } catch {
    return [];
  }
}

function saveItems(items: ShowroomItem[]): void {
  try {
    localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage quota errors in demo/local mode.
  }
}

export function buildShowroomShareUrl(item: ShowroomItem): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://inrealm.cc";
  const params = new URLSearchParams();
  params.set("cat", item.category);
  params.set("title", item.title);
  params.set("avatar", item.avatarName);
  if (item.mannequin && item.category === "fashion") params.set("mannequin", item.mannequin);
  if (item.skyboxMode && item.category === "home") params.set("skybox", "1");
  if (item.modelUrl && isSafeHttpUrl(item.modelUrl)) params.set("model", item.modelUrl);
  if (item.marketplaceUrl && isSafeHttpUrl(item.marketplaceUrl)) params.set("mp", item.marketplaceUrl);
  return `${origin}/showroom?${params.toString()}`;
}

export function ShowroomPage() {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlCat = initialParams.get("cat");
  const isEmbedPreview = initialParams.has("model") || initialParams.has("title");

  const [category, setCategory] = useState<ShowroomCategory>(
    urlCat === "fashion" || urlCat === "nature" || urlCat === "home" ? urlCat : "fashion",
  );
  const [avatarInput, setAvatarInput] = useState<string>(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
  const [registeredAvatar, setRegisteredAvatar] = useState<string>(() => localStorage.getItem(STORAGE_AVATAR_KEY) || "");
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
  const [skyboxMode, setSkyboxMode] = useState<boolean>(initialParams.get("skybox") === "1");
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string>("");
  const [items, setItems] = useState<ShowroomItem[]>(() => loadSavedItems());
  const [activeShareUrl, setActiveShareUrl] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [panelOpen, setPanelOpen] = useState<boolean>(!isEmbedPreview);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const activeModelUrl = localObjectUrl || (isSafeHttpUrl(modelUrlInput) ? modelUrlInput : "");
  const meta = CATEGORY_META[category];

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

    const camera = new THREE.PerspectiveCamera(42, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.05, 500);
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
    controls.minDistance = 0.35;
    controls.maxDistance = skyboxMode ? 120 : 60;

    // Lightweight 3-point studio lighting (zero full-scene overhead).
    const hemi = new THREE.HemisphereLight(meta.lightTint, meta.floorColor, 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(meta.lightTint, 1.85);
    key.position.set(4, 7, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const rim = new THREE.DirectionalLight(new THREE.Color(meta.accent), 0.65);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    // Pedestal floor (hidden when Home Skybox mode is enabled).
    if (!(category === "home" && skyboxMode)) {
      const floorGeo = new THREE.CircleGeometry(category === "home" ? 18 : category === "nature" ? 8 : 3.2, 64);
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

    // Standard mannequin for Fashion preview (clothes / hair / avatar showcase).
    let mannequinGroup: THREE.Group | null = null;
    if (category === "fashion" && mannequin !== "none") {
      mannequinGroup = buildMannequin(mannequin);
      scene.add(mannequinGroup);
    }

    // Placeholder hint object when no GLB URL is attached yet.
    let loadedRoot: THREE.Object3D | null = null;
    let cancelled = false;
    if (activeModelUrl) {
      setLoadState("loading");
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

          if (!(category === "fashion" && mannequin !== "none")) {
            root.position.sub(center);
            root.position.y += size.y * 0.5;
          }
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          loadedRoot = root;
          scene.add(root);

          const maxDim = Math.max(0.5, size.x, size.y, size.z);
          const fitDist = skyboxMode ? maxDim * 0.55 : maxDim * 1.9;
          controls.target.set(0, Math.max(0.4, size.y * 0.45), 0);
          camera.position.set(fitDist * 0.75, Math.max(0.9, size.y * 0.65), fitDist);
          controls.update();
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
        const pedestal = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.9, 0.9),
          new THREE.MeshStandardMaterial({ color: meta.accent, roughness: 0.4, metalness: 0.2, wireframe: true }),
        );
        pedestal.position.y = 0.65;
        loadedRoot = pedestal;
        scene.add(pedestal);
      }
    }

    const onResize = () => {
      if (!host) return;
      camera.aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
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
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      if (mannequinGroup) scene.remove(mannequinGroup);
      if (loadedRoot) scene.remove(loadedRoot);
    };
  }, [activeModelUrl, category, mannequin, skyboxMode, meta.accent, meta.bgTop, meta.floorColor, meta.lightTint]);

  const handleRegisterAvatar = () => {
    const trimmed = avatarInput.trim();
    if (!isValidAvatarName(trimmed)) {
      setStatusMsg("请输入有效的 SL Avatar 名字（2–63 位字母、数字、空格或 . - _）。");
      return;
    }
    localStorage.setItem(STORAGE_AVATAR_KEY, trimmed);
    setRegisteredAvatar(trimmed);
    setStatusMsg(`已使用 Avatar「${trimmed}」登录 SL Showroom。`);
  };

  const handleLocalFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setStatusMsg("请选择 .glb 或 .gltf 格式的 3D 模型文件。");
      return;
    }
    if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    const nextUrl = URL.createObjectURL(file);
    setLocalObjectUrl(nextUrl);
    setLocalFileName(file.name);
    if (!title.trim()) setTitle(file.name.replace(/\.(glb|gltf)$/i, ""));
    setStatusMsg(`本地预览已加载：${file.name}（生成公网 Marketplace 链接前请填入已托管的 HTTPS GLB URL）。`);
  };

  const handlePublishItem = () => {
    const avatar = registeredAvatar.trim();
    if (!avatar) {
      setStatusMsg("请先用你的 SL Avatar 名字注册/登录。");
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
    const item: ShowroomItem = {
      id: `sr_${Date.now().toString(36)}`,
      title: cleanTitle,
      category,
      avatarName: avatar,
      modelUrl: remoteUrl || undefined,
      marketplaceUrl: isSafeHttpUrl(marketplaceUrlInput.trim()) ? marketplaceUrlInput.trim() : undefined,
      mannequin: category === "fashion" ? mannequin : "none",
      skyboxMode: category === "home" ? skyboxMode : false,
      createdAt: Date.now(),
    };
    const nextItems = [item, ...items];
    setItems(nextItems);
    saveItems(nextItems);
    const url = buildShowroomShareUrl(item);
    setActiveShareUrl(url);
    setStatusMsg("已生成 SL Showroom 链接，复制后直接贴到 SL Marketplace 商品描述即可。");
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
  const displayAvatar = initialParams.get("avatar") || registeredAvatar;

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

        {/* Minimal Floating Header */}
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
            <span style={{ opacity: 0.35 }}>|</span>
            <strong style={{ fontSize: 14 }}>{displayTitle}</strong>
            {displayAvatar && (
              <span style={{ fontSize: 12, color: meta.accent }}>by {displayAvatar}</span>
            )}
            {loadState === "loading" && <span style={{ fontSize: 11, color: "#fbbf24" }}>加载中…</span>}
          </div>

          <div style={{ pointerEvents: "auto", display: "flex", gap: 8 }}>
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

        {/* Bottom Category Quick Switch */}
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
            width: 340,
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
              轻量 3D 商品展示（不加载完整场景）· 生成链接直贴 SL Marketplace
            </p>
          </div>

          {/* 1. Avatar Registration */}
          <section style={{ display: "grid", gap: 6, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
            <strong style={{ fontSize: 12 }}>1. 使用 SL Avatar 名字注册</strong>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={avatarInput}
                onChange={(e) => setAvatarInput(e.target.value)}
                placeholder="例如: fashiona 或 Anna Resident"
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "#0f172a",
                  color: "#f8fafc",
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={handleRegisterAvatar}
                style={{
                  padding: "7px 12px",
                  borderRadius: 8,
                  border: "none",
                  background: meta.accent,
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {registeredAvatar ? "切换" : "注册"}
              </button>
            </div>
            {registeredAvatar && (
              <span style={{ fontSize: 11, color: "#34d399" }}>当前创作者：{registeredAvatar}</span>
            )}
          </section>

          {/* 2. Upload & Configure Item */}
          <section style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
            <strong style={{ fontSize: 12 }}>2. 上传商品并选择展示模式</strong>
            <span style={{ fontSize: 11, color: "#94a3b8" }}>{meta.subtitle}</span>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="商品名称（例如：Summer Silk Dress）"
              style={{
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "#0f172a",
                color: "#f8fafc",
                fontSize: 12,
              }}
            />

            <label style={{ fontSize: 11, color: "#cbd5e1", display: "grid", gap: 4 }}>
              本地预览 `.glb` 模型
              <input
                type="file"
                accept=".glb,.gltf"
                onChange={(e) => handleLocalFile(e.target.files?.[0])}
                style={{ fontSize: 11 }}
              />
              {localFileName && <span style={{ color: "#38bdf8" }}>已选：{localFileName}</span>}
            </label>

            <input
              value={modelUrlInput}
              onChange={(e) => setModelUrlInput(e.target.value)}
              placeholder="公网 GLB URL（https://.../item.glb，用于生成分享链接）"
              style={{
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "#0f172a",
                color: "#f8fafc",
                fontSize: 12,
              }}
            />

            <input
              value={marketplaceUrlInput}
              onChange={(e) => setMarketplaceUrlInput(e.target.value)}
              placeholder="SL Marketplace 商品链接（可选）"
              style={{
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "#0f172a",
                color: "#f8fafc",
                fontSize: 12,
              }}
            />

            {category === "fashion" && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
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
            )}

            {category === "home" && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, cursor: "pointer" }}>
                <input type="checkbox" checked={skyboxMode} onChange={(e) => setSkyboxMode(e.target.checked)} />
                Skybox 模式（隐藏地面底座，支持室内外自由环视）
              </label>
            )}

            <button
              type="button"
              onClick={handlePublishItem}
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: meta.accent,
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              生成 SL Marketplace 展示链接
            </button>
          </section>

          {activeShareUrl && (
            <section style={{ display: "grid", gap: 6, padding: 12, borderRadius: 12, background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)" }}>
              <strong style={{ fontSize: 12, color: "#34d399" }}>可贴入 SL Marketplace 的链接</strong>
              <textarea
                readOnly
                rows={3}
                value={activeShareUrl}
                style={{
                  width: "100%",
                  fontSize: 11,
                  background: "#0b1220",
                  color: "#e2e8f0",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 8,
                  padding: 6,
                }}
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl(activeShareUrl)}
                style={{
                  padding: "6px 10px",
                  borderRadius: 6,
                  border: "none",
                  background: "#10b981",
                  color: "#06281e",
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                复制链接
              </button>
            </section>
          )}

          {statusMsg && (
            <div style={{ fontSize: 11, color: "#cbd5e1", padding: "8px 10px", borderRadius: 8, background: "rgba(255,255,255,0.06)" }}>
              {statusMsg}
            </div>
          )}

          {items.length > 0 && (
            <section style={{ display: "grid", gap: 6 }}>
              <strong style={{ fontSize: 12 }}>我的展示商品（{items.length}）</strong>
              {items.slice(0, 8).map((item) => {
                const url = buildShowroomShareUrl(item);
                return (
                  <div
                    key={item.id}
                    style={{
                      display: "grid",
                      gap: 4,
                      padding: 8,
                      borderRadius: 8,
                      background: "rgba(255,255,255,0.04)",
                      fontSize: 11,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <strong>{item.title}</strong>
                      <span style={{ color: CATEGORY_META[item.category].accent }}>{CATEGORY_META[item.category].label}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setCategory(item.category);
                          setTitle(item.title);
                          setModelUrlInput(item.modelUrl || "");
                          setMarketplaceUrlInput(item.marketplaceUrl || "");
                          if (item.mannequin) setMannequin(item.mannequin);
                          setSkyboxMode(Boolean(item.skyboxMode));
                          setActiveShareUrl(url);
                        }}
                        style={{ fontSize: 10, padding: "3px 8px", borderRadius: 4, border: "1px solid rgba(255,255,255,0.16)", background: "transparent", color: "#e2e8f0", cursor: "pointer" }}
                      >
                        预览
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(url)}
                        style={{ fontSize: 10, padding: "3px 8px", borderRadius: 4, border: "none", background: "rgba(255,255,255,0.12)", color: "#fff", cursor: "pointer" }}
                      >
                        复制 URL
                      </button>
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
