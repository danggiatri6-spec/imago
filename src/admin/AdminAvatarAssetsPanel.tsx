import { useCallback, useEffect, useRef, useState } from "react";
import { inspectRiggedWearable, type RiggedWearableReport } from "../viewer/avatar/riggedWearableImport";
import { readSlWearableSkin } from "../viewer/avatar/slWearableSkin";

type AssetType = "avatar" | "shape" | "skin" | "clothing" | "accessory" | "texture";
interface AvatarAsset {
  id: string; type: AssetType; name: string; description: string; format: string;
  contentType: string; size: number; sha256: string; isBuiltin: boolean; publicationState: "draft"|"published"|"archived";
  compatibility: Record<string, unknown>; createdAt: string; updatedAt: string;
}
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/+$/, "");
const TYPES: Array<{value:AssetType;label:string;accept:string}> = [
  {value:"avatar",label:"完整 Avatar",accept:".vrm"},
  {value:"shape",label:"Shape（参数预设 / 模型）",accept:".shape.json,.glb,.obj,.dae"},
  {value:"skin",label:"Second Life Skin（.wearable）",accept:".wearable"},
  {value:"clothing",label:"Clothing",accept:".glb,.vrm"},
  {value:"accessory",label:"Accessory",accept:".glb,.vrm"},
  {value:"texture",label:"Texture",accept:".png,.jpg,.jpeg,.webp"},
];
async function api(path:string,init:RequestInit={}):Promise<any>{
  const response=await fetch(API_BASE+path,{...init,credentials:"include"});
  if(!response.ok){let message="Avatar 资产请求失败";try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
  return response.status===204?undefined:response.json();
}
export function AdminAvatarAssetsPanel({onNotice}:{onNotice:(message:string)=>void}) {
  const [type,setType]=useState<AssetType>("avatar");
  const [name,setName]=useState("");
  const [description,setDescription]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [compatibility,setCompatibility]=useState("{}");
  const [metadata,setMetadata]=useState("{}");
  const [assets,setAssets]=useState<AvatarAsset[]>([]);
  const [busy,setBusy]=useState(false);
  const [rigInspecting,setRigInspecting]=useState(false);
  const [rigReport,setRigReport]=useState<RiggedWearableReport|null>(null);
  const [error,setError]=useState("");
  const rigInspectionSequence=useRef(0);
  const refresh=useCallback(async()=>{try{const result=await api("/api/admin/avatar-assets");setAssets(Array.isArray(result.assets)?result.assets:[]);setError("");}catch(e){setError(e instanceof Error?e.message:"读取失败");}},[]);
  useEffect(()=>{void refresh();},[refresh]);
  const upload=async()=>{
    if(!file||!name.trim()){setError("请填写资产名称并选择文件。");return;}
    if(type==="clothing"&&(!rigReport||rigReport.match==="not-rigged")){setError("Rigged Clothing 必须包含 SkinnedMesh、骨架和蒙皮权重。");return;}
    setBusy(true);setError("");
    try{
      JSON.parse(compatibility);JSON.parse(metadata);
      const body=new FormData();body.set("type",type);body.set("name",name.trim());body.set("description",description);
      body.set("compatibility",compatibility);body.set("metadata",metadata);body.set("file",file);
      await api("/api/admin/avatar-assets",{method:"POST",body});
      setName("");setDescription("");setFile(null);onNotice("资产已上传，当前为草稿；发布后才会进入用户默认资产库。");await refresh();
    }catch(e){setError(e instanceof Error?e.message:"上传失败");}
    finally{setBusy(false);}
  };
  const setPublication=async(asset:AvatarAsset,state:"published"|"archived"|"draft")=>{
    if(state==="published"&&asset.type==="clothing"&&(asset.compatibility?.match!=="direct"||asset.compatibility?.rigProfile!=="sl-bento")){setError("当前只能发布 SL Bento 直接匹配的 Rigged Clothing；其他骨架请保留草稿，等待重定向适配。");return;}
    setBusy(true);setError("");
    try{await api(`/api/admin/avatar-assets/${asset.id}/publication`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({state})});onNotice(state==="published"?"已发布为平台默认资产。":state==="archived"?"已从默认资产库撤下。":"已退回草稿。");await refresh();}
    catch(e){setError(e instanceof Error?e.message:"发布状态更新失败");}
    finally{setBusy(false);}
  };
  const updateWelcomePack=(field:string,value:unknown)=>{
    try{const current=JSON.parse(metadata) as Record<string,unknown>;if(!current||typeof current!=="object"||Array.isArray(current))throw new Error("元数据必须是 JSON 对象。");const previous=current.welcomePack&&typeof current.welcomePack==="object"&&!Array.isArray(current.welcomePack)?current.welcomePack as Record<string,unknown>:{};const welcomePack:Record<string,unknown>={...previous,version:1};if(value===undefined||value==="")delete welcomePack[field];else welcomePack[field]=value;setMetadata(JSON.stringify({...current,welcomePack},null,2));setError("");}catch(e){setError(e instanceof Error?e.message:"无法更新 Welcome Pack 清单。");}
  };
  const welcomePackAssets=assets.filter(asset=>asset.publicationState==="published");
  const shapeAssets=welcomePackAssets.filter(asset=>asset.type==="shape"),skinAssets=welcomePackAssets.filter(asset=>asset.type==="skin"),clothingAssets=welcomePackAssets.filter(asset=>asset.type==="clothing"&&asset.compatibility?.match==="direct"&&asset.compatibility?.rigProfile==="sl-bento"),accessoryAssets=welcomePackAssets.filter(asset=>asset.type==="accessory"),textureAssets=welcomePackAssets.filter(asset=>asset.type==="texture");
  const readWelcomePack=()=>{try{const value=JSON.parse(metadata)?.welcomePack;return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};}catch{return {};}};
  const selectedWelcomePack=readWelcomePack();
  const selected=TYPES.find(item=>item.value===type)!;
  const selectFile=async(next:File|null)=>{
    const sequence=++rigInspectionSequence.current;
    setFile(next);setRigReport(null);
    if(!next)return;
    if(type==="shape"&&next.name.toLowerCase().endsWith(".shape.json")){
      try{
        const preset=JSON.parse(await next.text()) as {format?:string;version?:number;params?:Record<string,unknown>;name?:string};
        if(preset.format!=="inrealm-sl-shape"||preset.version!==3||!preset.params||typeof preset.params!=="object")throw new Error("Shape 文件必须是 Imago SL Shape v3 参数预设。");
        if(sequence!==rigInspectionSequence.current)return;
        setCompatibility(JSON.stringify({bodyStandard:"sl-bento",shapeFormat:preset.format,shapeVersion:preset.version},null,2));
        setMetadata(JSON.stringify({shapeName:typeof preset.name==="string"?preset.name:next.name,applyMode:"sl-shape-parameters"},null,2));
      }catch(error){setError(error instanceof Error?error.message:"Shape 参数文件无法读取。");setFile(null);}
      return;
    }
    if(type==="skin"){
      try{
        const parsed=readSlWearableSkin(await next.text());
        if(sequence!==rigInspectionSequence.current)return;
        setCompatibility(JSON.stringify({bodyStandard:"sl-bento",uvStandard:"sluv",uvPolicy:"native-sl-wearable-v22",wearableType:1},null,2));
        setMetadata(JSON.stringify({wearableVersion:22,visualParameterCount:Object.keys(parsed.parameters).length,textureZones:Object.keys(parsed.textures)},null,2));
      }catch(error){setError(error instanceof Error?error.message:"SL Skin Wearable 文件检查失败。");setFile(null);}
      return;
    }
    if(type!=="clothing")return;
    setRigInspecting(true);
    try{
      const report=await inspectRiggedWearable(next);
      if(sequence!==rigInspectionSequence.current)return;
      setRigReport(report);
      setCompatibility(JSON.stringify({rigProfile:report.rigProfile,match:report.match,skinnedMeshCount:report.skinnedMeshCount,sourceBoneCount:report.sourceBoneCount,recognizedBoneCount:report.recognizedBoneCount,weightedBoneCount:report.weightedBoneCount,mappedWeightedBoneCount:report.mappedWeightedBoneCount,missingWeightedBones:report.missingWeightedBones,canonicalBones:report.canonicalBones,boneNames:report.boneNames},null,2));
    }catch(error){if(sequence===rigInspectionSequence.current)setError(error instanceof Error?`骨架检测失败：${error.message}`:"骨架检测失败。");}
    finally{if(sequence===rigInspectionSequence.current)setRigInspecting(false);}
  };
  return <div style={{display:"flex",flexDirection:"column",gap:16,color:"#e2e8f0"}}>
    <section style={{padding:18,borderRadius:14,background:"rgba(15,23,42,.84)",border:"1px solid rgba(56,189,248,.28)"}}>
      <h2 style={{margin:"0 0 6px",fontSize:17}}>Avatar 默认资产库</h2>
      <p style={{fontSize:12,color:"#94a3b8",margin:"0 0 14px"}}>管理员上传的 Shape、Skin、Clothing、Accessory、Texture 和完整 Avatar 先进入草稿。发布后，所有用户都能在 Avatar 面板中使用。</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}>
        <label style={{fontSize:12}}>资产类型<select className="auth-input" style={{width:"100%",marginTop:5}} value={type} onChange={e=>{setType(e.target.value as AssetType);rigInspectionSequence.current+=1;setRigInspecting(false);setFile(null);setRigReport(null);setCompatibility("{}");}}>{TYPES.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label style={{fontSize:12}}>资产名称<input className="auth-input" style={{width:"100%",marginTop:5}} value={name} maxLength={120} onChange={e=>setName(e.target.value)} placeholder="例如 Welcome Avatar / SL Bento Skin"/></label>
      </div>
      <label style={{display:"block",fontSize:12,marginTop:10}}>说明<textarea className="auth-input" style={{width:"100%",marginTop:5}} rows={2} value={description} maxLength={2000} onChange={e=>setDescription(e.target.value)}/></label>
      <label style={{display:"block",fontSize:12,marginTop:10}}>文件（{selected.accept}，最大 200 MB）<input type="file" accept={selected.accept} style={{display:"block",marginTop:6}} onChange={e=>void selectFile(e.target.files?.[0]??null)}/></label>
      {type==="clothing"&&<div role="status" style={{marginTop:10,padding:12,borderRadius:10,background:"rgba(30,41,59,.72)",border:"1px solid rgba(56,189,248,.28)",fontSize:12}}><strong>{rigInspecting?"正在自动识别衣服骨架…":rigReport?({direct:"SL Bento 骨架匹配成功",retargetable:"已识别人形骨架，可映射到 Avatar", "manual-review":"骨骼映射需要检查","not-rigged":"未检测到 Rigged 骨架"}[rigReport.match]):"选择 GLB/VRM 后自动检查骨架"}</strong>{rigReport&&<><p style={{margin:"6px 0",color:"#cbd5e1"}}>{rigReport.recommendation}</p><div style={{color:"#94a3b8"}}>骨骼：{rigReport.sourceBoneCount} · 已识别：{rigReport.recognizedBoneCount} · 蒙皮网格：{rigReport.skinnedMeshCount} · 权重骨骼映射：{rigReport.mappedWeightedBoneCount}/{rigReport.weightedBoneCount}</div>{rigReport.missingWeightedBones.length>0&&<div style={{marginTop:5,color:"#fbbf24"}}>未识别：{rigReport.missingWeightedBones.slice(0,8).join(", ")}</div>}</>}</div>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginTop:10}}>
        <label style={{fontSize:12}}>身体 / UV 兼容性 JSON<textarea className="auth-input" style={{width:"100%",marginTop:5,fontFamily:"monospace"}} rows={3} value={compatibility} onChange={e=>setCompatibility(e.target.value)}/></label>
        <label style={{fontSize:12}}>额外元数据 JSON（Texture 可填写 slTextureUuid；Welcome Pack 请设置 welcomePack: true）<textarea className="auth-input" style={{width:"100%",marginTop:5,fontFamily:"monospace"}} rows={3} value={metadata} onChange={e=>setMetadata(e.target.value)}/></label>
        {type==="avatar"&&<div style={{fontSize:11,color:"#93c5fd",lineHeight:1.6,marginTop:6}}>
          <strong>Welcome Pack 资产选择器</strong><p style={{margin:"4px 0 8px",color:"#94a3b8"}}>从已发布资产中选择套装组件。选择会自动写入下方 metadata JSON，并保留其他元数据；仍可直接编辑 JSON。Clothing 仅列出 SL Bento 直接匹配资产。</p>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:9}}>
            <label>Shape<select className="auth-input" style={{width:"100%",marginTop:4}} value={typeof selectedWelcomePack.shapeAssetId==="string"?selectedWelcomePack.shapeAssetId:""} onChange={e=>updateWelcomePack("shapeAssetId",e.target.value||undefined)}><option value="">不包含 Shape</option>{shapeAssets.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
            <label>SL Skin<select className="auth-input" style={{width:"100%",marginTop:4}} value={typeof selectedWelcomePack.skinAssetId==="string"?selectedWelcomePack.skinAssetId:""} onChange={e=>updateWelcomePack("skinAssetId",e.target.value||undefined)}><option value="">不包含 Skin</option>{skinAssets.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
            <label>SL Bento Clothing（可多选）<select multiple className="auth-input" style={{width:"100%",minHeight:92,marginTop:4}} value={Array.isArray(selectedWelcomePack.clothingAssetIds)?selectedWelcomePack.clothingAssetIds.filter((id):id is string=>typeof id==="string"):[]} onChange={e=>updateWelcomePack("clothingAssetIds",Array.from(e.currentTarget.selectedOptions,option=>option.value))}>{clothingAssets.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
            <label>Accessory（可多选）<select multiple className="auth-input" style={{width:"100%",minHeight:92,marginTop:4}} value={Array.isArray(selectedWelcomePack.accessoryAssetIds)?selectedWelcomePack.accessoryAssetIds.filter((id):id is string=>typeof id==="string"):[]} onChange={e=>updateWelcomePack("accessoryAssetIds",Array.from(e.currentTarget.selectedOptions,option=>option.value))}>{accessoryAssets.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
            {(["head","upper","lower"] as const).map(zone=><label key={zone}>Texture · {zone}<select className="auth-input" style={{width:"100%",marginTop:4}} value={selectedWelcomePack.textureAssetIds&&typeof selectedWelcomePack.textureAssetIds==="object"&&!Array.isArray(selectedWelcomePack.textureAssetIds)&&typeof (selectedWelcomePack.textureAssetIds as Record<string,unknown>)[zone]==="string"?(selectedWelcomePack.textureAssetIds as Record<string,string>)[zone]:""} onChange={e=>{const current=selectedWelcomePack.textureAssetIds&&typeof selectedWelcomePack.textureAssetIds==="object"&&!Array.isArray(selectedWelcomePack.textureAssetIds)?selectedWelcomePack.textureAssetIds as Record<string,string>:{};const next={...current};if(e.target.value)next[zone]=e.target.value;else delete next[zone];updateWelcomePack("textureAssetIds",Object.keys(next).length?next:undefined);}}><option value="">不指定</option>{textureAssets.map(asset=><option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>)}
          </div><div style={{fontSize:10,color:"#94a3b8",marginTop:7}}>已发布资源：Shape {shapeAssets.length} · Skin {skinAssets.length} · 可直接穿戴 Clothing {clothingAssets.length} · Accessory {accessoryAssets.length} · Texture {textureAssets.length}。若列表为空，请先上传并发布对应资产。</div>
        </div>}
        {type==="texture"&&<p style={{fontSize:11,color:"#93c5fd",margin:"-4px 0 0"}}>若该图片对应 SL wearable 的纹理 UUID，请在 JSON 元数据中设置 slTextureUuid 字段，值必须与 wearable 文件中的 UUID 完全一致。</p>}
      </div>
      <button type="button" className="primary" disabled={busy||rigInspecting||!file||!name.trim()||(type==="clothing"&&(!rigReport||rigReport.match==="not-rigged"))} style={{marginTop:12}} onClick={()=>void upload()}>{busy?"处理中…":"上传为草稿"}</button>
      {error&&<p role="alert" style={{color:"#fca5a5",fontSize:12}}>{error}</p>}
    </section>
    <section style={{padding:18,borderRadius:14,background:"rgba(15,23,42,.84)",border:"1px solid rgba(148,163,184,.22)"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><h3 style={{margin:0,fontSize:15}}>资产列表（{assets.length}）</h3><button className="filter" type="button" onClick={()=>void refresh()}>刷新</button></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:10,marginTop:12}}>
        {assets.map(asset=><article key={asset.id} style={{padding:12,borderRadius:10,background:"rgba(2,6,23,.58)",border:"1px solid rgba(148,163,184,.2)"}}>
          <div style={{fontWeight:650,fontSize:13}}>{asset.name}</div><div style={{fontSize:11,color:"#94a3b8",marginTop:4}}>{asset.type.toUpperCase()} · {asset.format.toUpperCase()} · {(asset.size/1048576).toFixed(2)} MB</div>
          <div style={{fontSize:10,color:"#64748b",marginTop:4,wordBreak:"break-all"}}>{asset.sha256.slice(0,20)}…</div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:9}}><span style={{fontSize:10,color:asset.publicationState==="published"?"#86efac":asset.publicationState==="draft"?"#fcd34d":"#94a3b8"}}>{asset.publicationState==="published"?"已发布":asset.publicationState==="draft"?"草稿":"已归档"}</span>{asset.publicationState!=="published"&&<button type="button" className="primary" disabled={busy} onClick={()=>void setPublication(asset,"published")}>发布为默认资产</button>}{asset.publicationState==="published"&&<button type="button" className="filter" disabled={busy} onClick={()=>void setPublication(asset,"archived")}>从默认库撤下</button>}{asset.publicationState==="archived"&&<button type="button" className="filter" disabled={busy} onClick={()=>void setPublication(asset,"draft")}>恢复草稿</button>}</div>
        </article>)}
        {assets.length===0&&<p style={{fontSize:12,color:"#94a3b8"}}>当前没有已发布的默认 Avatar 资产。</p>}
      </div>
    </section>
  </div>;
}
