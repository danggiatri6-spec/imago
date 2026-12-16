/**
 * Hybrid User Behavior Analytics, Semantic + Rule Compatibility,
 * 4m×4m Spatial Heatmap Aggregation, and Place Recommendation Engine.
 *
 * Combines:
 * - Deterministic Math / Rules: 4m grid KDE heatmap w/ exponential decay,
 *   implicit behavior weights, bounce penalties, and archetype clustering.
 * - Lightweight Semantic / AI Layer: bigram + synonym-group semantic similarity,
 *   AI-style icebreaker generation, and behavior-aware AI friend responses.
 */

export type CompatibilityTier = "soulmate" | "resonant" | "normal";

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

function stableHashLocal(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function inferPeerInterestTags(userId: string, displayName: string): string[] {
  const lower = `${userId} ${displayName}`.toLowerCase();
  if (lower.includes("alicia") || lower.includes("艾莉西亚")) {
    return ["日漫画风", "海滨摄影", "静谧挂机"];
  }
  if (lower.includes("mary") || lower.includes("玛丽")) {
    return ["海滨漫步", "音乐同好", "建筑共创"];
  }
  const pool = ["日漫画风", "海滨摄影", "海滨漫步", "音乐同好", "静谧挂机", "建筑共创"];
  const idx = Math.floor(stableHashLocal(userId || displayName) * pool.length);
  return [pool[idx % pool.length]!, pool[(idx + 2) % pool.length]!];
}

function inferPlaceInterestTags(placeId: string, subtitle: string): string[] {
  const lower = `${placeId} ${subtitle}`.toLowerCase();
  const tags: string[] = [];
  if (lower.includes("atelier") || lower.includes("gallery") || lower.includes("art")) {
    tags.push("日漫画风", "海滨摄影");
  }
  if (lower.includes("plaza") || lower.includes("community") || lower.includes("town")) {
    tags.push("海滨漫步", "音乐同好");
  }
  if (lower.includes("island") || lower.includes("sunset") || lower.includes("night")) {
    tags.push("静谧挂机", "海滨摄影");
  }
  if (lower.includes("build") || lower.includes("sandbox") || lower.includes("studio")) {
    tags.push("建筑共创");
  }
  if (tags.length === 0) {
    tags.push("海滨漫步", "日漫画风");
  }
  return Array.from(new Set(tags)).slice(0, 3);
}

export type BehaviorArchetype = "摄影打卡" | "建筑共创" | "社交达人" | "静谧漫游";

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

export interface BehaviorInsightSummary {
  archetype: BehaviorArchetype;
  topStores: Array<{ name: string; score: number }>;
  topCategories: Array<{ name: string; score: number }>;
  topMusicGenres: Array<{ name: string; score: number }>;
  totalPurchases: number;
}

export interface HybridCompatibilityResult {
  score: number;
  tier: CompatibilityTier;
  badgeText: string;
  sharedTags: string[];
  reasonSummary: string;
  icebreakerTip: string;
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

export interface PlaceCandidate {
  id: string;
  title: string;
  subtitle?: string;
  tags?: string[];
  onlineCount?: number;
}

export interface RankedPlaceRecommendation {
  place: PlaceCandidate;
  score: number;
  recommendReason: string;
}

const STORAGE_KEY = "world_behavior_profile_v1";

const SYNONYM_GROUPS: string[][] = [
  ["海", "海边", "海岛", "沙滩", "日落", "夕阳", "看海", "冲浪", "海岸"],
  ["拍", "拍照", "摄影", "出片", "滤镜", "相机", "实况", "打卡", "构图"],
  ["建", "建筑", "装修", "地形", "摆放", "家具", "设计", "广场", "露台"],
  ["静", "安静", "挂机", "发呆", "夜晚", "星空", "月亮", "雨天", "听雨", "冥想"],
  ["歌", "音乐", "唱歌", "派对", "跳舞", "舞", "聊天", "连麦", "语音", "热闹"],
  ["漫", "漫画", "二次元", "动漫", "卡通", "可爱", "治愈"],
];

export function createDefaultBehaviorProfile(): UserBehaviorProfile {
  return {
    tagWeights: {
      日漫画风: 1.0,
      海滨摄影: 1.0,
      海滨漫步: 1.0,
    },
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
    archetype: "静谧漫游",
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

function buildSemanticTokens(text: string): Set<string> {
  const clean = text.toLowerCase().replace(/[\s，。！？,.!?:：；;()（）「」]/g, "");
  const tokens = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    tokens.add(clean.slice(i, i + 2));
  }
  SYNONYM_GROUPS.forEach((group, idx) => {
    if (group.some((kw) => clean.includes(kw))) {
      tokens.add(`__syn_${idx}`);
    }
  });
  return tokens;
}

export function computeSemanticTextSimilarity(textA: string, textB: string): number {
  const a = buildSemanticTokens(textA);
  const b = buildSemanticTokens(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let intersect = 0;
  for (const t of a) {
    if (b.has(t)) intersect += 1;
  }
  return intersect / Math.sqrt(a.size * b.size);
}

export function computeHybridCompatibility(
  profile: UserBehaviorProfile,
  peer: { userId: string; displayName: string; bio?: string },
): HybridCompatibilityResult {
  const topUserTags = Object.entries(profile.tagWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag]) => tag);

  const peerTags = Array.from(
    new Set([
      ...inferPeerInterestTags(peer.userId, peer.displayName),
      ...(peer.bio ? extractInterestTagsFromText(peer.bio) : []),
    ]),
  );

  const sharedTags = topUserTags.filter((t) => peerTags.includes(t));
  const unionSize = new Set([...topUserTags, ...peerTags]).size || 1;
  const tagOverlapScore = (sharedTags.length / unionSize) * 100;

  // Weighted rule score from behavior profile
  const sharedWeightSum = sharedTags.reduce((acc, t) => acc + (profile.tagWeights[t] ?? 1), 0);
  const behaviorBoost = Math.min(26, sharedWeightSum * 4.5);

  // Semantic similarity between user's recent topics + archetype and peer bio
  const topMusic = Object.keys(profile.musicGenres ?? {}).slice(0, 2).join(" ");
  const topCats = Object.keys(profile.shoppingStats?.categories ?? {}).slice(0, 2).join(" ");
  const userSemanticText = `${profile.archetype} ${topUserTags.join(" ")} ${topMusic} ${topCats} ${profile.recentTopics.slice(0, 4).join(" ")}`;
  const peerSemanticText = `${peer.displayName} ${peer.bio ?? ""} ${peerTags.join(" ")}`;
  const semanticSim = computeSemanticTextSimilarity(userSemanticText, peerSemanticText);
  const semanticBoost = Math.min(28, semanticSim * 52);

  const rawScore = Math.round(Math.min(98, Math.max(42, 36 + tagOverlapScore * 0.45 + behaviorBoost + semanticBoost)));
  const tier: CompatibilityTier = rawScore >= 82 ? "soulmate" : rawScore >= 64 ? "resonant" : "normal";
  const badgeText = tier === "soulmate" ? `💜 灵魂同频 ${rawScore}%` : tier === "resonant" ? `✨ 兴趣合拍 ${rawScore}%` : `🤝 契合度 ${rawScore}%`;

  const reasonParts: string[] = [];
  if (sharedTags.length > 0) {
    reasonParts.push(`共同偏爱「${sharedTags.slice(0, 2).join(" / ")}」`);
  }
  if (semanticSim > 0.22) {
    reasonParts.push("语义兴趣高度相近");
  }
  reasonParts.push(`符合你的「${profile.archetype}」习惯`);

  const icebreakerTip =
    sharedTags.length > 0
      ? `破冰建议：聊聊你们都喜欢的「${sharedTags[0]}」，或邀对方一起打卡当前光影。`
      : `破冰建议：可以分享你刚体验的「${profile.archetype}」玩法开场。`;

  return {
    score: rawScore,
    tier,
    badgeText,
    sharedTags,
    reasonSummary: reasonParts.join(" · "),
    icebreakerTip,
  };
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

export function rankRecommendedPlaces(
  profile: UserBehaviorProfile,
  candidates: PlaceCandidate[],
): RankedPlaceRecommendation[] {
  const topTags = Object.entries(profile.tagWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => t);

  return candidates
    .map((place) => {
      const placeTags = place.tags && place.tags.length > 0 ? place.tags : inferPlaceInterestTags(place.id, place.subtitle ?? place.title);
      const matched = topTags.filter((t) => placeTags.includes(t));
      const tagScore = matched.reduce((acc, t) => acc + (profile.tagWeights[t] ?? 1) * 14, 0);

      const visitStat = profile.placeStats[place.id];
      const stayBonus = visitStat ? Math.min(20, visitStat.totalStaySec / 30) : 6; // slight exploration bonus for unvisited
      const bouncePenalty = visitStat ? visitStat.bounces * 18 : 0;
      const popularityBonus = Math.min(22, (place.onlineCount ?? 1) * 2.5);

      const semanticScore = computeSemanticTextSimilarity(
        `${profile.archetype} ${profile.recentTopics.join(" ")}`,
        `${place.title} ${place.subtitle ?? ""} ${placeTags.join(" ")}`,
      ) * 24;

      const totalScore = Math.max(0, Math.round(tagScore + stayBonus + popularityBonus + semanticScore - bouncePenalty));

      const reason =
        matched.length > 0
          ? `匹配你的「${matched[0]}」偏好${(place.onlineCount ?? 0) >= 3 ? " · 当前热力高" : ""}`
          : `适合「${profile.archetype}」玩家探索`;

      return {
        place,
        score: totalScore,
        recommendReason: reason,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function buildBehaviorAwareAiReply(
  _roleName: string,
  userMessage: string,
  profile: UserBehaviorProfile,
): string {
  const msg = userMessage.trim();
  const tags = extractInterestTagsFromText(msg);
  if (tags.length > 0) {
    return `收到！听起来你对「${tags[0]}」很有感觉～结合你平时的「${profile.archetype}」风格，要不要一起去海边找个绝佳视角？`;
  }
  if (profile.archetype === "摄影打卡") {
    return `刚看到你拍了不少好片！我注意到你偏爱「${Object.keys(profile.tagWeights)[0] ?? "海滨摄影"}」，要不要试试把太阳调到黄金日落角度再拍一张？`;
  }
  if (profile.archetype === "建筑共创") {
    return `你的「建筑共创」手感真不错！关于“${msg.slice(0, 18)}”，我们可以长按地面继续调整地形和摆放灵感。`;
  }
  return `嗯嗯，我记下啦！按照你平时的「${profile.archetype}」习惯，随时都可以叫我一起逛世界或推荐新地点～`;
}

export function summarizeBehaviorInsights(profile: UserBehaviorProfile): BehaviorInsightSummary {
  const sortTop = (rec: Record<string, number>, limit = 4) =>
    Object.entries(rec)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, score]) => ({ name, score }));

  return {
    archetype: profile.archetype,
    topStores: sortTop(profile.shoppingStats?.stores ?? {}),
    topCategories: sortTop(profile.shoppingStats?.categories ?? {}),
    topMusicGenres: sortTop(profile.musicGenres ?? {}),
    totalPurchases: profile.shoppingStats?.totalPurchases ?? 0,
  };
}
