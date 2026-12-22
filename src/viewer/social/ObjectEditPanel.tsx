import { t } from "../../i18n";
import { attachAccountCloudInventoryItem, createObjectCloudInventoryItem, deleteObjectCloudInventoryItem, listAccountCloudInventory, listObjectCloudInventory, transferObjectCloudInventoryItem, updateObjectCloudInventoryItem } from "../../services/inventoryCloudApi";
import { useEffect, useRef, useState } from "react";
import {
  CREATOR_LIGHT_CATALOG,
  SL_PRIM_CATALOG,
  type GlbSubMeshInfo,
  type PlacedLinkPart,
  type PlacedWorldObject,
  type ObjectInventoryItem,
  type ObjectScriptLanguage,
  type SlPrimParams,
} from "./favoritesAndSearch";
import {
  BASE_LAYER_OPTIONS,
  DEFAULT_OBJECT_MATERIAL_LAYERS,
  SL_GLTF_PBR_PRESETS,
  type ObjectMaterialLayers,
} from "./objectTextureEngine";
import type { SceneLandImpactReport } from "./sceneLandImpact";
import type { SlPrimShape } from "./slXmlObjectImport";
import { hasOpenSimExportPermission, setOpenSimExportPermission } from "./slObjectFlags";
import { applyObjectInventoryPermissions, buildInventoryProjectZip, createInventoryProjectFiles, createObjectInventoryItem, defaultScriptSource, filterObjectInventory, getCopyableObjectInventoryItems, isObjectInventoryItemCopyable, isObjectInventoryItemModifiable, scriptFileExtension } from "./objectInventory";
import type { ObjCompanionAssets } from "../assets/UniversalMeshModel";
import type {
  ObjectEditInteractionMode,
  SlGizmoMode,
  SlGizmoSpace,
} from "./PlacedObjectsLayer";

type SlEditTab = "general" | "object" | "features" | "texture" | "content";
type SlPrimaryTool = "focus" | "move" | "edit" | "create" | "land";
type SlMaterialSystem = "pbr" | "legacy";

export interface ObjectEditPanelProps {
  open?: boolean;
  uploadRequest?: number;
  inventoryRequest?: number;
  pbrEditRequest?: number;
  item: PlacedWorldObject | null;
  interactionMode: ObjectEditInteractionMode;
  slGizmoMode: SlGizmoMode;
  slGizmoSpace: SlGizmoSpace;
  slGridSnap: number | null;
  topDownActive: boolean;
  isLifting: boolean;
  onChangeInteractionMode: (mode: ObjectEditInteractionMode) => void;
  onChangeSlGizmoMode: (mode: SlGizmoMode) => void;
  onChangeSlGizmoSpace: (space: SlGizmoSpace) => void;
  onChangeSlGridSnap: (snap: number | null) => void;
  onToggleTopDown: () => void;
  onUpdate: (patch: Partial<PlacedWorldObject>) => void;
  onSnapToGround: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
  selectedLinkpartName?: string | null;
  onSelectLinkpart?: (name: string | null) => void;
  allObjects?: PlacedWorldObject[];
  onLinkObject?: (targetInstanceId: string) => void;
  onUnlinkAll?: () => void;
  onUnlinkPart?: (partId: string) => void;
  onCreateSlPrim?: (shape: SlPrimShape) => void;
  onCreateSketchPrism?: (width: number, depth: number, height: number, offsetDistance?: number) => void;
  sketchDrawActive?: boolean;
  sketchShape?: "rectangle" | "circle" | "polygon" | "line" | "arc";
  onSketchShapeChange?: (shape: "rectangle" | "circle" | "polygon" | "line" | "arc") => void;
  onToggleSketchDraw?: () => void;
  onSketchHeightChange?: (height: number) => void;
  sketchOffset?: number;
  onSketchOffsetChange?: (offset: number) => void;
  meshEditMode?: "object" | "vertex" | "edge" | "face";
  onMeshEditModeChange?: (mode: "object" | "vertex" | "edge" | "face") => void;
  selectedTopologyFaceIndex?: number | null;
  selectedTopologyVertexIndex?: number | null;
  selectedTopologyEdgeIndices?: [number, number] | null;
  onExtrudeSelectedFace?: (distance: number) => void;
  onInsetSelectedFace?: (ratio: number) => void;
  onDeleteSelectedFaceRegion?: () => void;
  onMoveSelectedVertex?: (delta: [number, number, number]) => void;
  onMoveSelectedEdge?: (delta: [number, number, number]) => void;
  onBevelSelectedEdge?: (amount: number) => void;
  onWeldSelectedMesh?: () => void;
  onCreateLightObject?: (kind: "point-light" | "spot-light" | "neon-strip") => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  multiSelectedCount?: number;
  onAlignSelected?: (mode: "x" | "z" | "y" | "dist-x") => void;
  onBatchDuplicate?: () => void;
  onBatchDelete?: () => void;
  onSurfaceSnap?: () => void;
  landImpactReport?: SceneLandImpactReport | null;
  onOpenLandEditor?: () => void;
  onOpenSkyOceanPanel?: () => void;
  hideWater?: boolean;
  onChangeHideWater?: (hidden: boolean) => void;
  onOpenCreatorGlbPanel?: () => void;
  onImportLocalMesh?: (file: File, companions?: ObjCompanionAssets) => void;
  onRunInventoryScript?: (objectId: string, entry: ObjectInventoryItem) => boolean;
  onStopInventoryScript?: (objectId: string, entry: ObjectInventoryItem) => void;
  onResetInventoryScript?: (objectId: string, entry: ObjectInventoryItem) => boolean;
  onExportEntireSkyboxGlb?: (includeTerrain: boolean) => Promise<string | void> | void;
  onFocusCamera?: () => void;
  glbSubMeshes?: GlbSubMeshInfo[];
  onUnlinkGlbSubMesh?: (meshName: string) => void;
  onUnlinkAllGlbSubMeshes?: () => void;
}

const SL_INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  background: "#d9dde3",
  color: "#111827",
  border: "1px solid #475569",
  borderRadius: 3,
  padding: "2px 5px",
  fontSize: 11,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  boxSizing: "border-box",
};

const SL_DARK_INPUT_STYLE: React.CSSProperties = {
  ...SL_INPUT_STYLE,
  background: "#262b33",
  color: "#e2e8f0",
  border: "1px solid #3f4754",
};

const SL_BTN_STYLE: React.CSSProperties = {
  background: "#353b45",
  color: "#e5e7eb",
  border: "1px solid #4b5563",
  borderRadius: 3,
  padding: "3px 6px",
  fontSize: 11,
  cursor: "pointer",
};

const SL_PANEL_BG: React.CSSProperties = {
  left: 16,
  right: "auto",
  width: 326,
  maxWidth: "calc(100vw - 24px)",
  maxHeight: "calc(100vh - 92px)",
  overflowY: "auto",
  background: "rgba(32, 35, 41, 0.96)",
  border: "1px solid #4b5563",
  borderRadius: 6,
  padding: "8px 10px 10px",
  color: "#e5e7eb",
  fontSize: 11,
  boxShadow: "0 14px 36px rgba(0,0,0,0.55)",
};

export function ObjectEditPanel({
  open = false,
  uploadRequest = 0,
  inventoryRequest = 0,
  pbrEditRequest = 0,
  item,
  interactionMode,
  slGizmoMode,
  slGizmoSpace,
  slGridSnap,
  topDownActive,
  onChangeInteractionMode,
  onChangeSlGizmoMode,
  onChangeSlGizmoSpace,
  onChangeSlGridSnap,
  onToggleTopDown,
  onUpdate,
  onSnapToGround,
  onDuplicate,
  onDelete,
  onClose,
  selectedLinkpartName = null,
  onSelectLinkpart,
  allObjects = [],
  onLinkObject,
  onUnlinkAll,
  onUnlinkPart,
  onCreateSlPrim,
  onCreateSketchPrism,
  sketchDrawActive = false,
  sketchShape = "rectangle",
  onSketchShapeChange,
  onToggleSketchDraw,
  onSketchHeightChange,
  sketchOffset = 0,
  onSketchOffsetChange,
  meshEditMode = "object",
  onMeshEditModeChange,
  selectedTopologyFaceIndex = null,
  selectedTopologyVertexIndex = null,
  selectedTopologyEdgeIndices = null,
  onExtrudeSelectedFace,
  onInsetSelectedFace,
  onDeleteSelectedFaceRegion,
  onMoveSelectedVertex,
  onMoveSelectedEdge,
  onBevelSelectedEdge,
  onWeldSelectedMesh,
  onCreateLightObject,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  multiSelectedCount = 0,
  onAlignSelected,
  onBatchDuplicate,
  onBatchDelete,
  landImpactReport = null,
  onOpenLandEditor,
  onOpenSkyOceanPanel,
  hideWater = false,
  onChangeHideWater,
  onOpenCreatorGlbPanel,
  onExportEntireSkyboxGlb,
  onRunInventoryScript,
  onStopInventoryScript,
  onResetInventoryScript,
  onFocusCamera,
}: ObjectEditPanelProps) {
  const [slTab, setSlTab] = useState<SlEditTab>("object");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const lastOpenedUploadRequestRef = useRef(0);
  const lastPbrEditRequestRef = useRef(0);
  useEffect(() => {
    if (uploadRequest > 0 || inventoryRequest > 0) setSlTab("content");
  }, [uploadRequest, inventoryRequest]);
  useEffect(() => {
    if (uploadRequest > 0 && uploadRequest !== lastOpenedUploadRequestRef.current && slTab === "content") {
      lastOpenedUploadRequestRef.current = uploadRequest;
      uploadInputRef.current?.click();
    }
  }, [uploadRequest, slTab]);
  useEffect(() => {
    if (pbrEditRequest <= 0 || pbrEditRequest === lastPbrEditRequestRef.current || !item) return;
    lastPbrEditRequestRef.current = pbrEditRequest;
    setSlTab("texture");
    if (item.materialSystem !== "pbr") onUpdate({ materialSystem: "pbr" });
  }, [pbrEditRequest, item?.instanceId]);

  const [slTool, setSlTool] = useState<SlPrimaryTool>(item ? "edit" : "create");
  const [sketchWidth, setSketchWidth] = useState("4");
  const [sketchDepth, setSketchDepth] = useState("4");
  const [sketchHeight, setSketchHeight] = useState("3");
  const [meshExtrudeDistance, setMeshExtrudeDistance] = useState("0.5");
  const [meshInsetRatio, setMeshInsetRatio] = useState("0.2");
  const [meshBevelAmount, setMeshBevelAmount] = useState("0.1");
  const [meshVertexDelta, setMeshVertexDelta] = useState<[string, string, string]>(["0", "0", "0"]);
  const [editLinkedMode, setEditLinkedMode] = useState(false);

  // Face-material clipboard is intentionally transient; applied face materials are persisted on the object.
  const [faceMaterialClipboard, setFaceMaterialClipboard] = useState<Partial<ObjectMaterialLayers> | null>(null);
  const [mediaUrlDraft, setMediaUrlDraft] = useState("");

  // Inventory selection/filter are transient; inventory contents themselves live on the object.
  const [contentFilter, setContentFilter] = useState("");
  const [selectedInventoryId, setSelectedInventoryId] = useState<string | null>(null);
  const [inventoryCloudSyncing, setInventoryCloudSyncing] = useState(false);
  const [inventoryCloudNotice, setInventoryCloudNotice] = useState("");
  const [batchCopyPermission, setBatchCopyPermission] = useState(true);
  const [batchModifyPermission, setBatchModifyPermission] = useState(true);
  const [batchTransferPermission, setBatchTransferPermission] = useState(false);
  const [inventoryRecipientEmail, setInventoryRecipientEmail] = useState("");
  const [accountInventoryOpen, setAccountInventoryOpen] = useState(false);
  const [accountInventoryItems, setAccountInventoryItems] = useState<ObjectInventoryItem[]>([]);
  const [accountInventoryLoading, setAccountInventoryLoading] = useState(false);
  const [exportIncludeTerrain, setExportIncludeTerrain] = useState(true);

  // Live numeric drafts for Position / Size / Rotation
  const [posDraft, setPosDraft] = useState({ x: "0.000", y: "0.000", z: "0.000" });
  const [sizeDraft, setSizeDraft] = useState({ x: "1.000", y: "1.000", z: "1.000" });
  const [rotDraft, setRotDraft] = useState({ x: "0.00", y: "0.00", z: "0.00" });

  const radToDegStr = (rad = 0) => (((rad * 180) / Math.PI + 360) % 360).toFixed(2);

  useEffect(() => {
    setSelectedInventoryId(null);
    setContentFilter("");
  }, [item?.instanceId]);

  useEffect(() => {
    const faceIndex = item?.selectedFaceIndex;
    setMediaUrlDraft(Number.isInteger(faceIndex) ? item?.mediaFaces?.[faceIndex as number]?.url ?? "" : "");
  }, [item?.instanceId, item?.selectedFaceIndex, item?.mediaFaces]);

  useEffect(() => {
    if (!item) return;
    setSlTool("edit");
    setPosDraft({ x: item.x.toFixed(3), y: item.y.toFixed(3), z: item.z.toFixed(3) });
    const base = item.scale ?? 1;
    setSizeDraft({
      x: (item.scaleX ?? base).toFixed(3),
      y: (item.scaleY ?? base).toFixed(3),
      z: (item.scaleZ ?? base).toFixed(3),
    });
    setRotDraft({
      x: radToDegStr(item.rotationX ?? 0),
      y: radToDegStr(item.rotationY),
      z: radToDegStr(item.rotationZ ?? 0),
    });
  }, [
    item?.instanceId,
    item?.x,
    item?.y,
    item?.z,
    item?.scale,
    item?.scaleX,
    item?.scaleY,
    item?.scaleZ,
    item?.rotationX,
    item?.rotationY,
    item?.rotationZ,
  ]);

  if (!open && !item) return null;

  const linkedParts: PlacedLinkPart[] = item?.linkedParts ?? [];
  const linkableTarget = item ? allObjects.find((o) => o.instanceId !== item.instanceId) : undefined;
  const perms = item?.perms ?? { modify: true, copy: true, transfer: true, export: false };
  const clickAction = item?.clickAction ?? "touch";
  const forSale = Boolean(item?.forSale);
  const salePrice = item?.salePrice ?? 10;
  const showInSearch = Boolean(item?.showInSearch);
  const shareGroup = Boolean(item?.shareGroup);
  const anyoneMove = Boolean(item?.anyoneMove);
  const anyoneCopy = Boolean(item?.anyoneCopy);
  const anyoneExport = Boolean(item?.anyoneExport) || hasOpenSimExportPermission(item?.everyonePermMask);
  const selectFaceMode = Boolean(item?.selectFaceMode);
  const stretchBothSides = Boolean(item?.stretchBothSides);
  const stretchTextures = item?.stretchTextures ?? true;
  const isPhysical = Boolean(item?.isPhysical);
  const isTemporary = Boolean(item?.isTemporary);
  const baseMatLayers: ObjectMaterialLayers = item?.materialLayers ?? DEFAULT_OBJECT_MATERIAL_LAYERS;
  const selectedFaceLayer = selectFaceMode && item?.selectedFaceIndex !== undefined
    ? item.selectedFaceMaterials?.[item.selectedFaceIndex]
    : undefined;
  const matLayers: ObjectMaterialLayers = { ...baseMatLayers, ...(selectedFaceLayer ?? {}) };
  const materialSystem: SlMaterialSystem = item?.materialSystem ?? "pbr";
  const pbrChannel = item?.pbrChannel ?? "complete";
  const mappingType = selectedFaceLayer?.mappingType ?? baseMatLayers.mappingType ?? item?.mappingType ?? "default";
  const objLi = item && landImpactReport ? landImpactReport.byObjectId[item.instanceId]?.landImpact ?? 1 : 0;

  const commitPos = (axis: "x" | "y" | "z", raw: string) => {
    setPosDraft((p) => ({ ...p, [axis]: raw }));
    const n = Number(raw);
    if (!item || !Number.isFinite(n)) return;
    onUpdate({ [axis]: n } as Partial<PlacedWorldObject>);
  };

  const commitSize = (axis: "x" | "y" | "z", raw: string) => {
    setSizeDraft((p) => ({ ...p, [axis]: raw }));
    const n = Number(raw);
    if (!item || !Number.isFinite(n)) return;
    const clamped = Math.max(0.01, Math.min(256, n));
    if (axis === "x") onUpdate({ scaleX: clamped });
    if (axis === "y") onUpdate({ scaleY: clamped });
    if (axis === "z") onUpdate({ scaleZ: clamped });
  };

  const commitRot = (axis: "x" | "y" | "z", raw: string) => {
    setRotDraft((p) => ({ ...p, [axis]: raw }));
    const deg = Number(raw);
    if (!item || !Number.isFinite(deg)) return;
    const rad = (deg * Math.PI) / 180;
    if (axis === "x") onUpdate({ rotationX: rad });
    if (axis === "y") onUpdate({ rotationY: rad });
    if (axis === "z") onUpdate({ rotationZ: rad });
  };

  const primParams = item?.slPrimParams ?? {};
  type PrimNumericKey = Exclude<keyof SlPrimParams, "hollowShape" | "sculptType" | "sculptMapDataUrl">;
  const updatePrimParam = (key: PrimNumericKey, value: number) => {
    if (!item || !Number.isFinite(value)) return;
    onUpdate({ slPrimParams: { ...primParams, [key]: value } });
  };
  const primNumberField = (
    label: string,
    key: PrimNumericKey,
    min: number,
    max: number,
    step: number,
    fallback = 0,
  ) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ color: "#cbd5e1" }}>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={!item}
        style={SL_INPUT_STYLE}
        value={primParams[key] ?? fallback}
        onChange={(e) => updatePrimParam(key, Math.max(min, Math.min(max, Number(e.target.value))))}
      />
    </label>
  );

  const updateMatLayer = (patch: Partial<ObjectMaterialLayers>) => {
    if (!item) return;
    if (selectFaceMode && Number.isInteger(item.selectedFaceIndex) && (item.selectedFaceIndex ?? -1) >= 0) {
      const faceIndex = item.selectedFaceIndex as number;
      onUpdate({
        selectedFaceMaterials: {
          ...(item.selectedFaceMaterials ?? {}),
          [faceIndex]: {
            ...(item.selectedFaceMaterials?.[faceIndex] ?? {}),
            ...patch,
          },
        },
      });
      return;
    }
    onUpdate({ materialLayers: { ...baseMatLayers, ...patch } });
  };

  const importPbrImage = (file: File, key: "customBaseDataUrl" | "customNormalDataUrl" | "customOrmDataUrl" | "customEmissiveDataUrl") => {
    if (!file.type.startsWith("image/") || file.size > 16 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") updateMatLayer({ [key]: reader.result } as Partial<ObjectMaterialLayers>);
    };
    reader.readAsDataURL(file);
  };

  const exportGltfMaterialAsset = () => {
    if (!item) return;
    const images: Array<{ uri: string }> = [];
    const textures: Array<{ source: number }> = [];
    const textureRef = (uri?: string) => {
      if (!uri) return undefined;
      const source = images.push({ uri }) - 1;
      const index = textures.push({ source }) - 1;
      return {
        index,
        extensions: {
          KHR_texture_transform: {
            offset: [matLayers.uvOffsetU ?? 0, matLayers.uvOffsetV ?? 0],
            scale: [matLayers.repeatU ?? matLayers.repeat ?? 1, matLayers.repeatV ?? matLayers.repeat ?? 1],
            rotation: (matLayers.uvRotationDeg * Math.PI) / 180,
          },
        },
      };
    };
    const baseTexture = textureRef(matLayers.customBaseDataUrl);
    const ormTexture = textureRef(matLayers.customOrmDataUrl);
    const normalTexture = textureRef(matLayers.customNormalDataUrl);
    const emissiveTexture = textureRef(matLayers.customEmissiveDataUrl);
    const hex = (value: string) => {
      const raw = value.replace("#", "");
      return [0, 2, 4].map((offset) => parseInt(raw.slice(offset, offset + 2), 16) / 255);
    };
    const gltfMaterial = {
      name: item.name + " Material",
      pbrMetallicRoughness: {
        baseColorFactor: [...hex(matLayers.baseColorHex ?? item.accentHex), matLayers.opacity],
        metallicFactor: matLayers.metalness,
        roughnessFactor: matLayers.roughness,
        ...(baseTexture ? { baseColorTexture: baseTexture } : {}),
        ...(ormTexture ? { metallicRoughnessTexture: ormTexture } : {}),
      },
      ...(normalTexture ? { normalTexture } : {}),
      ...(ormTexture ? { occlusionTexture: { ...ormTexture, strength: matLayers.aoIntensity } } : {}),
      emissiveFactor: hex(matLayers.emissiveColor),
      ...(emissiveTexture ? { emissiveTexture } : {}),
      alphaMode: matLayers.opacity < 0.99 ? "BLEND" : "OPAQUE",
      extras: {
        imago: {
          version: 1,
          materialSystem: "pbr",
          mappingType,
          layers: matLayers,
          legacy: { specularColor: matLayers.legacySpecularColor ?? "#777777", shininess: matLayers.legacyShininess ?? 30 },
        },
      },
    };
    const gltfDocument = { asset: { version: "2.0", generator: "Imago Material Asset" }, extensionsUsed: ["KHR_texture_transform"], materials: [gltfMaterial], textures, images };
    const blob = new Blob([JSON.stringify(gltfDocument, null, 2)], { type: "model/gltf+json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (item.name || "material").replace(/[^a-z0-9-_]+/gi, "_") + ".material.gltf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importGltfMaterialAsset = async (file: File) => {
    if (!item || file.size > 24 * 1024 * 1024) return;
    try {
      const document = JSON.parse(await file.text()) as {
        materials?: Array<Record<string, any>>;
        textures?: Array<{ source?: number }>;
        images?: Array<{ uri?: string }>;
      };
      const material = document.materials?.[0];
      if (!material) throw new Error("No material found");
      const extras = material.extras?.imago;
      const pbr = material.pbrMetallicRoughness ?? {};
      const resolveTexture = (ref: { index?: number } | undefined) => {
        const source = ref?.index === undefined ? undefined : document.textures?.[ref.index]?.source;
        const uri = source === undefined ? undefined : document.images?.[source]?.uri;
        return uri?.startsWith("data:image/") ? uri : undefined;
      };
      const baseColor = pbr.baseColorFactor ?? [1, 1, 1, 1];
      const toHex = (rgb: number[]) => "#" + rgb.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
      const uvTransform = pbr.baseColorTexture?.extensions?.KHR_texture_transform ?? {};
      const uvScale = uvTransform.scale ?? [1, 1];
      const uvOffset = uvTransform.offset ?? [0, 0];
      const importedLayers = extras?.layers ?? {
        ...DEFAULT_OBJECT_MATERIAL_LAYERS,
        opacity: baseColor[3] ?? 1,
        metalness: pbr.metallicFactor ?? 0,
        roughness: pbr.roughnessFactor ?? 0.5,
        emissiveColor: toHex(material.emissiveFactor ?? [0, 0, 0]),
        customBaseDataUrl: resolveTexture(pbr.baseColorTexture),
        customOrmDataUrl: resolveTexture(pbr.metallicRoughnessTexture),
        customNormalDataUrl: resolveTexture(material.normalTexture),
        customEmissiveDataUrl: resolveTexture(material.emissiveTexture),
        repeatU: uvScale[0],
        repeatV: uvScale[1],
        uvOffsetU: uvOffset[0],
        uvOffsetV: uvOffset[1],
        uvRotationDeg: ((uvTransform.rotation ?? 0) * 180) / Math.PI,
        mappingType: extras?.mappingType ?? "default",
      };
      if (selectFaceMode && Number.isInteger(item.selectedFaceIndex)) {
        updateMatLayer({
          ...importedLayers,
          ...(material.pbrMetallicRoughness?.baseColorFactor ? { baseColorHex: toHex(baseColor) } : {}),
          ...(extras?.mappingType ? { mappingType: extras.mappingType as "default" | "planar" } : {}),
        });
        onUpdate({ materialSystem: "pbr" });
      } else {
        onUpdate({
          materialSystem: "pbr",
          materialLayers: { ...DEFAULT_OBJECT_MATERIAL_LAYERS, ...importedLayers, ...(extras?.mappingType ? { mappingType: extras.mappingType as "default" | "planar" } : {}) },
          ...(material.pbrMetallicRoughness?.baseColorFactor ? { accentHex: toHex(baseColor) } : {}),
        });
      }
    } catch {
      window.alert("无法读取此 glTF 材质文件。");
    }
  };

  const resetCurrentMaterial = () => {
    if (!item) return;
    if (selectFaceMode && Number.isInteger(item.selectedFaceIndex) && (item.selectedFaceIndex ?? -1) >= 0) {
      const next = { ...(item.selectedFaceMaterials ?? {}) };
      delete next[item.selectedFaceIndex!];
      onUpdate({ selectedFaceMaterials: next });
    } else {
      onUpdate({ materialLayers: DEFAULT_OBJECT_MATERIAL_LAYERS });
    }
  };

  const inventoryItems = item?.inventoryItems ?? [];
  const selectedInventoryItem = inventoryItems.find((entry) => entry.id === selectedInventoryId) ?? null;
  const filteredContents = filterObjectInventory(inventoryItems, contentFilter);
  const canModifyObjectInventory = item?.perms?.modify !== false;
  const canEditSelectedInventory = !!selectedInventoryItem && isObjectInventoryItemModifiable(selectedInventoryItem);
  const copyableInventoryItems = getCopyableObjectInventoryItems(inventoryItems);
  const updateInventory = (next: ObjectInventoryItem[], systemUpdate = false) => {
    if (!canModifyObjectInventory && !systemUpdate) return;
    onUpdate({ inventoryItems: next });
  };
  const syncInventoryToCloud = async () => {
    if (!item || !canModifyObjectInventory || inventoryCloudSyncing) return;
    setInventoryCloudSyncing(true);
    setInventoryCloudNotice("");
    try {
      const remoteItems = await listObjectCloudInventory(item.instanceId);
      const remoteById = new Map(remoteItems.map((entry) => [entry.id, entry]));
      const localIds = new Set(inventoryItems.map((entry) => entry.id));
      const synced: ObjectInventoryItem[] = [...inventoryItems];
      for (let index = 0; index < inventoryItems.length; index += 1) {
        const localItem = inventoryItems[index]!;
        const remoteItem = remoteById.get(localItem.id);
        if (remoteItem) {
          synced[index] = await updateObjectCloudInventoryItem(remoteItem.id, localItem);
        } else {
          synced[index] = await createObjectCloudInventoryItem(item.instanceId, localItem);
          // Persist each newly assigned server ID immediately so a later failure can be retried safely.
          updateInventory([...synced, ...inventoryItems.slice(index + 1)]);
        }
      }
      for (const remoteItem of remoteItems) {
        if (!localIds.has(remoteItem.id)) synced.push(remoteItem);
      }
      updateInventory(synced);
      setInventoryCloudNotice(`云端同步完成：${synced.length} 项。`);
    } catch (error) {
      setInventoryCloudNotice(`云端同步失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setInventoryCloudSyncing(false);
    }
  };
  const openAccountInventory = async () => {
    if (accountInventoryLoading) return;
    setAccountInventoryOpen(true);
    setAccountInventoryLoading(true);
    setInventoryCloudNotice("");
    try {
      setAccountInventoryItems(await listAccountCloudInventory());
    } catch (error) {
      setInventoryCloudNotice(`账户库存读取失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setAccountInventoryLoading(false);
    }
  };
  const attachAccountItemToObject = async (entry: ObjectInventoryItem) => {
    if (!item || !canModifyObjectInventory || inventoryCloudSyncing) return;
    if (inventoryItems.some((current) => current.id === entry.id)) {
      setInventoryCloudNotice("该物品已经在当前物体内容中。");
      return;
    }
    setInventoryCloudSyncing(true);
    setInventoryCloudNotice("");
    try {
      const attached = await attachAccountCloudInventoryItem(entry.id, item.instanceId);
      updateInventory([...inventoryItems, attached]);
      setSelectedInventoryId(attached.id);
      setAccountInventoryItems((current) => current.filter((candidate) => candidate.id !== attached.id));
      setInventoryCloudNotice(`已将「${attached.name}」放入当前物体。`);
    } catch (error) {
      setInventoryCloudNotice(`放入物体失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setInventoryCloudSyncing(false);
    }
  };

  const transferSelectedInventoryItem = async () => {
    if (!selectedInventoryItem || !inventoryRecipientEmail.trim() || inventoryCloudSyncing) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedInventoryItem.id)) {
      setInventoryCloudNotice("请先同步物体内容到云端，再执行跨账户转移。");
      return;
    }
    if (selectedInventoryItem.permissions?.transfer !== true) {
      setInventoryCloudNotice("该物品尚未启用「允许转移」；请先保存权限并同步到云端。");
      return;
    }
    setInventoryCloudSyncing(true);
    setInventoryCloudNotice("");
    try {
      const saved = await updateObjectCloudInventoryItem(selectedInventoryItem.id, selectedInventoryItem);
      const result = await transferObjectCloudInventoryItem(saved.id, inventoryRecipientEmail.trim());
      if (result.mode === "move") {
        updateInventory(inventoryItems.filter((entry) => entry.id !== selectedInventoryItem.id));
        setSelectedInventoryId(null);
      }
      setInventoryCloudNotice(result.mode === "copy" ? "转移成功：已向接收账户复制物品，原件保留。" : "转移成功：物品已移交，当前物体中的原件已移除。");
      setInventoryRecipientEmail("");
    } catch (error) {
      setInventoryCloudNotice(`转移失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setInventoryCloudSyncing(false);
    }
  };
  const removeInventoryItem = async (entry: ObjectInventoryItem) => {
    if (!canModifyObjectInventory || !isObjectInventoryItemModifiable(entry)) return;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.id)) {
      try {
        await deleteObjectCloudInventoryItem(entry.id);
      } catch (error) {
        setInventoryCloudNotice(`云端删除失败，物品仍保留：${error instanceof Error ? error.message : String(error)}`);
        return;
      }
    }
    updateInventory(inventoryItems.filter((x) => x.id !== entry.id));
    if (selectedInventoryId === entry.id) setSelectedInventoryId(null);
  };
  const addInventoryItem = (kind: "script" | "notecard") => {
    if (!item || !canModifyObjectInventory) return;
    const index = inventoryItems.filter((entry) => entry.kind === kind).length + 1;
    const id = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry = createObjectInventoryItem(kind, index, id);
    updateInventory([...inventoryItems, entry]);
    setSelectedInventoryId(id);
  };
  const updateSelectedInventory = (patch: Partial<ObjectInventoryItem>, permissionUpdate = false) => {
    if (!selectedInventoryItem) return;
    const runtimeStateUpdate = Object.keys(patch).every((key) => key === "running");
    if (!runtimeStateUpdate && (!canModifyObjectInventory || (!permissionUpdate && !canEditSelectedInventory))) return;
    updateInventory(
      inventoryItems.map((entry) => entry.id === selectedInventoryItem.id ? { ...entry, ...patch, updatedAt: Date.now() } : entry),
      runtimeStateUpdate,
    );
  };
  const downloadSelectedScript = () => {
    if (!selectedInventoryItem || selectedInventoryItem.kind !== "script" || !isObjectInventoryItemCopyable(selectedInventoryItem)) return;
    const extension = scriptFileExtension(selectedInventoryItem.language);
    const blob = new Blob([selectedInventoryItem.source ?? ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = selectedInventoryItem.name.replace(/[^a-z0-9._-]/gi, "_").replace(/\.[^.]+$/, "") + `.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const downloadInventoryProject = () => {
    if (!item || copyableInventoryItems.length === 0) return;
    const archive = buildInventoryProjectZip(createInventoryProjectFiles(item.name, copyableInventoryItems));
    const url = URL.createObjectURL(archive);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${item.name.replace(/[^a-z0-9._-]/gi, "_") || "Object"}-contents.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const applyBatchInventoryPermissions = () => {
    if (!canModifyObjectInventory) return;
    updateInventory(applyObjectInventoryPermissions(inventoryItems, {
      copy: batchCopyPermission,
      modify: batchModifyPermission,
      transfer: batchTransferPermission,
    }));
  };

  return (
    <>
      {/* SL Top-Center Live X / Y / Z Readout Pill (matches SL screenshot!) */}
      {item && (
        <div
          style={{
            position: "fixed",
            top: 52,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: "var(--z-popover)" as unknown as number,
            background: "rgba(15, 23, 42, 0.88)",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            borderRadius: 999,
            padding: "4px 14px",
            display: "flex",
            gap: 14,
            fontSize: 11,
            fontWeight: 700,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            pointerEvents: "none",
          }}
        >
          <span style={{ color: "#f87171" }}>X: {sizeDraft.x}</span>
          <span style={{ color: "#4ade80" }}>Y: {sizeDraft.y}</span>
          <span style={{ color: "#60a5fa" }}>Z: {sizeDraft.z}</span>
        </div>
      )}

      <aside className="avatar-panel" style={SL_PANEL_BG} aria-label={t("Second Life 物件編輯選單")}>
        {/* Top Window Bar: 5 SL Primary Tools + Environment + Close */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, marginBottom: 6 }}>
          <div style={{ display: "flex", gap: 3 }} role="toolbar" aria-label={t("SL Primary Tools")}>
            {(
              [
                { id: "focus", icon: "🔍", title: "縮放 / Focus" },
                { id: "move", icon: "✋", title: "移動 / Move" },
                { id: "edit", icon: "↖️", title: "編輯 / Edit" },
                { id: "create", icon: "✨", title: "建造 / Create" },
                { id: "land", icon: "🏔️", title: "土地 / Land" },
              ] as Array<{ id: SlPrimaryTool; icon: string; title: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.title}
                onClick={() => {
                  setSlTool(t.id);
                  if (t.id === "focus") onFocusCamera?.();
                  if (t.id === "move") onChangeSlGizmoMode("translate");
                  if (t.id === "edit") onChangeInteractionMode("sl");
                  if (t.id === "land") onOpenLandEditor?.();
                }}
                style={{
                  ...SL_BTN_STYLE,
                  width: 34,
                  height: 26,
                  padding: 0,
                  background: slTool === t.id ? "#4b6b8f" : "#353b45",
                  borderColor: slTool === t.id ? "#7dd3fc" : "#4b5563",
                  fontSize: 13,
                }}
              >
                {t.icon}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            {onOpenSkyOceanPanel && (
              <button type="button" style={{ ...SL_BTN_STYLE, fontSize: 10 }} onClick={onOpenSkyOceanPanel} title="天空/海洋環境面板">
                🌤️
              </button>
            )}
            <button type="button" style={{ ...SL_BTN_STYLE, padding: "2px 7px" }} onClick={onClose} aria-label="關閉編輯視窗">
              ×
            </button>
          </div>
        </div>

        {/* SL Hint Line */}
        <div style={{ fontSize: 10, color: "#9ca3af", marginBottom: 6 }}>
          {slTool === "create"
            ? "選擇下方基本幾何體（Prim）或導入模型，即可在場景中建立"
            : "按住並拖曳三軸控制柄，即可精確移動、旋轉或伸展物件"}
        </div>

        {/* Classic SL 2-Column Tool Mode & Options Block (Exact Match to Screenshot!) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
            paddingBottom: 8,
            marginBottom: 8,
            borderBottom: "1px solid #3f4754",
          }}
        >
          {/* Left Column: Move / Rotate / Stretch / Select Face / Edit Linked */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="radio"
                name="sl-edit-op"
                checked={!selectFaceMode && slGizmoMode === "translate"}
                onChange={() => {
                  if (item) onUpdate({ selectFaceMode: false });
                  onChangeSlGizmoMode("translate");
                }}
              />
              <span>移動</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="radio"
                name="sl-edit-op"
                checked={!selectFaceMode && slGizmoMode === "rotate"}
                onChange={() => {
                  if (item) onUpdate({ selectFaceMode: false });
                  onChangeSlGizmoMode("rotate");
                }}
              />
              <span>{t("旋轉 (Ctrl)")}</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="radio"
                name="sl-edit-op"
                checked={!selectFaceMode && slGizmoMode === "scale"}
                onChange={() => {
                  if (item) onUpdate({ selectFaceMode: false });
                  onChangeSlGizmoMode("scale");
                }}
              />
              <span>{t("伸展 (Ctrl+Shift)")}</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="radio"
                name="sl-edit-op"
                checked={selectFaceMode}
                onChange={() => {
                  if (item) onUpdate({ selectFaceMode: true });
                  setSlTab("texture");
                }}
              />
              <span>選擇面</span>
              {selectFaceMode && (
                <span style={{ gridColumn: "1 / -1", color: "#fbbf24", fontSize: 10 }}>
                  {Number.isInteger(item?.selectedFaceIndex)
                    ? `已選面材質槽：${item?.selectedFaceIndex}`
                    : "請在物體上點選要編輯的面"}
                </span>
              )}
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", marginTop: 2 }}>
              <input
                type="checkbox"
                checked={editLinkedMode}
                onChange={(e) => {
                  setEditLinkedMode(e.target.checked);
                  if (!e.target.checked) onSelectLinkpart?.(null);
                }}
              />
              <span>編輯聯結部分</span>
            </label>
          </div>

          {/* Right Column: Stretch Both Sides / Stretch Textures / Snap + Space / Link & Unlink */}
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={stretchBothSides}
                disabled={!item}
                onChange={(e) => onUpdate({ stretchBothSides: e.target.checked })}
              />
              <span>同時伸展兩側</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={stretchTextures}
                disabled={!item}
                onChange={(e) => onUpdate({ stretchTextures: e.target.checked })}
              />
              <span>伸展材質</span>
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", whiteSpace: "nowrap" }}>
                <input
                  type="checkbox"
                  checked={slGridSnap !== null}
                  onChange={(e) => onChangeSlGridSnap(e.target.checked ? 0.5 : null)}
                />
                <span>{t("Snap")}</span>
              </label>
              <select
                value={slGizmoSpace}
                onChange={(e) => onChangeSlGizmoSpace(e.target.value as SlGizmoSpace)}
                style={{ ...SL_DARK_INPUT_STYLE, padding: "2px 4px", fontSize: 10 }}
              >
                <option value="world">{t("世界")}</option>
                <option value="local">{t("本地")}</option>
                <option value="reference">{t("参考网格")}</option>
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginTop: 2 }}>
              <button
                type="button"
                style={{ ...SL_BTN_STYLE, opacity: item && linkableTarget && onLinkObject ? 1 : 0.45 }}
                disabled={!item || !linkableTarget || !onLinkObject}
                onClick={() => linkableTarget && onLinkObject?.(linkableTarget.instanceId)}
              >
                聯結
              </button>
              <button
                type="button"
                style={{ ...SL_BTN_STYLE, opacity: item && linkedParts.length > 0 && onUnlinkAll ? 1 : 0.45 }}
                disabled={!item || linkedParts.length === 0 || !onUnlinkAll}
                onClick={() => onUnlinkAll?.()}
              >
                取消聯結
              </button>
            </div>
          </div>
        </div>

        {/* SL Create Prim Palette (shown when Create tool is active or no item selected) */}
        {(slTool === "create" || !item) && onCreateSlPrim && (
          <div style={{ marginBottom: 8, padding: 6, background: "#252931", border: "1px solid #3f4754", borderRadius: 4 }}>
            <div style={{ fontSize: 10, color: "#93c5fd", fontWeight: 700, marginBottom: 5 }}>
              {t("✨ 建造基本幾何體 (Create Prim)")}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4 }}>
              {SL_PRIM_CATALOG.map((prim) => (
                <button
                  key={prim.shape}
                  type="button"
                  style={{ ...SL_BTN_STYLE, fontSize: 10, padding: "4px 2px" }}
                  onClick={() => onCreateSlPrim(prim.shape)}
                >
                  {prim.icon} {prim.label.split(" ")[0]}
                </button>
              ))}
            </div>
            {onCreateLightObject && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4, marginTop: 4 }}>
                {CREATOR_LIGHT_CATALOG.map((lt) => (
                  <button
                    key={lt.kind}
                    type="button"
                    style={{ ...SL_BTN_STYLE, fontSize: 10, padding: "4px 2px" }}
                    onClick={() => onCreateLightObject(lt.kind)}
                  >
                    {lt.icon} {lt.label}
                  </button>
                ))}
              </div>
            )}
            {onMeshEditModeChange && (
              <div style={{ marginTop: 8, padding: 7, border: "1px solid #64748b", borderRadius: 4, background: "#202b38" }}>
                <div style={{ color: "#cbd5e1", fontSize: 10, fontWeight: 700, marginBottom: 5 }}>网格拓扑选择 · Vertex / Edge / Face</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
                  {([["object", "物体"], ["vertex", "顶点"], ["edge", "边"], ["face", "面"]] as const).map(([mode, label]) => (
                    <button key={mode} type="button" style={{ ...SL_BTN_STYLE, background: meshEditMode === mode ? "#075985" : "#353b45", borderColor: meshEditMode === mode ? "#38bdf8" : "#4b5563" }} onClick={() => onMeshEditModeChange(mode)}>{label}</button>
                  ))}
                </div>
                {meshEditMode === "face" && onExtrudeSelectedFace && (
                  <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 6 }}>
                    <label style={{ color: "#cbd5e1", fontSize: 10, whiteSpace: "nowrap" }}>挤出距离 (m)</label>
                    <input aria-label="网格面挤出距离" type="number" step="0.1" min="-100" max="100" value={meshExtrudeDistance} onChange={(event) => setMeshExtrudeDistance(event.target.value)} style={{ ...SL_DARK_INPUT_STYLE, width: 72 }} />
                    <button type="button" style={SL_BTN_STYLE} disabled={selectedTopologyFaceIndex === null || !item?.slMeshData || !Number.isFinite(Number(meshExtrudeDistance)) || Math.abs(Number(meshExtrudeDistance)) < 0.0001} onClick={() => onExtrudeSelectedFace(Number(meshExtrudeDistance))}>挤出连续面域</button>
                  </div>
                )}
                {meshEditMode === "face" && onInsetSelectedFace && (
                  <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 6 }}>
                    <label style={{ color: "#cbd5e1", fontSize: 10, whiteSpace: "nowrap" }}>内缩比例</label>
                    <input aria-label="网格面内缩比例" type="number" min="0.001" max="0.49" step="0.05" value={meshInsetRatio} onChange={(event) => setMeshInsetRatio(event.target.value)} style={{ ...SL_DARK_INPUT_STYLE, width: 72 }} />
                    <button type="button" style={SL_BTN_STYLE} disabled={selectedTopologyFaceIndex === null || !item?.slMeshData || !Number.isFinite(Number(meshInsetRatio)) || Number(meshInsetRatio) <= 0 || Number(meshInsetRatio) >= 0.5} onClick={() => onInsetSelectedFace(Number(meshInsetRatio))}>内缩连续面域</button>
                  </div>
                )}
                {meshEditMode === "face" && onDeleteSelectedFaceRegion && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                    <button type="button" style={{ ...SL_BTN_STYLE, color: "#fecaca", borderColor: "#7f1d1d" }} disabled={selectedTopologyFaceIndex === null || !item?.slMeshData} onClick={onDeleteSelectedFaceRegion}>删除连续面域（开孔）</button>
                    <span style={{ color: "#fca5a5", fontSize: 9 }}>需由周围面完整包围</span>
                  </div>
                )}
                {meshEditMode === "vertex" && onMoveSelectedVertex && (
                  <div style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 6 }}>
                    {(["X", "Y", "Z"] as const).map((axis, index) => (
                      <label key={axis} style={{ color: "#cbd5e1", fontSize: 9, display: "flex", alignItems: "center", gap: 2 }}>
                        {axis}<input aria-label={`顶点移动 ${axis}`} type="number" step="0.1" value={meshVertexDelta[index]} onChange={(event) => setMeshVertexDelta((current) => current.map((value, i) => i === index ? event.target.value : value) as [string, string, string])} style={{ ...SL_DARK_INPUT_STYLE, width: 48 }} />
                      </label>
                    ))}
                    <button type="button" style={SL_BTN_STYLE} disabled={selectedTopologyVertexIndex === null || !item?.slMeshData || !meshVertexDelta.every((value) => Number.isFinite(Number(value)))} onClick={() => onMoveSelectedVertex(meshVertexDelta.map(Number) as [number, number, number])}>移动顶点</button>
                  </div>
                )}
                {meshEditMode === "edge" && onMoveSelectedEdge && (
                  <div style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 6 }}>
                    {(["X", "Y", "Z"] as const).map((axis, index) => (
                      <label key={axis} style={{ color: "#cbd5e1", fontSize: 9, display: "flex", alignItems: "center", gap: 2 }}>
                        {axis}<input aria-label={`边移动 ${axis}`} type="number" step="0.1" value={meshVertexDelta[index]} onChange={(event) => setMeshVertexDelta((current) => current.map((value, i) => i === index ? event.target.value : value) as [string, string, string])} style={{ ...SL_DARK_INPUT_STYLE, width: 48 }} />
                      </label>
                    ))}
                    <button type="button" style={SL_BTN_STYLE} disabled={!selectedTopologyEdgeIndices || !item?.slMeshData || !meshVertexDelta.every((value) => Number.isFinite(Number(value)))} onClick={() => onMoveSelectedEdge(meshVertexDelta.map(Number) as [number, number, number])}>移动边</button>
                  </div>
                )}
                {meshEditMode === "edge" && onBevelSelectedEdge && (
                  <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 6 }}>
                    <label style={{ color: "#cbd5e1", fontSize: 10 }}>倒角宽度 (m)</label>
                    <input aria-label="网格边倒角宽度" type="number" min="0.001" max="100" step="0.05" value={meshBevelAmount} onChange={(event) => setMeshBevelAmount(event.target.value)} style={{ ...SL_DARK_INPUT_STYLE, width: 72 }} />
                    <button type="button" style={SL_BTN_STYLE} disabled={!selectedTopologyEdgeIndices || !item?.slMeshData || !Number.isFinite(Number(meshBevelAmount)) || Number(meshBevelAmount) <= 0} onClick={() => onBevelSelectedEdge(Number(meshBevelAmount))}>倒角选中边</button>
                  </div>
                )}
                {onWeldSelectedMesh && item?.slMeshData && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7 }}>
                    <button type="button" style={SL_BTN_STYLE} onClick={onWeldSelectedMesh}>焊接重合顶点</button>
                    <span style={{ color: "#94a3b8", fontSize: 9 }}>容差 0.001 m；保留 UV 接缝</span>
                  </div>
                )}
                <div style={{ color: "#94a3b8", fontSize: 9, marginTop: 4 }}>顶点模式可移动选中的 SL 可编辑网格顶点；面模式支持连续共面面域挤出、内缩和删除开孔；开孔仅限周围面完整包围的单环区域。边模式可移动选中边的两个端点，或对恰好邻接两个三角面的流形边执行倒角；边界边、非流形边及 GLB 子网格暂不支持。切回“物体”恢复普通对象选择。</div>
              </div>
            )}
            {onCreateSketchPrism && (
              <div style={{ marginTop: 8, padding: 7, border: "1px solid #3b82f6", borderRadius: 4, background: "#1d2735" }}>
                <div style={{ fontSize: 10, color: "#bfdbfe", fontWeight: 700, marginBottom: 5 }}>
                  Sketch · 直线 / 矩形 / 圆形 / 多边形 / 圆弧 + Push/Pull
                </div>
                {onSketchShapeChange && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5, marginBottom: 6 }}>
                    {([
                      ["rectangle", "▱ 矩形"],
                      ["circle", "○ 圆形"],
                      ["polygon", "⬡ 多边形"],
                      ["line", "／ 直线"],
                      ["arc", "⌒ 圆弧"],
                    ] as const).map(([shape, label]) => (
                      <button
                        key={shape}
                        type="button"
                        style={{
                          ...SL_BTN_STYLE,
                          background: sketchShape === shape ? "#075985" : "#353b45",
                          borderColor: sketchShape === shape ? "#38bdf8" : "#4b5563",
                        }}
                        onClick={() => onSketchShapeChange(shape)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
                  {([
                    ["宽度", sketchWidth, setSketchWidth],
                    ["深度", sketchDepth, setSketchDepth],
                  ] as const).map(([label, value, setter]) => (
                    <label key={label} style={{ display: "grid", gap: 3, color: "#cbd5e1", fontSize: 10 }}>
                      {label} (m)
                      <input
                        type="number"
                        min="0.1"
                        max="256"
                        step="0.1"
                        value={value}
                        onChange={(event) => setter(event.target.value)}
                        style={SL_DARK_INPUT_STYLE}
                      />
                    </label>
                  ))}
                  <label style={{ display: "grid", gap: 3, color: "#cbd5e1", fontSize: 10 }}>
                    Offset 偏移 (m)
                    <input
                      type="number"
                      min="-10"
                      max="10"
                      step="0.05"
                      value={sketchOffset}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value) && value >= -10 && value <= 10) onSketchOffsetChange?.(value);
                      }}
                      style={SL_DARK_INPUT_STYLE}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 3, color: "#cbd5e1", fontSize: 10, gridColumn: "1 / -1" }}>
                    推拉高度 (m)
                    <input
                      type="number"
                      min="0.1"
                      max="256"
                      step="0.1"
                      value={sketchHeight}
                      onChange={(event) => {
                        setSketchHeight(event.target.value);
                        const value = Number(event.target.value);
                        if (Number.isFinite(value) && value >= 0.1 && value <= 256) onSketchHeightChange?.(value);
                      }}
                      style={SL_DARK_INPUT_STYLE}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  style={{ ...SL_BTN_STYLE, width: "100%", marginTop: 6, background: "#1d4ed8", borderColor: "#3b82f6" }}
                  onClick={() => {
                    const width = Number(sketchWidth);
                    const depth = Number(sketchDepth);
                    const height = Number(sketchHeight);
                    if (![width, depth, height].every((value) => Number.isFinite(value) && value >= 0.1 && value <= 256)) return;
                    onCreateSketchPrism(width, depth, height, sketchOffset);
                  }}
                >
                  ▱ 按尺寸创建矩形实体
                </button>
                {onToggleSketchDraw && (
                  <button
                    type="button"
                    style={{ ...SL_BTN_STYLE, width: "100%", marginTop: 5, background: sketchDrawActive ? "#075985" : "#353b45", borderColor: sketchDrawActive ? "#38bdf8" : "#4b5563" }}
                    onClick={onToggleSketchDraw}
                  >
                    {sketchDrawActive ? "✓ 正在视口绘制" + (sketchShape === "circle" ? "圆形" : sketchShape === "polygon" ? "多边形" : sketchShape === "line" ? "直线" : sketchShape === "arc" ? "圆弧" : "矩形") + " · Esc 取消" : "✎ 在场景中绘制" + (sketchShape === "circle" ? "圆形" : sketchShape === "polygon" ? "多边形" : sketchShape === "line" ? "直线" : sketchShape === "arc" ? "圆弧" : "矩形")}
                  </button>
                )}
                <div style={{ color: "#94a3b8", fontSize: 9, marginTop: 4 }}>
                  矩形、圆形和直线拖动绘制；圆弧依次点击起点、弧线上一点、终点；直线与圆弧生成默认厚度 0.10 m 的墙体轮廓。多边形逐点点击，按 Enter 或点击起点闭合，Backspace 撤销。完成后按设定高度自动 Push/Pull。
                </div>
              </div>
            )}
          </div>
        )}

        {/* Selection & Land Impact Status Line (Exact SL wording!) */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, fontSize: 11 }}>
          <span>
            選取了 <strong>{item ? Math.max(1, multiSelectedCount) : 0}</strong> 個物件，土地沿革量{" "}
            <span style={{ color: "#60a5fa", fontWeight: 700 }}>{item ? objLi : landImpactReport?.totalLi ?? 0}</span>
          </span>
          <div style={{ display: "flex", gap: 3 }}>
            <button type="button" style={{ ...SL_BTN_STYLE, padding: "1px 5px", opacity: canUndo ? 1 : 0.4 }} disabled={!canUndo} onClick={onUndo} title="撤銷">
              ↶
            </button>
            <button type="button" style={{ ...SL_BTN_STYLE, padding: "1px 5px", opacity: canRedo ? 1 : 0.4 }} disabled={!canRedo} onClick={onRedo} title="重做">
              ↷
            </button>
            <button
              type="button"
              style={{ ...SL_BTN_STYLE, padding: "1px 5px", background: topDownActive ? "#4b6b8f" : "#353b45" }}
              onClick={onToggleTopDown}
              title={interactionMode === "mobile-topdown" ? "切回三軸" : "切換手機頂視圖"}
            >
              📱
            </button>
          </div>
        </div>

        {/* Multi-select quick align bar */}
        {multiSelectedCount > 1 && (
          <div style={{ display: "flex", gap: 4, marginBottom: 6, flexWrap: "wrap" }}>
            {onAlignSelected && (
              <>
                <button type="button" style={SL_BTN_STYLE} onClick={() => onAlignSelected("x")}>對齊 X</button>
                <button type="button" style={SL_BTN_STYLE} onClick={() => onAlignSelected("z")}>對齊 Z</button>
                <button type="button" style={SL_BTN_STYLE} onClick={() => onAlignSelected("y")}>對齊高</button>
              </>
            )}
            {onBatchDuplicate && <button type="button" style={SL_BTN_STYLE} onClick={onBatchDuplicate}>批次複製</button>}
            {onBatchDelete && <button type="button" style={{ ...SL_BTN_STYLE, color: "#fca5a5" }} onClick={onBatchDelete}>批次刪除</button>}
          </div>
        )}

        {/* Exact SL 5-Tab Bar: 一般 | 物件 | 特性 | 材質 | 內容 */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 2, marginBottom: 8 }}>
          {(
            [
              { id: "general", label: "一般" },
              { id: "object", label: "物件" },
              { id: "features", label: "特性" },
              { id: "texture", label: "材質" },
              { id: "content", label: "內容" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSlTab(t.id)}
              style={{
                background: slTab === t.id ? "#4b6b8f" : "#2b3038",
                color: slTab === t.id ? "#ffffff" : "#cbd5e1",
                border: "1px solid #4b5563",
                borderBottom: slTab === t.id ? "2px solid #7dd3fc" : "1px solid #4b5563",
                borderRadius: "3px 3px 0 0",
                padding: "4px 2px",
                fontSize: 11,
                fontWeight: slTab === t.id ? 700 : 500,
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ==================== TAB 1: 一般 (General) ==================== */}
        {slTab === "general" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "grid", gridTemplateColumns: "56px 1fr", alignItems: "center", gap: 6 }}>
              <span>名稱：</span>
              <input
                type="text"
                style={SL_INPUT_STYLE}
                value={item?.name ?? "Object"}
                disabled={!item}
                onChange={(e) => onUpdate({ name: e.target.value })}
              />
              <span>{t("描述：")}</span>
              <input
                type="text"
                style={SL_INPUT_STYLE}
                value={item?.description ?? ""}
                disabled={!item}
                placeholder="物件描述"
                onChange={(e) => onUpdate({ description: e.target.value })}
              />
              <span>{t("創造者：")}</span>
              <span style={{ color: "#60a5fa" }}>{item?.ownerId ?? "fashiona"}</span>
              <span>{t("所有人：")}</span>
              <span style={{ color: "#60a5fa" }}>{item?.ownerId ?? "fashiona"}</span>
              <span>{t("群組：")}</span>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span style={{ color: "#cbd5e1" }}>{t("InRealm Creators")}</span>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input type="checkbox" checked={shareGroup} disabled={!item} onChange={(e) => onUpdate({ shareGroup: e.target.checked })} />
                  <span>{t("分享")}</span>
                </label>
              </div>
              <span>{t("點按以：")}</span>
              <select value={clickAction} disabled={!item} onChange={(e) => onUpdate({ clickAction: e.target.value as NonNullable<PlacedWorldObject["clickAction"]> })} style={SL_DARK_INPUT_STYLE}>
                <option value="ignore">忽略</option>
                <option value="touch">{t("觸碰 (預設)")}</option>
                <option value="sit">{t("坐下物件")}</option>
                <option value="buy">{t("購買物件")}</option>
                <option value="pay">{t("支付物件")}</option>
                <option value="open">{t("打開內容")}</option>
                <option value="zoom">縮放至物件</option>
              </select>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", borderTop: "1px solid #3f4754", paddingTop: 6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={forSale} disabled={!item} onChange={(e) => onUpdate({ forSale: e.target.checked })} />
                <span>{t("出售中：")}</span>
              </label>
              <span>L$</span>
              <input
                type="number"
                style={{ ...SL_INPUT_STYLE, width: 58 }}
                value={String(salePrice)}
                disabled={!item || !forSale}
                onChange={(e) => onUpdate({ salePrice: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: "auto" }}>
                <input type="checkbox" checked={showInSearch} disabled={!item} onChange={(e) => onUpdate({ showInSearch: e.target.checked })} />
                <span>{t("顯示在搜尋中")}</span>
              </label>
            </div>
            {onOpenCreatorGlbPanel && (
              <button type="button" style={SL_BTN_STYLE} onClick={() => onOpenCreatorGlbPanel()}>
                📦 打開完整 3D / SL XML 導入管理器
              </button>
            )}

            <div style={{ borderTop: "1px solid #3f4754", paddingTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ color: "#9ca3af" }}>{t("任何人：")}</div>
              <div style={{ display: "flex", gap: 14 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input type="checkbox" checked={anyoneMove} disabled={!item} onChange={(e) => onUpdate({ anyoneMove: e.target.checked })} />
                  <span>移動</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input type="checkbox" checked={anyoneCopy} disabled={!item} onChange={(e) => onUpdate({ anyoneCopy: e.target.checked })} />
                  <span>{t("複製")}</span>
                </label>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input
                  type="checkbox"
                  checked={anyoneExport}
                  disabled={!item}
                  onChange={(e) => onUpdate({
                    anyoneExport: e.target.checked,
                    everyonePermMask: setOpenSimExportPermission(item?.everyonePermMask, e.target.checked),
                  })}
                />
                <span>Export（OpenSim）</span>
                <span style={{ color: "#94a3b8", fontSize: 9 }}>0x10000</span>
              </label>
              <div style={{ color: "#9ca3af", marginTop: 2 }}>{t("下一個所有人：")}</div>
              <div style={{ display: "flex", gap: 12 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={perms.modify}
                    disabled={!item}
                    onChange={(e) => onUpdate({ perms: { ...perms, modify: e.target.checked } })}
                  />
                  <span>{t("修改")}</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={perms.copy}
                    disabled={!item}
                    onChange={(e) => onUpdate({ perms: { ...perms, copy: e.target.checked } })}
                  />
                  <span>{t("複製")}</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={perms.transfer}
                    disabled={!item}
                    onChange={(e) => onUpdate({ perms: { ...perms, transfer: e.target.checked } })}
                  />
                  <span>{t("轉移")}</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: 物件 (Object) ==================== */}
        {slTab === "object" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.15fr", gap: 10 }}>
            {/* Left Column: Flags + Position / Size / Rotation (X red, Y green, Z blue) */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={Boolean(item?.locked)} disabled={!item} onChange={(e) => onUpdate({ locked: e.target.checked })} />
                <span>{t("已鎖住")}</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={isPhysical} disabled={!item} onChange={(e) => onUpdate({ isPhysical: e.target.checked })} />
                <span>{t("物理性")}</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={isTemporary} disabled={!item} onChange={(e) => onUpdate({ isTemporary: e.target.checked })} />
                <span>{t("暫時性")}</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={Boolean(item && item.walkable === false)} disabled={!item} onChange={(e) => onUpdate({ walkable: !e.target.checked })} />
                <span>{t("幻影性")}</span>
              </label>

              {/* 位置 (公尺) */}
              <div style={{ marginTop: 4, fontWeight: 700, color: "#cbd5e1" }}>▾ 位置 (公尺)</div>
              {(["x", "y", "z"] as const).map((ax) => (
                <div key={`p-${ax}`} style={{ display: "grid", gridTemplateColumns: "16px 1fr", alignItems: "center", gap: 4 }}>
                  <span style={{ color: ax === "x" ? "#f87171" : ax === "y" ? "#4ade80" : "#60a5fa", fontWeight: 700 }}>
                    {ax.toUpperCase()}
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    disabled={!item}
                    style={SL_INPUT_STYLE}
                    value={posDraft[ax]}
                    onChange={(e) => commitPos(ax, e.target.value)}
                  />
                </div>
              ))}

              {/* 尺寸 (公尺) */}
              <div style={{ marginTop: 4, fontWeight: 700, color: "#cbd5e1" }}>▾ 尺寸 (公尺)</div>
              {(["x", "y", "z"] as const).map((ax) => (
                <div key={`s-${ax}`} style={{ display: "grid", gridTemplateColumns: "16px 1fr", alignItems: "center", gap: 4 }}>
                  <span style={{ color: ax === "x" ? "#f87171" : ax === "y" ? "#4ade80" : "#60a5fa", fontWeight: 700 }}>
                    {ax.toUpperCase()}
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.01}
                    max={256}
                    disabled={!item}
                    style={SL_INPUT_STYLE}
                    value={sizeDraft[ax]}
                    onChange={(e) => commitSize(ax, e.target.value)}
                  />
                </div>
              ))}

              {/* 旋轉 (角度) */}
              <div style={{ marginTop: 4, fontWeight: 700, color: "#cbd5e1" }}>▾ 旋轉 (角度)</div>
              {(["x", "y", "z"] as const).map((ax) => (
                <div key={`r-${ax}`} style={{ display: "grid", gridTemplateColumns: "16px 1fr", alignItems: "center", gap: 4 }}>
                  <span style={{ color: ax === "x" ? "#f87171" : ax === "y" ? "#4ade80" : "#60a5fa", fontWeight: 700 }}>
                    {ax.toUpperCase()}
                  </span>
                  <input
                    type="number"
                    step={1}
                    disabled={!item}
                    style={SL_INPUT_STYLE}
                    value={rotDraft[ax]}
                    onChange={(e) => commitRot(ax, e.target.value)}
                  />
                </div>
              ))}
            </div>

            {/* Right Column: Prim Shape Parameters (Exact SL Screenshot Parity!) */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6, borderLeft: "1px solid #3f4754", paddingLeft: 8 }}>
              <select
                value={item?.slPrimShape ?? "box"}
                disabled={!item}
                onChange={(e) => onUpdate({ slPrimShape: e.target.value as SlPrimShape, slMeshData: undefined })}
                style={SL_DARK_INPUT_STYLE}
              >
                <option value="box">方块 Box</option>
                <option value="cylinder">圆柱 Cylinder</option>
                <option value="prism">三棱柱 Prism</option>
                <option value="pyramid">四棱锥 Pyramid</option>
                <option value="tetrahedron">四面体 Tetrahedron</option>
                <option value="sphere">球体 Sphere</option>
                <option value="hemi-sphere">半球 Hemi Sphere</option>
                <option value="hemi-cylinder">半圆柱 Hemi Cylinder</option>
                <option value="hemi-cone">半圆锥 Hemi Cone</option>
                <option value="hemi-pyramid">半棱锥 Hemi Pyramid</option>
                <option value="tube">管道 Tube</option>
                <option value="ring">圆环 Ring</option>
                <option value="torus">环面 Torus</option>
                <option value="tree">树形 Tree</option>
                <option value="grass">草形 Grass</option>
                <option value="sculpt">雕塑体 Sculpted</option>
                <option value="cone">圆锥 Cone</option>
              </select>
              {item?.slPrimShape === "sculpt" && (
                <label style={{ display: "flex", flexDirection: "column", gap: 3, color: "#cbd5e1" }}>
                  Sculpt Map（RGB PNG）
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={!item}
                    style={{ ...SL_INPUT_STYLE, padding: 4 }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file || !file.type.startsWith("image/")) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          onUpdate({ slPrimParams: { ...primParams, sculptMapDataUrl: reader.result } });
                        }
                      };
                      reader.readAsDataURL(file);
                      e.currentTarget.value = "";
                    }}
                  />
                  <span style={{ color: "#cbd5e1" }}>Sculpt 拓扑类型</span>
                  <select
                    value={primParams.sculptType ?? "plane"}
                    disabled={!item}
                    onChange={(e) => onUpdate({ slPrimParams: { ...primParams, sculptType: e.target.value as NonNullable<SlPrimParams["sculptType"]> } })}
                    style={SL_DARK_INPUT_STYLE}
                  >
                    <option value="plane">Plane · 平面</option>
                    <option value="sphere">Sphere · 球面（经度环绕）</option>
                    <option value="cylinder">Cylinder · 圆柱（经度环绕）</option>
                    <option value="torus">Torus · 环面（双轴环绕）</option>
                  </select>
                  <span style={{ fontSize: 9, opacity: 0.75 }}>RGB 顶点映射与拓扑预览；当前仍是 Imago 本地格式，不等同于 OpenSim Sculpt UUID 解码/上传。</span>
                </label>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                {primNumberField("Path Cut · Begin", "pathCutBegin", 0, 0.99, 0.01, 0)}
                {primNumberField("Path Cut · End", "pathCutEnd", 0.01, 1, 0.01, 1)}
                {primNumberField("Hollow (%)", "hollow", 0, 95, 1, 0)}
                {primNumberField("Hole Size", "holeSize", 0, 0.95, 0.01, 0)}
                {primNumberField("Twist · Begin°", "twistBegin", -360, 360, 1, 0)}
                {primNumberField("Twist · End°", "twistEnd", -360, 360, 1, 0)}
                {primNumberField("Taper X", "taperX", -1, 1, 0.01, 0)}
                {primNumberField("Taper Y", "taperY", -1, 1, 0.01, 0)}
                {primNumberField("Shear X", "shearX", -1, 1, 0.01, 0)}
                {primNumberField("Shear Y", "shearY", -1, 1, 0.01, 0)}
                {primNumberField("Slice · Begin", "sliceBegin", 0, 0.99, 0.01, 0)}
                {primNumberField("Slice · End", "sliceEnd", 0.01, 1, 0.01, 1)}
                {primNumberField("Skew", "skew", -1, 1, 0.01, 0)}
                {primNumberField("Revolutions", "revolutions", 0.1, 4, 0.1, 1)}
                {primNumberField("Radius Offset", "radiusOffset", -1, 1, 0.01, 0)}
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ color: "#cbd5e1" }}>Hollow Shape</span>
                <select
                  value={primParams.hollowShape ?? "default"}
                  disabled={!item}
                  onChange={(e) => onUpdate({ slPrimParams: { ...primParams, hollowShape: e.target.value as NonNullable<SlPrimParams["hollowShape"]> } })}
                  style={SL_DARK_INPUT_STYLE}
                >
                  <option value="default">Default</option>
                  <option value="circle">Circle</option>
                  <option value="square">Square</option>
                  <option value="triangle">Triangle</option>
                </select>
              </label>

            </div>
          </div>
        )}

        {/* ==================== TAB 3: 特性 (Features) ==================== */}
        {slTab === "features" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={Boolean((item?.lightIntensity ?? 0) > 0)}
                disabled={!item}
                onChange={(e) => onUpdate({ lightIntensity: e.target.checked ? Math.max(1.2, item?.lightIntensity ?? 1.2) : 0 })}
              />
              <strong>{t("💡 光源 (Point Light)")}</strong>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: 6, alignItems: "center" }}>
              <span>光源顏色</span>
              <input
                type="color"
                disabled={!item}
                value={matLayers.emissiveColor || "#fff4d6"}
                onChange={(e) => updateMatLayer({ emissiveColor: e.target.value })}
              />
              <span>光照強度</span>
              <input
                type="range"
                min={0}
                max={4}
                step={0.1}
                disabled={!item}
                value={item?.lightIntensity ?? 1.2}
                onChange={(e) => onUpdate({ lightIntensity: Number(e.target.value) })}
              />
              <span>照明半徑</span>
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                disabled={!item}
                value={item?.lightDistance ?? 8}
                onChange={(e) => onUpdate({ lightDistance: Number(e.target.value) })}
              />
              <span>物理形狀</span>
              <select
                disabled={!item}
                value={item?.walkable === false ? "none" : "prim"}
                onChange={(e) => onUpdate({ walkable: e.target.value !== "none" })}
                style={SL_DARK_INPUT_STYLE}
              >
                <option value="prim">{t("基本幾何體 (Prim)")}</option>
                <option value="hull">{t("凸包 (Convex Hull)")}</option>
                <option value="none">{t("無碰撞 (None)")}</option>
              </select>
            </div>
            {editLinkedMode && linkedParts.length > 0 && (
              <div style={{ borderTop: "1px solid #3f4754", paddingTop: 6 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>已聯結子零件 ({linkedParts.length})</div>
                {linkedParts.map((pt) => (
                  <div key={pt.partId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                    <button
                      type="button"
                      style={{ ...SL_BTN_STYLE, background: selectedLinkpartName === pt.partId ? "#4b6b8f" : "#353b45" }}
                      onClick={() => onSelectLinkpart?.(pt.partId)}
                    >
                      {pt.name}
                    </button>
                    {onUnlinkPart && (
                      <button type="button" style={SL_BTN_STYLE} onClick={() => onUnlinkPart(pt.partId)}>
                        拆離
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: 材質 (Texture — PBR Metallic & 傳統) ==================== */}
        {slTab === "texture" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {/* Top Row: 顏色 | 透明度 % | 光暈 */}
            <div style={{ display: "grid", gridTemplateColumns: "56px 1fr 1fr", gap: 6, alignItems: "end" }}>
              <div>
                <div style={{ fontSize: 10, marginBottom: 2 }}>顏色</div>
                <input
                  type="color"
                  disabled={!item}
                  style={{ width: "100%", height: 22, padding: 0, border: "1px solid #4b5563" }}
                  value={selectFaceMode ? (matLayers.baseColorHex ?? item?.accentHex ?? "#ffffff") : (item?.accentHex ?? "#ffffff")}
                  onChange={(e) => {
                    if (selectFaceMode) updateMatLayer({ baseColorHex: e.target.value });
                    else onUpdate({ accentHex: e.target.value });
                  }}
                />
              </div>
              <div>
                <div style={{ fontSize: 10, marginBottom: 2 }}>透明度 %</div>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!item}
                  style={SL_INPUT_STYLE}
                  value={Math.round((1 - (matLayers.opacity ?? 1)) * 100)}
                  onChange={(e) => updateMatLayer({ opacity: Math.max(0.15, Math.min(1, 1 - Number(e.target.value) / 100)) })}
                />
              </div>
              <div>
                <div style={{ fontSize: 10, marginBottom: 2 }}>光暈</div>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!item}
                  style={SL_INPUT_STYLE}
                  value={(item?.glow ?? 0).toFixed(2)}
                  onChange={(e) => onUpdate({ glow: Math.max(0, Math.min(1, Number(e.target.value))) })}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 18 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input
                  type="checkbox"
                  checked={Boolean(matLayers.emissiveIntensity >= 1)}
                  disabled={!item}
                  onChange={(e) => updateMatLayer({ emissiveIntensity: e.target.checked ? 1.5 : 0 })}
                />
                <span>全亮</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={hideWater} onChange={(e) => onChangeHideWater?.(e.target.checked)} />
                <span>{t("Hide water")}</span>
              </label>
            </div>

            {/* Material System Switch: PBR Metallic vs 傳統 */}
            <div style={{ borderTop: "1px solid #3f4754", paddingTop: 6 }}>
              <div style={{ fontSize: 10, color: "#9ca3af", marginBottom: 4 }}>{t("Material")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <select
                    value={materialSystem}
                    onChange={(e) => item && onUpdate({ materialSystem: e.target.value as SlMaterialSystem })}
                    style={SL_DARK_INPUT_STYLE}
                  >
                    <option value="pbr">{t("PBR Metallic")}</option>
                    <option value="legacy">{t("傳統 (Blinn-Phong)")}</option>
                  </select>
                  <div
                    style={{
                      width: "100%",
                      height: 62,
                      background: item?.accentHex ?? "#475569",
                      border: "1px solid #64748b",
                      borderRadius: 3,
                      display: "grid",
                      placeItems: "center",
                      fontSize: 10,
                      color: "#0f172a",
                      fontWeight: 700,
                    }}
                  >
                    {materialSystem === "pbr" ? "PBR Material" : "Legacy Texture"}
                  </div>
                </div>

                {materialSystem === "pbr" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {(
                      [
                        { id: "complete", label: "Complete material" },
                        { id: "base", label: "Base color" },
                        { id: "metalRough", label: "Metallic/roughness" },
                        { id: "emissive", label: "Emissive" },
                        { id: "normal", label: "Normal" },
                      ] as const
                    ).map((ch) => (
                      <label key={ch.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, cursor: "pointer" }}>
                        <input type="radio" name="pbr-ch" checked={pbrChannel === ch.id} onChange={() => item && onUpdate({ pbrChannel: ch.id })} />
                        <span>{t(ch.label)}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <select
                      disabled={!item}
                      value={matLayers.baseLayer}
                      onChange={(e) => updateMatLayer({ baseLayer: e.target.value as ObjectMaterialLayers["baseLayer"] })}
                      style={SL_DARK_INPUT_STYLE}
                    >
                      {BASE_LAYER_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {t(opt.label)}
                        </option>
                      ))}
                    </select>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                      <button type="button" style={SL_BTN_STYLE} onClick={() => updateMatLayer({ repeat: 1, repeatU: 1, repeatV: 1 })}>
                        對齊
                      </button>
                      <button type="button" style={SL_BTN_STYLE} onClick={resetCurrentMaterial}>
                        移除
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {materialSystem === "legacy" && item && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginTop: 6 }}>
                  <label>高光颜色<input type="color" value={matLayers.legacySpecularColor ?? "#777777"} onChange={(e) => updateMatLayer({ legacySpecularColor: e.target.value })} /></label>
                  <label>Shininess<input type="number" min={0} max={256} value={matLayers.legacyShininess ?? 30} onChange={(e) => updateMatLayer({ legacyShininess: Math.max(0, Math.min(256, Number(e.target.value))) })} style={SL_INPUT_STYLE} /></label>
                </div>
              )}
              {/* Quick PBR Material Presets */}
              {materialSystem === "pbr" && item && (
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
                  {SL_GLTF_PBR_PRESETS.slice(0, 4).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      style={{ ...SL_BTN_STYLE, fontSize: 10, padding: "2px 6px" }}
                      onClick={() => {
                        updateMatLayer(preset.layers);
                        if (!selectFaceMode) onUpdate({ accentHex: preset.accentHex });
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {item && item.objectKind === "sl-prim" && !item.slMeshData && (item.slPrimShape ?? "box") === "box" && selectFaceMode && Number.isInteger(item.selectedFaceIndex) && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 4, borderTop: "1px solid #3f4754", paddingTop: 6 }}>
                <input type="url" style={SL_DARK_INPUT_STYLE} placeholder="https://example.com/media" value={mediaUrlDraft}
                  onChange={(e) => setMediaUrlDraft(e.target.value)} aria-label="MOAP media URL" />
                <button type="button" style={SL_BTN_STYLE} onClick={() => {
                  try {
                    const parsed = new URL(mediaUrlDraft.trim());
                    if (parsed.protocol !== "https:") throw new Error("HTTPS required");
                    const faceIndex = item.selectedFaceIndex!;
                    onUpdate({ mediaFaces: { ...(item.mediaFaces ?? {}), [faceIndex]: { url: parsed.href, autoplay: true, muted: true } } });
                  } catch {
                    window.alert("媒体地址必须是有效的 HTTPS URL。");
                  }
                }}>设置网页面</button>
                <button type="button" style={SL_BTN_STYLE} onClick={() => {
                  const next = { ...(item.mediaFaces ?? {}) };
                  delete next[item.selectedFaceIndex!];
                  onUpdate({ mediaFaces: next });
                  setMediaUrlDraft("");
                }}>移除</button>
                <span style={{ gridColumn: "1 / -1", color: "#94a3b8", fontSize: 10 }}>
                  MOAP 目前支持 SL Box 六面预览；网站必须允许被 iframe 嵌入，媒体运行在受限 sandbox 中。
                </span>
              </div>
            )}
            {item && selectFaceMode && Number.isInteger(item.selectedFaceIndex) && (
              <div style={{ display: "flex", gap: 4, borderTop: "1px solid #3f4754", paddingTop: 6 }}>
                <button type="button" style={SL_BTN_STYLE} onClick={() => setFaceMaterialClipboard({ ...baseMatLayers, ...(item.selectedFaceMaterials?.[item.selectedFaceIndex!] ?? {}) })}>
                  複製此面材質
                </button>
                <button
                  type="button"
                  style={SL_BTN_STYLE}
                  disabled={!faceMaterialClipboard}
                  onClick={() => {
                    if (!faceMaterialClipboard) return;
                    const faceIndex = item.selectedFaceIndex!;
                    onUpdate({
                      selectedFaceMaterials: {
                        ...(item.selectedFaceMaterials ?? {}),
                        [faceIndex]: { ...faceMaterialClipboard },
                      },
                    });
                  }}
                >
                  貼上到此面
                </button>
                <button
                  type="button"
                  style={SL_BTN_STYLE}
                  onClick={() => {
                    const next = { ...(item.selectedFaceMaterials ?? {}) };
                    delete next[item.selectedFaceIndex!];
                    onUpdate({ selectedFaceMaterials: next });
                  }}
                >
                  清除此面覆蓋
                </button>
              </div>
            )}

            {item && materialSystem === "pbr" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, borderTop: "1px solid #3f4754", paddingTop: 6 }}>
                {(pbrChannel === "complete" || pbrChannel === "base") && (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Base Color 贴图
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) importPbrImage(f, "customBaseDataUrl"); e.currentTarget.value = ""; }} />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>基础图案
                      <select value={matLayers.baseLayer} onChange={(e) => updateMatLayer({ baseLayer: e.target.value as ObjectMaterialLayers["baseLayer"] })} style={SL_DARK_INPUT_STYLE}>
                        {BASE_LAYER_OPTIONS.map((option) => <option key={option.id} value={option.id}>{t(option.label)}</option>)}
                      </select>
                    </label>
                  </>
                )}
                {(pbrChannel === "complete" || pbrChannel === "metalRough") && (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>ORM 贴图 (R/AO G/Rough B/Metal)
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) importPbrImage(f, "customOrmDataUrl"); e.currentTarget.value = ""; }} />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Metalness / Roughness
                      <span style={{ display: "flex", gap: 3 }}>
                        <input type="number" min={0} max={1} step={0.05} style={SL_INPUT_STYLE} value={matLayers.metalness} onChange={(e) => updateMatLayer({ metalness: Math.max(0, Math.min(1, Number(e.target.value))) })} />
                        <input type="number" min={0} max={1} step={0.05} style={SL_INPUT_STYLE} value={matLayers.roughness} onChange={(e) => updateMatLayer({ roughness: Math.max(0, Math.min(1, Number(e.target.value))) })} />
                      </span>
                    </label>
                  </>
                )}
                {(pbrChannel === "complete" || pbrChannel === "normal") && (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Normal 贴图
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) importPbrImage(f, "customNormalDataUrl"); e.currentTarget.value = ""; }} />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Normal 强度
                      <input type="number" min={0} max={2} step={0.05} style={SL_INPUT_STYLE} value={matLayers.normalScale} onChange={(e) => updateMatLayer({ normalScale: Math.max(0, Math.min(2, Number(e.target.value))) })} />
                    </label>
                  </>
                )}
                {(pbrChannel === "complete" || pbrChannel === "emissive") && (
                  <>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Emissive 贴图
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) importPbrImage(f, "customEmissiveDataUrl"); e.currentTarget.value = ""; }} />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Emissive 强度
                      <input type="number" min={0} max={2.5} step={0.1} style={SL_INPUT_STYLE} value={matLayers.emissiveIntensity} onChange={(e) => updateMatLayer({ emissiveIntensity: Math.max(0, Math.min(2.5, Number(e.target.value))) })} />
                    </label>
                  </>
                )}
                <div style={{ gridColumn: "1 / -1", display: "flex", gap: 5 }}>
                  <button type="button" style={SL_BTN_STYLE} onClick={exportGltfMaterialAsset}>导出独立 glTF 材质</button>
                  <label style={{ ...SL_BTN_STYLE, cursor: "pointer" }}>导入 glTF 材质
                    <input type="file" accept=".gltf,.json,model/gltf+json,application/json" style={{ display: "none" }} onChange={(e) => { const file = e.target.files?.[0]; if (file) void importGltfMaterialAsset(file); e.currentTarget.value = ""; }} />
                  </label>
                </div>
              </div>
            )}

            {/* UV Mapping Section: 映射方式 / 水平重複 / 垂直重複 / 旋轉角度 / 偏移 */}
            <div style={{ borderTop: "1px solid #3f4754", paddingTop: 6, display: "grid", gridTemplateColumns: "92px 1fr", gap: 5, alignItems: "center" }}>
              <span>映射方式</span>
              <select
                value={mappingType}
                onChange={(e) => updateMatLayer({ mappingType: e.target.value as "default" | "planar" })}
                style={SL_DARK_INPUT_STYLE}
              >
                <option value="default">{t("預設")}</option>
                <option value="planar">{t("平面 (Planar)")}</option>
              </select>
              <span>{t("水平重複 (U)")}</span>
              <input
                type="number"
                step={0.1}
                disabled={!item}
                style={SL_INPUT_STYLE}
                value={(matLayers.repeatU ?? matLayers.repeat ?? 1).toFixed(2)}
                onChange={(e) => { const v = Math.max(0.1, Number(e.target.value) || 1); updateMatLayer({ repeatU: v, repeat: v }); }}
              />
              <span>{t("垂直重複 (V)")}</span>
              <input
                type="number"
                step={0.1}
                disabled={!item}
                style={SL_INPUT_STYLE}
                value={(matLayers.repeatV ?? matLayers.repeat ?? 1).toFixed(2)}
                onChange={(e) => updateMatLayer({ repeatV: Math.max(0.1, Number(e.target.value) || 1) })}
              />
              <span>偏移 U</span>
              <input type="number" step={0.01} disabled={!item} style={SL_INPUT_STYLE} value={(matLayers.uvOffsetU ?? 0).toFixed(2)} onChange={(e) => updateMatLayer({ uvOffsetU: Number(e.target.value) || 0 })} />
              <span>偏移 V</span>
              <input type="number" step={0.01} disabled={!item} style={SL_INPUT_STYLE} value={(matLayers.uvOffsetV ?? 0).toFixed(2)} onChange={(e) => updateMatLayer({ uvOffsetV: Number(e.target.value) || 0 })} />
              <span>旋轉角度</span>
              <input type="number" min={0} max={360} step={1} disabled={!item} style={SL_INPUT_STYLE} value={matLayers.uvRotationDeg.toFixed(1)} onChange={(e) => updateMatLayer({ uvRotationDeg: ((Number(e.target.value) % 360) + 360) % 360 })} />
              <span>貼圖對齊</span>
              <button type="button" style={SL_BTN_STYLE} disabled={!item} onClick={() => updateMatLayer({ repeat: 1, repeatU: 1, repeatV: 1, uvOffsetU: 0, uvOffsetV: 0, uvRotationDeg: 0 })}>重設 UV 對齊</button>
              <span>金屬度</span>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                disabled={!item}
                style={SL_INPUT_STYLE}
                value={(matLayers.metalness ?? 0).toFixed(2)}
                onChange={(e) => updateMatLayer({ metalness: Math.max(0, Math.min(1, Number(e.target.value) || 0)) })}
              />
              <span>粗糙度</span>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                disabled={!item}
                style={SL_INPUT_STYLE}
                value={matLayers.roughness.toFixed(2)}
                onChange={(e) => updateMatLayer({ roughness: Math.max(0, Math.min(1, Number(e.target.value) || 0.5)) })}
              />
            </div>
          </div>
        )}

        {/* ==================== TAB 5: 內容 (Content) ==================== */}
        {slTab === "content" && accountInventoryOpen && (
          <div role="dialog" aria-modal="true" aria-label="我的账户库存" style={{ position: "fixed", inset: 0, zIndex: "var(--z-modal)" as unknown as number, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ width: "min(520px, 94vw)", maxHeight: "min(680px, 86vh)", overflowY: "auto", background: "#202329", border: "1px solid #64748b", borderRadius: 6, padding: 12, color: "#e5e7eb", boxShadow: "0 18px 50px rgba(0,0,0,0.65)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                <strong style={{ color: "#fbbf24" }}>📦 我的账户库存</strong>
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" style={SL_BTN_STYLE} disabled={accountInventoryLoading} onClick={() => void openAccountInventory()}>刷新</button>
                  <button type="button" style={SL_BTN_STYLE} onClick={() => setAccountInventoryOpen(false)}>关闭</button>
                </div>
              </div>
              <div style={{ color: "#9ca3af", fontSize: 10, marginBottom: 8 }}>这里显示已转入账户、尚未放入任何物体的脚本和 Notecard。选择物品可将其放入当前选中的物体。</div>
              {inventoryCloudNotice && <div role="status" style={{ color: inventoryCloudNotice.includes("失败") ? "#fca5a5" : "#86efac", fontSize: 10, marginBottom: 8, overflowWrap: "anywhere" }}>{inventoryCloudNotice}</div>}
              {accountInventoryLoading ? <div role="status" style={{ padding: 16, color: "#cbd5e1" }}>正在读取账户库存…</div> : accountInventoryItems.length === 0 ? <div style={{ padding: 16, color: "#9ca3af", textAlign: "center" }}>账户库存为空。</div> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {accountInventoryItems.map((entry) => (
                    <div key={entry.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: 7, background: "#171a20", border: "1px solid #3f4754", borderRadius: 4 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.kind === "script" ? "📜" : "📝"} {entry.name}</div>
                        <div style={{ color: "#9ca3af", fontSize: 9 }}>{entry.kind === "script" ? (entry.language ?? "lsl").toUpperCase() : "Notecard"} · {entry.permissions?.modify === false ? "只读" : "可编辑"} · {entry.permissions?.copy === false ? "不可复制" : "可复制"}</div>
                      </div>
                      <button type="button" style={SL_BTN_STYLE} disabled={!item || !canModifyObjectInventory || inventoryCloudSyncing} onClick={() => void attachAccountItemToObject(entry)}>放入当前物体</button>
                    </div>
                  ))}
                </div>
              )}
              {!item && <div style={{ color: "#fca5a5", fontSize: 10, marginTop: 8 }}>请先在场景中选择一个物体，再执行放入操作。</div>}
            </div>
          </div>
        )}
        {slTab === "content" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
              <button type="button" style={SL_BTN_STYLE} disabled={!item || !canModifyObjectInventory} onClick={() => addInventoryItem("script")}>＋ 新建脚本</button>
              <button type="button" style={SL_BTN_STYLE} disabled={!item || !canModifyObjectInventory} onClick={() => addInventoryItem("notecard")}>＋ 新建 Notecard</button>
              <button type="button" style={{ ...SL_BTN_STYLE, gridColumn: "1 / -1" }} disabled={!copyableInventoryItems.length} onClick={downloadInventoryProject}>⇩ Explore in IDE · 导出项目 ZIP</button>
              <button type="button" style={{ ...SL_BTN_STYLE, gridColumn: "1 / -1" }} disabled={!item || !canModifyObjectInventory || inventoryCloudSyncing} onClick={() => void syncInventoryToCloud()}>{inventoryCloudSyncing ? "正在同步…" : "☁ 同步物体内容到云端"}</button>
              <button type="button" style={{ ...SL_BTN_STYLE, gridColumn: "1 / -1" }} disabled={inventoryCloudSyncing} onClick={() => void openAccountInventory()}>📦 我的账户库存（接收物品）</button>
              {inventoryCloudNotice && <div role="status" style={{ gridColumn: "1 / -1", color: inventoryCloudNotice.startsWith("云端同步完成") ? "#86efac" : "#fca5a5", fontSize: 9, overflowWrap: "anywhere" }}>{inventoryCloudNotice}</div>}
            </div>
            <input type="text" style={SL_INPUT_STYLE} placeholder="筛选物品名称或类型…" value={contentFilter} onChange={(e) => setContentFilter(e.target.value)} />
            <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 0.8fr) minmax(0, 1.4fr)", gap: 6 }}>
              <div style={{ minHeight: 180, maxHeight: 270, overflowY: "auto", background: "#1c2026", border: "1px solid #3f4754", borderRadius: 3, padding: 5 }}>
                <div style={{ color: "#fbbf24", fontWeight: 700, marginBottom: 5 }}>📁 物体内容 ({inventoryItems.length})</div>
                {filteredContents.length === 0 ? <div style={{ color: "#6b7280", padding: 6 }}>暂无物品</div> : (["script", "notecard"] as const).map((kind) => {
                  const folderItems = filteredContents.filter((entry) => entry.kind === kind);
                  if (!folderItems.length) return null;
                  return <div key={kind} style={{ marginBottom: 5 }}>
                    <div style={{ color: "#9ca3af", fontSize: 9, padding: "3px 2px" }}>📁 {kind === "script" ? "Scripts" : "Notecards"} ({folderItems.length})</div>
                    {folderItems.map((entry) => (
                      <div key={entry.id} style={{ display: "flex", alignItems: "center", gap: 3, padding: "3px 2px", background: selectedInventoryId === entry.id ? "#374151" : "transparent", borderRadius: 3 }}>
                        <button type="button" onClick={() => setSelectedInventoryId(entry.id)} style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left", color: "#e5e7eb", background: "transparent", border: 0, cursor: "pointer", fontSize: 10 }}>
                          {entry.kind === "script" ? "📜" : "📝"} {entry.name}{entry.permissions?.modify === false ? " 🔒" : ""}
                        </button>
                        <button type="button" title="删除物品" disabled={!canModifyObjectInventory || !isObjectInventoryItemModifiable(entry)} onClick={() => {
                          if (entry.kind === "script" && entry.running && item) onStopInventoryScript?.(item.instanceId, entry);
                          void removeInventoryItem(entry);
                        }} style={{ color: "#fca5a5", background: "transparent", border: 0, cursor: canModifyObjectInventory && isObjectInventoryItemModifiable(entry) ? "pointer" : "not-allowed" }}>×</button>
                      </div>
                    ))}
                  </div>;
                })}
              </div>
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                {!selectedInventoryItem ? <div style={{ color: "#9ca3af", padding: 12, border: "1px solid #3f4754", borderRadius: 3 }}>选择左侧物品以编辑内容。</div> : (
                  <>
                    <input aria-label="物品名称" style={SL_INPUT_STYLE} value={selectedInventoryItem.name} disabled={!canModifyObjectInventory || !canEditSelectedInventory} onChange={(e) => updateSelectedInventory({ name: e.target.value })} />
                    {selectedInventoryItem.kind === "script" ? (
                      <>
                        <select aria-label="脚本语言" style={SL_INPUT_STYLE} disabled={!canModifyObjectInventory || !canEditSelectedInventory} value={selectedInventoryItem.language ?? "lsl"} onChange={(e) => {
                          const language = e.target.value as ObjectScriptLanguage;
                          const currentSource = selectedInventoryItem.source ?? "";
                          const knownTemplates = (["lsl", "lua", "mono-csharp"] as ObjectScriptLanguage[]).map(defaultScriptSource);
                          if (selectedInventoryItem.running && item) onStopInventoryScript?.(item.instanceId, selectedInventoryItem);
                          const extension = scriptFileExtension(language);
                          const baseName = selectedInventoryItem.name.replace(/\.[^.]+$/, "");
                          updateSelectedInventory({
                            language,
                            name: `${baseName}.${extension}`,
                            running: false,
                            source: !currentSource.trim() || knownTemplates.includes(currentSource) ? defaultScriptSource(language) : currentSource,
                          });
                        }}>
                          <option value="lsl">LSL</option><option value="lua">Lua</option><option value="mono-csharp">Mono / C#</option>
                        </select>
                        <div style={{ color: selectedInventoryItem.running ? "#86efac" : "#9ca3af", fontSize: 9 }}>
                          状态：{selectedInventoryItem.running ? "运行中" : "已停止"} · {selectedInventoryItem.language?.toUpperCase() ?? "LSL"}
                        </div>
                        <textarea aria-label="脚本源代码" spellCheck={false} disabled={!canModifyObjectInventory || !canEditSelectedInventory} value={selectedInventoryItem.source ?? ""} onChange={(e) => {
                          if (selectedInventoryItem.running && item) onStopInventoryScript?.(item.instanceId, selectedInventoryItem);
                          updateSelectedInventory({ source: e.target.value, running: false });
                        }} style={{ ...SL_DARK_INPUT_STYLE, minHeight: 150, resize: "vertical", fontSize: 10, lineHeight: 1.45 }} />
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 3 }}>
                          <button type="button" style={SL_BTN_STYLE} disabled={selectedInventoryItem.language !== "lsl" || !onRunInventoryScript || !!selectedInventoryItem.running} onClick={() => {
                            if (item && onRunInventoryScript?.(item.instanceId, selectedInventoryItem)) updateSelectedInventory({ running: true });
                          }}>▶ 运行</button>
                          <button type="button" style={SL_BTN_STYLE} disabled={!selectedInventoryItem.running || !onStopInventoryScript} onClick={() => {
                            if (item) onStopInventoryScript?.(item.instanceId, selectedInventoryItem);
                            updateSelectedInventory({ running: false });
                          }}>■ 停止</button>
                          <button type="button" style={SL_BTN_STYLE} disabled={selectedInventoryItem.language !== "lsl" || !onResetInventoryScript} onClick={() => {
                            if (item) updateSelectedInventory({ running: onResetInventoryScript?.(item.instanceId, selectedInventoryItem) ?? false });
                          }}>↻ 重置</button>
                          <button type="button" style={SL_BTN_STYLE} disabled={selectedInventoryItem.permissions?.copy === false} onClick={downloadSelectedScript}>下载源文件</button>
                        </div>
                        <div style={{ color: "#fbbf24", fontSize: 9, lineHeight: 1.4 }}>脚本内容保存在物体中。当前仅 LSL 接入内置解释器；Lua 与 Mono/C# 可编辑和导出，执行引擎尚未接入。IDE 导出会下载对应源文件。</div>
                      </>
                    ) : (
                      <textarea aria-label="Notecard 内容" disabled={!canModifyObjectInventory || !canEditSelectedInventory} value={selectedInventoryItem.body ?? ""} onChange={(e) => updateSelectedInventory({ body: e.target.value })} placeholder="在此编辑 Notecard…" style={{ ...SL_DARK_INPUT_STYLE, minHeight: 190, resize: "vertical", fontSize: 10, lineHeight: 1.45 }} />
                    )}
                    <div style={{ borderTop: "1px solid #3f4754", paddingTop: 5, display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ color: "#fbbf24", fontWeight: 700 }}>跨账户转移</div>
                      <input type="email" aria-label="接收账户邮箱" placeholder="接收方 Imago 账号邮箱" value={inventoryRecipientEmail} onChange={(e) => setInventoryRecipientEmail(e.target.value)} style={SL_DARK_INPUT_STYLE} />
                      <button type="button" style={SL_BTN_STYLE} disabled={!selectedInventoryItem.permissions?.transfer || !inventoryRecipientEmail.trim() || inventoryCloudSyncing} onClick={() => void transferSelectedInventoryItem()}>向此账户转移物品</button>
                    </div>
                    <div style={{ borderTop: "1px solid #3f4754", paddingTop: 5, display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ color: "#fbbf24", fontWeight: 700 }}>单项权限</div>
                      {(["copy", "modify", "transfer"] as const).map((permission) => (
                        <label key={permission} style={{ display: "flex", alignItems: "center", gap: 5, color: "#d1d5db" }}>
                          <input type="checkbox" checked={selectedInventoryItem.permissions?.[permission] !== false} disabled={!canModifyObjectInventory} onChange={(e) => updateSelectedInventory({ permissions: { copy: selectedInventoryItem.permissions?.copy !== false, modify: selectedInventoryItem.permissions?.modify !== false, transfer: selectedInventoryItem.permissions?.transfer === true, [permission]: e.target.checked } }, true)} />
                          {permission === "copy" ? "允许复制" : permission === "modify" ? "允许修改" : "允许转移"}
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
            <div style={{ borderTop: "1px solid #3f4754", paddingTop: 6, display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ color: "#fbbf24", fontWeight: 700 }}>批量权限（应用到全部内容物品）</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
                <label><input type="checkbox" checked={batchCopyPermission} disabled={!canModifyObjectInventory} onChange={(e) => setBatchCopyPermission(e.target.checked)} /> 复制</label>
                <label><input type="checkbox" checked={batchModifyPermission} disabled={!canModifyObjectInventory} onChange={(e) => setBatchModifyPermission(e.target.checked)} /> 修改</label>
                <label title="保存后点击云端同步，权限才会写入服务端"><input type="checkbox" checked={batchTransferPermission} disabled={!canModifyObjectInventory} onChange={(e) => setBatchTransferPermission(e.target.checked)} /> 转移</label>
              </div>
              <button type="button" style={SL_BTN_STYLE} disabled={!inventoryItems.length} onClick={applyBatchInventoryPermissions}>应用批量权限</button>
            </div>
            {onExportEntireSkyboxGlb && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid #3f4754", paddingTop: 6 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10 }}>
                  <input type="checkbox" checked={exportIncludeTerrain} onChange={(e) => setExportIncludeTerrain(e.target.checked)} />
                  <span>导出地面（仅 0 标尺以上）</span>
                </label>
                <button type="button" style={SL_BTN_STYLE} onClick={() => void onExportEntireSkyboxGlb(exportIncludeTerrain)}>☁️ 导出整个场景为 .glb</button>
              </div>
            )}
          </div>
        )}

        {/* Bottom Quick Object Actions */}
        {item && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4, marginTop: 8, paddingTop: 6, borderTop: "1px solid #3f4754" }}>
            <button type="button" style={SL_BTN_STYLE} onClick={onDuplicate}>📋 複製</button>
            <button type="button" style={SL_BTN_STYLE} onClick={onSnapToGround}>⬇️ 貼地</button>
            <button type="button" style={{ ...SL_BTN_STYLE, color: "#fca5a5" }} onClick={onDelete}>🗑️ 刪除</button>
          </div>
        )}
      </aside>
    </>
  );
}
