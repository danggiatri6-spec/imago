import { t } from "../../i18n";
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
  // Favorites & Search actions
  onApplyBody: (item: FavoriteBodyItem) => void;
  onApplyClothing: (item: FavoriteClothingItem) => void;
  onRezObject: (item: FavoriteObjectItem) => void;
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
  chatroom: "Private Chatroom",
  room: "Room",
  town: "Town",
  residential: "Residential Area",
  "private-land": "Private Land",
  anna: "Anna Private Parcel (512×512㎡)",
  sandbox: "Sandbox (1024×1024㎡)",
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
  onToggleNativeWearable,
  onUnequipAll,
  onApplyBody,
  onApplyClothing,
  onRezObject,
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
  const [bodyFolder, setBodyFolder] = useState<"all" | "makehuman" | "vrm" | "secondlife" | "skins">("all");
  const [bodySubTab, setBodySubTab] = useState<"avatars" | "shape" | "skin">("avatars");
  const [appearanceModal, setAppearanceModal] = useState<"shape" | "skin" | null>(null);
  const [previewTexture, setPreviewTexture] = useState<FavoriteTextureItem | null>(null);

  useEffect(() => {
    if (!previewTexture && !appearanceModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPreviewTexture(null);
        setAppearanceModal(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewTexture, appearanceModal]);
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

  const getBodyFolder = (item: FavoriteBodyItem): "makehuman" | "vrm" | "secondlife" | "skins" => {
    if (item.bodyFolder) return item.bodyFolder;
    if (item.kind === "skin") return "skins";
    if (item.makehumanId) return "makehuman";
    if (!item.vrmUrl || item.vrmUrl.startsWith("ruth-max://")) return "secondlife";
    return "vrm";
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
    <aside className="avatar-panel" aria-label={t("Favorites and People/Places Search")}>
      <div className="avatar-panel-header">
        <strong>{activeTab === "favorites" ? t("Inventory & Favorites") : t("Search (People · Places)")}</strong>
        <button type="button" className="filter" onClick={onClose} aria-label={t("Close panel")}>
          ×
        </button>
      </div>

      {/* Top Mode Switch: 收藏夹 vs 搜索 */}
      <div className="avatar-chip-row" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={activeTab === "favorites" ? "filter active" : "filter"}
          onClick={() => onChangeTab("favorites")}
        >
          {t("★ Favorites")} ({favorites.length})
        </button>
        <button
          type="button"
          className={activeTab === "search" ? "filter active" : "filter"}
          onClick={() => onChangeTab("search")}
        >
          {t("🔍 Search People / Places")}
        </button>
      </div>

      {activeTab === "favorites" ? (
        <>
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
                  {t(cat.label)} ({count})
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
            placeholder={`${t("Filter")} ${t(FAVORITE_CATEGORY_META.find((c) => c.id === favCategory)?.label ?? "")} ${t("favorites...")}`}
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
                    { id: "all", label: "All" },
                    { id: "clothes", label: "📁 Clothes" },
                    { id: "hair", label: "📁 Hair" },
                    { id: "footwear", label: "📁 Footwear" },
                    { id: "accessories", label: "📁 Accessories" },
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
                      {t(cf.label)} ({count})
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <p className="avatar-panel-label" style={{ margin: 0 }}>
                  {t("Currently Worn")} ({equippedAccessories.length + (!hasCustomVrm && baseOutfitEquipped ? 1 : 0)})
                </p>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  disabled={!hasAnyWorn}
                  onClick={onUnequipAll}
                >
                  {t("Unequip All")}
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
                    {t("Base Outfit")} {baseOutfitEquipped ? "×" : `(${t("Unequipped")})`}
                  </button>
                )}
                {activeOutfitTheme !== "original" && (
                  <button
                    type="button"
                    className="filter active"
                    style={{ fontSize: 11 }}
                    onClick={() => onChangeOutfitTheme("original")}
                  >
                    {t("Outfit Theme")} ×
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
                      title={t("Click to unequip")}
                    >
                      {t(spec?.label ?? accId)} ×
                    </button>
                  );
                })}
              </div>

              {hasCustomVrm && nativeWearables.length > 0 && (
                <div style={{ marginTop: 6 }}>
                  <p className="avatar-panel-label" style={{ marginBottom: 4 }}>
                    {t("VRM Wearable Parts (click to unequip/equip)")}
                  </p>
                  <div className="avatar-chip-row">
                    {nativeWearables.map((mesh) => {
                      const worn = !hiddenVrmMeshIds.includes(mesh.id);
                      return (
                        <button
                          key={mesh.id}
                          type="button"
                          className={worn ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          onClick={() => onToggleNativeWearable(mesh.id)}
                        >
                          {mesh.name} {worn ? "×" : "+"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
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
                placeholder="Enter a landmark name (defaults to current coordinates)"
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
                {t("+ Save Current Location")}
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
                        <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>{t(item.name)}</div>
                        <div className="muted" style={{ fontSize: 11, color: "#475569" }}>{t(item.subtitle)}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={isActive ? "filter active" : "filter"}
                        style={{ fontSize: 11 }}
                        onClick={() => onApplyBody(item)}
                      >
                        {isActive ? "In Use" : "Switch"}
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
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{t(item.name)}</div>
                        <div className="muted" style={{ fontSize: 11 }}>{t(item.subtitle)}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={worn ? "filter active" : "filter"}
                        style={{ fontSize: 11 }}
                        onClick={() => onApplyClothing(item)}
                      >
                        {worn ? "Unequip" : "Wear"}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title={t("Remove from Favorites")}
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
                    title={t("Drag into the 3D scene to place")}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-inrealm-favorite-id", item.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, cursor: "grab" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{t(item.name)}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{t(item.subtitle)}</div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                        onClick={() => onRezObject(item)}
                      >
                        {t("Place")}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title="Remove from Favorites"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              }

              if (item.category === "landmark") {
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{t(item.name)}</div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {t(SPACE_TIER_LABELS[item.spaceTier])} · ({item.x.toFixed(0)}, {item.z.toFixed(0)})
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ fontSize: 11, padding: "4px 8px" }}
                        onClick={() =>
                          onTeleportToLandmark(item.x, item.z, item.name, item.terrainPreset)
                        }
                      >
                        {t("Teleport")}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onRemoveFavorite(item.id)}
                        title="Remove from Favorites"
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
                    title="Click to preview texture"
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
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{t(texItem.name)}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{t(texItem.subtitle)}</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      onClick={() => setPreviewTexture(texItem)}
                    >
                      {t("Preview")}
                    </button>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      disabled={!texItem.presetId}
                      onClick={() => { if (texItem.presetId) onApplyTexture(1, texItem.presetId, texItem.name); }}
                    >
                      {t("Apply")}
                    </button>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11 }}
                      onClick={() => onRemoveFavorite(texItem.id)}
                      title="Delete Permanently"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredFavorites.length === 0 && (
              <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>
                {t("No matching favorites in this category.")}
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
                {t("✨ Open Creator Menu (Import .glb)")}
              </button>
            </div>
          )}

          {/* Currently Placed Objects in Scene (when in 物体 tab) */}
          {favCategory === "object" && placedObjects.length > 0 && (
            <div className="avatar-panel-section" style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <p className="avatar-panel-label" style={{ margin: 0 }}>
                  {t("Objects Placed in Scene")} ({placedObjects.length})
                </p>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={onClearPlacedObjects}
                >
                  {t("Remove All")}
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
                    title="Click to remove this object"
                  >
                    {obj.name} ×
                  </button>
                ))}
              </div>
            </div>
          )}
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
            placeholder={t("Search people by name, @handle, place, town, or tag...")}
            aria-label={t("Search people and places")}
          />

          <div className="avatar-chip-row" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={searchScope === "all" ? "filter active" : "filter"}
              onClick={() => setSearchScope("all")}
            >
              {t("All")}
            </button>
            <button
              type="button"
              className={searchScope === "people" ? "filter active" : "filter"}
              onClick={() => setSearchScope("people")}
            >
              {t("People")} ({matchedPeople.length})
            </button>
            <button
              type="button"
              className={searchScope === "places" ? "filter active" : "filter"}
              onClick={() => setSearchScope("places")}
            >
              {t("Places")} ({matchedPlaces.length})
            </button>
          </div>

          {/* People Results */}
          {matchedPeople.length > 0 && (
            <div className="avatar-panel-section">
              <p className="avatar-panel-label">{t("People")} ({matchedPeople.length})</p>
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
                        ● {person.status === "online" ? "Online" : person.status === "in-room" ? "In Room" : "Away"}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 11, margin: "2px 0 6px" }}>
                      {t(person.role)} · {t("at")} {t(person.locationName)}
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
                            `${person.name} ${t("location")} (${person.locationName})`,
                          )
                        }
                      >
                        {t("Go to Location")}
                      </button>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11 }}
                        onClick={() => onPreviewPersonAvatar(person)}
                      >
                        {t("Try This Avatar")}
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
                <p className="avatar-panel-label" style={{ margin: 0 }}>{t("Places")} ({matchedPlaces.length})</p>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className={placeSortMode === "popularity" ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => setPlaceSortMode("popularity")}
                  >
                    {t("Sort by Popularity")}
                  </button>
                  <button
                    type="button"
                    className={placeSortMode === "heat" ? "filter active" : "filter"}
                    style={{ fontSize: 10, padding: "2px 7px" }}
                    onClick={() => setPlaceSortMode("heat")}
                  >
                    {t("Sort by Heat")}
                  </button>
                </div>
              </div>
              {placeSortMode === "heat" && (
                <div style={{ display: "flex", gap: 4, marginBottom: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      { id: "romantic", label: "💘 Romance Heat" },
                      { id: "friendship", label: "🤝 Friendship Heat" },
                      { id: "local", label: "🏙️ Local Heat" },
                    ] as const
                  ).map((hk) => (
                    <button
                      key={hk.id}
                      type="button"
                      className={placeHeatKind === hk.id ? "filter active" : "filter"}
                      style={{ fontSize: 10, padding: "2px 7px" }}
                      onClick={() => setPlaceHeatKind(hk.id)}
                    >
                      {t(hk.label)}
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
                        <strong style={{ fontSize: 12 }}>{t(place.name)}</strong>
                        <span className="muted" style={{ fontSize: 10 }}>
                          👥 {place.onlineCount} · 🔥 {getPlaceHeatScore(place, placeHeatKind)}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 11, margin: "2px 0 6px" }}>
                        {t(SPACE_TIER_LABELS[place.spaceTier])} · {t(place.subtitle)}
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
                          {t("Teleport Now")}
                        </button>
                        <button
                          type="button"
                          className={alreadySaved ? "filter active" : "filter"}
                          style={{ fontSize: 11 }}
                          disabled={alreadySaved}
                          onClick={() => onSavePlaceAsLandmark(place)}
                        >
                          {alreadySaved ? "Landmark Saved" : "★ Save Landmark"}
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
              {t("No people or places found for")} “{searchQuery}”.
            </p>
          )}
        </>
      )}

      {appearanceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={appearanceModal === "shape" ? t("Editing Shape") : t("Editing Skin")}
          onClick={() => setAppearanceModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1450,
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
              aria-label="Close Appearance Editor"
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
          aria-label={`${t("Texture Preview: ")}${previewTexture.name}`}
          onClick={() => setPreviewTexture(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1500,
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
              <span>{t("Color / Identifier:")} {previewTexture.swatchHex}</span>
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
                    {t("Apply Texture")}
                  </button>
                )}
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 12 }}
                  onClick={() => setPreviewTexture(null)}
                >
                  {t("Close")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
