import { useState } from "react";
import { t } from "../../i18n";
import { UnifiedInventoryTreePanel } from "./UnifiedInventoryTreePanel";
import type { SavedOutfitPreset } from "./outfitPresetsStore";
import type { UnifiedInventoryRecord } from "../../services/inventoryCloudApi";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "../avatar/freeAvatarCatalogue";
import type { TerrainPreset } from "../terrain/terrainEngine";
import type { TerrainTexturePresetId } from "../terrain/terrainTextures";
import {
  type DirectoryPerson,
  type DirectoryPlace,
  type FavoriteBodyItem,
  type FavoriteCategory,
  type FavoriteClothingItem,
  type FavoriteItem,
  type FavoriteLandmarkItem,
  type FavoriteObjectItem,
  getPlaceHeatScore,
  type HeatCategory,
  type PlaceSortMode,
  type PlacedWorldObject,
  rankPlacesBySort,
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
  onCaptureLandmarkPreview?: () => string | null;
  // Inventory & Search actions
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
  activeVrmUrl,
  activeOutfitTheme,
  baseOutfitEquipped,
  equippedAccessories,
  equippedMakehumanIds,
  onToggleBaseOutfit,
  onUnequipAll,
  onApplyOutfitPreset,
  onCaptureOutfitPreview,
  onCaptureLandmarkPreview,
  onApplyBody,
  onApplyClothing,
  onRezObject,
  onRezUnifiedDecor,
  onTeleportToLandmark,
  onSaveCurrentLandmark,
  onSavePlaceAsLandmark,
  onApplyTexture,
  onRemoveFavorite,
  onPreviewPersonAvatar,
  requestedFavCategory,
}: FavoritesAndSearchPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"all" | "people" | "places">("all");
  const [placeSortMode, setPlaceSortMode] = useState<PlaceSortMode>("popularity");
  const [placeHeatKind, setPlaceHeatKind] = useState<HeatCategory>("romantic");

  if (!open) return null;

  const customLandmarks = favorites.filter(
    (item): item is FavoriteLandmarkItem => item.category === "landmark",
  );
  const requestedKindFilter =
    requestedFavCategory === "body"
      ? "bodypart"
      : requestedFavCategory === "object" ||
          requestedFavCategory === "landmark" ||
          requestedFavCategory === "clothing" ||
          requestedFavCategory === "texture"
        ? requestedFavCategory
        : null;

  const matchedPeople = searchScope === "places" ? [] : searchPeople(searchQuery);
  const matchedPlaces =
    searchScope === "people"
      ? []
      : rankPlacesBySort(searchPlaces(searchQuery, undefined, customLandmarks), placeSortMode, placeHeatKind);

  return (
    <aside className="avatar-panel" data-imago-window="inventory-search" aria-label={t("Inventory and People/Places Search")}>
      <div className="avatar-panel-header" data-imago-window-header>
        <strong>{activeTab === "favorites" ? t("My Inventory") : t("Search")}</strong>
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
          📂 {t("My Inventory")}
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
              onCaptureLandmarkPreview={onCaptureLandmarkPreview}
              requestedKindFilter={requestedKindFilter}
            />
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

    </aside>
  );
}
