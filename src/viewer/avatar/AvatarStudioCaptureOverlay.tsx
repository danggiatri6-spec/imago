import { useEffect, useMemo, useState } from "react";
import { t } from "../../i18n";
import type { CSSProperties } from "react";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import type { StudioLightingSettings } from "../social/CameraCapturePanel";
import type { AvatarStyleConfig } from "./avatarStyleConverter";
import type { CustomMakeHumanSkin } from "./customMakehumanSkinStore";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./freeAvatarCatalogue";
import { listSkinTextures, saveSkinTexture, type SkinTextureAsset } from "./skinTextureGalleryStore";
import { MAKEHUMAN_UV_STANDARD } from "./makehumanCatalogue";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { ColladaLoader } from "three/examples/jsm/loaders/ColladaLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { deleteShapeAsset, downloadShapeAsset, listShapeAssets, saveShapeAsset, validateShapeModelFile, type ShapeAsset, type ShapeModelStats } from "../../services/shapeCloudApi";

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
  onSaveSkin?: (file: File, name: string) => void | Promise<void>;
  requestedTab?: AvatarStudioTabId;
  requestedTabNonce?: number;
}

const panelStyle: CSSProperties = {
  border: "1px solid rgba(255,255,255,.13)",
  borderRadius: 12,
  background: "rgba(15,23,42,.72)",
  padding: 14,
};

export function AvatarStudioCaptureOverlay(props: AvatarStudioCaptureOverlayProps) {
  const [textures, setTextures] = useState<SkinTextureAsset[]>([]);
  const [selectedTextureId, setSelectedTextureId] = useState("");
  const [skinName, setSkinName] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [shapeFile, setShapeFile] = useState<File | null>(null);
  const [shapeName, setShapeName] = useState("");
  const [shapeStats, setShapeStats] = useState<ShapeModelStats | null>(null);
  const [savedShapes, setSavedShapes] = useState<ShapeAsset[]>([]);
  const [shapeBusy, setShapeBusy] = useState(false);
  const [shapeError, setShapeError] = useState("");

  const refreshShapes = async () => {
    setSavedShapes(await listShapeAssets());
  };

  const refreshTextures = async () => {
    const records = await listSkinTextures();
    setTextures(records);
    setSelectedTextureId((current) => current && records.some((item) => item.id === current) ? current : records[0]?.id ?? "");
  };

  useEffect(() => {
    if (!props.open) return;
    void refreshTextures().catch((error: unknown) => props.onStatusNotice?.(error instanceof Error ? error.message : t("Unable to load the texture library.")));
    void refreshShapes().catch((error: unknown) => props.onStatusNotice?.(error instanceof Error ? error.message : t("Unable to load the Shape library.")));
  }, [props.open]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const item of textures) next[item.id] = URL.createObjectURL(item.blob);
    setPreviewUrls(next);
    return () => Object.values(next).forEach((url) => URL.revokeObjectURL(url));
  }, [textures]);

  const selectedTexture = useMemo(
    () => textures.find((item) => item.id === selectedTextureId) ?? null,
    [textures, selectedTextureId],
  );

  if (!props.open) return null;

  const uploadTexture = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      await saveSkinTexture(file);
      await refreshTextures();
      props.onStatusNotice?.(t("Texture saved to the Textures library. No Skin was created or worn."));
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : t("Texture upload failed."));
    } finally {
      setBusy(false);
    }
  };

  const createSkin = async () => {
    if (!selectedTexture) {
      props.onStatusNotice?.(t("Select a texture from the Textures library first."));
      return;
    }
    const name = skinName.trim();
    if (!name || name.length > 120) {
      props.onStatusNotice?.(t("Enter a Skin name (1–120 characters)."));
      return;
    }
    const extension = selectedTexture.mimeType === "image/png" ? "png" : selectedTexture.mimeType === "image/jpeg" ? "jpg" : "webp";
    const file = new File([selectedTexture.blob], `skin-texture.${extension}`, { type: selectedTexture.mimeType });
    setBusy(true);
    try {
      if (!props.onSaveSkin) throw new Error(t("Skin save service is unavailable."));
      await props.onSaveSkin(file, name);
      setSkinName("");
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? `${t("Cloud Skin save failed:")} ${error.message}` : t("Cloud Skin save failed. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const skins = props.savedCustomMakeHumanSkins ?? [];

  const inspectShapeFile = async (file?: File) => {
    if (!file) return;
    setShapeBusy(true);
    setShapeError("");
    try {
      const format = validateShapeModelFile(file);
      let root: THREE.Object3D;
      if (format === "obj") {
        root = new OBJLoader().parse(await file.text());
      } else if (format === "dae") {
        root = new ColladaLoader().parse(await file.text(), "").scene;
      } else {
        const buffer = await file.arrayBuffer();
        const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          new GLTFLoader().parse(buffer, "", resolve, reject);
        });
        root = gltf.scene;
      }
      root.updateMatrixWorld(true);
      let meshCount = 0;
      let vertexCount = 0;
      let triangleCount = 0;
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        meshCount += 1;
        const position = mesh.geometry.getAttribute("position");
        if (position) vertexCount += position.count;
        const index = mesh.geometry.getIndex();
        triangleCount += index ? Math.floor(index.count / 3) : Math.floor((position?.count ?? 0) / 3);
      });
      if (meshCount < 1 || vertexCount < 1) throw new Error(t("No valid 3D meshes were found in the file."));
      setShapeFile(file);
      setShapeName(file.name.replace(/\.[^.]+$/, "") || "My Shape");
      setShapeStats({ meshCount, vertexCount, triangleCount });
      props.onStatusNotice?.(`${t("Model check complete:")} ${meshCount} ${t("meshes")}, ${vertexCount.toLocaleString()} ${t("vertices")}.`);
    } catch (error) {
      setShapeFile(null);
      setShapeStats(null);
      setShapeError(error instanceof Error ? error.message : t("Model import failed. Check the file format."));
    } finally {
      setShapeBusy(false);
    }
  };

  const saveImportedShape = async () => {
    if (!shapeFile || !shapeStats) return;
    setShapeBusy(true);
    try {
      await saveShapeAsset(shapeFile, shapeName, shapeStats);
      await refreshShapes();
      setShapeFile(null);
      setShapeStats(null);
      setShapeName("");
      props.onStatusNotice?.(t("Shape saved to Imago cloud My Shapes. It will not automatically replace or be worn by the current Avatar."));
    } catch (error) {
      setShapeError(error instanceof Error ? error.message : t("Shape save failed."));
    } finally {
      setShapeBusy(false);
    }
  };

  const exportShape = async (shape: ShapeAsset) => {
    try {
      await downloadShapeAsset(shape);
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : t("Cloud Shape download failed."));
    }
  };

  const removeShape = async (id: string) => {
    try {
      await deleteShapeAsset(id);
      await refreshShapes();
      props.onStatusNotice?.(t("Shape deleted from Imago cloud."));
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : t("Failed to delete Shape."));
    }
  };

  return (
    <div className="avatar-studio-overlay" role="region" aria-label={t("Appearance")} style={{ position: "fixed", inset: 0, zIndex: 42, pointerEvents: "none" }}>
      <button type="button" onClick={props.onClose} onPointerDown={(event) => event.stopPropagation()} style={{ position: "fixed", top: "calc(12px + env(safe-area-inset-top, 0px))", left: 12, pointerEvents: "auto", padding: "8px 14px", borderRadius: 999, border: "1px solid rgba(255,255,255,.22)", background: "rgba(15,23,42,.92)", color: "#f8fafc", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{t("← Back")}</button>
      <section aria-label={t("Skin & Shape Editor")} style={{ position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "min(920px,calc(100vw - 28px))", maxHeight: "min(86vh,900px)", overflowY: "auto", padding: 20, borderRadius: 16, border: "1px solid rgba(255,255,255,.16)", background: "rgba(8,15,30,.96)", color: "#f8fafc", pointerEvents: "auto", boxShadow: "0 24px 80px rgba(0,0,0,.45)" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Skin / Shape</h2>
        <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: 12 }}>{t("Uploading a source texture and creating a Skin are separate steps. A texture can be reused across multiple Skins.")}</p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14 }}>
          <div style={panelStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{t("Textures · Texture Library")}</h3>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: busy ? "wait" : "pointer", fontSize: 13, fontWeight: 700 }}>
              {busy ? t("Uploading…") : t("Upload Texture")}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { void uploadTexture(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
            </label>
            <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 12px" }}>{t("PNG / JPG / WEBP, 256–8192 px, up to 20 MB. Uploading does not automatically create or wear a Skin.")}</p>
            {textures.length === 0 ? <p style={{ color: "#94a3b8", fontSize: 13 }}>{t("The texture library is empty. Upload a skin texture first.")}</p> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(92px,1fr))", gap: 8 }}>
                {textures.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedTextureId(item.id)} aria-pressed={selectedTextureId === item.id} style={{ padding: 5, borderRadius: 9, border: selectedTextureId === item.id ? "2px solid #60a5fa" : "1px solid rgba(255,255,255,.15)", background: selectedTextureId === item.id ? "rgba(37,99,235,.2)" : "rgba(255,255,255,.04)", color: "#e2e8f0", textAlign: "left", cursor: "pointer" }}>
                    {previewUrls[item.id] ? <img src={previewUrls[item.id]} alt={item.name} style={{ display: "block", width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 5 }} /> : null}
                    <span style={{ display: "block", marginTop: 5, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                    <span style={{ display: "block", color: "#94a3b8", fontSize: 10 }}>{item.width}×{item.height}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={panelStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{t("Create Skin")}</h3>
            {selectedTexture ? <>
              {previewUrls[selectedTexture.id] ? <img src={previewUrls[selectedTexture.id]} alt={t("Selected texture preview")} style={{ width: "100%", maxHeight: 190, objectFit: "contain", background: "#0b1220", borderRadius: 8 }} /> : null}
              <p style={{ fontSize: 12, color: "#cbd5e1" }}>{t("Selected:")} {selectedTexture.name} ({selectedTexture.width}×{selectedTexture.height})</p>
              <label style={{ display: "block", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>{t("Skin Name")}</label>
              <input value={skinName} onChange={(event) => setSkinName(event.currentTarget.value)} maxLength={120} placeholder={t("Enter a Skin name")} style={{ boxSizing: "border-box", width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "#0f172a", color: "white" }} />
              <div style={{ margin: "12px 0", padding: 10, borderRadius: 8, background: "rgba(16,185,129,.1)", color: "#a7f3d0", fontSize: 12 }}>
                {t("UV check:")} {t("The file will declare")} <strong>{MAKEHUMAN_UV_STANDARD}</strong>, {t("matching the current MakeHuman Base Body UV standard. This validates the declared standard; it does not repair seams or remap UVs.")}
              </div>
              <button type="button" onClick={() => { void createSkin(); }} disabled={!skinName.trim() || busy} style={{ width: "100%", padding: "10px 14px", border: 0, borderRadius: 8, background: skinName.trim() ? "#059669" : "#475569", color: "white", fontWeight: 700, cursor: skinName.trim() ? "pointer" : "not-allowed" }}>{t("Save as .imskin")}</button>
            </> : <p style={{ color: "#94a3b8", fontSize: 13 }}>{t("Select a texture from the library on the left first.")}</p>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{t("My Skins · Saved Skins")}</h3>
          {skins.length === 0 ? <p style={{ margin: 0, color: "#94a3b8", fontSize: 13 }}>{t("No Skins saved yet. Saved .imskin files will appear here.")}</p> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 8 }}>
              {skins.map((skin) => <div key={skin.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 9, borderRadius: 8, background: "rgba(255,255,255,.05)" }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{skin.name}</div><div style={{ color: "#94a3b8", fontSize: 10 }}>{t("Saved .imskin file")}</div></div>
                <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                  <button type="button" onClick={() => props.onWearMakeHumanSkin?.(skin.id)} style={{ padding: "6px 9px", border: 0, borderRadius: 6, background: "#2563eb", color: "white", fontSize: 11 }}>Wear</button>
                  <button type="button" onClick={() => props.onExportMakeHumanSkin?.(skin.id)} style={{ padding: "6px 9px", border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", color: "white", fontSize: 11 }}>{t("Export")}</button>
                </div>
              </div>)}
            </div>
          )}
        </div>
        <div style={{ ...panelStyle, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{t("Shape · Import a Model and Save as Shape")}</h3>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: shapeBusy ? "wait" : "pointer", fontSize: 13, fontWeight: 700 }}>
            {shapeBusy ? t("Checking model…") : t("Import OBJ / DAE / GLB")}
            <input type="file" accept=".obj,.dae,.glb,model/obj,model/vnd.collada+xml,model/gltf-binary" disabled={shapeBusy} onChange={(event) => { void inspectShapeFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
          </label>
          <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 12px" }}>{t("Supports OBJ, DAE, and GLB up to 100 MB per file. Mesh data is checked after import before saving as a separate Shape asset.")}</p>
          {shapeError ? <p role="alert" style={{ color: "#fca5a5", fontSize: 12 }}>{shapeError}</p> : null}
          {shapeFile && shapeStats ? <div style={{ marginTop: 10, padding: 12, borderRadius: 9, background: "rgba(37,99,235,.12)", border: "1px solid rgba(96,165,250,.25)" }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{shapeFile.name}</div>
            <div style={{ color: "#94a3b8", fontSize: 11, margin: "5px 0 10px" }}>{shapeFile.size < 1024 * 1024 ? `${(shapeFile.size / 1024).toFixed(1)} KB` : `${(shapeFile.size / 1024 / 1024).toFixed(2)} MB`} · {shapeStats.meshCount} {t("meshes")} · {shapeStats.vertexCount.toLocaleString()} {t("vertices")} · {shapeStats.triangleCount.toLocaleString()} {t("triangles")}</div>
            <label style={{ display: "block", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>{t("Shape Name")}</label>
            <input value={shapeName} onChange={(event) => setShapeName(event.currentTarget.value)} maxLength={120} placeholder={t("Enter a Shape name")} style={{ boxSizing: "border-box", width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "#0f172a", color: "white" }} />
            <button type="button" onClick={() => void saveImportedShape()} disabled={shapeBusy || !shapeName.trim()} style={{ width: "100%", marginTop: 10, padding: "10px 14px", border: 0, borderRadius: 8, background: shapeName.trim() ? "#059669" : "#475569", color: "white", fontWeight: 700, cursor: shapeName.trim() ? "pointer" : "not-allowed" }}>{t("Save as Shape")}</button>
          </div> : null}
          <div style={{ marginTop: 14 }}>
            <h4 style={{ margin: "0 0 8px", fontSize: 13 }}>{t("My Shapes · Saved Shapes")}</h4>
            {savedShapes.length === 0 ? <p style={{ margin: 0, color: "#94a3b8", fontSize: 12 }}>{t("No Shapes saved yet.")}</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 8 }}>
              {savedShapes.map((shape) => <div key={shape.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 9, borderRadius: 8, background: "rgba(255,255,255,.05)" }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shape.name}</div><div style={{ color: "#94a3b8", fontSize: 10 }}>{shape.format.toUpperCase()} · {shape.meshCount} {t("meshes")} · {shape.vertexCount.toLocaleString()} {t("vertices")}</div></div>
                <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                  <button type="button" onClick={() => exportShape(shape)} style={{ padding: "6px 9px", border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", color: "white", fontSize: 11 }}>{t("Export")}</button>
                  <button type="button" onClick={() => void removeShape(shape.id)} style={{ padding: "6px 9px", border: "1px solid rgba(248,113,113,.35)", borderRadius: 6, background: "transparent", color: "#fca5a5", fontSize: 11 }}>{t("Delete")}</button>
                </div>
              </div>)}
            </div>}
          </div>
          <p style={{ color: "#94a3b8", fontSize: 11, margin: "12px 0 0" }}>{t("Shape files are stored in your Imago cloud asset library and are available across devices. External material and texture dependencies for OBJ / DAE are not packaged; use a self-contained GLB to preserve full materials.")}</p>
        </div>
      </section>
    </div>
  );
}
