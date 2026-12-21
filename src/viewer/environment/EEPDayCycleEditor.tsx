import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { EnvironmentSettings } from "./environmentConfig";
import {
  createEepAsset,
  DEFAULT_DAY_CYCLE,
  interpolateDayCycle,
  parseEepAsset,
  validateDayCycle,
  type EepEnvironmentAsset,
  type EnvironmentKeyframe,
} from "./dayCycle";
import { exportEepLlsdXml, importEepLlsdXml } from "./eepLlsd";

const LIBRARY_KEY = "imago.eep.library.v1";
const CYCLE_KEY = "imago.eep.daycycle.v1";
type Scope = "personal" | "region" | "parcel";

function loadLibrary(): EepEnvironmentAsset[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.map(parseEepAsset) : [];
  } catch { return []; }
}

function saveLibrary(items: EepEnvironmentAsset[]) {
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(items)); } catch { /* storage can be unavailable */ }
}

function downloadJson(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function formatTime(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function currentMinute() {
  const now = new Date();
  return now.getUTCHours() * 60 + now.getUTCMinutes();
}

export interface EEPDayCycleEditorProps {
  env: EnvironmentSettings;
  onUpdateEnv: (patch: Partial<EnvironmentSettings>) => void;
  scopeKey: string;
  onSaveSharedEnvironment?: (scope: "region" | "parcel", asset: EepEnvironmentAsset) => Promise<void>;
}

export function EEPDayCycleEditor({ env, onUpdateEnv, scopeKey, onSaveSharedEnvironment }: EEPDayCycleEditorProps) {
  const [frames, setFrames] = useState<EnvironmentKeyframe[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(`${CYCLE_KEY}.${scopeKey}`) || "null");
      return parsed ? validateDayCycle(parsed) : DEFAULT_DAY_CYCLE;
    } catch { return DEFAULT_DAY_CYCLE; }
  });
  const [minute, setMinute] = useState(currentMinute);
  const [playing, setPlaying] = useState(false);
  const [assetName, setAssetName] = useState("我的 EEP 环境");
  const [library, setLibrary] = useState<EepEnvironmentAsset[]>(loadLibrary);
  const [selectedAsset, setSelectedAsset] = useState("");
  const [scope, setScope] = useState<Scope>("personal");
  const [message, setMessage] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);

  const selectedFrame = useMemo(() => frames.find((frame) => frame.id === selectedFrameId) ?? null, [frames, selectedFrameId]);
  useEffect(() => {
    try { localStorage.setItem(`${CYCLE_KEY}.${scopeKey}`, JSON.stringify(frames)); } catch { /* storage can be unavailable */ }
  }, [frames, scopeKey]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setMinute((value) => (value + 1) % 1440);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    if (!playing) return;
    onUpdateEnv(interpolateDayCycle(frames, minute));
  }, [frames, minute, onUpdateEnv, playing]);

  const updateFrame = (id: string, patch: Partial<EnvironmentKeyframe>) => {
    if (patch.minute !== undefined && frames.some((frame) => frame.id !== id && frame.minute === patch.minute)) {
      setMessage("该时刻已有关键帧，请选择其他时间");
      return;
    }
    setFrames((prev) => prev.map((frame) => frame.id === id ? { ...frame, ...patch, settings: { ...frame.settings, ...(patch.settings ?? {}) } } : frame));
  };

  const addFrame = () => {
    const id = `key-${Date.now().toString(36)}`;
    const frame: EnvironmentKeyframe = { id, minute, label: "新关键帧", settings: { ...env } };
    try {
      const next = validateDayCycle([...frames, frame]);
      setFrames(next);
      setSelectedFrameId(id);
      setMessage("已添加关键帧");
    } catch (error) { setMessage(error instanceof Error ? error.message : "无法添加关键帧"); }
  };

  const saveAsset = () => {
    try {
      const asset = createEepAsset(assetName, env, frames);
      const next = [asset, ...library.filter((item) => item.name !== asset.name)].slice(0, 40);
      setLibrary(next);
      saveLibrary(next);
      setMessage(`已保存 EEP 资产：${asset.name}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败"); }
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const imported: EepEnvironmentAsset[] = [];
    const errors: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        imported.push(file.name.toLowerCase().endsWith(".xml") ? importEepLlsdXml(text) : parseEepAsset(JSON.parse(text)));
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : "格式错误"}`);
      }
    }
    if (imported.length) {
      const next = [...imported, ...library].slice(0, 40);
      setLibrary(next);
      saveLibrary(next);
      setSelectedAsset(imported[0].name);
      setMessage(`成功导入 ${imported.length} 个 EEP 资产${errors.length ? `；失败 ${errors.length} 个` : ""}`);
    } else setMessage(errors.join("；") || "没有可导入的文件");
  };

  const applyAsset = (asset: EepEnvironmentAsset) => {
    setFrames(asset.dayCycle);
    onUpdateEnv({ ...asset.sky, ...asset.water });
    setMessage(`已应用：${asset.name}`);
  };

  const publishSharedEnvironment = async () => {
    if (scope === "personal") {
      setMessage("个人环境无需发布；请选择 Region 或 Parcel 层级。");
      return;
    }
    if (!onSaveSharedEnvironment) {
      setMessage("当前 Space 尚未连接共享环境服务。");
      return;
    }
    setPublishing(true);
    try {
      const asset = createEepAsset(assetName, env, frames);
      await onSaveSharedEnvironment(scope, asset);
      setMessage(scope === "region" ? "已保存 Region 共享环境。" : "已保存当前所在 Parcel 环境覆盖。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "共享环境保存失败");
    } finally {
      setPublishing(false);
    }
  };

  const applyAtCurrentTime = () => {
    onUpdateEnv(interpolateDayCycle(frames, minute));
    setMessage(`已应用 ${formatTime(minute)} 环境`);
  };

  const fieldStyle: CSSProperties = { width: "100%", accentColor: "#67e8f9" };
  const buttonStyle: React.CSSProperties = { border: "1px solid rgba(148,163,184,.35)", borderRadius: 7, padding: "6px 9px", background: "rgba(30,41,59,.8)", color: "#e2e8f0", cursor: "pointer", fontSize: 11 };

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 9, color: "#e2e8f0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ color: "#67e8f9" }}>🌅 EEP / Windlight 昼夜循环</strong>
        <button type="button" style={buttonStyle} onClick={() => setPlaying((value) => !value)}>{playing ? "暂停循环" : "▶ 自动循环"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
        <input aria-label="昼夜时间轴" type="range" min={0} max={1439} step={1} value={minute} onChange={(event) => setMinute(Number(event.target.value))} style={fieldStyle} />
        <strong style={{ fontVariantNumeric: "tabular-nums" }}>{formatTime(minute)}</strong>
      </div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        {frames.map((frame) => (
          <button key={frame.id} type="button" style={{ ...buttonStyle, borderColor: selectedFrameId === frame.id ? "#67e8f9" : undefined }} onClick={() => { setSelectedFrameId(frame.id); setMinute(frame.minute); }}>
            {frame.label} · {formatTime(frame.minute)}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={buttonStyle} onClick={addFrame}>＋ 添加当前关键帧</button>
        <button type="button" style={buttonStyle} onClick={applyAtCurrentTime}>应用当前时刻</button>
        <button type="button" style={buttonStyle} onClick={() => { setFrames(DEFAULT_DAY_CYCLE); setMessage("已恢复默认昼夜时间轴"); }}>恢复默认</button>
      </div>
      {selectedFrame && (
        <div style={{ border: "1px solid rgba(148,163,184,.25)", borderRadius: 8, padding: 8, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input aria-label="关键帧名称" value={selectedFrame.label} onChange={(event) => updateFrame(selectedFrame.id, { label: event.target.value })} style={{ minWidth: 0, flex: 1 }} />
            <button type="button" style={buttonStyle} onClick={() => setFrames((prev) => prev.filter((frame) => frame.id !== selectedFrame.id))} disabled={frames.length <= 2}>删除</button>
          </div>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            时间
            <input type="range" min={0} max={1439} value={selectedFrame.minute} onChange={(event) => updateFrame(selectedFrame.id, { minute: Number(event.target.value) })} style={fieldStyle} />
            <span>{formatTime(selectedFrame.minute)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            太阳高度
            <input type="range" min={-12} max={85} value={Number(selectedFrame.settings.sunElevation ?? env.sunElevation)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunElevation: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.sunElevation ?? env.sunElevation).toFixed(0)}°</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            太阳强度
            <input type="range" min={0} max={4} step={0.05} value={Number(selectedFrame.settings.sunIntensity ?? env.sunIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.sunIntensity ?? env.sunIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            环境光
            <input type="range" min={0} max={2} step={0.05} value={Number(selectedFrame.settings.ambientIntensity ?? env.ambientIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { ambientIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.ambientIntensity ?? env.ambientIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            云层密度
            <input type="range" min={0} max={1} step={0.01} value={Number(selectedFrame.settings.cloudDensity ?? env.cloudDensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { cloudDensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.cloudDensity ?? env.cloudDensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            星星密度
            <input type="range" min={0} max={1} step={0.01} value={Number(selectedFrame.settings.starDensity ?? env.starDensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { starDensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.starDensity ?? env.starDensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            月亮高度
            <input type="range" min={-20} max={90} step={1} value={Number(selectedFrame.settings.moonElevation ?? env.moonElevation)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonElevation: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.moonElevation ?? env.moonElevation).toFixed(0)}°</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            月亮强度
            <input type="range" min={0} max={2} step={0.05} value={Number(selectedFrame.settings.moonIntensity ?? env.moonIntensity)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonIntensity: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.moonIntensity ?? env.moonIntensity).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            海浪高度
            <input type="range" min={0} max={2} step={0.02} value={Number(selectedFrame.settings.waveHeight ?? env.waveHeight)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waveHeight: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waveHeight ?? env.waveHeight).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            海浪速度
            <input type="range" min={0} max={3} step={0.05} value={Number(selectedFrame.settings.waveSpeed ?? env.waveSpeed)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waveSpeed: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waveSpeed ?? env.waveSpeed).toFixed(2)}</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr auto", gap: 6, alignItems: "center" }}>
            水面高度
            <input type="range" min={-10} max={10} step={0.05} value={Number(selectedFrame.settings.waterLevelY ?? env.waterLevelY)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { waterLevelY: Number(event.target.value) } })} style={fieldStyle} />
            <span>{Number(selectedFrame.settings.waterLevelY ?? env.waterLevelY).toFixed(2)}</span>
          </label>
          <label style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11 }}>
            <span><input type="checkbox" checked={Boolean(selectedFrame.settings.sunEnabled ?? env.sunEnabled)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunEnabled: event.target.checked } })} /> 启用太阳</span>
            <span><input type="checkbox" checked={Boolean(selectedFrame.settings.moonEnabled ?? env.moonEnabled)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { moonEnabled: event.target.checked } })} /> 启用月亮</span>
          </label>
          <label style={{ display: "grid", gridTemplateColumns: "70px 1fr", gap: 6, alignItems: "center", fontSize: 11 }}>
            太阳颜色
            <input type="color" value={String(selectedFrame.settings.sunColor ?? env.sunColor)} onChange={(event) => updateFrame(selectedFrame.id, { settings: { sunColor: event.target.value } })} />
          </label>
          <button type="button" style={buttonStyle} onClick={() => updateFrame(selectedFrame.id, { settings: { ...env } })}>用当前环境覆盖此关键帧</button>
        </div>
      )}
      <div style={{ borderTop: "1px solid rgba(148,163,184,.2)", paddingTop: 8, display: "grid", gap: 7 }}>
        <strong>☁️ 独立 Sky / Water 资产</strong>
        <input aria-label="EEP 资产名称" value={assetName} onChange={(event) => setAssetName(event.target.value)} placeholder="资产名称" />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" style={buttonStyle} onClick={saveAsset}>保存 EEP 资产</button>
          <button type="button" style={buttonStyle} onClick={() => downloadJson(`${assetName || "environment"}.eep.json`, createEepAsset(assetName, env, frames))}>导出 EEP</button>
          <button type="button" style={buttonStyle} onClick={() => { const blob = new Blob([exportEepLlsdXml(createEepAsset(assetName, env, frames))], { type: "application/xml" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `${assetName || "environment"}.llsd.xml`; link.click(); URL.revokeObjectURL(url); }}>导出 LLSD XML</button>
          <label style={{ ...buttonStyle, display: "inline-flex", alignItems: "center", gap: 4 }}>
            批量导入
            <input type="file" accept=".json,.eep,.eep.json,.xml,application/json,application/xml,text/xml" multiple onChange={(event) => { void importFiles(event.target.files); event.currentTarget.value = ""; }} style={{ display: "none" }} />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
          <select aria-label="EEP 资产库" value={selectedAsset} onChange={(event) => setSelectedAsset(event.target.value)} style={{ minWidth: 0 }}>
            <option value="">选择已保存资产…</option>
            {library.map((asset, index) => <option key={`${asset.name}-${index}`} value={asset.name}>{asset.name}</option>)}
          </select>
          <button type="button" style={buttonStyle} disabled={!library.some((asset) => asset.name === selectedAsset)} onClick={() => { const asset = library.find((item) => item.name === selectedAsset); if (asset) applyAsset(asset); }}>应用</button>
        </div>
        <div style={{ fontSize: 10, color: "#94a3b8" }}>Sky 参数、Water 参数与 Day Cycle 分开存储在 EEP 资产结构中；支持 Imago .eep.json 与 LLSD XML 结构交换文件；LLSD XML 不等同于 Firestorm 打包的原生 EEP 二进制资产。</div>
      </div>
      <div style={{ borderTop: "1px solid rgba(148,163,184,.2)", paddingTop: 8, display: "grid", gap: 6 }}>
        <strong>环境覆盖层级</strong>
        <select aria-label="环境覆盖层级" value={scope} onChange={(event) => setScope(event.target.value as Scope)}>
          <option value="personal">个人环境（仅自己）</option>
          <option value="region">Region 共享环境</option>
          <option value="parcel">Parcel 地块覆盖</option>
        </select>
        <span style={{ fontSize: 10, color: "#94a3b8" }}>目标：{scopeKey} · Region 由 Estate Owner / Manager 管理；Parcel 由地块权限控制。</span>
        <button type="button" style={buttonStyle} onClick={() => void publishSharedEnvironment()} disabled={scope === "personal" || !onSaveSharedEnvironment || publishing}>
          {publishing ? "正在同步…" : scope === "region" ? "发布为 Region 共享环境" : "发布到当前 Parcel"}
        </button>
      </div>
      {message && <div role="status" style={{ fontSize: 10, color: "#a5f3fc" }}>{message}</div>}
    </section>
  );
}
