import * as THREE from "three";
import type { ObjectMaterialLayers } from "./objectTextureEngine";
import type { SlPrimShape } from "./slXmlObjectImport";
import {
  AVATAR_ACCESSORIES,
  type AvatarAccessoryId,
  FREE_VRM_AVATARS,
  OUTFIT_THEMES,
  type OutfitThemeId,
} from "../avatar/freeAvatarCatalogue";
import { MAKEHUMAN_CATALOGUE, type MakeHumanAssetCategory } from "../avatar/makehumanCatalogue";
import { getMakeHumanAssetUrl } from "../avatar/makehumanLoader";
import type { TerrainPreset } from "../terrain/terrainEngine";
import { TERRAIN_TEXTURE_PRESETS, type TerrainTexturePresetId } from "../terrain/terrainTextures";

export type FavoriteCategory = "body" | "clothing" | "object" | "landmark" | "texture";

export type PlaceableObjectKind =
  | "studio-mirror"
  | "cafe-table"
  | "sakura-tree"
  | "star-lantern"
  | "beach-sofa"
  | "photo-arch"
  | "custom-glb"
  | "sl-prim"
  | "point-light"
  | "spot-light"
  | "neon-strip";

export interface FavoriteBodyItem {
  id: string;
  category: "body";
  name: string;
  subtitle: string;
  vrmUrl: string | null;
  makehumanId?: string;
  bodyFolder?: "makehuman" | "secondlife" | "skins";
  kind?: "body" | "skin";
  thumbUrl?: string;
  gender?: "female" | "male" | "other";
}

export interface FavoriteClothingItem {
  id: string;
  category: "clothing";
  name: string;
  subtitle: string;
  kind: "accessory" | "theme" | "makehuman";
  accessoryId?: AvatarAccessoryId;
  themeId?: OutfitThemeId;
  makehumanId?: string;
  makehumanCategory?: MakeHumanAssetCategory;
  thumbUrl?: string;
}

export interface FavoriteObjectItem {
  id: string;
  category: "object";
  name: string;
  subtitle: string;
  objectKind: PlaceableObjectKind;
  accentHex: string;
  storedObject?: PlacedWorldObject;
}

export const CREATOR_LIGHT_CATALOG: Array<{
  kind: "point-light" | "spot-light" | "neon-strip";
  label: string;
  icon: string;
  defaultColor: string;
  defaultIntensity: number;
  defaultDistance: number;
}> = [
  { kind: "point-light", label: "点光源", icon: "💡", defaultColor: "#fde68a", defaultIntensity: 4.5, defaultDistance: 18 },
  { kind: "spot-light", label: "聚光灯", icon: "🔦", defaultColor: "#f8fafc", defaultIntensity: 8.0, defaultDistance: 24 },
  { kind: "neon-strip", label: "霓虹灯带", icon: "🌈", defaultColor: "#22d3ee", defaultIntensity: 3.5, defaultDistance: 12 },
];

export interface SlMeshGeometryData {
  positions: number[];
  normals?: number[];
  uvs?: number[];
  indices?: number[];
}

export interface SlPrimParams {
  pathCutBegin?: number;
  pathCutEnd?: number;
  hollow?: number;
  hollowShape?: "default" | "circle" | "square" | "triangle";
  twistBegin?: number;
  twistEnd?: number;
  taperX?: number;
  taperY?: number;
  shearX?: number;
  shearY?: number;
  sliceBegin?: number;
  sliceEnd?: number;
  holeSize?: number;
  skew?: number;
  revolutions?: number;
  radiusOffset?: number;
  sculptType?: "none" | "sphere" | "torus" | "plane" | "cylinder";
  sculptMapDataUrl?: string;
}

export type ObjectScriptLanguage = "lsl" | "lua" | "mono-csharp";
export interface ObjectInventoryItem {
  id: string;
  kind: "script" | "notecard";
  name: string;
  source?: string;
  body?: string;
  language?: ObjectScriptLanguage;
  running?: boolean;
  permissions?: { copy: boolean; modify: boolean; transfer: boolean };
  updatedAt?: number;
}

export interface PlacedWorldObject {
  instanceId: string;
  favoriteId: string;
  name: string;
  objectKind: PlaceableObjectKind;
  accentHex: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  rotationX?: number;
  rotationZ?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  elevationOffset?: number;
  locked?: boolean;
  walkable?: boolean;
  glow?: number;
  lightIntensity?: number;
  lightDistance?: number;
  scriptId?: "none" | "spin" | "hover" | "greeter";
  description?: string;
  clickAction?: "ignore" | "touch" | "sit" | "buy" | "pay" | "open" | "zoom";
  forSale?: boolean;
  salePrice?: number;
  showInSearch?: boolean;
  shareGroup?: boolean;
  anyoneMove?: boolean;
  anyoneCopy?: boolean;
  anyoneExport?: boolean;
  everyonePermMask?: number;
  isPhysical?: boolean;
  isTemporary?: boolean;
  /** Persisted material editor/render mode. */
  materialSystem?: "pbr" | "legacy";
  pbrChannel?: "complete" | "base" | "metalRough" | "emissive" | "normal";
  mappingType?: "default" | "planar";
  /** Web media surfaces keyed by SL face/material index. */
  mediaFaces?: Record<number, { url: string; autoplay?: boolean; muted?: boolean }>;
  selectFaceMode?: boolean;
  stretchBothSides?: boolean;
  stretchTextures?: boolean;
  selectedFaceIndex?: number;
  selectedFaceMaterials?: Record<number, Partial<ObjectMaterialLayers>>;
  glbUrl?: string;
  glbFileName?: string;
  glbSubMeshName?: string;
  hiddenSubMeshes?: string[];
  subMeshTransforms?: Record<string, GlbSubMeshTransform>;
  ownerId?: string;
  cloudInstanceId?: string;
  ownedItemId?: string;
  slPrimShape?: SlPrimShape;
  slPrimParams?: SlPrimParams;
  slMeshData?: SlMeshGeometryData;
  perms?: { modify: boolean; copy: boolean; transfer: boolean; export?: boolean };
  materialLayers?: ObjectMaterialLayers;
  linkpartMaterials?: Record<string, Partial<ObjectMaterialLayers>>;
  linkedParts?: PlacedLinkPart[];
  /** Persistent scripts and notecards contained by this object. */
  inventoryItems?: ObjectInventoryItem[];
}


export interface GlbSubMeshTransform {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface GlbSubMeshInfo {
  meshName: string;
  displayName: string;
}

export interface PlacedLinkPart {
  partId: string;
  name: string;
  objectKind: PlaceableObjectKind;
  slPrimShape?: SlPrimShape;
  slPrimParams?: SlPrimParams;
  accentHex: string;
  localX: number;
  localY: number;
  localZ: number;
  rotationX?: number;
  rotationY: number;
  rotationZ?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  glow?: number;
  glbUrl?: string;
  glbFileName?: string;
  materialLayers?: ObjectMaterialLayers;
}

export interface FavoriteLandmarkItem {
  id: string;
  category: "landmark";
  name: string;
  subtitle: string;
  spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
  x: number;
  y: number;
  z: number;
  terrainPreset?: TerrainPreset;
}

export interface FavoriteTextureItem {
  id: string;
  category: "texture";
  name: string;
  subtitle: string;
  /** "terrain" (default) = SL terrain layer preset; "skin" = MakeHuman body skin texture */
  kind?: "terrain" | "skin";
  presetId?: TerrainTexturePresetId;
  swatchHex: string;
  makehumanId?: string;
  thumbUrl?: string;
  gender?: "female" | "male" | "other";
}

export type FavoriteItem =
  | FavoriteBodyItem
  | FavoriteClothingItem
  | FavoriteObjectItem
  | FavoriteLandmarkItem
  | FavoriteTextureItem;

export interface DirectoryPerson {
  id: string;
  name: string;
  handle: string;
  role: string;
  status: "online" | "away" | "in-room";
  locationName: string;
  locationX: number;
  locationZ: number;
  vrmUrl: string | null;
  tags: string[];
}

export type PlaceSortMode = "popularity" | "heat";
export type HeatCategory = "romantic" | "friendship" | "local";

export interface DirectoryPlace {
  id: string;
  name: string;
  subtitle: string;
  spaceTier: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox";
  privacy: "Public" | "Friends+" | "Friends" | "Invite";
  onlineCount: number;
  romanticHeat?: number;
  friendshipHeat?: number;
  localHeat?: number;
  serverNode?: string;
  x: number;
  y: number;
  z: number;
  terrainPreset?: TerrainPreset;
  tags: string[];
}

export const FAVORITE_CATEGORY_META: Array<{ id: FavoriteCategory; label: string }> = [
  { id: "body", label: "身体" },
  { id: "clothing", label: "服饰" },
  { id: "object", label: "物体" },
  { id: "landmark", label: "地标" },
  { id: "texture", label: "贴图" },
];

export const DELETED_FAVORITES_STORAGE_KEY = "imago_deleted_favorite_ids_v1";

export function loadDeletedFavoriteIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DELETED_FAVORITES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function persistDeletedFavoriteId(id: string): string[] {
  const existing = loadDeletedFavoriteIds();
  if (existing.includes(id)) return existing;
  const next = [...existing, id];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(DELETED_FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function clearDeletedFavoriteIds(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DELETED_FAVORITES_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function createDefaultFavorites(): FavoriteItem[] {
  const bodies: FavoriteBodyItem[] = [
    ...FREE_VRM_AVATARS.map((vrm) => ({
      id: `fav-body-${vrm.id}`,
      category: "body" as const,
      kind: "body" as const,
      name: vrm.name,
      subtitle: vrm.labelZh,
      vrmUrl: vrm.url,
      bodyFolder: "secondlife" as const,
    })),
  ];

  const mhCategoryLabel: Record<MakeHumanAssetCategory, string> = {
    bodies: "MakeHuman 身体素体 (bodies/)",
    skins: "MakeHuman 皮肤材质 (skins/)",
    clothes: "MakeHuman 服装 (clothes/)",
    hair: "MakeHuman 发型 (hair/)",
    eyes: "MakeHuman 眼眉五官 (eyes/)",
  };

  // Include ALL MakeHuman CC0 items first, followed by modular 3D clothing, accessories, props, and color themes
  const clothing: FavoriteClothingItem[] = [
    ...MAKEHUMAN_CATALOGUE.filter((mh) => mh.category !== "bodies" && mh.category !== "skins").map((mh) => ({
      id: `fav-mh-${mh.id}`,
      category: "clothing" as const,
      name: mh.name,
      subtitle: `${mhCategoryLabel[mh.category]} · ${mh.license}`,
      kind: "makehuman" as const,
      makehumanId: mh.id,
      makehumanCategory: mh.category,
      thumbUrl: mh.thumbPath ? getMakeHumanAssetUrl(mh.thumbPath) : undefined,
    })),
    ...AVATAR_ACCESSORIES.map((acc) => ({
      id: `fav-cloth-${acc.id}`,
      category: "clothing" as const,
      name: acc.label,
      subtitle:
        acc.slot === "clothing"
          ? "3D 服装部件"
          : acc.slot === "prop"
            ? "手持道具"
            : "头饰/背饰",
      kind: "accessory" as const,
      accessoryId: acc.id,
    })),
    ...OUTFIT_THEMES.filter((t) => t.id !== "original").map((theme) => ({
      id: `fav-theme-${theme.id}`,
      category: "clothing" as const,
      name: theme.label,
      subtitle: "服装配色染色主题",
      kind: "theme" as const,
      themeId: theme.id,
    })),
  ];

  const objects: FavoriteObjectItem[] = [
    {
      id: "fav-obj-mirror",
      category: "object",
      name: "二次元穿衣镜",
      subtitle: "落地柔光补光镜 · 换装照镜子必备",
      objectKind: "studio-mirror",
      accentHex: "#7dd3fc",
    },
    {
      id: "fav-obj-cafe",
      category: "object",
      name: "露天海景咖啡桌",
      subtitle: "带遮阳伞圆桌 · 城镇与沙滩摆设",
      objectKind: "cafe-table",
      accentHex: "#fbbf24",
    },
    {
      id: "fav-obj-sakura",
      category: "object",
      name: "樱花观赏树",
      subtitle: "二次元粉樱树 · 庭院与打卡造景",
      objectKind: "sakura-tree",
      accentHex: "#f9a8d4",
    },
    {
      id: "fav-obj-lantern",
      category: "object",
      name: "星海和风石灯笼",
      subtitle: "暖光氛围夜灯 · 适合雨夜与星空场景",
      objectKind: "star-lantern",
      accentHex: "#fcd34d",
    },
    {
      id: "fav-obj-sofa",
      category: "object",
      name: "海滩懒人沙发",
      subtitle: "挂机聊天/看海双人软座",
      objectKind: "beach-sofa",
      accentHex: "#a78bfa",
    },
    {
      id: "fav-obj-arch",
      category: "object",
      name: "海岸打卡花拱门",
      subtitle: "双人合影构图专用场景物体",
      objectKind: "photo-arch",
      accentHex: "#6ee7b7",
    },
    ...([
      { key: "_template", name: "OpenHouse 合成样板房", subtitle: "MIT · 两层合成住宅 · 无外部纹理", accentHex: "#a5b4fc" },
      { key: "stanford", name: "Stanford 住宅", subtitle: "OpenHouse 3D · 13695 Stanford Drive, Carmel IN", accentHex: "#93c5fd" },
      { key: "webster", name: "Webster 住宅", subtitle: "OpenHouse 3D · 1836 Webster Street, Palo Alto", accentHex: "#fcd34d" },
      { key: "walsh", name: "Walsh 现代别墅", subtitle: "OpenHouse 3D · 349 Walsh Rd, Atherton", accentHex: "#fdba74" },
      { key: "alpine", name: "Alpine 庄园", subtitle: "OpenHouse 3D · 805 North Alpine Drive, Beverly Hills", accentHex: "#86efac" },
    ] as const).map((house): FavoriteObjectItem => ({
      id: `fav-obj-openhouse-${house.key}`,
      category: "object",
      name: house.name,
      subtitle: house.subtitle,
      objectKind: "custom-glb",
      accentHex: house.accentHex,
      storedObject: {
        instanceId: "",
        favoriteId: `fav-obj-openhouse-${house.key}`,
        name: house.name,
        objectKind: "custom-glb",
        accentHex: house.accentHex,
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        glbUrl: `/houses/${house.key}.glb`,
        glbFileName: `${house.key}.glb`,
        walkable: true,
      },
    })),
  ];

  const landmarks: FavoriteLandmarkItem[] = [
    {
      id: "fav-lm-harbor",
      category: "landmark",
      name: "海湾主广场 (公开城镇)",
      subtitle: "星海城镇中心 · 商店与出生点",
      spaceTier: "town",
      x: 0,
      y: 0.4,
      z: 8.5,
      terrainPreset: "island",
    },
    {
      id: "fav-lm-east-cliff",
      category: "landmark",
      name: "东岸观海山崖",
      subtitle: "高处俯瞰日落海浪与拍岸白沫",
      spaceTier: "private-land",
      x: 20,
      y: 3.5,
      z: -14,
    },
    {
      id: "fav-lm-west-beach",
      category: "landmark",
      name: "西湾白沙滩",
      subtitle: "浅滩透亮海水 · 拍照打卡点",
      spaceTier: "town",
      x: -22,
      y: 0.2,
      z: 10,
    },
    {
      id: "fav-lm-alpine-peak",
      category: "landmark",
      name: "高山峡谷观景台",
      subtitle: "私人土地高地 · 适合搭雪山小屋",
      spaceTier: "private-land",
      x: -16,
      y: 5.2,
      z: -22,
      terrainPreset: "alpine-valley",
    },
  ];

  const textureSwatches: Record<string, string> = {
    sand: "#e6d2a2",
    grass: "#5c8d45",
    rock: "#75787d",
    snow: "#edf3f9",
    moss: "#4c7a48",
    sakura: "#f4b8d0",
    basalt: "#3c3b42",
    cobble: "#8b857c",
  };

  const textures: FavoriteTextureItem[] = TERRAIN_TEXTURE_PRESETS.map((tex) => ({
    id: `fav-tex-${tex.id}`,
    category: "texture",
    kind: "terrain",
    name: tex.label,
    subtitle: "地形高度层材质贴图 · 支持一键应用",
    presetId: tex.id,
    swatchHex: textureSwatches[tex.id] ?? "#64748b",
  }));

  return [...bodies, ...clothing, ...objects, ...landmarks, ...textures];
}

export const DIRECTORY_PEOPLE: DirectoryPerson[] = [
  {
    id: "person-seed-san",
    name: "Seed-san",
    handle: "@seedsan",
    role: "官方引导员",
    status: "online",
    locationName: "海湾主广场 (公开城镇)",
    locationX: 1.5,
    locationZ: 6.5,
    vrmUrl: FREE_VRM_AVATARS[0].url,
    tags: ["官方", "引导", "二次元", "seed"],
  },
  {
    id: "person-alicia",
    name: "Alicia 爱丽丝",
    handle: "@alicia_live",
    role: "二次元虚拟歌姬",
    status: "online",
    locationName: "西湾白沙滩",
    locationX: -20,
    locationZ: 9,
    vrmUrl: FREE_VRM_AVATARS[1].url,
    tags: ["歌姬", "live", "二次元", "少女", "alicia", "爱丽丝"],
  },
  {
    id: "person-yuki",
    name: "浅仓雪 Yuki",
    handle: "@yuki_tailor",
    role: "分层服装设计师",
    status: "in-room",
    locationName: "个人客厅 Room · 试衣间",
    locationX: -4,
    locationZ: 4,
    vrmUrl: FREE_VRM_AVATARS[1].url,
    tags: ["服装", "穿搭", "设计师", "换装", "yuki", "浅仓雪"],
  },
  {
    id: "person-studio-north",
    name: "Studio North",
    handle: "@studionorth",
    role: "海岛建筑与空间设计师",
    status: "online",
    locationName: "东岸观海山崖",
    locationX: 19,
    locationZ: -13,
    vrmUrl: FREE_VRM_AVATARS[0].url,
    tags: ["建筑", "地形", "土地", "设计师", "studio"],
  },
  {
    id: "person-kaito",
    name: "海斗 Kaito",
    handle: "@kaito_cam",
    role: "VR 摄影社长",
    status: "away",
    locationName: "高山峡谷观景台",
    locationX: -15,
    locationZ: -20,
    vrmUrl: FREE_VRM_AVATARS[1].url,
    tags: ["摄影", "拍照", "运镜", "海斗", "kaito"],
  },
];

export function isWorldMapAndSearchEligibleTier(tier: string): boolean {
  return tier === "town" || tier === "residential";
}

export function isHeatmapEnabledTier(tier: string): boolean {
  return tier === "town" || tier === "residential";
}

export const DIRECTORY_PLACES: DirectoryPlace[] = [
  {
    id: "place-bay-residential",
    name: "海湾住宅区 (Residential)",
    subtitle: "临海独栋宅院与邻里街区 · 支持热力榜与世界搜索",
    spaceTier: "residential",
    privacy: "Public",
    onlineCount: 19,
    romanticHeat: 86,
    friendshipHeat: 92,
    localHeat: 94,
    serverNode: "主星域节点",
    x: 16,
    y: 0.4,
    z: 14,
    terrainPreset: "island",
    tags: ["住宅区", "residential", "小区", "邻里", "街区", "独栋"],
  },
  {
    id: "place-personal-room",
    name: "我的个人房间 (Room)",
    subtitle: "免费私密 3D 客厅 · 秒进换装与密友聊天",
    spaceTier: "room",
    privacy: "Friends",
    onlineCount: 1,
    x: 0,
    y: 0.4,
    z: 6.5,
    terrainPreset: "flat-sandbox",
    tags: ["room", "房间", "个人", "私密", "换装", "挂机"],
  },
  {
    id: "place-harbor-town",
    name: "星海公开城镇 (Town)",
    subtitle: "商业街、临街公寓、试衣店与海湾广场",
    spaceTier: "town",
    privacy: "Public",
    onlineCount: 38,
    romanticHeat: 79,
    friendshipHeat: 96,
    localHeat: 91,
    serverNode: "主星域节点",
    x: 0,
    y: 0.4,
    z: 8.5,
    terrainPreset: "island",
    tags: ["town", "城镇", "公开", "广场", "海湾", "商业街", "逛街"],
  },
  {
    id: "place-east-villa",
    name: "东岸海景私人土地",
    subtitle: "自由塑形与建筑沙盒 · 日落绝佳视角",
    spaceTier: "private-land",
    privacy: "Friends+",
    onlineCount: 6,
    x: 20,
    y: 3.5,
    z: -14,
    terrainPreset: "island",
    tags: ["土地", "私人", "海景", "山崖", "日落", "宅地", "land"],
  },
  {
    id: "place-west-beach",
    name: "西湾浅滩拍照圣地",
    subtitle: "透亮浅海与拍岸白沫 · 双人合拍打卡点",
    spaceTier: "town",
    privacy: "Public",
    onlineCount: 14,
    romanticHeat: 95,
    friendshipHeat: 74,
    localHeat: 68,
    serverNode: "外部节点 · 珊瑚湾",
    x: -22,
    y: 0.2,
    z: 10,
    terrainPreset: "coastal-bay",
    tags: ["沙滩", "海滩", "浅滩", "拍照", "打卡", "西湾", "beach"],
  },
  {
    id: "place-alpine-lodge",
    name: "雪峰峡谷私人领地",
    subtitle: "高山雪顶与河谷地形 · 社团聚会与跑团基地",
    spaceTier: "private-land",
    privacy: "Invite",
    onlineCount: 4,
    x: -16,
    y: 5.2,
    z: -22,
    terrainPreset: "alpine-valley",
    tags: ["雪山", "高山", "峡谷", "私人", "社团", "跑团", "alpine"],
  },
];

export function searchPeople(query: string, people = DIRECTORY_PEOPLE): DirectoryPerson[] {
  const q = query.trim().toLowerCase();
  if (!q) return people;
  return people.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.handle.toLowerCase().includes(q) ||
      p.role.toLowerCase().includes(q) ||
      p.locationName.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q)),
  );
}

export function searchPlaces(
  query: string,
  places: DirectoryPlace[] = DIRECTORY_PLACES,
  customLandmarks: FavoriteLandmarkItem[] = [],
  options?: { includePrivate?: boolean },
): DirectoryPlace[] {
  const merged: DirectoryPlace[] = [
    ...places,
    ...customLandmarks
      .filter((lm) => !places.some((p) => p.name === lm.name))
      .map((lm) => ({
        id: `custom-place-${lm.id}`,
        name: lm.name,
        subtitle: lm.subtitle,
        spaceTier: lm.spaceTier,
        privacy: "Friends+" as const,
        onlineCount: 1,
        x: lm.x,
        y: lm.y,
        z: lm.z,
        terrainPreset: lm.terrainPreset,
        tags: ["地标", "收藏", "landmark", lm.spaceTier],
      })),
  ].filter((p) => (options?.includePrivate ? true : isWorldMapAndSearchEligibleTier(p.spaceTier)));

  const q = query.trim().toLowerCase();
  if (!q) return merged;
  return merged.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.subtitle.toLowerCase().includes(q) ||
      p.spaceTier.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q)),
  );
}

export function getPlaceHeatScore(place: DirectoryPlace, heatKind: HeatCategory | "total" = "total"): number {
  const romantic = place.romanticHeat ?? Math.min(99, place.onlineCount * 2 + 28);
  const friendship = place.friendshipHeat ?? Math.min(99, place.onlineCount * 2 + 34);
  const local = place.localHeat ?? Math.min(99, place.onlineCount * 2 + 30);
  if (heatKind === "romantic") return romantic;
  if (heatKind === "friendship") return friendship;
  if (heatKind === "local") return local;
  return Math.round((romantic + friendship + local) / 3);
}

export function rankPlacesBySort(
  places: DirectoryPlace[],
  sortBy: PlaceSortMode = "popularity",
  heatKind: HeatCategory = "romantic",
): DirectoryPlace[] {
  return [...places].sort((a, b) => {
    if (sortBy === "heat") {
      const diff = getPlaceHeatScore(b, heatKind) - getPlaceHeatScore(a, heatKind);
      if (diff !== 0) return diff;
    }
    return b.onlineCount - a.onlineCount;
  });
}

export function buildHeatLeaderboard(
  heatKind: HeatCategory = "romantic",
  places: DirectoryPlace[] = DIRECTORY_PLACES,
): DirectoryPlace[] {
  const eligible = places.filter((p) => isWorldMapAndSearchEligibleTier(p.spaceTier));
  return rankPlacesBySort(eligible, "heat", heatKind);
}

// User-creatable SL-style primitive shapes only. Legacy "tree" and "grass"
// values remain in SlPrimShape for imported-scene compatibility, not creation.
export const SL_PRIM_CATALOG: Array<{
  shape: SlPrimShape;
  label: string;
  icon: string;
  defaultColor: string;
}> = [
  { shape: "box", label: "方块 Box", icon: "🧊", defaultColor: "#e2e8f0" },
  { shape: "cylinder", label: "圆柱 Cylinder", icon: "🛢️", defaultColor: "#fbbf24" },
  { shape: "prism", label: "三棱柱 Prism", icon: "📐", defaultColor: "#6ee7b7" },
  { shape: "pyramid", label: "四棱锥 Pyramid", icon: "🔺", defaultColor: "#f87171" },
  { shape: "tetrahedron", label: "四面体 Tetrahedron", icon: "🔻", defaultColor: "#fb7185" },
  { shape: "sphere", label: "球体 Sphere", icon: "⚪", defaultColor: "#7dd3fc" },
  { shape: "hemi-sphere", label: "半球 Hemi Sphere", icon: "🌗", defaultColor: "#93c5fd" },
  { shape: "hemi-cylinder", label: "半圆柱 Hemi Cylinder", icon: "◒", defaultColor: "#fcd34d" },
  { shape: "hemi-cone", label: "半圆锥 Hemi Cone", icon: "🔻", defaultColor: "#fca5a5" },
  { shape: "hemi-pyramid", label: "半棱锥 Hemi Pyramid", icon: "🔺", defaultColor: "#fdba74" },
  { shape: "tube", label: "管道 Tube", icon: "🧪", defaultColor: "#a5b4fc" },
  { shape: "ring", label: "圆环 Ring", icon: "⭕", defaultColor: "#c4b5fd" },
  { shape: "torus", label: "环面 Torus", icon: "🍩", defaultColor: "#a78bfa" },
  { shape: "sculpt", label: "雕塑体 Sculpted", icon: "🗿", defaultColor: "#cbd5e1" },
  { shape: "cone", label: "圆锥 Cone", icon: "🔺", defaultColor: "#fb923c" },
];

function buildObjectMatrix(obj: {
  x: number;
  y: number;
  z: number;
  elevationOffset?: number;
  rotationX?: number;
  rotationY: number;
  rotationZ?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
}): THREE.Matrix4 {
  const pos = new THREE.Vector3(obj.x, obj.y + (obj.elevationOffset ?? 0), obj.z);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(obj.rotationX ?? 0, obj.rotationY, obj.rotationZ ?? 0, "XYZ"),
  );
  const base = obj.scale ?? 1;
  const scl = new THREE.Vector3(obj.scaleX ?? base, obj.scaleY ?? base, obj.scaleZ ?? base);
  return new THREE.Matrix4().compose(pos, quat, scl);
}

function buildPartLocalMatrix(part: PlacedLinkPart): THREE.Matrix4 {
  const pos = new THREE.Vector3(part.localX, part.localY, part.localZ);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(part.rotationX ?? 0, part.rotationY, part.rotationZ ?? 0, "XYZ"),
  );
  const base = part.scale ?? 1;
  const scl = new THREE.Vector3(part.scaleX ?? base, part.scaleY ?? base, part.scaleZ ?? base);
  return new THREE.Matrix4().compose(pos, quat, scl);
}

export function linkObjectsIntoRoot(
  root: PlacedWorldObject,
  children: PlacedWorldObject[],
): PlacedWorldObject {
  const rootMat = buildObjectMatrix(root);
  const rootInv = rootMat.clone().invert();
  const nextParts: PlacedLinkPart[] = [...(root.linkedParts ?? [])];

  const appendChildMatrix = (
    child: {
      instanceId?: string;
      partId?: string;
      name: string;
      objectKind: PlaceableObjectKind;
      slPrimShape?: SlPrimShape;
      slPrimParams?: SlPrimParams;
      accentHex: string;
      glow?: number;
      glbUrl?: string;
      glbFileName?: string;
      materialLayers?: ObjectMaterialLayers;
    },
    worldMat: THREE.Matrix4,
  ) => {
    const localMat = rootInv.clone().multiply(worldMat);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    localMat.decompose(pos, quat, scl);
    const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");
    nextParts.push({
      partId: child.partId ?? child.instanceId ?? `part-${Date.now().toString(36)}-${nextParts.length}`,
      name: child.name,
      objectKind: child.objectKind,
      slPrimShape: child.slPrimShape,
      slPrimParams: child.slPrimParams,
      accentHex: child.accentHex,
      localX: Number(pos.x.toFixed(4)),
      localY: Number(pos.y.toFixed(4)),
      localZ: Number(pos.z.toFixed(4)),
      rotationX: Number(euler.x.toFixed(4)),
      rotationY: Number(euler.y.toFixed(4)),
      rotationZ: Number(euler.z.toFixed(4)),
      scale: 1,
      scaleX: Number(scl.x.toFixed(4)),
      scaleY: Number(scl.y.toFixed(4)),
      scaleZ: Number(scl.z.toFixed(4)),
      glow: child.glow,
      glbUrl: child.glbUrl,
      glbFileName: child.glbFileName,
      materialLayers: child.materialLayers,
    });
  };

  for (const child of children) {
    if (child.instanceId === root.instanceId) continue;
    const childWorldMat = buildObjectMatrix(child);
    appendChildMatrix(child, childWorldMat);
    if (child.linkedParts && child.linkedParts.length > 0) {
      for (const sub of child.linkedParts) {
        const subWorldMat = childWorldMat.clone().multiply(buildPartLocalMatrix(sub));
        appendChildMatrix(sub, subWorldMat);
      }
    }
  }

  return {
    ...root,
    linkedParts: nextParts,
  };
}

function linkPartToWorldObject(
  root: PlacedWorldObject,
  part: PlacedLinkPart,
  indexSuffix: number,
): PlacedWorldObject {
  const rootMat = buildObjectMatrix(root);
  const worldMat = rootMat.clone().multiply(buildPartLocalMatrix(part));
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  worldMat.decompose(pos, quat, scl);
  const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");

  return {
    instanceId: `${part.partId}-unlink-${Date.now().toString(36)}-${indexSuffix}`,
    favoriteId: part.objectKind === "sl-prim" ? `sl-prim-${part.slPrimShape ?? "box"}` : root.favoriteId,
    name: part.name,
    objectKind: part.objectKind,
    slPrimShape: part.slPrimShape,
    slPrimParams: part.slPrimParams,
    accentHex: part.accentHex,
    x: Number(pos.x.toFixed(3)),
    y: Number(pos.y.toFixed(3)),
    z: Number(pos.z.toFixed(3)),
    elevationOffset: 0,
    rotationX: Number(euler.x.toFixed(4)),
    rotationY: Number(euler.y.toFixed(4)),
    rotationZ: Number(euler.z.toFixed(4)),
    scale: 1,
    scaleX: Number(scl.x.toFixed(3)),
    scaleY: Number(scl.y.toFixed(3)),
    scaleZ: Number(scl.z.toFixed(3)),
    walkable: root.walkable ?? true,
    glow: part.glow,
    glbUrl: part.glbUrl,
    glbFileName: part.glbFileName,
    ownerId: root.ownerId,
    perms: root.perms,
    materialLayers: part.materialLayers,
  };
}

export function unlinkAllParts(root: PlacedWorldObject): {
  updatedRoot: PlacedWorldObject;
  detachedObjects: PlacedWorldObject[];
} {
  const parts = root.linkedParts ?? [];
  const detachedObjects = parts.map((part, idx) => linkPartToWorldObject(root, part, idx));
  const { linkedParts: _removed, ...rest } = root;
  return {
    updatedRoot: rest,
    detachedObjects,
  };
}

export function unlinkSinglePart(
  root: PlacedWorldObject,
  partId: string,
): {
  updatedRoot: PlacedWorldObject;
  detachedObject: PlacedWorldObject | null;
} {
  const parts = root.linkedParts ?? [];
  const targetIdx = parts.findIndex((p) => p.partId === partId);
  if (targetIdx === -1) {
    return { updatedRoot: root, detachedObject: null };
  }
  const detachedObject = linkPartToWorldObject(root, parts[targetIdx], targetIdx);
  const remaining = parts.filter((p) => p.partId !== partId);
  if (remaining.length === 0) {
    const { linkedParts: _removed, ...rest } = root;
    return { updatedRoot: rest, detachedObject };
  }
  return {
    updatedRoot: { ...root, linkedParts: remaining },
    detachedObject,
  };
}
