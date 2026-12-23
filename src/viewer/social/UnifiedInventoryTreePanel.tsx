import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentAppLanguage, t, type AppLanguage } from "../../i18n";
import { LandmarkPreviewCard } from "../ui/LandmarkPreviewCard";
import { OPEN_APPEARANCE_FLOATER_EVENT } from "../avatar/SlShapeAndSkinEditor";
import {
  APPEARANCE_EDIT_WEARABLE_EVENT,
  APPEARANCE_WEARABLES_CHANGED_EVENT,
  WEAR_APPEARANCE_EVENT,
  deleteAppearanceWearable,
  loadAppearanceWearables,
  saveAppearanceWearable,
  type AppearanceWearable,
} from "../avatar/appearanceWearables";
import {
  DT_FAVORITE_ID,
  encodeFavoriteObjectDrag,
  encodeUnifiedDecorDrag,
} from "../ui/inventoryDropPayload";
import {
  createInventoryFolder,
  downloadUnifiedInventoryAsset,
  listInventoryFolders,
  listUnifiedInventory,
  moveUnifiedInventoryItem,
  type InventoryFolderRecord,
  type UnifiedInventoryRecord,
} from "../../services/inventoryCloudApi";
import type {
  FavoriteBodyItem,
  FavoriteClothingItem,
  FavoriteItem,
  FavoriteLandmarkItem,
  FavoriteObjectItem,
  FavoriteTextureItem,
} from "./favoritesAndSearch";
import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { TerrainPreset } from "../terrain/terrainEngine";
import type { TerrainTexturePresetId } from "../terrain/terrainTextures";
import {
  deleteOutfitPreset,
  loadSavedOutfits,
  makeOutfitPreviewDataUrl,
  saveOutfitPreset,
  updateOutfitPresetPreview,
  validateOutfitCompatibility,
  type SavedOutfitPreset,
} from "./outfitPresetsStore";
import {
  buildFirestormInventoryTree,
  formatFirestormPermissions,
  type FirestormInventoryFolderNode,
  type FirestormInventoryItem,
  type FirestormInventorySort,
  type FirestormInventoryTab,
  type FirestormItemKind,
} from "./firestormInventorySchema";

export interface UnifiedInventoryTreePanelProps {
  favorites?: FavoriteItem[];
  activeVrmUrl?: string | null;
  baseOutfitEquipped?: boolean;
  activeOutfitTheme?: OutfitThemeId;
  equippedAccessories?: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  onApplyBody?: (item: FavoriteBodyItem) => void;
  onApplyClothing?: (item: FavoriteClothingItem) => void;
  onRezObject?: (item: FavoriteObjectItem) => void;
  onRezDecor?: (item: UnifiedInventoryRecord) => void;
  onTeleportToLandmark?: (
    x: number,
    z: number,
    label: string,
    terrainPreset?: TerrainPreset,
    spaceTier?: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox",
  ) => void;
  onSaveCurrentLandmark?: (name: string) => void;
  onApplyTexture?: (layerIndex: 0 | 1 | 2 | 3, presetId: TerrainTexturePresetId, label: string) => void;
  onToggleBaseOutfit?: () => void;
  onUnequipAll?: () => void;
  onRemoveFavorite?: (id: string) => void;
  onApplyOutfitPreset?: (preset: SavedOutfitPreset) => void;
  onCaptureOutfitPreview?: () => string | null;
  /** Capture the 3D scene as a landmark preview image. */
  onCaptureLandmarkPreview?: () => string | null;
  /** Requested category from menu shortcuts (opens Inventory filtered to that kind). */
  requestedKindFilter?: "object" | "landmark" | "bodypart" | "clothing" | "texture" | null;
  uiLanguage?: AppLanguage;
}

const FS_BTN: React.CSSProperties = {
  background: "#323230",
  color: "#e2e2de",
  border: "1px solid #4d4d48",
  borderRadius: 3,
  fontSize: 11,
  padding: "3px 7px",
  cursor: "pointer",
  lineHeight: 1.25,
};

function matchesFilter(
  item: FirestormInventoryItem,
  query: string,
  kindFilter: "all" | FirestormItemKind,
): boolean {
  if (kindFilter !== "all" && item.kind !== kindFilter) return false;
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    item.name.toLowerCase().includes(q) ||
    (item.subtitle?.toLowerCase().includes(q) ?? false) ||
    item.kind.includes(q)
  );
}

function collectAllFolderIds(node: FirestormInventoryFolderNode): string[] {
  const ids = [node.id];
  for (const child of node.children) ids.push(...collectAllFolderIds(child));
  return ids;
}

function folderHasMatch(
  node: FirestormInventoryFolderNode,
  query: string,
  kindFilter: "all" | FirestormItemKind,
): boolean {
  if (!query && kindFilter === "all") return true;
  if (query && kindFilter === "all" && node.name.toLowerCase().includes(query.toLowerCase())) return true;
  if (node.items.some((item) => matchesFilter(item, query, kindFilter))) return true;
  return node.children.some((child) => folderHasMatch(child, query, kindFilter));
}

function countFolderItemsRecursive(node: FirestormInventoryFolderNode): number {
  return node.items.length + node.children.reduce((acc, c) => acc + countFolderItemsRecursive(c), 0);
}

export function UnifiedInventoryTreePanel({
  favorites = [],
  activeVrmUrl = null,
  baseOutfitEquipped = false,
  activeOutfitTheme = "original",
  equippedAccessories = [],
  equippedMakehumanIds = [],
  onApplyBody,
  onApplyClothing,
  onRezObject,
  onRezDecor,
  onTeleportToLandmark,
  onSaveCurrentLandmark,
  onApplyTexture,
  onToggleBaseOutfit,
  onUnequipAll,
  onRemoveFavorite,
  onApplyOutfitPreset,
  onCaptureOutfitPreview,
  onCaptureLandmarkPreview,
  requestedKindFilter = null,
  uiLanguage,
}: UnifiedInventoryTreePanelProps = {}) {
  const isZh = (uiLanguage ?? getCurrentAppLanguage()) === "zh-CN";
  const [cloudFolders, setCloudFolders] = useState<InventoryFolderRecord[]>([]);
  const [cloudItems, setCloudItems] = useState<UnifiedInventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloudError, setCloudError] = useState("");
  const [busy, setBusy] = useState(false);
  const [movingId, setMovingId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");

  // Authentic Firestorm Inventory UI state
  const [activeTab, setActiveTab] = useState<FirestormInventoryTab>("inventory");
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | FirestormItemKind>(
    () => requestedKindFilter ?? "all",
  );
  const [sortMode, setSortMode] = useState<FirestormInventorySort>("name");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(["fs-root", "fs-sys-bodyparts", "fs-sys-clothing", "fs-sys-objects", "fs-sys-landmarks"]),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedFolderNode, setSelectedFolderNode] = useState<FirestormInventoryFolderNode | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [appearanceWearables, setAppearanceWearables] = useState<AppearanceWearable[]>([]);

  useEffect(() => {
    let active = true;
    const reload = () => {
      void loadAppearanceWearables().then((list) => {
        if (active) setAppearanceWearables(list);
      });
    };
    reload();
    window.addEventListener(APPEARANCE_WEARABLES_CHANGED_EVENT, reload);
    return () => {
      active = false;
      window.removeEventListener(APPEARANCE_WEARABLES_CHANGED_EVENT, reload);
    };
  }, []);

  const allLandmarks = useMemo(
    () => favorites.filter((item): item is FavoriteLandmarkItem => item.category === "landmark"),
    [favorites],
  );

  // Firestorm bottom toolbar menus & inline dialogs
  const [openMenu, setOpenMenu] = useState<"gear" | "add" | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingLandmark, setCreatingLandmark] = useState(false);
  const [newLandmarkName, setNewLandmarkName] = useState("");
  const [moveTargetFolderId, setMoveTargetFolderId] = useState("");
  const [previewTexture, setPreviewTexture] = useState<FavoriteTextureItem | null>(null);
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfitPreset[]>(() => loadSavedOutfits());
  const [outfitNotice, setOutfitNotice] = useState("");
  const outfitPreviewInputRef = useRef<HTMLInputElement | null>(null);
  const [outfitPreviewTargetId, setOutfitPreviewTargetId] = useState<string | null>(null);

  const capturePresetPreview = useCallback((): string | null => {
    try {
      return onCaptureOutfitPreview?.() ?? null;
    } catch {
      return null;
    }
  }, [onCaptureOutfitPreview]);

  const handleOutfitPreviewFile = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetId = outfitPreviewTargetId;
    event.target.value = "";
    if (!file || !targetId || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const image = new Image();
      image.onload = () => {
        try {
          const source = document.createElement("canvas");
          source.width = Math.max(1, image.naturalWidth);
          source.height = Math.max(1, image.naturalHeight);
          source.getContext("2d")?.drawImage(image, 0, 0);
          const url = makeOutfitPreviewDataUrl(source);
          if (!url) {
            setOutfitNotice(isZh ? "预览图过大或格式不支持。" : "Preview image is too large or unsupported.");
            return;
          }
          setSavedOutfits(updateOutfitPresetPreview(targetId, url));
          setOutfitNotice(isZh ? "已更新穿搭预览图。" : "Outfit preview updated.");
        } catch {
          setOutfitNotice(isZh ? "无法读取预览图。" : "Could not read preview image.");
        }
      };
      image.onerror = () => setOutfitNotice(isZh ? "无法读取预览图。" : "Could not read preview image.");
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }, [isZh, outfitPreviewTargetId]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item?: FirestormInventoryItem;
    folder?: FirestormInventoryFolderNode;
  } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setCloudError("");
    try {
      const [nextFolders, nextItems] = await Promise.all([listInventoryFolders(), listUnifiedInventory()]);
      setCloudFolders(nextFolders);
      setCloudItems(nextItems);
    } catch (cause) {
      setCloudError(cause instanceof Error ? cause.message : t("无法读取云端库存。"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!requestedKindFilter) return;
    setKindFilter(requestedKindFilter);
    const folderByKind: Record<typeof requestedKindFilter, string> = {
      bodypart: "fs-sys-bodyparts",
      clothing: "fs-sys-clothing",
      object: "fs-sys-objects",
      landmark: "fs-sys-landmarks",
      texture: "fs-sys-textures",
    };
    const folderId = folderByKind[requestedKindFilter];
    if (folderId) setExpandedIds((prev) => new Set(prev).add(folderId));
    setSelectedFolderNode(null);
    setSelectedLandmarkId(null);
  }, [requestedKindFilter]);

  useEffect(() => {
    const closeMenus = () => {
      setContextMenu(null);
      setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setContextMenu(null);
        setOpenMenu(null);
        setPreviewTexture(null);
      }
    };
    window.addEventListener("click", closeMenus);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", closeMenus);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const inventory = useMemo(
    () =>
      buildFirestormInventoryTree({
        cloudFolders,
        cloudItems,
        favorites,
        activeVrmUrl,
        baseOutfitEquipped,
        activeOutfitTheme,
        equippedAccessories,
        equippedMakehumanIds,
        appearanceWearables,
        sort: sortMode,
      }),
    [
      cloudFolders,
      cloudItems,
      favorites,
      activeVrmUrl,
      baseOutfitEquipped,
      activeOutfitTheme,
      equippedAccessories,
      equippedMakehumanIds,
      appearanceWearables,
      sortMode,
    ],
  );

  const showcaseLandmarks = useMemo(() => {
    if (activeTab !== "inventory") return [];
    if (selectedLandmarkId) {
      const picked = allLandmarks.find((l) => l.id === selectedLandmarkId);
      return picked ? [picked] : [];
    }
    if (kindFilter === "landmark" || selectedFolderNode?.systemKey === "landmarks") {
      return allLandmarks.slice(0, 12);
    }
    return [];
  }, [activeTab, selectedLandmarkId, allLandmarks, kindFilter, selectedFolderNode]);

  const toggleExpand = (folderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(collectAllFolderIds(inventory.root)));
  const collapseAll = () => setExpandedIds(new Set(["fs-root"]));

  const openAppearance = (mode: "shape" | "skin") => {
    window.dispatchEvent(new CustomEvent(OPEN_APPEARANCE_FLOATER_EVENT, { detail: { mode } }));
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name || busy) return;
    setBusy(true);
    setCloudError("");
    try {
      const parentCloudId = selectedFolderNode?.cloudFolderId;
      await createInventoryFolder(name, parentCloudId);
      setNewFolderName("");
      setCreatingFolder(false);
      await refresh();
    } catch (cause) {
      setCloudError(cause instanceof Error ? cause.message : t("创建文件夹失败。"));
    } finally {
      setBusy(false);
    }
  };

  const handleMoveCloudItem = async (item: UnifiedInventoryRecord, folderId: string) => {
    if (!folderId || movingId) return;
    setMovingId(item.id);
    setCloudError("");
    try {
      await moveUnifiedInventoryItem(item.assetType, item.id, folderId);
      setMoveTargetFolderId("");
      await refresh();
    } catch (cause) {
      setCloudError(cause instanceof Error ? cause.message : t("移动库存项目失败。"));
    } finally {
      setMovingId("");
    }
  };

  const handleDownloadCloudItem = async (item: UnifiedInventoryRecord) => {
    if (downloadingId) return;
    setDownloadingId(item.id);
    setCloudError("");
    try {
      const blob = await downloadUnifiedInventoryAsset(item);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        item.fileName || item.name + (item.assetType === "skin" ? ".imskin" : item.format ? "." + item.format : "");
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setCloudError(cause instanceof Error ? cause.message : t("下载云端资产失败。"));
    } finally {
      setDownloadingId("");
    }
  };

  const handleRestoreCloudItem = async (item: UnifiedInventoryRecord) => {
    const key =
      item.assetType === "inrealm-decor"
        ? "inrealm-decor"
        : item.assetType === "shape"
          ? "shapes"
          : item.assetType === "skin"
            ? "skins"
            : item.assetType === "object-script"
              ? "scripts"
              : "notecards";
    const target = cloudFolders.find((f) => f.folderKey === key);
    if (target) await handleMoveCloudItem(item, target.id);
  };

  const handleMoveToTrash = async (item: UnifiedInventoryRecord) => {
    const trashFolder = cloudFolders.find((f) => f.folderKey === "trash");
    if (trashFolder) await handleMoveCloudItem(item, trashFolder.id);
  };

  const openAppearanceWearable = (item: FirestormInventoryItem, mode: "shape" | "skin") => {
    if (item.appearanceWearableId) {
      window.dispatchEvent(
        new CustomEvent(APPEARANCE_EDIT_WEARABLE_EVENT, { detail: { mode, id: item.appearanceWearableId } }),
      );
    }
    openAppearance(mode);
  };

  const handlePrimaryItemAction = (item: FirestormInventoryItem) => {
    if (item.appearanceWearableId) {
      const wearable = appearanceWearables.find((w) => w.id === item.appearanceWearableId);
      if (wearable) {
        window.dispatchEvent(new CustomEvent(WEAR_APPEARANCE_EVENT, { detail: { wearable } }));
        void saveAppearanceWearable({ ...wearable, worn: true });
        return;
      }
    }
    if (item.wearableAction === "shape") {
      openAppearance("shape");
      return;
    }
    if (item.wearableAction === "skin") {
      openAppearance("skin");
      return;
    }
    if (item.wearableAction === "base-outfit") {
      onToggleBaseOutfit?.();
      return;
    }
    if (item.cloudItem) {
      if (item.cloudItem.assetType === "inrealm-decor" && !item.cloudItem.isTrashed) {
        onRezDecor?.(item.cloudItem);
      } else if (item.cloudItem.assetType === "shape") {
        openAppearance("shape");
      } else if (item.cloudItem.assetType === "skin") {
        openAppearance("skin");
      }
      return;
    }
    const fav = item.favoriteItem;
    if (!fav) return;
    if (fav.category === "body") onApplyBody?.(fav);
    else if (fav.category === "clothing") onApplyClothing?.(fav);
    else if (fav.category === "object") onRezObject?.(fav);
    else if (fav.category === "landmark") {
      onTeleportToLandmark?.(fav.x, fav.z, fav.name, fav.terrainPreset, fav.spaceTier);
    } else if (fav.category === "texture") {
      setPreviewTexture(fav);
    }
  };

  const isDraggableObject = (item: FirestormInventoryItem): boolean => {
    if (item.isTrashed) return false;
    if (item.cloudItem && item.cloudItem.assetType === "inrealm-decor" && Boolean(item.cloudItem.assetUrl)) {
      return true;
    }
    return item.favoriteItem?.category === "object";
  };

  const handleItemDragStart = (event: React.DragEvent, item: FirestormInventoryItem) => {
    if (item.cloudItem && item.cloudItem.assetType === "inrealm-decor" && item.cloudItem.assetUrl) {
      const encoded = encodeUnifiedDecorDrag({
        id: item.cloudItem.id,
        name: item.cloudItem.name,
        assetUrl: item.cloudItem.assetUrl,
        fileName: item.cloudItem.fileName || `${item.cloudItem.name}.glb`,
      });
      event.dataTransfer.setData(encoded.mime, encoded.payload);
      event.dataTransfer.setData("text/plain", encoded.plain);
      event.dataTransfer.effectAllowed = "copy";
      return;
    }
    if (item.favoriteItem?.category === "object") {
      const encoded = encodeFavoriteObjectDrag(item.favoriteItem);
      event.dataTransfer.setData(DT_FAVORITE_ID, encoded.favoriteId);
      event.dataTransfer.setData(encoded.mime, encoded.payload);
      event.dataTransfer.setData("text/plain", encoded.plain);
      event.dataTransfer.effectAllowed = "copy";
    }
  };

  const folderLabel = (node: FirestormInventoryFolderNode) =>
    isZh && node.labelZh ? node.labelZh : node.name;

  const renderItemRow = (item: FirestormInventoryItem, depth: number) => {
    const selected = selectedId === item.id;
    const draggable = isDraggableObject(item);
    const perms = formatFirestormPermissions(item);

    return (
      <div
        key={item.id}
        role="treeitem"
        aria-selected={selected}
        draggable={draggable}
        onDragStart={(e) => handleItemDragStart(e, item)}
        onClick={() => {
          setSelectedId(item.id);
          setSelectedFolderNode(null);
          setSelectedLandmarkId(item.favoriteItem?.category === "landmark" ? item.favoriteItem.id : null);
        }}
        onDoubleClick={() => handlePrimaryItemAction(item)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setSelectedId(item.id);
          setContextMenu({ x: e.clientX, y: e.clientY, item });
        }}
        title={
          draggable
            ? isZh
              ? "拖拽到 3D 场景放置，或双击摆放"
              : "Drag into 3D scene or double-click to Rez"
            : isZh
              ? "双击执行默认操作，右键打开菜单"
              : "Double-click to use, right-click for options"
        }
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          padding: "2px 6px",
          paddingLeft: 8 + depth * 14,
          minHeight: 23,
          fontSize: 11.5,
          color: item.worn ? "#f8fafc" : "#d4d4cf",
          fontWeight: item.worn ? 600 : 400,
          background: selected ? "#3c4b7a" : "transparent",
          borderRadius: 2,
          cursor: draggable ? "grab" : "pointer",
          userSelect: "none",
        }}
      >
        <span aria-hidden="true" style={{ fontSize: 12, width: 15, textAlign: "center", flexShrink: 0 }}>
          {item.icon}
        </span>
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {item.name}
          {item.worn && (
            <span style={{ color: "#86efac", fontSize: 10, marginLeft: 5, fontWeight: 500 }}>
              {isZh ? "(已穿戴)" : "(worn)"}
            </span>
          )}
          {perms && (
            <span style={{ color: "#94a3b8", fontSize: 10, marginLeft: 4, fontWeight: 400 }}>
              {perms}
            </span>
          )}
        </span>

        {/* Inline quick action on selected row */}
        {selected && (
          <span
            style={{ display: "inline-flex", gap: 3, flexShrink: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            {item.kind === "shape" && (
              <button type="button" style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }} onClick={() => openAppearanceWearable(item, "shape")}>
                {isZh ? "编辑" : "Edit"}
              </button>
            )}
            {item.kind === "skin" && (
              <button type="button" style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }} onClick={() => openAppearanceWearable(item, "skin")}>
                {isZh ? "编辑" : "Edit"}
              </button>
            )}
            {item.appearanceWearableId && !item.worn && (
              <button type="button" style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10, background: "#3b5998" }} onClick={() => handlePrimaryItemAction(item)}>
                {isZh ? "穿戴" : "Wear"}
              </button>
            )}
            {item.appearanceWearableId && (
              <button
                type="button"
                title={isZh ? "从物品栏删除" : "Delete from Inventory"}
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10, color: "#fca5a5" }}
                onClick={() => { void deleteAppearanceWearable(item.appearanceWearableId!); }}
              >
                ×
              </button>
            )}
            {draggable && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10, background: "#3b5998", borderColor: "#64748b" }}
                onClick={() => handlePrimaryItemAction(item)}
              >
                {isZh ? "摆放" : "Rez"}
              </button>
            )}
            {(item.kind === "bodypart" || item.kind === "clothing") && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }}
                onClick={() => handlePrimaryItemAction(item)}
              >
                {item.worn ? (isZh ? "脱下" : "Detach") : isZh ? "穿戴" : "Wear"}
              </button>
            )}
            {item.kind === "landmark" && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }}
                onClick={() => handlePrimaryItemAction(item)}
              >
                {isZh ? "传送" : "TP"}
              </button>
            )}
            {item.kind === "texture" && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }}
                onClick={() => handlePrimaryItemAction(item)}
              >
                {isZh ? "预览" : "View"}
              </button>
            )}
            {item.cloudItem?.isTrashed && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }}
                disabled={movingId === item.cloudItem.id}
                onClick={() => void handleRestoreCloudItem(item.cloudItem!)}
              >
                {isZh ? "恢复" : "Restore"}
              </button>
            )}
            {item.cloudItem && (item.cloudItem.assetType === "shape" || item.cloudItem.assetType === "skin") && (
              <button
                type="button"
                style={{ ...FS_BTN, padding: "1px 5px", fontSize: 10 }}
                disabled={downloadingId === item.cloudItem.id}
                onClick={() => void handleDownloadCloudItem(item.cloudItem!)}
              >
                {downloadingId === item.cloudItem.id ? "…" : isZh ? "下载" : "DL"}
              </button>
            )}
          </span>
        )}
      </div>
    );
  };

  const renderFolderNode = (node: FirestormInventoryFolderNode, depth: number) => {
    const hasFilter = Boolean(query.trim()) || kindFilter !== "all";
    if (hasFilter && depth > 0 && !folderHasMatch(node, query.trim(), kindFilter)) {
      return null;
    }
    const isExpanded = hasFilter ? true : expandedIds.has(node.id);
    const isSelected = selectedId === node.id;
    const totalCount = countFolderItemsRecursive(node);
    const visibleItems = node.items.filter((item) => matchesFilter(item, query.trim(), kindFilter));

    return (
      <div key={node.id} role="group">
        <div
          role="treeitem"
          aria-expanded={isExpanded}
          aria-selected={isSelected}
          onClick={() => {
            setSelectedId(node.id);
            setSelectedFolderNode(node);
            setSelectedLandmarkId(null);
            toggleExpand(node.id);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setSelectedId(node.id);
            setSelectedFolderNode(node);
            setContextMenu({ x: e.clientX, y: e.clientY, folder: node });
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: "2px 6px",
            paddingLeft: 4 + depth * 14,
            minHeight: 23,
            fontSize: 11.5,
            fontWeight: depth === 0 ? 700 : 500,
            color: isSelected ? "#ffffff" : depth === 0 ? "#f1f5f9" : "#d8d8d2",
            background: isSelected ? "#3c4b7a" : "transparent",
            borderRadius: 2,
            cursor: "pointer",
            userSelect: "none",
          }}
        >
          <span
            aria-hidden="true"
            style={{ width: 12, textAlign: "center", fontSize: 10, color: "#94a3b8", flexShrink: 0 }}
          >
            {node.children.length > 0 || node.items.length > 0 ? (isExpanded ? "▾" : "▸") : "·"}
          </span>
          <span aria-hidden="true" style={{ fontSize: 12, width: 15, textAlign: "center", flexShrink: 0 }}>
            {node.icon}
          </span>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {folderLabel(node)}
          </span>
          {totalCount > 0 && (
            <span style={{ fontSize: 10, color: isSelected ? "#cbd5e1" : "#787872", flexShrink: 0 }}>
              ({totalCount})
            </span>
          )}
        </div>

        {isExpanded && (
          <div>
            {node.children.map((child) => renderFolderNode(child, depth + 1))}
            {visibleItems.map((item) => renderItemRow(item, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const recentItems = useMemo(() => {
    const q = query.trim();
    return [...inventory.allItems]
      .filter((item) => !item.isTrashed && matchesFilter(item, q, kindFilter))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [inventory.allItems, query, kindFilter]);

  const filteredWornItems = useMemo(() => {
    const q = query.trim();
    return inventory.wornItems.filter((item) => matchesFilter(item, q, kindFilter));
  }, [inventory.wornItems, query, kindFilter]);

  const selectedCloudItem = useMemo(
    () => inventory.allItems.find((i) => i.id === selectedId)?.cloudItem ?? null,
    [inventory.allItems, selectedId],
  );

  return (
    <section
      aria-label={t("Inventory")}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        background: "#242423",
        border: "1px solid #3f3f3a",
        borderRadius: 6,
        padding: 8,
        color: "#e2e2de",
        minHeight: 360,
        position: "relative",
      }}
    >
      {/* 1. Firestorm Filter & Collapse/Expand Row (panel_main_inventory.xml) */}
      <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isZh ? "筛选库存 (Filter Inventory)…" : "Filter Inventory…"}
            aria-label={isZh ? "筛选库存" : "Filter Inventory"}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "#161615",
              color: "#f1f5f9",
              border: "1px solid #4a4a44",
              borderRadius: 3,
              padding: "4px 22px 4px 7px",
              fontSize: 11.5,
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={isZh ? "清空筛选" : "Clear filter"}
              style={{
                position: "absolute",
                right: 4,
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                fontSize: 12,
                padding: "0 3px",
              }}
            >
              ×
            </button>
          )}
        </div>
        <button
          type="button"
          style={FS_BTN}
          onClick={collapseAll}
          title={isZh ? "折叠全部文件夹" : "Collapse all folders"}
        >
          {isZh ? "折叠" : "Collapse"}
        </button>
        <button
          type="button"
          style={FS_BTN}
          onClick={expandAll}
          title={isZh ? "展开全部文件夹" : "Expand all folders"}
        >
          {isZh ? "展开" : "Expand"}
        </button>
      </div>

      {/* 2. Firestorm Type Filter & Sort Row */}
      <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
        <select
          aria-label={isZh ? "按类型筛选" : "Filter by type"}
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as "all" | FirestormItemKind)}
          style={{
            flex: 1,
            background: "#1c1c1b",
            color: "#d8d8d2",
            border: "1px solid #4a4a44",
            borderRadius: 3,
            padding: "3px 6px",
            fontSize: 11,
          }}
        >
          <option value="all">{isZh ? "全部类型 (All Types)" : "All Types"}</option>
          <option value="bodypart">{isZh ? "身体部件 (Body Parts)" : "Body Parts"}</option>
          <option value="shape">{isZh ? "体型 (Shapes)" : "Shapes"}</option>
          <option value="skin">{isZh ? "皮肤 (Skins)" : "Skins"}</option>
          <option value="clothing">{isZh ? "服装 (Clothing)" : "Clothing"}</option>
          <option value="object">{isZh ? "物体 (Objects)" : "Objects"}</option>
          <option value="landmark">{isZh ? "地标 (Landmarks)" : "Landmarks"}</option>
          <option value="texture">{isZh ? "贴图 (Textures)" : "Textures"}</option>
          <option value="script">{isZh ? "脚本 (Scripts)" : "Scripts"}</option>
          <option value="notecard">{isZh ? "记事卡 (Notecards)" : "Notecards"}</option>
        </select>
        <button
          type="button"
          style={FS_BTN}
          onClick={() => setSortMode((m) => (m === "name" ? "date" : "name"))}
          title={isZh ? "切换排序方式" : "Toggle sort order"}
        >
          {sortMode === "name" ? (isZh ? "按名称" : "A–Z") : isZh ? "按时间" : "Newest"}
        </button>
      </div>

      {/* 3. Authentic Firestorm 3-Tab Strip: Inventory | Recent | Worn */}
      <div
        role="tablist"
        aria-label="Inventory filter tabs"
        style={{
          display: "flex",
          gap: 2,
          borderBottom: "1px solid #474742",
          paddingBottom: 0,
        }}
      >
        {(
          [
            { id: "inventory", label: isZh ? "物品栏 Inventory" : "Inventory" },
            { id: "recent", label: isZh ? "最近 Recent" : "Recent" },
            { id: "worn", label: isZh ? `已穿戴 Worn (${inventory.wornItems.length})` : `Worn (${inventory.wornItems.length})` },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: 1,
                padding: "5px 6px",
                fontSize: 11,
                fontWeight: active ? 700 : 500,
                background: active ? "#1a1a19" : "#2d2d2b",
                color: active ? "#f8fafc" : "#a8a8a2",
                border: "1px solid #474742",
                borderBottom: active ? "1px solid #1a1a19" : "1px solid #474742",
                borderRadius: "4px 4px 0 0",
                marginBottom: -1,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Optional inline New Folder / Save Landmark bar */}
      {creatingFolder && (
        <div style={{ display: "flex", gap: 4, alignItems: "center", background: "#1c1c1b", padding: 5, borderRadius: 3, border: "1px solid #4a4a44" }}>
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreateFolder();
              if (e.key === "Escape") setCreatingFolder(false);
            }}
            placeholder={isZh ? "输入新文件夹名称…" : "New folder name…"}
            maxLength={80}
            style={{ flex: 1, background: "#121211", color: "#f8fafc", border: "1px solid #474742", borderRadius: 3, padding: "3px 6px", fontSize: 11 }}
          />
          <button type="button" style={FS_BTN} disabled={!newFolderName.trim() || busy} onClick={() => void handleCreateFolder()}>
            {isZh ? "创建" : "Create"}
          </button>
          <button type="button" style={FS_BTN} onClick={() => setCreatingFolder(false)}>×</button>
        </div>
      )}

      {creatingLandmark && onSaveCurrentLandmark && (
        <div style={{ display: "flex", gap: 4, alignItems: "center", background: "#1c1c1b", padding: 5, borderRadius: 3, border: "1px solid #4a4a44" }}>
          <input
            autoFocus
            value={newLandmarkName}
            onChange={(e) => setNewLandmarkName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onSaveCurrentLandmark(newLandmarkName.trim());
                setNewLandmarkName("");
                setCreatingLandmark(false);
              }
              if (e.key === "Escape") setCreatingLandmark(false);
            }}
            placeholder={isZh ? "输入地标名称（默认当前位置）…" : "Landmark name (current location)…"}
            maxLength={80}
            style={{ flex: 1, background: "#121211", color: "#f8fafc", border: "1px solid #474742", borderRadius: 3, padding: "3px 6px", fontSize: 11 }}
          />
          <button
            type="button"
            style={FS_BTN}
            onClick={() => {
              onSaveCurrentLandmark(newLandmarkName.trim());
              setNewLandmarkName("");
              setCreatingLandmark(false);
            }}
          >
            {isZh ? "保存" : "Save"}
          </button>
          <button type="button" style={FS_BTN} onClick={() => setCreatingLandmark(false)}>×</button>
        </div>
      )}

      {/* Non-blocking cloud sync notice */}
      {cloudError && (
        <div
          role="status"
          style={{
            fontSize: 10.5,
            color: "#fbbf24",
            background: "rgba(251, 191, 36, 0.08)",
            border: "1px solid rgba(251, 191, 36, 0.28)",
            borderRadius: 3,
            padding: "4px 6px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
            {isZh ? `云端库存暂不可用（已加载本地目录）：${cloudError}` : `Cloud sync offline (showing local inventory): ${cloudError}`}
          </span>
          <button type="button" style={{ ...FS_BTN, fontSize: 10, padding: "1px 5px" }} onClick={() => void refresh()}>
            {isZh ? "重试" : "Retry"}
          </button>
        </div>
      )}

      {/* 4. Firestorm Tree / List Well */}
      <div
        role="tree"
        aria-label={activeTab === "inventory" ? "My Inventory" : activeTab === "recent" ? "Recent Items" : "Worn Items"}
        style={{
          flex: 1,
          minHeight: 230,
          maxHeight: 420,
          overflowY: "auto",
          background: "#1a1a19",
          border: "1px solid #3c3c37",
          borderRadius: 3,
          padding: "4px 2px",
        }}
      >
        {activeTab === "inventory" && renderFolderNode(inventory.root, 0)}

        {activeTab === "recent" && (
          recentItems.length === 0 ? (
            <p style={{ fontSize: 11, color: "#8c8c85", padding: "12px 10px", margin: 0 }}>
              {isZh ? "没有匹配的最近项目。" : "No matching recent items."}
            </p>
          ) : (
            recentItems.map((item) => renderItemRow(item, 0))
          )
        )}

        {activeTab === "worn" && (
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "4px 8px 6px",
                borderBottom: "1px solid #2e2e2a",
                marginBottom: 4,
                gap: 4,
              }}
            >
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                <button type="button" style={FS_BTN} onClick={() => openAppearance("shape")}>
                  Edit Shape
                </button>
                <button type="button" style={FS_BTN} onClick={() => openAppearance("skin")}>
                  Edit Skin
                </button>
                <button
                  type="button"
                  style={FS_BTN}
                  onClick={() => {
                    const next = saveOutfitPreset({
                      name: `${isZh ? "穿搭" : "Outfit"} ${savedOutfits.length + 1}`,
                      vrmUrl: activeVrmUrl,
                      baseOutfitEquipped,
                      outfitTheme: activeOutfitTheme,
                      accessories: equippedAccessories,
                      makehumanIds: equippedMakehumanIds,
                      previewImageUrl: capturePresetPreview(),
                    });
                    setSavedOutfits(next);
                    setOutfitNotice(isZh ? "已保存当前完整穿搭到 My Outfits。" : "Saved current outfit preset.");
                  }}
                >
                  {isZh ? "保存穿搭" : "Save Outfit"}
                </button>
              </div>
              {onUnequipAll && (
                <button type="button" style={FS_BTN} onClick={onUnequipAll}>
                  {isZh ? "全部卸下" : "Take Off All"}
                </button>
              )}
            </div>
            {outfitNotice && (
              <div style={{ fontSize: 10.5, color: "#93c5fd", padding: "2px 6px 4px" }}>{outfitNotice}</div>
            )}
            {filteredWornItems.length === 0 ? (
              <p style={{ fontSize: 11, color: "#8c8c85", padding: "10px", margin: 0 }}>
                {isZh ? "当前没有穿戴项目。" : "No items currently worn."}
              </p>
            ) : (
              filteredWornItems.map((item) => renderItemRow(item, 0))
            )}
            {savedOutfits.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid #2e2e2a" }}>
                <div style={{ fontSize: 10.5, color: "#a8a89f", padding: "0 4px 4px", fontWeight: 600 }}>
                  {isZh ? "已保存穿搭 (My Outfits)" : "Saved Outfits (My Outfits)"}
                </div>
                {savedOutfits.map((preset) => (
                  <div
                    key={preset.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "4px",
                      fontSize: 11,
                      borderBottom: "1px solid #2e2e2a",
                    }}
                  >
                    {preset.previewImageUrl ? (
                      <img
                        src={preset.previewImageUrl}
                        alt={preset.name}
                        style={{
                          width: 30,
                          height: 40,
                          objectFit: "cover",
                          borderRadius: 4,
                          border: "1px solid #4d4d48",
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 30,
                          height: 40,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 4,
                          border: "1px dashed #4d4d48",
                          fontSize: 14,
                          flexShrink: 0,
                        }}
                      >
                        👗
                      </span>
                    )}
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={preset.name}
                    >
                      {preset.name}
                    </span>
                    <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
                      <button
                        type="button"
                        style={FS_BTN}
                        title={isZh ? "拍摄当前画面作为预览图" : "Capture current view as preview"}
                        aria-label={isZh ? "拍摄穿搭预览图" : "Capture outfit preview"}
                        onClick={() => {
                          const preview = capturePresetPreview();
                          setSavedOutfits(updateOutfitPresetPreview(preset.id, preview));
                          setOutfitNotice(
                            preview
                              ? (isZh ? "已拍摄穿搭预览图。" : "Outfit preview captured.")
                              : (isZh ? "当前无法拍摄预览图，请改用上传。" : "Capture unavailable; please upload a preview."),
                          );
                        }}
                      >
                        📷
                      </button>
                      <button
                        type="button"
                        style={FS_BTN}
                        title={isZh ? "上传本地图片作为预览图" : "Upload a local preview image"}
                        aria-label={isZh ? "上传穿搭预览图" : "Upload outfit preview"}
                        onClick={() => {
                          setOutfitPreviewTargetId(preset.id);
                          outfitPreviewInputRef.current?.click();
                        }}
                      >
                        🖼
                      </button>
                      <button
                        type="button"
                        style={FS_BTN}
                        onClick={() => {
                          const compat = validateOutfitCompatibility(preset, activeVrmUrl);
                          onApplyOutfitPreset?.(preset);
                          setOutfitNotice(
                            compat.compatible
                              ? `${isZh ? "已穿戴" : "Wore"}: ${preset.name}`
                              : `${preset.name}: ${compat.warnings[0]}`,
                          );
                        }}
                      >
                        {isZh ? "穿戴" : "Wear"}
                      </button>
                      <button
                        type="button"
                        style={FS_BTN}
                        onClick={() => setSavedOutfits(deleteOutfitPreset(preset.id))}
                        aria-label={isZh ? "删除穿搭" : "Delete outfit"}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
                <input
                  ref={outfitPreviewInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: "none" }}
                  onChange={handleOutfitPreviewFile}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Landmark showcase lives inside the single Inventory, never a separate Favorites UI */}
      {showcaseLandmarks.length > 0 && onTeleportToLandmark && (
        <div className="ir-landmark-showcase" aria-label={t("Landmark Showcase")}>
          <div className="ir-landmark-showcase-title">
            📍 {t("Landmarks")} · {t("点击卡片直接快速传送")}
          </div>
          <div className="ir-landmark-showcase-list">
            {showcaseLandmarks.map((landmark) => (
              <LandmarkPreviewCard
                key={landmark.id}
                landmark={landmark}
                allLandmarks={allLandmarks}
                uiLanguage={uiLanguage}
                onTeleport={(lm) =>
                  onTeleportToLandmark(lm.x, lm.z, lm.name, lm.terrainPreset, lm.spaceTier)
                }
                onCaptureSnapshot={onCaptureLandmarkPreview}
              />
            ))}
          </div>
        </div>
      )}

      {/* Cloud item move bar when a cloud item is selected */}
      {selectedCloudItem && !selectedCloudItem.isTrashed && cloudFolders.length > 0 && (
        <div style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 10.5 }}>
          <select
            aria-label={isZh ? "移动到文件夹" : "Move to folder"}
            value={moveTargetFolderId}
            onChange={(e) => setMoveTargetFolderId(e.target.value)}
            style={{ flex: 1, background: "#1c1c1b", color: "#d8d8d2", border: "1px solid #4a4a44", borderRadius: 3, padding: "2px 5px", fontSize: 10.5 }}
          >
            <option value="">{isZh ? "移动到云端文件夹…" : "Move to folder…"}</option>
            {cloudFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            style={FS_BTN}
            disabled={!moveTargetFolderId || movingId === selectedCloudItem.id}
            onClick={() => void handleMoveCloudItem(selectedCloudItem, moveTargetFolderId)}
          >
            {isZh ? "移动" : "Move"}
          </button>
        </div>
      )}

      {/* 5. Authentic Firestorm Bottom Toolbar: Gear (⚙) + Add (+) + Item/Folder Count */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          paddingTop: 2,
          borderTop: "1px solid #3a3a35",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <button
            type="button"
            style={{ ...FS_BTN, padding: "2px 7px", fontWeight: 700 }}
            title={isZh ? "库存选项" : "Show additional options"}
            aria-label={isZh ? "库存选项" : "Inventory options"}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenu((m) => (m === "gear" ? null : "gear"));
            }}
          >
            ⚙
          </button>
          <button
            type="button"
            style={{ ...FS_BTN, padding: "2px 7px", fontWeight: 700 }}
            title={isZh ? "新建项目" : "Add new item"}
            aria-label={isZh ? "新建项目" : "Add new item"}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenu((m) => (m === "add" ? null : "add"));
            }}
          >
            +
          </button>
          <button
            type="button"
            style={{ ...FS_BTN, padding: "2px 6px" }}
            disabled={loading}
            title={isZh ? "刷新云端库存" : "Refresh inventory"}
            onClick={() => void refresh()}
          >
            {loading ? "…" : "↻"}
          </button>
        </div>

        <span style={{ fontSize: 10.5, color: "#9c9c95" }}>
          {isZh
            ? `${inventory.totalItemCount} 项, ${inventory.totalFolderCount} 个文件夹`
            : `${inventory.totalItemCount} Items, ${inventory.totalFolderCount} Folders`}
        </span>

        {/* Gear Popover Menu */}
        {openMenu === "gear" && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              left: 0,
              bottom: 30,
              zIndex: 50,
              minWidth: 170,
              background: "#262624",
              border: "1px solid #52524c",
              borderRadius: 4,
              padding: 4,
              display: "flex",
              flexDirection: "column",
              gap: 2,
              boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
            }}
          >
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { setSortMode("name"); setOpenMenu(null); }}>
              {sortMode === "name" ? "✓ " : ""}{isZh ? "按名称排序" : "Sort by Name"}
            </button>
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { setSortMode("date"); setOpenMenu(null); }}>
              {sortMode === "date" ? "✓ " : ""}{isZh ? "按最近修改排序" : "Sort by Most Recent"}
            </button>
            <div style={{ height: 1, background: "#3f3f3a", margin: "2px 0" }} />
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { expandAll(); setOpenMenu(null); }}>
              {isZh ? "展开全部文件夹" : "Expand All Folders"}
            </button>
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { collapseAll(); setOpenMenu(null); }}>
              {isZh ? "折叠全部文件夹" : "Close All Folders"}
            </button>
            <div style={{ height: 1, background: "#3f3f3a", margin: "2px 0" }} />
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { void refresh(); setOpenMenu(null); }}>
              {isZh ? "刷新云端库存" : "Refresh Cloud Inventory"}
            </button>
          </div>
        )}

        {/* Add (+) Popover Menu */}
        {openMenu === "add" && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              left: 30,
              bottom: 30,
              zIndex: 50,
              minWidth: 165,
              background: "#262624",
              border: "1px solid #52524c",
              borderRadius: 4,
              padding: 4,
              display: "flex",
              flexDirection: "column",
              gap: 2,
              boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
            }}
          >
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { setCreatingFolder(true); setOpenMenu(null); }}>
              📁 {isZh ? "新建文件夹" : "New Folder"}
            </button>
            {onSaveCurrentLandmark && (
              <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { setCreatingLandmark(true); setOpenMenu(null); }}>
                📍 {isZh ? "收藏当前位置为地标" : "New Landmark Here"}
              </button>
            )}
            <div style={{ height: 1, background: "#3f3f3a", margin: "2px 0" }} />
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { openAppearance("shape"); setOpenMenu(null); }}>
              🧍 {isZh ? "编辑体型 (Edit Shape)" : "Edit Shape"}
            </button>
            <button type="button" style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }} onClick={() => { openAppearance("skin"); setOpenMenu(null); }}>
              🎨 {isZh ? "编辑皮肤 (Edit Skin)" : "Edit Skin"}
            </button>
          </div>
        )}
      </div>

      {/* Right-click Firestorm Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: Math.min(contextMenu.x, window.innerWidth - 190),
            top: Math.min(contextMenu.y, window.innerHeight - 180),
            zIndex: "var(--z-modal)" as unknown as number,
            minWidth: 165,
            background: "#262624",
            border: "1px solid #5a5a52",
            borderRadius: 4,
            padding: 4,
            display: "flex",
            flexDirection: "column",
            gap: 2,
            boxShadow: "0 10px 28px rgba(0,0,0,0.6)",
          }}
        >
          {contextMenu.folder && (
            <>
              <button
                type="button"
                style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }}
                onClick={() => {
                  toggleExpand(contextMenu.folder!.id);
                  setContextMenu(null);
                }}
              >
                {expandedIds.has(contextMenu.folder.id) ? (isZh ? "折叠文件夹" : "Collapse") : isZh ? "展开文件夹" : "Expand"}
              </button>
              <button
                type="button"
                style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }}
                onClick={() => {
                  setSelectedFolderNode(contextMenu.folder!);
                  setCreatingFolder(true);
                  setContextMenu(null);
                }}
              >
                {isZh ? "新建子文件夹" : "New Folder"}
              </button>
            </>
          )}
          {contextMenu.item && (
            <>
              <button
                type="button"
                style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }}
                onClick={() => {
                  handlePrimaryItemAction(contextMenu.item!);
                  setContextMenu(null);
                }}
              >
                {isDraggableObject(contextMenu.item)
                  ? isZh ? "摆放到场景 (Rez)" : "Rez in World"
                  : contextMenu.item.kind === "landmark"
                    ? isZh ? "传送至此地标" : "Teleport"
                    : contextMenu.item.appearanceWearableId
                      ? contextMenu.item.worn
                        ? isZh ? "已穿戴 (Worn)" : "Worn (Edit to change)"
                        : isZh ? "穿戴 (Wear)" : "Wear"
                      : contextMenu.item.kind === "shape"
                        ? "Edit Shape"
                        : contextMenu.item.kind === "skin"
                          ? "Edit Skin"
                        : contextMenu.item.kind === "texture"
                          ? isZh ? "预览贴图" : "Open Texture"
                          : contextMenu.item.worn
                            ? isZh ? "脱下 (Detach)" : "Detach / Take Off"
                            : isZh ? "穿戴 (Wear)" : "Wear"}
              </button>
              {contextMenu.item.cloudItem && (contextMenu.item.cloudItem.assetType === "shape" || contextMenu.item.cloudItem.assetType === "skin") && (
                <button
                  type="button"
                  style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }}
                  onClick={() => {
                    void handleDownloadCloudItem(contextMenu.item!.cloudItem!);
                    setContextMenu(null);
                  }}
                >
                  {isZh ? "下载文件" : "Download"}
                </button>
              )}
              {contextMenu.item.cloudItem?.isTrashed && (
                <button
                  type="button"
                  style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent" }}
                  onClick={() => {
                    void handleRestoreCloudItem(contextMenu.item!.cloudItem!);
                    setContextMenu(null);
                  }}
                >
                  {isZh ? "还原项目" : "Restore Item"}
                </button>
              )}
              {contextMenu.item.cloudItem && !contextMenu.item.cloudItem.isTrashed && cloudFolders.some((f) => f.folderKey === "trash") && (
                <button
                  type="button"
                  style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent", color: "#fca5a5" }}
                  onClick={() => {
                    void handleMoveToTrash(contextMenu.item!.cloudItem!);
                    setContextMenu(null);
                  }}
                >
                  {isZh ? "移至回收站" : "Delete (Move to Trash)"}
                </button>
              )}
              {contextMenu.item.favoriteItem && onRemoveFavorite && (
                <button
                  type="button"
                  style={{ ...FS_BTN, textAlign: "left", border: "none", background: "transparent", color: "#fca5a5" }}
                  onClick={() => {
                    onRemoveFavorite(contextMenu.item!.favoriteItem!.id);
                    setContextMenu(null);
                  }}
                >
                  {isZh ? "删除" : "Delete"}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Texture Preview Dialog */}
      {previewTexture && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewTexture.name}
          onClick={() => setPreviewTexture(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: "var(--z-modal)" as unknown as number,
            background: "rgba(9,10,20,0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 320,
              background: "#242423",
              border: "1px solid #52524c",
              borderRadius: 6,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 12 }}>{previewTexture.name}</strong>
              <button type="button" style={FS_BTN} onClick={() => setPreviewTexture(null)}>×</button>
            </div>
            <div
              style={{
                height: 120,
                borderRadius: 4,
                background: previewTexture.thumbUrl ? `url(${previewTexture.thumbUrl}) center/cover` : previewTexture.swatchHex,
                border: "1px solid #4a4a44",
              }}
            />
            {onApplyTexture && previewTexture.presetId && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {([0, 1, 2, 3] as const).map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    style={{ ...FS_BTN, flex: 1 }}
                    onClick={() => {
                      onApplyTexture(layer, previewTexture.presetId!, previewTexture.name);
                      setPreviewTexture(null);
                    }}
                  >
                    {isZh ? `应用到地形层 ${layer + 1}` : `Terrain L${layer + 1}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
