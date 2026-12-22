/** Real-user behavior tracking and spatial heatmap aggregation. No NPC or synthetic peer data. */

const KEYWORD_TAG_RULES: Array<{ pattern: RegExp; tag: string }> = [
  { pattern: /漫画|二次元|动漫|日漫|番剧|手办/, tag: "日漫画风" },
  { pattern: /拍照|摄影|出片|相机|打卡|滤镜/, tag: "海滨摄影" },
  { pattern: /海边|海岛|海浪|沙滩|游泳|船/, tag: "海滨漫步" },
  { pattern: /音乐|唱歌|ktv|歌回|吉他|钢琴/i, tag: "音乐同好" },
  { pattern: /安静|挂机|休息|发呆|夜晚|星空|雨/, tag: "静谧挂机" },
  { pattern: /建筑|地形|装修|家具|建造|岛屿/, tag: "建筑共创" },
];

function extractInterestTagsFromText(text: string): string[] {
  const matched: string[] = [];
  for (const rule of KEYWORD_TAG_RULES) {
    if (rule.pattern.test(text) && !matched.includes(rule.tag)) {
      matched.push(rule.tag);
    }
  }
  return matched;
}


export type BehaviorArchetype = "摄影打卡" | "建筑共创" | "社交达人" | "静谧漫游" | "未分类";

export type BehaviorEvent =
  | {
      type: "spatial_heartbeat";
      placeId: string;
      x: number;
      z: number;
      stance: "stand" | "sit" | "lie" | "fly";
      interacting?: boolean;
      ts?: number;
    }
  | {
      type: "capture_action";
      mode: "photo" | "video" | "live";
      ts?: number;
    }
  | {
      type: "env_change";
      mood?: string;
      weather?: string;
      ts?: number;
    }
  | {
      type: "social_interact";
      targetId: string;
      kind: "chat" | "voice" | "gesture" | "friend";
      text?: string;
      ts?: number;
    }
  | {
      type: "land_edit";
      placeId: string;
      ts?: number;
    }
  | {
      type: "place_visit";
      placeId: string;
      staySec: number;
      ts?: number;
    }
  | {
      type: "shop_action";
      storeName: string;
      category: string;
      action: "view" | "favorite" | "purchase";
      ts?: number;
    }
  | {
      type: "music_listen";
      genre: string;
      durationSec?: number;
      ts?: number;
    };

export interface PlaceVisitStat {
  visits: number;
  totalStaySec: number;
  bounces: number;
  lastVisitTs: number;
}

export interface UserBehaviorProfile {
  tagWeights: Record<string, number>;
  actionCounts: {
    captures: number;
    landEdits: number;
    socialChats: number;
    quietHeartbeats: number;
  };
  activeHours: number[]; // length 24
  placeStats: Record<string, PlaceVisitStat>;
  shoppingStats: {
    stores: Record<string, number>;
    categories: Record<string, number>;
    totalPurchases: number;
  };
  musicGenres: Record<string, number>;
  recentTopics: string[];
  archetype: BehaviorArchetype;
}


const STORAGE_KEY = "world_behavior_profile_v1";



export function createDefaultBehaviorProfile(): UserBehaviorProfile {
  return {
    tagWeights: {},
    actionCounts: {
      captures: 0,
      landEdits: 0,
      socialChats: 0,
      quietHeartbeats: 0,
    },
    activeHours: new Array(24).fill(0),
    placeStats: {},
    shoppingStats: {
      stores: {},
      categories: {},
      totalPurchases: 0,
    },
    musicGenres: {},
    recentTopics: [],
    archetype: "未分类",
  };
}

export function loadBehaviorProfile(): UserBehaviorProfile {
  if (typeof window === "undefined") return createDefaultBehaviorProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultBehaviorProfile();
    const parsed = JSON.parse(raw) as Partial<UserBehaviorProfile>;
    const base = createDefaultBehaviorProfile();
    return {
      ...base,
      ...parsed,
      tagWeights: { ...base.tagWeights, ...(parsed.tagWeights ?? {}) },
      actionCounts: { ...base.actionCounts, ...(parsed.actionCounts ?? {}) },
      activeHours: Array.isArray(parsed.activeHours) && parsed.activeHours.length === 24 ? parsed.activeHours : base.activeHours,
      placeStats: parsed.placeStats ?? {},
      shoppingStats: {
        stores: parsed.shoppingStats?.stores ?? {},
        categories: parsed.shoppingStats?.categories ?? {},
        totalPurchases: parsed.shoppingStats?.totalPurchases ?? 0,
      },
      musicGenres: parsed.musicGenres ?? {},
      recentTopics: Array.isArray(parsed.recentTopics) ? parsed.recentTopics.slice(0, 12) : [],
    };
  } catch {
    return createDefaultBehaviorProfile();
  }
}

export function saveBehaviorProfile(profile: UserBehaviorProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function classifyBehaviorArchetype(counts: UserBehaviorProfile["actionCounts"]): BehaviorArchetype {
  const { captures, landEdits, socialChats, quietHeartbeats } = counts;
  if (captures === 0 && landEdits === 0 && socialChats === 0 && quietHeartbeats === 0) return "未分类";
  const candidates: Array<{ type: BehaviorArchetype; score: number }> = [
    { type: "摄影打卡", score: captures * 2.2 },
    { type: "建筑共创", score: landEdits * 2.4 },
    { type: "社交达人", score: socialChats * 1.8 },
    { type: "静谧漫游", score: quietHeartbeats * 0.9 + 1.0 },
  ];
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]!.type;
}

export function applyBehaviorEvent(profile: UserBehaviorProfile, event: BehaviorEvent): UserBehaviorProfile {
  const ts = event.ts ?? Date.now();
  const hour = new Date(ts).getHours();
  const nextHours = [...profile.activeHours];
  nextHours[hour] = (nextHours[hour] ?? 0) + 1;

  const nextWeights = { ...profile.tagWeights };
  const bumpTag = (tag: string, delta: number) => {
    nextWeights[tag] = Math.min(10, Number(((nextWeights[tag] ?? 0) + delta).toFixed(2)));
  };

  const nextCounts = { ...profile.actionCounts };
  const nextPlaceStats = { ...profile.placeStats };
  let nextTopics = [...profile.recentTopics];
  const nextShopping = {
    stores: { ...(profile.shoppingStats?.stores ?? {}) },
    categories: { ...(profile.shoppingStats?.categories ?? {}) },
    totalPurchases: profile.shoppingStats?.totalPurchases ?? 0,
  };
  const nextMusicGenres = { ...(profile.musicGenres ?? {}) };

  switch (event.type) {
    case "capture_action":
      nextCounts.captures += 1;
      bumpTag("海滨摄影", event.mode === "live" ? 0.65 : 0.45);
      break;
    case "land_edit":
      nextCounts.landEdits += 1;
      bumpTag("建筑共创", 0.7);
      break;
    case "env_change":
      if (event.mood === "moonlit" || event.mood === "sl-midnight-indigo" || event.weather === "light-rain" || event.weather === "heavy-rain") {
        bumpTag("静谧挂机", 0.5);
      }
      if (event.mood === "sunset" || event.mood === "sunny") {
        bumpTag("海滨摄影", 0.35);
      }
      break;
    case "social_interact":
      nextCounts.socialChats += 1;
      if (event.kind === "voice") bumpTag("音乐同好", 0.45);
      if (event.text) {
        const extracted = extractInterestTagsFromText(event.text);
        extracted.forEach((t) => bumpTag(t, 0.55));
        const trimmed = event.text.trim().slice(0, 32);
        if (trimmed) {
          nextTopics = [trimmed, ...nextTopics.filter((x) => x !== trimmed)].slice(0, 12);
        }
      }
      break;
    case "spatial_heartbeat":
      if (!event.interacting || event.stance === "sit" || event.stance === "lie") {
        nextCounts.quietHeartbeats += 1;
      }
      if (event.stance === "sit" || event.stance === "lie") {
        bumpTag("静谧挂机", 0.25);
      } else {
        bumpTag("海滨漫步", 0.15);
      }
      break;
    case "place_visit": {
      const prev = nextPlaceStats[event.placeId] ?? { visits: 0, totalStaySec: 0, bounces: 0, lastVisitTs: 0 };
      const isBounce = event.staySec < 15;
      nextPlaceStats[event.placeId] = {
        visits: prev.visits + 1,
        totalStaySec: prev.totalStaySec + Math.max(0, event.staySec),
        bounces: prev.bounces + (isBounce ? 1 : 0),
        lastVisitTs: ts,
      };
      break;
    }
    case "shop_action": {
      const w = event.action === "purchase" ? 3 : event.action === "favorite" ? 2 : 1;
      const store = event.storeName.trim();
      const cat = event.category.trim();
      if (store) {
        nextShopping.stores[store] = (nextShopping.stores[store] ?? 0) + w;
      }
      if (cat) {
        nextShopping.categories[cat] = (nextShopping.categories[cat] ?? 0) + w;
        if (/服装|穿搭|潮牌|日漫|二次元/.test(cat)) bumpTag("日漫画风", 0.35);
        if (/家具|摆件|建筑|装饰/.test(cat)) bumpTag("建筑共创", 0.35);
      }
      if (event.action === "purchase") {
        nextShopping.totalPurchases += 1;
      }
      break;
    }
    case "music_listen": {
      const genre = event.genre.trim();
      if (genre) {
        const durWeight = Math.max(1, Math.round((event.durationSec ?? 30) / 30));
        nextMusicGenres[genre] = (nextMusicGenres[genre] ?? 0) + durWeight;
        bumpTag("音乐同好", 0.4);
      }
      break;
    }
  }

  return {
    tagWeights: nextWeights,
    actionCounts: nextCounts,
    activeHours: nextHours,
    placeStats: nextPlaceStats,
    shoppingStats: nextShopping,
    musicGenres: nextMusicGenres,
    recentTopics: nextTopics,
    archetype: classifyBehaviorArchetype(nextCounts),
  };
}


export interface SpatialHeatmapZone {
  cellKey: string;
  gx: number;
  gz: number;
  x: number;
  z: number;
  intensity: number; // 0..1 normalized
  rawWeight: number;
  sampleCount: number;
  label: string;
}


export class SpatialHeatmapEngine {
  private readonly cellSizeM: number;
  private readonly halfLifeMs: number;
  private samples: Array<{ placeId: string; x: number; z: number; weight: number; ts: number }> = [];

  constructor(cellSizeM = 4, halfLifeMs = 8 * 60 * 1000) {
    this.cellSizeM = cellSizeM;
    this.halfLifeMs = halfLifeMs;
  }

  recordSample(sample: { placeId: string; x: number; z: number; interacting?: boolean; ts?: number }): void {
    const ts = sample.ts ?? Date.now();
    this.samples.push({
      placeId: sample.placeId,
      x: sample.x,
      z: sample.z,
      weight: sample.interacting ? 1.5 : 1.0,
      ts,
    });
    if (this.samples.length > 1200) {
      this.samples.splice(0, this.samples.length - 1200);
    }
  }

  getHotZones(placeId: string, now = Date.now(), limit = 6): SpatialHeatmapZone[] {
    const decayLambda = Math.LN2 / this.halfLifeMs;
    const rawGrid = new Map<string, { gx: number; gz: number; weight: number; count: number }>();

    for (const s of this.samples) {
      if (s.placeId !== placeId) continue;
      const age = Math.max(0, now - s.ts);
      if (age > this.halfLifeMs * 4) continue;
      const w = s.weight * Math.exp(-decayLambda * age);
      const gx = Math.floor(s.x / this.cellSizeM);
      const gz = Math.floor(s.z / this.cellSizeM);
      const key = `${gx},${gz}`;
      const existing = rawGrid.get(key);
      if (existing) {
        existing.weight += w;
        existing.count += 1;
      } else {
        rawGrid.set(key, { gx, gz, weight: w, count: 1 });
      }
    }

    if (rawGrid.size === 0) return [];

    // 3x3 Gaussian-like smoothing kernel across neighboring grid cells
    const smoothed = new Map<string, { gx: number; gz: number; weight: number; count: number }>();
    for (const cell of rawGrid.values()) {
      let sumW = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const nb = rawGrid.get(`${cell.gx + dx},${cell.gz + dz}`);
          if (!nb) continue;
          const k = dx === 0 && dz === 0 ? 1 : dx === 0 || dz === 0 ? 0.5 : 0.25;
          sumW += nb.weight * k;
        }
      }
      smoothed.set(`${cell.gx},${cell.gz}`, {
        gx: cell.gx,
        gz: cell.gz,
        weight: sumW,
        count: cell.count,
      });
    }

    const sorted = Array.from(smoothed.entries())
      .sort((a, b) => b[1].weight - a[1].weight)
      .slice(0, limit);
    const maxW = Math.max(0.001, sorted[0]?.[1].weight ?? 1);

    return sorted.map(([cellKey, cell], idx) => ({
      cellKey,
      gx: cell.gx,
      gz: cell.gz,
      x: (cell.gx + 0.5) * this.cellSizeM,
      z: (cell.gz + 0.5) * this.cellSizeM,
      intensity: Number(Math.min(1, cell.weight / maxW).toFixed(2)),
      rawWeight: Number(cell.weight.toFixed(2)),
      sampleCount: cell.count,
      label: idx === 0 ? "🔥 最热聚集区" : "✨ 活跃热区",
    }));
  }
}

