import { t } from "../../i18n";
import { UnifiedInventoryTreePanel } from "./UnifiedInventoryTreePanel";
import type { SavedOutfitPreset } from "./outfitPresetsStore";
import type { UnifiedInventoryRecord } from "../../services/inventoryCloudApi";
import { useEffect, useState } from "react";
import { SlShapeEditorPanel, SlSkinEditorPanel } from "../avatar/SlShapeAndSkinEditor";
import {
  getWearableSpec,
  type AvatarAccessoryId,
  type OutfitThemeId,
  type VrmNativeWearableMesh,
} from "../avatar/freeAvatarCatalogue";
import type { TerrainPreset } from "../terrain/terrainEngine";
import type { TerrainTexturePresetId } from "../terrain/terrainTextures";
import { buildLandmarkOverviewSvg, buildLandmarkPreviewSvg, LANDMARK_TIER_LABELS } from "../ui/landmarkPreview";
import { DT_FAVORITE_ID, encodeFavoriteObjectDrag } from "../ui/inventoryDropPayload";
import {
  type DirectoryPerson,
  type DirectoryPlace,
  FAVORITE_CATEGORY_META,
  type FavoriteBodyItem,
  type FavoriteCategory,
  type FavoriteClothingItem,
  type FavoriteItem,
  type FavoriteLandmarkItem,
  getPlaceHeatScore,
  type HeatCategory,
  type PlaceSortMode,
  rankPlacesBySort,
  type FavoriteObjectItem,
  type FavoriteTextureItem,
  type PlacedWorldObject,
  searchPeople,
  searchPlaces,
} from "./favoritesAndSearch";

export type SocialPanelTab = "favorites" | "search";

export interface FavoritesAndSearchPanelProps {
  open: boolean;
  activeTab: SocialPanelTab;
  onChangeTab: (tab: SocialPanelTab) => void;
  onClose: () => void;
  favorites: FavoriteItem[];
  placedObjects: PlacedWorldObject[];
  activeVrmUrl: string | null;
  activeOutfitTheme: OutfitThemeId;
  baseOutfitEquipped: boolean;
  equippedAccessories: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  nativeWearables: VrmNativeWearableMesh[];
  hiddenVrmMeshIds: string[];
  onToggleBaseOutfit: () => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  onChangeOutfitTheme: (id: OutfitThemeId) => void;
  onToggleNativeWearable: (meshId: string) => void;
  onUnequipAll: () => void;
  onApplyOutfitPreset?: (preset: SavedOutfitPreset) => void;
  onCaptureOutfitPreview?: () => string | null;
  // Favorites & Search actions
  onApplyBody: (item: FavoriteBodyItem) => void;
  onApplyClothing: (item: FavoriteClothingItem) => void;
  onRezObject: (item: FavoriteObjectItem) => void;
  onRezUnifiedDecor?: (item: UnifiedInventoryRecord) => void;
  onRemovePlacedObject: (instanceId: string) => void;
  onClearPlacedObjects: () => void;
  onOpenCreatorMenu?: () => void;
  onTeleportToLandmark: (x: number, z: number, label: string, terrainPreset?: TerrainPreset, spaceTier?: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox") => void;
  requestedFavCategory?: FavoriteCategory | null;
  onSaveCurrentLandmark: (name: string) => void;
  onSavePlaceAsLandmark: (place: DirectoryPlace) => void;
  onApplyTexture: (layerIndex: 0 | 1 | 2 | 3, presetId: TerrainTexturePresetId, label: string) => void;
  onRemoveFavorite: (id: string) => void;
  onPreviewPersonAvatar: (person: DirectoryPerson) => void;
}

const SPACE_TIER_LABELS: Record<"chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox", string> = {
  chatroom: "私有 Chatroom",
  room: "Room 房间",
  town: "Town 城镇",
  residential: "Residential 住宅区",
  "private-land": "Private Land 私人岛屿",
  anna: "Anna 独立地块 (512×512㎡)",
  sandbox: "Sandbox 沙盒 (1024×1024㎡)",
};

export function FavoritesAndSearchPanel({
  open,
  activeTab,
  onChangeTab,
  onClose,
  favorites,
  placedObjects,
  activeVrmUrl,
  activeOutfitTheme,
  baseOutfitEquipped,
  equippedAccessories,
  equippedMakehumanIds,
  nativeWearables,
  hiddenVrmMeshIds,
  onToggleBaseOutfit,
  onToggleAccessory,
  onChangeOutfitTheme,
  onUnequipAll,
  onApplyOutfitPreset,
  onCaptureOutfitPreview,
  onApplyBody,
  onApplyClothing,
  onRezObject,
  onRezUnifiedDecor,
  onRemovePlacedObject,
  onClearPlacedObjects,
  onOpenCreatorMenu,
  onTeleportToLandmark,
  onSaveCurrentLandmark,
  onSavePlaceAsLandmark,
  onApplyTexture,
  onRemoveFavorite,
  onPreviewPersonAvatar,
  requestedFavCategory,
}: FavoritesAndSearchPanelProps) {
  const [favCategory, setFavCategory] = useState<FavoriteCategory>("body");
  const [showUnifiedInventory] = useState(true);
  const [bodyFolder, setBodyFolder] = useState<"all" | "makehuman" | "secondlife" | "skins">("all");
  const [bodySubTab, setBodySubTab] = useState<"avatars" | "shape" | "skin">("avatars");
  const [appearanceModal, setAppearanceModal] = useState<"shape" | "skin" | null>(null);
  const [previewTexture, setPreviewTexture] = useState<FavoriteTextureItem | null>(null);
  const [previewLandmark, setPreviewLandmark] = useState<FavoriteLandmarkItem | null>(null);

  useEffect(() => {
    if (!previewTexture && !previewLandmark && !appearanceModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPreviewTexture(null);
        setPreviewLandmark(null);
        setAppearanceModal(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewTexture, previewLandmark, appearanceModal]);
  const skinGenderFilter: "all" | "female" | "male" | "other" = "all";
  const [clothingFolder, setClothingFolder] = useState<"all" | "hair" | "clothes" | "footwear" | "accessories">("all");

  useEffect(() => {
    if (requestedFavCategory) setFavCategory(requestedFavCategory);
  }, [requestedFavCategory]);
  const [favFilter, setFavFilter] = useState("");
  const [newLandmarkName, setNewLandmarkName] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"all" | "people" | "places">("all");
  const [placeSortMode, setPlaceSortMode] = useState<PlaceSortMode>("popularity");
  const [placeHeatKind, setPlaceHeatKind] = useState<HeatCategory>("romantic");

  if (!open) return null;

  const hasCustomVrm = Boolean(activeVrmUrl);
  const customLandmarks = favorites.filter(
    (item): item is FavoriteLandmarkItem => item.category === "landmark",
  );

  const getBodyFolder = (item: FavoriteBodyItem): "makehuman" | "secondlife" | "skins" => {
    if (item.bodyFolder) return item.bodyFolder;
    if (item.kind === "skin") return "skins";
    if (item.makehumanId) return "makehuman";
    return "secondlife";
  };

  const getClothingFolder = (
    item: FavoriteClothingItem,
  ): "hair" | "clothes" | "footwear" | "accessories" => {
    const low = item.name.toLowerCase();
    if (item.makehumanCategory === "hair" || low.includes("hair") || low.includes("发")) {
      return "hair";
    }
    if (
      low.includes("boot") ||
      low.includes("sock") ||
      low.includes("shoe") ||
      low.includes("sneaker") ||
      low.includes("鞋") ||
      low.includes("靴")
    ) {
      return "footwear";
    }
    if (
      item.makehumanCategory === "eyes" ||
      low.includes("eyebrow") ||
      low.includes("glasses") ||
      low.includes("watch") ||
      low.includes("sword") ||
      low.includes("mask") ||
      low.includes("glove") ||
      low.includes("hat") ||
      low.includes("beard") ||
      low.includes("moustache")
    ) {
      return "accessories";
    }
    return "clothes";
  };

  const filteredFavorites = favorites.filter((item) => {
    if (item.category !== favCategory) return false;
    if (item.category === "body") {
      if (bodyFolder !== "all" && getBodyFolder(item) !== bodyFolder) {
        return false;
      }
      if (bodyFolder === "skins" && skinGenderFilter !== "all" && (item.gender ?? "other") !== skinGenderFilter) {
        return false;
      }
    }
    if (item.category === "clothing" && clothingFolder !== "all") {
      if (getClothingFolder(item) !== clothingFolder) return false;
    }
    const q = favFilter.trim().toLowerCase();
    if (!q) return true;
    return item.name.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q);
  });

  const matchedPeople = searchScope === "places" ? [] : searchPeople(searchQuery);
  const matchedPlaces =
    searchScope === "people"
      ? []
      : rankPlacesBySort(searchPlaces(searchQuery, undefined, customLandmarks), placeSortMode, placeHeatKind);

  const hasAnyWorn =
    equippedAccessories.length > 0 ||
    activeOutfitTheme !== "original" ||
    (!hasCustomVrm && baseOutfitEquipped) ||
    (hasCustomVrm && nativeWearables.some((m) => !hiddenVrmMeshIds.includes(m.id)));

  return (
    <aside className="avatar-panel" data-imago-window="inventory-search" aria-label={t("Favorites and People/Places Search")}>
      <div className="avatar-panel-header" data-imago-window-header>
        <strong>{activeTab === "favorites" ? t("Inventory") : t("Search")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close panel")}>
          ×
        </button>
      </div>

      {/* Top Mode Switch: Inventory vs Search */}
      <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={activeTab === "favorites" ? "filter active" : "filter"}
          onClick={() => onChangeTab("favorites")}
        >
          📂 {t("Inventory")}
        </button>
        <button
          type="button"
          className={activeTab === "search" ? "filter active" : "filter"}
          onClick={() => onChangeTab("search")}
        >
          🔍 {t("Search")}
        </button>
      </div>

      {activeTab === "favorites" ? (
        <>
          {showUnifiedInventory ? (
            <UnifiedInventoryTreePanel
              favorites={favorites}
              activeVrmUrl={activeVrmUrl}
              baseOutfitEquipped={baseOutfitEquipped}
              activeOutfitTheme={activeOutfitTheme}
              equippedAccessories={equippedAccessories}
              equippedMakehumanIds={equippedMakehumanIds}
              onApplyBody={onApplyBody}
              onApplyClothing={onApplyClothing}
              onRezObject={onRezObject}
              onRezDecor={onRezUnifiedDecor}
              onTeleportToLandmark={onTeleportToLandmark}
              onSaveCurrentLandmark={onSaveCurrentLandmark}
              onApplyTexture={onApplyTexture}
              onToggleBaseOutfit={onToggleBaseOutfit}
              onUnequipAll={onUnequipAll}
              onRemoveFavorite={onRemoveFavorite}
              onApplyOutfitPreset={onApplyOutfitPreset}
              onCaptureOutfitPreview={onCaptureOutfitPreview}
            />
          ) : <>
          {/* 5 Category Tabs: 身体 · 服饰 · 物体 · 地标 · 贴图 */}
          <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
            {FAVORITE_CATEGORY_META.map((cat) => {
              const count = favorites.filter((f) => f.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={favCategory === cat.id ? "filter active" : "filter"}
                  aria-pressed={favCategory === cat.id}
                  onClick={() => setFavCategory(cat.id)}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
          </div>

          <input
            type="text"
            className="auth-input"
            style={{ width: "100%", padding: "6px 8px", fontSize: 12, marginBottom: 8 }}
            value={favFilter}
            onChange={(e) => setFavFilter(e.target.value)}
            placeholder={`筛选${FAVORITE_CATEGORY_META.find((c) => c.id === favCategory)?.label ?? ""}收藏...`}
          />

          {/* BODY TAB QUICK ACTIONS: Base Avatars · Edit Shape · Edit Skin */}
          {favCategory === "body" && (
            <div style={{ marginBottom: 8 }}>
              <div className="avatar-chip-row">
                <button
                  type="button"
                  className={bodySubTab === "avatars" ? "filter active" : "filter"}
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    setBodySubTab("avatars");
                    setBodyFolder("all");
                  }}
                >
                  Base Avatars ({favorites.filter((f) => f.category === "body").length})
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11 }}
                  onClick={() => setAppearanceModal("shape")}
                >
                  Edit Shape
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11 }}
                  onClick={() => setAppearanceModal("skin")}
                >
                  Edit Skin
                </button>
              </div>
            </div>
          )}

          {/* CLOTHING TAB FOLDERS + Currently Worn Bar */}
          {favCategory === "clothing" && (
            <div className="avatar-panel-section" style={{ marginBottom: 8 }}>
              <div className="avatar-chip-row" style={{ marginBottom: 6 }}>
                {(
                  [
                    { id: "all", label: "全部" },
                    { id: "clothes", label: "📁 衣服" },
                    { id: "hair", label: "📁 头发" },
                    { id: "footwear", label: "📁 鞋袜" },
                    { id: "accessories", label: "📁 配饰" },
                  ] as const
                ).map((cf) => {
                  const count =
                    cf.id === "all"
                      ? favorites.filter((f) => f.category === "clothing").length
                      : favorites.filter(
                          (f): f is FavoriteClothingItem =>
                            f.category === "clothing" && getClothingFolder(f) === cf.id,
                        ).length;
                  return (
                    <button
                      key={cf.id}
                      type="button"
                      className={clothingFolder === cf.id ? "filter active" : "filter"}
                      style={{ fontSize: 11 }}
                      onClick={() => setClothingFolder(cf.id)}
                    >
                      {cf.label} ({count})
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <p className="avatar-panel-label" style={{ margin: 0 }}>
                  当前已穿戴 ({equippedAccessories.length + (!hasCustomVrm && baseOutfitEquipped ? 1 : 0)})
                </p>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  disabled={!hasAnyWorn}
                  onClick={onUnequipAll}
                >
                  一键卸下全部
                </button>
              </div>
              <div className="avatar-chip-row">
                {!hasCustomVrm && (
                  <button
                    type="button"
                    className={baseOutfitEquipped ? "filter active" : "filter"}
                    style={{ fontSize: 11 }}
                    onClick={onToggleBaseOutfit}
                  >
                    基础外衣 {baseOutfitEquipped ? "×" : "(已卸下)"}
                  </button>
                )}
                {activeOutfitTheme !== "original" && (
                  <button
                    type="button"
                    className="filter active"
                    style={{ fontSize: 11 }}
                    onClick={() => onChangeOutfitTheme("original")}
                  >
                    配色染色 ×
                  </button>
                )}
                {equippedAccessories.map((accId) => {
                  const spec = getWearableSpec(accId);
                  return (
                    <button
                      key={accId}
                      type="button"
                      className="filter active"
                      style={{ fontSize: 11 }}
                      onClick={() => onToggleAccessory(accId)}
                      title="点击卸下"
                    >
                      {spec?.label ?? accId} ×
                    </button>
                  );
                })}
              </div>


            </div>
          )}

          {/* LANDMARK TAB EXTRAS */}
          {favCategory === "landmark" && (
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <input
                type="text"
                className="auth-input"
                style={{ flex: 1, padding: "5px 8px", fontSize: 12 }}
                value={newLandmarkName}
                onChange={(e) => setNewLandmarkName(e.target.value)}
                placeholder="输入新地标名（默认当前坐标）"
              />
              <button
                type="button"
                className="primary"
                style={{ padding: "5px 10px", fontSize: 11, whiteSpace: "nowrap" }}
                onClick={() => {
                  onSaveCurrentLandmark(newLandmarkName.trim());
                  setNewLandmarkName("");
                }}
              >
                + 收藏当前位置
              </button>
            </div>
          )}

          {/* Favorites Item List */}
          <div style={{ display: favCategory === "body" && bodySubTab !== "avatars" ? "none" : "flex", flexDirection: "column", gap: 6 }}>
            {filteredFavorites.map((item) => {
              if (item.category === "body") {
                const isSkinItem = item.kind === "skin";
                const isActive = isSkinItem
                  ? (equippedMakehumanIds?.includes(item.makehumanId ?? "") ?? false)
                  : activeVrmUrl === item.vrmUrl;
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>{item.name}</div>
                        <div className="muted" style={{ fontSize: 11, color: "#475569" }}>{item.subtitle}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={isActive ? "filter active" : "filter"}
                        style={{ fontSize: 11 }}
                        onClick={() => onApplyBody(item)}
                      >
                        {isActive ? "使用中" : "切换"}
                      </button>
                    </div>
                  </div>
                );
              }

              if (item.category === "clothing") {
                const worn =
                  item.kind === "accessory" && item.accessoryId
                    ? equippedAccessories.includes(item.accessoryId)
                    : item.kind === "theme" && item.themeId
                      ? activeOutfitTheme === item.themeId
                      : item.kind === "makehuman" && item.makehumanId
                        ? (equippedMakehumanIds?.includes(item.makehumanId) ?? false)
                        : false;
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      {item.thumbUrl && (
                        <img
                          src={item.thumbUrl}
                          alt=""
                          loading="lazy"
                          width={32}
                          height={32}
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 6,
                            objectFit: "cover",
                            border: "1px solid rgba(255,255,255,0.28)",
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                        <div className="muted" style={{ fontSize: 11 }}>{item.subtitle}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={worn ? "filter active" : "filter"}
                        style={{ fontSize: 11 }}
                        onClick={() => onApplyClothing(item)}
                      >
                        {worn ? "卸下" : "穿戴"}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title="移出收藏夹"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              }

              if (item.category === "object") {
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    draggable
                    title={t("按住拖到地面指定位置放置")}
                    onDragStart={(e) => {
                      const encoded = encodeFavoriteObjectDrag(item);
                      e.dataTransfer.setData(DT_FAVORITE_ID, encoded.favoriteId);
                      e.dataTransfer.setData(encoded.mime, encoded.payload);
                      e.dataTransfer.setData("text/plain", encoded.plain);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, cursor: "grab" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{item.subtitle}</div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                        onClick={() => onRezObject(item)}
                      >
                        摆放
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title="移出收藏夹"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              }

              if (item.category === "landmark") {
                const teleport = () =>
                  onTeleportToLandmark(item.x, item.z, item.name, item.terrainPreset, item.spaceTier);
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    role="button"
                    tabIndex={0}
                    title={t("点击卡片直接快速传送")}
                    onClick={teleport}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        teleport();
                      }
                    }}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, cursor: "pointer" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {SPACE_TIER_LABELS[item.spaceTier]} · ({item.x.toFixed(0)}, {item.z.toFixed(0)})
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => setPreviewLandmark(item)}
                        title={t("预览图与俯瞰图")}
                      >
                        {t("预览")}
                      </button>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                        onClick={teleport}
                      >
                        {t("传送至此地标")}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title="移出收藏夹"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              }

              const texItem = item as FavoriteTextureItem;
              return (
                <div
                  key={texItem.id}
                  className="avatar-panel-meta"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, cursor: "pointer", flex: 1 }}
                    role="button"
                    tabIndex={0}
                    title="点击预览贴图"
                    onClick={() => setPreviewTexture(texItem)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setPreviewTexture(texItem);
                      }
                    }}
                  >
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 5,
                        background: texItem.thumbUrl
                          ? `url(${texItem.thumbUrl}) center/cover no-repeat`
                          : texItem.swatchHex,
                        border: "1px solid rgba(15, 23, 42, 0.2)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{texItem.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{texItem.subtitle}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      onClick={() => setPreviewTexture(texItem)}
                    >
                      预览
                    </button>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      disabled={!texItem.presetId}
                      onClick={() => { if (texItem.presetId) onApplyTexture(1, texItem.presetId, texItem.name); }}
                    >
                      应用
                    </button>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      onClick={() => onRemoveFavorite(texItem.id)}
                      title="永久删除"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredFavorites.length === 0 && (
              <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>
                该分类下暂无匹配收藏项。
              </p>
            )}
          </div>

          {favCategory === "object" && onOpenCreatorMenu && (
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                className="primary"
                style={{ width: "100%", fontSize: 12, padding: "7px 10px" }}
                onClick={onOpenCreatorMenu}
              >
                {t("✨ 打开创造者菜单（导入 .glb 模型）")}
              </button>
            </div>
          )}

          {/* Currently Placed Objects in Scene (when in 物体 tab) */}
          {favCategory === "object" && placedObjects.length > 0 && (
            <div className="avatar-panel-section" style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <p className="avatar-panel-label" style={{ margin: 0 }}>
                  场景已摆放物品 ({placedObjects.length})
                </p>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={onClearPlacedObjects}
                >
                  全部收回
                </button>
              </div>
              <div className="avatar-chip-row">
                {placedObjects.map((obj) => (
                  <button
                    key={obj.instanceId}
                    type="button"
                    className="filter active"
                    style={{ fontSize: 11 }}
                    onClick={() => onRemovePlacedObject(obj.instanceId)}
                    title="点击收回该物品"
                  >
                    {obj.name} ×
                  </button>
                ))}
              </div>
            </div>
          )}
          </>}
        </>
      ) : (
        <>
          {/* Global Search Input for People & Places */}
          <input
            type="text"
            className="auth-input"
            style={{ width: "100%", padding: "7px 9px", fontSize: 12, marginBottom: 8 }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("搜索人物昵称 / @handle / 地点 / 城镇 / 标签...")}
            aria-label={t("Search people and places")}
          />

          <div className="avatar-chip-row" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={searchScope === "all" ? "filter active" : "filter"}
              onClick={() => setSearchScope("all")}
            >
              全部
            </button>
            <button
              type="button"
              className={searchScope === "people" ? "filter active" : "filter"}
              onClick={() => setSearchScope("people")}
            >
              人物 ({matchedPeople.length})
            </button>
            <button
              type="button"
              className={searchScope === "places" ? "filter active" : "filter"}
              onClick={() => setSearchScope("places")}
            >
              地点 ({matchedPlaces.length})
            </button>
          </div>

          {/* People Results */}
          {matchedPeople.length > 0 && (
            <div className="avatar-panel-section">
              <p className="avatar-panel-label">人物 ({matchedPeople.length})</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {matchedPeople.map((person) => (
                  <div key={person.id} className="avatar-panel-meta">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 12 }}>
                        {person.name} <span className="muted" style={{ fontWeight: 400 }}>{person.handle}</span>
                      </strong>
                      <span
                        style={{
                          fontSize: 10,
                          color:
                            person.status === "online"
                              ? "#b8f36b"
                              : person.status === "in-room"
                                ? "#7dd3fc"
                                : "#cbd5e1",
                        }}
                      >
                        ● {person.status === "online" ? "在线" : person.status === "in-room" ? "房间中" : "挂机"}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 11, margin: "2px 0 6px" }}>
                      {person.role} · 位于 {person.locationName}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                        onClick={() =>
                          onTeleportToLandmark(
                            person.locationX,
                            person.locationZ,
                            `${person.name} 所在地 (${person.locationName})`,
                          )
                        }
                      >
                        前往所在地点
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onPreviewPersonAvatar(person)}
                      >
                        试穿同款形象
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Places Results */}
          {matchedPlaces.length > 0 && (
            <div className="avatar-panel-section">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 4, flexWrap: "wrap" }}>
                <p className="avatar-panel-label" style={{ margin: 0 }}>地点 ({matchedPlaces.length})</p>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className={placeSortMode === "popularity" ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => setPlaceSortMode("popularity")}
                  >
                    按人气排序
                  </button>
                  <button
                    type="button"
                    className={placeSortMode === "heat" ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => setPlaceSortMode("heat")}
                  >
                    按热力排序
                  </button>
                </div>
              </div>
              {placeSortMode === "heat" && (
                <div style={{ display: "flex", gap: 4, marginBottom: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      { id: "romantic", label: "💘 浪漫热力" },
                      { id: "friendship", label: "🤝 友谊热力" },
                      { id: "local", label: "🏙️ 同城热力" },
                    ] as const
                  ).map((hk) => (
                    <button
                      key={hk.id}
                      type="button"
                      className={placeHeatKind === hk.id ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setPlaceHeatKind(hk.id)}
                    >
                      {hk.label}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {matchedPlaces.map((place) => {
                  const alreadySaved = customLandmarks.some((lm) => lm.name === place.name);
                  return (
                    <div key={place.id} className="avatar-panel-meta">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: 12 }}>{place.name}</strong>
                        <span className="muted" style={{ fontSize: 10 }}>
                          👥 {place.onlineCount} · 🔥 {getPlaceHeatScore(place, placeHeatKind)}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 11, margin: "2px 0 6px" }}>
                        {SPACE_TIER_LABELS[place.spaceTier]} · {place.subtitle}
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="primary"
                          style={{ fontSize: 11, padding: "4px 8px" }}
                          onClick={() =>
                            onTeleportToLandmark(place.x, place.z, place.name, place.terrainPreset, place.spaceTier)
                          }
                        >
                          立即传送
                        </button>
                        <button
                          type="button"
                          className={alreadySaved ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          disabled={alreadySaved}
                          onClick={() => onSavePlaceAsLandmark(place)}
                        >
                          {alreadySaved ? "已收藏地标" : "★ 收藏地标"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {matchedPeople.length === 0 && matchedPlaces.length === 0 && (
            <p className="muted" style={{ fontSize: 12 }}>
              未找到与 “{searchQuery}” 匹配的人物或地点。
            </p>
          )}
        </>
      )}

      {appearanceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={appearanceModal === "shape" ? "Editing Shape" : "Editing Skin"}
          onClick={() => setAppearanceModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: "var(--z-modal)" as unknown as number,
            background: "rgba(9, 10, 20, 0.52)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 420, maxHeight: "90vh", overflowY: "auto", position: "relative" }}
          >
            <button
              type="button"
              onClick={() => setAppearanceModal(null)}
              aria-label="关闭编辑窗口"
              style={{
                position: "absolute",
                top: 8,
                right: 8,
                zIndex: 10,
                width: 26,
                height: 26,
                borderRadius: 999,
                border: "1px solid rgba(148,163,184,0.35)",
                background: "#1e293b",
                color: "#f8fafc",
                cursor: "pointer",
                fontSize: 14,
                lineHeight: 1,
              }}
            >
              ×
            </button>
            {appearanceModal === "shape" ? <SlShapeEditorPanel /> : <SlSkinEditorPanel />}
          </div>
        </div>
      )}

      {previewTexture && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`预览贴图：${previewTexture.name}`}
          onClick={() => setPreviewTexture(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: "var(--z-modal)" as unknown as number,
            background: "rgba(9, 10, 20, 0.78)",
            backdropFilter: "blur(6px)",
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
              maxWidth: 420,
              borderRadius: 16,
              background: "#131629",
              color: "#f8fafc",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              padding: 18,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{previewTexture.name}</div>
                <div style={{ fontSize: 12, color: "#94a3b8" }}>{previewTexture.subtitle}</div>
              </div>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 12 }}
                onClick={() => setPreviewTexture(null)}
              >
                ×
              </button>
            </div>
            <div
              style={{
                width: "100%",
                aspectRatio: "1 / 1",
                borderRadius: 12,
                border: "1px solid rgba(148, 163, 184, 0.25)",
                background: previewTexture.thumbUrl
                  ? `url(${previewTexture.thumbUrl}) center/cover no-repeat`
                  : previewTexture.swatchHex,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {previewTexture.thumbUrl && (
                <img
                  src={previewTexture.thumbUrl}
                  alt={previewTexture.name}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 11, color: "#cbd5e1" }}>
              <span>色值 / 标识：{previewTexture.swatchHex}</span>
              <div style={{ display: "flex", gap: 6 }}>
                {previewTexture.presetId && (
                  <button
                    type="button"
                    className="primary"
                    style={{ fontSize: 12, padding: "6px 12px" }}
                    onClick={() => {
                      if (previewTexture.presetId) {
                        onApplyTexture(1, previewTexture.presetId, previewTexture.name);
                      }
                      setPreviewTexture(null);
                    }}
                  >
                    应用贴图
                  </button>
                )}
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 12 }}
                  onClick={() => setPreviewTexture(null)}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewLandmark && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${t("地标预览")}：${previewLandmark.name}`}
          onClick={() => setPreviewLandmark(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: "var(--z-modal)" as unknown as number,
            background: "rgba(9, 10, 20, 0.78)",
            backdropFilter: "blur(6px)",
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
              maxWidth: 440,
              maxHeight: "90vh",
              overflowY: "auto",
              borderRadius: 14,
              background: "#131629",
              color: "#f8fafc",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{previewLandmark.name}</div>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                  {SPACE_TIER_LABELS[previewLandmark.spaceTier]} · ({previewLandmark.x.toFixed(0)}, {previewLandmark.z.toFixed(0)})
                </div>
              </div>
              <button type="button" className="filter" style={{ fontSize: 12 }} onClick={() => setPreviewLandmark(null)}>
                ×
              </button>
            </div>
            <img
              src={buildLandmarkPreviewSvg(previewLandmark)}
              alt={`${previewLandmark.name} ${t("预览图")}`}
              style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 10, border: "1px solid rgba(148,163,184,0.25)" }}
            />
            <p style={{ margin: 0, fontSize: 12, color: "#cbd5e1", lineHeight: 1.5 }}>
              {previewLandmark.subtitle} · {LANDMARK_TIER_LABELS[previewLandmark.spaceTier].zh}
              {previewLandmark.terrainPreset ? ` · ${previewLandmark.terrainPreset}` : ""}
            </p>
            <button
              type="button"
              onClick={() => {
                onTeleportToLandmark(previewLandmark.x, previewLandmark.z, previewLandmark.name, previewLandmark.terrainPreset, previewLandmark.spaceTier);
                setPreviewLandmark(null);
              }}
              title={t("点击俯瞰图快速传送")}
              style={{ padding: 0, border: "1px solid rgba(148,163,184,0.25)", borderRadius: 10, overflow: "hidden", background: "transparent", cursor: "pointer", position: "relative" }}
            >
              <img
                src={buildLandmarkOverviewSvg(previewLandmark, customLandmarks)}
                alt={`${previewLandmark.name} ${t("俯瞰图")}`}
                style={{ width: "100%", aspectRatio: "240 / 140", objectFit: "cover", display: "block" }}
              />
              <span style={{ position: "absolute", left: 8, bottom: 8, padding: "3px 8px", borderRadius: 999, background: "rgba(8, 14, 26, 0.8)", color: "#e0f2fe", fontSize: 10 }}>
                🗺️ {t("俯瞰图 · 点击直达")}
              </span>
            </button>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="filter" style={{ fontSize: 12 }} onClick={() => setPreviewLandmark(null)}>
                {t("关闭")}
              </button>
              <button
                type="button"
                className="primary"
                style={{ fontSize: 12, padding: "6px 14px" }}
                onClick={() => {
                  onTeleportToLandmark(previewLandmark.x, previewLandmark.z, previewLandmark.name, previewLandmark.terrainPreset, previewLandmark.spaceTier);
                  setPreviewLandmark(null);
                }}
              >
                ⚡ {t("传送至此地标")}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
