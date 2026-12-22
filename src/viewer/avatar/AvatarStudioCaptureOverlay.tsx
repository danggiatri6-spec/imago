import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { AvatarExpressionPreset, AvatarGesturePreset } from "../../types";
import type { MirrorQualityMode } from "../social/InteractiveMirror";
import type { StudioLightingSettings } from "../social/CameraCapturePanel";
import type { AvatarStyleConfig } from "./avatarStyleConverter";
import type { AvatarAccessoryId, OutfitThemeId, VrmNativeWearableMesh } from "./freeAvatarCatalogue";
import { listSkinTextures, saveSkinTexture, type SkinTextureAsset } from "./skinTextureGalleryStore";
import { readSlWearableSkin, type SlWearableSkin } from "./slWearableSkin";
import { classifySlSkinVisualParameters } from "./slSkinVisualParamRegistry";
import { getUnmappedSlSkinEditorParameterIds } from "./SlShapeAndSkinEditor";
import { SL_INTERNAL_ANIMATIONS } from "./core/slInternalAnimations";
import { SL_ANIMATION_STATE_CATALOG } from "./core/slAnimationStateCatalog";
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
  onSelectBuiltInAvatarAsset?: (id: string, label: string) => void | Promise<unknown>;
  onApplyWelcomePackAsset?: (id: string, label: string, metadata: Record<string, unknown>) => void | Promise<void>;
  onApplyPlatformShapeAsset?: (id: string, label: string) => void;
  onApplyPlatformTextureAsset?: (id: string, label: string, zone: "head" | "upper" | "lower") => void;
  onApplyNativeSkinWearable?: (skin: SlWearableSkin) => void | Promise<void>;
  onApplyPlatformNativeSkinAsset?: (id: string, label: string) => void | Promise<void>;
  equippedRiggedWearableAssetIds?: string[];
  onToggleRiggedWearableAsset?: (id: string) => void;
  equippedPlatformAccessoryAssetIds?: string[];
  onTogglePlatformAccessoryAsset?: (id: string) => void;
  platformAccessoryTransforms?: Record<string, { position: [number, number, number]; rotation: [number, number, number]; scale: number }>;
  onChangePlatformAccessoryTransform?: (id: string, transform: { position: [number, number, number]; rotation: [number, number, number]; scale: number }) => void;
  mirrorMode: MirrorQualityMode;
  onToggleMirror: () => void;
  studioLighting: StudioLightingSettings;
  onChangeStudioLighting: (next: StudioLightingSettings) => void;
  onStatusNotice?: (msg: string) => void;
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
  const [wearableText, setWearableText] = useState("");
  const [wearableName, setWearableName] = useState("");
  const [wearableSkin, setWearableSkin] = useState<SlWearableSkin | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [shapeFile, setShapeFile] = useState<File | null>(null);
  const [shapeName, setShapeName] = useState("");
  const [shapeStats, setShapeStats] = useState<ShapeModelStats | null>(null);
  const [savedShapes, setSavedShapes] = useState<ShapeAsset[]>([]);
  const [shapeBusy, setShapeBusy] = useState(false);
  const [shapeError, setShapeError] = useState("");
  const [builtInAvatars, setBuiltInAvatars] = useState<Array<{id:string;name:string;format:string;metadata:Record<string,unknown>}>>([]);
  const [builtInAvatarError, setBuiltInAvatarError] = useState("");
  const [builtInClothing, setBuiltInClothing] = useState<Array<{id:string;name:string;format:string;compatibility:Record<string,unknown>}>>([]);
  const [builtInAccessories, setBuiltInAccessories] = useState<Array<{id:string;name:string;format:string;metadata:Record<string,unknown>;compatibility:Record<string,unknown>}>>([]);
  const [builtInShapes, setBuiltInShapes] = useState<Array<{id:string;name:string;format:string}>>([]);
  const [builtInSkins, setBuiltInSkins] = useState<Array<{id:string;name:string;format:string;compatibility:Record<string,unknown>}>>([]);
  const [builtInTextures, setBuiltInTextures] = useState<Array<{id:string;name:string;format:string}>>([]);
  const [platformTextureZone, setPlatformTextureZone] = useState<"head"|"upper"|"lower">("upper");
  const [selectedAccessoryForEdit, setSelectedAccessoryForEdit] = useState("");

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
    let cancelled=false;
    const apiBase=((import.meta.env.VITE_API_BASE_URL as string|undefined)??"").replace(/\/+$/, "");
    void Promise.all(["avatar","clothing","accessory","shape","skin","texture"].map(type =>
      fetch(apiBase+"/api/avatar-assets?type="+type,{credentials:"include"})
    )).then(async responses=>{
      if(responses.some(response=>!response.ok))throw new Error("无法完整读取平台 Avatar 默认资产目录。");
      const [avatarResult,clothingResult,accessoryResult,shapeResult,skinResult,textureResult]=await Promise.all(responses.map(response=>response.json())) as Array<{assets?:Array<Record<string,unknown>>}>;
      if(cancelled)return;
      setBuiltInAvatars((avatarResult.assets??[]).map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format),metadata:(asset.metadata??{}) as Record<string,unknown>})));
      setBuiltInClothing((clothingResult.assets??[]).map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format),compatibility:(asset.compatibility??{}) as Record<string,unknown>})));
      setBuiltInAccessories((accessoryResult.assets??[]).map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format),metadata:(asset.metadata??{}) as Record<string,unknown>,compatibility:(asset.compatibility??{}) as Record<string,unknown>})));
      setBuiltInShapes((shapeResult.assets??[]).filter(asset=>asset.format==="shape").map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format)})));
      setBuiltInSkins((skinResult.assets??[]).map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format),compatibility:(asset.compatibility??{}) as Record<string,unknown>})));
      setBuiltInTextures((textureResult.assets??[]).map(asset=>({id:String(asset.id),name:String(asset.name),format:String(asset.format)})));
    }).catch(error=>{if(!cancelled)setBuiltInAvatarError(error instanceof Error?error.message:"默认 Avatar 目录不可用。");});
    return ()=>{cancelled=true;};
  },[props.open]);

  useEffect(() => {
    if (!props.open) return;
    void refreshTextures().catch((error: unknown) => props.onStatusNotice?.(error instanceof Error ? error.message : "无法读取贴图库。"));
    void refreshShapes().catch((error: unknown) => props.onStatusNotice?.(error instanceof Error ? error.message : "无法读取 Shape 库。"));
  }, [props.open]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const item of textures) next[item.id] = URL.createObjectURL(item.blob);
    setPreviewUrls(next);
    return () => Object.values(next).forEach((url) => URL.revokeObjectURL(url));
  }, [textures]);

if (!props.open) return null;

  const uploadTexture = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      await saveSkinTexture(file);
      await refreshTextures();
      props.onStatusNotice?.("贴图已保存到 Textures 贴图库；尚未创建或穿戴 Skin。");
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : "贴图上传失败。");
    } finally {
      setBusy(false);
    }
  };

  const importNativeSkinWearable = async (file?: File) => {
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith(".wearable")) throw new Error("请选择 Second Life 原生 .wearable 文件。");
      const source = await file.text();
      const skin = readSlWearableSkin(source);
      setWearableText(source);
      setWearableName(skin.name);
      setWearableSkin(skin);
      const parameterReport = classifySlSkinVisualParameters(skin.parameters);
      const unmappedCount = getUnmappedSlSkinEditorParameterIds(skin.parameters).length;
      const unknownCount = Object.keys(parameterReport.unsupported).length;
      props.onStatusNotice?.(`已读取 SL Skin wearable：${skin.name}（${Object.keys(skin.textures).length} 个纹理 UUID，${Object.keys(skin.parameters).length} 个参数）。${unknownCount} 个未知参数 ID、${unmappedCount} 个尚无编辑器控件的官方参数；原始参数值均会保留。点击“穿戴 Skin”将从平台 Texture 资产库解析并应用。`);
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? `SL Skin 导入失败：${error.message}` : "SL Skin 导入失败。");
    }
  };

  const exportNativeSkinWearable = () => {
    if (!wearableText) return;
    const blob = new Blob([wearableText], { type: "application/vnd.secondlife.wearable" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (wearableName.trim() || "Second-Life-Skin") + ".wearable";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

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
      if (meshCount < 1 || vertexCount < 1) throw new Error("文件中没有检测到有效的 3D 网格。");
      setShapeFile(file);
      setShapeName(file.name.replace(/\.[^.]+$/, "") || "My Shape");
      setShapeStats({ meshCount, vertexCount, triangleCount });
      props.onStatusNotice?.(`模型检查完成：${meshCount} 个网格，${vertexCount.toLocaleString()} 个顶点。`);
    } catch (error) {
      setShapeFile(null);
      setShapeStats(null);
      setShapeError(error instanceof Error ? error.message : "模型导入失败，请检查文件格式。");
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
      props.onStatusNotice?.("Shape 已保存到 Imago 云端 My Shapes；不会自动替换或穿戴当前 Avatar。");
    } catch (error) {
      setShapeError(error instanceof Error ? error.message : "Shape 保存失败。");
    } finally {
      setShapeBusy(false);
    }
  };

  const exportShape = async (shape: ShapeAsset) => {
    try {
      await downloadShapeAsset(shape);
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : "云端 Shape 下载失败。");
    }
  };

  const removeShape = async (id: string) => {
    try {
      await deleteShapeAsset(id);
      await refreshShapes();
      props.onStatusNotice?.("Shape 已从 Imago 云端删除。");
    } catch (error) {
      props.onStatusNotice?.(error instanceof Error ? error.message : "删除 Shape 失败。");
    }
  };

  return (
    <div className="avatar-studio-overlay" role="region" aria-label="外观" style={{ position: "fixed", inset: 0, zIndex: 42, pointerEvents: "none" }}>
      <button type="button" onClick={props.onClose} onPointerDown={(event) => event.stopPropagation()} style={{ position: "fixed", top: "calc(12px + env(safe-area-inset-top, 0px))", left: 12, pointerEvents: "auto", padding: "8px 14px", borderRadius: 999, border: "1px solid rgba(255,255,255,.22)", background: "rgba(15,23,42,.92)", color: "#f8fafc", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>← 返回</button>
      <section aria-label="Skin 与 Shape 编辑器" style={{ position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "min(920px,calc(100vw - 28px))", maxHeight: "min(86vh,900px)", overflowY: "auto", padding: 20, borderRadius: 16, border: "1px solid rgba(255,255,255,.16)", background: "rgba(8,15,30,.96)", color: "#f8fafc", pointerEvents: "auto", boxShadow: "0 24px 80px rgba(0,0,0,.45)" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Skin / Shape</h2>
        <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: 12 }}>上传原始贴图与创建 Skin 是两个独立步骤。贴图可以重复用于不同 Skin。</p>
        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <div><h3 style={{margin:"0 0 4px",fontSize:15}}>Welcome Pack · 平台默认 Avatar</h3><p style={{margin:0,color:"#94a3b8",fontSize:11}}>一键加载 Avatar、Shape、SL Skin、SL Bento 衣服、Accessory 和分区 Texture。旧版仅标记 welcomePack: true 的资产仍按完整 Avatar 单体加载。</p></div>
            <span style={{fontSize:10,color:"#94a3b8"}}>{builtInAvatars.length} 个可用</span>
          </div>
          {builtInAvatarError&&<p role="alert" style={{fontSize:11,color:"#fca5a5"}}>{builtInAvatarError}</p>}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(190px,1fr))",gap:7,marginTop:10}}>
            {builtInAvatars.map(asset=>{
              const manifest=asset.metadata.welcomePack;
              const welcome=manifest===true || (Boolean(manifest)&&typeof manifest==="object") || /welcome\s*pack/i.test(asset.name);
              const multiAsset=Boolean(manifest)&&typeof manifest==="object";
              return <button key={asset.id} type="button" disabled={busy||(!props.onSelectBuiltInAvatarAsset&&!props.onApplyWelcomePackAsset)} onClick={()=>{setBusy(true);void Promise.resolve(multiAsset?props.onApplyWelcomePackAsset?.(asset.id,asset.name,asset.metadata):props.onSelectBuiltInAvatarAsset?.(asset.id,asset.name)).catch(error=>props.onStatusNotice?.(error instanceof Error?error.message:"Welcome Pack 加载失败。")).finally(()=>setBusy(false));}} style={{textAlign:"left",padding:"10px 12px",borderRadius:8,border:welcome?"1px solid #60a5fa":"1px solid rgba(255,255,255,.14)",background:welcome?"rgba(37,99,235,.2)":"rgba(255,255,255,.035)",color:"#f8fafc",cursor:"pointer"}}>
                <strong style={{display:"block",fontSize:12}}>{welcome?"🎁 ":"🧍 "}{asset.name}</strong><span style={{display:"block",fontSize:10,color:"#94a3b8",marginTop:4}}>{asset.format.toUpperCase()} · {welcome?"Welcome Pack":"完整 Avatar"}</span>
                <span style={{display:"block",fontSize:10,color:"#93c5fd",marginTop:6}}>{multiAsset?"加载完整多资产套装":welcome?"加载完整 Avatar":"加载完整 Avatar"} →</span>
              </button>;
            })}
            {builtInAvatars.length===0&&!builtInAvatarError&&<p style={{fontSize:11,color:"#94a3b8",margin:0}}>管理员尚未发布完整 Avatar。发布后会自动出现在这里。</p>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <div><h3 style={{margin:"0 0 4px",fontSize:15}}>Rigged Clothing · SL Bento</h3><p style={{margin:0,color:"#94a3b8",fontSize:11}}>已发布且通过 SL Bento 直接骨架匹配的衣服可一键穿戴；其他骨架目前只显示兼容状态，不会强行绑定。</p></div>
            <span style={{fontSize:10,color:"#94a3b8"}}>{builtInClothing.length} 件</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(190px,1fr))",gap:7,marginTop:10}}>
            {builtInClothing.map(asset=>{
              const direct=asset.compatibility.match==="direct"&&asset.compatibility.rigProfile==="sl-bento";
              const equipped=(props.equippedRiggedWearableAssetIds??[]).includes(asset.id);
              return <button key={asset.id} type="button" disabled={!direct||!props.onToggleRiggedWearableAsset} onClick={()=>props.onToggleRiggedWearableAsset?.(asset.id)} style={{textAlign:"left",padding:"10px 12px",borderRadius:8,border:equipped?"1px solid #60a5fa":"1px solid rgba(255,255,255,.14)",background:equipped?"rgba(37,99,235,.2)":"rgba(255,255,255,.035)",color:"#f8fafc",cursor:direct?"pointer":"not-allowed",opacity:direct?1:.58}}>
                <strong style={{display:"block",fontSize:12}}>{asset.name}</strong>
                <span style={{display:"block",fontSize:10,color:"#94a3b8",marginTop:4}}>{asset.format.toUpperCase()} · {String(asset.compatibility.rigProfile??"unknown")} · {String(asset.compatibility.match??"review")}</span>
                <span style={{display:"block",fontSize:10,color:direct?"#86efac":"#fcd34d",marginTop:6}}>{direct?(equipped?"点击卸下":"点击穿戴"):"尚不支持自动穿戴，需完成重定向适配"}</span>
              </button>;
            })}
            {builtInClothing.length===0&&<p style={{fontSize:11,color:"#94a3b8",margin:0}}>管理员尚未发布 Rigged Clothing。</p>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <div><h3 style={{margin:"0 0 4px",fontSize:15}}>平台 Accessory · SL Bento 附着点</h3><p style={{margin:0,color:"#94a3b8",fontSize:11}}>发布的 GLB/VRM 配件按资产 metadata.attachmentPoint 附着到头部、胸部、骨盆、左右手或左右脚；未指定时默认胸部。</p></div>
            <span style={{fontSize:10,color:"#94a3b8"}}>{builtInAccessories.length} 件</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(190px,1fr))",gap:7,marginTop:10}}>
            {builtInAccessories.map(asset=>{
              const point=String(asset.metadata.attachmentPoint??asset.compatibility.attachmentPoint??"chest").toLowerCase();
              const valid=["head","chest","pelvis","left_hand","right_hand","left_foot","right_foot"].includes(point);
              const equipped=(props.equippedPlatformAccessoryAssetIds??[]).includes(asset.id);
              return <button key={asset.id} type="button" disabled={!valid||!props.onTogglePlatformAccessoryAsset} onClick={()=>props.onTogglePlatformAccessoryAsset?.(asset.id)} style={{textAlign:"left",padding:"10px 12px",borderRadius:8,border:equipped?"1px solid #60a5fa":"1px solid rgba(255,255,255,.14)",background:equipped?"rgba(37,99,235,.2)":"rgba(255,255,255,.035)",color:"#f8fafc",cursor:valid?"pointer":"not-allowed",opacity:valid?1:.58}}>
                <strong style={{display:"block",fontSize:12}}>{asset.name}</strong>
                <span style={{display:"block",fontSize:10,color:"#94a3b8",marginTop:4}}>{asset.format.toUpperCase()} · {point}</span>
                <span style={{display:"block",fontSize:10,color:valid?"#86efac":"#fcd34d",marginTop:6}}>{valid?(equipped?"点击卸下":"点击附着"):"不支持的附着点"}</span>
              </button>;
            })}
            {builtInAccessories.length===0&&<p style={{fontSize:11,color:"#94a3b8",margin:0}}>管理员尚未发布平台 Accessory。</p>}
          </div>
          {builtInAccessories.length>0&&<div style={{marginTop:10,padding:10,border:"1px solid rgba(96,165,250,.3)",borderRadius:8}}>
            <label style={{fontSize:11,color:"#cbd5e1"}}>配件位置 / 旋转编辑
              <select value={selectedAccessoryForEdit} onChange={e=>setSelectedAccessoryForEdit(e.target.value)} style={{display:"block",width:"100%",marginTop:5,padding:7,background:"#0f172a",color:"white",border:"1px solid #475569",borderRadius:5}}>
                <option value="">选择一个配件</option>{builtInAccessories.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}
              </select>
            </label>
            {selectedAccessoryForEdit&&(()=>{
              const v=props.platformAccessoryTransforms?.[selectedAccessoryForEdit]??{position:[0,0,0] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:1};
              const change=(kind:"position"|"rotation",axis:0|1|2,n:number)=>props.onChangePlatformAccessoryTransform?.(selectedAccessoryForEdit,{...v,[kind]:v[kind].map((old,index)=>index===axis?n:old) as [number,number,number]});
              return <div style={{marginTop:8}}>
                {(["position","rotation"] as const).map(kind=><div key={kind} style={{marginTop:7}}>
                  <div style={{fontSize:10,color:"#94a3b8"}}>{kind==="position"?"位置 X/Y/Z（米）":"旋转 X/Y/Z（弧度）"}</div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6}}>
                    {[0,1,2].map(axis=><input key={axis} aria-label={kind+" "+axis} type="number" min="-2" max="2" step="0.01" value={v[kind][axis]} onChange={e=>change(kind,axis as 0|1|2,Math.max(-2,Math.min(2,Number(e.target.value)||0)))} style={{width:"100%",boxSizing:"border-box",padding:5,background:"#0f172a",color:"white",border:"1px solid #475569",borderRadius:4}}/>)}
                  </div>
                </div>)}
                <label style={{display:"block",fontSize:10,color:"#cbd5e1",marginTop:8}}>缩放 {v.scale.toFixed(2)}×<input type="range" min="0.05" max="5" step="0.05" value={v.scale} onChange={e=>props.onChangePlatformAccessoryTransform?.(selectedAccessoryForEdit,{...v,scale:Number(e.target.value)})} style={{display:"block",width:"100%"}}/></label>
                <button type="button" onClick={()=>props.onChangePlatformAccessoryTransform?.(selectedAccessoryForEdit,{position:[0,0,0],rotation:[0,0,0],scale:1})} style={{marginTop:8,padding:"5px 9px",background:"#334155",color:"white",border:"1px solid #64748b",borderRadius:5}}>重置变换</button>
              </div>;
            })()}
          </div>}
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <h3 style={{margin:"0 0 5px",fontSize:15}}>Shape · 平台体型预设</h3>
          <p style={{margin:"0 0 10px",fontSize:11,color:"#94a3b8"}}>只会应用经过校验的 Imago SL Shape v3 参数文件；GLB / OBJ / DAE 是模型资产，不会冒充滑块体型预设。</p>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",gap:7}}>
            {builtInShapes.map(asset=><button key={asset.id} type="button" disabled={!props.onApplyPlatformShapeAsset||busy} onClick={()=>props.onApplyPlatformShapeAsset?.(asset.id,asset.name)} style={{textAlign:"left",padding:"9px 11px",borderRadius:8,border:"1px solid rgba(255,255,255,.14)",background:"rgba(255,255,255,.04)",color:"#f8fafc",cursor:"pointer"}}><strong style={{display:"block",fontSize:12}}>{asset.name}</strong><span style={{fontSize:10,color:"#93c5fd"}}>SL Shape v3 · 应用体型</span></button>)}
            {builtInShapes.length===0&&<span style={{fontSize:11,color:"#94a3b8"}}>尚无已发布的 SL Shape 参数预设。</span>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <h3 style={{margin:"0 0 5px",fontSize:15}}>Skin · 平台皮肤资产</h3>
          <p style={{margin:"0 0 10px",fontSize:11,color:"#94a3b8"}}>平台 Skin 使用 SL 原生 .wearable（LLWearable v22 / type 1）。管理员发布的资产可直接穿戴；纹理 UUID 必须能在平台 Texture 库中解析。</p>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",gap:7}}>
            {builtInSkins.map(asset=><button key={asset.id} type="button" disabled={!props.onApplyPlatformNativeSkinAsset||busy} onClick={()=>void props.onApplyPlatformNativeSkinAsset?.(asset.id,asset.name)} style={{textAlign:"left",padding:"9px 11px",borderRadius:8,border:"1px solid rgba(255,255,255,.14)",background:"rgba(255,255,255,.04)",color:"#f8fafc",cursor:"pointer"}}><strong style={{display:"block",fontSize:12}}>{asset.name}</strong><span style={{fontSize:10,color:"#93c5fd"}}>{asset.format.toUpperCase()} · 点击穿戴 SL 原生 Skin</span></button>)}
            {builtInSkins.length===0&&<span style={{fontSize:11,color:"#94a3b8"}}>尚无已发布 Skin。</span>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <div><h3 style={{margin:"0 0 5px",fontSize:15}}>Texture · 平台贴图</h3><p style={{margin:0,fontSize:11,color:"#94a3b8"}}>选择身体区域后应用 Albedo；不会把普通图片自动识别成完整 Skin。</p></div>
            <select value={platformTextureZone} onChange={event=>setPlatformTextureZone(event.currentTarget.value as "head"|"upper"|"lower")} style={{padding:"7px 9px",borderRadius:7,background:"#0f172a",color:"#f8fafc",border:"1px solid rgba(255,255,255,.2)"}}>
              <option value="head">Head / 头部</option><option value="upper">Upper / 上身</option><option value="lower">Lower / 下身</option>
            </select>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",gap:7,marginTop:10}}>
            {builtInTextures.map(asset=><button key={asset.id} type="button" disabled={!props.onApplyPlatformTextureAsset||busy} onClick={()=>props.onApplyPlatformTextureAsset?.(asset.id,asset.name,platformTextureZone)} style={{textAlign:"left",padding:"9px 11px",borderRadius:8,border:"1px solid rgba(255,255,255,.14)",background:"rgba(255,255,255,.04)",color:"#f8fafc",cursor:"pointer"}}><strong style={{display:"block",fontSize:12}}>{asset.name}</strong><span style={{fontSize:10,color:"#93c5fd"}}>{asset.format.toUpperCase()} · 应用到 {platformTextureZone.toUpperCase()}</span></button>)}
            {builtInTextures.length===0&&<span style={{fontSize:11,color:"#94a3b8"}}>尚无已发布 Texture。</span>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: "0 0 4px", fontSize: 15 }}>Second Life 内置动作 · Internal Animations</h3>
              <p style={{ margin: 0, color: "#94a3b8", fontSize: 11 }}>按 SL Wiki 的 UUID、优先级与循环标记整理；选择动作即可驱动当前 Avatar。移动输入期间，行走/奔跑等移动动作优先。</p>
            </div>
            <button type="button" onClick={() => props.onChangeGesture("idle")} style={{ padding: "7px 11px", border: "1px solid rgba(255,255,255,.2)", borderRadius: 7, background: props.gesture === "idle" ? "#2563eb" : "transparent", color: "white", fontSize: 11 }}>停止动作 / Stand</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 7, marginTop: 12 }}>
            {SL_INTERNAL_ANIMATIONS.map((animation) => (
              <button key={animation.id} type="button" aria-pressed={props.gesture === animation.gesture} onClick={() => props.onChangeGesture(animation.gesture)} style={{ textAlign: "left", padding: "9px 10px", borderRadius: 8, border: props.gesture === animation.gesture ? "1px solid #60a5fa" : "1px solid rgba(255,255,255,.14)", background: props.gesture === animation.gesture ? "rgba(37,99,235,.24)" : "rgba(255,255,255,.035)", color: "#f8fafc", cursor: "pointer" }}>
                <span style={{ display: "block", fontSize: 12, fontWeight: 700 }}>{animation.labelZh} / {animation.labelEn}</span>
                <span style={{ display: "block", marginTop: 4, color: "#94a3b8", fontSize: 9 }}>UUID: {animation.uuid.slice(0, 8)}… · P{animation.priority}</span>
                <span style={{ display: "block", marginTop: 2, color: "#94a3b8", fontSize: 9 }}>{animation.looped ? "循环 Loop" : "单次 Once"}{animation.viewerAutoStop ? " · Viewer 自动停止" : ""}</span>
              </button>
            ))}
          </div>
        </div>

        <details style={{ ...panelStyle, marginBottom: 14 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>
            完整 SL 动画状态目录 · Full SL Animation Catalog
            <span style={{ marginLeft: 8, color: "#94a3b8", fontSize: 11, fontWeight: 400 }}>
              {SL_ANIMATION_STATE_CATALOG.length} states · {SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.userPlayable).length} user-playable · {SL_INTERNAL_ANIMATIONS.length} local BVH clips
            </span>
          </summary>
          <p style={{ color: "#94a3b8", fontSize: 11, margin: "9px 0" }}>
            目录从 Second Life Viewer 的 llanimationstates.cpp 生成。只有带有本地 BVH 资源且已接入播放映射的动作可以点击；其余条目目前仅提供官方名称和 UUID，不会伪装成可播放动作。
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 6, maxHeight: 420, overflowY: "auto" }}>
            {SL_ANIMATION_STATE_CATALOG.map((entry) => {
              const playable = SL_INTERNAL_ANIMATIONS.find((animation) => animation.uuid === entry.uuid);
              return (
                <button key={entry.uuid} type="button" disabled={!playable} onClick={() => playable && props.onChangeGesture(playable.gesture)} style={{ textAlign: "left", padding: "7px 9px", borderRadius: 7, border: "1px solid rgba(255,255,255,.12)", background: playable ? "rgba(37,99,235,.12)" : "rgba(255,255,255,.025)", color: playable ? "#e2e8f0" : "#64748b", cursor: playable ? "pointer" : "not-allowed", opacity: playable ? 1 : .72 }}>
                  <span style={{ display: "block", fontSize: 11, fontWeight: 650 }}>{entry.name}</span>
                  <span style={{ display: "block", marginTop: 3, fontSize: 9, color: "#94a3b8" }}>{entry.uuid}</span>
                  <span style={{ display: "block", marginTop: 3, fontSize: 9, color: playable ? "#86efac" : "#fbbf24" }}>{playable ? "本地可播放 · Bundled" : entry.userPlayable ? "待补 BVH 资源 · User action" : "Viewer 内部状态 · Internal"}</span>
                </button>
              );
            })}
          </div>
        </details>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14 }}>
          <div style={panelStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Textures · 贴图库</h3>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: busy ? "wait" : "pointer", fontSize: 13, fontWeight: 700 }}>
              {busy ? "正在上传…" : "上传贴图"}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { void uploadTexture(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
            </label>
            <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 12px" }}>PNG / JPG / WEBP，256–8192 px，最大 20 MB。上传不会自动生成 Skin 或穿戴。</p>
            {textures.length === 0 ? <p style={{ color: "#94a3b8", fontSize: 13 }}>贴图库为空。先上传一张皮肤贴图。</p> : (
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
            <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Second Life 原生 Skin · .wearable</h3>
            <p style={{ margin: "0 0 10px", color: "#94a3b8", fontSize: 12 }}>仅接受 SL LLWearable v22、Skin 类型（type 1）。文件内保存 SL 纹理资产 UUID 和外观参数；贴图图片必须作为独立 SL Texture 资产存在，不能把任意图片直接包装成可穿戴 Skin。</p>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>
              导入 .wearable
              <input type="file" accept=".wearable,text/plain,application/vnd.secondlife.wearable" onChange={(event) => { void importNativeSkinWearable(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
            </label>
            {wearableText ? <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: "rgba(16,185,129,.08)" }}>
              <strong style={{ display: "block", fontSize: 13 }}>{wearableName}</strong>
              <span style={{ display: "block", marginTop: 4, color: "#94a3b8", fontSize: 11 }}>已通过 SL 原生结构校验 · 可原样导出</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}><button type="button" disabled={!wearableSkin || !props.onApplyNativeSkinWearable || busy} onClick={() => { if (wearableSkin) void props.onApplyNativeSkinWearable?.(wearableSkin); }} style={{ padding: "8px 12px", border: 0, borderRadius: 7, background: "#2563eb", color: "white", fontWeight: 700 }}>穿戴 Skin</button><button type="button" onClick={exportNativeSkinWearable} style={{ padding: "8px 12px", border: 0, borderRadius: 7, background: "#059669", color: "white", fontWeight: 700 }}>导出 .wearable</button></div>
            </div> : <p style={{ margin: "10px 0 0", color: "#94a3b8", fontSize: 12 }}>尚未导入原生 Skin wearable。</p>}
          </div>
        </div>

        <div style={{ ...panelStyle, marginTop: 14 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Shape · 导入模型并另存为 Shape</h3>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "#2563eb", color: "white", cursor: shapeBusy ? "wait" : "pointer", fontSize: 13, fontWeight: 700 }}>
            {shapeBusy ? "正在检查模型…" : "导入 OBJ / DAE / GLB"}
            <input type="file" accept=".obj,.dae,.glb,model/obj,model/vnd.collada+xml,model/gltf-binary" disabled={shapeBusy} onChange={(event) => { void inspectShapeFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} style={{ display: "none" }} />
          </label>
          <p style={{ color: "#94a3b8", fontSize: 11, margin: "8px 0 12px" }}>支持 OBJ、DAE、GLB，单文件最大 100 MB。导入后会检查网格数据，再保存为独立 Shape 资产。</p>
          {shapeError ? <p role="alert" style={{ color: "#fca5a5", fontSize: 12 }}>{shapeError}</p> : null}
          {shapeFile && shapeStats ? <div style={{ marginTop: 10, padding: 12, borderRadius: 9, background: "rgba(37,99,235,.12)", border: "1px solid rgba(96,165,250,.25)" }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{shapeFile.name}</div>
            <div style={{ color: "#94a3b8", fontSize: 11, margin: "5px 0 10px" }}>{shapeFile.size < 1024 * 1024 ? `${(shapeFile.size / 1024).toFixed(1)} KB` : `${(shapeFile.size / 1024 / 1024).toFixed(2)} MB`} · {shapeStats.meshCount} 个网格 · {shapeStats.vertexCount.toLocaleString()} 顶点 · {shapeStats.triangleCount.toLocaleString()} 三角面</div>
            <label style={{ display: "block", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>Shape 名称</label>
            <input value={shapeName} onChange={(event) => setShapeName(event.currentTarget.value)} maxLength={120} placeholder="输入 Shape 名称" style={{ boxSizing: "border-box", width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,.18)", background: "#0f172a", color: "white" }} />
            <button type="button" onClick={() => void saveImportedShape()} disabled={shapeBusy || !shapeName.trim()} style={{ width: "100%", marginTop: 10, padding: "10px 14px", border: 0, borderRadius: 8, background: shapeName.trim() ? "#059669" : "#475569", color: "white", fontWeight: 700, cursor: shapeName.trim() ? "pointer" : "not-allowed" }}>另存为 Shape</button>
          </div> : null}
          <div style={{ marginTop: 14 }}>
            <h4 style={{ margin: "0 0 8px", fontSize: 13 }}>My Shapes · 已保存的 Shape</h4>
            {savedShapes.length === 0 ? <p style={{ margin: 0, color: "#94a3b8", fontSize: 12 }}>还没有保存的 Shape。</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 8 }}>
              {savedShapes.map((shape) => <div key={shape.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 9, borderRadius: 8, background: "rgba(255,255,255,.05)" }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shape.name}</div><div style={{ color: "#94a3b8", fontSize: 10 }}>{shape.format.toUpperCase()} · {shape.meshCount} 网格 · {shape.vertexCount.toLocaleString()} 顶点</div></div>
                <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                  <button type="button" onClick={() => exportShape(shape)} style={{ padding: "6px 9px", border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", color: "white", fontSize: 11 }}>导出</button>
                  <button type="button" onClick={() => void removeShape(shape.id)} style={{ padding: "6px 9px", border: "1px solid rgba(248,113,113,.35)", borderRadius: 6, background: "transparent", color: "#fca5a5", fontSize: 11 }}>删除</button>
                </div>
              </div>)}
            </div>}
          </div>
          <p style={{ color: "#94a3b8", fontSize: 11, margin: "12px 0 0" }}>Shape 文件保存在 Imago 云端账户资产库，可跨设备访问。OBJ / DAE 的外部材质与贴图依赖暂不打包；需要保留完整材质时建议使用自包含 GLB。</p>
        </div>
      </section>
    </div>
  );
}
