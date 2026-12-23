import type { FavoriteLandmarkItem } from "../social/favoritesAndSearch";

export type LandmarkSpaceTier = FavoriteLandmarkItem["spaceTier"];

export const LANDMARK_TIER_LABELS: Record<LandmarkSpaceTier, { zh: string; en: string }> = {
  chatroom: { zh: "私有 Chatroom", en: "Private Chatroom" },
  room: { zh: "Room 房间", en: "Room" },
  town: { zh: "Town 公开城镇", en: "Public Town" },
  residential: { zh: "Residential 住宅区", en: "Residential" },
  "private-land": { zh: "Private Land 私人岛屿", en: "Private Land" },
  anna: { zh: "Anna 独立地块", en: "Anna Parcel" },
  sandbox: { zh: "Sandbox 沙盒", en: "Sandbox" },
};

export interface LandmarkVisualTheme {
  kind: "coastal" | "beach" | "cliff" | "alpine" | "flat";
  skyTop: string;
  skyBottom: string;
  sun: string;
  far: string;
  mid: string;
  ground: string;
  water: string;
  accent: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Deterministic visual theme derived from terrain preset, space tier and name. */
export function getLandmarkVisualTheme(landmark: Pick<FavoriteLandmarkItem, "id" | "name" | "spaceTier" | "terrainPreset">): LandmarkVisualTheme {
  const terrain = landmark.terrainPreset ?? "";
  const name = landmark.name.toLowerCase();
  if (terrain === "alpine-valley" || name.includes("雪山") || name.includes("高山") || name.includes("峡谷")) {
    return {
      kind: "alpine",
      skyTop: "#18325c",
      skyBottom: "#8fb8e8",
      sun: "#fff3cf",
      far: "#dbe9fb",
      mid: "#5d7fa8",
      ground: "#31536f",
      water: "#4e83b5",
      accent: "#bae6fd",
    };
  }
  if (name.includes("沙滩") || name.includes("浅滩") || terrain === "coastal-bay") {
    return {
      kind: "beach",
      skyTop: "#3b8fd6",
      skyBottom: "#bfe9ff",
      sun: "#fff6c8",
      far: "#7fc4e8",
      mid: "#4aa7cf",
      ground: "#f2dfb3",
      water: "#54c6dc",
      accent: "#7dd3fc",
    };
  }
  if (name.includes("山崖") || name.includes("悬崖") || name.includes("观海")) {
    return {
      kind: "cliff",
      skyTop: "#4b3b7a",
      skyBottom: "#f6ae86",
      sun: "#ffe3a3",
      far: "#9b78a8",
      mid: "#6f5b7d",
      ground: "#4f455e",
      water: "#5b7fb0",
      accent: "#fcd34d",
    };
  }
  if (terrain === "flat-sandbox" || landmark.spaceTier === "room" || landmark.spaceTier === "chatroom" || landmark.spaceTier === "sandbox" || landmark.spaceTier === "anna") {
    return {
      kind: "flat",
      skyTop: "#274a78",
      skyBottom: "#a7d4f7",
      sun: "#fff0c2",
      far: "#9bb6d4",
      mid: "#6683a6",
      ground: "#cbd8e6",
      water: "#6ea8d8",
      accent: "#93c5fd",
    };
  }
  return {
    kind: "coastal",
    skyTop: "#24528c",
    skyBottom: "#9ed4f5",
    sun: "#fff0b8",
    far: "#7ca9d6",
    mid: "#4d7fae",
    ground: "#b9d39f",
    water: "#3f9bc9",
    accent: "#7dd3fc",
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, " ").trim())}`;
}

/** Stylized scenic preview for a landmark, generated offline from its metadata. */
export function buildLandmarkPreviewSvg(landmark: FavoriteLandmarkItem): string {
  const theme = getLandmarkVisualTheme(landmark);
  const seed = hashSeed(landmark.id + landmark.name);
  const sunX = 58 + (seed % 170);
  const cloudX = 24 + ((seed >> 3) % 190);
  const cloudY = 28 + ((seed >> 5) % 24);
  const label = escapeXml(landmark.name.slice(0, 18));
  const tier = escapeXml(LANDMARK_TIER_LABELS[landmark.spaceTier].zh);

  const landShape =
    theme.kind === "alpine"
      ? `<path d="M0 128 L44 68 L78 105 L128 46 L176 102 L222 62 L266 108 L320 78 L320 180 L0 180 Z" fill="${theme.far}"/>
         <path d="M128 46 L112 66 L124 62 L136 72 L145 63 Z" fill="#ffffff" opacity="0.9"/>
         <path d="M222 62 L208 80 L220 75 L231 84 L239 76 Z" fill="#ffffff" opacity="0.85"/>
         <path d="M0 150 Q72 122 150 144 T320 128 L320 180 L0 180 Z" fill="${theme.ground}"/>
         <path d="M0 158 Q90 145 170 164 T320 156 L320 180 L0 180 Z" fill="${theme.water}" opacity="0.85"/>`
      : theme.kind === "cliff"
        ? `<path d="M0 126 Q80 112 160 122 T320 114 L320 180 L0 180 Z" fill="${theme.water}"/>
           <path d="M0 132 L0 104 Q46 98 90 112 L126 128 L126 180 L0 180 Z" fill="${theme.mid}"/>
           <path d="M0 118 L0 96 Q52 92 96 110 L124 126 L124 134 Q72 118 0 126 Z" fill="${theme.ground}"/>
           <path d="M180 162 Q230 152 280 164" stroke="#ffffff" stroke-opacity="0.4" stroke-width="2" fill="none"/>`
        : theme.kind === "flat"
          ? `<path d="M0 124 L320 124 L320 180 L0 180 Z" fill="${theme.ground}"/>
             <rect x="52" y="86" width="34" height="38" rx="3" fill="${theme.mid}"/>
             <rect x="96" y="72" width="42" height="52" rx="3" fill="${theme.far}"/>
             <rect x="154" y="92" width="30" height="32" rx="3" fill="${theme.mid}"/>
             <rect x="218" y="78" width="46" height="46" rx="3" fill="${theme.far}"/>
             <path d="M0 138 L320 138" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1.5"/>`
          : `<path d="M0 120 Q62 94 128 114 T246 106 L320 118 L320 180 L0 180 Z" fill="${theme.far}" opacity="0.9"/>
             <path d="M0 132 Q85 118 160 130 T320 124 L320 180 L0 180 Z" fill="${theme.water}"/>
             <path d="M0 156 Q90 138 180 152 T320 146 L320 180 L0 180 Z" fill="${theme.ground}"/>
             <path d="M0 152 Q90 134 180 148 T320 142" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2" fill="none"/>`;

  const buildings =
    theme.kind === "coastal" || theme.kind === "beach"
      ? `<g opacity="0.85">
           <rect x="34" y="104" width="18" height="22" rx="2" fill="#f8fafc"/>
           <path d="M30 105 L43 95 L56 105 Z" fill="#e27979"/>
           <rect x="58" y="110" width="14" height="16" rx="2" fill="#e2e8f0"/>
           <path d="M56 111 L65 102 L74 111 Z" fill="#60a5fa"/>
           <rect x="244" y="106" width="20" height="20" rx="2" fill="#f1f5f9"/>
           <path d="M241 107 L254 96 L267 107 Z" fill="#f59e0b"/>
         </g>`
      : "";

  const umbrella = theme.kind === "beach"
    ? `<path d="M232 148 Q246 127 260 148 Z" fill="#fb7185"/><path d="M246 148 L246 161" stroke="#7c4a3a" stroke-width="2"/>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${theme.skyTop}"/>
        <stop offset="100%" stop-color="${theme.skyBottom}"/>
      </linearGradient>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="55%" stop-color="#050b18" stop-opacity="0"/>
        <stop offset="100%" stop-color="#050b18" stop-opacity="0.82"/>
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#sky)"/>
    <circle cx="${sunX}" cy="46" r="17" fill="${theme.sun}" opacity="0.92"/>
    <g fill="#ffffff" opacity="0.55">
      <ellipse cx="${cloudX}" cy="${cloudY}" rx="24" ry="7"/>
      <ellipse cx="${cloudX + 18}" cy="${cloudY + 3}" rx="16" ry="5"/>
      <ellipse cx="${cloudX + 118}" cy="${cloudY + 12}" rx="20" ry="6"/>
    </g>
    ${landShape}
    ${buildings}
    ${umbrella}
    <g transform="translate(154 90)">
      <path d="M0 -14 C8 -14 14 -8 14 0 C14 10 0 22 0 22 C0 22 -14 10 -14 0 C-14 -8 -8 -14 0 -14 Z" fill="${theme.accent}" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="0" cy="0" r="4.5" fill="#0f172a"/>
    </g>
    <rect width="320" height="180" fill="url(#fade)"/>
    <text x="12" y="158" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#ffffff">${label}</text>
    <text x="12" y="172" font-family="system-ui, sans-serif" font-size="9" fill="#cbd5e1">${tier} · (${Math.round(landmark.x)}, ${Math.round(landmark.z)})</text>
  </svg>`;
  return toDataUrl(svg);
}

export interface OverviewMarker {
  id: string;
  name: string;
  x: number;
  z: number;
  isActive?: boolean;
}

/** Project world coordinates (-32..32) into the 240x140 aerial map canvas. */
export function projectLandmarkToOverview(x: number, z: number): { px: number; py: number } {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  return {
    px: 120 + clamp(x, -32, 32) * 3,
    py: 70 + clamp(z, -32, 32) * 2,
  };
}

/** Top-down aerial map with terrain contours, neighbouring landmarks and a target pin. */
export function buildLandmarkOverviewSvg(
  landmark: FavoriteLandmarkItem,
  allLandmarks: readonly Pick<FavoriteLandmarkItem, "id" | "name" | "x" | "z">[] = [landmark],
): string {
  const target = projectLandmarkToOverview(landmark.x, landmark.z);
  const others = allLandmarks
    .filter((item) => item.id !== landmark.id)
    .map((item) => {
      const { px, py } = projectLandmarkToOverview(item.x, item.z);
      return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3" fill="#7dd3fc" opacity="0.75"/>
        <text x="${(px + 5).toFixed(1)}" y="${(py + 3).toFixed(1)}" font-family="system-ui, sans-serif" font-size="7" fill="#cbd5e1">${escapeXml(item.name.slice(0, 8))}</text>`;
    })
    .join("");
  const grid = Array.from({ length: 7 }, (_, i) => {
    const gx = 24 + i * 32;
    const gy = 14 + i * 18.6;
    return `<line x1="${gx}" y1="0" x2="${gx}" y2="140" stroke="#93c5fd" stroke-opacity="0.12" stroke-width="1"/>
      <line x1="0" y1="${gy.toFixed(1)}" x2="240" y2="${gy.toFixed(1)}" stroke="#93c5fd" stroke-opacity="0.12" stroke-width="1"/>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">
    <defs>
      <radialGradient id="topo" cx="50%" cy="50%" r="70%">
        <stop offset="0%" stop-color="#1f4768"/>
        <stop offset="70%" stop-color="#12324e"/>
        <stop offset="100%" stop-color="#0b2036"/>
      </radialGradient>
    </defs>
    <rect width="240" height="140" fill="url(#topo)"/>
    ${grid}
    <path d="M0 112 Q46 96 92 110 T190 102 T240 116 L240 140 L0 140 Z" fill="#2b7fa3" opacity="0.38"/>
    <path d="M0 92 Q64 74 128 90 T240 78" fill="none" stroke="#7dd3fc" stroke-opacity="0.26" stroke-width="1.4"/>
    <path d="M0 62 Q74 48 146 64 T240 52" fill="none" stroke="#7dd3fc" stroke-opacity="0.18" stroke-width="1.2"/>
    <circle cx="120" cy="70" r="4" fill="#e2e8f0" opacity="0.85"/>
    <text x="125" y="73" font-family="system-ui, sans-serif" font-size="7" fill="#e2e8f0">出生点</text>
    ${others}
    <circle cx="${target.px.toFixed(1)}" cy="${target.py.toFixed(1)}" r="11" fill="#2f81f7" fill-opacity="0.22" stroke="#7dd3fc" stroke-width="1.2"/>
    <circle cx="${target.px.toFixed(1)}" cy="${target.py.toFixed(1)}" r="4.5" fill="#ffffff" stroke="#2f81f7" stroke-width="2"/>
    <text x="${Math.min(176, target.px + 10).toFixed(1)}" y="${Math.max(14, target.py - 8).toFixed(1)}" font-family="system-ui, sans-serif" font-size="8" font-weight="700" fill="#ffffff">${escapeXml(landmark.name.slice(0, 10))}</text>
    <g transform="translate(222 16)">
      <path d="M0 -8 L4 5 L0 2 L-4 5 Z" fill="#ffffff"/>
      <text x="-3" y="15" font-family="system-ui, sans-serif" font-size="8" fill="#cbd5e1">N</text>
    </g>
    <text x="8" y="132" font-family="system-ui, sans-serif" font-size="8" fill="#93c5fd">俯瞰图 · (${Math.round(landmark.x)}, ${Math.round(landmark.z)})</text>
  </svg>`;
  return toDataUrl(svg);
}
