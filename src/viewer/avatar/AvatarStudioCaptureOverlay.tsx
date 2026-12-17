import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import type { StudioLightingSettings } from "../social/CameraCapturePanel";
import type { AvatarStyleConfig } from "./avatarStyleConverter";
import type { CustomMakeHumanSkin } from "./customMakehumanSkinStore";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./freeAvatarCatalogue";

export type AvatarStudioTabId = "style" | "outfit" | "accessory" | "expression";

export interface AvatarStudioCaptureOverlayProps {
  open: boolean;
  onClose: () => void;
  avatarStyle: AvatarStyleConfig;
  onChangeAvatarStyle: (next: AvatarStyleConfig) => void;
  activeOutfitTheme: OutfitThemeId;
  equippedMakehumanIds: string[];
  bodyShape: { heightScale: number; widthScale: number };
  onChangeOutfitTheme: (theme: OutfitThemeId) => void;
  baseOutfitEquipped: boolean;
  onToggleBaseOutfit: () => void;
  equippedAccessories: AvatarAccessoryId[];
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  nativeWearables: VrmNativeWearableMesh[];
  hiddenVrmMeshIds: string[];
  onToggleNativeWearable: (id: string) => void;
  onUnequipAll: () => void;
  expression: AvatarExpressionPreset;
  onChangeExpression: (expr: AvatarExpressionPreset) => void;
  gesture: AvatarGesturePreset;
  onChangeGesture: (gesture: AvatarGesturePreset) => void;
  activeVrmUrl: string | null;
  onSelectVrmUrl: (url: string, label: string) => void;
  mirrorMode: MirrorQualityMode;
  onToggleMirror: () => void;
  studioLighting: StudioLightingSettings;
  onChangeStudioLighting: (next: StudioLightingSettings) => void;
  onStatusNotice?: (msg: string) => void;
  onUploadMakeHumanSkin?: (file: File) => void;
  onExportMakeHumanSkin?: (id: string) => void;
  onImportMakeHumanSkin?: (file: File) => void;
  savedCustomMakeHumanSkins?: CustomMakeHumanSkin[];
  onWearMakeHumanSkin?: (id: string) => void;
  requestedTab?: AvatarStudioTabId;
  requestedTabNonce?: number;
}

/**
 * Appearance entry point. The legacy style/outfit/expression controls have been
 * removed; this surface is reserved for the new Skin / Shape editor.
 */
export function AvatarStudioCaptureOverlay(props: AvatarStudioCaptureOverlayProps) {
  if (!props.open) return null;

  return (
    <div
      className="avatar-studio-overlay"
      role="region"
      aria-label="外观"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 42,
        pointerEvents: "none",
      }}
    >
      <button
        type="button"
        onClick={props.onClose}
        onPointerDown={(event) => event.stopPropagation()}
        style={{
          position: "fixed",
          top: "calc(12px + env(safe-area-inset-top, 0px))",
          left: 12,
          pointerEvents: "auto",
          padding: "8px 14px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.22)",
          background: "rgba(15, 23, 42, 0.82)",
          color: "#f8fafc",
          fontSize: 13,
          fontWeight: 700,
          cursor: "pointer",
        }}
      >
        ← 返回
      </button>
      <section
        aria-label="Skin 与 Shape 编辑器"
        style={{
          position: "fixed",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(560px, calc(100vw - 32px))",
          minHeight: 180,
          padding: 20,
          borderRadius: 16,
          border: "1px solid rgba(255,255,255,0.16)",
          background: "rgba(15, 23, 42, 0.82)",
          color: "#f8fafc",
          textAlign: "center",
          pointerEvents: "auto",
        }}
      >
        <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Skin / Shape</h2>
        <p style={{ margin: 0, color: "#cbd5e1", fontSize: 13 }}>
          旧版外观菜单已清空。新的皮肤贴图库、Skin 编辑与 Shape 编辑将在这里整合。
        </p>
      </section>
    </div>
  );
}
