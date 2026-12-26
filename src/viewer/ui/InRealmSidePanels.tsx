import { useState } from "react";
import { t, type AppLanguage } from "../../i18n";
import { SHOWROOM_BOOTHS, type ShowroomBooth, resolveParcelPermissions, type UserRole } from "../store/useShowroomStore";
import type {
  PlacedWorldObject,
  FavoriteBodyItem,
  FavoriteClothingItem,
  FavoriteItem,
  FavoriteObjectItem,
} from "../social/favoritesAndSearch";
import type { UnifiedInventoryRecord } from "../../services/inventoryCloudApi";
import type { SavedOutfitPreset } from "../social/outfitPresetsStore";
import type { TerrainPreset } from "../terrain/terrainEngine";
import type { TerrainTexturePresetId } from "../terrain/terrainTextures";
import type { AvatarAccessoryId, OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import { UnifiedInventoryTreePanel } from "../social/UnifiedInventoryTreePanel";
import type { SlActionId } from "./slMenuSchema";

export type IrCameraMode = "follow" | "mouselook" | "alt-zoom" | "scripted" | "flycam";

export interface InRealmSidePanelsProps {
  panel: "inventory" | "places" | "camera" | "move" | "build";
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
  onRezDecor?: (item: UnifiedInventoryRecord) => void;
  onTeleportToLandmark?: (
    x: number,
    z: number,
    label: string,
    terrainPreset?: TerrainPreset,
    spaceTier?: "chatroom" | "room" | "town" | "residential" | "private-land" | "anna" | "sandbox",
  ) => void;
  onCaptureLandmarkPreview?: () => string | null;
  onSaveCurrentLandmark?: (name: string) => void;
  onApplyTexture?: (layerIndex: 0 | 1 | 2 | 3, presetId: TerrainTexturePresetId, label: string) => void;
  onUnequipAll?: () => void;
  onRemoveFavorite?: (id: string) => void;
  onApplyOutfitPreset?: (preset: SavedOutfitPreset) => void;
  onCaptureOutfitPreview?: () => string | null;
  onToggleBaseOutfit?: () => void;
  activeVrmUrl?: string | null;
  baseOutfitEquipped?: boolean;
  activeOutfitTheme?: OutfitThemeId;
  equippedAccessories?: AvatarAccessoryId[];
  equippedMakehumanIds?: string[];
  requestedKindFilter?: "object" | "landmark" | "bodypart" | "clothing" | "texture" | null;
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

/** Compact dockable panels for the remaining rail entries (no auto-popups). */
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
  onRezDecor,
  onTeleportToLandmark,
  onCaptureLandmarkPreview,
  onSaveCurrentLandmark,
  onApplyTexture,
  onUnequipAll,
  onRemoveFavorite,
  onApplyOutfitPreset,
  onCaptureOutfitPreview,
  onToggleBaseOutfit,
  activeVrmUrl,
  baseOutfitEquipped,
  activeOutfitTheme,
  equippedAccessories,
  equippedMakehumanIds,
  requestedKindFilter,
  onTeleportBooth,
  onDispatchMenuAction,
  cameraMode,
  onSetCameraMode,
  isFlying,
}: InRealmSidePanelsProps) {
  const [query, setQuery] = useState("");
  const permissions = resolveParcelPermissions(role);
  const selectedObject = placedObjects.find((o) => o.instanceId === selectedObjectId) ?? null;

  // One Inventory everywhere: collections, cloud assets, landmarks and outfits are
  // all folders inside this single Firestorm-style tree. No separate Favorites UI.
  if (panel === "inventory") {
    return (
      <div className="ir-panel-body ir-inventory-host">
        <UnifiedInventoryTreePanel
          favorites={[...favorites]}
          activeVrmUrl={activeVrmUrl}
          baseOutfitEquipped={baseOutfitEquipped}
          activeOutfitTheme={activeOutfitTheme}
          equippedAccessories={equippedAccessories}
          equippedMakehumanIds={equippedMakehumanIds}
          onApplyBody={onApplyBody}
          onApplyClothing={onApplyClothing}
          onRezObject={onRezObject}
          onRezDecor={onRezDecor}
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
          uiLanguage={uiLanguage}
        />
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
            onClick={() => onDispatchMenuAction("world.map")}
          >
            {t("World Map")}
          </button>
          <button
            type="button"
            className={isSignedIn ? "ir-menu-action" : "ir-menu-action disabled"}
            disabled={!isSignedIn}
            aria-disabled={!isSignedIn}
            style={!isSignedIn ? { opacity: 0.4, cursor: "not-allowed" } : undefined}
            title={!isSignedIn ? t("探索者模式无法收藏地标，请先登录") : undefined}
            onClick={() => onDispatchMenuAction("world.landmark")}
          >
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
