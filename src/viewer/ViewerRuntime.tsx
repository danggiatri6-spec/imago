import { t } from "../i18n";
import { ShowcaseEnhancerBridge } from "../scene/ShowcaseEnhancerBridge";
import { SHOWCASE_ENV_PRESETS, type ShowcaseEnvPresetId } from "../scene/EnvironmentManager";
import type { HudVariantGroup } from "../scene/InteractionRunner";
import type { ExhibitCategory } from "../converter/folderReader";
import { parseInRealmLocationParams } from "../services/inrealmPreviewBridge";
import { canManageScene, loadCustomSims } from "../services/customSimsStore";
import { AvatarStudioCaptureOverlay, type AvatarStudioTabId } from "./avatar/AvatarStudioCaptureOverlay";
import {
  APPEARANCE_FOCUS_EVENT,
  OPEN_APPEARANCE_FLOATER_EVENT,
  SlShapeEditorPanel,
  SlSkinEditorPanel,
  type AppearanceFocusZone,
} from "./avatar/SlShapeAndSkinEditor";
import type { AppearanceEditFocus } from "./camera/slCamera";
import { RiverSplineSurface } from "./environment/RiverSplineSurface";
import { LocalLakeSurface } from "./environment/LocalLakeSurface";
import { WaterfallSurface } from "./environment/WaterfallSurface";
import type { RiverSplinePoint } from "./environment/waterRuntime";
import { DEFAULT_MULTI_WATER_CONFIG, type MultiWaterConfig, type LocalLakeBodySpec } from "./environment/multiWaterSystem";
import { loadSceneWaterSystem, sampleSceneWaterSurface, WATER_SYSTEM_SAVE_EVENT, type SceneWaterSystemState } from "./terrain/waterSystemSpec";
import { UnderwaterAndCausticsLayer } from "./environment/UnderwaterAndCausticsLayer";
import { WaterM6InteractionLayer } from "./environment/WaterM6InteractionLayer";
import { WaterM7RainLayer } from "./environment/WaterM7RainLayer";
import { RemotePeersLayer } from "./multiplayer/RemotePeersLayer";
import {
  runCreatorPublishPreflight,
  savePublishedRecord,
  type CreatorPublishReport,
} from "../services/creatorPublishFlow";
import {
  UNDERWATER_OPTICAL_PRESETS,
  type UnderwaterCameraState,
  type UnderwaterOpticalPresetId,
} from "./environment/waterM4M5";
import {
  loadUserPreferences,
  saveUserPreferences,
  type SavedAvatarPose,
} from "../services/userPreferencesStore";
import {
  deleteMeshBlobFromDb,
  hydrateLocalMeshUrls,
  hydratePlacedObjectTexturesFromIndexedDb,
  offloadPlacedObjectTexturesToIndexedDb,
  sanitizeRestoredPlacedObjects,
  saveMeshBlobToDb,
} from "../services/meshAssetDb";
import {
  deleteInventoryItemOnBackend,
  fetchDeletedInventoryIds,
  isApiConfigured,
} from "../services/worldApi";
import {
  loadSyncedWorldVisibility,
  loadTrustedSession,
  saveSyncedWorldVisibility,
  type TrustedSessionUser,
  type WorldVisibility,
} from "../services/platformSession";
import type { DynamicCollider } from "./physics/bounds";
import { PerformanceBaselineTracker, type PerformanceBaselineSnapshot } from "./runtime/budget";
import { scheduleWebGLRestoreVerification } from "./runtime/webglRecovery";
import { parseRuthMaxVariantFromUri } from "./avatar/ruthMaxAvatarLoader";
import { getMakeHumanEntryById } from "./avatar/makehumanLoader";
import { registerCustomMakeHumanSkinEntry } from "./avatar/makehumanCatalogue";
import { createCustomMakeHumanSkinEntry, exportCustomMakeHumanSkin, hydrateCustomMakeHumanSkinUrls, importCustomMakeHumanSkinPackage, saveCustomMakeHumanSkin, type CustomMakeHumanSkin } from "./avatar/customMakehumanSkinStore";
import { getDefaultVrmAvatarUrl } from "./avatar/freeAvatarCatalogue";
import {
  BUILTIN_EXPRESSION_PACKS,
  createEmptyVrmLiveFaceState,
  getExpressionPackPeakFrame,
  type VrmLiveFaceState,
} from "./avatar/expressionPackLibrary";
import {
  showroomStore,
  useShowroomSelector,
  type ShowroomBooth,
} from "./store/useShowroomStore";
import { isApprovedCreator, resolveViewerRole } from "./store/rolePolicy";
import { SlDesktopShell } from "./ui/SlDesktopShell";
import { getExplorerActionIds } from "./ui/slMenuSchema";
import type { PieActionId, SlActionId } from "./ui/slMenuSchema";

// Signed-out Explorers may only trigger browsing actions, whatever the caller is.
const EXPLORER_ACTION_IDS = getExplorerActionIds();
import {
  buildObjectLslDialog,
  DEFAULT_AVSITTER_POSES,
  DEFAULT_CREATOR_HUD_SWATCHES,
  parseSlChannelCommand,
} from "./social/lslFurnitureRuntime";
import { LslHostManager } from "./lsl/lslRuntime";
import { getCopyableObjectInventoryItems } from "./social/objectInventory";
import { LSL_DEFAULT_OBJECT_SCRIPT } from "./lsl/lslPresets";
import {
  AVATAR_STYLE_SPECS,
  DEFAULT_AVATAR_STYLE,
  type AvatarStyleConfig,
} from "./avatar/avatarStyleConverter";
import { SocialChatVoicePanel } from "./social/SocialChatVoicePanel";
import { resolveChatFaceFocusTarget, type ChatPartnerTarget } from "./social/chatFocusPolicy";
import {
  MobileTouchOverlay,
  createEmptyMobileTouchInput,
  type MobileTouchInputState,
} from "./controls/MobileTouchOverlay";
import { MobileLobbyHome } from "./controls/MobileLobbyHome";
import {
  type BroadcastStudioConfig,
  CameraCapturePanel,
  DEFAULT_BROADCAST_CONFIG,
  DEFAULT_STUDIO_LIGHTING,
  getCaptureFilterCss,
  type PhotoFilterId,
  type StudioLightingSettings,
} from "./social/CameraCapturePanel";
import { SpaceSceneLayer } from "./social/SpaceSceneLayer";
import { PonlaiIslandSceneLayer } from "./social/PonlaiIslandSceneLayer";
import { PONLAI_WATER_LEVEL_Y, samplePonlaiIslandHeight } from "./social/ponlaiHeightfield";
import { UltraWaterSceneLayer } from "./ultrawater/UltraWaterSceneLayer";
import { SL_CAMERA_FOV } from "./physics/slScaleStandard";
import { InRealmSkyboxSceneLayer, sampleSkyboxDeckHeight, type InRealmSkyboxVariant } from "./skybox/InRealmSkyboxSceneLayer";
import { islandHeight as sampleUltraWaterIslandHeight } from "./ultrawater/vendor/scene/islandHeight.js";
import {
  Component,
  type ErrorInfo,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Environment, Grid, Lightformer } from "@react-three/drei";
import {
  type AssetLoadState,
  type AvatarExpressionPreset,
  type AvatarGesturePreset,
  type PerformanceBudget,
  type ScenePrimitiveSpec,
  type SceneVector3,
  type ViewerLifecycleState,
  type VrmMetaSummary,
  type WorldSceneManifest,
} from "../types";
import { DEFAULT_DEMO_SCENE } from "../features/discovery/demoCatalogue";
import { GltfModel } from "./assets/GltfModel";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./avatar/freeAvatarCatalogue";
import { CameraControlsPanel } from "./camera/CameraControlsPanel";
import {
  type FollowPreset,
  getSlCameraModeLabel,
  SCRIPTED_CAMERA_PRESETS,
  type ScriptedCameraParams,
  type SlCameraMode,
} from "./camera/slCamera";
import { SlCameraController } from "./camera/SlCameraController";
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  ENVIRONMENT_MOOD_PRESETS,
  type EnvironmentMoodId,
  type EnvironmentSettings,
  loadSavedEnvironmentPresets,
  resolveAtmosphereFromEnvironment,
  type SavedCustomEnvironmentPreset,
  saveEnvironmentPresetsToStorage,
} from "./environment/environmentConfig";
import { EnvironmentPanel } from "./environment/EnvironmentPanel";
import { interpolateDayCycle, parseEepAsset, resolveSharedEnvironment, type EepEnvironmentAsset } from "./environment/dayCycle";
import { SHARED_WET_UNIFORMS } from "./environment/wetSurfaceMaterial";
import { SkyAtmosphere } from "./environment/SkyAtmosphere";
import { WATER_MODE_PRESETS } from "./environment/waterConfig";
import { WaterSurface } from "./environment/WaterSurface";
import { WorldFilterPostProcess } from "./environment/WorldFilterPostProcess";
import type { CustomFilterPreset, WorldShaderFilterParams } from "./environment/customFilterPresets";
import { applyBehaviorEvent, loadBehaviorProfile, saveBehaviorProfile, SpatialHeatmapEngine, type BehaviorEvent, type UserBehaviorProfile } from "./social/hybridBehaviorEngine";
import { SceneObject } from "./interaction/SceneObjects";
import { type RenderMetrics } from "./runtime/budget";
import {
  getQualitySettings,
  loadSavedQualityPreset,
  loadSavedReducedMotionPref,
  resolveReducedMotion,
  type QualityPreset,
  type ReducedMotionPreference,
  saveQualityPreset,
} from "./runtime/quality";
import { detectWebGLSupport } from "./runtime/webglSupport";
import { LandEditorPanel } from "./terrain/LandEditorPanel";
import { TerrainStudioModal } from "./terrain/TerrainStudioModal";
import { loadSavedTerrainPbrLayers, saveTerrainPbrLayers } from "./terrain/terrainPbrStorage";
import { addParcelAccessEntry, bootstrapSpaceParcels, isCloudSpaceId, joinSpaceParcels, listSpaceParcels, removeParcelAccessEntry, subdivideSpaceParcel, updateSpaceParcel } from "../services/landParcelApi";
import { fetchRegionEnvironment, updateRegionSettings } from "../services/regionEstateApi";
import { decodeSlRawHeightmap, encodeSlRawHeightmap, SL_RAW_TERRAIN_RESOLUTION } from "./terrain/slRawHeightmap";
import { decodeImageHeightmap, decodeOpenSimFloatHeightmap, decodeTerragenHeightmap, encodeOpenSimFloatHeightmap } from "./terrain/openSimHeightmap";
import { CREATOR_LIGHT_CATALOG } from "./social/favoritesAndSearch";
import { calculateSceneLandImpact } from "./social/sceneLandImpact";
import { CreatorMenuPanel } from "./social/CreatorMenuPanel";
import { InRealmControlPanel } from "./ui/InRealmControlPanel";
import { LocalMapModal } from "./social/LocalMapModal";
import { createPlacedGlbObject, stripMeshExtension, validateMeshFile, validateMeshUrl, type ImportedGlbAsset } from "./social/creatorGlbImport";
import { exportEntireSkyboxToGlb, exportUserItemsAndTexturesToGlb, filterUserPlacedObjects } from "./social/userGlbBundleExporter";
import { saveImagoSceneToInRealm } from "../services/inrealmSceneBridge";
import type { SlPrimShape } from "./social/slXmlObjectImport";
import { registerLocalMeshFile, registerObjCompanionAssets, type ObjCompanionAssets } from "./assets/UniversalMeshModel";
import {
  ANNA_OCEAN_SIZE,
  ANNA_TERRAIN_SIZE,
  SANDBOX_OCEAN_SIZE,
  SANDBOX_TERRAIN_SIZE,
  createAnnaParcel,
  createSandboxParcel,
  createDefaultParcels,
  generateTerrainHeightfield,
  mergeAdjacentParcels,
  type LandParcel,
  sampleTerrainHeight,
  applyTerrainHeightfieldPatch,
  snapToSlParcelGrid,
  TERRAIN_RESOLUTION,
  TERRAIN_SIZE,
  type TerrainPreset,
  type TerraformTool,
} from "./terrain/terrainEngine";
import { TerrainSurface } from "./terrain/TerrainSurface";
import { ForestGladeLayer } from "./terrain/ForestGladeLayer";
import { AlpineValleyLayer } from "./terrain/AlpineValleyLayer";
import { InRealmCloudSceneLayer } from "./terrain/InRealmCloudSceneLayer";
import { collectWalkableMeshes, computeWalkableTopY, sampleWalkableMeshGround } from "./physics/walkableMeshSurface";
import {
  listParcelDecorInstances,
  rezInRealmItem,
  updateParcelDecorInstance,
  copyParcelDecorInstance,
  removeParcelDecorInstance,
} from "../services/inrealmDecorApi";
import { sampleAlpineValleyLocalHeight } from "./terrain/alpineValleyWorld";
import { FOREST_GLADE_CLEAR_HALF } from "./terrain/treegen";
import {
  DEFAULT_ELEVATION_RANGES,
  normalizeTerrainElevationRanges,
  type TerrainElevationRanges,
  type TerrainTextureLayer,
  type TerrainTexturePresetId,
} from "./terrain/terrainTextures";
import {
  createDefaultFavorites,
  loadDeletedFavoriteIds,
  persistDeletedFavoriteId,
  type DirectoryPerson,
  type DirectoryPlace,
  type FavoriteCategory,
  type FavoriteBodyItem,
  type FavoriteClothingItem,
  type FavoriteItem,
  type FavoriteObjectItem,
  SL_PRIM_CATALOG,
  linkObjectsIntoRoot,
  unlinkAllParts,
  unlinkSinglePart,
  type GlbSubMeshInfo,
  type PlacedWorldObject,
  DIRECTORY_PEOPLE,
  isHeatmapEnabledTier,
} from "./social/favoritesAndSearch";
import {
  FavoritesAndSearchPanel,
  type SocialPanelTab,
} from "./social/FavoritesAndSearchPanel";
import { makeOutfitPreviewDataUrl } from "./social/outfitPresetsStore";
import {
  canTeleportToChatroom,
  type ChatroomAccessPolicy,
  loadChatroomPolicy,
  saveChatroomPolicy,
} from "./social/chatroomAccess";
import { InteractiveMirror, type MirrorQualityMode } from "./social/InteractiveMirror";
import { ObjectEditPanel } from "./social/ObjectEditPanel";
import { BuildWorkspaceBar } from "./ui/BuildWorkspaceBar";
import { attachWindowDragManager, IMAGO_WINDOW_SELECTOR } from "./ui/windowDrag";
import { decodeInventoryDrop, isInventoryDragTypes } from "./ui/inventoryDropPayload";
import { resolveRezPlacement } from "./ui/rezDropPlacement";
import {
  buildScriptInfoSummary,
  serializeObjectToBackupJson,
  serializeObjectToSlXml,
} from "./social/objectPieActions";
import {
  canUndoDomain,
  createEmptyCreatorHistory,
  getWorkspaceTabAccess,
  markCreatorWorkspaceSaved,
  popCreatorRedo,
  popCreatorUndo,
  pushCreatorHistory,
  resolveActiveWorkspaceTab,
  snapPrimPlacementPoint,
  type CreatorHistoryEntry,
  type QuickPrimSpec,
  type CreatorHistoryState,
  type CreatorWorkspaceTab,
} from "./ui/creatorWorkspaceState";
import {
  type ObjectEditInteractionMode,
  PlacedObjectsLayer,
  type SlGizmoMode,
  type SlGizmoSpace,
} from "./social/PlacedObjectsLayer";
import {
  buildSafetyPreset,
  type InstancePrivacyLevel,
  type SafetyShieldConfig,
  SPACE_TIER_CONFIGS,
  SpaceAndSafetyPanel,
  type SpaceTierId,
} from "./social/SpaceAndSafetyPanel";
import { ShortcutsModal } from "./ui/ShortcutsModal";
import { MiniMapFloater } from "./ui/MiniMapFloater";

interface BoundaryState {
  hasError: boolean;
  message?: string;
}

class ViewerErrorBoundary extends Component<{ children: ReactNode; onError?: (error: Error) => void }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    // Notify the runtime so it can expose the pure-chat recovery path.
    this.props.onError?.(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="viewer-fallback" role="alert">
          <strong>{t("3D Viewer encountered a rendering error")}</strong>
          <p>{this.state.message ?? t("Please retry or return to the world catalogue.")}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function MetricsMonitor({
  onMetrics,
}: {
  onMetrics: (m: RenderMetrics, avgFrameMs: number) => void;
}) {
  const { gl } = useThree();
  const frameRef = useRef(0);
  const accumMsRef = useRef(0);

  useFrame((_, delta) => {
    const clampedMs = Math.min(250, Math.max(1, delta * 1000));
    accumMsRef.current += clampedMs;
    frameRef.current += 1;
    if (frameRef.current >= 30) {
      const avgFrameMs = accumMsRef.current / frameRef.current;
      frameRef.current = 0;
      accumMsRef.current = 0;
      onMetrics(
        {
          drawCalls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
        },
        avgFrameMs,
      );
    }
  });

  return null;
}

export interface ViewerRuntimeProps {
  worldId: string;
  title: string;
  description?: string;
  visibility?: string;
  isDemo?: boolean;
  manifest?: WorldSceneManifest;
  budget?: PerformanceBudget;
  allowFirstPerson?: boolean;
  showHud?: boolean;
  defaultVrmUrl?: string | null;
  sessionUserId?: string | null;
  /** Server-derived platform role from /api/auth/me; never read from localStorage for authorization. */
  sessionRole?: string | null;
  initialSpaceTier?: SpaceTierId;
  initialTerrainPreset?: TerrainPreset;
  scenePreset?: "default" | "ponlai" | "ultrawater" | "skybox-golden" | "skybox-aurora" | "skybox-cloud";
  initialCreatorMode?: boolean;
  onCaptureWorldScreenshot?: (worldId: string, dataUrl: string) => void;
  onSelectObject?: (spec: ScenePrimitiveSpec) => void;
  exhibitModelUrl?: string | null;
  exhibitCategory?: ExhibitCategory;
  exhibitSceneJsonUrl?: string | null;
  /** Opens the admin-approval Creator promotion request dialog in the host shell. */
  onApplyForCreator?: () => void;
  onOpenLocalPipeline?: () => void;
  /** Return to the host home shell; invoked from the InRealm logo in the desktop menu bar. */
  onGoHome?: () => void;
  /** Notify the host shell when pure-chat mode takes over so global HUD can unmount. */
  onPureChatModeChange?: (active: boolean) => void;
}


function StudioPortraitLights({
  settings,
  avatarPosRef,
}: {
  settings: StudioLightingSettings;
  avatarPosRef: { current: THREE.Vector3 };
}) {
  const rigRef = useRef<THREE.Group | null>(null);
  useFrame(() => {
    if (!rigRef.current || !settings.enabled) return;
    const av = avatarPosRef.current;
    rigRef.current.position.set(av.x, av.y, av.z);
    rigRef.current.rotation.y = (settings.angleDeg * Math.PI) / 180;
  });

  if (!settings.enabled) return null;
  return (
    <group ref={rigRef} name="StudioPortraitLights">
      <pointLight
        position={[1.35, 1.95, 1.85]}
        color={settings.keyColor}
        intensity={settings.keyIntensity * 4.5}
        distance={9}
        decay={1.6}
      />
      <pointLight
        position={[-1.65, 1.45, 1.4]}
        color={settings.keyColor}
        intensity={settings.keyIntensity * 2.0}
        distance={8}
        decay={1.8}
      />
      <pointLight
        position={[0.0, 2.25, -1.75]}
        color={settings.rimColor}
        intensity={settings.rimIntensity * 5.2}
        distance={9}
        decay={1.5}
      />
    </group>
  );
}

const WATER_HUE_STOPS = ["#0a7e8c", "#0c4b85", "#082454", "#0a6658", "#324b69"] as const;

function resolveInRealmWaterTint(
  baseDeep: string,
  baseShallow: string,
  waterHue: number | undefined,
  waterSkySync: number | undefined,
  skyHorizonHex: string,
): { deepColor: string; shallowColor: string } {
  if (waterHue === undefined && waterSkySync === undefined) {
    return { deepColor: baseDeep, shallowColor: baseShallow };
  }
  const hue = Math.max(0, Math.min(1, waterHue ?? 0.25));
  const scaled = hue * (WATER_HUE_STOPS.length - 1);
  const idx = Math.min(WATER_HUE_STOPS.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const deep = new THREE.Color(WATER_HUE_STOPS[idx]).lerp(new THREE.Color(WATER_HUE_STOPS[idx + 1]), frac);
  const skySync = Math.max(0, Math.min(1, waterSkySync ?? 0.45));
  deep.lerp(new THREE.Color(skyHorizonHex), skySync * 0.42);
  const shallow = deep.clone().lerp(new THREE.Color("#22d3ee"), 0.36);
  return {
    deepColor: `#${deep.getHexString()}`,
    shallowColor: `#${shallow.getHexString()}`,
  };
}

export function ViewerRuntime({
  worldId,
  title,
  description = "",
  visibility = "private",
  manifest = DEFAULT_DEMO_SCENE,
  showHud = true,
  defaultVrmUrl = getDefaultVrmAvatarUrl(),
  sessionUserId = null,
  sessionRole = null,
  initialSpaceTier,
  initialTerrainPreset,
  scenePreset,
  initialCreatorMode = false,
  onCaptureWorldScreenshot,
  onSelectObject,
  exhibitModelUrl = null,
  exhibitCategory = "other",
  exhibitSceneJsonUrl = null,
  onApplyForCreator,
  onOpenLocalPipeline,
  onGoHome,
  onPureChatModeChange,
}: ViewerRuntimeProps) {
  const [showcaseEnvEnabled, setShowcaseEnvEnabled] = useState<boolean>(Boolean(exhibitModelUrl));
  const [showcaseEnvPreset, setShowcaseEnvPreset] = useState<ShowcaseEnvPresetId>("minimal-studio");
  const [showcaseScaleRef, setShowcaseScaleRef] = useState<boolean>(false);
  const [showcaseForestMode, setShowcaseForestMode] = useState<boolean>(false);
  const [showcaseHudGroups, setShowcaseHudGroups] = useState<HudVariantGroup[]>([]);
  const showcaseHudSelectRef = useRef<((groupIdx: number, variantId: string) => void) | null>(null);
  useEffect(() => {
    setShowcaseEnvEnabled(Boolean(exhibitModelUrl));
    if (!exhibitModelUrl || exhibitCategory !== "foliage") {
      setShowcaseForestMode(false);
    }
  }, [exhibitModelUrl, exhibitCategory]);
  const [, forceLanguageRender] = useState(0);
  useEffect(() => {
    const onLanguageChange = () => forceLanguageRender((value) => value + 1);
    window.addEventListener("imago-language-change", onLanguageChange);
    return () => window.removeEventListener("imago-language-change", onLanguageChange);
  }, []);
  useEffect(() => attachWindowDragManager(), []);
  const initialPrefs = useMemo(
    () =>
      loadUserPreferences(
        sessionUserId ?? (typeof window === "undefined" ? null : loadTrustedSession()?.userId),
      ),
    // Only compute once on mount for initial state hydration
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [, setLifecycle] = useState<ViewerLifecycleState>("initializing");
  const [assetState, setAssetState] = useState<AssetLoadState>(
    manifest.modelAssetUrl ? "queued" : "loaded",
  );
  const [, setAssetProgress] = useState<number>(manifest.modelAssetUrl ? 0 : 100);
  const [assetRetryKey, setAssetRetryKey] = useState(0);
  const [assetError, setAssetError] = useState<string | null>(null);

  // Unified Environment state (Sky, Lighting, Water/Wave Height, Coastal Surf, Water Level)
  const [envSettings, setEnvSettings] = useState<EnvironmentSettings>(() => ({
    ...DEFAULT_ENVIRONMENT_SETTINGS,
    waterMode: manifest.water?.enabled === false ? "off" : (manifest.water?.mode ?? "ocean"),
    waveHeight: manifest.water?.waveHeight ?? DEFAULT_ENVIRONMENT_SETTINGS.waveHeight,
    waveSpeed: manifest.water?.waveSpeed ?? DEFAULT_ENVIRONMENT_SETTINGS.waveSpeed,
    waterLevelY: manifest.water?.levelY ?? DEFAULT_ENVIRONMENT_SETTINGS.waterLevelY,
    ...(initialPrefs?.envSettingsByWorld?.[worldId] ?? (worldId.startsWith("sim-") ? {} : (initialPrefs?.envSettings ?? {}))),
  }));
  const [regionSharedEnvironment, setRegionSharedEnvironment] = useState<EepEnvironmentAsset | null>(null);
  useEffect(() => {
    let active = true;
    setRegionSharedEnvironment(null);
    if (!isCloudSpaceId(worldId)) return () => { active = false; };
    void fetchRegionEnvironment(worldId).then((raw) => {
      if (!active || !raw.format) return;
      try {
        const asset = parseEepAsset(raw);
        setRegionSharedEnvironment(asset);
        const now = new Date();
        const currentMinute = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
        setEnvSettings((prev) => ({ ...prev, ...asset.sky, ...asset.water, ...interpolateDayCycle(asset.dayCycle, currentMinute) }));
      } catch {
        // Older Region settings without an Imago EEP asset are ignored.
      }
    }).catch(() => {
      // Offline or unpublished Space: keep the local environment.
    });
    return () => { active = false; };
  }, [worldId]);

  const waterModeBeforeHideRef = useRef<EnvironmentSettings["waterMode"]>(manifest.water?.mode ?? "ocean");
  const [envPanelOpen, setEnvPanelOpen] = useState(false);
  const [customEnvPresets, setCustomEnvPresets] = useState<SavedCustomEnvironmentPreset[]>(
    loadSavedEnvironmentPresets,
  );

  // SL 5-Mode Camera System state
  const [slCameraMode, setSlCameraMode] = useState<SlCameraMode>(initialPrefs?.slCameraMode ?? "follow");
  const [followPreset, setFollowPreset] = useState<FollowPreset>(initialPrefs?.followPreset ?? "rear");
  const [altZoomTarget, setAltZoomTarget] = useState<SceneVector3>(manifest.cameraTarget);
  const [scriptedShot, setScriptedShot] = useState<ScriptedCameraParams>(
    SCRIPTED_CAMERA_PRESETS[0],
  );
  const [flycamSpeed, setFlycamSpeed] = useState(initialPrefs?.flycamSpeed ?? 9.0);
  const [flycamSmoothing, setFlycamSmoothing] = useState(initialPrefs?.flycamSmoothing ?? 0.65);
  const [cameraPanelOpen, setCameraPanelOpen] = useState(false);
  useEffect(() => {
    const toggleCameraPanel = () => setCameraPanelOpen((open) => !open);
    const resetCameraView = () => {
      setSlCameraMode("follow");
      setFollowPreset("rear");
    };
    window.addEventListener("imago:toggle-camera-panel", toggleCameraPanel);
    window.addEventListener("imago:reset-camera-view", resetCameraView);
    return () => {
      window.removeEventListener("imago:toggle-camera-panel", toggleCameraPanel);
      window.removeEventListener("imago:reset-camera-view", resetCameraView);
    };
  }, []);

  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(loadSavedQualityPreset);
  const [autoQualityAdapt] = useState<boolean>(true);
  const [reducedMotionPref] = useState<ReducedMotionPreference>(
    loadSavedReducedMotionPref,
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const criticalQualityStreakRef = useRef(0);
  const [webglProbeNonce, setWebglProbeNonce] = useState(0);
  const [webglProbeComplete, setWebglProbeComplete] = useState(false);
  const [webglSupport, setWebglSupport] = useState<ReturnType<typeof detectWebGLSupport>>({
    supported: true,
    version: "webgl2",
    rendererName: "probe-pending",
    maxTextureSize: 0,
    isSoftwareRenderer: false,
    lowMemoryDevice: false,
  });
  const webglProbeNonceRef = useRef<number | null>(null);

  useEffect(() => {
    // Capability probing creates a real browser WebGL context. Keep that side
    // effect out of render and guard Strict Mode's effect replay for each nonce.
    if (webglProbeNonceRef.current === webglProbeNonce) return;
    webglProbeNonceRef.current = webglProbeNonce;
    setWebglProbeComplete(false);
    setWebglSupport(detectWebGLSupport());
    setWebglProbeComplete(true);
  }, [webglProbeNonce]);
  const isMobileTouch = useMemo(() => typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent), []);
  const initialSpaceTierResolved: SpaceTierId = initialSpaceTier ?? initialPrefs?.spaceTier ?? "town";
  const initialAvatarLocationKey = `${worldId}:${initialSpaceTierResolved}`;
  const isUltraWaterInitial = scenePreset === "ultrawater" || worldId === "sim-ultrawater";
  const skyboxVariantInitial: InRealmSkyboxVariant | null =
    scenePreset === "skybox-golden" || worldId === "sim-skybox-golden"
      ? "skybox-golden"
      : scenePreset === "skybox-aurora" || worldId === "sim-skybox-aurora"
        ? "skybox-aurora"
        : scenePreset === "skybox-cloud" || worldId === "sim-skybox-cloud"
          ? "skybox-cloud"
          : null;
  const resolvedSpawnPoint = useMemo(() => {
    // Deep-linked coordinates (?region=...&x=...&y=...&z=...) take priority over saved pose
    // so players land directly in front of the shared item/location on first load.
    if (typeof window !== "undefined" && window.location.search) {
      const target = parseInRealmLocationParams(window.location.search);
      if (target) {
        return { x: target.x - 128, y: target.z - 24, z: target.y - 128 };
      }
    }
    const savedPose = initialPrefs?.lastAvatarPosByWorld?.[initialAvatarLocationKey];
    if (
      savedPose &&
      Number.isFinite(savedPose.x) &&
      Number.isFinite(savedPose.y) &&
      Number.isFinite(savedPose.z)
    ) {
      if (
        !isUltraWaterInitial ||
        savedPose.y >= sampleUltraWaterIslandHeight(savedPose.x, savedPose.z) - 2
      ) {
        return { x: savedPose.x, y: savedPose.y, z: savedPose.z };
      }
    }
    if (isUltraWaterInitial) {
      return { x: 148, y: 1.35, z: -256.3 };
    }
    if (skyboxVariantInitial) {
      return { x: 0, y: 0.45, z: 8 };
    }
    return manifest.spawnPoint;
  }, [initialPrefs, initialAvatarLocationKey, manifest.spawnPoint, isUltraWaterInitial, skyboxVariantInitial]);
  const lastAvatarPosByWorldRef = useRef<Record<string, SavedAvatarPose>>(
    initialPrefs?.lastAvatarPosByWorld ? { ...initialPrefs.lastAvatarPosByWorld } : {},
  );
  const placedObjectsByWorldRef = useRef<Record<string, PlacedWorldObject[]>>(
    initialPrefs?.placedObjectsByWorld ? { ...initialPrefs.placedObjectsByWorld } : {},
  );
  const envSettingsByWorldRef = useRef<Record<string, EnvironmentSettings>>(
    initialPrefs?.envSettingsByWorld ? { ...initialPrefs.envSettingsByWorld } : {},
  );
  const avatarPosRef = useRef<THREE.Vector3>(
    new THREE.Vector3(resolvedSpawnPoint.x, resolvedSpawnPoint.y, resolvedSpawnPoint.z),
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [creatorPanelOpen, setCreatorPanelOpen] = useState(false);
  const [landOwnerCreatorModeActive, setLandOwnerCreatorModeActive] = useState(false);
  // No menu/floater may open without an explicit user action. Creator mode and
  // sign-in only grant permission; the user opens the Build window from the menu.
  const [buildFloaterOpen, setBuildFloaterOpen] = useState<boolean>(false);
  const [uploadRequest, setUploadRequest] = useState(0);
  const [inventoryRequest, setInventoryRequest] = useState(0);
  const [pbrEditRequest, setPbrEditRequest] = useState(0);
  const [inRealmControlOpen, setInRealmControlOpen] = useState(false);
  const [inRealmActive, setInRealmActive] = useState(true);
  const [foamScale, setFoamScale] = useState(1.25);
  const [sceneOffset, setSceneOffset] = useState({ x: 0, y: 0, z: 0 });
  const [streamUrl, setStreamUrl] = useState("");
  const [streamPlaying, setStreamPlaying] = useState(false);
  const [streamVolume, setStreamVolume] = useState(1.0);
  const streamAudioRef = useRef<HTMLAudioElement | null>(null);
  const [localMapOpen, setLocalMapOpen] = useState(false);
  const showroomRole = useShowroomSelector((s) => s.role);
  const showroomPerms = useShowroomSelector((s) => s.permissions);
  const ruthMaxVariant = useShowroomSelector((s) => s.ruthMaxVariant);
  const miniMapOpen = useShowroomSelector((s) => s.miniMapOpen);
  const derenderedObjectIds = useShowroomSelector((s) => s.derenderedObjectIds);
  const textureRefreshNonce = useShowroomSelector((s) => s.textureRefreshNonce);
  const creatorModeEnabled = showroomPerms.allowCreateObjects;
  const [importedGlbAssets, setImportedGlbAssets] = useState<ImportedGlbAsset[]>(() => initialPrefs?.importedGlbAssets ?? []);
  const [proximityTarget, setProximityTarget] = useState<ScenePrimitiveSpec | null>(null);
  const [interactionNotice, setInteractionNotice] = useState<string | null>(null);
  const [, setBehaviorProfile] = useState<UserBehaviorProfile>(() => loadBehaviorProfile());
  const heatmapEngineRef = useRef<SpatialHeatmapEngine>(new SpatialHeatmapEngine(4, 8 * 60 * 1000));
  const trackBehaviorEvent = useCallback((event: BehaviorEvent) => {
    setBehaviorProfile((prev) => {
      const next = applyBehaviorEvent(prev, event);
      saveBehaviorProfile(next);
      return next;
    });
  }, []);

  const [autoExitRemainingSec, setAutoExitRemainingSec] = useState<number | null>(null);
  const [autoExited, setAutoExited] = useState(false);

  useEffect(() => {
    if (!interactionNotice) return;
    const timer = window.setTimeout(() => {
      setInteractionNotice(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [interactionNotice]);

  useEffect(() => {
    if (autoExitRemainingSec === null || autoExited) return;
    if (autoExitRemainingSec <= 0) {
      setAutoExitRemainingSec(null);
      setAutoExited(true);
      return;
    }
    const timer = window.setInterval(() => {
      setAutoExitRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setAutoExited(true);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [autoExitRemainingSec !== null, autoExited]);

  const startAutoExitTimer = (minutes: number) => {
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setAutoExitRemainingSec(null);
      setInteractionNotice("⏱️ 已关闭定时退出");
      return;
    }
    const clamped = Math.min(480, Math.max(1, Math.round(minutes)));
    setAutoExited(false);
    setAutoExitRemainingSec(clamped * 60);
    setInteractionNotice(`⏱️ 已设定 ${clamped} 分钟后自动退出`);
  };
  const [webglError, setWebglError] = useState<string | null>(null);
  const [canvasResetKey, setCanvasResetKey] = useState(0);
  const webglAutoRecoverRef = useRef(0);
  const baselineTrackerRef = useRef<PerformanceBaselineTracker>(new PerformanceBaselineTracker(60));
  const [perfBaseline, setPerfBaseline] = useState<PerformanceBaselineSnapshot | null>(null);
  const [underwaterState, setUnderwaterState] = useState<UnderwaterCameraState | null>(null);
  const [underwaterPreset, setUnderwaterPreset] = useState<UnderwaterOpticalPresetId>(
    initialPrefs?.underwaterPreset ?? "tropical-clear",
  );
  // Legacy local profile is only used as a display-name/id fallback for
  // offline demo mode. Authorization checks below use sessionUserId /
  // sessionRole supplied by the verified API session.
  const [trustedSession] = useState<TrustedSessionUser | null>(() =>
    typeof window === "undefined" ? null : loadTrustedSession(),
  );
  const effectiveUserId: string | undefined = sessionUserId ?? trustedSession?.userId ?? undefined;
  // Creator Mode is gated on the server-verified session only; the legacy local
  // profile in localStorage is never enough to unlock it.
  const isSignedIn = Boolean(sessionUserId);
  const [worldVisibility] = useState<WorldVisibility>(() =>
    typeof window === "undefined" ? "public" : loadSyncedWorldVisibility(title),
  );

  // Scene owners who enter the scoped Land Owner Creator Mode receive land tools only.
  const currentSceneRecord = useMemo(
    () => loadCustomSims().find((sim) => sim.id === worldId || `sim-${sim.id}` === worldId || sim.slug === worldId || `sim-${sim.slug}` === worldId) ?? null,
    [worldId],
  );
  const isCurrentSceneOwner = Boolean(
    isSignedIn && currentSceneRecord && canManageScene(currentSceneRecord, sessionUserId ?? null, sessionRole),
  );
  const canEditLand = showroomPerms.allowTerraform || (isCurrentSceneOwner && landOwnerCreatorModeActive);
  const [multiplayerEnabled, setMultiplayerEnabled] = useState(
    initialPrefs?.multiplayerEnabled ?? true,
  );
  const [, setRemotePeerCount] = useState(0);
  const [remoteMapPeers, setRemoteMapPeers] = useState<Array<{ userId: string; x: number; z: number }>>([]);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishInviteCode, setPublishInviteCode] = useState("WORLD-2026");
  const [publishReport, setPublishReport] = useState<CreatorPublishReport | null>(null);
  const [, setPublishedAtIso] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<RenderMetrics>({
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
  });

  // VRM Avatar & Wardrobe state

  // Favorites (5 categories: Body, Clothing, Object, Landmark, Texture) + People/Places Search
  const [equippedMakehumanIds, setEquippedMakehumanIds] = useState<string[]>([]);
  const [savedCustomMakeHumanSkins, setSavedCustomMakeHumanSkins] = useState<CustomMakeHumanSkin[]>([]);
  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    void hydrateCustomMakeHumanSkinUrls().then((skins) => {
      if (!active) return;
      setSavedCustomMakeHumanSkins(skins);
      for (const skin of skins) registerCustomMakeHumanSkinEntry(createCustomMakeHumanSkinEntry(skin.id, skin.name));
    }).catch((error: unknown) => {
      console.warn("Could not restore local MakeHuman skins", error);
    });
    return () => { active = false; };
  }, [isSignedIn]);
  const handleCreateMakeHumanSkin = async (file: File, name: string) => {
    const skin = await saveCustomMakeHumanSkin(file, name);
    registerCustomMakeHumanSkinEntry(createCustomMakeHumanSkinEntry(skin.id, skin.name));
    setSavedCustomMakeHumanSkins((previous) => [skin, ...previous.filter((item) => item.id !== skin.id)]);
    setInteractionNotice(`已保存 Skin：${skin.name}。它已写入 Imago 云端账户；尚未自动穿戴。`);
  };
  const handleImportMakeHumanSkin = async (file: File) => {
    try {
      const skin = await importCustomMakeHumanSkinPackage(file);
      registerCustomMakeHumanSkinEntry(createCustomMakeHumanSkinEntry(skin.id, skin.name));
      setSavedCustomMakeHumanSkins((previous) => [skin, ...previous.filter((item) => item.id !== skin.id)]);
      setEquippedMakehumanIds((previous) => [...previous.filter((id) => getMakeHumanEntryById(id)?.category !== "skins"), skin.id]);
      if (!vrmUrl || !vrmUrl.startsWith("makehuman://")) handleSelectVrmUrl("makehuman://mh-base-body");
      setInteractionNotice(`已导入并穿戴 Skin：${skin.name}`);
    } catch (error) {
      setInteractionNotice(error instanceof Error ? `Skin 导入失败：${error.message}` : "Skin 导入失败。");
    }
  };
  const handleWearMakeHumanSkin = (id: string) => {
    const skin = savedCustomMakeHumanSkins.find((item) => item.id === id);
    if (!skin) return;
    setEquippedMakehumanIds((previous) => [...previous.filter((itemId) => getMakeHumanEntryById(itemId)?.category !== "skins"), id]);
    if (!vrmUrl || !vrmUrl.startsWith("makehuman://")) handleSelectVrmUrl("makehuman://mh-base-body");
    setInteractionNotice("已穿戴 Skin：" + skin.name);
  };
  const handleExportMakeHumanSkin = async (id: string) => {
    try {
      const packageBlob = await exportCustomMakeHumanSkin(id);
      if (!packageBlob) throw new Error("找不到已保存的 Skin 文件。");
      const url = URL.createObjectURL(packageBlob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${getMakeHumanEntryById(id)?.name ?? "MakeHuman-Skin"}.imskin`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setInteractionNotice("已导出 .imskin Skin 文件。");
    } catch (error) {
      setInteractionNotice(error instanceof Error ? `Skin 导出失败：${error.message}` : "Skin 导出失败。");
    }
  };
  const [socialPanelOpen, setSocialPanelOpen] = useState(false);
  const [socialPanelTab, setSocialPanelTab] = useState<SocialPanelTab>("favorites");
  const [favorites, setFavorites] = useState<FavoriteItem[]>(() => {
    const defaults = createDefaultFavorites();
    if (typeof window === "undefined") return defaults;
    try {
      const deletedSet = new Set(loadDeletedFavoriteIds());
      const raw = window.localStorage.getItem("world_custom_landmarks_v1");
      const saved = raw ? (JSON.parse(raw) as FavoriteItem[]) : [];
      const takenRaw = window.localStorage.getItem("imago_taken_objects_v1");
      const taken = takenRaw ? (JSON.parse(takenRaw) as FavoriteObjectItem[]) : [];
      const merged = [
        ...(Array.isArray(saved)
          ? saved.filter((item) => item.category !== "body" && item.category !== "clothing")
          : []),
        ...(Array.isArray(taken) ? taken : []),
        ...defaults,
      ];
      return merged.filter((item) => !deletedSet.has(item.id));
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    const onSkinTextureUploaded = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; name: string; subtitle: string; thumbUrl: string }>).detail;
      if (!detail?.thumbUrl) return;
      setFavorites((prev) => [
        {
          id: detail.id,
          category: "texture",
          kind: "skin",
          name: detail.name,
          subtitle: detail.subtitle,
          swatchHex: "#d8b49a",
          thumbUrl: detail.thumbUrl,
        },
        ...prev,
      ]);
    };
    window.addEventListener("inrealm:texture-uploaded", onSkinTextureUploaded);
    return () => window.removeEventListener("inrealm:texture-uploaded", onSkinTextureUploaded);
  }, []);

  useEffect(() => {
    if (!isApiConfigured() || !isSignedIn) return;
    let cancelled = false;
    void fetchDeletedInventoryIds()
      .then((remoteDeletedIds) => {
        if (cancelled || remoteDeletedIds.length === 0) return;
        for (const id of remoteDeletedIds) {
          persistDeletedFavoriteId(id);
        }
        const remoteSet = new Set(remoteDeletedIds);
        setFavorites((prev) => prev.filter((item) => !remoteSet.has(item.id)));
      })
      .catch(() => {
        // Offline or unauthenticated: localStorage deleted list still applies
      });
    return () => {
      cancelled = true;
    };
  }, [isSignedIn]);
  const [createLandmarkOpen, setCreateLandmarkOpen] = useState(false);
  const [topLandmarkExpanded, setTopLandmarkExpanded] = useState(false);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasEventsAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => {
    canvasEventsAbortRef.current?.abort();
    canvasEventsAbortRef.current = null;
  }, []);
  const canvasTapStartRef = useRef<{ x: number; y: number } | null>(null);
  const last3DObjectClickRef = useRef<number>(0);
  const [capturePanelOpen, setCapturePanelOpen] = useState(false);
  const [avatarStudioOpen, setAvatarStudioOpen] = useState(false);
  const [avatarStudioTabRequest, setAvatarStudioTabRequest] = useState<{ tab: AvatarStudioTabId; nonce: number } | undefined>(undefined);
  const [selfAvatarMenuOpen, setSelfAvatarMenuOpen] = useState(false);
  const [selfMenuMode, setSelfMenuMode] = useState<"main" | "viewpoint">("main");
  const [selfProfileOpen, setSelfProfileOpen] = useState(false);
  const [appearanceEditorMode, setAppearanceEditorMode] = useState<"shape" | "skin" | null>(null);
  const [appearanceEditFocus, setAppearanceEditFocus] = useState<AppearanceEditFocus | null>(null);
  const openFirestormAppearance = useCallback((mode: "shape" | "skin") => {
    setAppearanceEditorMode(mode);
    showroomStore.setPoseStandActive(true);
    showroomStore.setQuickPrefsOpen(false);
    setAvatarGesture("idle");
    setSlCameraMode("follow");
    setFollowPreset("front");
    setAppearanceEditFocus({ zone: "full", nonce: Date.now(), panelSide: "left" });
  }, []);
  const closeFirestormAppearance = useCallback(() => {
    setAppearanceEditorMode(null);
    setAppearanceEditFocus(null);
    showroomStore.setPoseStandActive(false);
    setFollowPreset("rear");
  }, []);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const mode = (event as CustomEvent<{ mode?: "shape" | "skin" }>).detail?.mode;
      if (mode === "shape" || mode === "skin") openFirestormAppearance(mode);
    };
    window.addEventListener(OPEN_APPEARANCE_FLOATER_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_APPEARANCE_FLOATER_EVENT, onOpen);
  }, [openFirestormAppearance]);
  useEffect(() => {
    if (!appearanceEditorMode) return;
    const onFocus = (event: Event) => {
      const zone = (event as CustomEvent<{ zone?: AppearanceFocusZone }>).detail?.zone;
      if (zone) setAppearanceEditFocus({ zone, nonce: Date.now(), panelSide: "left" });
    };
    window.addEventListener(APPEARANCE_FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(APPEARANCE_FOCUS_EVENT, onFocus);
  }, [appearanceEditorMode]);
  const [selfAvatarPhoto, setSelfAvatarPhoto] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem("world_self_avatar_photo_v1");
    } catch {
      return null;
    }
  });
  const [selfBio, setSelfBio] = useState<string>(() => {
    if (typeof window === "undefined") return "热爱探索 3D 社交世界与光影创作，欢迎一起交流打卡。";
    try {
      return window.localStorage.getItem("world_self_bio_v1") || "热爱探索 3D 社交世界与光影创作，欢迎一起交流打卡。";
    } catch {
      return "热爱探索 3D 社交世界与光影创作，欢迎一起交流打卡。";
    }
  });
  const [avatarBodyShape] = useState<{ heightScale: number; widthScale: number }>(() => {
    if (typeof window === "undefined") return { heightScale: 1, widthScale: 1 };
    try {
      const raw = window.localStorage.getItem("world_avatar_body_v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { heightScale?: number; widthScale?: number };
        return {
          heightScale: typeof parsed.heightScale === "number" ? parsed.heightScale : 1,
          widthScale: typeof parsed.widthScale === "number" ? parsed.widthScale : 1,
        };
      }
    } catch {
      // ignore
    }
    return { heightScale: 1, widthScale: 1 };
  });
  const [chatPanelOpen, setChatPanelOpen] = useState(false);
  const [focusPartnerFace, setFocusPartnerFace] = useState(true);
  // Default null: opening the Chat panel MUST NOT swing the camera until a partner is confirmed
  const [activeChatPartnerId, setActiveChatPartnerId] = useState<string | null>(null);
  const [clickedPeerFocus, setClickedPeerFocus] = useState<{ name: string; landId: SpaceTierId; x: number; y: number; z: number } | null>(null);
  const [selectedPeerMenu, setSelectedPeerMenu] = useState<{
    userId: string;
    displayName: string;
    accentColor: string;
    position: [number, number, number];
    bio: string;
  } | null>(null);
  const [selectedPeerProfile, setSelectedPeerProfile] = useState<{
    userId: string;
    displayName: string;
    accentColor: string;
    position: [number, number, number];
    bio: string;
  } | null>(null);
  const [friendPeerIds, setFriendPeerIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("world_friends_v1");
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [acceptedFriends, setAcceptedFriends] = useState<Array<{ userId: string; displayName: string }>>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("world_accepted_friends_v1");
      const parsed = raw ? (JSON.parse(raw) as Array<{ userId: string; displayName: string }>) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [pendingFriendIds, setPendingFriendIds] = useState<string[]>([]);
  const [dismissPanelsNonce, setDismissPanelsNonce] = useState(0);
  const [requestedChatChannel, setRequestedChatChannel] = useState<{ id: "local" | "group" | "director"; partnerName?: string; nonce: number } | null>(null);

  const chatAvatarTargets: ChatPartnerTarget[] = [
    { id: "mary_uuid", name: "玛丽", landId: "town", x: 3.4, y: 0, z: -2.6 },
    { id: "seedsan_uuid", name: "Seed-san", landId: "town", x: -2.8, y: 0, z: -3.2 },
    { id: "alicia_uuid", name: "Alicia 爱丽丝", landId: "private-land", x: 4.8, y: 0, z: 2.2 },
  ];
  const [pureChatMode, setPureChatMode] = useState(false);
  const [mobileLobbyOpen, setMobileLobbyOpen] = useState(false);
  const [liveSubtitle, setLiveSubtitle] = useState<string | null>(null);
  const [voiceLiveState, setVoiceLiveState] = useState<{ micLive: boolean }>({ micLive: false });

  const [activeCaptureFilterId, setActiveCaptureFilterId] = useState<PhotoFilterId>(initialPrefs?.activeCaptureFilterId ?? "none");
  const [customFilterPresets, setCustomFilterPresets] = useState<CustomFilterPreset[]>(initialPrefs?.customFilterPresets ?? []);
  const [activeCustomWorldFilterId, setActiveCustomWorldFilterId] = useState<string | null>(initialPrefs?.activeCustomWorldFilterId ?? null);
  const [activeCustomPhotoFilterId, setActiveCustomPhotoFilterId] = useState<string | null>(initialPrefs?.activeCustomPhotoFilterId ?? null);
  const [livePreviewWorldParams, setLivePreviewWorldParams] = useState<WorldShaderFilterParams | null>(null);
  const [studioLighting, setStudioLighting] = useState<StudioLightingSettings>(DEFAULT_STUDIO_LIGHTING);
  const [broadcastConfig, setBroadcastConfig] = useState<BroadcastStudioConfig>(() => {
    if (typeof window === "undefined") return DEFAULT_BROADCAST_CONFIG;
    const params = new URLSearchParams(window.location.search);
    const isObs = params.get("broadcast") === "1";
    const backdropParam = params.get("backdrop");
    const backdrop =
      backdropParam === "chroma-green" || backdropParam === "chroma-blue" ? backdropParam : "world";
    const aspect = params.get("aspect") === "16:9" ? "16:9" : "9:16";
    return {
      ...DEFAULT_BROADCAST_CONFIG,
      cleanHud: isObs,
      showSafeZone: !isObs,
      backdrop,
      aspect,
    };
  });
  const chromaBgHex =
    broadcastConfig.backdrop === "chroma-green"
      ? "#00ff00"
      : broadcastConfig.backdrop === "chroma-blue"
        ? "#0047ff"
        : null;

  const [activeCaptureTab, setActiveCaptureTab] = useState<"photo" | "video" | "stream">("photo");
  const [captureRecording, setCaptureRecording] = useState<{ active: boolean; mode: "live" | "video"; seconds: number }>({
    active: false,
    mode: "video",
    seconds: 0,
  });
  const [captureCountdown, setCaptureCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [isMobileLayout, setIsMobileLayout] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false,
  );
  const mobileInputRef = useRef<MobileTouchInputState>(createEmptyMobileTouchInput());
  const liveFaceStateRef = useRef<VrmLiveFaceState>(createEmptyVrmLiveFaceState());

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 768) {
        setIsMobileLayout(true);
        setObjectEditMode("mobile-topdown");
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Role comes strictly from the verified server session. Signed-out visitors
  // are Explorers; public registration creates Player; only an Admin-approved
  // promotion yields Creator. URL ?role=creator and client toggles can never
  // elevate a Player, while owning the current land grants scoped Creator tools.
  const viewerRole = resolveViewerRole({ isSignedIn, sessionRole });
  useEffect(() => {
    showroomStore.setRole(viewerRole, isCurrentSceneOwner);
    showroomStore.setCreatorModeActive(
      (viewerRole === "creator" || viewerRole === "admin") && initialCreatorMode,
    );
  }, [viewerRole, isCurrentSceneOwner, initialCreatorMode]);

  useEffect(() => {
    showroomStore.setPlatform(isMobileLayout ? "mobile" : "desktop");
  }, [isMobileLayout]);

  // Enforce strict Explorer/Player lock: close any Creator-only panels if identity changes
  useEffect(() => {
    if (showroomRole === "player" || showroomRole === "explorer") {
      setBuildFloaterOpen(false);
      setCreatorPanelOpen(false);
      setLandPanelOpen(false);
      setLandEditMode(false);
      setEnvPanelOpen(false);
      setInRealmControlOpen(false);
    }
  }, [showroomRole, isCurrentSceneOwner]);
  const [createLandmarkName, setCreateLandmarkName] = useState("");
  const [requestedFavCategory, setRequestedFavCategory] = useState<FavoriteCategory | null>(null);
  const [placedObjects, setPlacedObjects] = useState<PlacedWorldObject[]>(() => {
    const perWorld = initialPrefs?.placedObjectsByWorld?.[worldId];
    if (Array.isArray(perWorld)) {
      return sanitizeRestoredPlacedObjects(perWorld).filter((o) => o.instanceId !== "obj-welcome-cafe");
    }
    if (worldId.startsWith("sim-") || worldId.startsWith("inrealm:")) {
      return [];
    }
    if (initialPrefs?.placedObjects && Array.isArray(initialPrefs.placedObjects)) {
      return sanitizeRestoredPlacedObjects(initialPrefs.placedObjects).filter((o) => o.instanceId !== "obj-welcome-cafe");
    }
    return [];
  });
  // Hydrate cross-device persisted decor instances from backend /api/v1/inrealm/parcels/{worldId}/instances
  useEffect(() => {
    if (!worldId) return;
    let cancelled = false;
    void listParcelDecorInstances(worldId)
      .then((instances) => {
        if (cancelled || !Array.isArray(instances) || instances.length === 0) return;
        setPlacedObjects((prev) => {
          const existingCloudIds = new Set(prev.map((o) => o.cloudInstanceId).filter(Boolean));
          const additions: PlacedWorldObject[] = [];
          for (const inst of instances) {
            if (!inst.id || existingCloudIds.has(inst.id) || !inst.assetUrl) continue;
            const [px, py, pz] = inst.position ?? [0, 0, 0];
            const [qx, qy, qz, qw] = inst.rotation ?? [0, 0, 0, 1];
            const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(qx, qy, qz, qw), "YXZ");
            const [sx, sy, sz] = inst.scale ?? [1, 1, 1];
            const baseObj = createPlacedGlbObject(
              {
                id: inst.ownedItemId || inst.assetId || inst.id,
                name: inst.itemName || "Decor",
                fileName: `${inst.itemName || "decor"}.glb`,
                url: inst.assetUrl,
                sizeBytes: 0,
                isBlobUrl: false,
                importedAtIso: inst.createdAt || new Date().toISOString(),
              },
              { x: px, y: py, z: pz },
            );
            additions.push({
              ...baseObj,
              instanceId: `cloud-${inst.id}`,
              cloudInstanceId: inst.id,
              ownedItemId: inst.ownedItemId,
              ownerId: inst.ownerUserId,
              rotationX: e.x,
              rotationY: e.y,
              rotationZ: e.z,
              scale: sx,
              scaleX: sx,
              scaleY: sy,
              scaleZ: sz,
            });
          }
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      })
      .catch(() => {
        // Offline or unauthenticated guest: keep local state cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [worldId]);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [panoramaZoomRequest, setPanoramaZoomRequest] = useState<{ factor: number; resetPos?: { x: number; y: number; z: number }; nonce: number } | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    clientX: number; clientY: number; x: number; y: number; z: number;
  } | null>(null);
  useEffect(() => {
    const clear = () => setDropPreview(null);
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, []);
  const marqueeRef = useRef<{ startX: number; startY: number; curX: number; curY: number; additive: boolean } | null>(null);
  const placedObjectsRef = useRef(placedObjects);
  placedObjectsRef.current = placedObjects;
  const creatorHistoryRef = useRef<CreatorHistoryState<PlacedWorldObject, EnvironmentSettings>>(
    createEmptyCreatorHistory<PlacedWorldObject, EnvironmentSettings>(),
  );
  const [workspaceDrawerTab, setWorkspaceDrawerTab] = useState<"import" | "export" | null>(null);
  const [primPlaceShape, setPrimPlaceShape] = useState<QuickPrimSpec["shape"] | null>(null);
  const [primGridSnap, setPrimGridSnap] = useState(true);
  const [historyMeta, setHistoryMeta] = useState<{
    canUndo: boolean;
    canRedo: boolean;
    lastUndoLabel: string | null;
    lastRedoLabel: string | null;
    dirtyCount: number;
    lastSavedAt: number | null;
  }>({
    canUndo: false,
    canRedo: false,
    lastUndoLabel: null,
    lastRedoLabel: null,
    dirtyCount: 0,
    lastSavedAt: null,
  });
  const syncHistoryMeta = useCallback(() => {
    const h = creatorHistoryRef.current;
    setHistoryMeta({
      canUndo: h.undoStack.length > 0,
      canRedo: h.redoStack.length > 0,
      lastUndoLabel: h.undoStack[h.undoStack.length - 1]?.label ?? null,
      lastRedoLabel: h.redoStack[h.redoStack.length - 1]?.label ?? null,
      dirtyCount: h.dirtyCount,
      lastSavedAt: h.lastSavedAt,
    });
  }, []);
  const pushHistoryEntry = useCallback(
    (entry: CreatorHistoryEntry<PlacedWorldObject, EnvironmentSettings>) => {
      creatorHistoryRef.current = pushCreatorHistory(creatorHistoryRef.current, entry);
      syncHistoryMeta();
    },
    [syncHistoryMeta],
  );
  const [selectedLinkpartName, setSelectedLinkpartName] = useState<string | null>(null);
  const lslPlacedObjectsRef = useRef<PlacedWorldObject[]>(placedObjects);
  lslPlacedObjectsRef.current = placedObjects;
  const previousLslObjectIdsRef = useRef(new Set(placedObjects.map((object) => object.instanceId)));
  const lslHostRef = useRef<LslHostManager | null>(null);
  if (!lslHostRef.current) {
    lslHostRef.current = new LslHostManager({
      getObjectInfo: (objectId) => {
        const obj = lslPlacedObjectsRef.current.find((o) => o.instanceId === objectId);
        return {
          id: objectId,
          name: obj?.name ?? title,
          desc: "",
          ownerId: sessionUserId ?? "local-user",
          ownerName: trustedSession?.displayName ?? "Showroom Creator",
          pos: [obj?.x ?? 0, obj?.y ?? 0, obj?.z ?? 0],
          rot: [0, 0, 0, 1],
          scale: [obj?.scale ?? 1, obj?.scale ?? 1, obj?.scale ?? 1],
          color: obj?.accentHex ?? "#ffffff",
          alpha: 1,
          hoverText: "",
          linkNumber: 1,
          primCount: 1,
        };
      },
      updateObject: (objectId, patch) => {
        setPlacedObjects((prev) =>
          prev.map((o) => {
            if (o.instanceId !== objectId) return o;
            return {
              ...o,
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.color !== undefined ? { color: patch.color } : {}),
              ...(patch.pos !== undefined ? { x: patch.pos[0], y: patch.pos[1], z: patch.pos[2] } : {}),
              ...(patch.scale !== undefined ? { scale: patch.scale[0] } : {}),
            };
          }),
        );
      },
      onSay: (channel, senderName, _senderId, message, mode) => {
        const prefix = channel !== 0 ? `[Ch ${channel}] ` : mode === "whisper" ? "(whisper) " : mode === "shout" ? "(shout) " : "";
        showroomStore.appendNearbyChat(senderName, `${prefix}${message}`, mode === "owner");
      },
      onDialog: (params) => {
        showroomStore.openSlDialog({
          id: `dlg-${Date.now().toString(36)}`,
          objectId: params.objectId,
          objectName: params.objectName,
          ownerName: params.ownerName,
          channel: params.channel,
          message: params.message,
          buttons: params.buttons,
        });
      },
      onStartAnimation: (_avatarId, animName) => {
        const lower = animName.toLowerCase();
        if (lower === "wave" || lower === "cheer" || lower === "dance" || lower === "bow") {
          setAvatarGesture(lower);
        }
      },
      onStopAnimation: () => {
        setAvatarGesture("idle");
      },
      getRegionName: () => title,
    });
  }
  useEffect(() => {
    for (const object of lslPlacedObjectsRef.current) {
      for (const entry of object.inventoryItems ?? []) {
        if (entry.kind !== "script" || entry.language !== "lsl" || !entry.running) continue;
        try {
          lslHostRef.current?.registerScript(`${object.instanceId}:${entry.id}`, object.instanceId, entry.source ?? "");
        } catch (error) {
          console.warn("Could not restore LSL script", entry.name, error);
        }
      }
    }
  }, []);
  useEffect(() => {
    const host = lslHostRef.current;
    if (!host) return;
    const currentIds = new Set(placedObjects.map((object) => object.instanceId));
    for (const previousId of previousLslObjectIdsRef.current) {
      if (currentIds.has(previousId)) continue;
      for (const instance of host.getScriptsForObject(previousId)) host.unregisterScript(instance.scriptId);
    }
    for (const object of placedObjects) {
      const activeScripts = (object.inventoryItems ?? [])
        .filter((entry) => entry.kind === "script" && entry.language === "lsl" && entry.running);
      const activeScriptIds = new Set(activeScripts.map((entry) => `${object.instanceId}:${entry.id}`));
      for (const entry of activeScripts) {
        const scriptId = `${object.instanceId}:${entry.id}`;
        if (host.getScript(scriptId)) continue;
        try {
          host.registerScript(scriptId, object.instanceId, entry.source ?? "");
        } catch (error) {
          console.warn("Could not restore LSL inventory script", entry.name, error);
        }
      }
      for (const instance of host.getScriptsForObject(object.instanceId)) {
        if (!activeScriptIds.has(instance.scriptId)) host.unregisterScript(instance.scriptId);
      }
    }
    previousLslObjectIdsRef.current = currentIds;
  }, [placedObjects]);

  useEffect(() => {
    return () => {
      lslHostRef.current?.dispose();
    };
  }, []);
  const [glbSubMeshesById, setGlbSubMeshesById] = useState<Record<string, GlbSubMeshInfo[]>>({});
  const [topDownBuildActive, setTopDownBuildActive] = useState(false);
  const [isLiftingObject, setIsLiftingObject] = useState(false);
  const [objectEditMode, setObjectEditMode] = useState<ObjectEditInteractionMode>(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? "mobile-topdown" : "sl",
  );
  const [slGizmoMode, setSlGizmoMode] = useState<SlGizmoMode>("translate");
  const [slGizmoSpace, setSlGizmoSpace] = useState<SlGizmoSpace>("world");
  const [slGridSnap, setSlGridSnap] = useState<number | null>(null);
  const [isGizmoDragging, setIsGizmoDragging] = useState(false);
  const [teleportRequest, setTeleportRequest] = useState<{
    x: number;
    z: number;
    yaw?: number;
    nonce: number;
  } | null>(() => {
    if (typeof window === "undefined" || !window.location.search) return null;
    const target = parseInRealmLocationParams(window.location.search);
    if (!target) return null;
    return {
      x: target.x - 128,
      z: target.y - 128,
      yaw: target.yaw,
      nonce: 1,
    };
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const applyDeepLink = () => {
      const target = parseInRealmLocationParams(window.location.search);
      if (!target) return;
      setTeleportRequest({
        x: target.x - 128,
        z: target.y - 128,
        yaw: target.yaw,
        nonce: Date.now(),
      });
    };
    window.addEventListener("popstate", applyDeepLink);
    return () => window.removeEventListener("popstate", applyDeepLink);
  }, []);

  // Three-Tier Space Teleport (Room / Town / Private Land) + Interactive Mirror + 5-Tier Privacy & Safety Shield
  const [spacePanelOpen, setSpacePanelOpen] = useState(false);
  const [spaceTier, setSpaceTier] = useState<SpaceTierId>(initialSpaceTier ?? initialPrefs?.spaceTier ?? "town");

  const sceneLandImpact = useMemo(
    () =>
      calculateSceneLandImpact({
        scene: sceneRef.current,
        placedObjects,
        spaceTier,
      }),
    [placedObjects, spaceTier, glbSubMeshesById],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const pos = avatarPosRef.current;
      if (isHeatmapEnabledTier(spaceTier)) {
        heatmapEngineRef.current.recordSample({
          placeId: spaceTier,
          x: pos.x,
          z: pos.z,
          interacting: chatPanelOpen || voiceLiveState.micLive,
        });
      }
      trackBehaviorEvent({
        type: "spatial_heartbeat",
        placeId: spaceTier,
        x: pos.x,
        z: pos.z,
        stance: "stand",
        interacting: chatPanelOpen || voiceLiveState.micLive,
      });
    }, 12000);
    return () => window.clearInterval(timer);
  }, [spaceTier, chatPanelOpen, voiceLiveState.micLive, trackBehaviorEvent]);
  const chatroomOwnerId = trustedSession?.handle ?? trustedSession?.displayName ?? "guest-avatar";
  const chatroomOwnerName = trustedSession?.displayName ?? "访客";
  const [chatroomPolicy, setChatroomPolicy] = useState<ChatroomAccessPolicy>(() =>
    loadChatroomPolicy(chatroomOwnerId, chatroomOwnerName),
  );
  useEffect(() => {
    setChatroomPolicy(loadChatroomPolicy(chatroomOwnerId, chatroomOwnerName));
  }, [chatroomOwnerId, chatroomOwnerName]);
  const handleUpdateChatroomPolicy = useCallback((next: ChatroomAccessPolicy) => {
    const normalized: ChatroomAccessPolicy = { ...next, blockExternalTeleport: true };
    setChatroomPolicy(normalized);
    saveChatroomPolicy(normalized);
  }, []);
  const activeChatPartner = resolveChatFaceFocusTarget({
    chatPanelOpen,
    pureChatMode,
    focusPartnerFace,
    currentLandId: spaceTier,
    confirmedPartnerId: activeChatPartnerId,
    clickedPeer: clickedPeerFocus,
    candidates: chatAvatarTargets,
  });
  const [instancePrivacy, setInstancePrivacy] = useState<InstancePrivacyLevel>("Public");
  const [mirrorMode, setMirrorMode] = useState<MirrorQualityMode>(initialPrefs?.mirrorMode ?? "low");
  const [safetyShield, setSafetyShield] = useState<SafetyShieldConfig>(() =>
    initialPrefs?.safetyShield ?? buildSafetyPreset("normal", false),
  );
  const [sleepMode, setSleepMode] = useState(false);
  const [vrmUrl, setVrmUrl] = useState<string | null>(defaultVrmUrl);
  const [outfitTheme, setOutfitTheme] = useState<OutfitThemeId>(initialPrefs?.outfitTheme ?? "original");
  const [baseOutfitEquipped, setBaseOutfitEquipped] = useState(initialPrefs?.baseOutfitEquipped ?? true);
  const [accessories, setAccessories] = useState<AvatarAccessoryId[]>(() => {
    const saved = initialPrefs?.accessories;
    if (!saved) return [];
    const isRuthMaxDefaults =
      saved.includes("hair-bob") || saved.includes("sneakers") || (saved.length === 1 && saved[0] === "cat-ears");
    return isRuthMaxDefaults ? [] : saved;
  });
  const [nativeWearables, setNativeWearables] = useState<VrmNativeWearableMesh[]>([]);
  const [hiddenVrmMeshIds, setHiddenVrmMeshIds] = useState<string[]>([]);
  const [, setVrmMeta] = useState<VrmMetaSummary | null>(null);
  const [, setVrmLoadState] = useState<AssetLoadState>("loaded");
  const [, setVrmError] = useState<string | null>(null);
  const [avatarExpression, setAvatarExpression] = useState<AvatarExpressionPreset>("neutral");
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyleConfig>(initialPrefs?.avatarStyle ?? DEFAULT_AVATAR_STYLE);
  const [avatarGesture, setAvatarGesture] = useState<AvatarGesturePreset>("idle");
  const blobUrlRef = useRef<string | null>(null);

  const activeUserPrefKey = sessionUserId ?? effectiveUserId ?? "guest";
  const hydratedUserPrefKeyRef = useRef<string>(activeUserPrefKey);

  useEffect(() => {
    if (hydratedUserPrefKeyRef.current === activeUserPrefKey) return;
    hydratedUserPrefKeyRef.current = activeUserPrefKey;
    const saved = loadUserPreferences(activeUserPrefKey);
    if (!saved) return;
    if (saved.envSettings) setEnvSettings(saved.envSettings);
    if (saved.avatarStyle) setAvatarStyle(saved.avatarStyle);
    if (saved.outfitTheme) setOutfitTheme(saved.outfitTheme);
    if (typeof saved.baseOutfitEquipped === "boolean") setBaseOutfitEquipped(saved.baseOutfitEquipped);
    if (Array.isArray(saved.accessories)) setAccessories(saved.accessories);
    if (saved.slCameraMode) setSlCameraMode(saved.slCameraMode);
    if (saved.followPreset) setFollowPreset(saved.followPreset);
    if (typeof saved.flycamSpeed === "number") setFlycamSpeed(saved.flycamSpeed);
    if (typeof saved.flycamSmoothing === "number") setFlycamSmoothing(saved.flycamSmoothing);
    if (saved.safetyShield) setSafetyShield(saved.safetyShield);
    if (saved.mirrorMode) setMirrorMode(saved.mirrorMode);
    if (saved.activeCaptureFilterId) setActiveCaptureFilterId(saved.activeCaptureFilterId);
    if (Array.isArray(saved.customFilterPresets)) setCustomFilterPresets(saved.customFilterPresets);
    if (saved.activeCustomWorldFilterId !== undefined) setActiveCustomWorldFilterId(saved.activeCustomWorldFilterId ?? null);
    if (saved.activeCustomPhotoFilterId !== undefined) setActiveCustomPhotoFilterId(saved.activeCustomPhotoFilterId ?? null);
    if (saved.underwaterPreset) setUnderwaterPreset(saved.underwaterPreset);
    if (typeof saved.multiplayerEnabled === "boolean") setMultiplayerEnabled(saved.multiplayerEnabled);
    if (saved.spaceTier && !initialSpaceTier) setSpaceTier(saved.spaceTier);
    if (saved.placedObjectsByWorld) {
      placedObjectsByWorldRef.current = { ...saved.placedObjectsByWorld };
    }
    if (saved.envSettingsByWorld) {
      envSettingsByWorldRef.current = { ...saved.envSettingsByWorld };
      if (saved.envSettingsByWorld[worldId]) {
        setEnvSettings((prev) => ({ ...prev, ...saved.envSettingsByWorld![worldId] }));
      }
    }
    const worldSavedPlaced = saved.placedObjectsByWorld?.[worldId] ?? ((worldId.startsWith("sim-") || worldId.startsWith("inrealm:")) ? [] : saved.placedObjects);
    if (Array.isArray(saved.importedGlbAssets) || Array.isArray(worldSavedPlaced)) {
      const nextAssets = saved.importedGlbAssets ?? [];
      const nextPlaced = Array.isArray(worldSavedPlaced)
        ? sanitizeRestoredPlacedObjects(worldSavedPlaced).filter((o) => o.instanceId !== "obj-welcome-cafe")
        : placedObjects;
      setImportedGlbAssets(nextAssets);
      if (Array.isArray(worldSavedPlaced)) {
        setPlacedObjects(nextPlaced);
      }
      const runHydrate = async () => {
        let curPlaced = nextPlaced;
        if (nextAssets.some((a) => a.isBlobUrl)) {
          const res = await hydrateLocalMeshUrls(nextAssets, curPlaced);
          setImportedGlbAssets(res.assets);
          curPlaced = res.placed;
        }
        curPlaced = await hydratePlacedObjectTexturesFromIndexedDb(curPlaced);
        setPlacedObjects(curPlaced);
      };
      void runHydrate();
    }
    if (saved.lastAvatarPosByWorld) {
      lastAvatarPosByWorldRef.current = { ...saved.lastAvatarPosByWorld };
      const pose = saved.lastAvatarPosByWorld[`${worldId}:${saved.spaceTier ?? spaceTier}`];
      if (pose && Number.isFinite(pose.x) && Number.isFinite(pose.z)) {
        avatarPosRef.current.set(pose.x, Number.isFinite(pose.y) ? pose.y : 0, pose.z);
        setTeleportRequest({ x: pose.x, z: pose.z, nonce: Date.now() });
      }
    }
    if (activeUserPrefKey !== "guest") {
      setInteractionNotice("✅ 已恢复账号退出前的设置、物品与导入模型");
    }
  }, [activeUserPrefKey, initialSpaceTier]);

  useEffect(() => {
    let alive = true;
    const initialAssets = initialPrefs?.importedGlbAssets ?? [];
    const initialPlaced = initialPrefs?.placedObjects ?? [];
    const hydrateInitial = async () => {
      let curPlaced = initialPlaced.length > 0 ? initialPlaced : placedObjects;
      if (initialAssets.some((a) => a.isBlobUrl)) {
        const { assets, placed } = await hydrateLocalMeshUrls(initialAssets, curPlaced);
        if (!alive) return;
        setImportedGlbAssets(assets);
        curPlaced = placed;
      }
      const hydratedTexPlaced = await hydratePlacedObjectTexturesFromIndexedDb(curPlaced);
      if (!alive) return;
      const hydratedMap = new Map(hydratedTexPlaced.map((o) => [o.instanceId, o]));
      setPlacedObjects((prev) =>
        prev.map((o) => {
          const h = hydratedMap.get(o.instanceId);
          if (!h) return o;
          return {
            ...o,
            glbUrl: h.glbUrl ?? o.glbUrl,
            materialLayers: h.materialLayers ?? o.materialLayers,
            linkpartMaterials: h.linkpartMaterials ?? o.linkpartMaterials,
          };
        }),
      );
    };
    void hydrateInitial();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  useEffect(() => {
    if (hydratedUserPrefKeyRef.current !== activeUserPrefKey) return;
    const { strippedPlaced } = offloadPlacedObjectTexturesToIndexedDb(placedObjects);
    placedObjectsByWorldRef.current = {
      ...placedObjectsByWorldRef.current,
      [worldId]: strippedPlaced,
    };
    envSettingsByWorldRef.current = {
      ...envSettingsByWorldRef.current,
      [worldId]: envSettings,
    };
    const existingPrefs = loadUserPreferences(activeUserPrefKey);
    saveUserPreferences(activeUserPrefKey, {
      envSettings: (worldId.startsWith("sim-") || worldId.startsWith("inrealm:")) ? (existingPrefs?.envSettings ?? envSettings) : envSettings,
      envSettingsByWorld: envSettingsByWorldRef.current,
      avatarStyle,
      outfitTheme,
      baseOutfitEquipped,
      accessories,
      slCameraMode,
      followPreset,
      flycamSpeed,
      flycamSmoothing,
      safetyShield,
      mirrorMode,
      activeCaptureFilterId,
      customFilterPresets,
      activeCustomWorldFilterId,
      activeCustomPhotoFilterId,
      underwaterPreset,
      multiplayerEnabled,
      spaceTier,
      importedGlbAssets,
      placedObjects: (worldId.startsWith("sim-") || worldId.startsWith("inrealm:")) ? existingPrefs?.placedObjects : strippedPlaced,
      placedObjectsByWorld: placedObjectsByWorldRef.current,
      lastAvatarPosByWorld: lastAvatarPosByWorldRef.current,
    });
  }, [
    activeUserPrefKey,
    envSettings,
    avatarStyle,
    outfitTheme,
    baseOutfitEquipped,
    accessories,
    slCameraMode,
    followPreset,
    flycamSpeed,
    flycamSmoothing,
    safetyShield,
    mirrorMode,
    activeCaptureFilterId,
    customFilterPresets,
    activeCustomWorldFilterId,
    activeCustomPhotoFilterId,
    underwaterPreset,
    multiplayerEnabled,
    spaceTier,
    importedGlbAssets,
    placedObjects,
  ]);

  useEffect(() => {
    const locKey = `${worldId}:${spaceTier}`;
    const persistAvatarPose = () => {
      const pos = avatarPosRef.current;
      if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) return;
      lastAvatarPosByWorldRef.current = {
        ...lastAvatarPosByWorldRef.current,
        [locKey]: {
          x: Number(pos.x.toFixed(2)),
          y: Number(pos.y.toFixed(2)),
          z: Number(pos.z.toFixed(2)),
          updatedAtIso: new Date().toISOString(),
        },
      };
      const latest = loadUserPreferences(activeUserPrefKey) ?? {};
      saveUserPreferences(activeUserPrefKey, {
        ...latest,
        lastAvatarPosByWorld: lastAvatarPosByWorldRef.current,
      });
    };
    const timer = window.setInterval(persistAvatarPose, 2000);
    window.addEventListener("beforeunload", persistAvatarPose);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", persistAvatarPose);
      persistAvatarPose();
    };
  }, [activeUserPrefKey, worldId, spaceTier]);

  // SL-Style Land Generation, 4-Layer Ground Textures, Terraforming & Parcel Editing state
  const [landPanelOpen, setLandPanelOpen] = useState(false);
  const [terrainStudioOpen, setTerrainStudioOpen] = useState(false);
  const [landEditMode, setLandEditMode] = useState(false);
  const [landSelectMode, setLandSelectMode] = useState(false);
  const landEditModeRef = useRef(false);
  landEditModeRef.current = landEditMode;
  const pureChatModeRef = useRef(false);
  pureChatModeRef.current = pureChatMode;
  const capturePanelOpenRef = useRef(false);
  capturePanelOpenRef.current = capturePanelOpen;
  const [landCanvasTouching, setLandCanvasTouching] = useState(false);
  const [multiWater, setMultiWater] = useState<MultiWaterConfig>(DEFAULT_MULTI_WATER_CONFIG);
  const [sceneWaterSystem, setSceneWaterSystem] = useState<SceneWaterSystemState>(() => loadSceneWaterSystem(worldId));
  useEffect(() => {
    setSceneWaterSystem(loadSceneWaterSystem(worldId));
    const handleWaterSystemSave = (event: Event) => {
      const detail = (event as CustomEvent<{ simId?: string; state?: SceneWaterSystemState }>).detail;
      if (detail?.simId === worldId && detail.state) setSceneWaterSystem(detail.state);
    };
    window.addEventListener(WATER_SYSTEM_SAVE_EVENT, handleWaterSystemSave);
    return () => window.removeEventListener(WATER_SYSTEM_SAVE_EVENT, handleWaterSystemSave);
  }, [worldId]);

  const sampleExtractedWaterSurface = useCallback((x: number, z: number) =>
    sampleSceneWaterSurface(x, z, sceneWaterSystem)?.levelY ?? null, [sceneWaterSystem]);

  const extractedLakeSpecs = useMemo<LocalLakeBodySpec[]>(() => sceneWaterSystem.lakes
    .filter((lake) => Boolean(lake) && Number.isFinite(lake.centerX) && Number.isFinite(lake.centerZ) &&
      Number.isFinite(lake.radiusX) && lake.radiusX > 0 && Number.isFinite(lake.radiusZ) &&
      lake.radiusZ > 0 && Number.isFinite(lake.waterLevelY) && Number.isFinite(lake.opacity) &&
      typeof lake.shallowColor === "string" && typeof lake.deepColor === "string")
    .map((lake) => ({
      ...lake,
      enabled: true,
      levelY: lake.waterLevelY,
    })), [sceneWaterSystem.lakes]);

  const extractedWaterfallSpecs = useMemo(() => sceneWaterSystem.waterfalls.filter((waterfall) =>
    Boolean(waterfall) &&
    [waterfall.topX, waterfall.topY, waterfall.topZ, waterfall.bottomX, waterfall.bottomY,
      waterfall.bottomZ, waterfall.widthMeters, waterfall.flowSpeed].every(Number.isFinite) &&
    waterfall.widthMeters > 0 && waterfall.bottomY < waterfall.topY
  ), [sceneWaterSystem.waterfalls]);

  const extractedRiverSpecs = useMemo(() => sceneWaterSystem.streams
    .filter((stream) => Array.isArray(stream.points) && stream.points.length >= 2 &&
      stream.points.every((point) => point &&
        Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) &&
      Number.isFinite(stream.widthMeters) && stream.widthMeters > 0 &&
      Number.isFinite(stream.flowSpeed))
    .map((stream) => {
      const sourcePoints = stream.reverseFlow ? [...stream.points].reverse() : stream.points;
      const points: RiverSplinePoint[] = sourcePoints.map((point) => ({
        x: point.x,
        y: point.y,
        z: point.z,
        widthMeters: stream.widthMeters,
        flowSpeedMps: stream.flowSpeed,
      }));
      const surfaceY = points.reduce((sum, point) => sum + (point.y ?? 0), 0) / points.length;
      return { stream, points, surfaceY };
    }), [sceneWaterSystem.streams]);

  const [isSculpting, setIsSculpting] = useState(false);
  const [terraformTool, setTerraformTool] = useState<TerraformTool>("raise");
  const [brushRadius, setBrushRadius] = useState(6.0);
  const [brushStrength, setBrushStrength] = useState(0.75);
  const [terrainPreset, setTerrainPreset] = useState<TerrainPreset>("island");
  const [terrainSeed, setTerrainSeed] = useState(42);
  const [terrainRevision, setTerrainRevision] = useState(0);
  const [terrainLayers, setTerrainLayers] = useState<TerrainTextureLayer[]>(() => loadSavedTerrainPbrLayers(worldId));
  const [elevationRanges, setElevationRanges] =
    useState<TerrainElevationRanges>(DEFAULT_ELEVATION_RANGES);
  const pbrWorldIdRef = useRef(worldId);
  useEffect(() => {
    if (pbrWorldIdRef.current !== worldId) {
      pbrWorldIdRef.current = worldId;
      setTerrainLayers(loadSavedTerrainPbrLayers(worldId));
      return;
    }
    saveTerrainPbrLayers(worldId, terrainLayers);
  }, [worldId, terrainLayers]);
  const layerBlobUrlsRef = useRef<Array<string | null>>(Array(8).fill(null));
  const importedGlbAssetsRef = useRef<ImportedGlbAsset[]>([]);
  importedGlbAssetsRef.current = importedGlbAssets;
  useEffect(() => {
    return () => {
      for (const asset of importedGlbAssetsRef.current) {
        if (asset.isBlobUrl) URL.revokeObjectURL(asset.url);
      }
    };
  }, []);
  const [showParcels, setShowParcels] = useState(false);
  const [parcels, setParcels] = useState<LandParcel[]>(() =>
    initialSpaceTier === "sandbox" ? [createSandboxParcel()] : initialSpaceTier === "anna" ? [createAnnaParcel()] : createDefaultParcels(),
  );
  const [selectedParcelId, setSelectedParcelId] = useState<string | null>(() =>
    initialSpaceTier === "sandbox" ? "parcel-sandbox" : initialSpaceTier === "anna" ? "parcel-anna" : "parcel-harbor-plaza",
  );
  const [cloudParcelsReady, setCloudParcelsReady] = useState(false);
  const parcelSaveQueuesRef = useRef(new Map<string, Promise<void>>());

  useEffect(() => {
    let lastParcelId: string | null | undefined;
    let lastMinute = -1;
    const applyCurrentSharedEnvironment = () => {
      const position = avatarPosRef.current;
      const parcel = parcels.find((item) =>
        position.x >= item.minX && position.x <= item.maxX &&
        position.z >= item.minZ && position.z <= item.maxZ
      );
      const parcelId = parcel?.id ?? null;
      const now = new Date();
      const minute = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
      const tick = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
      if (parcelId === lastParcelId && tick === lastMinute) return;
      lastParcelId = parcelId;
      lastMinute = tick;
      const raw = parcel?.environment;
      try {
        const asset = resolveSharedEnvironment(raw, regionSharedEnvironment);
        if (!asset) return;
        setEnvSettings((prev) => ({ ...prev, ...asset.sky, ...asset.water, ...interpolateDayCycle(asset.dayCycle, minute) }));
      } catch {
        // Invalid/legacy Parcel metadata must not interrupt the local environment.
      }
    };
    applyCurrentSharedEnvironment();
    const timer = window.setInterval(applyCurrentSharedEnvironment, 1000);
    return () => window.clearInterval(timer);
  }, [parcels, regionSharedEnvironment]);



  const initialHeights = useMemo(
    () =>
      generateTerrainHeightfield(
        TERRAIN_RESOLUTION,
        initialSpaceTier === "sandbox" ? SANDBOX_TERRAIN_SIZE : initialSpaceTier === "anna" ? ANNA_TERRAIN_SIZE : TERRAIN_SIZE,
        initialTerrainPreset ?? "island",
        42,
      ),
    [initialSpaceTier, initialTerrainPreset],
  );
  const heightsRef = useRef<Float32Array>(new Float32Array(initialHeights));
  const baseHeightsRef = useRef<Float32Array>(new Float32Array(initialHeights));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const reducedMotion = resolveReducedMotion(reducedMotionPref, systemReducedMotion);
  const quality = getQualitySettings(qualityPreset, reducedMotion, isMobileLayout);
  const atmosphere = useMemo(() => resolveAtmosphereFromEnvironment(envSettings), [envSettings]);
  useEffect(() => {
    SHARED_WET_UNIFORMS.uSkyColor.value.set(atmosphere.horizon);
    SHARED_WET_UNIFORMS.uFogColor.value.set(atmosphere.fogColor);
  }, [atmosphere.horizon, atmosphere.fogColor]);
  const activeWaterLevelY = envSettings.waterMode === "off" ? -10 : envSettings.waterLevelY;
  const isForestGlade = terrainPreset === "forest-glade";

  const sunPosition = useMemo<[number, number, number]>(
    () => [
      atmosphere.sunDir.x * (isForestGlade ? 54 : 38),
      atmosphere.sunDir.y * (isForestGlade ? 54 : 38),
      atmosphere.sunDir.z * (isForestGlade ? 54 : 38),
    ],
    [atmosphere, isForestGlade],
  );


  const activeTerrainSize = spaceTier === "sandbox" ? SANDBOX_TERRAIN_SIZE : spaceTier === "anna" ? ANNA_TERRAIN_SIZE : TERRAIN_SIZE;
  const activeWaterSize = spaceTier === "sandbox" ? SANDBOX_OCEAN_SIZE : spaceTier === "anna" ? ANNA_OCEAN_SIZE : TERRAIN_SIZE;
  useEffect(() => {
    let active = true;
    setCloudParcelsReady(false);
    const fallbackParcels = initialSpaceTier === "sandbox"
      ? [createSandboxParcel()]
      : initialSpaceTier === "anna"
        ? [createAnnaParcel()]
        : createDefaultParcels();
    setParcels(fallbackParcels);
    setSelectedParcelId(fallbackParcels[0]?.id ?? null);
    if (!isCloudSpaceId(worldId)) return () => { active = false; };
    void (async () => {
      try {
        let result = await listSpaceParcels(worldId);
        if (!active) return;
        if (result.parcels.length === 0 && result.regionSizeM === 0 && initialCreatorMode) {
          const seedParcels = initialSpaceTier === "sandbox"
            ? [createSandboxParcel()]
            : initialSpaceTier === "anna"
              ? [createAnnaParcel()]
              : createDefaultParcels();
          result = await bootstrapSpaceParcels(worldId, activeTerrainSize, seedParcels);
        }
        if (!active) return;
        if (result.regionSizeM > 0 && result.regionSizeM !== activeTerrainSize) {
          setInteractionNotice(`云端地块尺寸为 ${result.regionSizeM}m，当前场景尺寸为 ${activeTerrainSize}m；为避免地块坐标错位，已暂停云端地块编辑。`);
          return;
        }
        if (result.parcels.length > 0) {
          setParcels(result.parcels);
          setSelectedParcelId((current) => result.parcels.some((parcel) => parcel.id === current) ? current : result.parcels[0].id);
          setCloudParcelsReady(true);
          setInteractionNotice("已从云端载入持久化土地与地块设置。");
        }
      } catch (error) {
        if (!active) return;
        if (initialCreatorMode) setInteractionNotice(error instanceof Error ? `云端地块载入失败：${error.message}` : "云端地块载入失败。");
      }
    })();
    return () => { active = false; };
  }, [worldId, initialCreatorMode, initialSpaceTier, activeTerrainSize]);

  const isPonlaiScene = scenePreset === "ponlai" || worldId === "sim-ponlai";
  const isPonlaiSceneRef = useRef(isPonlaiScene);
  isPonlaiSceneRef.current = isPonlaiScene;
  const isUltraWaterScene = scenePreset === "ultrawater" || worldId === "sim-ultrawater";
  const isUltraWaterSceneRef = useRef(isUltraWaterScene);
  isUltraWaterSceneRef.current = isUltraWaterScene;
  const isAlpineValley = terrainPreset === "alpine-valley" || worldId === "demo-alpine-valley";
  const isAlpineValleyRef = useRef(isAlpineValley);
  isAlpineValleyRef.current = isAlpineValley;
  const isInRealmCloudScene = worldId.startsWith("inrealm:");
  const isInRealmCloudSceneRef = useRef(isInRealmCloudScene);
  isInRealmCloudSceneRef.current = isInRealmCloudScene;
  const skyboxVariant: InRealmSkyboxVariant | null =
    scenePreset === "skybox-golden" || worldId === "sim-skybox-golden"
      ? "skybox-golden"
      : scenePreset === "skybox-aurora" || worldId === "sim-skybox-aurora"
        ? "skybox-aurora"
        : scenePreset === "skybox-cloud" || worldId === "sim-skybox-cloud"
          ? "skybox-cloud"
          : null;
  const skyboxVariantRef = useRef(skyboxVariant);
  skyboxVariantRef.current = skyboxVariant;
  const isStandaloneWorld = isPonlaiScene || isUltraWaterScene || isAlpineValley || isInRealmCloudScene || Boolean(skyboxVariant);

  const activeTerrainSizeRef = useRef(TERRAIN_SIZE);
  activeTerrainSizeRef.current = activeTerrainSize;

  const sampleGroundHeight = useCallback((x: number, z: number) => {
    if (isPonlaiSceneRef.current) {
      return samplePonlaiIslandHeight(x, z);
    }
    if (isUltraWaterSceneRef.current) {
      return sampleUltraWaterIslandHeight(x, z);
    }
    if (isAlpineValleyRef.current) {
      return sampleAlpineValleyLocalHeight(x, z);
    }
    if (skyboxVariantRef.current) {
      return sampleSkyboxDeckHeight(x, z);
    }
    if (isInRealmCloudSceneRef.current) {
      return 0;
    }
    return sampleTerrainHeight(
      heightsRef.current,
      TERRAIN_RESOLUTION,
      activeTerrainSizeRef.current,
      x,
      z,
    );
  }, []);

  const handleSelectEnvMood = useCallback((mood: EnvironmentMoodId) => {
    if (!showroomStore.getState().permissions.allowEditEnvironment) {
      setInteractionNotice("🔒 访客模式禁止修改海洋与天空环境（仅 Creator 可编辑）");
      return;
    }
    const preset = ENVIRONMENT_MOOD_PRESETS[mood];
    const isNight = mood === "moonlit" || mood === "sl-midnight-indigo";
    setEnvSettings((prev) => {
      pushHistoryEntry({
        domain: "environment",
        label: `环境氛围: ${preset.label}`,
        timestamp: Date.now(),
        snapshot: { ...prev },
      });
      return {
        ...prev,
        mood,
        ...preset.defaults,
        sunEnabled: preset.defaults.sunEnabled ?? !isNight,
        moonEnabled: preset.defaults.moonEnabled ?? isNight,
      };
    });
    setInteractionNotice(`已切换环境氛围: ${preset.label}`);
  }, []);

  const handleUpdateEnv = useCallback((patch: Partial<EnvironmentSettings>) => {
    const canEditEnv = showroomStore.getState().permissions.allowEditEnvironment;
    if (!canEditEnv) {
      const localOnly: Partial<EnvironmentSettings> = {};
      if (patch.worldFilter !== undefined) localOnly.worldFilter = patch.worldFilter;
      if (patch.worldFilterStrength !== undefined) localOnly.worldFilterStrength = patch.worldFilterStrength;
      if (patch.avatarFilterStrength !== undefined) localOnly.avatarFilterStrength = patch.avatarFilterStrength;
      if (Object.keys(localOnly).length === 0) {
        setInteractionNotice("🔒 访客模式禁止修改海洋与天空参数（仅 Creator 可编辑）");
        return;
      }
      setEnvSettings((prev) => ({ ...prev, ...localOnly }));
      return;
    }
    setEnvSettings((prev) => {
      pushHistoryEntry({
        domain: "environment",
        label: "环境参数调整",
        timestamp: Date.now(),
        snapshot: { ...prev },
      });
      return { ...prev, ...patch };
    });
  }, [pushHistoryEntry]);

  const handleSaveCustomEnvPreset = useCallback(
    (rawName: string) => {
      const name =
        rawName ||
        `我的预设 #${customEnvPresets.length + 1} (${ENVIRONMENT_MOOD_PRESETS[envSettings.mood]?.label ?? "自定义"})`;
      const nextPreset: SavedCustomEnvironmentPreset = {
        id: `env-preset-${Date.now().toString(36)}`,
        name,
        createdAt: new Date().toISOString(),
        settings: { ...envSettings },
      };
      setCustomEnvPresets((prev) => {
        const updated = [nextPreset, ...prev];
        saveEnvironmentPresetsToStorage(updated);
        return updated;
      });
      setInteractionNotice(`已保存自定义环境预设: ${name}`);
    },
    [customEnvPresets.length, envSettings],
  );

  const handleApplyCustomEnvPreset = useCallback((preset: SavedCustomEnvironmentPreset) => {
    if (!showroomStore.getState().permissions.allowEditEnvironment) {
      setInteractionNotice("🔒 访客模式禁止应用全局天空/海洋预设");
      return;
    }
    setEnvSettings({ ...preset.settings });
    setInteractionNotice(`已应用我的环境预设: ${preset.name}`);
  }, []);

  const handleDeleteCustomEnvPreset = useCallback((id: string) => {
    setCustomEnvPresets((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      saveEnvironmentPresetsToStorage(updated);
      return updated;
    });
  }, []);

  const handleSaveSharedEnvironment = useCallback(async (
    scope: "region" | "parcel",
    asset: EepEnvironmentAsset,
  ) => {
    if (!isCloudSpaceId(worldId)) {
      throw new Error("共享 EEP 环境需要已部署的云端 Space。");
    }
    const serialized = asset as unknown as Record<string, unknown>;
    if (scope === "region") {
      await updateRegionSettings(worldId, { environment: serialized });
      setRegionSharedEnvironment(asset);
      setInteractionNotice("已将 EEP 环境保存到云端 Region；进入该 Space 的访客会读取此环境。");
      return;
    }
    if (!cloudParcelsReady) throw new Error("云端 Parcel 尚未载入，暂时不能发布地块环境。");
    const position = avatarPosRef.current;
    const parcel = parcels.find((item) =>
      position.x >= item.minX && position.x <= item.maxX &&
      position.z >= item.minZ && position.z <= item.maxZ
    );
    if (!parcel) throw new Error("当前角色不在任何 Parcel 边界内，无法发布地块环境。");
    await updateSpaceParcel(worldId, parcel.id, { environment: serialized });
    setParcels((prev) => prev.map((item) => item.id === parcel.id ? { ...item, environment: serialized } : item));
    setInteractionNotice(`已将 EEP 环境保存到 Parcel「${parcel.name}」。`);
  }, [worldId, cloudParcelsReady, parcels]);

  const captureDepthMap = useCallback(async (): Promise<{ width: number; height: number; data: Uint8Array }> => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) throw new Error("3D 场景尚未就绪，无法生成深度图");
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const width = Math.max(1, Math.floor(size.x));
    const height = Math.max(1, Math.floor(size.y));
    const target = new THREE.WebGLRenderTarget(width, height, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    const depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: THREE.DoubleSide });
    const previousTarget = renderer.getRenderTarget();
    const previousOverride = scene.overrideMaterial;
    const previousClearColor = renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = renderer.getClearAlpha();
    try {
      scene.overrideMaterial = depthMaterial;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      const rgba = new Uint8Array(width * height * 4);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, rgba);
      const data = new Uint8Array(width * height);
      for (let i = 0; i < data.length; i += 1) data[i] = rgba[i * 4];
      return { width, height, data };
    } finally {
      scene.overrideMaterial = previousOverride;
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(previousClearColor, previousClearAlpha);
      target.dispose();
      depthMaterial.dispose();
    }
  }, []);

  const captureHighResolution = useCallback(async (width: number, height: number): Promise<Blob> => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) throw new Error("3D 场景尚未就绪，无法高清渲染");
    const target = new THREE.WebGLRenderTarget(width, height, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const previousTarget = renderer.getRenderTarget();
    const previousViewport = renderer.getViewport(new THREE.Vector4());
    const previousAspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : null;
    try {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      renderer.setRenderTarget(target);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(width * height * 4);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建高清快照画布");
      const image = context.createImageData(width, height);
      for (let y = 0; y < height; y += 1) {
        const sourceStart = (height - 1 - y) * width * 4;
        image.data.set(pixels.subarray(sourceStart, sourceStart + width * 4), y * width * 4);
      }
      context.putImageData(image, 0, 0);
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("高清 PNG 编码失败")), "image/png"));
    } finally {
      if (camera instanceof THREE.PerspectiveCamera && previousAspect !== null) {
        camera.aspect = previousAspect;
        camera.updateProjectionMatrix();
      }
      renderer.setRenderTarget(previousTarget);
      renderer.setViewport(previousViewport);
      target.dispose();
    }
  }, []);

  const captureEquirectangularPanorama = useCallback(async (faceSize: number): Promise<Blob> => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const sourceCamera = cameraRef.current;
    if (!renderer || !scene || !sourceCamera) throw new Error("3D 场景尚未就绪，无法拍摄全景");
    const size = Math.max(256, Math.min(2048, Math.floor(faceSize)));
    const near = sourceCamera instanceof THREE.PerspectiveCamera ? sourceCamera.near : 0.1;
    const far = sourceCamera instanceof THREE.PerspectiveCamera ? sourceCamera.far : 6000;
    const cubeTarget = new THREE.WebGLCubeRenderTarget(size, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const cubeCamera = new THREE.CubeCamera(near, far, cubeTarget);
    sourceCamera.getWorldPosition(cubeCamera.position);
    sourceCamera.getWorldQuaternion(cubeCamera.quaternion);
    cubeCamera.updateMatrixWorld(true);
    const faces = Array.from({ length: 6 }, () => new Uint8Array(size * size * 4));
    try {
      cubeCamera.update(renderer, scene);
      for (let face = 0; face < 6; face += 1) {
        renderer.readRenderTargetPixels(cubeTarget, 0, 0, size, size, faces[face], face);
      }
      const width = size * 2;
      const height = size;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建全景图画布");
      const output = context.createImageData(width, height);
      for (let y = 0; y < height; y += 1) {
        const latitude = Math.PI * (0.5 - (y + 0.5) / height);
        const cosLat = Math.cos(latitude);
        for (let x = 0; x < width; x += 1) {
          const longitude = 2 * Math.PI * ((x + 0.5) / width - 0.5);
          const dx = Math.sin(longitude) * cosLat;
          const dy = Math.sin(latitude);
          const dz = Math.cos(longitude) * cosLat;
          const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
          let face = 0, sc = 0, tc = 0, major = 1;
          if (ax >= ay && ax >= az) {
            major = ax;
            if (dx >= 0) { face = 0; sc = -dz; tc = -dy; }
            else { face = 1; sc = dz; tc = -dy; }
          } else if (ay >= ax && ay >= az) {
            major = ay;
            if (dy >= 0) { face = 2; sc = dx; tc = dz; }
            else { face = 3; sc = dx; tc = -dz; }
          } else {
            major = az;
            if (dz >= 0) { face = 4; sc = dx; tc = -dy; }
            else { face = 5; sc = -dx; tc = -dy; }
          }
          const u = Math.max(0, Math.min(size - 1, Math.floor(((sc / major + 1) * 0.5) * size)));
          const v = Math.max(0, Math.min(size - 1, Math.floor((1 - (tc / major + 1) * 0.5) * size)));
          const source = (v * size + u) * 4;
          const destination = (y * width + x) * 4;
          output.data[destination] = faces[face][source];
          output.data[destination + 1] = faces[face][source + 1];
          output.data[destination + 2] = faces[face][source + 2];
          output.data[destination + 3] = 255;
        }
      }
      context.putImageData(output, 0, 0);
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("全景图编码失败")), "image/jpeg", 0.94));
    } finally {
      cubeTarget.dispose();
    }
  }, []);

  const handleGenerateTerrain = useCallback(
    (nextPreset: TerrainPreset, randomizeSeed = false, sizeOverride?: number) => {
      const nextSeed = randomizeSeed ? Math.floor(Math.random() * 99999) : terrainSeed;
      const targetSize = sizeOverride ?? activeTerrainSizeRef.current;
      const generated = generateTerrainHeightfield(
        TERRAIN_RESOLUTION,
        targetSize,
        nextPreset,
        nextSeed,
      );
      pushHistoryEntry({
        domain: "terrain",
        label: `地形预设: ${nextPreset}`,
        timestamp: Date.now(),
        snapshot: new Float32Array(heightsRef.current),
      });
      heightsRef.current = new Float32Array(generated);
      baseHeightsRef.current = new Float32Array(generated);
      setTerrainPreset(nextPreset);
      setTerrainSeed(nextSeed);
      setTerrainRevision((r) => r + 1);
      setInteractionNotice(`已生成 SL 地形预设: ${nextPreset} (${targetSize}×${targetSize}m, Seed #${nextSeed})`);
    },
    [terrainSeed],
  );

  const handleUpdateLayerPreset = useCallback(
    (index: TerrainTextureLayer["index"], preset: TerrainTexturePresetId) => {
      if (layerBlobUrlsRef.current[index]) {
        URL.revokeObjectURL(layerBlobUrlsRef.current[index]!);
        layerBlobUrlsRef.current[index] = null;
      }
      setTerrainLayers((prev) =>
        prev.map((layer) =>
          layer.index === index ? { ...layer, preset, customUrl: null } : layer,
        ),
      );
    },
    [],
  );

  const handleUploadLayerTexture = useCallback((index: TerrainTextureLayer["index"], file: File) => {
    if (layerBlobUrlsRef.current[index]) {
      URL.revokeObjectURL(layerBlobUrlsRef.current[index]!);
      layerBlobUrlsRef.current[index] = null;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setInteractionNotice("自定义地形贴图读取失败。");
        return;
      }
      setTerrainLayers((prev) =>
        prev.map((layer) => (layer.index === index ? { ...layer, customUrl: reader.result as string } : layer)),
      );
      setInteractionNotice(`已为高度层 ${index + 1} 加载并保存自定义贴图: ${file.name}`);
    };
    reader.onerror = () => setInteractionNotice("自定义地形贴图读取失败。");
    reader.readAsDataURL(file);
  }, []);

  const handleClearLayerCustomTexture = useCallback((index: TerrainTextureLayer["index"]) => {
    if (layerBlobUrlsRef.current[index]) {
      URL.revokeObjectURL(layerBlobUrlsRef.current[index]!);
      layerBlobUrlsRef.current[index] = null;
    }
    setTerrainLayers((prev) =>
      prev.map((layer) => (layer.index === index ? { ...layer, customUrl: null } : layer)),
    );
  }, []);

  const handleChangeElevationRanges = useCallback((next: TerrainElevationRanges) => {
    setElevationRanges(normalizeTerrainElevationRanges(next));
  }, []);

  const handleUpdateLayerScale = useCallback((index: TerrainTextureLayer["index"], tileScale: number) => {
    setTerrainLayers((prev) =>
      prev.map((layer) => (layer.index === index ? { ...layer, tileScale } : layer)),
    );
  }, []);

  const handleExportRawHeightmap = useCallback(() => {
    try {
      const raw = encodeSlRawHeightmap(heightsRef.current, TERRAIN_RESOLUTION, SL_RAW_TERRAIN_RESOLUTION);
      const blob = new Blob([raw], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `terrain-${SL_RAW_TERRAIN_RESOLUTION}x${SL_RAW_TERRAIN_RESOLUTION}.raw`;
      a.click();
      URL.revokeObjectURL(url);
      setInteractionNotice("已导出 SL RAW 地形（256×256，16-bit）");
    } catch (error) {
      setInteractionNotice(error instanceof Error ? error.message : "RAW 地形导出失败");
    }
  }, []);

  const handleExportOpenSimHeightmap = useCallback(() => {
    try {
      const raw = encodeOpenSimFloatHeightmap(heightsRef.current, TERRAIN_RESOLUTION, 256);
      const blob = new Blob([raw], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "terrain-256x256.r32";
      a.click();
      URL.revokeObjectURL(url);
      setInteractionNotice("已导出 OpenSim R32 地形（256×256，float32 little-endian）。");
    } catch (error) {
      setInteractionNotice(error instanceof Error ? error.message : "OpenSim R32 导出失败");
    }
  }, []);

  const handleImportRawHeightmap = useCallback(async (file: File) => {
    if (!canEditLand) {
      setInteractionNotice("🔒 当前角色没有地形编辑权限");
      return;
    }
    try {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      let imported: Float32Array;
      if (extension === "raw") {
        imported = decodeSlRawHeightmap(await file.arrayBuffer(), TERRAIN_RESOLUTION, SL_RAW_TERRAIN_RESOLUTION);
      } else if (extension === "r32" || extension === "f32") {
        imported = decodeOpenSimFloatHeightmap(await file.arrayBuffer(), TERRAIN_RESOLUTION);
      } else if (extension === "png" || extension === "bmp") {
        imported = await decodeImageHeightmap(file, TERRAIN_RESOLUTION);
      } else if (extension === "ter") {
        imported = decodeTerragenHeightmap(await file.arrayBuffer(), TERRAIN_RESOLUTION);
      } else {
        throw new Error("不支持的地形文件格式。");
      }
      heightsRef.current = imported;
      baseHeightsRef.current = new Float32Array(imported);
      setTerrainRevision((revision) => revision + 1);
      setInteractionNotice(`已导入 ${extension.toUpperCase()} 地形：${file.name}（已重采样至当前地形分辨率）`);
    } catch (error) {
      setInteractionNotice(error instanceof Error ? error.message : "RAW 地形导入失败");
    }
  }, [canEditLand]);

  const handleExportHeightmap = useCallback(() => {
    const payload = {
      format: "world-sl-heightmap-v2",
      preset: terrainPreset,
      seed: terrainSeed,
      resolution: TERRAIN_RESOLUTION,
      size: activeTerrainSize,
      environment: envSettings,
      elevationRanges,
      layers: terrainLayers.map(({ index, name, preset, tileScale }) => ({
        index,
        name,
        preset,
        tileScale,
      })),
      parcels,
      heights: Array.from(heightsRef.current, (v) => Number(v.toFixed(3))),
    };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `world-terrain-${terrainPreset}-${terrainSeed}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setInteractionNotice("已导出地形高度图、环境与 4 层贴图配置 JSON");
  }, [terrainPreset, terrainSeed, envSettings, elevationRanges, terrainLayers, parcels]);

  const handleUpdateParcel = useCallback((id: string, patch: Partial<LandParcel>) => {
    setParcels((prev) => prev.map((parcel) => parcel.id === id ? { ...parcel, ...patch } : parcel));
    if (!cloudParcelsReady || !isCloudSpaceId(worldId)) return;
    const previous = parcelSaveQueuesRef.current.get(id) ?? Promise.resolve();
    const queued = previous.catch(() => undefined).then(async () => {
      await updateSpaceParcel(worldId, id, patch);
    });
    parcelSaveQueuesRef.current.set(id, queued);
    void queued.then(() => {
      if (parcelSaveQueuesRef.current.get(id) === queued) setInteractionNotice("地块更改已保存到云端。");
    }).catch((error) => {
      if (parcelSaveQueuesRef.current.get(id) === queued) setInteractionNotice(error instanceof Error ? `地块保存失败（本地更改仍保留）：${error.message}` : "地块保存失败，本地更改仍保留。");
    }).finally(() => {
      if (parcelSaveQueuesRef.current.get(id) === queued) parcelSaveQueuesRef.current.delete(id);
    });
  }, [cloudParcelsReady, worldId]);

  const handleJoinSelectedParcel = useCallback(() => {
    const target = parcels.find((parcel) => parcel.id === selectedParcelId);
    if (!target) { setInteractionNotice("请先选择要合并的地块。"); return; }
    const candidate = parcels.find((parcel) => parcel.id !== target.id && mergeAdjacentParcels(target, parcel));
    if (!candidate) { setInteractionNotice("没有可合并的整边相邻地块。只有所有者、权限和出售规则一致的地块才能合并。"); return; }
    if (cloudParcelsReady && isCloudSpaceId(worldId)) {
      void joinSpaceParcels(worldId, target.id, candidate.id).then((result) => {
        setParcels(result.parcels);
        setSelectedParcelId(target.id);
        setInteractionNotice(`已在云端合并「${candidate.name}」。`);
      }).catch((error) => setInteractionNotice(error instanceof Error ? `地块合并失败：${error.message}` : "地块合并失败。"));
      return;
    }
    const merged = mergeAdjacentParcels(target, candidate);
    if (!merged) return;
    setParcels((prev) => prev.filter((parcel) => parcel.id !== candidate.id).map((parcel) => parcel.id === target.id ? merged : parcel));
    setInteractionNotice(`已合并地块「${candidate.name}」，新面积 ${(merged.maxX - merged.minX) * (merged.maxZ - merged.minZ)} m²。`);
  }, [selectedParcelId, parcels, cloudParcelsReady, worldId]);

  const handleAddParcelAccess = useCallback((parcelId: string, userId: string, accessType: "allow" | "ban", reason = "") => {
    if (!cloudParcelsReady || !isCloudSpaceId(worldId)) {
      setInteractionNotice("白名单和封禁列表需要已部署并完成云端初始化的 Space。");
      return;
    }
    void addParcelAccessEntry(worldId, parcelId, userId, accessType, reason).then((result) => {
      setParcels(result.parcels);
      setInteractionNotice(accessType === "allow" ? "已更新地块访问白名单。" : "已更新地块封禁名单。");
    }).catch((error) => setInteractionNotice(error instanceof Error ? `访问列表更新失败：${error.message}` : "访问列表更新失败。"));
  }, [cloudParcelsReady, worldId]);

  const handleRemoveParcelAccess = useCallback((parcelId: string, userId: string) => {
    if (!cloudParcelsReady || !isCloudSpaceId(worldId)) {
      setInteractionNotice("白名单和封禁列表需要已部署并完成云端初始化的 Space。");
      return;
    }
    void removeParcelAccessEntry(worldId, parcelId, userId).then((result) => {
      setParcels(result.parcels);
      setInteractionNotice("已移除地块访问列表记录。");
    }).catch((error) => setInteractionNotice(error instanceof Error ? `访问列表更新失败：${error.message}` : "访问列表更新失败。"));
  }, [cloudParcelsReady, worldId]);

  const handleSelectLandArea = useCallback((bounds: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
    const candidates = parcels.map((parcel) => {
      const width = Math.max(0, Math.min(bounds.maxX, parcel.maxX) - Math.max(bounds.minX, parcel.minX));
      const depth = Math.max(0, Math.min(bounds.maxZ, parcel.maxZ) - Math.max(bounds.minZ, parcel.minZ));
      return { parcel, overlap: width * depth };
    }).filter((entry) => entry.overlap > 0).sort((a, b) => b.overlap - a.overlap);
    setLandSelectMode(false);
    if (candidates.length === 0) {
      setInteractionNotice("框选区域没有覆盖现有地块。");
      return;
    }
    setSelectedParcelId(candidates[0].parcel.id);
    setShowParcels(true);
    setInteractionNotice(`已选择地块「${candidates[0].parcel.name}」（框选重叠面积最大）。`);
  }, [parcels]);

  const handleSubdivideSelectedParcel = useCallback(() => {
    const target = parcels.find((parcel) => parcel.id === selectedParcelId) ?? parcels[0];
    if (!target) return;
    const width = target.maxX - target.minX;
    const depth = target.maxZ - target.minZ;
    if (width < 8 && depth < 8) { setInteractionNotice("地块已达到 SL 最小 4m×4m 分割粒度"); return; }
    if (cloudParcelsReady && isCloudSpaceId(worldId)) {
      const existingIds = new Set(parcels.map((parcel) => parcel.id));
      void subdivideSpaceParcel(worldId, target.id).then((result) => {
        const created = result.parcels.find((parcel) => !existingIds.has(parcel.id));
        setParcels(result.parcels);
        if (created) setSelectedParcelId(created.id);
        setInteractionNotice("地块已拆分并保存到云端。");
      }).catch((error) => setInteractionNotice(error instanceof Error ? `地块拆分失败：${error.message}` : "地块拆分失败。"));
      return;
    }
    const nextId = `parcel-${Date.now().toString(36)}`;
    if (width >= depth) {
      const midX = snapToSlParcelGrid((target.minX + target.maxX) * 0.5);
      const first: LandParcel = { ...target, maxX: midX };
      const second: LandParcel = { ...target, id: nextId, name: `${target.name} (East)`, minX: midX };
      setSelectedParcelId(nextId);
      setParcels((prev) => [...prev.filter((parcel) => parcel.id !== target.id), first, second]);
      return;
    }
    const midZ = snapToSlParcelGrid((target.minZ + target.maxZ) * 0.5);
    const first: LandParcel = { ...target, maxZ: midZ };
    const second: LandParcel = { ...target, id: nextId, name: `${target.name} (South)`, minZ: midZ };
    setSelectedParcelId(nextId);
    setParcels((prev) => [...prev.filter((parcel) => parcel.id !== target.id), first, second]);
  }, [selectedParcelId, parcels, cloudParcelsReady, worldId]);

  useEffect(() => {
    if (defaultVrmUrl && !blobUrlRef.current) {
      setVrmUrl(defaultVrmUrl);
    }
  }, [defaultVrmUrl]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }

      for (let i = 0; i < layerBlobUrlsRef.current.length; i++) {
        if (layerBlobUrlsRef.current[i]) {
          URL.revokeObjectURL(layerBlobUrlsRef.current[i]!);
          layerBlobUrlsRef.current[i] = null;
        }
      }
    };
  }, []);

  useEffect(() => {
    // Capability is probed once by detectWebGLSupport(). Do not create a
    // second throwaway context here: the probe releases its context, and
    // React Three Fiber owns the real renderer context on the scene canvas.
    setLifecycle("initializing");
    setAssetError(null);
    setInteractionNotice(null);
    setWebglError(null);
    setLifecycle(manifest.modelAssetUrl ? "loading-assets" : "ready");

    return () => {
      setLifecycle("disposing");
    };
  }, [worldId, manifest.modelAssetUrl, assetRetryKey]);

  const handleAssetState = useCallback(
    (state: AssetLoadState, progress = 0, error?: string) => {
      setAssetState(state);
      setAssetProgress(progress);
      if (state === "loaded") {
        setLifecycle("ready");
      } else if (state === "failed") {
        setAssetError(error ?? "Failed to load world 3D asset.");
        setLifecycle("failed");
      }
    },
    [],
  );

  const handleVrmState = useCallback((state: AssetLoadState, error?: string) => {
    setVrmLoadState(state);
    setVrmError(state === "failed" ? (error ?? "Failed to load avatar.") : null);
  }, []);

  const handleSelectVrmUrl = useCallback((url: string) => {
    const maxVariant = parseRuthMaxVariantFromUri(url);
    if (maxVariant) {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      showroomStore.setRuthMaxVariant(maxVariant);
      setVrmError(null);
      setVrmUrl(url);
      setInteractionNotice(
        maxVariant === "maxwell"
          ? "🧍 已切换至 Base Male Avatar"
          : "🧍 已切换至 Base Female Avatar",
      );
      return;
    }
    if (url.startsWith("makehuman://")) {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      showroomStore.setActiveRig("makehuman");
      setVrmError(null);
      setVrmUrl(url);
      setSlCameraMode("follow");
      setFollowPreset("front");
    }
  }, []);

  const handleResetVrm = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setVrmUrl(null);
    setVrmMeta(null);
    setVrmError(null);
  }, []);

  const handleToggleAccessory = useCallback((id: AvatarAccessoryId) => {
    setAccessories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleToggleBaseOutfit = useCallback(() => {
    setBaseOutfitEquipped((prev) => !prev);
  }, []);

  const handleToggleNativeWearable = useCallback((meshId: string) => {
    setHiddenVrmMeshIds((prev) =>
      prev.includes(meshId) ? prev.filter((id) => id !== meshId) : [...prev, meshId],
    );
  }, []);

  const handleNativeWearablesDetected = useCallback((meshes: VrmNativeWearableMesh[]) => {
    setNativeWearables(meshes);
    setHiddenVrmMeshIds([]);
  }, []);

  const handleUnequipAll = useCallback(() => {
    setAccessories([]);
    setOutfitTheme("original");
    setBaseOutfitEquipped(false);
    if (nativeWearables.length > 0) {
      setHiddenVrmMeshIds(nativeWearables.map((m) => m.id));
    }
    setInteractionNotice("已一键卸下全部可穿戴服装与道具");
  }, [nativeWearables]);



  const handleObjectInteraction = useCallback(
    (spec: ScenePrimitiveSpec) => {
      setInteractionNotice(`Inspected ${spec.label ?? spec.id} (${spec.type})`);
      onSelectObject?.(spec);
    },
    [onSelectObject],
  );

  const handleQualityChange = (next: QualityPreset) => {
    setQualityPreset(next);
    saveQualityPreset(next);
  };


  useEffect(() => {
    if (!landCanvasTouching && !isSculpting) return;
    const restore = () => {
      setLandCanvasTouching(false);
      setIsSculpting(false);
    };
    window.addEventListener("pointerup", restore);
    window.addEventListener("pointercancel", restore);
    return () => {
      window.removeEventListener("pointerup", restore);
      window.removeEventListener("pointercancel", restore);
    };
  }, [landCanvasTouching, isSculpting]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (appearanceEditorMode) {
        closeFirestormAppearance();
        return;
      }
      if (shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (selectedObjectId) {
        setSelectedObjectId(null);
        return;
      }
      if (
        envPanelOpen ||
        cameraPanelOpen ||
        spacePanelOpen ||
        creatorPanelOpen ||
        localMapOpen ||
        socialPanelOpen ||
        capturePanelOpen ||
        selfAvatarMenuOpen ||
        selfProfileOpen ||
        selectedPeerMenu ||
        selectedPeerProfile ||
        topLandmarkExpanded ||
        createLandmarkOpen
      ) {
        closeAllPopups();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const closeAllPopups = (options?: { keepCapture?: boolean; keepEnv?: boolean }) => {
    if (!options?.keepEnv) {
      setEnvPanelOpen(false);
    }
    setCameraPanelOpen(false);
    setSpacePanelOpen(false);
    if (!options?.keepCapture) {
      setCapturePanelOpen(false);
    }
    setChatPanelOpen(false);
    setSocialPanelOpen(false);
    if (!landEditModeRef.current) setLandPanelOpen(false);
    setPublishModalOpen(false);
    setCreateLandmarkOpen(false);
    setShortcutsOpen(false);
    closeFirestormAppearance();
  };

  const openRightPanel = (panel: "env" | "camera" | "space" | "favorites" | "search" | "capture" | "chat" | "creator") => {
    const perms = showroomStore.getState().permissions;
    if (panel === "env" && !perms.allowEditEnvironment) {
      setInteractionNotice("🔒 海洋与天空编辑仅限 Creator 权限");
      return;
    }
    if (panel === "creator" && !perms.allowCreateObjects) {
      setInteractionNotice("🔒 创造者物体上传与建造仅限 Creator 权限");
      return;
    }
    setEnvPanelOpen((o) => (panel === "env" ? !o : false));
    setCameraPanelOpen((o) => (panel === "camera" ? !o : false));
    setSpacePanelOpen((o) => (panel === "space" ? !o : false));
    setCapturePanelOpen((o) => (panel === "capture" ? !o : false));
    setChatPanelOpen((o) => (panel === "chat" ? !o : false));
    setCreatorPanelOpen((o) => (panel === "creator" ? !o : false));
    if (panel === "favorites" || panel === "search") {
      setSocialPanelOpen((prev) => (prev && socialPanelTab === panel ? false : true));
      setSocialPanelTab(panel);
    } else {
      setSocialPanelOpen(false);
    }
  };

  /** Open the single Inventory: docked rail panel in PC minimal layout, classic floater otherwise. */
  const openInventoryPanel = (category?: FavoriteCategory) => {
    if (category) setRequestedFavCategory(category);
    const minimalRail = typeof document !== "undefined" && document.querySelector(".ir-minimal-shell");
    if (minimalRail) {
      window.dispatchEvent(new CustomEvent("inrealm:open-rail-panel", { detail: "inventory" }));
      return;
    }
    openRightPanel("favorites");
  };

  const triggerTeleport = useCallback(
    (
      x: number,
      z: number,
      label: string,
      nextTerrain?: TerrainPreset,
      targetSpaceTier?: SpaceTierId,
      yaw?: number,
      options?: { viaExternalTeleport?: boolean; requesterIdOrName?: string },
    ) => {
      if (targetSpaceTier === "chatroom" && options?.viaExternalTeleport) {
        const check = canTeleportToChatroom(chatroomPolicy, options.requesterIdOrName ?? "");
        if (!check.allowed) {
          setInteractionNotice(check.reason ?? "🚫 其他人无法传送到此私有 Chatroom");
          return;
        }
      }
      const effectiveTier = targetSpaceTier ?? spaceTier;
      const targetSize = effectiveTier === "sandbox" ? SANDBOX_TERRAIN_SIZE : effectiveTier === "anna" ? ANNA_TERRAIN_SIZE : TERRAIN_SIZE;
      if (targetSpaceTier && targetSpaceTier !== spaceTier) {
        const cfg = SPACE_TIER_CONFIGS.find((t) => t.id === targetSpaceTier);
        setSpaceTier(targetSpaceTier);
        if (cfg) setInstancePrivacy(cfg.defaultPrivacy);
        if (targetSpaceTier === "sandbox") {
          setParcels([createSandboxParcel()]);
          setSelectedParcelId("parcel-sandbox");
        } else if (targetSpaceTier === "anna") {
          setParcels([createAnnaParcel()]);
          setSelectedParcelId("parcel-anna");
        } else if (spaceTier === "anna" || spaceTier === "sandbox") {
          const defaults = createDefaultParcels();
          setParcels(defaults);
          setSelectedParcelId(defaults[0]?.id ?? "parcel-north");
        }
        if (!nextTerrain) {
          handleGenerateTerrain(
            targetSpaceTier === "room" || targetSpaceTier === "chatroom" ? "flat-sandbox" : "island",
            false,
            targetSize,
          );
        }
      }
      if (nextTerrain && (nextTerrain !== terrainPreset || (targetSpaceTier && targetSpaceTier !== spaceTier))) {
        handleGenerateTerrain(nextTerrain, false, targetSize);
      }
      setTeleportRequest({ x, z, yaw, nonce: Date.now() });
      setSlCameraMode("follow");
      setInteractionNotice(`已传送至: ${label}`);
    },
    [spaceTier, terrainPreset, handleGenerateTerrain, chatroomPolicy],
  );

  const handleTeleportSpaceTier = useCallback(
    (tier: SpaceTierId) => {
      const cfg = SPACE_TIER_CONFIGS.find((t) => t.id === tier) ?? SPACE_TIER_CONFIGS[1];
      const targetSize = tier === "sandbox" ? SANDBOX_TERRAIN_SIZE : tier === "anna" ? ANNA_TERRAIN_SIZE : TERRAIN_SIZE;
      setSpaceTier(tier);
      if (tier === "sandbox") {
        setParcels([createSandboxParcel()]);
        setSelectedParcelId("parcel-sandbox");
      } else if (tier === "anna") {
        setParcels([createAnnaParcel()]);
        setSelectedParcelId("parcel-anna");
      } else if (spaceTier === "anna" || spaceTier === "sandbox") {
        const defaults = createDefaultParcels();
        setParcels(defaults);
        setSelectedParcelId(defaults[0]?.id ?? "parcel-north");
      }
      const resolvedPrivacy =
        tier === "chatroom"
          ? chatroomPolicy.visibility === "public"
            ? "Public"
            : chatroomPolicy.visibility === "allowlist"
              ? "Friends"
              : "Invite"
          : cfg.defaultPrivacy;
      setInstancePrivacy(resolvedPrivacy);
      if (tier === "chatroom" || tier === "room") {
        handleGenerateTerrain("flat-sandbox", false, targetSize);
        setMirrorMode("high");
        setTeleportRequest({ x: cfg.spawnX, z: cfg.spawnZ, yaw: 0, nonce: Date.now() });
      } else if (tier === "town") {
        handleGenerateTerrain("island", false, targetSize);
        setTeleportRequest({ x: cfg.spawnX, z: cfg.spawnZ, yaw: 0, nonce: Date.now() });
      } else {
        handleGenerateTerrain("island", false, targetSize);
        setTeleportRequest({ x: cfg.spawnX, z: cfg.spawnZ, yaw: 0.4, nonce: Date.now() });
      }
      setSlCameraMode("follow");
      setInteractionNotice(
        tier === "chatroom"
          ? `已进入我的房间 · 防传送保护已开启 (${resolvedPrivacy})`
          : `已一键传送至 ${cfg.label} · 权限已设为 ${resolvedPrivacy}`,
      );
    },
    [handleGenerateTerrain, chatroomPolicy.visibility, spaceTier],
  );

  const getCameraForwardYaw = useCallback((): number => {
    const camera = cameraRef.current;
    if (!camera) return 0;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    return Math.atan2(dir.x, -dir.z);
  }, []);

  const isWindowDropTarget = (target: EventTarget | null): boolean =>
    Boolean(
      (target as HTMLElement | null)?.closest(
        `${IMAGO_WINDOW_SELECTOR}, .fs-top-stack, .ir-rail, .ir-chat-capsule`,
      ),
    );

  const resolveDropWorldPosition = useCallback(
    (clientX: number, clientY: number): { x: number; y: number; z: number } | undefined => {
      const container = canvasContainerRef.current;
      const camera = cameraRef.current;
      if (!container || !camera) return undefined;
      const canvasEl = container.querySelector("canvas");
      const rect = (canvasEl ?? container).getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return undefined;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const baseY = Math.max(-0.4, sampleGroundHeight(avatarPosRef.current.x, avatarPosRef.current.z));
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -baseY);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, hit)) {
        return resolveRezPlacement(
          { x: avatarPosRef.current.x, z: avatarPosRef.current.z },
          getCameraForwardYaw(),
          sampleGroundHeight,
        );
      }
      const maxExtent = isInRealmCloudSceneRef.current ? 480 : Math.max(45, activeTerrainSizeRef.current * 0.5 - 1);
      let rx = Math.max(-maxExtent, Math.min(maxExtent, hit.x));
      let rz = Math.max(-maxExtent, Math.min(maxExtent, hit.z));
      let ry = Math.max(-0.4, sampleGroundHeight(rx, rz));
      // Refine once against the terrain height at the hit coordinates.
      const refinedPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ry);
      if (raycaster.ray.intersectPlane(refinedPlane, hit)) {
        rx = Math.max(-maxExtent, Math.min(maxExtent, hit.x));
        rz = Math.max(-maxExtent, Math.min(maxExtent, hit.z));
        ry = Math.max(-0.4, sampleGroundHeight(rx, rz));
      }
      return { x: Number(rx.toFixed(2)), y: Number(ry.toFixed(2)), z: Number(rz.toFixed(2)) };
    },
    [sampleGroundHeight, getCameraForwardYaw],
  );

  const handleRezObject = useCallback(
    (item: FavoriteObjectItem, dropPos?: { x: number; y: number; z: number }): boolean => {
      if (!showroomStore.getState().permissions.allowCreateObjects) {
        setInteractionNotice("🔒 访客模式禁止创建或摆放物体（仅 Creator 可建造）");
        return false;
      }
      const { x: rx, y: ry, z: rz } = resolveRezPlacement(
        { x: avatarPosRef.current.x, z: avatarPosRef.current.z },
        getCameraForwardYaw(),
        sampleGroundHeight,
        dropPos,
      );
      const placed: PlacedWorldObject = item.storedObject
        ? {
            ...item.storedObject,
            instanceId: `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            favoriteId: item.id,
            x: rx,
            y: ry,
            z: rz,
            ownerId: effectiveUserId,
          }
        : {
            instanceId: `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            favoriteId: item.id,
            name: item.name,
            objectKind: item.objectKind,
            accentHex: item.accentHex,
            x: rx,
            y: ry,
            z: rz,
            rotationY: 0,
            ownerId: effectiveUserId,
          };
      setPlacedObjects((prev) => [...prev, { ...placed, scale: 1, elevationOffset: 0 }]);
      setSelectedObjectId(placed.instanceId);
      setInteractionNotice(`已在 (${rx}, ${rz}) 摆放「${item.name}」· 可拖到地面指定位置，或双击进顶视图建造`);
      return true;
    },
    [sampleGroundHeight, getCameraForwardYaw, effectiveUserId],
  );

  const handleRezUnifiedDecor = useCallback(
    (
      item: { id: string; name: string; assetUrl?: string; fileName?: string },
      dropPos?: { x: number; y: number; z: number },
    ): boolean => {
      if (!showroomStore.getState().permissions.allowCreateObjects) {
        setInteractionNotice("🔒 访客模式禁止创建或摆放物体（仅 Creator 可建造）");
        return false;
      }
      if (!item.assetUrl) {
        setInteractionNotice(`无法摆放「${item.name}」：缺少 3D 模型资产地址`);
        return false;
      }
      const { x: rx, y: ry, z: rz } = resolveRezPlacement(
        { x: avatarPosRef.current.x, z: avatarPosRef.current.z },
        getCameraForwardYaw(),
        sampleGroundHeight,
        dropPos,
      );
      const placed = {
        ...createPlacedGlbObject(
          {
            id: item.id,
            name: item.name,
            fileName: item.fileName || `${item.name}.glb`,
            url: item.assetUrl,
            sizeBytes: 0,
            isBlobUrl: false,
            importedAtIso: new Date().toISOString(),
          },
          { x: rx, y: ry, z: rz },
        ),
        ownerId: effectiveUserId,
        ownedItemId: item.id,
      };
      setPlacedObjects((prev) => [...prev, placed]);
      setSelectedObjectId(placed.instanceId);
      setInteractionNotice(`🪄 已在 (${rx}, ${rz}) 摆放云端物品「${item.name}」· 可直接拖拽或调节缩放旋转`);
      void rezInRealmItem(worldId, {
        ownedItemId: item.id,
        regionName: title,
        position: [rx, ry, rz],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      })
        .then((created) => {
          if (!created?.id) return;
          setPlacedObjects((prev) =>
            prev.map((o) =>
              o.instanceId === placed.instanceId
                ? { ...o, cloudInstanceId: created.id, ownedItemId: created.ownedItemId }
                : o,
            ),
          );
        })
        .catch(() => {
          // Offline / unauthenticated guest mode: keep local placement cleanly
        });
      return true;
    },
    [sampleGroundHeight, getCameraForwardYaw, effectiveUserId, worldId, title],
  );

  const handlePlaceImportedGlb = useCallback(
    (asset: ImportedGlbAsset) => {
      const { x: rx, y: ry, z: rz } = resolveRezPlacement(
        { x: avatarPosRef.current.x, z: avatarPosRef.current.z },
        getCameraForwardYaw(),
        sampleGroundHeight,
        undefined,
        2.4,
      );
      const placed = { ...createPlacedGlbObject(asset, { x: rx, y: ry, z: rz }), ownerId: effectiveUserId };
      setPlacedObjects((prev) => [...prev, placed]);
      setSelectedObjectId(placed.instanceId);
      setInteractionNotice(`🧩 已在 (${rx}, ${rz}) 摆放 GLB 模型「${asset.name}」· 可直接拖拽或调节缩放旋转`);
    },
    [sampleGroundHeight, getCameraForwardYaw, effectiveUserId],
  );


  const envSettingsRef = useRef(envSettings);
  envSettingsRef.current = envSettings;

  const commitPlacedObjects = useCallback(
    (updater: (prev: PlacedWorldObject[]) => PlacedWorldObject[]) => {
      setPlacedObjects((prev) => {
        const next = updater(prev);
        if (next !== prev) {
          pushHistoryEntry({
            domain: "object",
            label: "物体编辑",
            timestamp: Date.now(),
            snapshot: prev,
          });
        }
        return next;
      });
    },
    [pushHistoryEntry],
  );

  const handleUndo = useCallback(() => {
    const top = creatorHistoryRef.current.undoStack[creatorHistoryRef.current.undoStack.length - 1];
    if (!top) return;
    const perms = showroomStore.getState().permissions;
    const wsPerms = {
      allowCreateObjects: perms.allowCreateObjects,
      allowModifyObjects: perms.allowModifyObjects,
      canEditLand,
      allowEditEnvironment: perms.allowEditEnvironment,
    };
    if (!canUndoDomain(top.domain, wsPerms)) {
      setInteractionNotice("🔒 当前权限不允许撤销此项编辑。");
      return;
    }
    const { nextState, entry } = popCreatorUndo(creatorHistoryRef.current, (domain) => {
      if (domain === "object") {
        return { domain: "object", label: top.label, timestamp: Date.now(), snapshot: placedObjectsRef.current };
      }
      if (domain === "terrain") {
        return { domain: "terrain", label: top.label, timestamp: Date.now(), snapshot: new Float32Array(heightsRef.current) };
      }
      return { domain: "environment", label: top.label, timestamp: Date.now(), snapshot: { ...envSettingsRef.current } };
    });
    if (!entry) return;
    creatorHistoryRef.current = nextState;
    if (entry.domain === "object") {
      setPlacedObjects(entry.snapshot);
    } else if (entry.domain === "terrain") {
      heightsRef.current = new Float32Array(entry.snapshot);
      baseHeightsRef.current = new Float32Array(entry.snapshot);
      setTerrainRevision((r) => r + 1);
    } else {
      setEnvSettings(entry.snapshot);
    }
    syncHistoryMeta();
    setInteractionNotice(`↶ 已撤销：${entry.label}`);
  }, [canEditLand, syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    const top = creatorHistoryRef.current.redoStack[creatorHistoryRef.current.redoStack.length - 1];
    if (!top) return;
    const perms = showroomStore.getState().permissions;
    const wsPerms = {
      allowCreateObjects: perms.allowCreateObjects,
      allowModifyObjects: perms.allowModifyObjects,
      canEditLand,
      allowEditEnvironment: perms.allowEditEnvironment,
    };
    if (!canUndoDomain(top.domain, wsPerms)) {
      setInteractionNotice("🔒 当前权限不允许重做此项编辑。");
      return;
    }
    const { nextState, entry } = popCreatorRedo(creatorHistoryRef.current, (domain) => {
      if (domain === "object") {
        return { domain: "object", label: top.label, timestamp: Date.now(), snapshot: placedObjectsRef.current };
      }
      if (domain === "terrain") {
        return { domain: "terrain", label: top.label, timestamp: Date.now(), snapshot: new Float32Array(heightsRef.current) };
      }
      return { domain: "environment", label: top.label, timestamp: Date.now(), snapshot: { ...envSettingsRef.current } };
    });
    if (!entry) return;
    creatorHistoryRef.current = nextState;
    if (entry.domain === "object") {
      setPlacedObjects(entry.snapshot);
    } else if (entry.domain === "terrain") {
      heightsRef.current = new Float32Array(entry.snapshot);
      baseHeightsRef.current = new Float32Array(entry.snapshot);
      setTerrainRevision((r) => r + 1);
    } else {
      setEnvSettings(entry.snapshot);
    }
    syncHistoryMeta();
    setInteractionNotice(`↷ 已重做：${entry.label}`);
  }, [canEditLand, syncHistoryMeta]);

  const handleSelectWorkspaceTab = useCallback(
    (tab: CreatorWorkspaceTab) => {
      const perms = showroomStore.getState().permissions;
      const wsPerms = {
        allowCreateObjects: perms.allowCreateObjects,
        allowModifyObjects: perms.allowModifyObjects,
        canEditLand,
        allowEditEnvironment: perms.allowEditEnvironment,
      };
      const access = getWorkspaceTabAccess(tab, wsPerms);
      if (!access.allowed) {
        setInteractionNotice(`🔒 ${access.reason ?? "当前权限不足"}`);
        return;
      }
      if (tab === "object") {
        setWorkspaceDrawerTab(null);
        setLandPanelOpen(false);
        setLandEditMode(false);
        setLandSelectMode(false);
        setEnvPanelOpen(false);
        setInRealmControlOpen(false);
        setBuildFloaterOpen(true);
        return;
      }
      if (tab === "terrain") {
        setWorkspaceDrawerTab(null);
        setBuildFloaterOpen(false);
        setEnvPanelOpen(false);
        setInRealmControlOpen(false);
        setLandSelectMode(false);
        setLandPanelOpen(true);
        setLandEditMode(true);
        return;
      }
      if (tab === "land") {
        setWorkspaceDrawerTab(null);
        setBuildFloaterOpen(false);
        setEnvPanelOpen(false);
        setInRealmControlOpen(false);
        setLandEditMode(false);
        setShowParcels(true);
        setLandPanelOpen(true);
        setLandSelectMode(true);
        return;
      }
      if (tab === "environment") {
        setWorkspaceDrawerTab(null);
        setBuildFloaterOpen(false);
        setLandPanelOpen(false);
        setLandEditMode(false);
        setLandSelectMode(false);
        setEnvPanelOpen(true);
        return;
      }
      setWorkspaceDrawerTab((prev) => (prev === tab ? null : tab));
    },
    [canEditLand],
  );

  const handleSaveWorkspace = useCallback(() => {
    creatorHistoryRef.current = markCreatorWorkspaceSaved(creatorHistoryRef.current, Date.now());
    syncHistoryMeta();
    setInteractionNotice("✓ 已记录当前 PC 创作工作区保存点（物体 / 地形 / 环境状态已同步）");
  }, [syncHistoryMeta]);

  const handleCloseWorkspace = useCallback(() => {
    setWorkspaceDrawerTab(null);
    setPrimPlaceShape(null);
    setBuildFloaterOpen(false);
    setLandPanelOpen(false);
    setLandEditMode(false);
    setLandSelectMode(false);
    setEnvPanelOpen(false);
    setInRealmControlOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if ((e.key === "?" || e.key === "F1") && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  // SL build modifiers: Ctrl temporarily rotates; Ctrl+Shift temporarily scales.
  // The previous tool is restored when modifiers are released or the window loses focus.
  const gizmoModeBeforeModifierRef = useRef<SlGizmoMode | null>(null);
  const currentGizmoModeRef = useRef(slGizmoMode);
  currentGizmoModeRef.current = slGizmoMode;
  useEffect(() => {
    const canModify = () => buildFloaterOpen && objectEditMode === "sl" &&
      !topDownBuildActive && Boolean(selectedObjectId) && !isGizmoDragging;
    const typing = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      return Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!canModify() || typing(event)) return;
      if (event.key === "Control" || event.key === "Shift") {
        if (event.ctrlKey && event.shiftKey) {
          if (gizmoModeBeforeModifierRef.current === null) gizmoModeBeforeModifierRef.current = currentGizmoModeRef.current;
          setSlGizmoMode("scale");
        } else if (event.ctrlKey) {
          if (gizmoModeBeforeModifierRef.current === null) gizmoModeBeforeModifierRef.current = currentGizmoModeRef.current;
          setSlGizmoMode("rotate");
        }
      }
      if (event.repeat) return;
      if (event.key.toLowerCase() === "g" && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        if (event.shiftKey) {
          setSlGizmoSpace((space) => space === "reference" ? "world" : "reference");
          setInteractionNotice("🧭 参考网格模式：以当前选中物体的局部轴向为参考");
        } else {
          setSlGridSnap((snap) => snap === null ? 0.25 : snap === 0.25 ? 0.5 : snap === 0.5 ? 1 : null);
          setInteractionNotice("🧲 网格吸附：0.25m / 0.5m / 1m / 关闭循环切换");
        }
      }
    };
    const restoreMode = () => {
      const previous = gizmoModeBeforeModifierRef.current;
      if (previous === null) return;
      gizmoModeBeforeModifierRef.current = null;
      setSlGizmoMode(previous);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Control" || event.key === "Shift") {
        if (event.ctrlKey && event.shiftKey) setSlGizmoMode("scale");
        else if (event.ctrlKey) setSlGizmoMode("rotate");
        else restoreMode();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", restoreMode);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", restoreMode);
      restoreMode();
    };
  }, [buildFloaterOpen, objectEditMode, topDownBuildActive, selectedObjectId, isGizmoDragging]);

  const handleCreateLightObject = useCallback(
    (kind: "point-light" | "spot-light" | "neon-strip") => {
      const spec = CREATOR_LIGHT_CATALOG.find((l) => l.kind === kind) ?? CREATOR_LIGHT_CATALOG[0];
      const pos = avatarPosRef.current;
      const offsetX = Number((Math.sin(placedObjects.length * 1.1) * 1.8).toFixed(2));
      const offsetZ = Number((Math.cos(placedObjects.length * 1.1) * 1.8 + 1.8).toFixed(2));
      const x = Number((pos.x + offsetX).toFixed(2));
      const z = Number((pos.z + offsetZ).toFixed(2));
      const y = Number((sampleGroundHeight(x, z) + (kind === "neon-strip" ? 0.15 : 1.2)).toFixed(2));
      const placed: PlacedWorldObject = {
        instanceId: `obj-light-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        favoriteId: `creator-${kind}`,
        name: `${spec.label} #${placedObjects.length + 1}`,
        objectKind: kind,
        accentHex: spec.defaultColor,
        lightIntensity: spec.defaultIntensity,
        lightDistance: spec.defaultDistance,
        x,
        y,
        z,
        rotationY: 0,
        scale: 1,
        elevationOffset: kind === "neon-strip" ? 0.15 : 1.2,
        ownerId: effectiveUserId,
      };
      commitPlacedObjects((prev) => [...prev, placed]);
      setSelectedObjectId(placed.instanceId);
      setMultiSelectedIds([placed.instanceId]);
      setBuildFloaterOpen(true);
      setInteractionNotice(`💡 已添加「${placed.name}」，可在 Features 标签调节亮度与颜色`);
    },
    [commitPlacedObjects, placedObjects.length, sampleGroundHeight, effectiveUserId],
  );

  const handleAlignSelected = useCallback(
    (mode: "x" | "z" | "y" | "dist-x") => {
      const ids = multiSelectedIds.length > 1 ? multiSelectedIds : selectedObjectId ? [selectedObjectId] : [];
      if (ids.length < 2) return;
      commitPlacedObjects((prev) => {
        const anchor = prev.find((o) => o.instanceId === (selectedObjectId ?? ids[0]));
        if (!anchor) return prev;
        if (mode === "dist-x" && ids.length >= 3) {
          const selected = prev
            .filter((o) => ids.includes(o.instanceId))
            .sort((a, b) => a.x - b.x);
          const minX = selected[0].x;
          const maxX = selected[selected.length - 1].x;
          const step = (maxX - minX) / Math.max(1, selected.length - 1);
          const xMap = new Map(selected.map((o, idx) => [o.instanceId, Number((minX + idx * step).toFixed(2))]));
          return prev.map((o) => (xMap.has(o.instanceId) ? { ...o, x: xMap.get(o.instanceId)! } : o));
        }
        return prev.map((o) => {
          if (!ids.includes(o.instanceId)) return o;
          if (mode === "x") return { ...o, x: anchor.x };
          if (mode === "z") return { ...o, z: anchor.z };
          return { ...o, y: anchor.y, elevationOffset: anchor.elevationOffset };
        });
      });
      setInteractionNotice(`📐 已对 ${ids.length} 个选中物体执行对齐 (${mode.toUpperCase()})`);
    },
    [commitPlacedObjects, multiSelectedIds, selectedObjectId],
  );

  // Shift-dragging the SL transform gizmo creates an exact-position copy first.
  // The selected original moves with the gizmo while the duplicate stays at the source location.
  const handleGizmoDragDuplicate = useCallback(() => {
    if (!selectedObjectId) return;
    const source = placedObjectsRef.current.find((o) => o.instanceId === selectedObjectId);
    const canModifyObjects = showroomStore.getState().permissions.allowModifyObjects;
    if (!source || source.locked || (!canModifyObjects && !source.anyoneCopy) || (source.perms?.copy === false && !source.anyoneCopy)) {
      setInteractionNotice("⛔ 此物体不可复制：需要创建/修改权限或开放「任何人可复制」");
      return;
    }
    const copy = {
      ...source,
      instanceId: `obj-drag-copy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      linkedParts: source.linkedParts?.map((part) => ({ ...part })),
      inventoryItems: source.inventoryItems ? getCopyableObjectInventoryItems(source.inventoryItems) : undefined,
      subMeshTransforms: source.subMeshTransforms ? { ...source.subMeshTransforms } : undefined,
    };
    commitPlacedObjects((prev) => [...prev, copy]);
    setInteractionNotice("📋 Shift 拖动：已原位复制，拖动当前对象即可分离");
  }, [selectedObjectId, commitPlacedObjects]);

  const handleBatchDuplicate = useCallback(() => {
    const ids = multiSelectedIds.length > 0 ? multiSelectedIds : selectedObjectId ? [selectedObjectId] : [];
    if (ids.length === 0) return;
    const newIds: string[] = [];
    commitPlacedObjects((prev) => {
      const canModifyObjects = showroomStore.getState().permissions.allowModifyObjects;
      const copies = prev
        .filter((o) => ids.includes(o.instanceId) && !o.locked && (canModifyObjects || o.anyoneCopy) && (o.perms?.copy !== false || o.anyoneCopy))
        .map((o, idx) => {
          const newId = `obj-copy-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
          newIds.push(newId);
          return {
            ...o,
            instanceId: newId,
            x: Number((o.x + 1.2).toFixed(2)),
            z: Number((o.z + 1.2).toFixed(2)),
            inventoryItems: o.inventoryItems ? getCopyableObjectInventoryItems(o.inventoryItems) : undefined,
          };
        });
      return [...prev, ...copies];
    });
    if (newIds.length > 0) {
      setSelectedObjectId(newIds[0]);
      setMultiSelectedIds(newIds);
    }
    setInteractionNotice(`📋 已批量复制 ${newIds.length} 个物体（未复制禁止复制的物品）`);
  }, [commitPlacedObjects, multiSelectedIds, selectedObjectId]);

  const handleBatchDelete = useCallback(() => {
    const ids = multiSelectedIds.length > 0 ? multiSelectedIds : selectedObjectId ? [selectedObjectId] : [];
    if (ids.length === 0) return;
    commitPlacedObjects((prev) => prev.filter((o) => !ids.includes(o.instanceId)));
    setSelectedObjectId(null);
    setMultiSelectedIds([]);
    setInteractionNotice(`🗑️ 已批量删除 ${ids.length} 个物体`);
  }, [commitPlacedObjects, multiSelectedIds, selectedObjectId]);

  const handleSurfaceSnap = useCallback(() => {
    if (!selectedObjectId) return;
    const targetObj = placedObjects.find((o) => o.instanceId === selectedObjectId);
    if (!targetObj) return;
    let snapY = sampleGroundHeight(targetObj.x, targetObj.z);
    if (sceneRef.current) {
      sceneRef.current.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const other of placedObjects) {
        if (other.instanceId === targetObj.instanceId) continue;
        const grp = sceneRef.current.getObjectByName(`Placed_${other.instanceId}`);
        if (!grp) continue;
        box.setFromObject(grp);
        if (
          targetObj.x >= box.min.x - 0.15 &&
          targetObj.x <= box.max.x + 0.15 &&
          targetObj.z >= box.min.z - 0.15 &&
          targetObj.z <= box.max.z + 0.15 &&
          box.max.y <= targetObj.y + 0.5 &&
          box.max.y > snapY
        ) {
          snapY = box.max.y;
        }
      }
    }
    const finalY = Number(snapY.toFixed(2));
    const groundY = sampleGroundHeight(targetObj.x, targetObj.z);
    commitPlacedObjects((prev) =>
      prev.map((o) =>
        o.instanceId === selectedObjectId
          ? { ...o, y: finalY, elevationOffset: Number(Math.max(0, finalY - groundY).toFixed(2)) }
          : o,
      ),
    );
    setInteractionNotice(`🧲 已吸附到下方最近表面 (Y=${finalY.toFixed(2)}m)`);
  }, [commitPlacedObjects, placedObjects, sampleGroundHeight, selectedObjectId]);

  const handleDiscoveredGlbSubMeshes = useCallback(
    (instanceId: string, subMeshes: GlbSubMeshInfo[]) => {
      setGlbSubMeshesById((prev) => {
        const existing = prev[instanceId];
        if (existing && existing.length === subMeshes.length) return prev;
        return { ...prev, [instanceId]: subMeshes };
      });
    },
    [],
  );

  const handleUnlinkGlbSubMesh = useCallback(
    (meshName: string) => {
      if (!selectedObjectId) return;
      const subs = glbSubMeshesById[selectedObjectId] ?? [];
      const meta = subs.find((m) => m.meshName === meshName);
      setPlacedObjects((prev) => {
        const root = prev.find((o) => o.instanceId === selectedObjectId);
        if (!root) return prev;
        const hidden = Array.from(new Set([...(root.hiddenSubMeshes ?? []), meshName]));
        const detached: PlacedWorldObject = {
          ...root,
          instanceId: `${root.instanceId}-part-${meshName}-${Date.now().toString(36)}`,
          name: meta?.displayName ?? meshName,
          glbSubMeshName: meshName,
          hiddenSubMeshes: undefined,
          linkedParts: undefined,
        };
        return [
          ...prev.map((o) => (o.instanceId === root.instanceId ? { ...o, hiddenSubMeshes: hidden } : o)),
          detached,
        ];
      });
      setSelectedLinkpartName(null);
      setInteractionNotice(`⛓️‍💥 已将「${meta?.displayName ?? meshName}」拆出为独立物体`);
    },
    [selectedObjectId, glbSubMeshesById],
  );

  const handleUnlinkAllGlbSubMeshes = useCallback(() => {
    if (!selectedObjectId) return;
    const subs = glbSubMeshesById[selectedObjectId] ?? [];
    if (subs.length <= 1) return;
    setPlacedObjects((prev) => {
      const root = prev.find((o) => o.instanceId === selectedObjectId);
      if (!root) return prev;
      const hiddenSet = new Set(root.hiddenSubMeshes ?? []);
      const visibleSubs = subs.filter((m) => !hiddenSet.has(m.meshName));
      if (visibleSubs.length <= 1) return prev;
      const [keepFirst, ...restSubs] = visibleSubs;
      const updatedRoot: PlacedWorldObject = {
        ...root,
        name: keepFirst.displayName,
        glbSubMeshName: keepFirst.meshName,
        hiddenSubMeshes: undefined,
      };
      const detachedList: PlacedWorldObject[] = restSubs.map((sub, idx) => ({
        ...root,
        instanceId: `${root.instanceId}-part-${sub.meshName}-${idx}-${Date.now().toString(36)}`,
        name: sub.displayName,
        glbSubMeshName: sub.meshName,
        hiddenSubMeshes: undefined,
        linkedParts: undefined,
      }));
      return [
        ...prev.map((o) => (o.instanceId === root.instanceId ? updatedRoot : o)),
        ...detachedList,
      ];
    });
    setSelectedLinkpartName(null);
    setInteractionNotice(`⛓️‍💥 已将 GLB 解散为 ${subs.length} 个独立物体`);
  }, [selectedObjectId, glbSubMeshesById]);

  const handleCreateSlPrim = useCallback(
    (shape: SlPrimShape, targetPoint?: { x: number; y: number; z: number }) => {
      if (!showroomStore.getState().permissions.allowCreateObjects) {
        setInteractionNotice("🔒 当前权限不允许创建 Prim 物体。");
        return;
      }
      const rawPoint = targetPoint
        ? targetPoint
        : {
            x: avatarPosRef.current.x,
            y: sampleGroundHeight(avatarPosRef.current.x, avatarPosRef.current.z - 2.4),
            z: avatarPosRef.current.z - 2.4,
          };
      const placedPoint = snapPrimPlacementPoint(rawPoint, targetPoint && primGridSnap ? 0.25 : 0);
      const meta = SL_PRIM_CATALOG.find((c) => c.shape === shape) ?? SL_PRIM_CATALOG[0];
      const newObj: PlacedWorldObject = {
        instanceId: `sl-prim-${shape}-${Date.now().toString(36)}`,
        favoriteId: `sl-prim-${shape}`,
        name: meta.label.split(" ")[0],
        objectKind: "sl-prim",
        slPrimShape: shape,
        accentHex: meta.defaultColor,
        x: placedPoint.x,
        y: placedPoint.y,
        z: placedPoint.z,
        elevationOffset: 0,
        rotationY: 0,
        scale: 1,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        walkable: true,
        ownerId: effectiveUserId,
        perms: { modify: true, copy: true, transfer: true },
      };
      commitPlacedObjects((prev) => [...prev, newObj]);
      setSelectedObjectId(newObj.instanceId);
      setMultiSelectedIds([newObj.instanceId]);
      setSelectedLinkpartName(null);
      setInteractionNotice(
        targetPoint
          ? `🧱 已在 (${placedPoint.x}, ${placedPoint.z}) 创建 ${meta.label}（可 Ctrl+Z 撤销）`
          : `🧱 已创建 SL 原语：${meta.label}（可 Ctrl+Z 撤销）`,
      );
    },
    [commitPlacedObjects, primGridSnap, sampleGroundHeight, effectiveUserId],
  );

  const handleLinkObject = useCallback(
    (targetInstanceId: string) => {
      if (!selectedObjectId || selectedObjectId === targetInstanceId) return;
      const rootNow = placedObjectsRef.current.find((o) => o.instanceId === selectedObjectId);
      const targetNow = placedObjectsRef.current.find((o) => o.instanceId === targetInstanceId);
      if (!rootNow || !targetNow) return;
      const resultingPartCount =
        1 + (rootNow.linkedParts?.length ?? 0) + 1 + (targetNow.linkedParts?.length ?? 0);
      if (resultingPartCount > 512) {
        setInteractionNotice("无法联结：OpenSim 风格 Linkset 上限为 512 个 Prim。");
        return;
      }
      commitPlacedObjects((prev) => {
        const root = prev.find((o) => o.instanceId === selectedObjectId);
        const target = prev.find((o) => o.instanceId === targetInstanceId);
        if (!root || !target) return prev;
        const nextRoot = linkObjectsIntoRoot(root, [target]);
        return prev
          .filter((o) => o.instanceId !== targetInstanceId)
          .map((o) => (o.instanceId === root.instanceId ? nextRoot : o));
      });
      setInteractionNotice("🔗 已链接为组合部件 (Linkset)（可 Ctrl+Z 撤销）");
    },
    [commitPlacedObjects, selectedObjectId],
  );

  const handleUnlinkAll = useCallback(() => {
    if (!selectedObjectId) return;
    commitPlacedObjects((prev) => {
      const root = prev.find((o) => o.instanceId === selectedObjectId);
      if (!root || !root.linkedParts || root.linkedParts.length === 0) return prev;
      const { updatedRoot, detachedObjects } = unlinkAllParts(root);
      return [
        ...prev.map((o) => (o.instanceId === root.instanceId ? updatedRoot : o)),
        ...detachedObjects,
      ];
    });
    setSelectedLinkpartName(null);
    setInteractionNotice("⛓️‍💥 已解散 Linkset 为独立物体（可 Ctrl+Z 撤销）");
  }, [commitPlacedObjects, selectedObjectId]);

  // SL linkset shortcuts: Ctrl+L links the active root to another selected object;
  // Ctrl+Shift+L breaks the selected root's linkset apart.
  useEffect(() => {
    const onLinkShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "l") return;
      if (!buildFloaterOpen || objectEditMode !== "sl" || !selectedObjectId || isGizmoDragging) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault();
      if (event.shiftKey) {
        handleUnlinkAll();
        return;
      }
      const targetId = multiSelectedIds.find((id) => id !== selectedObjectId);
      if (targetId) handleLinkObject(targetId);
      else setInteractionNotice("🔗 先用 Ctrl+点击多选两个对象，再按 Ctrl+L 联结");
    };
    window.addEventListener("keydown", onLinkShortcut);
    return () => window.removeEventListener("keydown", onLinkShortcut);
  }, [buildFloaterOpen, objectEditMode, selectedObjectId, isGizmoDragging, multiSelectedIds, handleLinkObject, handleUnlinkAll]);

  useEffect(() => {
    if (!primPlaceShape) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPrimPlaceShape(null);
        setInteractionNotice("已退出点地创建 Prim 模式");
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [primPlaceShape]);

  const handleUnlinkPart = useCallback(
    (partId: string) => {
      if (!selectedObjectId) return;
      commitPlacedObjects((prev) => {
        const root = prev.find((o) => o.instanceId === selectedObjectId);
        if (!root) return prev;
        const { updatedRoot, detachedObject } = unlinkSinglePart(root, partId);
        if (!detachedObject) return prev;
        return [
          ...prev.map((o) => (o.instanceId === root.instanceId ? updatedRoot : o)),
          detachedObject,
        ];
      });
      setSelectedLinkpartName(null);
      setInteractionNotice("⛓️‍💥 已拆出选中子部件为独立物体（可 Ctrl+Z 撤销）");
    },
    [commitPlacedObjects, selectedObjectId],
  );

  const handleImportLocalGlb = useCallback(
    (file: File, companions?: ObjCompanionAssets) => {
      const check = validateMeshFile(file.name, file.size);
      if (!check.valid) {
        setInteractionNotice(check.reason ?? "仅支持 3D 模型文件");
        return;
      }
      const blobUrl = URL.createObjectURL(file);
      registerLocalMeshFile(blobUrl, file);
      if (companions && (companions.mtlFiles.length > 0 || companions.textureFiles.length > 0)) {
        registerObjCompanionAssets(blobUrl, companions);
      }
      const asset: ImportedGlbAsset = {
        id: `glb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: stripMeshExtension(file.name),
        fileName: file.name,
        url: blobUrl,
        sizeBytes: file.size,
        isBlobUrl: true,
        importedAtIso: new Date().toISOString(),
      };
      void saveMeshBlobToDb(asset.id, file);
      setImportedGlbAssets((prev) => [asset, ...prev]);
      handlePlaceImportedGlb(asset);
    },
    [handlePlaceImportedGlb],
  );

  const handleImportGlbUrl = useCallback(
    (url: string, customName?: string) => {
      const check = validateMeshUrl(url);
      if (!check.valid) {
        setInteractionNotice(check.reason ?? "请输入有效的 .glb 模型链接");
        return;
      }
      const trimmed = url.trim();
      const fileName = trimmed.split("/").pop()?.split("?")[0] || "remote-model.glb";
      const asset: ImportedGlbAsset = {
        id: `glb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: customName?.trim() || stripMeshExtension(fileName),
        fileName,
        url: trimmed,
        sizeBytes: 0,
        isBlobUrl: trimmed.toLowerCase().startsWith("blob:"),
        importedAtIso: new Date().toISOString(),
      };
      setImportedGlbAssets((prev) => [asset, ...prev]);
      handlePlaceImportedGlb(asset);
    },
    [handlePlaceImportedGlb],
  );

  const handleRemoveImportedGlb = useCallback((assetId: string) => {
    setImportedGlbAssets((prev) => {
      const target = prev.find((a) => a.id === assetId);
      if (target?.isBlobUrl) {
        URL.revokeObjectURL(target.url);
        void deleteMeshBlobFromDb(assetId);
      }
      return prev.filter((a) => a.id !== assetId);
    });
  }, []);

  const handleSaveCurrentLandmark = useCallback(
    (rawName: string, openLandmarksFolder = false) => {
      const x = Number(avatarPosRef.current.x.toFixed(1));
      const y = Number(avatarPosRef.current.y.toFixed(1));
      const z = Number(avatarPosRef.current.z.toFixed(1));
      const tierLabel = spaceTier === "chatroom" ? "Chatroom" : spaceTier === "room" ? "Room" : spaceTier === "town" ? "Town" : spaceTier === "residential" ? "Residential" : spaceTier === "sandbox" ? "Sandbox" : spaceTier === "anna" ? "Anna" : "Private Land";
      const name = rawName.trim() || `${tierLabel} 地标 (${x}, ${z})`;
      const newItem: FavoriteItem = {
        id: `fav-lm-custom-${Date.now().toString(36)}`,
        category: "landmark",
        name,
        subtitle: `自建地标 · ${tierLabel} (${x}, ${y}, ${z})`,
        spaceTier,
        x,
        y,
        z,
        terrainPreset,
      };
      setFavorites((prev) => {
        const next = [newItem, ...prev];
        try {
          const customOnly = next.filter((i) => i.id.startsWith("fav-lm-custom-"));
          window.localStorage.setItem("world_custom_landmarks_v1", JSON.stringify(customOnly));
        } catch {
          // ignore storage limits
        }
        return next;
      });
      if (openLandmarksFolder) {
        setEnvPanelOpen(false);
        setCameraPanelOpen(false);
        setSpacePanelOpen(false);
        openInventoryPanel("landmark");
      }
      setInteractionNotice(`已创建地标「${name}」，并自动添加到物品栏 → 地标`);
    },
    [spaceTier, terrainPreset, openInventoryPanel],
  );

  const handleApplyTerrainTextureFromInventory = useCallback(
    (layerIdx: 0 | 1 | 2 | 3, presetId: TerrainTexturePresetId, label: string) => {
      handleUpdateLayerPreset(layerIdx, presetId);
      setInteractionNotice(`已将贴图「${label}」应用到地形高度层 L${layerIdx + 1}`);
    },
    [handleUpdateLayerPreset],
  );

  const handleRemoveFavoriteById = useCallback(
    (id: string) => {
      persistDeletedFavoriteId(id);
      void deleteInventoryItemOnBackend(id).catch(() => {});
      const removed = favorites.find((item) => item.id === id);
      if (removed && "makehumanId" in removed && removed.makehumanId) {
        const mhId = removed.makehumanId;
        setEquippedMakehumanIds((prev) => prev.filter((x) => x !== mhId));
      }
      try {
        const lmRaw = window.localStorage.getItem("world_custom_landmarks_v1");
        if (lmRaw) {
          const lms = JSON.parse(lmRaw) as FavoriteItem[];
          if (Array.isArray(lms)) {
            window.localStorage.setItem(
              "world_custom_landmarks_v1",
              JSON.stringify(lms.filter((x) => x.id !== id)),
            );
          }
        }
        const takenRaw = window.localStorage.getItem("imago_taken_objects_v1");
        if (takenRaw) {
          const taken = JSON.parse(takenRaw) as FavoriteItem[];
          if (Array.isArray(taken)) {
            window.localStorage.setItem(
              "imago_taken_objects_v1",
              JSON.stringify(taken.filter((x) => x.id !== id)),
            );
          }
        }
      } catch {
        // ignore storage errors
      }
      setFavorites((prev) => prev.filter((item) => item.id !== id));
      setInteractionNotice(`已永久删除资源: ${removed?.name ?? id}`);
    },
    [favorites],
  );

  const handleSavePlaceAsLandmark = useCallback((place: DirectoryPlace) => {
    setFavorites((prev) => [
      {
        id: `fav-lm-${place.id}-${Date.now().toString(36)}`,
        category: "landmark",
        name: place.name,
        subtitle: place.subtitle,
        spaceTier: place.spaceTier,
        x: place.x,
        y: place.y,
        z: place.z,
        terrainPreset: place.terrainPreset,
      },
      ...prev,
    ]);
    setInteractionNotice(`已收藏地点到地标: ${place.name}`);
  }, []);

  const handleApplyFavoriteBody = useCallback(
    (item: FavoriteBodyItem) => {
      if (item.kind === "skin" && item.makehumanId) {
        const mhId = item.makehumanId;
        setEquippedMakehumanIds((prev) => {
          const withoutSkins = prev.filter((id) => getMakeHumanEntryById(id)?.category !== "skins");
          return prev.includes(mhId) ? withoutSkins : [...withoutSkins, mhId];
        });
        setInteractionNotice(`已更换 MakeHuman 皮肤贴图: ${item.name}`);
        if (!vrmUrl || !vrmUrl.startsWith("makehuman://")) {
          handleSelectVrmUrl("makehuman://mh-base-body");
        }
        return;
      }
      if (item.makehumanId) {
        const entry = getMakeHumanEntryById(item.makehumanId);
        setEquippedMakehumanIds([...(entry?.defaultWearables ?? [])]);
      }
      if (item.vrmUrl) {
        handleSelectVrmUrl(item.vrmUrl);
      } else {
        handleResetVrm();
      }
      setInteractionNotice(
        item.makehumanId
          ? `已切换 MakeHuman 身体素体: ${item.name}（CC0）`
          : `已切换身体形象: ${item.name}`,
      );
    },
    [vrmUrl, handleSelectVrmUrl, handleResetVrm],
  );

  const handleApplyFavoriteClothing = useCallback(
    (item: FavoriteClothingItem) => {
      if (item.kind === "accessory" && item.accessoryId) {
        handleToggleAccessory(item.accessoryId);
      } else if (item.kind === "theme" && item.themeId) {
        setOutfitTheme((prev) => (prev === item.themeId ? "original" : item.themeId!));
      } else if (item.kind === "makehuman" && item.makehumanId) {
        const mhId = item.makehumanId;
        const isSkin = item.makehumanCategory === "skins";
        setEquippedMakehumanIds((prev) => {
          const exists = prev.includes(mhId);
          let next: string[];
          if (isSkin) {
            // Skin slot is mutually exclusive: replace any other mh-skin-*
            const withoutSkins = prev.filter((id) => getMakeHumanEntryById(id)?.category !== "skins");
            next = exists ? withoutSkins : [...withoutSkins, mhId];
          } else {
            next = exists ? prev.filter((id) => id !== mhId) : [...prev, mhId];
          }
          setInteractionNotice(
            exists
              ? `已卸下 MakeHuman 资源: ${item.name}`
              : `已${isSkin ? "切换皮肤" : "穿戴"} MakeHuman 资源: ${item.name} (${item.makehumanCategory ?? "makehuman"})`,
          );
          return next;
        });
      }
    },
    [handleToggleAccessory],
  );

  const handlePreviewPersonAvatar = useCallback(
    (person: DirectoryPerson) => {
      if (person.vrmUrl) {
        handleSelectVrmUrl(person.vrmUrl);
        setInteractionNotice(`已试穿 ${person.name} 同款形象`);
      }
    },
    [handleSelectVrmUrl],
  );

  const handleToggleSleepMode = useCallback(() => {
    setSleepMode((prev) => {
      const next = !prev;
      if (next) {
        handleSelectEnvMood("moonlit");
        setMirrorMode("low");
        handleQualityChange("low");
        setInteractionNotice("已开启低功耗挂机 / 睡眠模式（星夜氛围 + 低功耗渲染）");
      } else {
        handleSelectEnvMood("sunny");
        handleQualityChange("high");
        setInteractionNotice("已退出睡眠模式，恢复标准画质");
      }
      return next;
    });
  }, [handleSelectEnvMood]);


  const buildSocialChatPanel = () => (
    <SocialChatVoicePanel
      open={chatPanelOpen}
      acceptedFriends={acceptedFriends}
      pureChatMode={pureChatMode}
      webglSupported={webglSupport.supported && !webglError}
      onRetryWebGL={() => {
        setWebglError(null);
        setWebglProbeNonce((nonce) => nonce + 1);
      }}
      imDemoMode={!sessionUserId}
      onTogglePureChatMode={() => {
        setPureChatMode((prev) => {
          const next = !prev;
          if (next) setChatPanelOpen(true);
          setInteractionNotice(next ? "已进入纯聊天省电界面（3D 渲染已暂停）" : "已返回 3D 世界");
          return next;
        });
      }}
      roomName={`${worldId}:${spaceTier}`}
      selfDisplayName={isSignedIn ? (trustedSession?.displayName ?? "访客") : "访客"}
      onClose={() => setChatPanelOpen(false)}
      chatTargets={[
        { id: "mary_uuid", name: "玛丽", kind: "avatar" },
        { id: "seedsan_uuid", name: "Seed-san", kind: "avatar" },
        { id: "alicia_uuid", name: "Alicia 爱丽丝", kind: "avatar" },
      ]}
      focusPartnerFace={focusPartnerFace}
      onToggleFocusPartnerFace={(enabled) => {
        setFocusPartnerFace(enabled);
        setInteractionNotice(enabled ? "👁️ 聊天镜头已聚焦对方脸部" : "已恢复正常跟随视角");
      }}
      requestedChannel={requestedChatChannel}
      currentLandId={spaceTier}
      partnerLandMap={Object.fromEntries(chatAvatarTargets.map((p) => [p.id, p.landId]))}
      activePartnerId={activeChatPartnerId}
      onSelectPartner={(pid) => {
        setClickedPeerFocus(null);
        if (!pid || pid === activeChatPartnerId) {
          setActiveChatPartnerId(null);
          setInteractionNotice("已取消聊天镜头锁定，恢复自由视角");
          return;
        }
        setActiveChatPartnerId(pid);
        const found = chatAvatarTargets.find((p) => p.id === pid);
        if (!found) return;
        if (found.landId === spaceTier) {
          setFocusPartnerFace(true);
          setInteractionNotice(`👁️ 已确认聊天对象「${found.name}」，镜头跟随对方脸部`);
        } else {
          setInteractionNotice(`💬 已确认聊天对象「${found.name}」（对方不在当前土地，保持当前视角）`);
        }
      }}
      onLiveSubtitleChange={setLiveSubtitle}
      onVoiceStateChange={setVoiceLiveState}
      onSendExpressionPack={(pack) => {
        setAvatarExpression(pack.expressionPreset);
        setAvatarGesture(pack.gesture);
        liveFaceStateRef.current = getExpressionPackPeakFrame(pack);
      }}
      onNotice={(msg) => setInteractionNotice(msg)}
    />
  );

  useEffect(() => {
    onPureChatModeChange?.(pureChatMode);
    return () => onPureChatModeChange?.(false);
  }, [pureChatMode, onPureChatModeChange]);

  // IMPORTANT: Keep all hooks above any conditional early return (prevents React error #310
  // when transitioning from the WebGL fallback screen into pure-chat mode).
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      const m = marqueeRef.current;
      if (!m) return;
      m.curX = e.clientX;
      m.curY = e.clientY;
      setMarqueeBox({ startX: m.startX, startY: m.startY, curX: m.curX, curY: m.curY });
    };
    const onWindowPointerUp = (e: PointerEvent) => {
      const m = marqueeRef.current;
      if (!m) return;
      marqueeRef.current = null;
      setMarqueeBox(null);

      const minX = Math.min(m.startX, e.clientX);
      const maxX = Math.max(m.startX, e.clientX);
      const minY = Math.min(m.startY, e.clientY);
      const maxY = Math.max(m.startY, e.clientY);
      if (maxX - minX < 6 && maxY - minY < 6) return;

      const cam = cameraRef.current;
      const canvasEl = canvasContainerRef.current?.querySelector("canvas");
      if (!cam || !canvasEl) return;
      const rect = canvasEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const proj = new THREE.Vector3();
      const hits: string[] = [];
      for (const obj of placedObjectsRef.current) {
        const sy = obj.scaleY ?? obj.scale ?? 1;
        const probes: Array<[number, number, number]> = [
          [obj.x, obj.y + Math.max(0.4, sy * 0.5), obj.z],
          [obj.x, obj.y, obj.z],
        ];
        for (const [px, py, pz] of probes) {
          proj.set(px, py, pz).project(cam);
          if (proj.z < -1 || proj.z > 1) continue;
          const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
          const syScreen = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
          if (sx >= minX && sx <= maxX && syScreen >= minY && syScreen <= maxY) {
            hits.push(obj.instanceId);
            break;
          }
        }
      }

      last3DObjectClickRef.current = performance.now();
      const mergeAdditive = m.additive || e.ctrlKey || e.metaKey;
      if (hits.length > 0) {
        if (mergeAdditive) {
          setMultiSelectedIds((prev) => {
            const next = Array.from(new Set([...prev, ...hits]));
            setInteractionNotice(`已增量框选 ${next.length} 个物件`);
            return next;
          });
          setSelectedObjectId((prev) => prev ?? hits[0]!);
        } else {
          setMultiSelectedIds(hits);
          setSelectedObjectId(hits[0]!);
          setInteractionNotice(`已框选 ${hits.length} 个物件`);
        }
        setBuildFloaterOpen(true);
      } else if (!mergeAdditive) {
        setMultiSelectedIds([]);
        setSelectedObjectId(null);
        setSelectedLinkpartName(null);
        setInteractionNotice("框选区域内未包含物件");
      }
    };
    window.addEventListener("pointermove", onWindowPointerMove);
    window.addEventListener("pointerup", onWindowPointerUp);
    return () => {
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
    };
  }, []);

  if (!webglProbeComplete && !pureChatMode) {
    return (
      <div className="viewer-fallback" role="status" aria-live="polite">
        正在检测 WebGL 2 图形能力…
      </div>
    );
  }

  if (!webglSupport.supported && !pureChatMode) {
    return (
      <div
        className="viewer-fallback"
        role="alert"
        aria-live="assertive"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: "var(--z-pure-chat)" as unknown as number,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: 24,
          background: "rgba(9, 13, 22, 0.97)",
        }}
      >
        <strong>当前环境不支持 WebGL 3D 渲染</strong>
        <p style={{ maxWidth: 460, margin: 0, color: "#cbd5e1", fontSize: 13, lineHeight: 1.6 }}>
          {webglSupport.reason ?? "请开启浏览器硬件加速或更换支持 WebGL 的浏览器。"}
          你仍然可以切换到纯聊天模式查看空间信息与文字互动。
        </p>
        <ul style={{ maxWidth: 460, margin: 0, paddingLeft: 20, textAlign: "left", color: "#cbd5e1", fontSize: 12, lineHeight: 1.7 }}>
          <li>Chrome / Edge：设置 → 系统 → 开启「使用图形加速（如果可用）」，然后重启浏览器。</li>
          <li>Safari（macOS）：Safari 设置 → 安全性 → 勾选「允许 WebGL 与硬件加速」，并确认「高级」中的显卡加速已启用。</li>
          <li>更新显卡驱动，或换用桌面版 Chrome / Edge / Firefox；远程桌面与部分虚拟机可能禁用 WebGL。</li>
        </ul>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setPureChatMode(true);
              setChatPanelOpen(true);
            }}
          >
            💬 进入纯聊天/无 3D 入口
          </button>
          <button
            type="button"
            className="filter"
            onClick={() => {
              setWebglProbeComplete(false);
              setWebglProbeNonce((nonce) => nonce + 1);
            }}
          >
            🔄 重新检测 WebGL
          </button>
        </div>
      </div>
    );
  }

  if (webglError && !pureChatMode) {
    return (
      <div className="viewer-fallback" role="alert" style={{ position: "fixed", inset: 0, zIndex: "var(--z-pure-chat)" as unknown as number, display: "flex", flexDirection: "column", gap: 10, alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24, background: "rgba(9, 13, 22, 0.97)" }}>
        <strong>3D 渲染上下文已重置（WebGL Context Lost）</strong>
        <p style={{ maxWidth: 420, margin: 0, color: "#94a3b8", fontSize: 13 }}>
          浏览器释放了当前标签页的显存上下文（常见于多标签页切换、休眠唤醒或低显存环境）。点击下方按钮即可一键恢复 3D 场景。
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            className="primary"
            onClick={() => {
              handleQualityChange("low");
              webglAutoRecoverRef.current = 0;
              setWebglError(null);
              setLifecycle("initializing");
              setCanvasResetKey((k) => k + 1);
            }}
          >
            🔄 一键恢复 3D 场景（省电兼容模式）
          </button>
          <button
            type="button"
            className="filter"
            onClick={() => {
              setWebglError(null);
              setPureChatMode(true);
              setChatPanelOpen(true);
            }}
          >
            💬 进入纯聊天模式
          </button>
        </div>
      </div>
    );
  }

  if (pureChatMode) {
    return (
      <div className="viewer-runtime-container pure-chat-container">
        {buildSocialChatPanel()}
      </div>
    );
  }

  const handleMainCanvasDismiss = () => {
    if (capturePanelOpen) return;
    setSelectedPeerMenu(null);
    setSelectedPeerProfile(null);
    setSelfAvatarMenuOpen(false);
    setSelfProfileOpen(false);
    setTopLandmarkExpanded(false);
    setCreateLandmarkOpen(false);
    setCameraPanelOpen(false);
    setSpacePanelOpen(false);
    setSocialPanelOpen(false);
    setChatPanelOpen(false);
    if (!landEditModeRef.current) setLandPanelOpen(false);
    setShortcutsOpen(false);
    setPublishModalOpen(false);
    setAvatarStudioOpen(false);
    setMobileLobbyOpen(false);
    setDismissPanelsNonce((n) => n + 1);
  };

  const acceptFriendRequest = (peer: { userId: string; displayName: string }) => {
    setPendingFriendIds((prev) => prev.filter((id) => id !== peer.userId));
    setFriendPeerIds((prev) => {
      if (prev.includes(peer.userId)) return prev;
      const next = [...prev, peer.userId];
      try {
        window.localStorage.setItem("world_friends_v1", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setAcceptedFriends((prev) => {
      if (prev.some((f) => f.userId === peer.userId)) return prev;
      const next = [...prev, { userId: peer.userId, displayName: peer.displayName }];
      try {
        window.localStorage.setItem("world_accepted_friends_v1", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setInteractionNotice(`✅「${peer.displayName}」已同意你的好友申请，已出现在好友列表`);
  };

  const handleFriendAction = (peer: { userId: string; displayName: string }) => {
    if (friendPeerIds.includes(peer.userId)) {
      setFriendPeerIds((prev) => {
        const next = prev.filter((id) => id !== peer.userId);
        try {
          window.localStorage.setItem("world_friends_v1", JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setAcceptedFriends((prev) => {
        const next = prev.filter((f) => f.userId !== peer.userId);
        try {
          window.localStorage.setItem("world_accepted_friends_v1", JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setInteractionNotice(`已取消与「${peer.displayName}」的好友关系`);
      return;
    }

    if (pendingFriendIds.includes(peer.userId)) {
      setInteractionNotice(`⏳ 已向「${peer.displayName}」发送好友申请，正在等待对方同意`);
      return;
    }

    setPendingFriendIds((prev) => [...prev, peer.userId]);
    setInteractionNotice(`📨 已向「${peer.displayName}」发送好友申请，需对方同意后才会出现在好友列表`);
  };

  return (
    <div
      className={isMobileLayout ? "viewer-runtime-container viewer-mobile-layout" : "viewer-runtime-container"}
      ref={canvasContainerRef}
      onPointerDownCapture={(e) => {
        if ((e.target as HTMLElement)?.tagName === "CANVAS") {
          if (e.button === 0 && e.shiftKey && !e.altKey && !landEditMode) {
            marqueeRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              curX: e.clientX,
              curY: e.clientY,
              additive: Boolean(e.ctrlKey || e.metaKey),
            };
            setMarqueeBox({
              startX: e.clientX,
              startY: e.clientY,
              curX: e.clientX,
              curY: e.clientY,
            });
            canvasTapStartRef.current = null;
            return;
          }
          canvasTapStartRef.current = { x: e.clientX, y: e.clientY };
          if (landEditMode && landPanelOpen) {
            setLandCanvasTouching(true);
          }
        } else {
          canvasTapStartRef.current = null;
        }
      }}
      onPointerUpCapture={(e) => {
        const start = canvasTapStartRef.current;
        canvasTapStartRef.current = null;
        if (!start || (e.target as HTMLElement)?.tagName !== "CANVAS") return;
        const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (dist < 8) {
          window.setTimeout(() => {
            if (performance.now() - last3DObjectClickRef.current > 100) {
              handleMainCanvasDismiss();
            }
          }, 20);
        }
      }}
      onContextMenu={(e) => {
        if (isMobileLayout) return;
        if ((e.target as HTMLElement)?.tagName !== "CANVAS") return;
        e.preventDefault();
        // Do not overwrite a self/attachment/other-avatar pie menu opened by R3F on the same event.
        if ((e.nativeEvent as MouseEvent & { __inrealmPieHandled?: boolean }).__inrealmPieHandled) return;
        const selectedObj = selectedObjectId
          ? placedObjects.find((o) => o.instanceId === selectedObjectId)
          : null;
        showroomStore.openPieMenu({
          x: e.clientX,
          y: e.clientY,
          targetType: selectedObj ? "object" : "terrain",
          isSitting: avatarGesture === "sit",
          targetId: selectedObj?.instanceId,
          targetName: selectedObj?.name ?? title,
          worldPoint: {
            x: avatarPosRef.current.x,
            y: avatarPosRef.current.y,
            z: avatarPosRef.current.z,
          },
        });
      }}
      onDragOver={(e) => {
        if (!isInventoryDragTypes(e.dataTransfer.types)) return;
        if (isWindowDropTarget(e.target)) {
          setDropPreview(null);
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        const pos = resolveDropWorldPosition(e.clientX, e.clientY);
        setDropPreview(pos ? { clientX: e.clientX, clientY: e.clientY, ...pos } : null);
      }}
      onDrop={(e) => {
        setDropPreview(null);
        if (isWindowDropTarget(e.target)) return;
        const payload = decodeInventoryDrop(e.dataTransfer);
        if (!payload) return;
        e.preventDefault();
        const dropPos = resolveDropWorldPosition(e.clientX, e.clientY);
        if (payload.kind === "favorite-object") {
          const found =
            payload.object ??
            favorites.find((f) => f.id === payload.favoriteId && f.category === "object");
          if (found && found.category === "object" && handleRezObject(found, dropPos)) {
            setInteractionNotice(`已拖入放置物品：${found.name}${dropPos ? ` (${dropPos.x}, ${dropPos.z})` : ""}`);
          }
          return;
        }
        if (handleRezUnifiedDecor(payload.item, dropPos)) {
          setInteractionNotice(`已拖入放置云端物品：${payload.item.name}${dropPos ? ` (${dropPos.x}, ${dropPos.z})` : ""}`);
        }
      }}
    >
      {autoExited ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: "var(--z-toast)" as unknown as number,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            background: "radial-gradient(circle at top, #1e293b, #020617)",
            color: "#f8fafc",
            textAlign: "center",
            padding: 24,
          }}
        >
          <div style={{ fontSize: 42 }}>⏱️</div>
          <h2 style={{ margin: 0, fontSize: 20 }}>定时时间已到，已自动退出空间</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            所有环境声效与 3D 渲染已暂停，随时可以重新进入。
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setAutoExited(false);
              setAutoExitRemainingSec(null);
            }}
          >
            重新进入空间
          </button>
        </div>
      ) : (
        <>
      <ViewerErrorBoundary
        key={canvasResetKey}
        onError={(error) => {
          setWebglError(error.message || "3D renderer initialization failed.");
          setLifecycle("failed");
        }}
      >
        <Suspense fallback={<div className="viewer-fallback">{t("Initializing 3D scene…")}</div>}>
          <Canvas
            key={canvasResetKey}
            onPointerMissed={handleMainCanvasDismiss}
            frameloop={pureChatMode ? "never" : "always"}
            style={{
              filter: getCaptureFilterCss(activeCaptureFilterId),
              visibility: pureChatMode ? "hidden" : "visible",
              pointerEvents: pureChatMode ? "none" : "auto",
            }}
            shadows={isMobileTouch ? false : quality.shadows}
            dpr={isMobileTouch ? [1, 1.25] : quality.dpr}
            gl={{
              antialias: !isMobileTouch,
              preserveDrawingBuffer: !isMobileTouch,
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.12,
              powerPreference: "default",
            }}
            camera={{
              position: [resolvedSpawnPoint.x, resolvedSpawnPoint.y + 2.4, resolvedSpawnPoint.z + 4.4],
              fov: SL_CAMERA_FOV,
              near: 0.1,
              far: 6000,
            }}
            onCreated={({ gl, scene, camera, invalidate }) => {
              sceneRef.current = scene;
              cameraRef.current = camera;
              rendererRef.current = gl;
              canvasEventsAbortRef.current?.abort();
              const eventController = new AbortController();
              canvasEventsAbortRef.current = eventController;
              const eventOptions = { signal: eventController.signal };
              const canvas = gl.domElement;
              let webglRecoveryTimer: number | null = null;
              eventController.signal.addEventListener("abort", () => {
                if (webglRecoveryTimer !== null) {
                  window.clearTimeout(webglRecoveryTimer);
                  webglRecoveryTimer = null;
                }
              }, { once: true });
              if (onCaptureWorldScreenshot) {
                window.setTimeout(() => {
                  try {
                    const shot = canvas.toDataURL("image/jpeg", 0.84);
                    if (shot && shot.startsWith("data:image/")) {
                      onCaptureWorldScreenshot(worldId, shot);
                    }
                  } catch {
                    // Ignore tainted canvas errors
                  }
                }, 1800);
              }
              let groundPressTimer: number | null = null;
              let groundPressStart: { x: number; y: number } | null = null;
              const cancelGroundPress = () => {
                if (groundPressTimer !== null) {
                  window.clearTimeout(groundPressTimer);
                  groundPressTimer = null;
                }
                groundPressStart = null;
              };
              eventController.signal.addEventListener("abort", cancelGroundPress, { once: true });
              canvas.addEventListener("pointerdown", (e) => {
                closeAllPopups({ keepCapture: true, keepEnv: true });
                cancelGroundPress();
                if (e.button !== 0 || !e.isPrimary) return;
                if (landEditModeRef.current || pureChatModeRef.current || capturePanelOpenRef.current) return;
                const rect = canvas.getBoundingClientRect();
                if (e.clientY >= rect.top + rect.height * 0.5) {
                  const pressedAt = performance.now();
                  groundPressStart = { x: e.clientX, y: e.clientY };
                  groundPressTimer = window.setTimeout(() => {
                    groundPressTimer = null;
                    groundPressStart = null;
                    if (performance.now() - last3DObjectClickRef.current < 550) return;
                    if (landEditModeRef.current || pureChatModeRef.current || capturePanelOpenRef.current) return;
                    setEnvPanelOpen(false);
                    setLandPanelOpen(true);
                    setLandEditMode(true);
                    setInteractionNotice("⛰️ 已进入土地编辑菜单");
                  }, 750);
                  void pressedAt;
                }
              }, eventOptions);
              window.addEventListener("pointermove", (e) => {
                if (!groundPressStart) return;
                if (Math.hypot(e.clientX - groundPressStart.x, e.clientY - groundPressStart.y) > 10) {
                  cancelGroundPress();
                }
              }, eventOptions);
              window.addEventListener("pointerup", cancelGroundPress, eventOptions);
              window.addEventListener("pointercancel", cancelGroundPress, eventOptions);
              canvas.addEventListener(
                "webglcontextlost",
                (event) => {
                  event.preventDefault();
                  if (webglAutoRecoverRef.current < 1) {
                    webglAutoRecoverRef.current += 1;
                    handleQualityChange("low");
                    setInteractionNotice("⚠️ 检测到显存重置，正在自动切换省电模式恢复 3D 场景…");
                    if (webglRecoveryTimer !== null) window.clearTimeout(webglRecoveryTimer);
                    // Give the browser time to restore this context in place.
                    // Remounting immediately can interrupt the browser's restore
                    // event and discard Three.js resources before it can recover.
                    webglRecoveryTimer = window.setTimeout(() => {
                      webglRecoveryTimer = null;
                      if (!eventController.signal.aborted) {
                        setWebglError("WebGL context could not be restored. Retry in low-power mode or continue in chat.");
                        setLifecycle("failed");
                      }
                    }, 8000);
                    return;
                  }
                  setWebglError("WebGL context was lost.");
                  setLifecycle("failed");
                },
                eventOptions,
              );
              canvas.addEventListener(
                "webglcontextrestored",
                () => {
                  if (webglRecoveryTimer !== null) {
                    window.clearTimeout(webglRecoveryTimer);
                    webglRecoveryTimer = null;
                  }
                  // Three.js rebuilds its internal WebGL state on this event, but
                  // scene resources are re-uploaded lazily during subsequent renders.
                  // Request frames first; do not announce the viewer as ready merely
                  // because the browser dispatched the restoration event.
                  setWebglError(null);
                  setLifecycle("initializing");
                  setInteractionNotice("♻️ 图形上下文已恢复，正在重新提交场景资源…");
                  invalidate();
                  scheduleWebGLRestoreVerification({
                    signal: eventController.signal,
                    requestFrame: window.requestAnimationFrame.bind(window),
                    cancelFrame: window.cancelAnimationFrame.bind(window),
                    isContextLost: () => gl.getContext().isContextLost(),
                    onUnavailable: () => {
                      setWebglError("WebGL context was restored but became unavailable again.");
                      setLifecycle("failed");
                    },
                    onReady: () => {
                      setLifecycle("ready");
                      setInteractionNotice("✅ 3D 渲染已恢复");
                    },
                  });
                },
                eventOptions,
              );
            }}
          >
            <color attach="background" args={[chromaBgHex ?? (spaceTier === "chatroom" ? "#000000" : atmosphere.fogColor)]} />
            <color attach="background" args={[chromaBgHex ?? (isAlpineValley ? "#9ec5e6" : skyboxVariant === "skybox-aurora" ? "#101b2e" : skyboxVariant ? "#b9c8d8" : isUltraWaterScene ? "#8ec5e8" : atmosphere.horizon)]} />
            {quality.fog && !chromaBgHex && spaceTier !== "chatroom" && !isUltraWaterScene && !isAlpineValley && !skyboxVariant && <fog attach="fog" args={[atmosphere.fogColor, envSettings.weather === "fog" ? 5 : 26, envSettings.weather === "fog" ? (spaceTier === "sandbox" ? 110 : spaceTier === "anna" ? 72 : 36) : (spaceTier === "sandbox" ? 680 : spaceTier === "anna" ? 420 : 135)]} />}
            {isAlpineValley && !chromaBgHex && <fogExp2 attach="fog" args={["#9ec5e6", 0.0013]} />}

            {!chromaBgHex && spaceTier !== "chatroom" && !isStandaloneWorld && (
              <SkyAtmosphere
                atmosphere={atmosphere}
                reducedMotion={reducedMotion}
                onLongPressSky={() => {
                  if (pureChatMode || capturePanelOpen) return;
                  setLandPanelOpen(false);
                  setLandEditMode(false);
                  setEnvPanelOpen(true);
                  setInteractionNotice("🌤️ 已打开环境编辑菜单");
                }}
              />
            )}

            <ShowcaseEnhancerBridge
              envEnabled={showcaseEnvEnabled}
              envPreset={showcaseEnvPreset}
              scaleRefVisible={showcaseScaleRef}
              forestEnabled={showcaseForestMode}
              exhibitModelUrl={exhibitModelUrl}
              exhibitCategory={exhibitCategory}
              exhibitSceneJsonUrl={exhibitSceneJsonUrl}
              onHudGroupsChange={setShowcaseHudGroups}
              onRegisterHudSelect={(fn) => {
                showcaseHudSelectRef.current = fn;
              }}
            />

            <hemisphereLight
              args={[
                isForestGlade ? "#b8d8ff" : atmosphere.horizon,
                isForestGlade ? "#2e3c2d" : "#243b4d",
                isForestGlade ? atmosphere.ambientIntensity * 0.92 : atmosphere.ambientIntensity,
              ]}
            />
            <directionalLight
              position={[
                atmosphere.moonDir.x * 38,
                atmosphere.moonDir.y * 38,
                atmosphere.moonDir.z * 38,
              ]}
              color="#cfe2ff"
              intensity={spaceTier === "chatroom" ? 0 : atmosphere.moonLightIntensity}
            />
            <directionalLight
              position={sunPosition}
              color={isForestGlade ? "#fff1d0" : atmosphere.sunColor}
              intensity={spaceTier === "chatroom" ? 0 : (isForestGlade ? atmosphere.sunIntensity * 1.15 : atmosphere.sunIntensity)}
              castShadow={quality.shadows}
              shadow-mapSize-width={isForestGlade && quality.shadows ? Math.max(quality.shadowMapSize, 2048) : quality.shadowMapSize}
              shadow-mapSize-height={isForestGlade && quality.shadows ? Math.max(quality.shadowMapSize, 2048) : quality.shadowMapSize}
              shadow-camera-near={1}
              shadow-camera-far={isForestGlade ? 150 : 95}
              shadow-camera-left={isForestGlade ? -44 : -28}
              shadow-camera-right={isForestGlade ? 44 : 28}
              shadow-camera-top={isForestGlade ? 44 : 28}
              shadow-camera-bottom={isForestGlade ? -44 : -28}
              shadow-bias={isForestGlade ? -0.00025 : -0.0004}
              shadow-normalBias={isForestGlade ? 0.035 : 0.0}
              shadow-radius={isForestGlade ? 2.5 : 1}
            />

            <Environment resolution={quality.preset === "low" ? 64 : quality.preset === "medium" ? 128 : 256}>
              <Lightformer
                form="ring"
                intensity={2.2}
                color={atmosphere.sunColor}
                position={sunPosition}
                scale={12}
              />
              <Lightformer
                form="rect"
                intensity={1.4}
                color={atmosphere.horizon}
                position={[0, 14, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[40, 40, 1]}
              />
              <Lightformer
                form="rect"
                intensity={0.75}
                color={atmosphere.zenith}
                position={[-20, 8, 20]}
                rotation={[0, Math.PI / 4, 0]}
                scale={[24, 12, 1]}
              />
            </Environment>

            {/* Second Life-Style 8-Layer Elevation Textured & Sculptable Land + 4m Parcels */}
            <group visible={!chromaBgHex && spaceTier !== "chatroom"}>
            {!isStandaloneWorld && (
            <>
            <TerrainSurface
              heightsRef={heightsRef}
              baseHeightsRef={baseHeightsRef}
              terrainRevision={terrainRevision}
              terrainSize={activeTerrainSize}
              waterLevelY={activeWaterLevelY}
              layers={terrainLayers}
              elevationRanges={elevationRanges}
              sunDir={atmosphere.sunDir}
              sunColor={atmosphere.sunColor}
              skyColor={atmosphere.horizon}
              fogColor={atmosphere.fogColor}
              rainWetness={envSettings.weather === "heavy-rain" ? 1.0 : envSettings.weather === "light-rain" ? 0.65 : 0}
              rainGroundReflectivity={envSettings.rainGroundReflectivity ?? 0.85}
              forestGladeDetail={isForestGlade}
              editMode={landEditMode && canEditLand}
              tool={terraformTool}
              brushRadius={brushRadius}
              brushStrength={brushStrength}
              parcels={parcels}
              selectedParcelId={selectedParcelId}
              showParcels={showParcels}
              landSelectMode={landSelectMode}
              onSelectLandArea={handleSelectLandArea}
              onSculptStart={() => {
                pushHistoryEntry({
                  domain: "terrain",
                  label: `地形雕刻 (${terraformTool})`,
                  timestamp: Date.now(),
                  snapshot: new Float32Array(heightsRef.current),
                });
                setIsSculpting(true);
              }}
              onSculptEnd={() => {
                setIsSculpting(false);
                // Re-sync coastal water heightmap texture after sculpting land
                setTerrainRevision((r) => r + 1);
              }}
              onSelectParcel={setSelectedParcelId}
              onClickTerrainPoint={
                primPlaceShape && showroomPerms.allowCreateObjects
                  ? (pt) => handleCreateSlPrim(primPlaceShape, pt)
                  : undefined
              }
              onLongPressTerrain={() => {
                if (pureChatMode || capturePanelOpen) return;
                setEnvPanelOpen(false);
                setLandPanelOpen(true);
                setLandEditMode(true);
                setInteractionNotice("⛰️ 已进入土地编辑菜单");
              }}
            />

            {isForestGlade && (
              <ForestGladeLayer
                heightsRef={heightsRef}
                terrainRevision={terrainRevision}
                terrainSize={activeTerrainSize}
                seed={terrainSeed}
                sunDir={atmosphere.sunDir}
                sunColor="#fff1d0"
                skyColor={atmosphere.horizon}
                fogColor={atmosphere.fogColor}
                clearHalfMeters={FOREST_GLADE_CLEAR_HALF}
                enableShadows={quality.shadows}
              />
            )}

            {envSettings.waterMode === "off" && (
              <Grid
                infiniteGrid
                cellSize={1}
                sectionSize={5}
                fadeDistance={34}
                cellColor="#1f2c24"
                sectionColor="#354a3d"
              />
            )}

            {envSettings.waterMode !== "off" && multiWater.oceanEnabled && (
              <WaterSurface
                spec={{
                  ...WATER_MODE_PRESETS[envSettings.waterMode],
                  ...(manifest.water?.mode === envSettings.waterMode ? manifest.water : {}),
                  ...resolveInRealmWaterTint(
                    (manifest.water?.mode === envSettings.waterMode ? manifest.water?.deepColor : undefined) ??
                      WATER_MODE_PRESETS[envSettings.waterMode].deepColor ??
                      "#0c4b85",
                    (manifest.water?.mode === envSettings.waterMode ? manifest.water?.shallowColor : undefined) ??
                      WATER_MODE_PRESETS[envSettings.waterMode].shallowColor ??
                      "#1995ad",
                    envSettings.waterHue,
                    envSettings.waterSkySync,
                    atmosphere.horizon,
                  ),
                  enabled: true,
                  mode: envSettings.waterMode,
                  waveHeight: envSettings.waveHeight,
                  waveSpeed: envSettings.waveSpeed,
                  levelY: envSettings.waterLevelY,
                  opacity: envSettings.waterOpacity,
                  size: activeWaterSize,
                }}
                primitives={manifest.primitives}
                avatarPosRef={avatarPosRef}
                terrainHeightsRef={heightsRef}
                terrainResolution={TERRAIN_RESOLUTION}
                terrainSize={activeTerrainSize}
                terrainRevision={terrainRevision}
                coastalFoamIntensity={envSettings.coastalFoam * (foamScale / 1.25)}
                reflectivity={envSettings.waterReflectivity}
                skyColor={atmosphere.zenith}
                fogColor={atmosphere.fogColor}
                sunDir={atmosphere.sunDir}
                sunColor={atmosphere.sunColor}
                moonDir={atmosphere.moonDir}
                moonPhase={atmosphere.moonPhase}
                qualityPreset={qualityPreset}
                reducedMotion={reducedMotion}
              />
            )}

            {envSettings.waterMode !== "off" &&
              multiWater.lakes.map((lake) => (
                <LocalLakeSurface
                  key={lake.id}
                  lake={lake}
                  visible={spaceTier !== "room" && spaceTier !== "chatroom"}
                  skyColor={atmosphere.zenith}
                  sunDir={atmosphere.sunDir}
                  sunColor={atmosphere.sunColor}
                  reflectivity={envSettings.waterReflectivity}
                />
              ))}

            {envSettings.waterMode !== "off" &&
              multiWater.rivers.map((river) => (
                <RiverSplineSurface
                  key={river.id}
                  visible={spaceTier !== "room" && spaceTier !== "chatroom" && river.enabled}
                  surfaceY={river.surfaceY}
                  opacity={river.opacity * envSettings.waterOpacity}
                  reflectivity={envSettings.waterReflectivity}
                  sunDirection={[atmosphere.sunDir.x, atmosphere.sunDir.y, atmosphere.sunDir.z]}
                />
              ))}
            {extractedLakeSpecs.map((lake) => (
                <LocalLakeSurface
                  key={`extracted-${lake.id}`}
                  lake={{ ...lake, opacity: lake.opacity * envSettings.waterOpacity }}
                  visible={spaceTier !== "room" && spaceTier !== "chatroom"}
                  skyColor={atmosphere.zenith}
                  sunDir={atmosphere.sunDir}
                  sunColor={atmosphere.sunColor}
                  reflectivity={envSettings.waterReflectivity}
                />
              ))}

            {extractedRiverSpecs.map(({ stream, points, surfaceY }) => (
                <RiverSplineSurface
                  key={`extracted-${stream.id}`}
                  points={points}
                  surfaceY={surfaceY}
                  opacity={0.88 * envSettings.waterOpacity}
                  reflectivity={envSettings.waterReflectivity}
                  sunDirection={[atmosphere.sunDir.x, atmosphere.sunDir.y, atmosphere.sunDir.z]}
                  shallowColor={stream.shallowColor}
                  foamColor={stream.foamColor}
                  foamIntensity={stream.foamIntensity ?? 0.35}
                  visible={spaceTier !== "room" && spaceTier !== "chatroom"}
                />
              ))}

            {extractedWaterfallSpecs.map((waterfall) => (
                <WaterfallSurface
                  key={`extracted-${waterfall.id}`}
                  waterfall={waterfall}
                  opacity={0.9 * envSettings.waterOpacity}
                  visible={spaceTier !== "room" && spaceTier !== "chatroom"}
                />
              ))}


            <UnderwaterAndCausticsLayer
              waterLevelY={envSettings.waterLevelY}
              waterEnabled={envSettings.waterMode !== "off"}
              qualityPreset={qualityPreset}
              opticalPresetId={underwaterPreset}
              waveSpeedScale={Math.max(0.2, envSettings.waveSpeed)}
              onUnderwaterStateChange={setUnderwaterState}
              sampleWaterSurface={sampleExtractedWaterSurface}
            />

            <WaterM6InteractionLayer
              waterEnabled={envSettings.waterMode !== "off"}
              waterLevelY={envSettings.waterLevelY}
              waveHeight={envSettings.waveHeight}
              waveSpeed={envSettings.waveSpeed}
              qualityPreset={qualityPreset}
              visible={spaceTier !== "room" && spaceTier !== "chatroom"}
              avatarPosRef={avatarPosRef}
              sampleWaterSurface={sampleExtractedWaterSurface}
            />
            </>
            )}

            <WaterM7RainLayer
              weather={envSettings.weather}
              thunderEnabled={Boolean(envSettings.thunderEnabled)}
              lightningEnabled={Boolean(envSettings.lightningEnabled)}
              rainIntensity={envSettings.weather === "heavy-rain" ? 0.95 : envSettings.weather === "light-rain" ? 0.48 : 0}
              splashIntensity={envSettings.rainSplashIntensity ?? 1.0}
              waterLevelY={envSettings.waterLevelY}
              qualityPreset={qualityPreset}
              visible={spaceTier !== "room" && spaceTier !== "chatroom"}
              avatarPosRef={avatarPosRef}
              sampleGroundHeight={sampleGroundHeight}
              sampleWaterSurface={sampleExtractedWaterSurface}
            />

            <StudioPortraitLights settings={studioLighting} avatarPosRef={avatarPosRef} />

            <RemotePeersLayer
              enabled={multiplayerEnabled}
              roomName={`${worldId}:${spaceTier}`}
              selfDisplayName={isSignedIn ? (trustedSession?.displayName ?? "") : ""}
              spaceTier={spaceTier}
              chatroomPolicy={chatroomPolicy}
              avatarPosRef={avatarPosRef}
              sampleGroundHeight={sampleGroundHeight}
              onPeerCountChange={setRemotePeerCount}
              onPeersUpdate={setRemoteMapPeers}
              onPeerSelect={(peer) => {
                last3DObjectClickRef.current = performance.now();
                const matched = DIRECTORY_PEOPLE.find((p) => {
                  const key = p.name.toLowerCase();
                  const dn = peer.displayName.toLowerCase();
                  return dn.includes(key) || key.includes(dn.split(" ")[0] ?? "");
                });
                const bio = matched
                  ? `${matched.role} · 常驻于「${matched.locationName}」，欢迎一起探索与拍照打卡。`
                  : peer.displayName.includes("Mary") || peer.displayName.includes("玛丽")
                    ? "海岛探索爱好者 · 喜欢收集风景地标与换装打卡，随时欢迎来聊天！"
                    : "InRealm 空间旅人 · 喜欢在海边漫步、建筑与交朋友。";
                setSelectedPeerProfile(null);
                setSelectedPeerMenu({
                  userId: peer.userId,
                  displayName: peer.displayName,
                  accentColor: peer.accentColor,
                  position: peer.position,
                  bio,
                });
              }}
            />

            {/* Pure Standalone Ponlai Island World (replaces legacy ground, water, objects & NPCs) */}
            {isPonlaiScene && (
              <PonlaiIslandSceneLayer
                worldId={worldId}
                sampleGroundHeight={sampleGroundHeight}
                waterLevelY={PONLAI_WATER_LEVEL_Y}
                sunDir={[atmosphere.sunDir.x, atmosphere.sunDir.y, atmosphere.sunDir.z]}
                sunColor={atmosphere.sunColor}
                zenithColor={atmosphere.zenith}
                horizonColor={atmosphere.horizon}
                fogColor={atmosphere.fogColor}
                isNight={envSettings.mood === "moonlit" || envSettings.mood === "sl-midnight-indigo" || envSettings.sunElevation <= 4}
                reducedMotion={reducedMotion}
              />
            )}
            {isAlpineValley && <AlpineValleyLayer />}
            {isInRealmCloudScene && <InRealmCloudSceneLayer sceneId={worldId.slice("inrealm:".length)} />}

            {/* Authentic Ultra-Water FFT Ocean & Island inside the existing ViewerRuntime OS */}
            {isUltraWaterScene && (
              <UltraWaterSceneLayer
                worldId={worldId}
                sunElevation={envSettings.sunElevation}
                sunAzimuth={envSettings.sunAzimuth}
              />
            )}

            {skyboxVariant && (
              <InRealmSkyboxSceneLayer
                worldId={worldId}
                variant={skyboxVariant}
                reducedMotion={reducedMotion}
              />
            )}

            {!isStandaloneWorld && (
            <>
            <SpaceSceneLayer
              spaceTier={spaceTier}
              qualityPreset={qualityPreset}
              sampleGroundHeight={sampleGroundHeight}
              reducedMotion={reducedMotion}
              isNight={envSettings.mood === "moonlit" || envSettings.mood === "sl-midnight-indigo" || envSettings.sunElevation <= 4}
              chatroomLampOn={chatroomPolicy.lampOn}
              onLightNotice={(msg) => {
                last3DObjectClickRef.current = performance.now();
                setInteractionNotice(msg);
              }}
              onToggleChatroomLamp={() => {
                last3DObjectClickRef.current = performance.now();
                const nextLamp = !chatroomPolicy.lampOn;
                handleUpdateChatroomPolicy({ ...chatroomPolicy, lampOn: nextLamp });
                setInteractionNotice(nextLamp ? "💡 已打开书桌台灯" : "🌙 已关闭书桌台灯");
              }}
              onSitSeat={(seat) => {
                last3DObjectClickRef.current = performance.now();
                if (avatarGesture === "sit") {
                  setAvatarGesture("idle");
                  setInteractionNotice("🧍 已站起身");
                  return;
                }
                setTeleportRequest({ x: seat.x, z: seat.z, yaw: seat.yaw, nonce: Date.now() });
                setAvatarGesture("sit");
                setInteractionNotice(`🪑 已坐在「${seat.label}」上（移动或再次点击即可站起）`);
              }}
            />

            <group name="WorldRoot" userData={{ walkable: true }}>
              {manifest.modelAssetUrl && (
                <GltfModel
                  key={`${manifest.modelAssetUrl}-${assetRetryKey}`}
                  url={manifest.modelAssetUrl}
                  worldId={worldId}
                  walkable
                  onStateChange={handleAssetState}
                />
              )}
              {spaceTier !== "room" && spaceTier !== "chatroom" && manifest.primitives.map((spec) => (
                <SceneObject
                  key={spec.id}
                  spec={spec}
                  isHighlighted={proximityTarget?.id === spec.id}
                  onSelect={handleObjectInteraction}
                />
              ))}
            </group>

            {/* Interactive In-World Mirror (VRChat Mirror Dwellers centerpiece) */}
            <InteractiveMirror
              mode={mirrorMode}
              position={[
                spaceTier === "private-land" ? 18 : 0,
                Math.max(
                  0.1,
                  sampleGroundHeight(
                    spaceTier === "private-land" ? 18 : 0,
                    spaceTier === "private-land" ? -15.6 : 4.1,
                  ),
                ),
                spaceTier === "private-land" ? -15.6 : 4.1,
              ]}
              rotationY={0}
              onToggleMode={() => {
                last3DObjectClickRef.current = performance.now();
                setMirrorMode((m) => (m === "high" ? "low" : m === "low" ? "off" : "high"));
                setInteractionNotice("已切换互动落地镜画质 (高 / 低 / 关)");
              }}
            />
            </>
            )}

            {/* User-Placed 3D Objects from Favorites -> 物体 (Mobile Top-Down + Long-Press Lift + PC SL Edit) */}
            <PlacedObjectsLayer
              key={`placed-layer-${textureRefreshNonce}`}
              objects={placedObjects.filter((o) => !derenderedObjectIds.includes(o.instanceId))}
              maxPlacementRadius={Math.max(45, activeTerrainSize * 0.5 - 1)}
              selectedObjectId={selectedObjectId}
              multiSelectedIds={multiSelectedIds}
              selectedLinkpartName={selectedLinkpartName}
              interactionMode={objectEditMode}
              slGizmoMode={slGizmoMode}
              slGizmoSpace={slGizmoSpace}
              slGridSnap={slGridSnap}
              topDownBuildActive={topDownBuildActive}
              sampleGroundHeight={sampleGroundHeight}
              onDiscoveredGlbSubMeshes={handleDiscoveredGlbSubMeshes}
              onSelectObject={(id, linkpartName, additiveKey) => {
                last3DObjectClickRef.current = performance.now();
                if (!id) {
                  setSelectedObjectId(null);
                  setMultiSelectedIds([]);
                  setSelectedLinkpartName(null);
                  return;
                }
                if (additiveKey) {
                  const base = multiSelectedIds.length > 0 ? multiSelectedIds : selectedObjectId ? [selectedObjectId] : [];
                  const exists = base.includes(id);
                  const next = exists ? base.filter((x) => x !== id) : [...base, id];
                  setMultiSelectedIds(next);
                  if (exists) {
                    setSelectedObjectId(selectedObjectId === id ? (next[next.length - 1] ?? null) : selectedObjectId);
                  } else {
                    setSelectedObjectId(id);
                  }
                  setInteractionNotice(next.length > 0 ? `已增量多选 ${next.length} 个物件` : "已取消选中物件");
                } else {
                  setSelectedObjectId(id);
                  setMultiSelectedIds([id]);
                }
                setSelectedLinkpartName(linkpartName ?? null);
              }}
              onGizmoDuplicateStart={handleGizmoDragDuplicate}
              onGizmoDraggingChange={(dragging) => {
                last3DObjectClickRef.current = performance.now();
                if (dragging) {
                  pushHistoryEntry({
                    domain: "object",
                    label: "物体变换 (Gizmo)",
                    timestamp: Date.now(),
                    snapshot: placedObjects,
                  });
                }
                setIsGizmoDragging(dragging);
              }}
              onScriptGreeterClick={(item) =>
                setInteractionNotice(`💬 ${item.name} 脚本问候：欢迎来到 WORLD！`)
              }
              onObjectClick={(item) => {
                switch (item.clickAction ?? "touch") {
                  case "ignore":
                    return;
                  case "touch": {
                    const runningLslScripts = lslHostRef.current?.getScriptsForObject(item.instanceId) ?? [];
                    if (runningLslScripts.length > 0) {
                      const avatarPosition = avatarPosRef.current;
                      lslHostRef.current?.dispatchTouch(
                        item.instanceId,
                        sessionUserId ?? "local-user",
                        trustedSession?.displayName ?? "Visitor",
                        [avatarPosition.x, avatarPosition.y, avatarPosition.z],
                      );
                      setInteractionNotice(`已触发 ${item.name} 的 ${runningLslScripts.length} 个 LSL 脚本`);
                    } else if (item.scriptId === "greeter") {
                      setInteractionNotice(`💬 ${item.name} 脚本问候：欢迎来到 WORLD！`);
                    } else {
                      setInteractionNotice(`已触碰物件：${item.name}`);
                    }
                    return;
                  }
                  case "sit":
                    setInteractionNotice(`坐下目标：${item.name}。当前 Avatar 坐姿/座位锚点尚未接入。`);
                    return;
                  case "buy":
                    setInteractionNotice(item.forSale
                      ? `物件「${item.name}」标价 L${item.salePrice ?? 0}；交易结算尚未接入。`
                      : `物件「${item.name}」当前未设置出售。`);
                    return;
                  case "pay":
                    setInteractionNotice(`支付目标：${item.name}。付款服务尚未接入，未执行扣款。`);
                    return;
                  case "open":
                    setSelectedObjectId(item.instanceId);
                    setBuildFloaterOpen(true);
                    setInventoryRequest((value) => value + 1);
                    setInteractionNotice(`已打开物件内容：${item.name}`);
                    return;
                  case "zoom":
                    setSelectedObjectId(item.instanceId);
                    setAltZoomTarget({ x: item.x, y: item.y, z: item.z });
                    setSlCameraMode("alt-zoom");
                    return;
                }
              }}
              onToggleTopDownBuild={(id) => {
                if (topDownBuildActive && selectedObjectId === id) {
                  setTopDownBuildActive(false);
                  setIsLiftingObject(false);
                  setInteractionNotice("已退出顶视图，返回跟随视角");
                } else {
                  setSelectedObjectId(id);
                  setTopDownBuildActive(true);
                  setInteractionNotice("已进入 90° 顶视图建造：直接拖拽平移 · 长按 0.3 秒上下升降（镜头自动微倾）");
                }
              }}
              onUpdateObject={(id, patch) => {
                const canModifyObjects = showroomStore.getState().permissions.allowModifyObjects;
                const target = placedObjectsRef.current.find((obj) => obj.instanceId === id);
                const transformKeys = new Set(["x", "y", "z", "elevationOffset", "rotationX", "rotationY", "rotationZ", "scale", "scaleX", "scaleY", "scaleZ"]);
                const isTransformOnlyPatch = Object.keys(patch).length > 0 && Object.keys(patch).every((key) => transformKeys.has(key));
                if (!canModifyObjects && !(isTransformOnlyPatch && target?.anyoneMove && !target.locked)) {
                  setInteractionNotice("🔒 当前账户不可修改此物体；只有开放「任何人可移动」的物体允许访客移动");
                  return;
                }
                const safePatch = { ...patch };
                for (const key of ["scale", "scaleX", "scaleY", "scaleZ"] as const) {
                  const value = safePatch[key];
                  if (typeof value === "number") {
                    safePatch[key] = Math.max(0.01, Math.min(256, value));
                  }
                }
                setPlacedObjects((prev) =>
                  prev.map((obj) => (obj.instanceId === id ? { ...obj, ...safePatch } : obj)),
                );
              }}
              onLiftModeChange={(lifting, elev) => {
                setIsLiftingObject(lifting);
                if (lifting && typeof elev === "number") {
                  setInteractionNotice(`升降模式（镜头微倾 52°）· 离地高度 ${elev.toFixed(2)} m`);
                }
              }}
            />

            </group>


            {/* Unified Second Life 5-Mode Camera & Avatar Controller */}
            <SlCameraController
              cameraMode={slCameraMode}
              followPreset={followPreset}
              altZoomTarget={altZoomTarget}
              scriptedShot={scriptedShot}
              flycamSpeed={flycamSpeed}
              flycamSmoothing={flycamSmoothing}
              isSculpting={isSculpting || landEditMode || topDownBuildActive || isLiftingObject || isGizmoDragging}
              captureActive={capturePanelOpen}
              spawnPoint={resolvedSpawnPoint}
              teleportRequest={teleportRequest}
              mobileInputRef={mobileInputRef}
              liveFaceStateRef={liveFaceStateRef}
              personalSpaceBubble={safetyShield.personalSpaceBubble}
              chatFaceFocusTarget={activeChatPartner}
              appearanceEditFocus={appearanceEditFocus}
              topDownBuildFocus={(() => {
                if (!topDownBuildActive || !selectedObjectId) return null;
                const obj = placedObjects.find((o) => o.instanceId === selectedObjectId);
                if (!obj) return null;
                return { x: obj.x, y: obj.y, z: obj.z, tilted: isLiftingObject };
              })()}
              bounds={{
                minX: Math.min(manifest.bounds?.minX ?? -46, -(activeTerrainSize * 0.5 - 2)),
                maxX: Math.max(manifest.bounds?.maxX ?? 46, activeTerrainSize * 0.5 - 2),
                minZ: Math.min(manifest.bounds?.minZ ?? -46, -(activeTerrainSize * 0.5 - 2)),
                maxZ: Math.max(manifest.bounds?.maxZ ?? 46, activeTerrainSize * 0.5 - 2),
                floorY: manifest.bounds?.floorY ?? 1.7,
              }}
              primitives={manifest.primitives}
              waterLevelY={activeWaterLevelY}
              dynamicColliders={placedObjects.filter((o) => o.walkable === false).map((o): DynamicCollider => ({
                id: o.instanceId,
                shape: o.objectKind === "cafe-table" || o.objectKind === "sakura-tree" ? "cylinder" : "obb",
                x: o.x,
                z: o.z,
                halfX: (o.objectKind === "beach-sofa" ? 0.85 : 0.65) * (o.scale ?? 1),
                halfZ: (o.objectKind === "beach-sofa" ? 0.48 : 0.65) * (o.scale ?? 1),
                rotationY: o.rotationY ?? 0,
              }))}
              avatarPosRef={avatarPosRef}
              sampleGroundHeight={sampleGroundHeight}
              vrmUrl={vrmUrl}
              useSlBuiltinAvatar={true}
              ruthMaxVariant={ruthMaxVariant}
              outfitTheme={outfitTheme}
              baseOutfitEquipped={baseOutfitEquipped}
              accessories={accessories}
              equippedMakehumanIds={equippedMakehumanIds}
              hiddenVrmMeshIds={hiddenVrmMeshIds}
              manualGesture={avatarGesture}
              onStandUp={() => setAvatarGesture("idle")}
              enclosedBounds={
                spaceTier === "chatroom"
                  ? { minX: -4.55, maxX: 4.55, minY: 0.45, maxY: 3.45, minZ: -2.55, maxZ: 5.55 }
                  : null
              }
              expression={avatarExpression}
              avatarStyle={avatarStyle}
              reducedMotion={reducedMotion}
              avatarDisplayName={trustedSession?.displayName ?? "你 (Me)"}
              bodyShape={avatarBodyShape}
              panoramaZoomRequest={panoramaZoomRequest}
                onSelfAvatarClick={() => {
                last3DObjectClickRef.current = performance.now();
                setSelectedPeerMenu(null);
                setSelectedPeerProfile(null);
                setSelfMenuMode("main");
                setSelfAvatarMenuOpen(true);
              }}
              overheadChatText={liveSubtitle ? liveSubtitle.replace(/^(?:💬\s*)?我：/, "") : null}
              onChangeCameraMode={(next) => {
                setSlCameraMode(next);
                setInteractionNotice(`视角切换: ${getSlCameraModeLabel(next, followPreset)}`);
              }}
              onChangeFollowPreset={(preset) => setFollowPreset(preset)}
              onAltZoomPick={(pt) => {
                setAltZoomTarget(pt);
                setInteractionNotice(
                  `Alt-Zoom 锁定焦点 (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}, ${pt.z.toFixed(1)}) · 按 Esc 复位`,
                );
              }}
              onProximityChange={setProximityTarget}
              onInteract={handleObjectInteraction}
              onMetaLoaded={setVrmMeta}
              onNativeWearablesDetected={handleNativeWearablesDetected}
              onVrmStateChange={handleVrmState}
            />

            {showHud && (
              <MetricsMonitor
                onMetrics={(m, avgFrameMs) => {
                  setMetrics(m);
                  baselineTrackerRef.current.recordFrameMs(avgFrameMs);
                  const snap = baselineTrackerRef.current.snapshot(
                    m,
                    isMobileLayout ? "mobile" : "desktop",
                  );
                  setPerfBaseline(snap);
                  if (autoQualityAdapt && snap.grade === "critical") {
                    criticalQualityStreakRef.current += 1;
                    if (criticalQualityStreakRef.current >= 3 && qualityPreset !== "low") {
                      const nextPreset: QualityPreset = qualityPreset === "high" ? "medium" : "low";
                      criticalQualityStreakRef.current = 0;
                      handleQualityChange(nextPreset);
                      setInteractionNotice(
                        `⚡ 检测到帧率过低 (${snap.avgFps} FPS)，已自动降档至「${nextPreset === "medium" ? "均衡" : "省电"}」画质`,
                      );
                    }
                  } else {
                    criticalQualityStreakRef.current = 0;
                  }
                }}
              />
            )}
            <WorldFilterPostProcess
              filter={inRealmActive ? (envSettings.worldFilter ?? "none") : "none"}
              worldStrength={envSettings.worldFilterStrength ?? 1.0}
              customParams={
                livePreviewWorldParams ??
                customFilterPresets.find((cf) => cf.id === activeCustomWorldFilterId && cf.kind === "world-shader")?.worldParams ??
                null
              }
            />
          </Canvas>
          {exhibitModelUrl && (
            <div
              role="toolbar"
              aria-label="Showcase Controls"
              style={{
                position: "fixed",
                bottom: 18,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: "var(--z-toast)" as unknown as number,
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
                padding: "8px 12px",
                borderRadius: 10,
                background: "rgba(9, 9, 11, 0.9)",
                border: "1px solid #27272a",
                backdropFilter: "blur(10px)",
                color: "#f4f4f5",
              }}
            >
              {SHOWCASE_ENV_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setShowcaseEnvEnabled(true);
                    setShowcaseEnvPreset(preset.id);
                  }}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: showcaseEnvEnabled && showcaseEnvPreset === preset.id ? "#ffffff" : "#18181b",
                    color: showcaseEnvEnabled && showcaseEnvPreset === preset.id ? "#09090b" : "#d4d4d8",
                    border: "1px solid #27272a",
                  }}
                >
                  {preset.labelZh}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowcaseScaleRef((v) => !v)}
                style={{
                  padding: "5px 9px",
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: showcaseScaleRef ? "#ffffff" : "#18181b",
                  color: showcaseScaleRef ? "#09090b" : "#d4d4d8",
                  border: "1px solid #3f3f46",
                }}
              >
                1.8m 比例尺
              </button>
              {exhibitCategory === "foliage" && (
                <button
                  type="button"
                  onClick={() => setShowcaseForestMode((v) => !v)}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: showcaseForestMode ? "#ffffff" : "#18181b",
                    color: showcaseForestMode ? "#09090b" : "#d4d4d8",
                    border: "1px solid #3f3f46",
                  }}
                >
                  {showcaseForestMode ? "单棵查看" : "一键成林"}
                </button>
              )}
              {showcaseHudGroups.map((grp, gIdx) => (
                <div key={`${grp.title}-${gIdx}`} style={{ display: "inline-flex", gap: 4, alignItems: "center", marginLeft: 4 }}>
                  <span style={{ fontSize: 11, color: "#a1a1aa" }}>{grp.title}:</span>
                  {grp.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => showcaseHudSelectRef.current?.(gIdx, v.id)}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 5,
                        fontSize: 11,
                        cursor: "pointer",
                        background: grp.activeId === v.id ? "#ffffff" : "#18181b",
                        color: grp.activeId === v.id ? "#09090b" : "#d4d4d8",
                        border: "1px solid #27272a",
                      }}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Suspense>
      </ViewerErrorBoundary>
      {marqueeBox && Math.hypot(marqueeBox.curX - marqueeBox.startX, marqueeBox.curY - marqueeBox.startY) >= 4 && (
        <div
          style={{
            position: "fixed",
            left: Math.min(marqueeBox.startX, marqueeBox.curX),
            top: Math.min(marqueeBox.startY, marqueeBox.curY),
            width: Math.abs(marqueeBox.curX - marqueeBox.startX),
            height: Math.abs(marqueeBox.curY - marqueeBox.startY),
            border: "1.5px dashed #38bdf8",
            background: "rgba(56, 189, 248, 0.16)",
            boxShadow: "0 0 0 1px rgba(15, 23, 42, 0.45)",
            pointerEvents: "none",
            zIndex: "var(--z-toast)" as unknown as number,
          }}
        />
      )}

      {!pureChatMode && underwaterState && underwaterState.submersionFactor > 0.02 && (
        <div
          aria-label={t("Underwater optical absorption overlay")}
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            zIndex: "var(--z-canvas)" as unknown as number,
            background: UNDERWATER_OPTICAL_PRESETS[underwaterPreset].scatterColorHex,
            opacity:
              UNDERWATER_OPTICAL_PRESETS[underwaterPreset].overlayAlpha *
              underwaterState.submersionFactor,
            transition: "opacity 120ms linear",
            mixBlendMode: "multiply",
          }}
        />
      )}

      {/* Douyin / Xiaohongshu Live Safe-Zone Overlay */}
      {!pureChatMode && broadcastConfig.showSafeZone && !broadcastConfig.cleanHud && (broadcastConfig.active || (capturePanelOpen && activeCaptureTab === "stream")) && (
        <div className="broadcast-safezone-backdrop" aria-hidden="true">
          <div className={broadcastConfig.aspect === "9:16" ? "broadcast-frame vertical" : "broadcast-frame landscape"}>
            <div className="broadcast-zone top">
              {broadcastConfig.platform === "douyin"
                ? "🎵 抖音顶部主播信息区（避开人脸）"
                : broadcastConfig.platform === "xiaohongshu"
                  ? "📕 小红书顶部标题区（避开人脸）"
                  : "直播顶部安全区"}
            </div>
            <div className="broadcast-zone right">👍💬🎁</div>
            <div className="broadcast-zone bottom">底部弹幕评论与商品卡片区（建议角色胸像位于中上区）</div>
          </div>
        </div>
      )}

      {/* Minimal Floating Exit Pill when Clean Broadcast Mode (OBS / 抖音直播伴侣) is active */}
      {broadcastConfig.cleanHud && (
        <div
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: "var(--z-floater)" as unknown as number,
            display: "flex",
            alignItems: "center",
            gap: 6,
            opacity: 0.42,
            transition: "opacity 150ms ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.opacity = "1";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.opacity = "0.42";
          }}
        >
          {broadcastConfig.active && (
            <span
              style={{
                background: "rgba(220,38,38,0.88)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                padding: "4px 8px",
                borderRadius: 999,
              }}
            >
              ● LIVE
            </span>
          )}
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11, padding: "4px 8px" }}
            onClick={() => setBroadcastConfig((prev) => ({ ...prev, cleanHud: false }))}
          >
            退出纯净直播
          </button>
        </div>
      )}

      {showHud && !broadcastConfig.cleanHud && !pureChatMode && (
        <>
          {isMobileLayout ? (() => {
            const displayPlaceTitle =
              title ||
              (spaceTier === "chatroom"
                ? "我的房间"
                : spaceTier === "room"
                  ? "我的房间"
                  : spaceTier === "town"
                    ? "海滨城镇"
                    : "私人海岛");
            const isPlaceFavorited = favorites.some(
              (f) => f.category === "landmark" && f.name === displayPlaceTitle,
            );
            return (
              <>
                <div className="viewer-hud-top">
                  <div
                    className="viewer-status-pill"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 12,
                      padding: "5px 10px",
                      width: "100%",
                      maxWidth: "100%",
                      minWidth: 0,
                      pointerEvents: "auto",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setTopLandmarkExpanded((v) => !v)}
                      title="点击展开地标详情"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        font: "inherit",
                        padding: 0,
                        flex: 1,
                        minWidth: 0,
                        textAlign: "left",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        cursor: "pointer",
                      }}
                    >
                      📍 {displayPlaceTitle}
                    </button>
                    <button
                      type="button"
                      aria-label="收藏当前地点"
                      title={isPlaceFavorited ? "已收藏到地点" : "点击放进收藏的地点"}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSaveCurrentLandmark(displayPlaceTitle, false);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: isPlaceFavorited ? "#facc15" : "#e2e8f0",
                        fontSize: 15,
                        lineHeight: 1,
                        padding: "0 2px",
                        flexShrink: 0,
                        cursor: "pointer",
                      }}
                    >
                      {isPlaceFavorited ? "★" : "☆"}
                    </button>
                  </div>
                  {autoExitRemainingSec !== null && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 6,
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: "rgba(15, 23, 42, 0.78)",
                        border: "1px solid rgba(148, 163, 184, 0.32)",
                        color: "#fef08a",
                        fontSize: 12,
                        fontWeight: 600,
                        backdropFilter: "blur(8px)",
                      }}
                    >
                      <span>
                        ⏱️ {String(Math.floor(autoExitRemainingSec / 60)).padStart(2, "0")}:
                        {String(autoExitRemainingSec % 60).padStart(2, "0")} 后退出
                      </span>
                      <button
                        type="button"
                        aria-label="取消定时退出"
                        onClick={(e) => {
                          e.stopPropagation();
                          startAutoExitTimer(0);
                        }}
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "#cbd5e1",
                          cursor: "pointer",
                          fontSize: 13,
                          lineHeight: 1,
                          padding: 0,
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>

                {topLandmarkExpanded && (
                  <div
                    className="avatar-panel"
                    role="dialog"
                    aria-label="当前地标放大详情"
                    data-imago-window="landmark-detail"
                    style={{
                      top: 56,
                      left: 14,
                      right: 14,
                      width: "auto",
                      maxWidth: 360,
                      zIndex: "var(--z-floater)" as unknown as number,
                      padding: 14,
                    }}
                  >
                    <div className="avatar-panel-header" style={{ marginBottom: 8 }}>
                      <strong style={{ fontSize: 15 }}>📍 {displayPlaceTitle}</strong>
                      <button
                        type="button"
                        className="filter"
                        onClick={() => setTopLandmarkExpanded(false)}
                        aria-label="关闭地标详情"
                      >
                        ×
                      </button>
                    </div>
                    <p className="muted" style={{ fontSize: 12, margin: "0 0 10px" }}>
                      空间类型：{spaceTier === "chatroom" ? "🏠 我的房间" : spaceTier === "room" ? "🏠 个人房间" : spaceTier === "town" ? "🏙️ 海滨城镇" : spaceTier === "residential" ? "🏘️ 住宅区" : spaceTier === "sandbox" ? "🧱 Sandbox 沙盒 (1024×1024㎡)" : spaceTier === "anna" ? "🗺️ Anna 独立地块 (512×512㎡)" : "🏝️ 私人海岛"}
                      {" · "}当前坐标 ({avatarPosRef.current.x.toFixed(1)}, {avatarPosRef.current.y.toFixed(1)}, {avatarPosRef.current.z.toFixed(1)})
                    </p>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                        onClick={() => {
                          setTopLandmarkExpanded(false);
                          openInventoryPanel();
                        }}
                      >
                        收藏地点
                      </button>
                    </div>
                  </div>
                )}
              </>
            );
          })() : (
            <SlDesktopShell
              minimal={{
                favorites,
                placedObjects,
                selectedObjectId,
                onSelectObject: setSelectedObjectId,
                onUpdatePlacedObject: (id, patch) =>
                  setPlacedObjects((prev) =>
                    prev.map((obj) => (obj.instanceId === id ? { ...obj, ...patch } : obj)),
                  ),
                onApplyBody: handleApplyFavoriteBody,
                onApplyClothing: handleApplyFavoriteClothing,
                onApplyOutfitPreset: (preset) => {
                  setVrmUrl(preset.vrmUrl);
                  setBaseOutfitEquipped(preset.baseOutfitEquipped);
                  setOutfitTheme(preset.outfitTheme);
                  setAccessories(preset.accessories);
                  setEquippedMakehumanIds(preset.makehumanIds);
                  setInteractionNotice(`👗 已穿戴保存的穿搭「${preset.name}」`);
                },
                onRezObject: handleRezObject,
                onRezDecor: handleRezUnifiedDecor,
                onTeleportToLandmark: (x, z, label, terrainPreset, spaceTier) =>
                  triggerTeleport(x, z, label, terrainPreset, spaceTier),
                onCaptureLandmarkPreview: () =>
                  isMobileTouch ? null : makeOutfitPreviewDataUrl(rendererRef.current?.domElement),
                onSaveCurrentLandmark: handleSaveCurrentLandmark,
                onApplyTexture: handleApplyTerrainTextureFromInventory,
                onUnequipAll: handleUnequipAll,
                onRemoveFavorite: handleRemoveFavoriteById,
                requestedFavCategory,
                activeVrmUrl: vrmUrl,
                baseOutfitEquipped,
                outfitTheme,
                accessories,
                makehumanIds: equippedMakehumanIds,
                onToggleBaseOutfit: handleToggleBaseOutfit,
                onChangeOutfitTheme: setOutfitTheme,
                onToggleAccessory: handleToggleAccessory,
                onCaptureOutfitPreview: () =>
                  isMobileTouch ? null : makeOutfitPreviewDataUrl(rendererRef.current?.domElement),
                cameraMode: slCameraMode,
                onSetCameraMode: setSlCameraMode,
              }}
              onGoHome={onGoHome}
              isSignedIn={isSignedIn}
              landOwnerModeAvailable={isCurrentSceneOwner}
              landOwnerModeActive={landOwnerCreatorModeActive}
              onApplyForCreator={onApplyForCreator}
              mobileInputRef={mobileInputRef}
              worldTitle={title}
              avatarCoords={{
                x: avatarPosRef.current.x,
                y: avatarPosRef.current.y,
                z: avatarPosRef.current.z,
              }}
              landImpactUsed={sceneLandImpact.totalLi}
              landImpactBudget={sceneLandImpact.liBudget}
              fps={perfBaseline?.avgFps ?? 60}
              drawCalls={metrics.drawCalls}
              triangles={metrics.triangles}
              textures={metrics.textures}
              isFlying={avatarGesture === "fly"}
              isSitting={avatarGesture === "sit"}
              slGizmoMode={slGizmoMode}
              slGridSnap={slGridSnap}
              onCycleGridSnap={() => {
                setSlGridSnap((cur) => (cur === null ? 0.25 : cur === 0.25 ? 0.5 : cur === 0.5 ? 1.0 : null));
              }}
              onTeleportBooth={(booth: ShowroomBooth) => {
                showroomStore.setActiveBooth(booth.id);
                setTeleportRequest({ x: booth.x, z: booth.z, nonce: Date.now() });
                showroomStore.appendNearbyChat("Teleport", `Arrived at ${booth.name} (${booth.slurl})`, true);
                setInteractionNotice(`📍 已传送至展区：${booth.name}`);
              }}
              onPersonalLightingChange={(enabled, intensity, azimuth) => {
                setStudioLighting((prev) => ({
                  ...prev,
                  enabled,
                  preset: enabled ? "natural-fill" : "off",
                  keyIntensity: intensity,
                  angleDeg: azimuth,
                }));
              }}
              onSubmitNearbyChat={(rawText) => {
                const cmd = parseSlChannelCommand(rawText);
                if (cmd) {
                  showroomStore.appendNearbyChat("You (LSL)", `/${cmd.channel} ${cmd.message}`);
                  lslHostRef.current?.dispatchListen(
                    cmd.channel,
                    trustedSession?.displayName ?? "Visitor",
                    sessionUserId ?? "local-user",
                    cmd.message,
                  );
                  if (cmd.message.toLowerCase().includes("stand")) {
                    setAvatarGesture("idle");
                    showroomStore.setPoseStandActive(false);
                  } else if (cmd.message.toLowerCase().includes("hud")) {
                    showroomStore.setActiveCreatorHud({
                      title: "Showroom Applier HUD",
                      objectId: selectedObjectId ?? "showroom-demo",
                      swatches: DEFAULT_CREATOR_HUD_SWATCHES,
                    });
                  } else {
                    const targetObj = selectedObjectId
                      ? placedObjects.find((o) => o.instanceId === selectedObjectId)
                      : placedObjects[0];
                    showroomStore.openSlDialog(
                      buildObjectLslDialog({
                        objectId: targetObj?.instanceId ?? "showroom-lsl-01",
                        objectName: targetObj?.name ?? "Showroom Exhibit",
                      }),
                    );
                  }
                  return;
                }
                showroomStore.appendNearbyChat(trustedSession?.displayName ?? "Visitor", rawText);
                lslHostRef.current?.dispatchListen(
                  0,
                  trustedSession?.displayName ?? "Visitor",
                  sessionUserId ?? "local-user",
                  rawText,
                );
                setLiveSubtitle(`💬 ${rawText}`);
                window.setTimeout(() => setLiveSubtitle(null), 4000);
              }}
              onApplyHudSwatch={(objectId, _swatchId, label, colorHex) => {
                if (colorHex) {
                  setPlacedObjects((prev) =>
                    prev.map((o) => (o.instanceId === objectId ? { ...o, color: colorHex } : o)),
                  );
                }
                showroomStore.appendNearbyChat("Creator HUD", `Applied material swatch: ${label}`, true);
                setInteractionNotice(`🎨 已应用展品材质预设：${label}`);
              }}
              onDialogButton={(_dialogId, objectId, channel, buttonLabel) => {
                showroomStore.appendNearbyChat("llDialog", `[Ch ${channel}] Selected "${buttonLabel}"`, true);
                lslHostRef.current?.dispatchListen(
                  channel,
                  trustedSession?.displayName ?? "Visitor",
                  sessionUserId ?? "local-user",
                  buttonLabel,
                );
                const pose = DEFAULT_AVSITTER_POSES.find((p) => p.label === buttonLabel);
                if (pose) {
                  setAvatarGesture(pose.gesture);
                  setInteractionNotice(`🪑 AVsitter 姿势已切换：${pose.label}`);
                  return;
                }
                if (buttonLabel === "Stand Up") {
                  setAvatarGesture("idle");
                  showroomStore.setPoseStandActive(false);
                  setInteractionNotice("🧍 已起身站立");
                  return;
                }
                if (buttonLabel === "Open HUD") {
                  const obj = placedObjects.find((o) => o.instanceId === objectId);
                  showroomStore.setActiveCreatorHud({
                    title: obj?.name ?? "Exhibit Applier",
                    objectId,
                    swatches: DEFAULT_CREATOR_HUD_SWATCHES,
                  });
                  return;
                }
                if (buttonLabel === "Inspect LI") {
                  showroomStore.setAboutLandOpen(true);
                  return;
                }
                const swatch = DEFAULT_CREATOR_HUD_SWATCHES.find((s) => s.label === buttonLabel);
                if (swatch?.colorHex) {
                  setPlacedObjects((prev) =>
                    prev.map((o) => (o.instanceId === objectId ? { ...o, color: swatch.colorHex } : o)),
                  );
                  setInteractionNotice(`🏠 已切换展品外观：${swatch.label}`);
                }
              }}
              onPieAction={(action: PieActionId, ctx: { targetType: string; targetId?: string; targetName?: string; worldPoint?: { x: number; y: number; z: number }; isSitting?: boolean }) => {
                const perms = showroomStore.getState().permissions;
                switch (action) {
                  case "touch": {
                    const targetId = ctx.targetId ?? "showroom-exhibit";
                    const host = lslHostRef.current;
                    if (host) {
                      if (host.getScriptsForObject(targetId).length === 0) {
                        host.registerScript(`default-${targetId}`, targetId, LSL_DEFAULT_OBJECT_SCRIPT);
                      }
                      host.dispatchTouch(
                        targetId,
                        sessionUserId ?? "local-user",
                        trustedSession?.displayName ?? "Visitor",
                      );
                    } else {
                      showroomStore.openSlDialog(
                        buildObjectLslDialog({
                          objectId: targetId,
                          objectName: ctx.targetName ?? title,
                        }),
                      );
                    }
                    break;
                  }
                  case "sitSelf":
                    setAvatarGesture("sit");
                    setInteractionNotice("🪑 已坐下；再次打开自己的环形菜单可选择 Stand Up。");
                    break;
                  case "sit":
                    setAvatarGesture("sit");
                    showroomStore.openSlDialog(
                      buildObjectLslDialog({
                        objectId: ctx.targetId ?? "lsl-chair",
                        objectName: ctx.targetName ?? "LSL Lounge Seat",
                      }),
                    );
                    setInteractionNotice(`🪑 已坐下并唤起 ${ctx.targetName ?? "LSL 家具"} 姿势菜单`);
                    break;
                  case "friend": {
                    const peerId = ctx.targetId;
                    const peerName = ctx.targetName ?? "Avatar";
                    if (!peerId) {
                      setInteractionNotice("无法发送好友申请：未能识别 Avatar 账户。");
                      break;
                    }
                    if (friendPeerIds.includes(peerId)) {
                      setInteractionNotice(`「${peerName}」已经是你的好友。`);
                      break;
                    }
                    if (pendingFriendIds.includes(peerId)) {
                      setInteractionNotice(`⏳ 已向「${peerName}」发送好友申请，正在等待对方同意`);
                      break;
                    }
                    setPendingFriendIds((prev) => prev.includes(peerId) ? prev : [...prev, peerId]);
                    setInteractionNotice(`📨 已向「${peerName}」发送好友申请，需对方同意后才会出现在好友列表`);
                    break;
                  }
                  case "hud":
                  case "takeCombined":
                  case "takeSeparate": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((object) => object.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("无法拿回：找不到这个场景物体");
                      break;
                    }
                    if (!perms.allowModifyObjects || (target.ownerId && target.ownerId !== effectiveUserId && String(showroomRole) !== "admin")) {
                      setInteractionNotice("🔒 你没有权限拿回这个物体");
                      break;
                    }
                    const inventoryItem: FavoriteObjectItem = {
                      id: `taken-${target.instanceId}`,
                      category: "object",
                      name: target.name,
                      subtitle: "已拿回 · 我的物品",
                      objectKind: target.objectKind,
                      accentHex: target.accentHex,
                      storedObject: { ...target },
                    };
                    // Persist the inventory copy before removing the scene instance.
                    // If storage fails, leave the object in-world so Take never destroys it.
                    const takenObjects = [
                      inventoryItem,
                      ...favorites.filter(
                        (item): item is FavoriteObjectItem =>
                          item.category === "object" && item.id.startsWith("taken-") && item.id !== inventoryItem.id,
                      ),
                    ];
                    try {
                      window.localStorage.setItem("imago_taken_objects_v1", JSON.stringify(takenObjects));
                    } catch {
                      setInteractionNotice("拿回失败：无法保存到本地库存，请检查浏览器存储空间后重试。物体仍保留在场景中。");
                      break;
                    }
                    setFavorites((prev) => [
                      inventoryItem,
                      ...prev.filter((item) => item.id !== inventoryItem.id),
                    ]);
                    commitPlacedObjects((prev) => prev.filter((object) => object.instanceId !== target.instanceId));
                    setSelectedObjectId(null);
                    setInteractionNotice(`已拿回「${target.name}」，存入 我的物品 → 物体（可 Ctrl+Z 撤销）`);
                    break;
                  }
                  case "takeCopy": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((object) => object.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("复制失败：找不到这个场景物体。");
                      break;
                    }
                    if (!perms.allowModifyObjects || (target.ownerId && target.ownerId !== effectiveUserId && String(showroomRole) !== "admin")) {
                      setInteractionNotice("🔒 你没有权限复制这个物体。");
                      break;
                    }
                    const inventoryItem: FavoriteObjectItem = {
                      id: `taken-copy-${target.instanceId}-${Date.now()}`,
                      category: "object",
                      name: target.name,
                      subtitle: "复制副本 · 我的物品",
                      objectKind: target.objectKind,
                      accentHex: target.accentHex,
                      storedObject: { ...target, instanceId: `inventory-copy-${target.instanceId}-${Date.now()}` },
                    };
                    const takenObjects = [
                      inventoryItem,
                      ...favorites.filter(
                        (item): item is FavoriteObjectItem =>
                          item.category === "object" && (item.id.startsWith("taken-") || item.id.startsWith("taken-copy-")),
                      ),
                    ];
                    try {
                      window.localStorage.setItem("imago_taken_objects_v1", JSON.stringify(takenObjects));
                    } catch {
                      setInteractionNotice("复制失败：无法保存到本地库存，场景物体未受影响。");
                      break;
                    }
                    setFavorites((prev) => [inventoryItem, ...prev.filter((item) => item.id !== inventoryItem.id)]);
                    setInteractionNotice(`已复制「${target.name}」到 我的物品；场景中的原物体保持不变。`);
                    break;
                  }
                  case "returnObject": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((object) => object.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("退回失败：找不到这个场景物体。");
                      break;
                    }
                    if (!perms.allowModifyObjects && String(showroomRole) !== "admin") {
                      setInteractionNotice("🔒 只有土地管理者或管理员可以退回物体。");
                      break;
                    }
                    const isOwner =
                      !target.ownerId || target.ownerId === effectiveUserId || String(showroomRole) === "admin";
                    if (isOwner) {
                      const inventoryItem: FavoriteObjectItem = {
                        id: `returned-${target.instanceId}`,
                        category: "object",
                        name: target.name,
                        subtitle: "已退回物主 · 我的物品",
                        objectKind: target.objectKind,
                        accentHex: target.accentHex,
                        storedObject: { ...target },
                      };
                      const returnedObjects = [
                        inventoryItem,
                        ...favorites.filter(
                          (item): item is FavoriteObjectItem =>
                            item.category === "object" &&
                            (item.id.startsWith("returned-") ||
                              item.id.startsWith("taken-") ||
                              item.id.startsWith("taken-copy-")),
                        ),
                      ];
                      try {
                        window.localStorage.setItem("imago_taken_objects_v1", JSON.stringify(returnedObjects));
                      } catch {
                        setInteractionNotice("退回失败：无法保存到本地库存，场景物体未受影响。");
                        break;
                      }
                      setFavorites((prev) => [
                        inventoryItem,
                        ...prev.filter((item) => item.id !== inventoryItem.id),
                      ]);
                    }
                    commitPlacedObjects((prev) => prev.filter((object) => object.instanceId !== target.instanceId));
                    setSelectedObjectId((current) => current === target.instanceId ? null : current);
                    setInteractionNotice(
                      isOwner
                        ? `已退回「${target.name}」至物主库存（我的物品 → 物体，可 Ctrl+Z 撤销）。`
                        : `已退回「${target.name}」给物主（可 Ctrl+Z 撤销）。`,
                    );
                    break;
                  }
                  case "derender": {
                    if (ctx.targetType === "object" && ctx.targetId) {
                      showroomStore.derenderObject(ctx.targetId);
                      setSelectedObjectId((current) => (current === ctx.targetId ? null : current));
                      setInteractionNotice(`已本地隐藏物体「${ctx.targetName ?? ctx.targetId}」（可在 Quick Prefs 恢复）。`);
                      break;
                    }
                    if (ctx.targetType !== "avatar_other") {
                      setInteractionNotice("附着物的本地 Derender 尚未接通；未更改场景内容。");
                      break;
                    }
                    if (ctx.targetId) {
                      showroomStore.derenderPeer(ctx.targetId);
                      setInteractionNotice(`已隐藏 Avatar「${ctx.targetName ?? ctx.targetId}」，隐藏记录保存在本设备。`);
                    } else {
                      setInteractionNotice("无法隐藏：未能识别目标 Avatar。");
                    }
                    break;
                  }
                  case "blacklist": {
                    if (ctx.targetType !== "avatar_other") {
                      setInteractionNotice("当前只支持屏蔽 Avatar，不会把附着物或场景物体误当作用户屏蔽。");
                      break;
                    }
                    if (ctx.targetId) {
                      showroomStore.blacklistPeer(ctx.targetId);
                      setInteractionNotice(`已屏蔽 Avatar「${ctx.targetName ?? ctx.targetId}」，并在本设备隐藏其显示。`);
                    } else {
                      setInteractionNotice("无法屏蔽：未能识别目标 Avatar。");
                    }
                    break;
                  }
                  case "scriptInfo": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((o) => o.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("脚本信息：当前目标不是可检查的场景物体。");
                      break;
                    }
                    const runningScripts = (lslHostRef.current?.getScriptsForObject(target.instanceId) ?? []).map((s) => s.scriptId);
                    const invScripts = (target.inventoryItems ?? []).filter((e) => e.kind === "script");
                    const summary = buildScriptInfoSummary(target.name, runningScripts, invScripts);
                    showroomStore.openSlDialog({
                      id: `script-info-${target.instanceId}-${Date.now()}`,
                      objectId: target.instanceId,
                      objectName: `${target.name} · Script Info`,
                      ownerName: trustedSession?.displayName ?? "System",
                      channel: 0,
                      message: summary,
                      buttons: ["OK"],
                    });
                    setInteractionNotice(`📜 ${summary}`);
                    break;
                  }
                  case "resetSkeleton": {
                    setAvatarGesture("idle");
                    showroomStore.setPoseStandActive(false);
                    showroomStore.setHoverHeight(0);
                    showroomStore.triggerTextureRefresh();
                    setInteractionNotice("🦴 已重置 Avatar 骨架姿态、Hover Height 与本地渲染缓存。");
                    break;
                  }
                  case "muteVoice": {
                    if (ctx.targetType !== "avatar_other" || !ctx.targetId) {
                      setInteractionNotice("无法静音语音：未识别目标 Avatar。");
                      break;
                    }
                    const muted = showroomStore.toggleMutePeerVoice(ctx.targetId);
                    setInteractionNotice(
                      muted
                        ? `🔇 已本地静音「${ctx.targetName ?? ctx.targetId}」的语音。`
                        : `🔊 已取消静音「${ctx.targetName ?? ctx.targetId}」的语音。`,
                    );
                    break;
                  }
                  case "muteText": {
                    if (ctx.targetType !== "avatar_other" || !ctx.targetId) {
                      setInteractionNotice("无法屏蔽文字：未识别目标 Avatar。");
                      break;
                    }
                    const muted = showroomStore.toggleMutePeerText(ctx.targetId);
                    setInteractionNotice(
                      muted
                        ? `🚫 已本地屏蔽「${ctx.targetName ?? ctx.targetId}」的文字聊天。`
                        : `💬 已恢复接收「${ctx.targetName ?? ctx.targetId}」的文字聊天。`,
                    );
                    break;
                  }
                  case "dumpXml":
                  case "saveBackup": {
                    const targetId = ctx.targetId ?? selectedObjectId ?? undefined;
                    const target = targetId ? placedObjects.find((o) => o.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("导出失败：未找到目标场景物体。");
                      break;
                    }
                    const isXml = action === "dumpXml";
                    const payload = isXml ? serializeObjectToSlXml(target) : serializeObjectToBackupJson(target);
                    const safeName = target.name.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48) || "object";
                    const ext = isXml ? "xml" : "imago-object.json";
                    const mime = isXml ? "application/xml;charset=utf-8" : "application/json;charset=utf-8";
                    const blob = new Blob([payload], { type: mime });
                    const url = URL.createObjectURL(blob);
                    const anchor = document.createElement("a");
                    anchor.href = url;
                    anchor.download = `${safeName}.${ext}`;
                    anchor.click();
                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setInteractionNotice(isXml ? `📄 已导出 SL XML：${safeName}.xml` : `💾 已导出物体备份：${safeName}.imago-object.json`);
                    break;
                  }
                  case "addFavorite": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((o) => o.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("无法收藏：未找到目标场景物体。");
                      break;
                    }
                    const favId = `fav-obj-${target.instanceId}`;
                    const favItem: FavoriteObjectItem = {
                      id: favId,
                      category: "object",
                      name: target.name,
                      subtitle: "场景收藏物体",
                      objectKind: target.objectKind,
                      accentHex: target.accentHex,
                      storedObject: { ...target },
                    };
                    setFavorites((prev) => [favItem, ...prev.filter((item) => item.id !== favId)]);
                    setInteractionNotice(`⭐ 已将「${target.name}」加入物品栏`);
                    break;
                  }
                  case "removeFavorite": {
                    const targetId = ctx.targetId;
                    if (!targetId) {
                      setInteractionNotice("无法移除收藏：未识别目标物体。");
                      break;
                    }
                    const favId = `fav-obj-${targetId}`;
                    setFavorites((prev) => prev.filter((item) => item.id !== favId && item.id !== `taken-${targetId}`));
                    setInteractionNotice(`已从物品栏移除「${ctx.targetName ?? targetId}」`);
                    break;
                  }
                  case "showOriginal": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((o) => o.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("无法定位原物体：未找到目标实例。");
                      break;
                    }
                    setSelectedObjectId(target.instanceId);
                    setMultiSelectedIds([target.instanceId]);
                    setAltZoomTarget({ x: target.x, y: target.y + 0.8, z: target.z });
                    setSlCameraMode("alt-zoom");
                    if (perms.allowCreateObjects) setBuildFloaterOpen(true);
                    setInteractionNotice(`🎯 已定位并聚焦原物体「${target.name}」`);
                    break;
                  }
                  case "zoom":
                    setAltZoomTarget(
                      ctx.worldPoint ?? {
                        x: avatarPosRef.current.x,
                        y: avatarPosRef.current.y + 1.2,
                        z: avatarPosRef.current.z,
                      },
                    );
                    setSlCameraMode("alt-zoom");
                    setInteractionNotice("🔍 已进入 Alt-Zoom 聚焦模式（按 Esc 复位）");
                    break;
                  case "editShape":
                    openFirestormAppearance("shape");
                    break;
                  case "editSkin":
                    openFirestormAppearance("skin");
                    break;
                  case "hoverHeight":
                    showroomStore.setQuickPrefsOpen(true);
                    setInteractionNotice("拖动 Quick Preferences 的 Hover Height 滑块可实时调整离地高度（-3.00m ~ +3.00m）");
                    break;
                  case "editClothing":
                  case "editAttachments":
                    setAvatarStudioOpen(true);
                    break;
                  case "myProfile":
                    setSelfProfileOpen(true);
                    break;
                  case "friends":
                    setSocialPanelOpen(true);
                    break;
                  case "groups":
                    setSocialPanelOpen(true);
                    setInteractionNotice("群组面板：可在社交面板切换头顶群组头衔 (Tag)");
                    break;
                  case "inspect":
                    if (ctx.targetType === "avatar_other" && ctx.targetId) {
                      setSelectedPeerProfile({
                        userId: ctx.targetId,
                        displayName: ctx.targetName ?? "Avatar",
                        accentColor: "#0ea5e9",
                        position: [ctx.worldPoint?.x ?? 0, ctx.worldPoint?.y ?? 0, ctx.worldPoint?.z ?? 0],
                        bio: "InRealm Avatar · 通过右键个人资料查看。",
                      });
                    } else if (ctx.targetType === "attachment_self") {
                      const wearable = nativeWearables.find((item) => item.id === ctx.targetId);
                      const accessoryId = accessories.find((id) => id === ctx.targetId);
                      const details = wearable
                        ? `名称：${wearable.name}；类别：${wearable.category}；部件 ID：${wearable.id}`
                        : accessoryId
                          ? `道具 ID：${accessoryId}`
                          : `名称：${ctx.targetName ?? "未命名附着物"}；目标 ID：${ctx.targetId ?? "不可用"}`;
                      showroomStore.appendNearbyChat("Inspect", details, true);
                      setInteractionNotice(wearable || accessoryId
                        ? `已显示附着物「${ctx.targetName ?? wearable?.name ?? accessoryId}」的本地可用信息。`
                        : "已显示点击目标的基本信息；该目标未映射到当前 Avatar 的可穿戴清单。");
                    } else if (ctx.targetType === "attachment_other") {
                      const position = ctx.worldPoint
                        ? `位置：X ${ctx.worldPoint.x.toFixed(2)} / Y ${ctx.worldPoint.y.toFixed(2)} / Z ${ctx.worldPoint.z.toFixed(2)}`
                        : "位置：不可用";
                      showroomStore.appendNearbyChat(
                        "Inspect",
                        `${ctx.targetName ?? "Avatar Attachment"}；目标 ID：${ctx.targetId ?? "不可用"}；${position}。远程附件的作者、资产来源和权限元数据当前不可用。`,
                        true,
                      );
                      setInteractionNotice("已显示远程附着物当前可获得的信息；作者、资产来源和权限详情尚未由服务端提供。");
                    } else {
                      showroomStore.setAboutLandOpen(true);
                      showroomStore.appendNearbyChat(
                        "Inspect",
                        `${ctx.targetName ?? title} · Parcel LI ${sceneLandImpact.totalLi}/${sceneLandImpact.liBudget}`,
                        true,
                      );
                    }
                    break;
                  case "edit":
                    if (!perms.allowModifyObjects) {
                      setInteractionNotice("🔒 访客模式禁止编辑物体");
                      return;
                    }
                    if (ctx.targetId) setSelectedObjectId(ctx.targetId);
                    setBuildFloaterOpen(true);
                    break;
                  case "build":
                    if (!perms.allowCreateObjects) {
                      setInteractionNotice("🔒 访客模式禁止建造或编辑物体");
                      return;
                    }
                    setBuildFloaterOpen(true);
                    break;
                  case "delete":
                    if (!perms.allowModifyObjects) {
                      setInteractionNotice("🔒 访客模式禁止删除物体");
                      return;
                    }
                    if (ctx.targetId) {
                      commitPlacedObjects((prev) => prev.filter((o) => o.instanceId !== ctx.targetId));
                      setSelectedObjectId(null);
                      setInteractionNotice("🗑️ 已删除选中物体（可 Ctrl+Z 撤销）");
                    }
                    break;
                  case "terraform":
                    if (!canEditLand) {
                      setInteractionNotice(isCurrentSceneOwner ? "请先进入 Creator 模式中的土地拥有者模式。" : "🔒 只有 Creator 或土地拥有者可以修改地形。");
                      return;
                    }
                    setLandPanelOpen(true);
                    setLandEditMode(true);
                    break;
                  case "teleport":
                    if (ctx.worldPoint) {
                      setTeleportRequest({ x: ctx.worldPoint.x, z: ctx.worldPoint.z, nonce: Date.now() });
                    }
                    break;
                  case "appearance":
                    setAvatarStudioTabRequest({ tab: "style", nonce: Date.now() });
                    setAvatarStudioOpen(true);
                    break;
                  case "poseStand": {
                    const nextPose = !showroomStore.getState().poseStandActive;
                    showroomStore.setPoseStandActive(nextPose);
                    setAvatarGesture("idle");
                    setSlCameraMode("follow");
                    setFollowPreset(nextPose ? "front" : "rear");
                    setInteractionNotice(nextPose ? "🧍 已启用 Pose Stand 正面试衣模式" : "已退出 Pose Stand");
                    break;
                  }
                  case "standUp":
                    setAvatarGesture("idle");
                    showroomStore.setPoseStandActive(false);
                    break;
                  case "snapshot":
                    openRightPanel("capture");
                    break;
                  case "aboutLand":
                    showroomStore.setAboutLandOpen(true);
                    break;
                  case "goTo":
                    if (ctx.worldPoint) setTeleportRequest({ x: ctx.worldPoint.x, z: ctx.worldPoint.z, nonce: Date.now() });
                    else setInteractionNotice("无法定位目标 Avatar：缺少世界坐标。");
                    break;
                  case "im":
                  case "call":
                    openRightPanel("chat");
                    showroomStore.setNearbyChatOpen(true);
                    break;
                  case "inviteGroup":
                  case "giveCard":
                    setInteractionNotice(action === "inviteGroup" ? "群组邀请尚未实现；本次未发送邀请。" : "名片发送尚未实现；本次未发送名片。");
                    break;
                  case "faceTowards":
                    setAltZoomTarget(ctx.worldPoint ?? { x: avatarPosRef.current.x, y: avatarPosRef.current.y + 1.2, z: avatarPosRef.current.z });
                    setSlCameraMode("alt-zoom");
                    break;
                  case "drop":
                    setInteractionNotice("Drop to Ground 尚未实现；附着物保持穿戴状态，未执行任何变更。");
                    break;
                  case "detachAll":
                    handleUnequipAll();
                    break;
                  case "detach": {
                    const attachmentId = ctx.targetId;
                    if (!attachmentId) {
                      setInteractionNotice("无法摘除附着物：未识别目标附件。");
                      break;
                    }
                    const accessoryMatch = accessories.some((id) => id === attachmentId);
                    const nativeWearableMatch = nativeWearables.some((item) => item.id === attachmentId);
                    if (accessoryMatch) {
                      setAccessories((prev) => prev.filter((id) => id !== attachmentId));
                      setInteractionNotice(`已摘除附着物「${ctx.targetName ?? attachmentId}」。`);
                    } else if (nativeWearableMatch) {
                      setHiddenVrmMeshIds((prev) => prev.includes(attachmentId) ? prev : [...prev, attachmentId]);
                      setInteractionNotice(`已隐藏并摘除穿戴部件「${ctx.targetName ?? attachmentId}」。`);
                    } else {
                      setInteractionNotice("无法摘除该附着物：目标 ID 未映射到当前 Avatar 的可穿戴部件。");
                    }
                    break;
                  }
                  case "editPbr": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((object) => object.instanceId === targetId) : undefined;
                    if (ctx.targetType !== "object" || !target) {
                      setInteractionNotice("PBR 材质编辑目前仅支持场景物体；附着物 PBR 编辑器尚未接通。");
                      break;
                    }
                    if (!perms.allowModifyObjects || (target.ownerId && target.ownerId !== effectiveUserId && String(showroomRole) !== "admin")) {
                      setInteractionNotice("🔒 你没有权限修改这个物体的 PBR 材质。");
                      break;
                    }
                    setSelectedObjectId(target.instanceId);
                    setBuildFloaterOpen(true);
                    setPbrEditRequest((value) => value + 1);
                    setInteractionNotice(`已打开「${target.name}」的 PBR 材质编辑页。`);
                    break;
                  }
                  case "open": {
                    const targetId = ctx.targetId;
                    const target = targetId ? placedObjects.find((object) => object.instanceId === targetId) : undefined;
                    if (!target) {
                      setInteractionNotice("无法打开物体内容：找不到这个场景物体。");
                      break;
                    }
                    setSelectedObjectId(target.instanceId);
                    setBuildFloaterOpen(true);
                    setInventoryRequest((value) => value + 1);
                    setInteractionNotice(`已打开「${target.name}」的内容物品树。`);
                    break;
                  }
                  case "textureRefresh":
                    showroomStore.triggerTextureRefresh();
                    setInteractionNotice("🔄 已触发本地材质与贴图刷新。");
                    break;
                  case "gestures":
                    setInteractionNotice("Gestures 库尚未接入；没有播放或发送手势。");
                    break;
                  case "textures":
                  case "muteParticleOwner":
                  case "displayNormal":
                  case "displayNever":
                  case "displayFully":
                  case "mute":
                  case "muteParticle":
                  case "buyPass":
                  case "buyLand":
                  case "pay":
                  case "buy":
                  case "report":
                  case "freeze":
                  case "eject":
                  case "wear":
                  case "attachHud":
                  case "attachMenu":
                  case "saveCollada":
                    setInteractionNotice(`「${action}」菜单入口已就位；对应的 SL 服务/对象能力尚未接通，本次未执行虚假操作。`);
                    break;
              }}}
              onDispatchMenuAction={(actionId: SlActionId) => {
                const perms = showroomStore.getState().permissions;
                if (!isSignedIn && !EXPLORER_ACTION_IDS.has(actionId)) {
                  setInteractionNotice("🔒 该功能需要登录账号，请在首页登录后重试");
                  return;
                }
                switch (actionId) {
                  case "me.profile":
                    setSelfProfileOpen(true);
                    break;
                  case "me.appearance.shape":
                    openFirestormAppearance("shape");
                    break;
                  case "me.appearance.skin":
                    openFirestormAppearance("skin");
                    break;
                  case "me.appearance.outfit":
                    setAvatarStudioTabRequest({ tab: "outfit", nonce: Date.now() });
                    setAvatarStudioOpen(true);
                    break;
                  case "me.appearance.myOutfit": {
                    const minimalShell = typeof document !== "undefined"
                      ? document.querySelector(".ir-minimal-shell")
                      : null;
                    if (minimalShell) {
                      window.dispatchEvent(new CustomEvent("inrealm:open-rail-panel", {
                        detail: { id: "avatar", avatarTab: "outfits" },
                      }));
                      setInteractionNotice("已打开 Avatar & Outfits → My Outfits（已保存穿搭）");
                    } else {
                      setAvatarStudioTabRequest({ tab: "outfit", nonce: Date.now() });
                      setAvatarStudioOpen(true);
                      window.requestAnimationFrame(() => {
                        document.querySelector<HTMLButtonElement>('[data-imago-window="avatar-studio"] [role="tab"]')?.focus();
                      });
                      setInteractionNotice("已打开穿搭编辑器；如需管理已保存穿搭，请切换 My Outfits 标签。");
                    }
                    break;
                  }
                  case "me.appearance.hover":
                    showroomStore.setQuickPrefsOpen(true);
                    break;
                  case "me.preferences":
                    showroomStore.setQuickPrefsOpen(!showroomStore.getState().quickPrefsOpen);
                    break;
                  case "me.appearance.poseStand": {
                    const nextPose = !showroomStore.getState().poseStandActive;
                    showroomStore.setPoseStandActive(nextPose);
                    setAvatarGesture("idle");
                    setSlCameraMode("follow");
                    setFollowPreset(nextPose ? "front" : "rear");
                    setInteractionNotice(nextPose ? "🧍 已站上 Pose Stand（正面试衣视角）" : "已离开 Pose Stand");
                    break;
                  }
                  case "me.movement.controls":
                    window.dispatchEvent(new CustomEvent("imago:open-movement-controls"));
                    break;
                  case "me.movement.walk":
                    setAvatarGesture("idle");
                    break;
                  case "me.movement.fly":
                    setAvatarGesture((g) => (g === "fly" ? "idle" : "fly"));
                    break;
                  case "me.movement.sitOrStand":
                    setAvatarGesture((g) => (g === "sit" ? "idle" : "sit"));
                    showroomStore.setPoseStandActive(false);
                    break;
                  case "me.movement.stopAnim":
                    setAvatarGesture("idle");
                    showroomStore.setPoseStandActive(false);
                    break;
                  case "me.camera":
                    if (cameraPanelOpen) {
                      setCameraPanelOpen(false);
                    } else {
                      openRightPanel("camera");
                    }
                    break;
                  case "comm.nearbyChat":
                    showroomStore.setNearbyChatOpen(!showroomStore.getState().nearbyChatOpen);
                    break;
                  case "comm.conversations":
                  case "comm.voice":
                    openRightPanel("chat");
                    break;
                  case "comm.friends": {
                    const minimalShell = typeof document !== "undefined"
                      ? document.querySelector(".ir-minimal-shell")
                      : null;
                    if (minimalShell) {
                      window.dispatchEvent(new CustomEvent("inrealm:open-rail-panel", { detail: "places" }));
                      window.requestAnimationFrame(() => {
                        document.querySelector<HTMLInputElement>(".ir-minimal-shell .ir-search")?.focus();
                      });
                    } else {
                      openRightPanel("search");
                      window.requestAnimationFrame(() => {
                        document.querySelector<HTMLInputElement>('.avatar-panel input[aria-label="Search people and places"]')?.focus();
                      });
                    }
                    break;
                  }
                  case "world.teleportHome": {
                    showroomStore.setActiveBooth("skin-shape-hall");
                    setTeleportRequest({ x: resolvedSpawnPoint.x, z: resolvedSpawnPoint.z, nonce: Date.now() });
                    showroomStore.appendNearbyChat("InRealm", "Teleported Home.", true);
                    setInteractionNotice("🏠 已传送回主出生点 (Home)");
                    break;
                  }
                  case "world.landmark": {
                    if (!isSignedIn) {
                      setInteractionNotice("🔒 探索者模式无法创建地标，请登录后重试");
                      break;
                    }
                    setCreateLandmarkName(`${title} Landmark`);
                    setCreateLandmarkOpen(true);
                    break;
                  }
                  case "world.copySlurl": {
                    const origin = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "https://inrealm.cc/";
                    const params = new URLSearchParams({
                      region: title,
                      x: String(Math.round(avatarPosRef.current.x + 128)),
                      y: String(Math.round(avatarPosRef.current.z + 128)),
                      z: String(Math.round(avatarPosRef.current.y + 24)),
                    });
                    const locationUrl = `${origin}?${params.toString()}`;
                    showroomStore.appendNearbyChat("Location", `Location URL: ${locationUrl}`, true);
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(locationUrl).then(() => {
                        setInteractionNotice(`🔗 已复制位置链接: ${locationUrl}`);
                      }).catch(() => {
                        setInteractionNotice("剪贴板访问被拒绝；位置链接已发送到附近聊天，可手动复制。");
                      });
                    } else {
                      setInteractionNotice("当前浏览器不支持剪贴板写入；位置链接已发送到附近聊天，可手动复制。");
                    }
                    break;
                  }
                  case "world.tp.skinHall":
                    showroomStore.setActiveBooth("skin-shape-hall");
                    setTeleportRequest({ x: 0, z: 4, nonce: Date.now() });
                    break;
                  case "world.tp.landscape":
                    showroomStore.setActiveBooth("landscape-park");
                    setTeleportRequest({ x: 16, z: -12, nonce: Date.now() });
                    break;
                  case "world.tp.houses":
                    showroomStore.setActiveBooth("house-rezzer");
                    setTeleportRequest({ x: -16, z: -10, nonce: Date.now() });
                    break;
                  case "world.tp.furniture":
                    showroomStore.setActiveBooth("lsl-furniture");
                    setTeleportRequest({ x: 8, z: 14, nonce: Date.now() });
                    break;
                  case "world.map":
                    setLocalMapOpen((o) => !o);
                    break;
                  case "world.miniMap":
                    showroomStore.setMiniMapOpen(!showroomStore.getState().miniMapOpen);
                    break;
                  case "world.aboutLand":
                    showroomStore.setAboutLandOpen(!showroomStore.getState().aboutLandOpen);
                    break;
                  case "world.env.personalLighting":
                    showroomStore.setQuickPrefsOpen(true);
                    break;
                  case "world.env.regionEditor":
                    if (!perms.allowEditEnvironment) {
                      setInteractionNotice("🔒 访客模式禁止修改海洋与天空环境");
                      return;
                    }
                    openRightPanel("env");
                    break;
                  case "world.env.inRealmPanel":
                    if (!perms.allowEditEnvironment) {
                      setInteractionNotice("🔒 访客模式禁止打开 InRealm 全局天海控制");
                      return;
                    }
                    setInRealmControlOpen((o) => !o);
                    break;
                  case "build.creatorMode": {
                    if (!isSignedIn) {
                      setInteractionNotice("🔒 创造模式需要登录账号，请在首页登录后重试");
                      return;
                    }
                    if (!isApprovedCreator(viewerRole)) {
                      if (!isCurrentSceneOwner) {
                        setInteractionNotice("🔒 只有管理员审批通过的 Creator 或当前土地拥有者可以进入 Creator 模式");
                        if (onApplyForCreator) onApplyForCreator();
                        return;
                      }
                      const nextOwnerMode = !landOwnerCreatorModeActive;
                      setLandOwnerCreatorModeActive(nextOwnerMode);
                      setLandPanelOpen(nextOwnerMode);
                      setLandEditMode(false);
                      setLandSelectMode(false);
                      setInteractionNotice(nextOwnerMode
                        ? "🏡 已进入土地拥有者 Creator 模式：仅开放本土地的地形、地块、贴图和水体编辑。"
                        : "已退出土地拥有者 Creator 模式。");
                      return;
                    }
                    const nextActive = !showroomStore.getState().creatorModeActive;
                    showroomStore.setCreatorModeActive(nextActive);
                    if (nextActive) {
                      // Entering Creator Mode changes the workspace only.
                      // The object editor opens explicitly via Build / 5-Tab Build.
                      setBuildFloaterOpen(false);
                      setInteractionNotice("⚡ 已进入独立 Creator 工作模式（支持建造/地形/海洋天空布展）");
                    } else {
                      setBuildFloaterOpen(false);
                      setLandEditMode(false);
                      setLandPanelOpen(false);
                      setEnvPanelOpen(false);
                      setInRealmControlOpen(false);
                      setInteractionNotice("已退出 Creator 模式，返回纯净展厅浏览视图");
                    }
                    break;
                  }
                  case "build.open":
                    if (!perms.allowCreateObjects) {
                      setInteractionNotice("🔒 访客模式禁止建造");
                      return;
                    }
                    setBuildFloaterOpen((o) => !o);
                    break;
                  case "build.tool.focus":
                    setSlCameraMode("alt-zoom");
                    setAltZoomTarget({
                      x: avatarPosRef.current.x,
                      y: avatarPosRef.current.y + 1.2,
                      z: avatarPosRef.current.z,
                    });
                    setInteractionNotice("🔍 已切换至 Focus Tool (Ctrl+1)");
                    break;
                  case "build.tool.create":
                    if (!perms.allowCreateObjects) {
                      setInteractionNotice("🔒 当前土地不允许创建对象；请在自己的土地或已授权的 Creator 区域操作。");
                      return;
                    }
                    setBuildFloaterOpen(true);
                    setPrimPlaceShape("box");
                    setInteractionNotice("🪄 已启用点地创建 Prim（点击地面放置 Box，按 Esc 退出）");
                    break;
                  case "build.tool.move":
                    if (!perms.allowModifyObjects) {
                      setInteractionNotice("🔒 当前土地或选中对象不允许修改；请确认对象权限后重试。");
                      return;
                    }
                    setSlGizmoMode("translate");
                    setBuildFloaterOpen(true);
                    break;
                  case "build.tool.rotate":
                    if (!perms.allowModifyObjects) {
                      setInteractionNotice("🔒 当前土地或选中对象不允许修改；请确认对象权限后重试。");
                      return;
                    }
                    setSlGizmoMode("rotate");
                    setBuildFloaterOpen(true);
                    break;
                  case "build.tool.scale":
                    if (!perms.allowModifyObjects) {
                      setInteractionNotice("🔒 当前土地或选中对象不允许修改；请确认对象权限后重试。");
                      return;
                    }
                    setSlGizmoMode("scale");
                    setBuildFloaterOpen(true);
                    break;
                  case "build.upload.glb":
                    if (!perms.allowCreateObjects) {
                      setInteractionNotice("🔒 当前土地不允许导入模型；请在自己的土地或已授权的 Creator 区域操作。");
                      return;
                    }
                    setBuildFloaterOpen(true);
                    setUploadRequest((request) => request + 1);
                    break;
                  case "build.upload.slXml":
                    setInteractionNotice("SL XML / OXP 导入尚未接入独立解析与预览流程；本入口暂不接受文件，避免误把 XML 当作网格模型导入。");
                    break;
                  case "build.upload.exhibit":
                    if (!isSignedIn) {
                      setInteractionNotice("🔒 上传展品需要登录账号，请在首页登录后重试");
                      return;
                    }
                    if (!isApprovedCreator(viewerRole)) {
                      setInteractionNotice("🔒 上传展品需要管理员审批通过的 Creator 身份，不能自行切换");
                      if (onApplyForCreator) onApplyForCreator();
                      return;
                    }
                    if (!onOpenLocalPipeline) {
                      setInteractionNotice("🔒 上传展品需要登录账号，请在首页登录后重试");
                      return;
                    }
                    onOpenLocalPipeline();
                    break;
                  case "build.terrain":
                    if (!canEditLand) {
                      setInteractionNotice(isCurrentSceneOwner ? "请先进入 Creator 模式中的土地拥有者模式。" : "🔒 只有 Creator 或土地拥有者可以修改地形。");
                      return;
                    }
                    setLandPanelOpen(true);
                    setLandEditMode(true);
                    break;
                  case "build.options.landImpact":
                    showroomStore.setAboutLandOpen(true);
                    break;
                  case "content.inventory":
                    openInventoryPanel();
                    break;
                  case "content.worn":
                    setAvatarStudioTabRequest({ tab: "outfit", nonce: Date.now() });
                    setAvatarStudioOpen(true);
                    break;
                  case "adv.snapshot":
                    setActiveCaptureTab("photo");
                    openRightPanel("capture");
                    break;
                  case "adv.liveStream":
                    setActiveCaptureTab("stream");
                    openRightPanel("capture");
                    break;
                  case "adv.styleFilter":
                    setEnvSettings((prev) => ({
                      ...prev,
                      worldFilter: prev.worldFilter === "none" ? "manga-color" : "none",
                    }));
                    setInteractionNotice("🎨 已切换个人客户端世界风格滤镜（不影响他人画面）");
                    break;
                  case "adv.rig.slBento":
                    showroomStore.setRuthMaxVariant("max");
                    setVrmUrl(null);
                    setInteractionNotice("🧍 已切换为内置默认 Avatar：RuthAndRoth/Max (SL Bento)");
                    break;
                  case "adv.rig.maxine":
                    showroomStore.setRuthMaxVariant("maxine");
                    setVrmUrl(null);
                    setInteractionNotice("🧍 已切换为 RuthAndRoth/Maxine 女性变体 (SL Bento)");
                    break;
                  case "adv.rig.maxwell":
                    showroomStore.setRuthMaxVariant("maxwell");
                    setVrmUrl(null);
                    setInteractionNotice("🧍 已切换为 RuthAndRoth/Maxwell 男性变体 (SL Bento)");
                    break;
                  case "adv.rig.makehuman":
                    setAvatarStudioTabRequest({ tab: "style", nonce: Date.now() });
                    setAvatarStudioOpen(true);
                    setInteractionNotice("🧍 已打开 Avatar 外观面板，可选择 MakeHuman 体型资产");
                    break;
                  case "adv.stats":
                    showroomStore.setStatsBarOpen(!showroomStore.getState().statsBarOpen);
                    break;
                  case "adv.mobileMode":
                    setIsMobileLayout(true);
                    setObjectEditMode("mobile-topdown");
                    setInteractionNotice("📱 已切换至移动端 VRChat 菜单与轮盘手势模式");
                    break;
                  case "help.aboutImago":
                    showroomStore.appendNearbyChat(
                      "About InRealm",
                      "InRealm Viewer v0.3.0 · Desktop 3D UI · Bento Default Avatar · Mesh Surface Walkability · Ultra-Water",
                      true,
                    );
                    showroomStore.setNearbyChatOpen(true);
                    setInteractionNotice("InRealm Viewer v0.3.0");
                    break;
                  case "help.shortcuts":
                  case "adv.shortcuts":
                    setShortcutsOpen(true);
                    break;
                  default: {
                    const exhaustiveAction: never = actionId;
                    void exhaustiveAction;
                  }
                }
              }}
            />
          )}

                    {landEditMode && (
            <div className="viewer-hint" role="status">
              {t("地形雕刻中")} ({terraformTool.toUpperCase()}) · {t("按住左键在地面拖拽雕刻（松开自动重算近岸海岸线浪花）")}
            </div>
          )}

          {publishModalOpen && publishReport && (
            <div
              role="dialog"
              aria-label={t("Creator publish preflight panel")}
              data-imago-window="publish-preflight"
              style={{
                position: "absolute",
                top: 64,
                right: 16,
                width: 310,
                background: "rgba(15, 23, 42, 0.94)",
                border: "1px solid rgba(148, 163, 184, 0.3)",
                borderRadius: 12,
                padding: 12,
                color: "#f8fafc",
                zIndex: "var(--z-floater)" as unknown as number,
                fontSize: 12,
                boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
              }}
            >
              <div data-imago-window-header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "-12px -12px 8px", padding: "10px 12px 8px", background: "var(--imago-window-header-bg)", borderBottom: "1px solid rgba(148, 163, 184, 0.22)" }}>
                <strong>{t("🚀 创作者发布闭环检核")}</strong>
                <button type="button" className="filter" onClick={() => setPublishModalOpen(false)}>✕</button>
              </div>
              {worldVisibility === "private" && (
                <div style={{ marginBottom: 8 }}>
                  <label style={{ display: "block", marginBottom: 4, opacity: 0.85 }}>{t("私人空间邀请码")}</label>
                  <input
                    type="text"
                    value={publishInviteCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setPublishInviteCode(code);
                      setPublishReport(
                        runCreatorPublishPreflight({
                          title,
                          visibility: worldVisibility,
                          inviteCode: code,
                          session: trustedSession,
                          drawCalls: metrics.drawCalls,
                          triangles: metrics.triangles,
                          isMobileTier: isMobileLayout,
                        }),
                      );
                    }}
                    style={{
                      width: "100%",
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid rgba(148,163,184,0.35)",
                      background: "rgba(30,41,59,0.9)",
                      color: "#f8fafc",
                    }}
                  />
                </div>
              )}
              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 10px", display: "grid", gap: 6 }}>
                {publishReport.checks.map((c) => (
                  <li key={c.id} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <span>{c.passed ? "✅" : "⚠️"}</span>
                    <div>
                      <div style={{ fontWeight: 600 }}>{c.label}</div>
                      <div style={{ opacity: 0.8, fontSize: 11 }}>{c.detail}</div>
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={publishReport.ready ? "primary" : "filter"}
                disabled={!publishReport.ready}
                style={{ width: "100%" }}
                onClick={() => {
                  const nowIso = new Date().toISOString();
                  savePublishedRecord(title, { publishedAtIso: nowIso, visibility: worldVisibility });
                  saveSyncedWorldVisibility(title, worldVisibility);
                  setPublishedAtIso(nowIso);
                  setInteractionNotice(`世界「${title}」已通过检核并同步发布 (${worldVisibility})`);
                  setPublishModalOpen(false);
                }}
              >
                {publishReport.ready ? "立即发布并同步可见性" : "请先完成上方未通过项"}
              </button>
            </div>
          )}

          {!landEditMode && !hintDismissed && slCameraMode === "follow" && (
            <div className="viewer-hint" role="status">
              <span>{t("WASD 移动 · 左键拖拽转镜头 · 滚轮或按 M 切第一人称 · F 切换飞行 · 按 ? 查看全部快捷键")}</span>
              <button
                type="button"
                className="filter"
                style={{ padding: "2px 8px", fontSize: 10 }}
                onClick={() => setShortcutsOpen(true)}
              >
                {t("⌨️ 快捷键")}
              </button>
              <button type="button" className="filter" style={{ padding: "2px 6px", fontSize: 10 }} onClick={() => setHintDismissed(true)} aria-label={t("隐藏底部操作提示")} title={t("隐藏底部操作提示")}>×</button>
            </div>
          )}

          {!landEditMode && slCameraMode === "mouselook" && (
            <div className="viewer-hint" role="status">
              {t("第一人称双眼视角 (Mouselook) · 左键拖拽环顾四周 · WASD 移动 · 滚轮向后或按 M / Esc 退出")}
            </div>
          )}

          {!landEditMode && slCameraMode === "alt-zoom" && (
            <div className="viewer-hint" role="status">
              {t("自由焦点视角 (Alt-Zoom) · 左键 360° 环绕 · 滚轮特写 · Alt+左键可切换焦点 · 按 Esc 复位跟随")}
            </div>
          )}

          {!landEditMode && slCameraMode === "scripted" && (
            <div className="viewer-hint" role="status">
              {t("脚本接管机位")} ({scriptedShot.label}) · {t("可在「镜头控制」切换导演机位 · 按 Esc 复位跟随")}
            </div>
          )}

          {!landEditMode && slCameraMode === "flycam" && (
            <div className="viewer-hint" role="status">
              {t("自由飞拍 (Flycam) · WASD 飞行 · Q/Space 上升 · C/E 下降 · Shift 加速 · 左键拖拽转向 · 按 Esc 复位")}
            </div>
          )}

          {proximityTarget?.interactionPrompt && (
            <div className="viewer-prompt" role="status">
              {proximityTarget.interactionPrompt}
            </div>
          )}

          {interactionNotice && (
            <div className="viewer-notice" role="status">
              {interactionNotice}
            </div>
          )}

          {assetState === "failed" && assetError && (
            <div className="viewer-notice viewer-notice-error" role="alert">
              <span>Asset warning: {assetError}</span>
              <button
                type="button"
                className="filter"
                style={{ marginLeft: 8, padding: "4px 8px" }}
                onClick={() => setAssetRetryKey((k) => k + 1)}
              >
                {t("Retry")}
              </button>
            </div>
          )}

          <InRealmControlPanel
            open={inRealmControlOpen && showroomPerms.allowEditEnvironment}
            onClose={() => setInRealmControlOpen(false)}
            inRealmActive={inRealmActive}
            onSetInRealmActive={(active) => {
              setInRealmActive(active);
              setInteractionNotice(active ? "✨ InRealm: ON（已启用 InRealm 天空/海水/滤镜）" : "InRealm: OFF");
            }}
            envSettings={envSettings}
            onChangeEnv={(updater) => setEnvSettings((prev) => updater(prev))}
            foamScale={foamScale}
            onChangeFoamScale={setFoamScale}
            sceneOffset={sceneOffset}
            onAdjustSceneOffset={(axis, delta) => {
              setSceneOffset((prev) => {
                const next = { ...prev, [axis]: Number((prev[axis] + delta).toFixed(2)) };
                if (selectedObjectId) {
                  commitPlacedObjects((objs) =>
                    objs.map((o) =>
                      o.instanceId === selectedObjectId
                        ? {
                            ...o,
                            x: o.x + (axis === "x" ? delta : 0),
                            y: o.y + (axis === "z" ? delta : 0),
                            z: o.z + (axis === "y" ? delta : 0),
                          }
                        : o,
                    ),
                  );
                }
                return next;
              });
            }}
            streamUrl={streamUrl}
            onChangeStreamUrl={setStreamUrl}
            streamPlaying={streamPlaying}
            onPlayStream={() => {
              const url = streamUrl.trim();
              if (!url) {
                setInteractionNotice("请先输入 Stream URL");
                return;
              }
              try {
                if (!streamAudioRef.current) {
                  streamAudioRef.current = new Audio();
                  streamAudioRef.current.crossOrigin = "anonymous";
                }
                const audio = streamAudioRef.current;
                audio.src = url;
                audio.volume = Math.max(0, Math.min(1, streamVolume / 1.5));
                void audio.play().then(
                  () => {
                    setStreamPlaying(true);
                    setInteractionNotice("🎵 Floor Radio Stream 已开始播放");
                  },
                  () => {
                    setStreamPlaying(false);
                    setInteractionNotice("⚠️ 浏览器拦截或音频流无法播放，请检查 URL");
                  },
                );
              } catch {
                setStreamPlaying(false);
              }
            }}
            onStopStream={() => {
              if (streamAudioRef.current) {
                streamAudioRef.current.pause();
                streamAudioRef.current.src = "";
              }
              setStreamPlaying(false);
              setInteractionNotice("🔇 Floor Radio Stream 已停止");
            }}
            streamVolume={streamVolume}
            onChangeStreamVolume={(vol) => {
              setStreamVolume(vol);
              if (streamAudioRef.current) {
                streamAudioRef.current.volume = Math.max(0, Math.min(1, vol / 1.5));
              }
            }}
            onSaveToScene={() => {
              envSettingsByWorldRef.current[worldId] = envSettings;
              setInteractionNotice("💾 已保存当前 Sky / Ocean / Filter / Stream 设置到场景");
            }}
            creatorModeEnabled={creatorModeEnabled}
            onOpenBuildFloater={() => setBuildFloaterOpen((o) => !o)}
            onOpenCreatorGlbPanel={() => openRightPanel("creator")}
            onExportEntireSkyboxGlb={async (includeTerrain: boolean) => {
              if (!sceneRef.current) {
                throw new Error("3D 场景尚未就绪");
              }
              const { blob, summary } = await exportEntireSkyboxToGlb({
                scene: sceneRef.current,
                worldTitle: title,
                includeTerrain,
              });
              const dlUrl = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = dlUrl;
              link.download = summary.fileName;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(dlUrl), 4000);
              const sizeMb = (summary.byteLength / (1024 * 1024)).toFixed(2);
              const msg = `已导出整个 Skybox：${summary.fileName}（${includeTerrain ? "含 0m 以上地面 · " : "不含地面 · "}${summary.objectCount} 个网格 · ${summary.textureCount} 张贴图 · ${sizeMb} MB）`;
              setInteractionNotice(`☁️ ${msg}`);
              return msg;
            }}
            onOpenObjectCatalog={() => openInventoryPanel("object")}
            onOpenLandEditor={() => {
              setLandPanelOpen(true);
              setLandEditMode(true);
            }}
            panoramaActive={slCameraMode === "alt-zoom"}
            onTogglePanorama={() => {
              if (slCameraMode === "alt-zoom") {
                setSlCameraMode("follow");
                setInteractionNotice("已退出全景模式，返回角色跟随视角");
              } else {
                const resetY = spaceTier === "sandbox" ? 130 : spaceTier === "anna" ? 75 : 32;
                const resetZ = spaceTier === "sandbox" ? 210 : spaceTier === "anna" ? 120 : 48;
                setAltZoomTarget({ x: 0, y: 1.5, z: 0 });
                setSlCameraMode("alt-zoom");
                setPanoramaZoomRequest({ factor: 1, resetPos: { x: 0, y: resetY, z: resetZ }, nonce: Date.now() });
                setInteractionNotice("🌐 已进入创造者 360° 全景模式，拖放环视、滚轮缩放");
              }
            }}
          />

          <CreatorMenuPanel
            open={creatorPanelOpen && showroomPerms.allowCreateObjects}
            onClose={() => setCreatorPanelOpen(false)}
            importedAssets={importedGlbAssets}
            placedGlbObjects={placedObjects.filter((o) => o.objectKind === "custom-glb")}
            selectedObjectId={selectedObjectId}
            onImportGlbUrl={handleImportGlbUrl}
            onPlaceImportedAsset={handlePlaceImportedGlb}
            onRemoveImportedAsset={handleRemoveImportedGlb}
            onSelectPlacedObject={(instanceId) => {
              setSelectedObjectId(instanceId);
              setInteractionNotice("已选中 GLB 模型，可在场景中拖拽或调整缩放旋转");
            }}
            onRemovePlacedObject={(instanceId) => {
              setPlacedObjects((prev) => prev.filter((o) => o.instanceId !== instanceId));
              setSelectedObjectId((cur) => (cur === instanceId ? null : cur));
            }}
            onOpenTopDownBuild={() => {
              const targetObj = placedObjects.find((o) => o.objectKind === "custom-glb") ?? placedObjects[0];
              if (targetObj) {
                setSelectedObjectId(targetObj.instanceId);
                setObjectEditMode("mobile-topdown");
                setTopDownBuildActive(true);
                setCreatorPanelOpen(false);
                setInteractionNotice("已进入 90° 顶视装修模式");
              } else {
                setInteractionNotice("请先导入并摆放一个 GLB 模型或家具");
              }
            }}
            onOpenLandEditor={() => {
              setCreatorPanelOpen(false);
              setLandPanelOpen(true);
              setLandEditMode(true);
            }}
            currentUserDisplayName={trustedSession?.displayName || "当前用户"}
            userOwnedItemCount={filterUserPlacedObjects(placedObjects, effectiveUserId).length}
            creatorModeEnabled={creatorModeEnabled}
            onToggleCreatorMode={(enabled) => {
              if (enabled && !isSignedIn) {
                setInteractionNotice("🔒 创造模式需要登录账号，请在首页登录后重试");
                return;
              }
              if (enabled && !isApprovedCreator(viewerRole) && !isCurrentSceneOwner) {
                setInteractionNotice("🔒 仅可在自己的土地上启用 Creator 权限，或提交提权申请由管理员审批");
                if (onApplyForCreator) onApplyForCreator();
                return;
              }
              if (isApprovedCreator(viewerRole)) {
                showroomStore.setCreatorModeActive(enabled);
              } else {
                setLandOwnerCreatorModeActive(enabled);
                setLandPanelOpen(enabled);
              }
              if (!enabled && slCameraMode === "alt-zoom") {
                setSlCameraMode("follow");
              }
              setInteractionNotice(enabled
                ? isApprovedCreator(viewerRole) ? "✨ 已开启创造者模式" : "🏡 已进入土地拥有者 Creator 模式"
                : "已关闭创造者模式");
            }}
            onCreateSlPrim={handleCreateSlPrim}
            panoramaActive={slCameraMode === "alt-zoom"}
            onTogglePanorama={() => {
              if (slCameraMode === "alt-zoom") {
                setSlCameraMode("follow");
                setInteractionNotice("已退出全景模式，返回角色跟随视角");
              } else {
                const resetY = spaceTier === "sandbox" ? 130 : spaceTier === "anna" ? 75 : 32;
                const resetZ = spaceTier === "sandbox" ? 210 : spaceTier === "anna" ? 120 : 48;
                setAltZoomTarget({ x: 0, y: 1.5, z: 0 });
                setSlCameraMode("alt-zoom");
                setPanoramaZoomRequest({ factor: 1, resetPos: { x: 0, y: resetY, z: resetZ }, nonce: Date.now() });
                setInteractionNotice("🌐 已进入创造者 360° 全景模式，拖放环视、滚轮缩放");
              }
            }}
            onZoomPanorama={(factor) => {
              setPanoramaZoomRequest({ factor, nonce: Date.now() });
            }}
            onResetPanorama={() => {
              const resetY = spaceTier === "sandbox" ? 130 : spaceTier === "anna" ? 75 : 32;
              const resetZ = spaceTier === "sandbox" ? 210 : spaceTier === "anna" ? 120 : 48;
              setAltZoomTarget({ x: 0, y: 1.5, z: 0 });
              setPanoramaZoomRequest({ factor: 1, resetPos: { x: 0, y: resetY, z: resetZ }, nonce: Date.now() });
            }}
            onExportUserBundleGlb={async () => {
              if (!sceneRef.current) {
                throw new Error("3D 场景尚未就绪");
              }
              const ownerName = trustedSession?.displayName || "creator";
              const { blob, summary } = await exportUserItemsAndTexturesToGlb({
                scene: sceneRef.current,
                placedObjects,
                ownerUserId: effectiveUserId,
                ownerDisplayName: ownerName,
              });
              const dlUrl = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = dlUrl;
              link.download = summary.fileName;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(dlUrl), 4000);
              const sizeMb = (summary.byteLength / (1024 * 1024)).toFixed(2);
              const msg = `已导出 ${summary.fileName}（${summary.objectCount} 个物品 · ${summary.textureCount} 张贴图 · ${sizeMb} MB）`;
              setInteractionNotice(`📦 ${msg}`);
              return msg;
            }}
            onExportEntireSkyboxGlb={async (includeTerrain: boolean) => {
              if (!sceneRef.current) {
                throw new Error("3D 场景尚未就绪");
              }
              const { blob, summary } = await exportEntireSkyboxToGlb({
                scene: sceneRef.current,
                worldTitle: title,
                includeTerrain,
              });
              const dlUrl = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = dlUrl;
              link.download = summary.fileName;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(dlUrl), 4000);
              const sizeMb = (summary.byteLength / (1024 * 1024)).toFixed(2);
              const msg = `已导出整个 Skybox：${summary.fileName}（${includeTerrain ? "含 0m 以上地面 · " : "不含地面 · "}${summary.objectCount} 个网格 · ${summary.textureCount} 张贴图 · ${sizeMb} MB）`;
              setInteractionNotice(`☁️ ${msg}`);
              return msg;
            }}
            customFilterPresets={customFilterPresets}
            activeCustomWorldFilterId={activeCustomWorldFilterId}
            activeCustomPhotoFilterId={activeCustomPhotoFilterId}
            onLivePreviewWorldParams={setLivePreviewWorldParams}
            onSaveCustomFilterPreset={(preset) => {
              setCustomFilterPresets((prev) => [preset, ...prev.filter((x) => x.id !== preset.id)]);
            }}
            onDeleteCustomFilterPreset={(presetId) => {
              setCustomFilterPresets((prev) => prev.filter((x) => x.id !== presetId));
              setActiveCustomWorldFilterId((cur) => (cur === presetId ? null : cur));
              setActiveCustomPhotoFilterId((cur) => (cur === presetId ? null : cur));
            }}
            onSelectCustomWorldFilter={(presetId) => {
              setActiveCustomWorldFilterId(presetId);
            }}
            onSelectCustomPhotoFilter={(presetId) => {
              setActiveCustomPhotoFilterId(presetId);
            }}
            onCaptureFilterThumbnail={() => {
              try {
                const canvas = document.querySelector("canvas");
                return canvas ? canvas.toDataURL("image/jpeg", 0.55) : undefined;
              } catch {
                return undefined;
              }
            }}
            onFilterNotice={setInteractionNotice}
            onOpenPublishPreflight={() => {
              const report = runCreatorPublishPreflight({
                title,
                visibility: worldVisibility,
                inviteCode: publishInviteCode,
                session: trustedSession,
                drawCalls: metrics.drawCalls,
                triangles: metrics.triangles,
                isMobileTier: isMobileLayout,
              });
              setPublishReport(report);
              setCreatorPanelOpen(false);
              setPublishModalOpen(true);
            }}
          />

          <LocalMapModal
            open={localMapOpen}
            onClose={() => setLocalMapOpen(false)}
            spaceLabel={title}
            terrainSize={activeTerrainSize}
            waterLevelY={activeWaterLevelY}
            avatarPos={{
              x: avatarPosRef.current.x,
              y: avatarPosRef.current.y,
              z: avatarPosRef.current.z,
            }}
            placedObjects={placedObjects}
            remotePeers={remoteMapPeers}
            sampleGroundHeight={sampleGroundHeight}
            onTeleportTo={(x, z) => {
              setTeleportRequest({ x, z, nonce: Date.now() });
              setInteractionNotice(`🗺️ 已传送至 (${x.toFixed(1)}, ${z.toFixed(1)})`);
            }}
          />

          <MiniMapFloater
            open={miniMapOpen}
            onClose={() => showroomStore.setMiniMapOpen(false)}
            spaceLabel={title}
            terrainSize={activeTerrainSize}
            waterLevelY={activeWaterLevelY}
            avatarPos={{
              x: avatarPosRef.current.x,
              y: avatarPosRef.current.y,
              z: avatarPosRef.current.z,
            }}
            placedObjects={placedObjects}
            remotePeers={remoteMapPeers}
            sampleGroundHeight={sampleGroundHeight}
            onTeleportTo={(x, z) => {
              setTeleportRequest({ x, z, nonce: Date.now() });
              setInteractionNotice(`🗺️ 小地图传送至 (${x.toFixed(1)}, ${z.toFixed(1)})`);
            }}
            onOpenWorldMap={() => setLocalMapOpen(true)}
          />

          {!isMobileTouch && (
            <BuildWorkspaceBar
              open={
                resolveActiveWorkspaceTab({
                  buildFloaterOpen: buildFloaterOpen && showroomPerms.allowCreateObjects,
                  landPanelOpen: landPanelOpen && canEditLand,
                  landSelectMode,
                  envPanelOpen: envPanelOpen && showroomPerms.allowEditEnvironment,
                  inRealmControlOpen: inRealmControlOpen && showroomPerms.allowEditEnvironment,
                  drawerTab: workspaceDrawerTab,
                }) !== null
              }
              activeTab={resolveActiveWorkspaceTab({
                buildFloaterOpen: buildFloaterOpen && showroomPerms.allowCreateObjects,
                landPanelOpen: landPanelOpen && canEditLand,
                landSelectMode,
                envPanelOpen: envPanelOpen && showroomPerms.allowEditEnvironment,
                inRealmControlOpen: inRealmControlOpen && showroomPerms.allowEditEnvironment,
                drawerTab: workspaceDrawerTab,
              })}
              permissions={{
                allowCreateObjects: showroomPerms.allowCreateObjects,
                allowModifyObjects: showroomPerms.allowModifyObjects,
                canEditLand,
                allowEditEnvironment: showroomPerms.allowEditEnvironment,
              }}
              roleLabel={
                showroomPerms.allowCreateObjects
                  ? "Creator"
                  : canEditLand
                    ? "Land Owner"
                    : "Guest"
              }
              selectedObjectName={
                placedObjects.find((o) => o.instanceId === selectedObjectId)?.name ?? null
              }
              multiSelectedCount={multiSelectedIds.length}
              canUndo={historyMeta.canUndo}
              canRedo={historyMeta.canRedo}
              lastUndoLabel={historyMeta.lastUndoLabel}
              lastRedoLabel={historyMeta.lastRedoLabel}
              dirtyCount={historyMeta.dirtyCount}
              lastSavedAt={historyMeta.lastSavedAt}
              inRealmControlOpen={inRealmControlOpen}
              onSelectTab={handleSelectWorkspaceTab}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSaveWorkspace={handleSaveWorkspace}
              onSaveToInRealm={
                sessionUserId &&
                (sessionRole === "creator" || sessionRole === "admin") &&
                !worldId.startsWith("demo-") &&
                !worldId.startsWith("sim-")
                  ? async () => {
                      try {
                        if (!sceneRef.current) throw new Error("3D 场景尚未就绪");
                        setInteractionNotice("正在导出并保存到 InRealm Viewer…");
                        const { blob, summary } = await exportEntireSkyboxToGlb({
                          scene: sceneRef.current,
                          worldTitle: title,
                          includeTerrain: true,
                        });
                        const saved = await saveImagoSceneToInRealm({
                          sourceSceneId: worldId,
                          title,
                          description,
                          visibility: visibility === "public" || visibility === "unlisted" ? visibility : "private",
                          sourceRevision: "current",
                          sceneManifest: manifest as unknown as Record<string, unknown>,
                          glb: blob,
                          fileName: summary.fileName,
                        });
                        setInteractionNotice(
                          `☁️ 已保存到 InRealm：${title} · Revision ${saved.revisionNumber} · ${saved.sceneId}`,
                        );
                      } catch (error) {
                        setInteractionNotice(
                          `保存到 InRealm 失败：${error instanceof Error ? error.message : String(error)}`,
                        );
                      }
                    }
                  : undefined
              }
              onToggleInRealmControl={() => setInRealmControlOpen((v) => !v)}
              onCloseWorkspace={handleCloseWorkspace}
              onImportGlb={() => {
                setWorkspaceDrawerTab(null);
                setBuildFloaterOpen(true);
                setUploadRequest((r) => r + 1);
              }}
              onImportSlXml={() => {
                setWorkspaceDrawerTab(null);
                setBuildFloaterOpen(true);
                setUploadRequest((r) => r + 1);
              }}
              onImportRawHeightmap={handleImportRawHeightmap}
              onExportHeightmapPng={handleExportHeightmap}
              onExportRawHeightmap={handleExportRawHeightmap}
              onExportOpenSimHeightmap={handleExportOpenSimHeightmap}
              primPlaceShape={primPlaceShape}
              primGridSnap={primGridSnap}
              onSelectPrimPlaceShape={(shape) => {
                setPrimPlaceShape(shape);
                setInteractionNotice(
                  shape
                    ? `🪄 点地创建模式：点击地面放置 ${shape}（按 Esc 退出）`
                    : "已退出点地创建模式",
                );
              }}
              onTogglePrimGridSnap={() => setPrimGridSnap((v) => !v)}
            />
          )}

          <LandEditorPanel
            open={landPanelOpen && canEditLand}
            onOpenAdvancedStudio={() => {
              setLandEditMode(false);
              setLandSelectMode(false);
              setTerrainStudioOpen(true);
            }}
            dimmedWhileEditing={landEditMode && (isSculpting || landCanvasTouching)}
            onClose={() => {
              setLandPanelOpen(false);
              setLandEditMode(false);
              setLandSelectMode(false);
            }}
            editMode={landEditMode && canEditLand}
            landSelectMode={landSelectMode}
            onToggleLandSelectMode={() => {
              const next = !landSelectMode;
              setLandSelectMode(next);
              if (next) setLandEditMode(false);
              setInteractionNotice(next ? "Select Land：在地形上拖拽框选地块。" : "已退出地块框选。");
            }}
            onToggleEditMode={() => {
              setLandSelectMode(false);
              const next = !landEditMode;
              setLandEditMode(next);
              if (next) {
                setAltZoomTarget(manifest.cameraTarget);
                setSlCameraMode("alt-zoom");
              }
            }}
            tool={terraformTool}
            onChangeTool={(nextTool) => {
              setLandSelectMode(false);
              setTerraformTool(nextTool);
              setLandEditMode(true);
              setAltZoomTarget(manifest.cameraTarget);
              setSlCameraMode("alt-zoom");
            }}
            brushRadius={brushRadius}
            onChangeBrushRadius={setBrushRadius}
            brushStrength={brushStrength}
            onChangeBrushStrength={setBrushStrength}
            preset={terrainPreset}
            onGeneratePreset={handleGenerateTerrain}
            onExportHeightmap={handleExportHeightmap}
            onExportRawHeightmap={handleExportRawHeightmap}
            onExportOpenSimHeightmap={handleExportOpenSimHeightmap}
            onImportRawHeightmap={handleImportRawHeightmap}
            layers={terrainLayers}
            elevationRanges={elevationRanges}
            onUpdateLayerPreset={handleUpdateLayerPreset}
            onUploadLayerTexture={handleUploadLayerTexture}
            onClearLayerCustomTexture={handleClearLayerCustomTexture}
            onUpdateLayerScale={handleUpdateLayerScale}
            onChangeElevationRanges={handleChangeElevationRanges}
            showParcels={showParcels}
            onToggleShowParcels={() => setShowParcels((s) => !s)}
            parcels={parcels}
            selectedParcelId={selectedParcelId}
            onSelectParcel={setSelectedParcelId}
            onUpdateParcel={handleUpdateParcel}
            ownerModeOnly={!showroomPerms.allowTerraform && landOwnerCreatorModeActive}
            onExitOwnerMode={() => {
              setLandOwnerCreatorModeActive(false);
              setLandPanelOpen(false);
              setLandEditMode(false);
              setLandSelectMode(false);
              setTerrainStudioOpen(false);
              setInteractionNotice("已退出土地拥有者 Creator 模式。");
            }}
            onSubdivideSelectedParcel={handleSubdivideSelectedParcel}
            onJoinSelectedParcel={handleJoinSelectedParcel}
            onAddParcelAccess={cloudParcelsReady ? handleAddParcelAccess : undefined}
            onRemoveParcelAccess={cloudParcelsReady ? handleRemoveParcelAccess : undefined}
            multiWater={multiWater}
            onUpdateMultiWater={setMultiWater}
          />

          <TerrainStudioModal
            open={terrainStudioOpen && canEditLand}
            onApplyPbrLayers={setTerrainLayers}
            pbrLayers={terrainLayers}
            elevationRanges={elevationRanges}
            onApplyElevationRanges={handleChangeElevationRanges}
            onClose={() => setTerrainStudioOpen(false)}
            simId={worldId}
            simTitle={title}
            terrainSize={activeTerrainSize}
            initialPreset={currentSceneRecord?.terrainPreset ?? initialTerrainPreset ?? "archipelago"}
            initialOceanEnabled={currentSceneRecord?.oceanEnabled ?? true}
            onSave={(studioHeights, studioResolution, seaLevel, generation) => {
              const frame = generation?.terrainFrame ?? { sizeMeters: activeTerrainSize, centerMeters: { x: 0, z: 0 } };
              const liveHeights = applyTerrainHeightfieldPatch(
                heightsRef.current,
                TERRAIN_RESOLUTION,
                activeTerrainSize,
                studioHeights,
                studioResolution,
                frame.sizeMeters,
                frame.centerMeters,
              );
              heightsRef.current = liveHeights;
              baseHeightsRef.current = new Float32Array(liveHeights);
              setTerrainPreset(generation?.preset ?? "archipelago");
              setTerrainSeed(generation?.seed ?? 20261221);
              setTerrainRevision((revision) => revision + 1);
              setEnvSettings((prev) => ({ ...prev, waterLevelY: seaLevel }));
              const isFullTerrainFrame = Math.abs(frame.sizeMeters - activeTerrainSize) < 0.01 &&
                Math.abs(frame.centerMeters.x) < 0.01 && Math.abs(frame.centerMeters.z) < 0.01;
              setInteractionNotice(
                isFullTerrainFrame
                  ? "已应用完整地形：" + (generation?.preset ?? "archipelago") + " · Seed " + (generation?.seed ?? 20261221) +
                    " · " + (generation?.islandCount ?? 8) + "岛 / " + (generation?.mountainRangeCount ?? 3) +
                    "山脉；高度数据已映射到当前查看器网格（" + TERRAIN_RESOLUTION + "×" + TERRAIN_RESOLUTION + "）"
                  : "已将局部地形补丁（" + frame.sizeMeters.toFixed(1) + "m，中心 " +
                    frame.centerMeters.x.toFixed(1) + ", " + frame.centerMeters.z.toFixed(1) +
                    "）合并到现有地形；补丁外区域保持不变。",
              );
            }}
          />

          <EnvironmentPanel
            open={envPanelOpen && showroomPerms.allowEditEnvironment}
            onClose={() => setEnvPanelOpen(false)}
            env={envSettings}
            customPresets={customEnvPresets}
            onSelectMood={handleSelectEnvMood}
            onUpdateEnv={handleUpdateEnv}
            onSaveCustomPreset={handleSaveCustomEnvPreset}
            onApplyCustomPreset={handleApplyCustomEnvPreset}
            onDeleteCustomPreset={handleDeleteCustomEnvPreset}
            scopeKey={worldId}
            onSaveSharedEnvironment={handleSaveSharedEnvironment}
          />

          <CameraControlsPanel
            open={cameraPanelOpen}
            onClose={() => setCameraPanelOpen(false)}
            cameraMode={slCameraMode}
            followPreset={followPreset}
            scriptedShot={scriptedShot}
            flycamSpeed={flycamSpeed}
            flycamSmoothing={flycamSmoothing}
            onChangeMode={(mode) => {
              setSlCameraMode(mode);
              if (mode === "alt-zoom") {
                setAltZoomTarget({
                  x: avatarPosRef.current.x,
                  y: avatarPosRef.current.y + 1.2,
                  z: avatarPosRef.current.z,
                });
              }
            }}
            onChangeFollowPreset={(preset) => {
              setFollowPreset(preset);
              setSlCameraMode("follow");
            }}
            onSelectScriptedShot={(shot) => {
              setScriptedShot(shot);
              setSlCameraMode("scripted");
            }}
            onChangeFlycamSpeed={setFlycamSpeed}
            onChangeFlycamSmoothing={setFlycamSmoothing}
            onResetCamera={() => {
              setSlCameraMode("follow");
              setFollowPreset("rear");
            }}
          />

          <ObjectEditPanel
            open={buildFloaterOpen && showroomPerms.allowCreateObjects}
            uploadRequest={uploadRequest}
            inventoryRequest={inventoryRequest}
            pbrEditRequest={pbrEditRequest}
            item={placedObjects.find((o) => o.instanceId === selectedObjectId) ?? null}
            canUndo={historyMeta.canUndo}
            canRedo={historyMeta.canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
            multiSelectedCount={multiSelectedIds.length}
            onAlignSelected={handleAlignSelected}
            onBatchDuplicate={handleBatchDuplicate}
            onBatchDelete={handleBatchDelete}
            onSurfaceSnap={handleSurfaceSnap}
            landImpactReport={sceneLandImpact}
            onCreateLightObject={handleCreateLightObject}
            onOpenSkyOceanPanel={() => setInRealmControlOpen((v) => !v)}
            hideWater={envSettings.waterMode === "off"}
            onChangeHideWater={(hidden) => setEnvSettings((previous) => {
              if (hidden) {
                if (previous.waterMode !== "off") waterModeBeforeHideRef.current = previous.waterMode;
                return { ...previous, waterMode: "off" };
              }
              return {
                ...previous,
                waterMode: previous.waterMode === "off" ? waterModeBeforeHideRef.current : previous.waterMode,
              };
            })}
            onOpenLandEditor={() => {
              setLandPanelOpen(true);
              setLandEditMode(true);
            }}
            onImportLocalMesh={handleImportLocalGlb}
            onRunInventoryScript={(objectId, entry) => {
              if (entry.kind !== "script" || entry.language !== "lsl") {
                setInteractionNotice("当前只支持运行 LSL；Lua 与 Mono/C# 执行器尚未接入。");
                return false;
              }
              const scriptId = `${objectId}:${entry.id}`;
              try {
                lslHostRef.current?.registerScript(scriptId, objectId, entry.source ?? "");
                setInteractionNotice(`▶ 已启动物体「${placedObjectsRef.current.find((obj) => obj.instanceId === objectId)?.name ?? "Object"}」中的 LSL 脚本：${entry.name}`);
                return true;
              } catch (error) {
                lslHostRef.current?.unregisterScript(scriptId);
                setInteractionNotice(`LSL 脚本启动失败：${error instanceof Error ? error.message : String(error)}`);
                return false;
              }
            }}
            onStopInventoryScript={(objectId, entry) => {
              lslHostRef.current?.unregisterScript(`${objectId}:${entry.id}`);
              setInteractionNotice(`■ 已停止脚本：${entry.name}`);
            }}
            onResetInventoryScript={(objectId, entry) => {
              try {
                const scriptId = `${objectId}:${entry.id}`;
                lslHostRef.current?.unregisterScript(scriptId);
                lslHostRef.current?.registerScript(scriptId, objectId, entry.source ?? "");
                setInteractionNotice(`↻ 已重置 LSL 脚本：${entry.name}`);
                return true;
              } catch (error) {
                lslHostRef.current?.unregisterScript(`${objectId}:${entry.id}`);
                setInteractionNotice(`LSL 脚本重置失败：${error instanceof Error ? error.message : String(error)}`);
                return false;
              }
            }}
            onOpenCreatorGlbPanel={() => openRightPanel("creator")}
            onExportEntireSkyboxGlb={async (includeTerrain: boolean) => {
              if (!sceneRef.current) {
                throw new Error("3D 场景尚未就绪");
              }
              const { blob, summary } = await exportEntireSkyboxToGlb({
                scene: sceneRef.current,
                worldTitle: title,
                includeTerrain,
              });
              const dlUrl = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = dlUrl;
              link.download = summary.fileName;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(dlUrl), 4000);
              const sizeMb = (summary.byteLength / (1024 * 1024)).toFixed(2);
              const msg = `已导出整个 Skybox：${summary.fileName}（${includeTerrain ? "含 0m 以上地面 · " : "不含地面 · "}${summary.objectCount} 个网格 · ${summary.textureCount} 张贴图 · ${sizeMb} MB）`;
              setInteractionNotice(`☁️ ${msg}`);
              return msg;
            }}
            onFocusCamera={() => {
              setSlCameraMode((m) => (m === "alt-zoom" ? "follow" : "alt-zoom"));
            }}
            interactionMode={objectEditMode}
            slGizmoMode={slGizmoMode}
            slGizmoSpace={slGizmoSpace}
            slGridSnap={slGridSnap}
            topDownActive={topDownBuildActive}
            isLifting={isLiftingObject}
            onChangeInteractionMode={(m) => {
              setObjectEditMode(m);
              setInteractionNotice(
                m === "sl"
                  ? "已切换为 PC 端三轴 Gizmo 编辑模式（支持右键选中物体）"
                  : "已切换为移动端 90° 顶视图手势模式",
              );
            }}
            onChangeSlGizmoMode={setSlGizmoMode}
            onChangeSlGizmoSpace={setSlGizmoSpace}
            onChangeSlGridSnap={setSlGridSnap}
            onToggleTopDown={() => {
              setTopDownBuildActive((prev) => {
                const next = !prev;
                if (!next) setIsLiftingObject(false);
                setInteractionNotice(
                  next
                    ? "已进入 90° 顶视图建造：直接拖拽平移 · 长按 0.3 秒上下升降"
                    : "已退出顶视图，返回跟随视角",
                );
                return next;
              });
            }}
            onUpdate={(patch) => {
              if (!selectedObjectId) return;
              const target = placedObjects.find((o) => o.instanceId === selectedObjectId);
              if (!target) return;
              if (!showroomStore.getState().permissions.allowModifyObjects) {
                setInteractionNotice("⛔ 无权限修改场景物体（需要修改权限）");
                return;
              }
              const isUnlockingOnly = Object.keys(patch).length === 1 && patch.locked === false;
              if (target.locked && !isUnlockingOnly) {
                setInteractionNotice("🔒 物体已锁定，请先解锁再编辑");
                return;
              }
              const nextObj = { ...target, ...patch };
              commitPlacedObjects((prev) =>
                prev.map((obj) => (obj.instanceId === selectedObjectId ? nextObj : obj)),
              );
              if (target.cloudInstanceId) {
                const q = new THREE.Quaternion().setFromEuler(
                  new THREE.Euler(nextObj.rotationX ?? 0, nextObj.rotationY ?? 0, nextObj.rotationZ ?? 0, "YXZ"),
                );
                const baseS = nextObj.scale ?? 1;
                void updateParcelDecorInstance(worldId, target.cloudInstanceId, {
                  position: [nextObj.x, nextObj.y + (nextObj.elevationOffset ?? 0), nextObj.z],
                  rotation: [q.x, q.y, q.z, q.w],
                  scale: [nextObj.scaleX ?? baseS, nextObj.scaleY ?? baseS, nextObj.scaleZ ?? baseS],
                }).catch(() => {});
              }
            }}
            onSnapToGround={() => {
              if (!selectedObjectId) return;
              const target = placedObjects.find((o) => o.instanceId === selectedObjectId);
              if (!target) return;
              if (!showroomStore.getState().permissions.allowModifyObjects) {
                setInteractionNotice("⛔ 无权限修改场景物体");
                return;
              }
              if (target.locked) {
                setInteractionNotice("🔒 物体已锁定，无法贴地对齐");
                return;
              }
              let glbSurfaceY = -Infinity;
              if (sceneRef.current) {
                const walkableMeshes = collectWalkableMeshes(sceneRef.current);
                if (walkableMeshes.length > 0) {
                  const topY = computeWalkableTopY(walkableMeshes);
                  const meshHit = sampleWalkableMeshGround(walkableMeshes, target.x, topY, target.z, topY);
                  if (meshHit) glbSurfaceY = meshHit.y;
                }
              }
              const snappedY = Number(Math.max(-0.5, sampleGroundHeight(target.x, target.z), glbSurfaceY).toFixed(2));
              commitPlacedObjects((prev) =>
                prev.map((obj) => {
                  if (obj.instanceId !== selectedObjectId) return obj;
                  return { ...obj, y: snappedY, elevationOffset: 0 };
                }),
              );
              if (target.cloudInstanceId) {
                void updateParcelDecorInstance(worldId, target.cloudInstanceId, {
                  position: [target.x, snappedY, target.z],
                }).catch(() => {});
              }
              setInteractionNotice("已磁吸贴地对齐（含 GLB 表面）");
            }}
            onDuplicate={() => {
              const target = placedObjects.find((o) => o.instanceId === selectedObjectId);
              if (!target) return;
              const canModifyObjects = showroomStore.getState().permissions.allowModifyObjects;
              if (target.locked || (!canModifyObjects && !target.anyoneCopy) || (target.perms?.copy === false && !target.anyoneCopy)) {
                setInteractionNotice("⛔ 此物体不可复制：需要创建/修改权限或开放「任何人可复制」");
                return;
              }
              const maxExtent = isInRealmCloudSceneRef.current ? 480 : Math.max(45, activeTerrainSizeRef.current * 0.5 - 1);
              const copy: PlacedWorldObject = {
                ...target,
                instanceId: `obj-${Date.now().toString(36)}`,
                cloudInstanceId: undefined,
                x: Math.min(maxExtent, target.x + 1.8),
                inventoryItems: target.inventoryItems ? getCopyableObjectInventoryItems(target.inventoryItems) : undefined,
              };
              commitPlacedObjects((prev) => [...prev, copy]);
              setSelectedObjectId(copy.instanceId);
              setMultiSelectedIds([copy.instanceId]);
              setInteractionNotice(`已复制物体: ${copy.name}`);
              if (target.cloudInstanceId) {
                void copyParcelDecorInstance(worldId, target.cloudInstanceId, [copy.x - target.x, 0, 0])
                  .then((created) => {
                    if (!created?.id) return;
                    setPlacedObjects((prev) =>
                      prev.map((o) => (o.instanceId === copy.instanceId ? { ...o, cloudInstanceId: created.id } : o)),
                    );
                  })
                  .catch(() => {});
              }
            }}
            onDelete={() => {
              if (!selectedObjectId) return;
              const target = placedObjects.find((o) => o.instanceId === selectedObjectId);
              if (!target) return;
              if (!showroomStore.getState().permissions.allowModifyObjects) {
                setInteractionNotice("⛔ 无权限删除场景物体");
                return;
              }
              if (target.locked) {
                setInteractionNotice("🔒 物体已锁定，请先解锁再删除");
                return;
              }
              commitPlacedObjects((prev) => prev.filter((o) => o.instanceId !== selectedObjectId));
              setSelectedObjectId(null);
              setMultiSelectedIds([]);
              setTopDownBuildActive(false);
              setIsLiftingObject(false);
              setInteractionNotice("已收回删除选中物体");
              if (target.cloudInstanceId) {
                void removeParcelDecorInstance(worldId, target.cloudInstanceId).catch(() => {});
              }
            }}
            selectedLinkpartName={selectedLinkpartName}
            onSelectLinkpart={setSelectedLinkpartName}
            allObjects={placedObjects}
            onLinkObject={handleLinkObject}
            onUnlinkAll={handleUnlinkAll}
            onUnlinkPart={handleUnlinkPart}
            onCreateSlPrim={handleCreateSlPrim}
            glbSubMeshes={selectedObjectId ? (glbSubMeshesById[selectedObjectId] ?? []) : []}
            onUnlinkGlbSubMesh={handleUnlinkGlbSubMesh}
            onUnlinkAllGlbSubMeshes={handleUnlinkAllGlbSubMeshes}
            onClose={() => {
              setBuildFloaterOpen(false);
              setSelectedObjectId(null);
              setSelectedLinkpartName(null);
              setTopDownBuildActive(false);
              setIsLiftingObject(false);
            }}
          />

          <SpaceAndSafetyPanel
            open={spacePanelOpen}
            onClose={() => setSpacePanelOpen(false)}
            spaceTier={spaceTier}
            instanceCode={`#${spaceTier.toUpperCase()}-4821`}
            privacy={instancePrivacy}
            mirrorMode={mirrorMode}
            safety={safetyShield}
            sleepMode={sleepMode}
            onTeleportSpaceTier={handleTeleportSpaceTier}
            onChangePrivacy={(next) => {
              setInstancePrivacy(next);
              setInteractionNotice(`房间实例权限已切换为: ${next}`);
            }}
            onCopyInviteLink={() => {
              const link = `${window.location.origin}/#/instance/${spaceTier}-4821?privacy=${instancePrivacy}`;
              navigator.clipboard?.writeText(link).catch(() => {});
              setInteractionNotice(`已复制邀请链接 (${instancePrivacy})`);
            }}
            onChangeMirrorMode={(next) => {
              setMirrorMode(next);
              setInteractionNotice(`互动落地镜已设为: ${next.toUpperCase()}`);
            }}
            onFocusMirrorView={() => {
              const mx = spaceTier === "private-land" ? 18 : 0;
              const mz = spaceTier === "private-land" ? -13.2 : 6.4;
              setMirrorMode((m) => (m === "off" ? "high" : m));
              triggerTeleport(mx, mz, "互动落地镜前", undefined, undefined, 0);
              setFollowPreset("rear");
            }}
            onUpdateSafety={setSafetyShield}
            onToggleSleepMode={handleToggleSleepMode}
            chatroomPolicy={chatroomPolicy}
            onUpdateChatroomPolicy={(next) => {
              handleUpdateChatroomPolicy(next);
              if (spaceTier === "chatroom") {
                setInstancePrivacy(
                  next.visibility === "public" ? "Public" : next.visibility === "allowlist" ? "Friends" : "Invite",
                );
              }
              setInteractionNotice(
                next.visibility === "private"
                  ? "🔒 Chatroom 已设为仅自己可见（防传送保护开启）"
                  : next.visibility === "allowlist"
                    ? `👥 Chatroom 已设为指定 ${next.allowedVisitors.length} 人可访问（防传送保护开启）`
                    : "🌐 Chatroom 已设为公开可访问（其他人仍无法直接传送到此空间）",
              );
            }}
          />

          {selectedPeerMenu && (() => {
            const isFriend = friendPeerIds.includes(selectedPeerMenu.userId);
            const isPendingFriend = pendingFriendIds.includes(selectedPeerMenu.userId);
            const radius = 82;
            const sectors = [
              {
                key: "profile",
                icon: "👤",
                label: "档案",
                angleDeg: -90,
                active: false,
                onClick: () => {
                  const peer = selectedPeerMenu;
                  setSelectedPeerMenu(null);
                  setSelectedPeerProfile(peer);
                },
              },
              {
                key: "dm",
                icon: "✉️",
                label: "私聊 (IM)",
                angleDeg: 150,
                active: false,
                onClick: () => {
                  const peer = selectedPeerMenu;
                  setSelectedPeerMenu(null);
                  setClickedPeerFocus({
                    name: peer.displayName,
                    landId: spaceTier,
                    x: peer.position[0],
                    y: peer.position[1],
                    z: peer.position[2],
                  });
                  setFocusPartnerFace(true);
                  setPureChatMode(false);
                  setChatPanelOpen(true);
                  setRequestedChatChannel({
                    id: "group",
                    partnerName: peer.displayName,
                    nonce: Date.now(),
                  });
                  setInteractionNotice(`🔒 已打开与「${peer.displayName}」的私聊，镜头已聚焦对方脸部`);
                },
              },
              {
                key: "friend",
                icon: isFriend ? "✅" : isPendingFriend ? "⏳" : "➕",
                label: isFriend ? "已是好友" : isPendingFriend ? "等待对方同意" : "加好友",
                angleDeg: 30,
                active: isFriend || isPendingFriend,
                onClick: () => {
                  handleFriendAction(selectedPeerMenu);
                },
              },
            ];
            return (
              <div
                className="avatar-radial-backdrop"
                role="presentation"
                onClick={() => setSelectedPeerMenu(null)}
              >
                <div
                  className="avatar-radial-ring"
                  role="menu"
                  aria-label={t("Avatar 环形菜单")}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="avatar-radial-title">{selectedPeerMenu.displayName}</div>
                  {sectors.map((item) => {
                    const rad = (item.angleDeg * Math.PI) / 180;
                    const tx = Math.cos(rad) * radius;
                    const ty = Math.sin(rad) * radius;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        className={item.active ? "avatar-radial-sector active" : "avatar-radial-sector"}
                        title={item.label}
                        aria-label={item.label}
                        style={{
                          transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px))`,
                        }}
                        onClick={item.onClick}
                      >
                        <span className="avatar-radial-icon" style={{ fontSize: 22 }}>{item.icon}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="avatar-radial-center"
                    onClick={() => setSelectedPeerMenu(null)}
                    aria-label="关闭菜单"
                    title="关闭菜单"
                  >
                    <span style={{ fontSize: 22, lineHeight: 1 }}>×</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {selfAvatarMenuOpen && (() => {
            const selfName = trustedSession?.displayName ?? "我的形象";
            const radius = 88;
            const sectors: Array<{
              key: string;
              icon: import("react").ReactNode;
              label: string;
              angleDeg: number;
              active?: boolean;
              onClick: () => void;
            }> =
              selfMenuMode === "viewpoint"
                ? [
                    {
                      key: "rear",
                      icon: (
                        <svg width="52" height="52" viewBox="3 2 22 24" style={{ display: "block" }} fill="none" aria-hidden="true">
                          <path d="M6.5 25c.8-4 4-6 7.5-6s6.7 2 7.5 6" fill="#475569" />
                          <circle cx="7.4" cy="13.2" r="1.7" fill="#fcd34d" />
                          <circle cx="20.6" cy="13.2" r="1.7" fill="#fcd34d" />
                          <path d="M7.5 12.5a6.5 6.5 0 1 1 13 0c0 4.2-2.6 7-6.5 7s-6.5-2.8-6.5-7Z" fill="#1e293b" stroke="#e2e8f0" strokeWidth="1.2" />
                          <path d="M9.5 10.5c1.8-2.2 7.2-2.2 9 0" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
                        </svg>
                      ),
                      label: "后视跟随（后脑勺）",
                      angleDeg: -90,
                      active: slCameraMode === "follow" && followPreset === "rear",
                      onClick: () => {
                        setSlCameraMode("follow");
                        setFollowPreset("rear");
                        setSelfAvatarMenuOpen(false);
                        setInteractionNotice("强制跟随 · 后视");
                      },
                    },
                    {
                      key: "side",
                      icon: (
                        <svg width="52" height="52" viewBox="3 2 22 24" style={{ display: "block" }} fill="none" aria-hidden="true">
                          <path d="M6.5 25c.8-3.8 3.6-5.5 7.2-5.5 3.2 0 5.5 1.8 6.3 5.5" fill="#475569" />
                          <path d="M10.5 6.2c4.2 0 7.2 2.4 7.7 5.5l1.6 2.1-1.5 1c-.2 2.1-1.7 3.8-4.1 4.2l-3.8-.2c-2.5-.8-3.8-3.1-3.8-6.1 0-3.8 1.5-6.5 3.9-6.5Z" fill="#fde68a" stroke="#e2e8f0" strokeWidth="1.1" />
                          <path d="M6.6 12.6c0-4 2.5-6.8 6.4-6.8 2.6 0 4.6 1.1 5.4 3.2-2.5-.2-4.4.8-5.6 2.7-.8 1.3-1.4 3.1-1.6 5.2-2.7-.3-4.6-2-4.6-4.3Z" fill="#1e293b" />
                          <circle cx="15.8" cy="11.8" r="1" fill="#0f172a" />
                        </svg>
                      ),
                      label: "侧视跟随（侧脸）",
                      angleDeg: -18,
                      active: slCameraMode === "follow" && followPreset === "side",
                      onClick: () => {
                        setSlCameraMode("follow");
                        setFollowPreset("side");
                        setSelfAvatarMenuOpen(false);
                        setInteractionNotice("强制跟随 · 侧视");
                      },
                    },
                    {
                      key: "front",
                      icon: (
                        <svg width="52" height="52" viewBox="3 2 22 24" style={{ display: "block" }} fill="none" aria-hidden="true">
                          <path d="M6.5 25c.8-4 4-6 7.5-6s6.7 2 7.5 6" fill="#475569" />
                          <circle cx="14" cy="12.8" r="6.3" fill="#fde68a" stroke="#e2e8f0" strokeWidth="1.1" />
                          <path d="M7.6 12.2c.4-3.7 3-6.1 6.4-6.1s6 2.4 6.4 6.1c-1.8-1.4-4-2-6.4-2s-4.6.6-6.4 2Z" fill="#1e293b" />
                          <circle cx="11.6" cy="12.9" r="1" fill="#0f172a" />
                          <circle cx="16.4" cy="12.9" r="1" fill="#0f172a" />
                          <path d="M12.2 15.6c.8.8 2.8.8 3.6 0" stroke="#0f172a" strokeWidth="1.2" strokeLinecap="round" />
                        </svg>
                      ),
                      label: "正视跟随（正脸）",
                      angleDeg: 54,
                      active: slCameraMode === "follow" && followPreset === "front",
                      onClick: () => {
                        setSlCameraMode("follow");
                        setFollowPreset("front");
                        setSelfAvatarMenuOpen(false);
                        setInteractionNotice("强制跟随 · 正视");
                      },
                    },
                    {
                      key: "free",
                      icon: "🌐",
                      label: "自由视角",
                      angleDeg: 126,
                      active: slCameraMode === "follow" && followPreset === "free",
                      onClick: () => {
                        setSlCameraMode("follow");
                        setFollowPreset("free");
                        setSelfAvatarMenuOpen(false);
                        setInteractionNotice("🌐 自由视角");
                      },
                    },
                    {
                      key: "mouselook",
                      icon: "👁️",
                      label: "第一人称",
                      angleDeg: 198,
                      active: slCameraMode === "mouselook",
                      onClick: () => {
                        setSlCameraMode("mouselook");
                        setSelfAvatarMenuOpen(false);
                        setInteractionNotice("👁️ 第一人称");
                      },
                    },
                  ]
                : [
                    {
                      key: "profile",
                      icon: "👤",
                      label: "档案",
                      angleDeg: -90,
                      onClick: () => {
                        setSelfAvatarMenuOpen(false);
                        setSelfProfileOpen(true);
                      },
                    },
                    {
                      key: "capture",
                      icon: "📸",
                      label: "拍照",
                      angleDeg: -18,
                      onClick: () => {
                        setSelfAvatarMenuOpen(false);
                        setSelfProfileOpen(false);
                        setActiveCaptureTab("photo");
                        setCapturePanelOpen(true);
                      },
                    },
                    {
                      key: "skin",
                      icon: "🎨",
                      label: "皮肤",
                      angleDeg: 54,
                      onClick: () => {
                        setSelfAvatarMenuOpen(false);
                        setSelfProfileOpen(false);
                        setAvatarStudioTabRequest({ tab: "style", nonce: Date.now() });
                        setAvatarStudioOpen(true);
                      },
                    },
                    {
                      key: "viewpoint",
                      icon: "👁️",
                      label: "视角",
                      angleDeg: 126,
                      onClick: () => {
                        setSelfMenuMode("viewpoint");
                      },
                    },
                    {
                      key: "body",
                      icon: "🧍",
                      label: "身材",
                      angleDeg: 198,
                      onClick: () => {
                        setSelfAvatarMenuOpen(false);
                        setSelfProfileOpen(false);
                        openFirestormAppearance("shape");
                      },
                    },
                  ];
            return (
              <div
                className="avatar-radial-backdrop"
                role="presentation"
                onClick={() => setSelfAvatarMenuOpen(false)}
              >
                <div
                  className="avatar-radial-ring"
                  role="menu"
                  aria-label={selfMenuMode === "viewpoint" ? "视角选择环形菜单" : "我的形象环形菜单"}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="avatar-radial-title">{selfMenuMode === "viewpoint" ? "👁️" : selfName}</div>
                  {sectors.map((item) => {
                    const rad = (item.angleDeg * Math.PI) / 180;
                    const tx = Math.cos(rad) * radius;
                    const ty = Math.sin(rad) * radius;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        className={item.active ? "avatar-radial-sector active" : "avatar-radial-sector"}
                        title={item.label}
                        aria-label={item.label}
                        style={{
                          transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px))`,
                        }}
                        onClick={item.onClick}
                      >
                        <span className="avatar-radial-icon" style={{ fontSize: 22 }}>{item.icon}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="avatar-radial-center"
                    onClick={() => setSelfAvatarMenuOpen(false)}
                    aria-label="关闭菜单"
                    title="关闭"
                  >
                    <span style={{ fontSize: 22, lineHeight: 1 }}>×</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {selfProfileOpen && (() => {
            const selfName = trustedSession?.displayName ?? "访客 (Me)";
            const selfHandle = trustedSession?.handle ?? "@guest";
            return (
              <div
                className="avatar-panel avatar-center-modal avatar-profile-large"
                role="dialog"
                aria-label="个人档案编辑"
                data-imago-window="self-profile"
                style={{
                  background: "rgba(15, 23, 34, 0.9)",
                  backdropFilter: "blur(14px)",
                }}
              >
                <div className="avatar-panel-header" style={{ marginBottom: 14 }}>
                  <strong style={{ fontSize: 16 }}>{t("👤 个人档案")}</strong>
                  <button
                    type="button"
                    className="filter"
                    onClick={() => setSelfProfileOpen(false)}
                    aria-label="关闭个人档案"
                  >
                    ×
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16 }}>
                  <label
                    title="点击更换个人头像"
                    style={{
                      position: "relative",
                      width: 80,
                      height: 80,
                      borderRadius: "50%",
                      background: "linear-gradient(135deg, #22d3ee, #0284c7)",
                      border: "2.5px solid rgba(103, 232, 249, 0.75)",
                      boxShadow: "0 8px 24px rgba(0, 0, 0, 0.42)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {selfAvatarPhoto ? (
                      <img
                        src={selfAvatarPhoto}
                        alt="个人头像"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">
                        <circle cx="32" cy="24" r="12" fill="#e0f2fe" />
                        <path d="M12 56c2-11 10-17 20-17s18 6 20 17" fill="#bae6fd" />
                      </svg>
                    )}
                    <span
                      style={{
                        position: "absolute",
                        inset: "auto 0 0 0",
                        background: "rgba(15, 23, 42, 0.72)",
                        color: "#e2e8f0",
                        fontSize: 10,
                        textAlign: "center",
                        padding: "2px 0",
                      }}
                    >
                      📷 换头像
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === "string") {
                            setSelfAvatarPhoto(reader.result);
                            try {
                              window.localStorage.setItem("world_self_avatar_photo_v1", reader.result);
                            } catch {
                              // ignore
                            }
                            setInteractionNotice("✅ 个人头像已更新");
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: 18, display: "block", color: "#f8fafc" }}>{selfName}</strong>
                    <div style={{ color: "#94a3b8", fontSize: 12, marginTop: 3 }}>
                      {selfHandle} · 🟢 在线
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "rgba(56, 189, 248, 0.16)",
                          border: "1px solid rgba(56, 189, 248, 0.35)",
                          color: "#bae6fd",
                        }}
                      >
                        身高 {(avatarBodyShape.heightScale * 100).toFixed(0)}%
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "rgba(99, 102, 241, 0.18)",
                          border: "1px solid rgba(129, 140, 248, 0.35)",
                          color: "#c7d2fe",
                        }}
                      >
                        {AVATAR_STYLE_SPECS[avatarStyle.style].label}
                      </span>
                    </div>
                  </div>
                </div>

                <label style={{ display: "block", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>
                  {t("个人介绍")}
                </label>
                <textarea
                  value={selfBio}
                  onChange={(e) => setSelfBio(e.target.value)}
                  rows={4}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    borderRadius: 12,
                    padding: "10px 12px",
                    border: "1px solid rgba(255,255,255,0.18)",
                    background: "rgba(10, 15, 22, 0.65)",
                    color: "#f8fafc",
                    fontSize: 13,
                    lineHeight: 1.5,
                    resize: "vertical",
                    marginBottom: 14,
                  }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="primary"
                    style={{ flex: 1, fontSize: 13, padding: "9px 12px" }}
                    onClick={() => {
                      try {
                        window.localStorage.setItem("world_self_bio_v1", selfBio);
                      } catch {
                        // ignore
                      }
                      setInteractionNotice("✅ 个人档案已保存");
                      setSelfProfileOpen(false);
                    }}
                  >
                    💾 保存档案
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 13, padding: "9px 12px" }}
                    onClick={() => {
                      setSelfProfileOpen(false);
                      openFirestormAppearance("shape");
                    }}
                  >
                    🧍 身材
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 13, padding: "9px 12px" }}
                    onClick={() => {
                      setSelfProfileOpen(false);
                      setAvatarStudioTabRequest({ tab: "style", nonce: Date.now() });
                      setAvatarStudioOpen(true);
                    }}
                  >
                    🎨 皮肤
                  </button>
                </div>
              </div>
            );
          })()}

          {selectedPeerProfile && (() => {
            const isFriend = friendPeerIds.includes(selectedPeerProfile.userId);
            const isPendingFriend = pendingFriendIds.includes(selectedPeerProfile.userId);
            return (
              <div
                className="avatar-panel avatar-center-modal avatar-profile-large"
                role="dialog"
                aria-label={t("Avatar 个人档案")}
                data-imago-window="peer-profile"
                style={{
                  background: "rgba(15, 23, 34, 0.9)",
                  backdropFilter: "blur(14px)",
                }}
              >
                <div className="avatar-panel-header" style={{ marginBottom: 14 }}>
                  <strong style={{ fontSize: 16 }}>{t("👤 个人档案")}</strong>
                  <button
                    type="button"
                    className="filter"
                    onClick={() => setSelectedPeerProfile(null)}
                    aria-label="关闭个人档案"
                  >
                    ×
                  </button>
                </div>

                {/* 信息栏：头像 + 昵称 + 个人介绍 */}
                <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 14 }}>
                  <div
                    style={{
                      position: "relative",
                      width: 76,
                      height: 76,
                      borderRadius: "50%",
                      background: `linear-gradient(135deg, ${selectedPeerProfile.accentColor}, #6366f1)`,
                      border: "2.5px solid rgba(255, 255, 255, 0.35)",
                      color: "#fff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      boxShadow: "0 8px 22px rgba(0,0,0,0.4)",
                    }}
                  >
                    <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
                      <circle cx="32" cy="24" r="12" fill="rgba(255,255,255,0.92)" />
                      <path d="M12 56c2-11 10-17 20-17s18 6 20 17" fill="rgba(255,255,255,0.82)" />
                    </svg>
                    <span
                      style={{
                        position: "absolute",
                        right: 2,
                        bottom: 2,
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        background: "#22c55e",
                        border: "2.5px solid #0f172a",
                      }}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fafc" }}>
                      {selectedPeerProfile.displayName}
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      🟢 在线 · {selectedPeerProfile.userId.startsWith("ai-") ? "你的 AI 朋友" : isFriend ? "已是好友" : isPendingFriend ? "已发送好友申请" : "当前空间访客"}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    background: "rgba(15, 23, 42, 0.55)",
                    border: "1px solid rgba(148, 163, 184, 0.22)",
                    borderRadius: 10,
                    padding: "8px 10px",
                    fontSize: 12,
                    lineHeight: 1.45,
                    color: "#e2e8f0",
                    marginBottom: 12,
                  }}
                >
                  <div style={{ fontSize: 10, color: "#94a3b8", marginBottom: 3 }}>{t("个人介绍")}</div>
                  {selectedPeerProfile.bio}
                  {isPendingFriend && (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: "1px dashed rgba(255,255,255,0.16)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 11,
                        color: "#fde68a",
                      }}
                    >
                      <span>⏳ 已发送好友申请，等待对方同意</span>
                      <button
                        type="button"
                        className="filter"
                        style={{ fontSize: 11, padding: "3px 8px" }}
                        onClick={() => acceptFriendRequest(selectedPeerProfile)}
                      >
                        模拟对方同意
                      </button>
                    </div>
                  )}
                </div>

                {/* 操作栏：私聊 / 邀请 / 加好友 */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  <button
                    type="button"
                    className="primary"
                    style={{ fontSize: 16, padding: "7px 6px" }}
                    title={t("私聊 (IM)")}
                    aria-label="私聊"
                    onClick={() => {
                      const peer = selectedPeerProfile;
                      setSelectedPeerProfile(null);
                      setClickedPeerFocus({
                        name: peer.displayName,
                        landId: spaceTier,
                        x: peer.position[0],
                        y: peer.position[1],
                        z: peer.position[2],
                      });
                      setFocusPartnerFace(true);
                      setPureChatMode(false);
                      setChatPanelOpen(true);
                      setRequestedChatChannel({
                        id: "group",
                        partnerName: peer.displayName,
                        nonce: Date.now(),
                      });
                      setInteractionNotice(`🔒 已打开与「${peer.displayName}」的私聊，镜头已聚焦对方脸部`);
                    }}
                  >
                    ✉️
                  </button>
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 16, padding: "7px 6px" }}
                    title="邀请"
                    aria-label="邀请"
                    onClick={() => {
                      const peer = selectedPeerProfile;
                      setSelectedPeerProfile(null);
                      setInteractionNotice(`📨 已向「${peer.displayName}」发送空间邀请`);
                    }}
                  >
                    📨
                  </button>
                  <button
                    type="button"
                    className={isFriend || isPendingFriend ? "filter active" : "filter"}
                    style={{ fontSize: 16, padding: "7px 6px" }}
                    title={isFriend ? "已是好友" : isPendingFriend ? "等待对方同意" : "加好友"}
                    aria-label={isFriend ? "已是好友" : isPendingFriend ? "等待对方同意" : "加好友"}
                    onClick={() => {
                      handleFriendAction(selectedPeerProfile);
                    }}
                  >
                    {isFriend ? "✅" : isPendingFriend ? "⏳" : "➕"}
                  </button>
                </div>
              </div>
            );
          })()}

          {createLandmarkOpen && (
            <div
              className="avatar-panel"
              data-imago-window="create-landmark"
              style={{
                top: 64,
                right: 14,
                maxWidth: 320,
                zIndex: "var(--z-floater)" as unknown as number,
                padding: 12,
              }}
              aria-label={t("Create Landmark")}
            >
              <div className="avatar-panel-header" style={{ marginBottom: 8 }}>
                <strong>{t("📍 创建当前位置地标")}</strong>
                <button
                  type="button"
                  className="filter"
                  onClick={() => setCreateLandmarkOpen(false)}
                  aria-label={t("Close landmark dialog")}
                >
                  ×
                </button>
              </div>
              <p className="muted" style={{ fontSize: 11, margin: "0 0 8px" }}>
                所在空间：{spaceTier === "chatroom" ? "🏠 我的房间" : spaceTier === "room" ? "🏠 Room 个人房间" : spaceTier === "town" ? "🏙️ Town 公开城镇" : "🏝️ Private Land 私人土地"} ·
                坐标 ({avatarPosRef.current.x.toFixed(1)}, {avatarPosRef.current.y.toFixed(1)}, {avatarPosRef.current.z.toFixed(1)})
              </p>
              <input
                type="text"
                className="auth-input"
                style={{ width: "100%", padding: "7px 9px", fontSize: 12, marginBottom: 8 }}
                value={createLandmarkName}
                onChange={(e) => setCreateLandmarkName(e.target.value)}
                placeholder="输入地标名称（如：房间落地镜前 / 广场喷泉）"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleSaveCurrentLandmark(createLandmarkName, true);
                    setCreateLandmarkOpen(false);
                  }
                }}
              />
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="primary"
                  style={{ flex: 1, fontSize: 12, padding: "6px 10px" }}
                  onClick={() => {
                    handleSaveCurrentLandmark(createLandmarkName, true);
                    setCreateLandmarkOpen(false);
                  }}
                >
                  保存并加入物品栏 → 地标
                </button>
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 12 }}
                  onClick={() => setCreateLandmarkOpen(false)}
                >
                  {t("取消")}
                </button>
              </div>
            </div>
          )}

          {shutterFlash && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(255,255,255,0.85)",
                pointerEvents: "none",
                zIndex: "var(--z-modal)" as unknown as number,
              }}
            />
          )}

          {captureCountdown !== null && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                zIndex: "var(--z-popover)" as unknown as number,
              }}
            >
              <span
                style={{
                  fontSize: 88,
                  fontWeight: 800,
                  color: "#ffffff",
                  textShadow: "0 4px 24px rgba(0,0,0,0.85)",
                }}
              >
                {captureCountdown}
              </span>
            </div>
          )}

          <MobileLobbyHome
            visible={isMobileLayout && mobileLobbyOpen && !pureChatMode}
            placeTitle={title}
            avatarStyle={avatarStyle.style}
            favorites={favorites}
            onTeleportFavorite={(fav) => {
              setMobileLobbyOpen(false);
              if (fav.category === "landmark") {
                handleTeleportSpaceTier(fav.spaceTier);
                triggerTeleport(fav.x, fav.z, fav.name, undefined, undefined, fav.y);
              } else {
                openInventoryPanel();
              }
            }}
            onPlayEnterWorld={(targetTier, openPanelAfter) => {
              setMobileLobbyOpen(false);
              if (targetTier && targetTier !== spaceTier) {
                handleTeleportSpaceTier(targetTier);
              }
              if (openPanelAfter) {
                openRightPanel(openPanelAfter);
              }
            }}
            onChangeAvatarStyle={(style) => {
              setAvatarStyle((prev) => ({ ...prev, style }));
              setInteractionNotice(`🎨 已切换 Avatar 画风：${style === "comic" ? "漫画卡通" : style === "semi-realistic" ? "半写实" : "写实皮肤"}`);
            }}
            onEnterPureChat={() => {
              setMobileLobbyOpen(false);
              setPureChatMode(true);
              setChatPanelOpen(true);
              setInteractionNotice("已切换至纯聊天省电界面（3D 渲染已暂停）");
            }}
          />

          <MobileTouchOverlay
            visible={isMobileLayout && !pureChatMode && !mobileLobbyOpen && !avatarStudioOpen && (!capturePanelOpen || activeCaptureTab === "video" || captureRecording.active)}
            videoJoystickOnly={capturePanelOpen && (activeCaptureTab === "video" || captureRecording.active)}
            onOpenViewpointMenu={() => {
              setSelfMenuMode("viewpoint");
              setSelfAvatarMenuOpen(true);
            }}
            dismissNonce={dismissPanelsNonce}
            acceptedFriends={acceptedFriends}
            onOpenPeerProfile={(peer) => {
              setSelectedPeerProfile({
                userId: peer.userId,
                displayName: peer.displayName,
                accentColor: peer.accentColor ?? (peer.isAi ? "#a855f7" : "#0ea5e9"),
                position: [0, 0, 0],
                bio:
                  peer.bio ??
                  (peer.isAi
                    ? "你的专属 AI 朋友 · 随时陪你聊天、探索世界与记录灵感。"
                    : "InRealm 好友 · 点击下方可发起私聊或空间邀请。"),
              });
            }}
            onOpenAvatarStudio={() => {
              setAvatarStudioOpen(true);
              setSlCameraMode("follow");
              setFollowPreset("front");
              setInteractionNotice("👗 已进入装扮形象模式（拖拽旋转观察 · 右侧镜子/补光/专家微调）");
            }}
            mobileInputRef={mobileInputRef}
            placeTitle={title}
            spaceTier={spaceTier}
            activePanel={
              chatPanelOpen
                ? "chat"
                : spacePanelOpen
                  ? "space"
                  : capturePanelOpen
                    ? "capture"
                    : envPanelOpen
                      ? "env"
                      : cameraPanelOpen
                        ? "camera"
                        : socialPanelOpen
                          ? socialPanelTab
                          : null
            }
            voiceLive={voiceLiveState.micLive}
            onVoiceLiveChange={(live) => setVoiceLiveState({ micLive: live })}
            onLocalChatEmit={(text) => {
              trackBehaviorEvent({ type: "social_interact", targetId: "local", kind: "chat", text });
              setLiveSubtitle(`💬 我：${text}`);
              window.setTimeout(() => setLiveSubtitle(null), 4500);
            }}
            topDownActive={topDownBuildActive}
            landEditActive={landEditMode}
            avatarStyle={avatarStyle.style}
            favorites={favorites}
            mirrorMode={mirrorMode}
            onSelectPanel={(panel) => openRightPanel(panel)}
            onEnterChatroom={() => handleTeleportSpaceTier("chatroom")}
            parcels={parcels}
            ownerDisplayName={trustedSession?.displayName ?? "访客"}
            chatroomPolicy={chatroomPolicy}
            onUpdateChatroomPolicy={(next) => {
              handleUpdateChatroomPolicy(next);
              if (spaceTier === "chatroom") {
                setInstancePrivacy(
                  next.visibility === "public" ? "Public" : next.visibility === "allowlist" ? "Friends" : "Invite",
                );
              }
              setInteractionNotice(
                next.visibility === "private"
                  ? "🔒 我的房间已设为仅自己可见（防传送保护开启）"
                  : next.visibility === "allowlist"
                    ? `👥 我的房间已设为指定 ${next.allowedVisitors.length} 人可访问（防传送保护开启）`
                    : "🌐 我的房间已设为公开可访问（其他人仍无法直接传送到此空间）",
              );
            }}
            onTeleportLandParcel={(parcel) => {
              const cx = (parcel.minX + parcel.maxX) / 2;
              const cz = (parcel.minZ + parcel.maxZ) / 2;
              triggerTeleport(cx, cz, parcel.name, "island", "private-land", 0);
            }}
            onUpdateLandParcel={handleUpdateParcel}
            onClaimLandParcel={(id) => {
              const ownerName = trustedSession?.displayName ?? "访客";
              handleUpdateParcel(id, { owner: ownerName, forSale: false });
              setInteractionNotice(`🏷️ 已认领土地，可在「地标 → 我的土地」中配置权限与传送`);
            }}
            safeModeEnabled={safetyShield.preset === "maximum"}
            personalSpaceBubble={safetyShield.personalSpaceBubble}
            onTogglePersonalSpaceBubble={(enabled) => {
              setSafetyShield((prev) => ({ ...prev, personalSpaceBubble: enabled }));
              setInteractionNotice(enabled ? "🫧 已开启个人空间防贴脸气泡" : "🫧 已关闭个人空间防贴脸气泡");
            }}
            onToggleMirror={() => {
              setMirrorMode((m) => (m === "off" ? "high" : "off"));
            }}
            onFocusMirrorView={() => {
              const mx = spaceTier === "private-land" ? 18 : 0;
              const mz = spaceTier === "private-land" ? -13.2 : 6.4;
              setMirrorMode((m) => (m === "off" ? "high" : m));
              triggerTeleport(mx, mz, "互动落地镜前", undefined, undefined, 0);
              setFollowPreset("rear");
            }}
            onTeleportFavorite={(fav) => {
              if (fav.category === "landmark") {
                handleTeleportSpaceTier(fav.spaceTier);
                triggerTeleport(fav.x, fav.z, fav.name, undefined, undefined, fav.y);
              } else {
                openInventoryPanel();
              }
            }}
            onTeleportPlace={(place) => {
              triggerTeleport(place.x, place.z, place.name, place.terrainPreset, place.spaceTier, place.y);
            }}
            worldFilter={envSettings.worldFilter ?? "none"}
            worldFilterStrength={envSettings.worldFilterStrength ?? 1.0}
            onChangeWorldFilterStrength={(worldFilterStrength) => handleUpdateEnv({ worldFilterStrength })}
            avatarFilterStrength={envSettings.avatarFilterStrength ?? 1.0}
            onChangeAvatarFilterStrength={(avatarFilterStrength) => handleUpdateEnv({ avatarFilterStrength })}
            autoExitRemainingSec={autoExitRemainingSec}
            onSetAutoExitMinutes={startAutoExitTimer}
            onChangeWorldFilter={(worldFilter) => {
              handleUpdateEnv({ worldFilter });
              const label = worldFilter === "manga" ? "📖 日本漫画" : worldFilter === "manga-color" ? "🎨 彩色日漫" : "🌐 原画";
              setInteractionNotice(`🎨 已切换世界滤镜：${label}`);
            }}
            onSwitchToDesktop={() => {
              setIsMobileLayout(false);
              setObjectEditMode("sl");
              setInteractionNotice("已切换回 💻 桌面端三轴模式");
            }}
            onQuickWave={() => {
              setAvatarGesture("wave");
              setInteractionNotice("👋 招手打招呼！");
              window.setTimeout(() => setAvatarGesture("idle"), 2400);
            }}
            onTriggerGesture={(gesture) => {
              const mapped = gesture === "clap" ? "dance" : gesture;
              setAvatarGesture(mapped);
              setInteractionNotice(mapped === "idle" ? "🔁 已重置角色姿态" : `✨ 触发动作：${mapped}`);
              if (mapped !== "idle") {
                window.setTimeout(() => setAvatarGesture("idle"), 2400);
              }
            }}
            onChangeAvatarStyle={(style) => {
              setAvatarStyle((prev) => ({ ...prev, style }));
              setInteractionNotice(`🎨 已切换 Avatar 画风：${style === "comic" ? "漫画卡通" : style === "semi-realistic" ? "半写实" : "写实皮肤"}`);
            }}
            onBookmarkLandmark={() => {
              const tierLabel = spaceTier === "chatroom" ? "我的房间" : spaceTier === "room" ? "我的房间" : spaceTier === "town" ? "海滨城镇" : spaceTier === "residential" ? "住宅区" : spaceTier === "sandbox" ? "Sandbox 1024㎡" : spaceTier === "anna" ? "Anna 独立地块" : "私人海岛";
              setCreateLandmarkName(`${tierLabel}打卡点`);
              setCreateLandmarkOpen(true);
            }}
            onOpenCreatorMenu={() => openRightPanel("creator")}
            onToggleLandEdit={() => {
              const next = !landPanelOpen;
              setLandPanelOpen(next);
              setLandEditMode(next);
            }}
            onToggleDecorate={() => {
              setObjectEditMode("mobile-topdown");
              if (topDownBuildActive) {
                setTopDownBuildActive(false);
                setInteractionNotice("已退出 90° 顶视装修，恢复跟随视角");
              } else {
                const targetObj = placedObjects[0];
                if (targetObj) {
                  setSelectedObjectId(targetObj.instanceId);
                  setTopDownBuildActive(true);
                  setInteractionNotice("已开启手机 90° 顶视装修：单指拖水平移动，长按 0.3s 自动倾斜升降");
                } else {
                  openInventoryPanel("object");
                  setInteractionNotice("请先从物品栏 → 物体 摆放一件家具，即可顶视装修");
                }
              }
            }}
            onRespawn={() => {
              handleTeleportSpaceTier(spaceTier);
              setInteractionNotice("📍 已回到当前世界出生点");
            }}
            onToggleSafeMode={(enabled) => {
              setSafetyShield((prev) => ({
                ...prev,
                preset: enabled ? "maximum" : "normal",
                muteStrangerAudio: enabled,
                blockStrangerShaders: enabled,
                blockStrangerParticles: enabled,
              }));
              setInteractionNotice(enabled ? "🛡️ 已开启 Safe Mode（陌生人语音与特效已屏蔽）" : "🛡️ 已关闭 Safe Mode");
            }}
            onEnterPureChat={() => {
              setPureChatMode(true);
              setChatPanelOpen(true);
              setInteractionNotice("已切换至纯聊天省电界面（3D 渲染已暂停）");
            }}
            onReturnToLobby={() => {
              setMobileLobbyOpen(true);
              setInteractionNotice("已返回 2D 竖屏大厅（点底部 PLAY 随时回到 3D）");
            }}
          />

          <CameraCapturePanel
            open={capturePanelOpen}
            isMobileLayout={isMobileLayout}
            activeFilterId={activeCaptureFilterId}
            onChangeFilterId={setActiveCaptureFilterId}
            studioLighting={studioLighting}
            onChangeStudioLighting={setStudioLighting}
            broadcastConfig={broadcastConfig}
            onChangeCaptureMode={setActiveCaptureTab}
            onChangeBroadcastConfig={setBroadcastConfig}
            cameraMode={slCameraMode}
            followPreset={followPreset}
            onChangeCameraAngle={(mode, preset) => {
              setSlCameraMode(mode);
              if (preset) setFollowPreset(preset);
              setInteractionNotice(
                mode === "mouselook"
                  ? "👁️ 已切至第一人称视角（可直接拖拽主画面环顾）"
                  : `🎥 已切至${preset === "front" ? "前视" : preset === "side" ? "侧视" : "后视"}镜头（可直接拖拽主画面旋转/滚轮缩放）`,
              );
            }}
            onApplyAnchorFrontCamera={() => {
              setSlCameraMode("follow");
              setFollowPreset("front");
              setInteractionNotice("👤 已切至主播正面近景机位（配合影棚打光与表情包库开播）");
            }}
            onClose={() => setCapturePanelOpen(false)}
            canvasContainerRef={canvasContainerRef}
            onCaptureDepthMap={captureDepthMap}
            onCapturePanorama={captureEquirectangularPanorama}
            onCaptureHighResolution={captureHighResolution}
            spaceTier={spaceTier}
            getAvatarCoords={() => ({
              x: avatarPosRef.current.x,
              y: avatarPosRef.current.y,
              z: avatarPosRef.current.z,
            })}
            onStatusNotice={setInteractionNotice}
            onRecordingStateChange={setCaptureRecording}
            onTriggerExpressionPack={(packId) => {
              if (!packId) {
                liveFaceStateRef.current = createEmptyVrmLiveFaceState();
                setAvatarExpression("neutral");
                setAvatarGesture("idle");
                setInteractionNotice("表情与动作已复位待机");
              } else {
                const foundPack = BUILTIN_EXPRESSION_PACKS.find((p) => p.id === packId);
                if (foundPack) {
                  liveFaceStateRef.current = getExpressionPackPeakFrame(foundPack);
                  setAvatarExpression(foundPack.expressionPreset);
                  setAvatarGesture(foundPack.gesture);
                  setInteractionNotice(`✨ 已应用表情包：${foundPack.name}`);
                }
              }
            }}
            onCountdownChange={setCaptureCountdown}
            onShutterFlash={() => {
              setShutterFlash(true);
              window.setTimeout(() => setShutterFlash(false), 160);
            }}
          />


          <AvatarStudioCaptureOverlay
            open={avatarStudioOpen}
            onClose={() => setAvatarStudioOpen(false)}
            requestedTab={avatarStudioTabRequest?.tab}
            requestedTabNonce={avatarStudioTabRequest?.nonce}
            avatarStyle={avatarStyle}
            onChangeAvatarStyle={setAvatarStyle}
            activeOutfitTheme={outfitTheme}
            equippedMakehumanIds={equippedMakehumanIds}
            bodyShape={avatarBodyShape}
            onChangeOutfitTheme={setOutfitTheme}
            baseOutfitEquipped={baseOutfitEquipped}
            onToggleBaseOutfit={handleToggleBaseOutfit}
            equippedAccessories={accessories}
            onToggleAccessory={handleToggleAccessory}
            nativeWearables={nativeWearables}
            hiddenVrmMeshIds={hiddenVrmMeshIds}
            onToggleNativeWearable={handleToggleNativeWearable}
            onUnequipAll={handleUnequipAll}
            expression={avatarExpression}
            onChangeExpression={setAvatarExpression}
            gesture={avatarGesture}
            onChangeGesture={setAvatarGesture}
            activeVrmUrl={vrmUrl}
            onSelectVrmUrl={handleSelectVrmUrl}
            mirrorMode={mirrorMode}
            onToggleMirror={() => setMirrorMode((m) => (m === "off" ? "high" : "off"))}
            studioLighting={studioLighting}
            onChangeStudioLighting={setStudioLighting}
            onStatusNotice={setInteractionNotice}
            onSaveSkin={(file, name) => handleCreateMakeHumanSkin(file, name)}
            onExportMakeHumanSkin={(id) => { void handleExportMakeHumanSkin(id); }}
            onImportMakeHumanSkin={(file) => { void handleImportMakeHumanSkin(file); }}
            savedCustomMakeHumanSkins={savedCustomMakeHumanSkins}
            onWearMakeHumanSkin={(id) => handleWearMakeHumanSkin(id)}
          />
          {buildSocialChatPanel()}

          {liveSubtitle && slCameraMode === "mouselook" && (
            <div className="live-subtitle-bar" role="status" aria-live="polite">
              {liveSubtitle}
            </div>
          )}



          <FavoritesAndSearchPanel
            open={socialPanelOpen}
            requestedFavCategory={requestedFavCategory}
            activeTab={socialPanelTab}
            onChangeTab={setSocialPanelTab}
            onClose={() => setSocialPanelOpen(false)}
            favorites={favorites}
            placedObjects={placedObjects}
            activeVrmUrl={vrmUrl}
            activeOutfitTheme={outfitTheme}
            baseOutfitEquipped={baseOutfitEquipped}
            equippedAccessories={accessories}
            equippedMakehumanIds={equippedMakehumanIds}
            nativeWearables={nativeWearables}
            hiddenVrmMeshIds={hiddenVrmMeshIds}
            onToggleBaseOutfit={handleToggleBaseOutfit}
            onToggleAccessory={handleToggleAccessory}
            onChangeOutfitTheme={setOutfitTheme}
            onToggleNativeWearable={handleToggleNativeWearable}
            onUnequipAll={handleUnequipAll}
            onApplyOutfitPreset={(preset) => {
              setVrmUrl(preset.vrmUrl);
              setBaseOutfitEquipped(preset.baseOutfitEquipped);
              setOutfitTheme(preset.outfitTheme);
              setAccessories(preset.accessories);
              setEquippedMakehumanIds(preset.makehumanIds);
              setInteractionNotice(`👗 已穿戴保存的穿搭「${preset.name}」`);
            }}
            onCaptureOutfitPreview={() =>
              isMobileTouch ? null : makeOutfitPreviewDataUrl(rendererRef.current?.domElement)
            }
            onCaptureLandmarkPreview={() =>
              isMobileTouch ? null : makeOutfitPreviewDataUrl(rendererRef.current?.domElement)
            }
            onApplyBody={handleApplyFavoriteBody}
            onApplyClothing={handleApplyFavoriteClothing}
            onRezObject={handleRezObject}
            onRezUnifiedDecor={handleRezUnifiedDecor}
            onRemovePlacedObject={(id) =>
              setPlacedObjects((prev) => prev.filter((item) => item.instanceId !== id))
            }
            onClearPlacedObjects={() => {
              setPlacedObjects([]);
              setSelectedObjectId(null);
              setInteractionNotice("已收回场景中全部已摆放物体");
            }}
            onOpenCreatorMenu={() => openRightPanel("creator")}
            onTeleportToLandmark={(x, z, label, preset) => triggerTeleport(x, z, label, preset)}
            onSaveCurrentLandmark={handleSaveCurrentLandmark}
            onSavePlaceAsLandmark={handleSavePlaceAsLandmark}
            onApplyTexture={handleApplyTerrainTextureFromInventory}
            onRemoveFavorite={handleRemoveFavoriteById}
            onPreviewPersonAvatar={handlePreviewPersonAvatar}
          />

          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {interactionNotice ?? ""}
          </div>
        </>
      )}

      {appearanceEditorMode && (
        <aside
          className="ir-appearance-floater"
          role="dialog"
          aria-modal="false"
          aria-label={appearanceEditorMode === "shape" ? t("Edit Shape") : t("Edit Skin")}
          data-imago-window="appearance-editor"
        >
          <div className="ir-docked-titlebar" data-imago-window-header>
            <div className="ir-appearance-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={appearanceEditorMode === "shape"}
                className={appearanceEditorMode === "shape" ? "ir-appearance-tab active" : "ir-appearance-tab"}
                onClick={() => setAppearanceEditorMode("shape")}
              >
                {t("Edit Shape")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={appearanceEditorMode === "skin"}
                className={appearanceEditorMode === "skin" ? "ir-appearance-tab active" : "ir-appearance-tab"}
                onClick={() => setAppearanceEditorMode("skin")}
              >
                {t("Edit Skin")}
              </button>
            </div>
            <button
              type="button"
              className="ir-docked-close"
              data-imago-window-close
              onClick={closeFirestormAppearance}
              aria-label={t("关闭外观编辑器")}
            >
              ✕
            </button>
          </div>
          <div className="ir-appearance-panes">
            <div style={{ display: appearanceEditorMode === "shape" ? "block" : "none" }}>
              <SlShapeEditorPanel active={appearanceEditorMode === "shape"} />
            </div>
            <div style={{ display: appearanceEditorMode === "skin" ? "block" : "none" }}>
              <SlSkinEditorPanel active={appearanceEditorMode === "skin"} />
            </div>
          </div>
        </aside>
      )}

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {dropPreview && (
        <div
          className="ir-rez-drop-marker"
          style={{ left: dropPreview.clientX, top: dropPreview.clientY }}
          aria-hidden="true"
        >
          <span className="ir-rez-drop-ring" />
          <span className="ir-rez-drop-coords">
            ({dropPreview.x.toFixed(1)}, {dropPreview.z.toFixed(1)}) · {t("松手放置")}
          </span>
        </div>
      )}
        </>
      )}
    </div>
  );
}
