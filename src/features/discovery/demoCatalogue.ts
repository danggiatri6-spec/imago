import { DEFAULT_PERFORMANCE_BUDGET, type WorldDetail, type WorldSceneManifest } from "../../types";

function makeWorldThumb(
  bgTop: string,
  bgBottom: string,
  accent: string,
  secondary: string,
  motif: "beacon" | "spire" | "gallery" | "anna-island",
): string {
  const landmark =
    motif === "anna-island"
      ? `<ellipse cx="320" cy="285" rx="250" ry="62" fill="#0ea5e9" fill-opacity="0.28"/>
         <ellipse cx="320" cy="272" rx="205" ry="44" fill="#d6c28f" fill-opacity="0.92"/>
         <path d="M138 266 Q205 186 285 206 Q345 148 418 196 Q475 215 504 268 Q320 296 138 266 Z" fill="#2f6f44"/>
         <path d="M180 256 Q255 198 332 214 Q405 178 468 254 Q320 278 180 256 Z" fill="#4d9b58" fill-opacity="0.88"/>
         <circle cx="496" cy="96" r="34" fill="#fde68a" fill-opacity="0.9"/>
         <circle cx="496" cy="96" r="62" fill="#fde68a" fill-opacity="0.2"/>
         <rect x="304" y="198" width="24" height="32" rx="3" fill="#f8fafc" fill-opacity="0.9"/>
         <polygon points="298,200 316,184 334,200" fill="#38bdf8"/>
         <text x="28" y="44" fill="#e2f7c5" font-family="monospace" font-size="16" font-weight="bold">512×512m · ANNA ISLAND</text>`
      : motif === "beacon"
        ? `<ellipse cx="320" cy="255" rx="210" ry="38" fill="${secondary}" fill-opacity="0.24"/>
           <path d="M90 270 Q210 215 330 236 T555 270 Z" fill="#234f38" fill-opacity="0.88"/>
           <rect x="296" y="128" width="48" height="122" rx="6" fill="${accent}" fill-opacity="0.95"/>
           <ellipse cx="320" cy="148" rx="92" ry="26" fill="none" stroke="#e2f7c5" stroke-width="5" transform="rotate(-14 320 148)"/>
           <circle cx="170" cy="204" r="24" fill="#6ee7b7" fill-opacity="0.88"/>
           <rect x="448" y="182" width="38" height="62" rx="10" fill="#94a3b8" fill-opacity="0.85"/>`
        : motif === "spire"
          ? `<ellipse cx="320" cy="260" rx="220" ry="40" fill="${secondary}" fill-opacity="0.22"/>
             <path d="M110 274 Q240 225 350 245 T535 274 Z" fill="#283845" fill-opacity="0.9"/>
             <rect x="298" y="102" width="44" height="150" rx="18" fill="${accent}" fill-opacity="0.95"/>
             <ellipse cx="320" cy="108" rx="105" ry="22" fill="none" stroke="#b8f36b" stroke-width="5"/>
             <circle cx="185" cy="180" r="14" fill="#fef08a" fill-opacity="0.85"/>
             <circle cx="465" cy="168" r="18" fill="#b8f36b" fill-opacity="0.8"/>`
          : `<ellipse cx="320" cy="258" rx="220" ry="36" fill="${secondary}" fill-opacity="0.24"/>
             <rect x="215" y="114" width="210" height="120" rx="12" fill="#2e1065" stroke="${accent}" stroke-width="5"/>
             <rect x="235" y="132" width="170" height="84" rx="6" fill="url(#g)"/>
             <circle cx="468" cy="202" r="26" fill="#b8f36b" fill-opacity="0.9"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${bgTop}"/>
        <stop offset="68%" stop-color="${bgBottom}"/>
        <stop offset="100%" stop-color="#bae6fd"/>
      </linearGradient>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${accent}"/>
        <stop offset="100%" stop-color="${secondary}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="400" fill="url(#sky)"/>
    <ellipse cx="145" cy="88" rx="88" ry="18" fill="#ffffff" fill-opacity="0.45"/>
    <ellipse cx="420" cy="72" rx="115" ry="20" fill="#ffffff" fill-opacity="0.38"/>
    <path d="M0 262 Q160 246 320 262 T640 262 L640 400 L0 400 Z" fill="#0284c7" fill-opacity="0.72"/>
    <path d="M0 292 Q190 276 360 294 T640 290 L640 400 L0 400 Z" fill="#38bdf8" fill-opacity="0.52"/>
    <g stroke="#ffffff" stroke-opacity="0.14" stroke-width="1">
      <line x1="0" y1="316" x2="640" y2="316"/>
      <line x1="0" y1="350" x2="640" y2="350"/>
      <line x1="160" y1="265" x2="55" y2="400"/>
      <line x1="320" y1="265" x2="320" y2="400"/>
      <line x1="480" y1="265" x2="585" y2="400"/>
    </g>
    ${landmark}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_DEMO_SCENE: WorldSceneManifest = {
  skyColor: "#101614",
  fogColor: "#101614",
  ambientIntensity: 0.72,
  spawnPoint: { x: 0, y: 1.7, z: 8.5 },
  cameraTarget: { x: 0, y: 1.4, z: 0 },
  bounds: { minX: -46, maxX: 46, minZ: -46, maxZ: 46, floorY: 1.7 },
  water: {
    enabled: true,
    mode: "ocean",
    levelY: -0.22,
    size: 140,
    deepColor: "#031a30",
    shallowColor: "#0b6b7a",
    foamColor: "#f0fbff",
    waveHeight: 0.42,
    waveSpeed: 1.05,
    flowDirection: { x: 0.8, z: 0.6 },
    flowSpeed: 0.45,
    opacity: 0.96,
    fresnelPower: 3.8,
    planarReflection: true,
    rainIntensity: 0,
  },
  primitives: [
    {
      id: "plaza-monolith",
      type: "box",
      position: { x: 0, y: 1.5, z: 0 },
      scale: { x: 1.5, y: 3, z: 1.5 },
      color: "#b8f36b",
      metalness: 0.55,
      roughness: 0.22,
      emissive: "#243b12",
      label: "WORLD Beacon",
      interactionPrompt: "Press E or click to inspect WORLD Beacon",
      interactionRadius: 4.5,
    },
    {
      id: "orbital-ring",
      type: "torus",
      position: { x: 0, y: 2.3, z: 0 },
      rotation: { x: 1.15, y: 0.2, z: 0 },
      scale: { x: 2.3, y: 2.3, z: 2.3 },
      color: "#e2f7c5",
      metalness: 0.75,
      roughness: 0.16,
      emissive: "#1c2b14",
      label: "Orbital Ring",
    },
    {
      id: "portal-west",
      type: "sphere",
      position: { x: -4.2, y: 1.2, z: -1.6 },
      scale: { x: 1.1, y: 1.1, z: 1.1 },
      color: "#6ee7b7",
      metalness: 0.4,
      roughness: 0.25,
      label: "Creator Portal",
      interactionPrompt: "Press E or click to ping Creator Portal",
      interactionRadius: 4,
    },
    {
      id: "gallery-plinth",
      type: "cylinder",
      position: { x: 4.2, y: 0.85, z: -1.4 },
      scale: { x: 1.25, y: 1.7, z: 1.25 },
      color: "#94a3b8",
      metalness: 0.6,
      roughness: 0.3,
      label: "Exhibition Plinth",
      interactionPrompt: "Press E or click to view Exhibition Plinth metadata",
      interactionRadius: 4,
    },
  ],
};

export const DEMO_WORLDS: WorldDetail[] = [
  {
    id: "demo-alpine-valley",
    creatorId: "demo-inrealm-alpine",
    title: "雪山河谷 · Alpine River Valley",
    thumbnailUrl: makeWorldThumb("#1e60a8", "#bae6fd", "#2f6f44", "#38bdf8", "anna-island"),
    category: "Discovery",
    status: "published",
    visibility: "public",
    description: "雪山主峰、蜿蜒河谷与 80×80m 河畔草甸，支持 Avatar 直接进入漫游与建造。",
    tags: ["alpine", "river", "snow", "nature", "雪山河谷"],
    updatedAt: "2026-12-28T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-inrealm-alpine",
      handle: "inrealmnature",
      displayName: "InRealm Nature",
      bio: "Procedural alpine mountains, river valley, and TreeGen forests.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      skyColor: "#9ec5e6",
      fogColor: "#b8def7",
      spawnPoint: { x: 0, y: 1.7, z: 0 },
      cameraTarget: { x: 12, y: 3.5, z: -8 },
      bounds: { minX: -254, maxX: 254, minZ: -254, maxZ: 254, floorY: 0.0 },
      primitives: [],
      water: {
        ...DEFAULT_DEMO_SCENE.water!,
        enabled: false,
        levelY: -3.2,
        size: 960,
      },
    },
  },
  {
    id: "demo-sandbox-1024",
    creatorId: "demo-sandbox-creator",
    title: "Sandbox · 1024×1024㎡ 自由沙盒",
    thumbnailUrl: makeWorldThumb("#bae6fd", "#d1fae5", "#10b981", "#0ea5e9", "beacon"),
    category: "Island",
    status: "published",
    visibility: "public",
    description: "1024×1024 平方米超大创造者沙盒，支持多格式 3D 模型导入与个人物品贴图 GLB 打包。",
    tags: ["sandbox", "1024x1024", "creator", "glb", "沙盒"],
    updatedAt: "2026-12-12T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-sandbox-creator",
      handle: "sandboxcreator",
      displayName: "Sandbox Creator",
      bio: "1024×1024㎡ creator sandbox world.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      spawnPoint: { x: 0, y: 1.7, z: 16 },
    },
  },
  {
    id: "demo-anna-island",
    creatorId: "demo-anna-estates",
    title: "Anna · 512×512㎡ 独立地块",
    thumbnailUrl: makeWorldThumb("#7dd3fc", "#e0f2fe", "#0284c7", "#34d399", "anna-island"),
    category: "Island",
    status: "published",
    visibility: "public",
    description: "512×512㎡ 独立海岛地块，四周环绕外围海水，支持自由地形雕刻、GLB 导入与海岸探索。",
    tags: ["anna", "512x512", "island", "ocean", "独立地块"],
    updatedAt: "2026-12-12T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-anna-estates",
      handle: "annaestates",
      displayName: "Anna Estates",
      bio: "512×512㎡ independent island parcel with surrounding sea.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      spawnPoint: { x: 0, y: 1.7, z: 12 },
      bounds: { minX: -254, maxX: 254, minZ: -254, maxZ: 254, floorY: 1.7 },
      water: {
        ...DEFAULT_DEMO_SCENE.water!,
        size: 960,
      },
    },
  },
  {
    id: "demo-creator-plaza",
    creatorId: "demo-studio-north",
    title: "Creator Plaza",
    thumbnailUrl: makeWorldThumb("#ccfbf1", "#e0f2fe", "#0f766e", "#22c55e", "beacon"),
    category: "Community",
    status: "draft",
    visibility: "public",
    description: "A shared meeting place for the WORLD community. (Local demo preview scene)",
    tags: ["community", "plaza", "demo"],
    updatedAt: "2026-12-10T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-studio-north",
      handle: "studionorth",
      displayName: "Studio North",
      bio: "Spatial design studio.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: DEFAULT_DEMO_SCENE,
  },
  {
    id: "demo-digital-atelier",
    creatorId: "demo-forma-lab",
    title: "Digital Atelier",
    thumbnailUrl: makeWorldThumb("#fef3c7", "#e0f2fe", "#f59e0b", "#0ea5e9", "spire"),
    category: "Showcase",
    status: "draft",
    visibility: "public",
    description: "A studio for original digital experiences and sculptural lighting studies.",
    tags: ["showcase", "lighting", "demo"],
    updatedAt: "2026-12-10T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-forma-lab",
      handle: "formalab",
      displayName: "Forma Lab",
      bio: "3D interactive experiences.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      skyColor: "#12171b",
      fogColor: "#12171b",
      primitives: [
        {
          id: "atelier-column",
          type: "cylinder",
          position: { x: 0, y: 1.6, z: 0 },
          scale: { x: 1.4, y: 3.2, z: 1.4 },
          color: "#facc15",
          metalness: 0.6,
          roughness: 0.2,
          emissive: "#422006",
          label: "Atelier Spire",
          interactionPrompt: "Press E or click to inspect Atelier Spire",
          interactionRadius: 4.5,
        },
        {
          id: "atelier-orbit",
          type: "torus",
          position: { x: 0, y: 3.1, z: 0 },
          rotation: { x: 1.57, y: 0, z: 0 },
          scale: { x: 2.4, y: 2.4, z: 2.4 },
          color: "#b8f36b",
          metalness: 0.7,
          roughness: 0.2,
          label: "Halo Canopy",
        },
      ],
    },
  },
  {
    id: "demo-world-gallery",
    creatorId: "demo-mira-works",
    title: "World Gallery",
    thumbnailUrl: makeWorldThumb("#ede9fe", "#e0f2fe", "#7c3aed", "#38bdf8", "gallery"),
    category: "Discovery",
    status: "draft",
    visibility: "public",
    description: "A curated collection of creator-built spaces for first-person walkthrough testing.",
    tags: ["discovery", "gallery", "demo"],
    updatedAt: "2026-12-10T00:00:00.000Z",
    isDemo: true,
    creator: {
      id: "demo-mira-works",
      handle: "miraworks",
      displayName: "Mira Works",
      bio: "Digital art & procedural worlds.",
    },
    performanceBudget: DEFAULT_PERFORMANCE_BUDGET,
    sceneManifest: {
      ...DEFAULT_DEMO_SCENE,
      skyColor: "#141118",
      fogColor: "#141118",
      primitives: [
        {
          id: "gallery-frame",
          type: "box",
          position: { x: 0, y: 1.6, z: -2 },
          scale: { x: 3.4, y: 2.4, z: 0.35 },
          color: "#c084fc",
          metalness: 0.5,
          roughness: 0.25,
          emissive: "#3b0764",
          label: "Featured Canvas",
          interactionPrompt: "Press E or click to inspect Featured Canvas",
          interactionRadius: 5,
        },
        {
          id: "gallery-orb",
          type: "sphere",
          position: { x: 2.8, y: 1.2, z: 1.2 },
          scale: { x: 0.9, y: 0.9, z: 0.9 },
          color: "#b8f36b",
          metalness: 0.6,
          roughness: 0.2,
          label: "Curator Guide Orb",
          interactionPrompt: "Press E or click to activate Curator Guide",
          interactionRadius: 4,
        },
      ],
    },
  },
];
