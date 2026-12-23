import { useMemo, useState } from "react";
import { t, type AppLanguage } from "../../i18n";
import { SHOWROOM_BOOTHS, type ShowroomBooth } from "../store/useShowroomStore";
import type { PlacedWorldObject, FavoriteBodyItem, FavoriteClothingItem, FavoriteItem, FavoriteLandmarkItem, FavoriteObjectItem } from "../social/favoritesAndSearch";
import { resolveParcelPermissions, type UserRole } from "../store/useShowroomStore";
import type { SlActionId } from "./slMenuSchema";
import { LandmarkPreviewCard } from "./LandmarkPreviewCard";
import { DT_FAVORITE_ID, encodeFavoriteObjectDrag } from "./inventoryDropPayload";

export type IrCameraMode = "follow" | "mouselook" | "alt-zoom" | "scripted" | "flycam";

export interface InRealmSidePanelsProps {
  panel: "favorites" | "places" | "camera" | "move" | "build";
  uiLanguage: AppLanguage;
  isSignedIn: boolean;
  role: UserRole;
  landOwnerModeAvailable: boolean;
  favorites: readonly FavoriteItem[];
  placedObjects: readonly PlacedWorldObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onUpdatePlacedObject: (id: string, patch: Partial<PlacedWorldObject>) => void;
  onApplyBody: (item: FavoriteBodyItem) => void;
  onApplyClothing: (item: FavoriteClothingItem) => void;
  onRezObject: (item: FavoriteObjectItem, dropPos?: { x: number; y: number; z: number }) => void;
  onTeleportToLandmark?: (landmark: FavoriteLandmarkItem) => void;
  onCaptureLandmarkPreview?: () => string | null;
  onTeleportBooth: (booth: ShowroomBooth) => void;
  onDispatchMenuAction: (actionId: SlActionId) => void;
  cameraMode: IrCameraMode;
  onSetCameraMode: (mode: IrCameraMode) => void;
  isFlying: boolean;
}

const CAMERA_MODES: readonly { id: IrCameraMode; zh: string; en: string }[] = [
  { id: "follow", zh: "跟随视角", en: "Follow" },
  { id: "mouselook", zh: "第一人称", en: "Mouselook" },
  { id: "alt-zoom", zh: "自由焦点", en: "Alt-Zoom" },
  { id: "scripted", zh: "导演机位", en: "Scripted" },
  { id: "flycam", zh: "自由飞拍", en: "Flycam" },
];

type FavCategory = "all" | "body" | "clothing" | "landmark" | "object" | "texture";

function matchesFavCategory(item: FavoriteItem, category: FavCategory): boolean {
  if (category === "all") return true;
  if (category === "landmark") return "landmark" in item || item.category === "landmark";
  return item.category === category;
}

/** Compact dockable panels for the remaining 5 rail entries (no auto-popups). */
export function InRealmSidePanels({
  panel,
  uiLanguage,
  isSignedIn,
  role,
  landOwnerModeAvailable,
  favorites,
  placedObjects,
  selectedObjectId,
  onSelectObject,
  onUpdatePlacedObject,
  onApplyBody,
  onApplyClothing,
  onRezObject,
  onTeleportToLandmark,
  onCaptureLandmarkPreview,
  onTeleportBooth,
  onDispatchMenuAction,
  cameraMode,
  onSetCameraMode,
  isFlying,
}: InRealmSidePanelsProps) {
  const [query, setQuery] = useState("");
  const [favCategory, setFavCategory] = useState<FavCategory>("all");
  const permissions = resolveParcelPermissions(role);
  const landmarks = useMemo(
    () => favorites.filter((item): item is FavoriteLandmarkItem => item.category === "landmark"),
    [favorites],
  );

  const visibleFavorites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return favorites
      .filter((item) => matchesFavCategory(item, favCategory))
      .filter((item) => !q || item.name.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q))
      .slice(0, 60);
  }, [favorites, favCategory, query]);

  const selectedObject = placedObjects.find((o) => o.instanceId === selectedObjectId) ?? null;

  if (panel === "favorites") {
    return (
      <div className="ir-panel-body">
        <input
          type="search"
          className="ir-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search cached assets...")}
          aria-label={t("Search cached assets")}
        />
        <div className="ir-filter-bar">
          {(["all", "body", "clothing", "landmark", "object", "texture"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={favCategory === cat ? "ir-filter-chip active" : "ir-filter-chip"}
              onClick={() => setFavCategory(cat)}
            >
              {t(cat === "all" ? "全部" : cat === "body" ? "身体" : cat === "clothing" ? "服装" : cat === "landmark" ? "地标" : cat === "object" ? "物体" : "贴图")}
            </button>
          ))}
        </div>
        <div className={`ir-list${favCategory === "landmark" ? " ir-landmark-list" : ""}`}>
          {visibleFavorites.length === 0 && <div className="ir-empty">{t("No matching assets")}</div>}
          {visibleFavorites.map((item) => {
            if (item.category === "landmark" && onTeleportToLandmark) {
              return (
                <LandmarkPreviewCard
                  key={item.id}
                  landmark={item}
                  allLandmarks={landmarks}
                  uiLanguage={uiLanguage}
                  onTeleport={onTeleportToLandmark}
                  onCaptureSnapshot={onCaptureLandmarkPreview}
                />
              );
            }
            if (item.category === "object") {
              const encoded = encodeFavoriteObjectDrag(item);
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className="ir-list-row ir-drag-object-row"
                  draggable
                  title={t("按住拖到地面指定位置放置")}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DT_FAVORITE_ID, encoded.favoriteId);
                    e.dataTransfer.setData(encoded.mime, encoded.payload);
                    e.dataTransfer.setData("text/plain", encoded.plain);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => onRezObject(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onRezObject(item);
                    }
                  }}
                >
                  <span className="ir-list-name">⠿ {item.name}</span>
                  <span className="ir-list-sub">{t("拖放 / 摆放")}</span>
                </div>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                className="ir-list-row"
                onClick={() => {
                  if (item.category === "body") onApplyBody(item as FavoriteBodyItem);
                  else if (item.category === "clothing") onApplyClothing(item as FavoriteClothingItem);
                  else if ("x" in item && "z" in item) {
                    const lm = item as FavoriteItem & { x: number; z: number; name: string };
                    onDispatchMenuAction("content.inventory");
                    onDispatchMenuAction("world.map");
                    void lm;
                  }
                }}
              >
                <span className="ir-list-name">{item.name}</span>
                <span className="ir-list-sub">{item.subtitle}</span>
              </button>
            );
          })}
        </div>
        <div className="ir-panel-footer">
          <button type="button" className="ir-primary-btn" onClick={() => onDispatchMenuAction("content.inventory")}>
            {t("Open Full Inventory")}
          </button>
        </div>
      </div>
    );
  }

  if (panel === "places") {
    return (
      <div className="ir-panel-body">
        <input
          type="search"
          className="ir-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search places or people...")}
          aria-label={t("Search places or people")}
        />
        <div className="ir-section-title">{t("Open Spaces")}</div>
        <div className="ir-list">
          {SHOWROOM_BOOTHS.filter((booth) => !query || booth.name.toLowerCase().includes(query.toLowerCase())).map((booth) => (
            <button key={booth.id} type="button" className="ir-list-row" onClick={() => onTeleportBooth(booth)}>
              <span className="ir-list-name">{booth.name}</span>
              <span className="ir-list-sub">{t("Teleport")}</span>
            </button>
          ))}
        </div>
        <div className="ir-panel-footer ir-menu-action-grid">
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("comm.friends")}>
            {t("People")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("comm.conversations")}>
            {t("Conversations")}
          </button>
          <button
            type="button"
            className="ir-menu-action"
            onClick={() => {
              if (!isSignedIn) {
                onDispatchMenuAction("world.teleportHome");
                return;
              }
              onDispatchMenuAction("world.map");
            }}
          >
            {t("World Map")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("world.landmark")}>
            {t("Save Landmark")}
          </button>
        </div>
      </div>
    );
  }

  if (panel === "camera") {
    return (
      <div className="ir-panel-body">
        <div className="ir-section-title">{t("Camera Mode")}</div>
        <div className="ir-menu-action-grid">
          {CAMERA_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={cameraMode === mode.id ? "ir-menu-action active" : "ir-menu-action"}
              aria-pressed={cameraMode === mode.id}
              onClick={() => onSetCameraMode(mode.id)}
            >
              {uiLanguage === "en" ? mode.en : mode.zh}
            </button>
          ))}
        </div>
        <div className="ir-section-title">{t("Capture & Broadcast")}</div>
        <div className="ir-menu-action-grid">
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("adv.snapshot")}>
            {t("Snapshot")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("adv.liveStream")}>
            {t("Live / OBS")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("me.camera")}>
            {t("Focus & DOF")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("adv.styleFilter")}>
            {t("Photo Filter")}
          </button>
        </div>
      </div>
    );
  }

  if (panel === "move") {
    return (
      <div className="ir-panel-body">
        <div className="ir-section-title">{t("Movement")}</div>
        <div className="ir-menu-action-grid">
          <button type="button" className={!isFlying ? "ir-menu-action active" : "ir-menu-action"} onClick={() => onDispatchMenuAction("me.movement.walk")}>
            {t("Walk / Run")}
          </button>
          <button type="button" className={isFlying ? "ir-menu-action active" : "ir-menu-action"} onClick={() => onDispatchMenuAction("me.movement.fly")}>
            {t("Fly")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("me.movement.sitOrStand")}>
            {t("Sit / Stand")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("me.movement.controls")}>
            {t("Movement Controls")}
          </button>
        </div>
        <div className="ir-section-title">{t("View")}</div>
        <div className="ir-menu-action-grid">
          <button
            type="button"
            className={cameraMode === "mouselook" ? "ir-menu-action active" : "ir-menu-action"}
            onClick={() => onSetCameraMode(cameraMode === "mouselook" ? "follow" : "mouselook")}
          >
            {t("First / Third Person")}
          </button>
          <button
            type="button"
            className={cameraMode === "alt-zoom" ? "ir-menu-action active" : "ir-menu-action"}
            onClick={() => onSetCameraMode(cameraMode === "alt-zoom" ? "follow" : "alt-zoom")}
          >
            {t("Orbit View")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("world.teleportHome")}>
            {t("Go Home")}
          </button>
          <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("help.shortcuts")}>
            {t("All Shortcuts")}
          </button>
        </div>
      </div>
    );
  }

  // Build Inspector — context-driven, docks on the right, permission-gated.
  const canBuild = isSignedIn && (permissions.allowCreateObjects || landOwnerModeAvailable);
  return (
    <div className="ir-panel-body ir-build-inspector">
      {!canBuild && (
        <div className="ir-notice">
          <span>{t("Build requires creator permission on this parcel. Switch to Creator mode or ask the land owner.")}</span>
        </div>
      )}
      <div className="ir-section-title">{t("Import Model")}</div>
      <div className="ir-menu-action-grid">
        <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("build.upload.glb")}>
          GLB / glTF
        </button>
        <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("build.upload.slXml")}>
          OBJ / SL XML
        </button>
        <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("build.open")}>
          {t("Build Tools")}
        </button>
        <button type="button" className="ir-menu-action" onClick={() => onDispatchMenuAction("build.terrain")}>
          {t("Terrain")}
        </button>
      </div>

      <div className="ir-section-title">{t("Scene Objects")}</div>
      <div className="ir-list ir-object-list">
        {placedObjects.length === 0 && <div className="ir-empty">{t("No placed objects")}</div>}
        {placedObjects.slice(-40).map((obj) => (
          <button
            key={obj.instanceId}
            type="button"
            className={selectedObjectId === obj.instanceId ? "ir-list-row active" : "ir-list-row"}
            onClick={() => onSelectObject(selectedObjectId === obj.instanceId ? null : obj.instanceId)}
          >
            <span className="ir-list-name">{obj.name || obj.favoriteId || obj.instanceId}</span>
            <span className="ir-list-sub">{obj.instanceId.slice(0, 10)}</span>
          </button>
        ))}
      </div>

      {selectedObject && (
        <>
          <div className="ir-section-title">{t("Transform")}</div>
          <label className="ir-range-row">
            <span>{t("Position X")}</span>
            <strong>{selectedObject.x?.toFixed?.(2) ?? "—"}</strong>
            <input
              type="range"
              min={-128}
              max={128}
              step={0.25}
              value={selectedObject.x ?? 0}
              disabled={!canBuild}
              onChange={(e) => onUpdatePlacedObject(selectedObject.instanceId, { x: Number(e.target.value) })}
            />
          </label>
          <label className="ir-range-row">
            <span>{t("Position Z")}</span>
            <strong>{selectedObject.z?.toFixed?.(2) ?? "—"}</strong>
            <input
              type="range"
              min={-128}
              max={128}
              step={0.25}
              value={selectedObject.z ?? 0}
              disabled={!canBuild}
              onChange={(e) => onUpdatePlacedObject(selectedObject.instanceId, { z: Number(e.target.value) })}
            />
          </label>
          <label className="ir-range-row">
            <span>{t("Rotation Y")}</span>
            <strong>{Math.round((selectedObject.rotationY ?? 0) * 57.2958)}°</strong>
            <input
              type="range"
              min={0}
              max={6.28}
              step={0.05}
              value={selectedObject.rotationY ?? 0}
              disabled={!canBuild}
              onChange={(e) => onUpdatePlacedObject(selectedObject.instanceId, { rotationY: Number(e.target.value) })}
            />
          </label>
          <label className="ir-range-row">
            <span>{t("Scale")}</span>
            <strong>{(selectedObject.scale ?? 1).toFixed(2)}</strong>
            <input
              type="range"
              min={0.1}
              max={4}
              step={0.05}
              value={selectedObject.scale ?? 1}
              disabled={!canBuild}
              onChange={(e) => onUpdatePlacedObject(selectedObject.instanceId, { scale: Number(e.target.value) })}
            />
          </label>
          <label className="ir-check-row">
            <span>{t("Texture Repeat / Stretch")}</span>
            <input
              type="checkbox"
              checked={Boolean(selectedObject.stretchTextures)}
              disabled={!canBuild}
              onChange={(e) => onUpdatePlacedObject(selectedObject.instanceId, { stretchTextures: e.target.checked })}
            />
          </label>
          <div className="ir-menu-action-grid">
            <button type="button" className="ir-menu-action" disabled={!canBuild} onClick={() => onDispatchMenuAction("build.tool.move")}>
              {t("Move")}
            </button>
            <button type="button" className="ir-menu-action" disabled={!canBuild} onClick={() => onDispatchMenuAction("build.tool.rotate")}>
              {t("Rotate")}
            </button>
            <button type="button" className="ir-menu-action" disabled={!canBuild} onClick={() => onDispatchMenuAction("build.tool.scale")}>
              {t("Scale")}
            </button>
            <button type="button" className="ir-menu-action" disabled={!canBuild} onClick={() => onDispatchMenuAction("build.options.landImpact")}>
              {t("Unlink Parts")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
