import { mirrorKeyToVault } from "./localVaultSync";
import type { AvatarStyleConfig } from "../viewer/avatar/avatarStyleConverter";
import type { AvatarAccessoryId, OutfitThemeId } from "../viewer/avatar/freeAvatarCatalogue";
import type { FollowPreset, SlCameraMode } from "../viewer/camera/slCamera";
import type { CustomFilterPreset } from "../viewer/environment/customFilterPresets";
import type { EnvironmentSettings } from "../viewer/environment/environmentConfig";
import type { UnderwaterOpticalPresetId } from "../viewer/environment/waterM4M5";
import type { PhotoFilterId } from "../viewer/social/CameraCapturePanel";
import type { MirrorQualityMode } from "../viewer/social/InteractiveMirror";
import type { ImportedGlbAsset } from "../viewer/social/creatorGlbImport";
import type { PlacedWorldObject } from "../viewer/social/favoritesAndSearch";
import type {
  SafetyShieldConfig,
  SpaceTierId,
} from "../viewer/social/SpaceAndSafetyPanel";

export interface SavedAvatarPose {
  x: number;
  y: number;
  z: number;
  updatedAtIso: string;
}

export interface UserViewerPreferences {
  envSettings?: EnvironmentSettings;
  avatarStyle?: AvatarStyleConfig;
  outfitTheme?: OutfitThemeId;
  baseOutfitEquipped?: boolean;
  accessories?: AvatarAccessoryId[];
  slCameraMode?: SlCameraMode;
  followPreset?: FollowPreset;
  flycamSpeed?: number;
  flycamSmoothing?: number;
  safetyShield?: SafetyShieldConfig;
  mirrorMode?: MirrorQualityMode;
  activeCaptureFilterId?: PhotoFilterId;
  underwaterPreset?: UnderwaterOpticalPresetId;
  multiplayerEnabled?: boolean;
  spaceTier?: SpaceTierId;
  importedGlbAssets?: ImportedGlbAsset[];
  placedObjects?: PlacedWorldObject[];
  placedObjectsByWorld?: Record<string, PlacedWorldObject[]>;
  envSettingsByWorld?: Record<string, EnvironmentSettings>;
  lastAvatarPosByWorld?: Record<string, SavedAvatarPose>;
  customFilterPresets?: CustomFilterPreset[];
  activeCustomWorldFilterId?: string | null;
  activeCustomPhotoFilterId?: string | null;
  updatedAtIso?: string;
}

export const PREFS_KEY_PREFIX = "world_user_settings_v1:";
const LEGACY_THUMBS_KEY = "world_captured_thumbs_v1";

export function safeLocalStorageSetItem(key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, value);
    mirrorKeyToVault(key, value);
    return true;
  } catch {
    try {
      window.localStorage.removeItem(LEGACY_THUMBS_KEY);
      window.localStorage.setItem(key, value);
      mirrorKeyToVault(key, value);
      return true;
    } catch {
      return false;
    }
  }
}

function getPrefsStorageKey(userId?: string | null): string {
  const safeId = userId?.trim() || "guest";
  return `${PREFS_KEY_PREFIX}${safeId}`;
}

export function loadUserPreferences(userId?: string | null): UserViewerPreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getPrefsStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as UserViewerPreferences) : null;
  } catch {
    return null;
  }
}

export function saveUserPreferences(
  userId: string | null | undefined,
  prefs: UserViewerPreferences,
): void {
  if (typeof window === "undefined") return;
  const payload: UserViewerPreferences = {
    ...prefs,
    updatedAtIso: new Date().toISOString(),
  };
  safeLocalStorageSetItem(getPrefsStorageKey(userId), JSON.stringify(payload));
}
