import type { InventoryFolderRecord, UnifiedInventoryRecord } from "../../services/inventoryCloudApi";
import type {
  FavoriteBodyItem,
  FavoriteClothingItem,
  FavoriteItem,
  FavoriteLandmarkItem,
  FavoriteObjectItem,
  FavoriteTextureItem,
} from "./favoritesAndSearch";
import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";

export type FirestormInventoryTab = "inventory" | "recent" | "worn";
export type FirestormInventorySort = "name" | "date";

export type FirestormSystemFolderKey =
  | "animations"
  | "bodyparts"
  | "callingcards"
  | "clothing"
  | "currentoutfit"
  | "favorites"
  | "gestures"
  | "landmarks"
  | "lostandfound"
  | "myoutfits"
  | "notecards"
  | "objects"
  | "snapshots"
  | "inbox"
  | "scripts"
  | "settings"
  | "sounds"
  | "textures"
  | "trash";

export interface FirestormSystemFolderSpec {
  key: FirestormSystemFolderKey;
  label: string;
  labelZh: string;
  icon: string;
  sortOrder: number;
}

/**
 * Canonical Firestorm / Second Life system folder hierarchy derived from
 * Firestorm's `llfoldertype.cpp` and `panel_main_inventory.xml`.
 */
export const FIRESTORM_SYSTEM_FOLDERS: readonly FirestormSystemFolderSpec[] = [
  { key: "animations", label: "Animations", labelZh: "动画", icon: "🎬", sortOrder: 10 },
  { key: "bodyparts", label: "Body Parts", labelZh: "身体部件", icon: "🧍", sortOrder: 20 },
  { key: "callingcards", label: "Calling Cards", labelZh: "名片", icon: "🪪", sortOrder: 30 },
  { key: "clothing", label: "Clothing", labelZh: "服装", icon: "👕", sortOrder: 40 },
  { key: "currentoutfit", label: "Current Outfit", labelZh: "当前穿搭", icon: "✨", sortOrder: 50 },
  { key: "favorites", label: "Favorites", labelZh: "收藏夹", icon: "★", sortOrder: 60 },
  { key: "gestures", label: "Gestures", labelZh: "手势", icon: "🙌", sortOrder: 70 },
  { key: "landmarks", label: "Landmarks", labelZh: "地标", icon: "📍", sortOrder: 80 },
  { key: "lostandfound", label: "Lost And Found", labelZh: "失物招领", icon: "📦", sortOrder: 90 },
  { key: "myoutfits", label: "My Outfits", labelZh: "我的套装", icon: "👗", sortOrder: 110 },
  { key: "notecards", label: "Notecards", labelZh: "记事卡", icon: "📝", sortOrder: 120 },
  { key: "objects", label: "Objects", labelZh: "物体", icon: "🧊", sortOrder: 130 },
  { key: "snapshots", label: "Photo Album", labelZh: "相册", icon: "📷", sortOrder: 140 },
  { key: "inbox", label: "Received Items", labelZh: "收件箱", icon: "📥", sortOrder: 150 },
  { key: "scripts", label: "Scripts", labelZh: "脚本", icon: "📜", sortOrder: 160 },
  { key: "settings", label: "Settings", labelZh: "环境设置", icon: "🌤️", sortOrder: 170 },
  { key: "sounds", label: "Sounds", labelZh: "音效", icon: "🔊", sortOrder: 180 },
  { key: "textures", label: "Textures", labelZh: "贴图", icon: "🖼️", sortOrder: 190 },
  { key: "trash", label: "Trash", labelZh: "回收站", icon: "🗑️", sortOrder: 200 },
] as const;

export type FirestormItemKind =
  | "bodypart"
  | "shape"
  | "skin"
  | "clothing"
  | "object"
  | "landmark"
  | "texture"
  | "script"
  | "notecard"
  | "material"
  | "animation"
  | "gesture"
  | "sound"
  | "snapshot";

export interface FirestormInventoryItem {
  id: string;
  folderId: string;
  name: string;
  subtitle?: string;
  kind: FirestormItemKind;
  icon: string;
  source: "cloud" | "local" | "builtin";
  worn?: boolean;
  isTrashed?: boolean;
  allowCopy: boolean;
  allowModify: boolean;
  allowTransfer: boolean;
  updatedAtMs: number;
  cloudItem?: UnifiedInventoryRecord;
  favoriteItem?: FavoriteItem;
  wearableAction?: "shape" | "skin" | "base-outfit" | "accessory" | "theme";
  accessoryId?: AvatarAccessoryId;
}

export interface FirestormInventoryFolderNode {
  id: string;
  parentId: string | null;
  systemKey?: FirestormSystemFolderKey;
  cloudFolderId?: string;
  name: string;
  labelZh?: string;
  icon: string;
  isSystem: boolean;
  isDefault?: boolean;
  sortOrder: number;
  children: FirestormInventoryFolderNode[];
  items: FirestormInventoryItem[];
}

export function mapCloudFolderKeyToSystem(folderKey?: string): FirestormSystemFolderKey | null {
  const normalized = (folderKey ?? "").trim().toLowerCase();
  switch (normalized) {
    case "inrealm-decor":
    case "objects":
      return "objects";
    case "shapes":
    case "skins":
    case "bodyparts":
    case "body-parts":
      return "bodyparts";
    case "scripts":
    case "lsl":
      return "scripts";
    case "notecards":
      return "notecards";
    case "clothing":
      return "clothing";
    case "landmarks":
      return "landmarks";
    case "textures":
      return "textures";
    case "materials":
    case "material":
      return "textures";
    case "animations":
      return "animations";
    case "sounds":
      return "sounds";
    case "gestures":
    case "gesture":
      return "gestures";
    case "snapshots":
    case "photo-album":
      return "snapshots";
    case "received-items":
    case "receiveditems":
    case "inbox":
      return "inbox";
    case "lost-and-found":
    case "lostandfound":
      return "lostandfound";
    case "trash":
      return "trash";
    default:
      return null;
  }
}

export function mapCloudAssetTypeToSystemFolder(item: UnifiedInventoryRecord): FirestormSystemFolderKey {
  if (item.isTrashed) return "trash";
  switch (item.assetType) {
    case "inrealm-decor":
      return "objects";
    case "shape":
    case "skin":
      return "bodyparts";
    case "object-script":
      return "scripts";
    case "object-notecard":
      return "notecards";
    case "clothing": return "clothing";
    case "object": return "objects";
    case "landmark": return "landmarks";
    case "texture": return "textures";
    case "material": return "textures";
    case "animation": return "animations";
    case "sound": return "sounds";
    case "gesture": return "gestures";
    case "snapshot": return "snapshots";
    default:
      return "lostandfound";
  }
}

/**
 * Classifies a received SL/OpenSim product folder from its recursive contents.
 * The package folder itself is retained; this only chooses its destination.
 * Priority: Shape/Skin (Body Parts) > Clothing (even with object accessories)
 * > Objects > other/unknown (Received Items).
 */
export type ReceivedProductAssetKind =
  | "shape" | "skin" | "clothing" | "object" | "landmark" | "texture"
  | "script" | "notecard" | "material" | "animation" | "gesture" | "unknown";

export interface ReceivedProductFolderContents {
  items?: Array<{ kind?: ReceivedProductAssetKind; assetType?: string; category?: string }>;
  children?: ReceivedProductFolderContents[];
}

export function classifyReceivedProductFolder(
  folder: ReceivedProductFolderContents,
): FirestormSystemFolderKey {
  const kinds = new Set<string>();
  const visit = (node: ReceivedProductFolderContents): void => {
    for (const item of node.items ?? []) {
      // Collect every descriptor: a generic storage assetType such as
      // "inrealm-decor" must not mask its semantic category (e.g. clothing).
      for (const raw of [item.kind, item.assetType, item.category]) {
        const normalized = (raw ?? "").trim().toLowerCase().replace(/[ _]/g, "-");
        if (normalized) kinds.add(normalized);
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(folder);

  const has = (...values: string[]) => values.some((value) => kinds.has(value));
  if (has("shape", "skin", "bodypart", "body-part", "body-parts")) return "bodyparts";
  if (has("clothing", "wearable", "wearables", "shirt", "pants", "shoe", "shoes", "hair")) return "clothing";
  if (has("object", "objects", "inrealm-decor", "decor", "prim", "mesh")) return "objects";
  if (has("landmark", "landmarks")) return "landmarks";
  if (has("texture", "textures", "image", "material", "materials")) return "textures";
  if (has("gesture", "gestures") && has("animation", "animations")) return "inbox";
  if (has("gesture", "gestures")) return "gestures";
  if (has("animation", "animations")) return "animations";
  if (has("script", "object-script")) return "scripts";
  if (has("notecard", "object-notecard")) return "notecards";
  return "inbox";
}

export function formatFirestormPermissions(item: Pick<FirestormInventoryItem, "allowCopy" | "allowModify" | "allowTransfer">): string {
  const flags: string[] = [];
  if (!item.allowCopy) flags.push("no copy");
  if (!item.allowModify) flags.push("no modify");
  if (!item.allowTransfer) flags.push("no transfer");
  return flags.length > 0 ? `(${flags.join(", ")})` : "";
}

export interface BuildFirestormInventoryInput {
  cloudFolders: InventoryFolderRecord[];
  cloudItems: UnifiedInventoryRecord[];
  favorites: FavoriteItem[];
  activeVrmUrl: string | null;
  baseOutfitEquipped: boolean;
  activeOutfitTheme: OutfitThemeId;
  equippedAccessories: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  sort: FirestormInventorySort;
}

export interface BuiltFirestormInventory {
  root: FirestormInventoryFolderNode;
  allItems: FirestormInventoryItem[];
  wornItems: FirestormInventoryItem[];
  totalItemCount: number;
  totalFolderCount: number;
}

function sortItems(items: FirestormInventoryItem[], sort: FirestormInventorySort): FirestormInventoryItem[] {
  return [...items].sort((a, b) => {
    if (sort === "date") {
      if (b.updatedAtMs !== a.updatedAtMs) return b.updatedAtMs - a.updatedAtMs;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

export function buildFirestormInventoryTree(input: BuildFirestormInventoryInput): BuiltFirestormInventory {
  const {
    cloudFolders,
    cloudItems,
    favorites,
    activeVrmUrl,
    baseOutfitEquipped,
    activeOutfitTheme,
    equippedAccessories,
    equippedMakehumanIds = [],
    sort,
  } = input;

  const nodeMap = new Map<string, FirestormInventoryFolderNode>();
  const systemNodes = new Map<FirestormSystemFolderKey, FirestormInventoryFolderNode>();

  const root: FirestormInventoryFolderNode = {
    id: "fs-root",
    parentId: null,
    name: "My Inventory",
    labelZh: "我的库存",
    icon: "📂",
    isSystem: true,
    sortOrder: 0,
    children: [],
    items: [],
  };
  nodeMap.set(root.id, root);

  for (const spec of FIRESTORM_SYSTEM_FOLDERS) {
    const node: FirestormInventoryFolderNode = {
      id: `fs-sys-${spec.key}`,
      parentId: root.id,
      systemKey: spec.key,
      name: spec.label,
      labelZh: spec.labelZh,
      icon: spec.icon,
      isSystem: true,
      sortOrder: spec.sortOrder,
      children: [],
      items: [],
    };
    nodeMap.set(node.id, node);
    systemNodes.set(spec.key, node);
    root.children.push(node);
  }

  // Firestorm-style nested Shape and Skin folders under Body Parts.
  const bodyPartsNode = systemNodes.get("bodyparts")!;
  const shapesNode: FirestormInventoryFolderNode = {
    id: "fs-bodyparts-shapes", parentId: bodyPartsNode.id, name: "Shapes", labelZh: "体型",
    icon: "🧍", isSystem: true, sortOrder: 10, children: [], items: [],
  };
  const skinsNode: FirestormInventoryFolderNode = {
    id: "fs-bodyparts-skins", parentId: bodyPartsNode.id, name: "Skins", labelZh: "皮肤",
    icon: "🎨", isSystem: true, sortOrder: 20, children: [], items: [],
  };
  nodeMap.set(shapesNode.id, shapesNode);
  nodeMap.set(skinsNode.id, skinsNode);
  bodyPartsNode.children.push(shapesNode, skinsNode);

  // Map cloud folders onto Firestorm system folders or custom nested folders
  const cloudFolderIdToNodeId = new Map<string, string>();
  const customCloudFolders: InventoryFolderRecord[] = [];

  for (const cf of cloudFolders) {
    const mappedSys = cf.isSystem ? mapCloudFolderKeyToSystem(cf.folderKey) : null;
    if (mappedSys) {
      const sysNode = systemNodes.get(mappedSys);
      if (sysNode) {
        if (!sysNode.cloudFolderId) sysNode.cloudFolderId = cf.id;
        cloudFolderIdToNodeId.set(cf.id, sysNode.id);
        continue;
      }
    }
    customCloudFolders.push(cf);
  }

  for (const cf of customCloudFolders) {
    const nodeId = `fs-cloud-${cf.id}`;
    const node: FirestormInventoryFolderNode = {
      id: nodeId,
      parentId: root.id,
      cloudFolderId: cf.id,
      name: cf.name,
      icon: "📁",
      isSystem: false,
      isDefault: cf.isDefault,
      sortOrder: 500 + (cf.sortOrder || 0),
      children: [],
      items: [],
    };
    nodeMap.set(nodeId, node);
    cloudFolderIdToNodeId.set(cf.id, nodeId);
  }

  // Classify received product folders from their recursive contents, then keep
  // the original package folder and its nested hierarchy intact under the
  // appropriate SL system category. Existing custom-folder parent links win
  // when the parent is another custom folder.
  const folderById = new Map(cloudFolders.map((folder) => [folder.id, folder]));
  const childrenByParent = new Map<string, InventoryFolderRecord[]>();
  for (const folder of customCloudFolders) {
    const parent = folder.parentId ?? "";
    const children = childrenByParent.get(parent) ?? [];
    children.push(folder);
    childrenByParent.set(parent, children);
  }
  const itemsByFolder = new Map<string, UnifiedInventoryRecord[]>();
  for (const item of cloudItems) {
    if (!item.folderId) continue;
    const items = itemsByFolder.get(item.folderId) ?? [];
    items.push(item);
    itemsByFolder.set(item.folderId, items);
  }
  const folderContents = (folderId: string, seen = new Set<string>()): ReceivedProductFolderContents => {
    if (seen.has(folderId)) return {};
    seen.add(folderId);
    const childFolders = childrenByParent.get(folderId) ?? [];
    return {
      items: (itemsByFolder.get(folderId) ?? []).map((item) => ({
        kind: item.assetType === "shape" || item.assetType === "skin" ||
          item.assetType === "clothing" || item.assetType === "object" ||
          item.assetType === "landmark" || item.assetType === "texture" ||
          item.assetType === "material" || item.assetType === "animation" ||
          item.assetType === "gesture"
          ? item.assetType
          : item.assetType === "inrealm-decor" ? "object" : "unknown",
        assetType: item.assetType,
        category: item.category,
      })),
      children: childFolders.map((child) => folderContents(child.id, new Set(seen))),
    };
  };

  for (const cf of customCloudFolders) {
    const nodeId = cloudFolderIdToNodeId.get(cf.id);
    if (!nodeId) continue;
    const node = nodeMap.get(nodeId)!;
    const cloudParent = cf.parentId ? folderById.get(cf.parentId) : undefined;
    const mappedParentSystem = cloudParent?.isSystem ? mapCloudFolderKeyToSystem(cloudParent.folderKey) : null;
    const classifiedSystem = classifyReceivedProductFolder(folderContents(cf.id));
    const shouldAutoRouteReceivedFolder = mappedParentSystem === "inbox" || mappedParentSystem === "lostandfound";
    const parentNodeId = shouldAutoRouteReceivedFolder
      ? `fs-sys-${classifiedSystem}`
      : cloudFolderIdToNodeId.get(cf.parentId ?? "") ?? root.id;
    const parentNode = nodeMap.get(parentNodeId) ?? (mappedParentSystem ? systemNodes.get(mappedParentSystem) : null) ?? root;
    node.parentId = parentNode.id;
    parentNode.children.push(node);
  }

  const allItems: FirestormInventoryItem[] = [];
  const wornItems: FirestormInventoryItem[] = [];

  const pushItem = (targetNodeId: string, item: FirestormInventoryItem) => {
    const target = nodeMap.get(targetNodeId) ?? systemNodes.get("lostandfound")!;
    target.items.push(item);
    allItems.push(item);
    if (item.worn) wornItems.push(item);
  };

  // Built-in active Shape & Skin wearables in Body Parts (always editable like Firestorm)
  const builtinShape: FirestormInventoryItem = {
    id: "fs-builtin-shape",
    folderId: "fs-bodyparts-shapes",
    name: "Default Avatar Shape",
    subtitle: "Firestorm Shape",
    kind: "shape",
    icon: "🧍",
    source: "builtin",
    worn: true,
    allowCopy: true,
    allowModify: true,
    allowTransfer: false,
    updatedAtMs: Date.now(),
    wearableAction: "shape",
  };
  const builtinSkin: FirestormInventoryItem = {
    id: "fs-builtin-skin",
    folderId: "fs-bodyparts-skins",
    name: "Default Avatar Skin",
    subtitle: "Firestorm Skin",
    kind: "skin",
    icon: "🎨",
    source: "builtin",
    worn: true,
    allowCopy: true,
    allowModify: true,
    allowTransfer: false,
    updatedAtMs: Date.now(),
    wearableAction: "skin",
  };
  pushItem("fs-bodyparts-shapes", builtinShape);
  pushItem("fs-bodyparts-skins", builtinSkin);

  // Merge cloud unified inventory items
  for (const ci of cloudItems) {
    const fallbackSys = mapCloudAssetTypeToSystemFolder(ci);
    const assetSystemNodeId = ci.assetType === "shape"
      ? "fs-bodyparts-shapes"
      : ci.assetType === "skin"
        ? "fs-bodyparts-skins"
        : `fs-sys-${fallbackSys}`;
    const targetNodeId = ci.isTrashed
      ? "fs-sys-trash"
      : (ci.folderId && cloudFolderIdToNodeId.get(ci.folderId)) || assetSystemNodeId;
    const kind: FirestormItemKind =
      ci.assetType === "inrealm-decor"
        ? "object"
        : ci.assetType === "shape"
          ? "shape"
          : ci.assetType === "skin"
            ? "skin"
            : ci.assetType === "object-script"
              ? "script"
              : ci.assetType === "object-notecard"
                ? "notecard"
                : ci.assetType === "clothing"
                  ? "clothing"
                  : ci.assetType === "landmark"
                    ? "landmark"
                    : ci.assetType === "texture"
                      ? "texture"
                      : ci.assetType === "material"
                        ? "texture"
                        : ci.assetType === "animation"
                          ? "animation"
                          : ci.assetType === "gesture"
                            ? "gesture"
                            : ci.assetType === "sound"
                              ? "sound"
                              : ci.assetType === "snapshot"
                                ? "snapshot"
                                : ci.assetType === "object"
                                  ? "object"
                                  : "object";
    const icon =
      ci.isTrashed
        ? "🗑️"
        : ci.assetType === "inrealm-decor"
          ? "🧊"
          : ci.assetType === "shape"
            ? "🧍"
            : ci.assetType === "skin"
              ? "🎨"
              : ci.assetType === "object-script"
                ? "📜"
                : ci.assetType === "object-notecard"
                  ? "📝"
                  : ci.assetType === "clothing"
                    ? "👕"
                    : ci.assetType === "landmark"
                      ? "📍"
                      : ci.assetType === "texture" || ci.assetType === "material"
                        ? "🖼️"
                        : ci.assetType === "animation"
                            ? "🎬"
                            : ci.assetType === "sound"
                              ? "🔊"
                              : ci.assetType === "gesture"
                                ? "🙌"
                                : ci.assetType === "snapshot"
                                  ? "📷"
                                  : "📦";

    pushItem(targetNodeId, {
      id: `cloud:${ci.assetType}:${ci.id}`,
      folderId: targetNodeId,
      name: ci.name,
      subtitle: [ci.format?.toUpperCase(), ci.size ? `${(ci.size / 1024 / 1024).toFixed(1)} MB` : null]
        .filter(Boolean)
        .join(" · "),
      kind,
      icon,
      source: "cloud",
      isTrashed: ci.isTrashed,
      allowCopy: ci.allowCopy,
      allowModify: ci.allowModify,
      allowTransfer: ci.allowTransfer,
      updatedAtMs: Date.parse(ci.updatedAt) || Date.parse(ci.createdAt) || 0,
      cloudItem: ci,
    });
  }

  // Merge local favorites (Bodies, Clothing, Objects, Landmarks, Textures) into Firestorm system folders
  const baseTs = Date.now() - 1000;
  favorites.forEach((fav, idx) => {
    const updatedAtMs = baseTs - idx * 10;
    if (fav.category === "body") {
      const body = fav as FavoriteBodyItem;
      const isSkin = body.kind === "skin";
      const worn = isSkin
        ? equippedMakehumanIds.includes(body.makehumanId ?? "")
        : Boolean(body.vrmUrl && activeVrmUrl === body.vrmUrl);
      const bodyFolderId = isSkin ? "fs-bodyparts-skins" : "fs-bodyparts-shapes";
      pushItem(bodyFolderId, {
        id: `local:${fav.id}`,
        folderId: bodyFolderId,
        name: fav.name,
        subtitle: fav.subtitle,
        kind: isSkin ? "skin" : "bodypart",
        icon: isSkin ? "🎨" : "🧍",
        source: "local",
        worn,
        allowCopy: true,
        allowModify: true,
        allowTransfer: false,
        updatedAtMs,
        favoriteItem: fav,
      });
    } else if (fav.category === "clothing") {
      const cloth = fav as FavoriteClothingItem;
      const worn =
        cloth.kind === "makehuman"
          ? equippedMakehumanIds.includes(cloth.makehumanId ?? "")
          : cloth.kind === "theme"
            ? activeOutfitTheme === cloth.themeId && cloth.themeId !== "original"
            : cloth.accessoryId
              ? equippedAccessories.includes(cloth.accessoryId)
              : false;
      pushItem("fs-sys-clothing", {
        id: `local:${fav.id}`,
        folderId: "fs-sys-clothing",
        name: fav.name,
        subtitle: fav.subtitle,
        kind: "clothing",
        icon: "👕",
        source: "local",
        worn,
        allowCopy: true,
        allowModify: true,
        allowTransfer: false,
        updatedAtMs,
        favoriteItem: fav,
      });
    } else if (fav.category === "object") {
      const obj = fav as FavoriteObjectItem;
      pushItem("fs-sys-objects", {
        id: `local:${fav.id}`,
        folderId: "fs-sys-objects",
        name: obj.name,
        subtitle: obj.subtitle,
        kind: "object",
        icon: "🧊",
        source: "local",
        allowCopy: true,
        allowModify: true,
        allowTransfer: true,
        updatedAtMs,
        favoriteItem: fav,
      });
    } else if (fav.category === "landmark") {
      const lm = fav as FavoriteLandmarkItem;
      pushItem("fs-sys-landmarks", {
        id: `local:${fav.id}`,
        folderId: "fs-sys-landmarks",
        name: lm.name,
        subtitle: lm.subtitle,
        kind: "landmark",
        icon: "📍",
        source: "local",
        allowCopy: true,
        allowModify: true,
        allowTransfer: true,
        updatedAtMs,
        favoriteItem: fav,
      });
    } else if (fav.category === "texture") {
      const tex = fav as FavoriteTextureItem;
      pushItem("fs-sys-textures", {
        id: `local:${fav.id}`,
        folderId: "fs-sys-textures",
        name: tex.name,
        subtitle: tex.subtitle,
        kind: "texture",
        icon: "🖼️",
        source: "local",
        allowCopy: true,
        allowModify: true,
        allowTransfer: true,
        updatedAtMs,
        favoriteItem: fav,
      });
    }
  });

  if (baseOutfitEquipped) {
    const baseOutfitItem: FirestormInventoryItem = {
      id: "fs-builtin-base-outfit",
      folderId: "fs-sys-currentoutfit",
      name: "Base Outfit",
      subtitle: "System Layer",
      kind: "clothing",
      icon: "👕",
      source: "builtin",
      worn: true,
      allowCopy: true,
      allowModify: true,
      allowTransfer: false,
      updatedAtMs: Date.now(),
      wearableAction: "base-outfit",
    };
    wornItems.push(baseOutfitItem);
  }

  // Mirror currently worn items into Firestorm's "Current Outfit" folder (like SL/Firestorm COF links)
  const cofNode = systemNodes.get("currentoutfit")!;
  cofNode.items = wornItems.map((item) => ({
    ...item,
    id: `cof:${item.id}`,
    folderId: cofNode.id,
  }));

  // Sort folder children & items recursively
  const sortTree = (node: FirestormInventoryFolderNode) => {
    node.children.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      if (a.isSystem && b.isSystem && a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    node.items = sortItems(node.items, sort);
    for (const child of node.children) sortTree(child);
  };
  sortTree(root);

  const countFolders = (node: FirestormInventoryFolderNode): number =>
    1 + node.children.reduce((acc, child) => acc + countFolders(child), 0);

  return {
    root,
    allItems: sortItems(allItems, sort),
    wornItems,
    totalItemCount: allItems.length,
    totalFolderCount: countFolders(root) - 1, // exclude virtual root
  };
}
