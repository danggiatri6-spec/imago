import { t } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import type {
  AssetLoadState,
  AvatarExpressionPreset,
  AvatarGesturePreset,
  VrmMetaSummary,
} from "../../types";
import {
  type AvatarAccessoryId,
  getWearableSpec,
  type OutfitThemeId,
  type VrmNativeWearableMesh,
} from "../avatar/freeAvatarCatalogue";
import { validateVrmaFile, validateVrmFile } from "../avatar/vrmUtils";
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

const EXPRESSIONS: Array<{ id: AvatarExpressionPreset; label: string }> = [
  { id: "neutral", label: "平静" },
  { id: "happy", label: "开心" },
  { id: "relaxed", label: "放松" },
  { id: "surprised", label: "惊讶" },
  { id: "sad", label: "难过" },
  { id: "angry", label: "生气" },
];

const GESTURES: Array<{ id: AvatarGesturePreset; label: string }> = [
  { id: "idle", label: "站立" },
  { id: "wave", label: "招手" },
  { id: "bow", label: "鞠躬" },
];

export interface FavoritesAndSearchPanelProps {
  open: boolean;
  activeTab: SocialPanelTab;
  onChangeTab: (tab: SocialPanelTab) => void;
  onClose: () => void;
  favorites: FavoriteItem[];
  placedObjects: PlacedWorldObject[];
  // Unified Body (VRM / VRMA / Expression / Gesture) props
  activeVrmUrl: string | null;
  vrmMeta: VrmMetaSummary | null;
  vrmLoadState: AssetLoadState;
  vrmError: string | null;
  vrmaClipName: string | null;
  vrmaLoadState: AssetLoadState;
  vrmaError: string | null;
  hasVrma: boolean;
  vrmaPlaying: boolean;
  expression: AvatarExpressionPreset;
  gesture: AvatarGesturePreset;
  onSelectLocalVrm: (file: File) => void;
  onSelectVrmUrl: (url: string) => void;
  onSelectLocalVrma: (file: File) => void;
  onToggleVrmaPlaying: () => void;
  onClearVrma: () => void;
  onChangeExpression: (next: AvatarExpressionPreset) => void;
  onChangeGesture: (next: AvatarGesturePreset) => void;
  // Unified Clothing (Outfits / Accessories / Props / Native VRM meshes / Unequip All) props
  activeOutfitTheme: OutfitThemeId;
  baseOutfitEquipped: boolean;
  equippedAccessories: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  nativeWearables: VrmNativeWearableMesh[];
  hiddenVrmMeshIds: string[];
  onToggleBaseOutfit: () => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  onChangeOutfitTheme: (next: OutfitThemeId) => void;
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
  vrmMeta,
  vrmLoadState,
  vrmError,
  vrmaClipName,
  vrmaLoadState,
  vrmaError,
  hasVrma,
  vrmaPlaying,
  expression,
  gesture,
  onSelectLocalVrm,
  onSelectVrmUrl,
  onSelectLocalVrma,
  onToggleVrmaPlaying,
  onClearVrma,
  onChangeExpression,
  onChangeGesture,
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

  useEffect(() => {
    if (requestedFavCategory) setFavCategory(requestedFavCategory);
  }, [requestedFavCategory]);
  const [favFilter, setFavFilter] = useState("");
  const [newLandmarkName, setNewLandmarkName] = useState("");
  const [targetTextureLayer, setTargetTextureLayer] = useState<0 | 1 | 2 | 3>(1);

  const vrmInputRef = useRef<HTMLInputElement | null>(null);
  const vrmaInputRef = useRef<HTMLInputElement | null>(null);
  const [vrmUrlInput, setVrmUrlInput] = useState("");
  const [localVrmErr, setLocalVrmErr] = useState<string | null>(null);
  const [localVrmaErr, setLocalVrmaErr] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"all" | "people" | "places">("all");
  const [placeSortMode, setPlaceSortMode] = useState<PlaceSortMode>("popularity");
  const [placeHeatKind, setPlaceHeatKind] = useState<HeatCategory>("romantic");

  if (!open) return null;

  const hasCustomVrm = Boolean(activeVrmUrl);
  const customLandmarks = favorites.filter(
    (item): item is FavoriteLandmarkItem => item.category === "landmark",
  );

  const filteredFavorites = favorites.filter((item) => {
    if (item.category !== favCategory) return false;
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

  const handleVrmFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validateVrmFile(file.name, file.size);
    if (!check.valid) {
      setLocalVrmErr(check.error ?? "Invalid VRM file.");
      return;
    }
    setLocalVrmErr(null);
    onSelectLocalVrm(file);
  };

  const handleVrmUrlSubmit = () => {
    const trimmed = vrmUrlInput.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setLocalVrmErr("URL 必须以 http:// 或 https:// 开头");
        return;
      }
    } catch {
      setLocalVrmErr("VRM URL 格式不正确");
      return;
    }
    setLocalVrmErr(null);
    onSelectVrmUrl(trimmed);
    setVrmUrlInput("");
  };

  const handleVrmaFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validateVrmaFile(file.name, file.size);
    if (!check.valid) {
      setLocalVrmaErr(check.error ?? "Invalid VRMA file.");
      return;
    }
    setLocalVrmaErr(null);
    onSelectLocalVrma(file);
  };

  return (
    <aside className="avatar-panel" aria-label={t("Favorites and People/Places Search")}>
      <div className="avatar-panel-header">
        <strong>{activeTab === "favorites" ? "库存 / 收藏夹 (Inventory)" : "搜索 (人物 · 地点)"}</strong>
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
          ★ 收藏夹 ({favorites.length})
        </button>
        <button
          type="button"
          className={activeTab === "search" ? "filter active" : "filter"}
          onClick={() => onChangeTab("search")}
        >
          🔍 搜索人物 / 地点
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

          {/* BODY TAB EXTRAS: Custom VRM Upload/URL, VRMA Animation, Expression & Gesture */}
          {favCategory === "body" && (
            <div className="avatar-panel-section" style={{ marginBottom: 8 }}>
              <input
                ref={vrmInputRef}
                type="file"
                accept=".vrm"
                style={{ display: "none" }}
                onChange={handleVrmFile}
              />
              <input
                ref={vrmaInputRef}
                type="file"
                accept=".vrma"
                style={{ display: "none" }}
                onChange={handleVrmaFile}
              />
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 11, padding: "5px 10px" }}
                  onClick={() => vrmInputRef.current?.click()}
                >
                  + 上传本地 .vrm
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11 }}
                  disabled={!hasCustomVrm}
                  onClick={() => vrmaInputRef.current?.click()}
                  title={hasCustomVrm ? "导入外部 .vrma 动作" : "请先切换到一个 VRM 身体"}
                >
                  + 导入 .vrma 动作
                </button>
                {hasVrma && (
                  <>
                    <button type="button" className="filter active" style={{ fontSize: 11 }} onClick={onToggleVrmaPlaying}>
                      {vrmaPlaying ? "暂停" : "播放"}
                    </button>
                    <button type="button" className="filter" style={{ fontSize: 11 }} onClick={onClearVrma}>
                      停止
                    </button>
                  </>
                )}
              </div>

              <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input
                  type="url"
                  className="auth-input"
                  style={{ flex: 1, padding: "5px 8px", fontSize: 11 }}
                  value={vrmUrlInput}
                  onChange={(e) => setVrmUrlInput(e.target.value)}
                  placeholder="粘贴 .vrm 链接导入到身体收藏..."
                />
                <button type="button" className="filter" style={{ fontSize: 11 }} onClick={handleVrmUrlSubmit}>
                  导入
                </button>
              </div>

              {vrmaLoadState === "loading" && (
                <p className="muted" style={{ fontSize: 11, margin: "2px 0" }}>{t("正在加载 VRMA 动作…")}</p>
              )}
              {vrmLoadState === "loading" && (
                <p className="muted" style={{ fontSize: 11, margin: "2px 0" }}>{t("正在加载 VRM 身体…")}</p>
              )}
              {vrmMeta && (
                <p className="muted" style={{ fontSize: 11, margin: "2px 0" }}>
                  当前身体：{vrmMeta.title} (VRM {vrmMeta.version})
                </p>
              )}
              {vrmaClipName && hasVrma && (
                <p style={{ fontSize: 11, margin: "2px 0", color: "#b8f36b" }}>
                  正在播放动作：{vrmaClipName}
                </p>
              )}
              {(localVrmErr || vrmError || localVrmaErr || vrmaError) && (
                <p style={{ fontSize: 11, margin: "2px 0", color: "#fca5a5" }}>
                  {localVrmErr ?? vrmError ?? localVrmaErr ?? vrmaError}
                </p>
              )}

              <div style={{ marginTop: 6 }}>
                <p className="avatar-panel-label" style={{ marginBottom: 4 }}>表情 & 动作</p>
                <div className="avatar-chip-row" style={{ marginBottom: 4 }}>
                  {EXPRESSIONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={expression === item.id ? "filter active" : "filter"}
                      style={{ fontSize: 11 }}
                      onClick={() => onChangeExpression(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="avatar-chip-row">
                  {GESTURES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={gesture === item.id ? "filter active" : "filter"}
                      style={{ fontSize: 11 }}
                      onClick={() => onChangeGesture(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* CLOTHING TAB EXTRAS: Currently Worn Bar + Unequip All + Native VRM Mesh Toggles */}
          {favCategory === "clothing" && (
            <div className="avatar-panel-section" style={{ marginBottom: 8 }}>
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

              {hasCustomVrm && nativeWearables.length > 0 && (
                <div style={{ marginTop: 6 }}>
                  <p className="avatar-panel-label" style={{ marginBottom: 4 }}>
                    {t("VRM 自带服饰部件 (点击卸下/穿回)")}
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

          {/* TEXTURE TAB EXTRAS */}
          {favCategory === "texture" && (
            <div className="avatar-panel-section" style={{ marginBottom: 8 }}>
              <p className="avatar-panel-label">{t("应用贴图到 SL 地形高度层")}</p>
              <div className="avatar-chip-row">
                {([0, 1, 2, 3] as const).map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={targetTextureLayer === idx ? "filter active" : "filter"}
                    style={{ fontSize: 11 }}
                    onClick={() => setTargetTextureLayer(idx)}
                  >
                    L{idx + 1} {["浅滩", "平原", "山坡", "峰顶"][idx]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Favorites Item List */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filteredFavorites.map((item) => {
              if (item.category === "body") {
                const isActive = activeVrmUrl === item.vrmUrl;
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{item.subtitle}</div>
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
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{item.subtitle}</div>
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
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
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
                return (
                  <div
                    key={item.id}
                    className="avatar-panel-meta"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {SPACE_TIER_LABELS[item.spaceTier]} · ({item.x.toFixed(0)}, {item.z.toFixed(0)})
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
                        传送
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
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        background: texItem.swatchHex,
                        border: "1px solid rgba(255,255,255,0.28)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{texItem.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{texItem.subtitle}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11, flexShrink: 0 }}
                    onClick={() => onApplyTexture(targetTextureLayer, texItem.presetId, texItem.name)}
                  >
                    应用 L{targetTextureLayer + 1}
                  </button>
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
                  场景已摆放物体 ({placedObjects.length})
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
                    title="点击收回该物体"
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
