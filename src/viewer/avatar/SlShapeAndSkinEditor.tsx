import { useRef, useState } from "react";

export interface SlShapeParams {
  height: number;
  headSize: number;
  shoulderWidth: number;
  torsoLength: number;
  waist: number;
  hipWidth: number;
  armLength: number;
  legLength: number;
  bodyThickness: number;
}

export const DEFAULT_SL_SHAPE: SlShapeParams = {
  height: 50,
  headSize: 50,
  shoulderWidth: 50,
  torsoLength: 50,
  waist: 50,
  hipWidth: 50,
  armLength: 50,
  legLength: 50,
  bodyThickness: 50,
};

export interface SlSkinSlots {
  headDataUrl: string | null;
  upperDataUrl: string | null;
  lowerDataUrl: string | null;
}

export const DEFAULT_SL_SKIN: SlSkinSlots = {
  headDataUrl: null,
  upperDataUrl: null,
  lowerDataUrl: null,
};

export const SL_SHAPE_STORAGE_KEY = "inrealm_sl_shape_v1";
export const SL_SKIN_STORAGE_KEY = "inrealm_sl_skin_v1";
export const SL_SHAPE_EVENT = "inrealm:shape-change";
export const SL_SKIN_EVENT = "inrealm:skin-change";

const SHAPE_SLIDERS: Array<{
  key: keyof SlShapeParams;
  label: string;
  minLabel: string;
  maxLabel: string;
}> = [
  { key: "height", label: "Height · 身高", minLabel: "矮", maxLabel: "高" },
  { key: "bodyThickness", label: "Body Thickness · 体型", minLabel: "纤细", maxLabel: "丰满" },
  { key: "headSize", label: "Head Size · 头大小", minLabel: "小", maxLabel: "大" },
  { key: "shoulderWidth", label: "Shoulders · 肩宽", minLabel: "窄", maxLabel: "宽" },
  { key: "torsoLength", label: "Torso Length · 躯干", minLabel: "短", maxLabel: "长" },
  { key: "waist", label: "Waist · 腰围", minLabel: "细", maxLabel: "宽" },
  { key: "hipWidth", label: "Hip Width · 臀宽", minLabel: "窄", maxLabel: "宽" },
  { key: "armLength", label: "Arm Length · 臂长", minLabel: "短", maxLabel: "长" },
  { key: "legLength", label: "Leg Length · 腿长", minLabel: "短", maxLabel: "长" },
];

export function loadSavedSlShape(): SlShapeParams {
  if (typeof window === "undefined") return { ...DEFAULT_SL_SHAPE };
  try {
    const raw = window.localStorage.getItem(SL_SHAPE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SL_SHAPE };
    const parsed = JSON.parse(raw) as Partial<SlShapeParams>;
    return { ...DEFAULT_SL_SHAPE, ...parsed };
  } catch {
    return { ...DEFAULT_SL_SHAPE };
  }
}

export function loadSavedSlSkin(): SlSkinSlots {
  if (typeof window === "undefined") return { ...DEFAULT_SL_SKIN };
  try {
    const raw = window.localStorage.getItem(SL_SKIN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SL_SKIN };
    const parsed = JSON.parse(raw) as Partial<SlSkinSlots>;
    return { ...DEFAULT_SL_SKIN, ...parsed };
  } catch {
    return { ...DEFAULT_SL_SKIN };
  }
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SlShapeEditorPanel() {
  const [shape, setShape] = useState<SlShapeParams>(() => loadSavedSlShape());
  const [shapeName, setShapeName] = useState("My Avatar Shape");
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const commitShape = (next: SlShapeParams) => {
    setShape(next);
    try {
      window.localStorage.setItem(SL_SHAPE_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SL_SHAPE_EVENT, { detail: next }));
    } catch {
      // ignore quota errors
    }
  };

  const handleSaveShape = () => {
    const safeName = shapeName.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-") || "avatar-shape";
    downloadJsonFile(`${safeName}.shape.json`, {
      format: "inrealm-sl-shape",
      version: 1,
      name: shapeName.trim() || "My Avatar Shape",
      savedAt: new Date().toISOString(),
      params: shape,
    });
    setNotice(`已另存为 ${safeName}.shape.json`);
  };

  const handleImportShape = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; params?: Partial<SlShapeParams> };
      const nextParams = { ...DEFAULT_SL_SHAPE, ...(parsed.params ?? parsed) };
      commitShape(nextParams);
      if (parsed.name) setShapeName(parsed.name);
      setNotice(`已导入 Shape：${file.name}`);
    } catch {
      setNotice("无法解析 Shape 文件（请确认是 .shape.json）");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="avatar-panel-meta" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>Shape 形态滑轨</div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="avatar-url-input"
            value={shapeName}
            onChange={(e) => setShapeName(e.target.value)}
            placeholder="Shape 名称"
            style={{ flex: 1, minWidth: 0, fontSize: 12 }}
          />
          <button type="button" className="filter active" style={{ fontSize: 11, whiteSpace: "nowrap" }} onClick={handleSaveShape}>
            另存为 Shape
          </button>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => fileInputRef.current?.click()}>
            导入 .shape.json
          </button>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11 }}
            onClick={() => {
              commitShape({ ...DEFAULT_SL_SHAPE });
              setNotice("已重置为默认 Shape");
            }}
          >
            重置默认
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.shape.json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportShape(f);
              e.target.value = "";
            }}
          />
        </div>
        {notice && <div style={{ fontSize: 11, color: "#0f766e", fontWeight: 600 }}>{notice}</div>}
      </div>

      <div className="avatar-panel-meta" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {SHAPE_SLIDERS.map((s) => (
          <label key={s.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#0f172a", fontWeight: 600 }}>
              <span>{s.label}</span>
              <span style={{ color: "#0f766e", fontVariantNumeric: "tabular-nums" }}>{shape[s.key]}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 10, color: "#64748b", width: 24 }}>{s.minLabel}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={shape[s.key]}
                onChange={(e) => commitShape({ ...shape, [s.key]: Number(e.target.value) })}
                style={{ flex: 1, accentColor: "#0f766e" }}
              />
              <span style={{ fontSize: 10, color: "#64748b", width: 24, textAlign: "right" }}>{s.maxLabel}</span>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}

const SKIN_SLOTS: Array<{ key: keyof SlSkinSlots; label: string; desc: string }> = [
  { key: "headDataUrl", label: "Head · 头部皮肤贴图", desc: "面部 / 妆容 / 眉眼贴图 (PNG/JPG/WebP)" },
  { key: "upperDataUrl", label: "Upper · 上身皮肤贴图", desc: "颈部 / 胸背 / 手臂贴图 (PNG/JPG/WebP)" },
  { key: "lowerDataUrl", label: "Lower · 下身皮肤贴图", desc: "腰臀 / 腿部 / 足部贴图 (PNG/JPG/WebP)" },
];

export function SlSkinEditorPanel() {
  const [skin, setSkin] = useState<SlSkinSlots>(() => loadSavedSlSkin());
  const [skinName, setSkinName] = useState("My Avatar Skin");
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const commitSkin = (next: SlSkinSlots) => {
    setSkin(next);
    try {
      window.localStorage.setItem(SL_SKIN_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
    } catch {
      setNotice("贴图较大，当前会话已生效（浏览器本地缓存已满）");
      window.dispatchEvent(new CustomEvent(SL_SKIN_EVENT, { detail: next }));
    }
  };

  const handleSlotUpload = (key: keyof SlSkinSlots, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        commitSkin({ ...skin, [key]: reader.result });
        setNotice(`已更新贴图槽位：${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSkin = () => {
    const safeName = skinName.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-") || "avatar-skin";
    downloadJsonFile(`${safeName}.skin.json`, {
      format: "inrealm-sl-skin",
      version: 1,
      name: skinName.trim() || "My Avatar Skin",
      savedAt: new Date().toISOString(),
      slots: skin,
    });
    setNotice(`已另存为 ${safeName}.skin.json`);
  };

  const handleImportSkin = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; slots?: Partial<SlSkinSlots> };
      const nextSlots = { ...DEFAULT_SL_SKIN, ...(parsed.slots ?? parsed) };
      commitSkin(nextSlots);
      if (parsed.name) setSkinName(parsed.name);
      setNotice(`已导入 Skin：${file.name}`);
    } catch {
      setNotice("无法解析 Skin 文件（请确认是 .skin.json）");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="avatar-panel-meta" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>Skin 皮肤贴图（Head / Upper / Lower）</div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="avatar-url-input"
            value={skinName}
            onChange={(e) => setSkinName(e.target.value)}
            placeholder="Skin 名称"
            style={{ flex: 1, minWidth: 0, fontSize: 12 }}
          />
          <button type="button" className="filter active" style={{ fontSize: 11, whiteSpace: "nowrap" }} onClick={handleSaveSkin}>
            另存为 Skin
          </button>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="filter" style={{ fontSize: 11 }} onClick={() => importRef.current?.click()}>
            导入 .skin.json
          </button>
          <button
            type="button"
            className="filter"
            style={{ fontSize: 11 }}
            onClick={() => {
              commitSkin({ ...DEFAULT_SL_SKIN });
              setNotice("已恢复默认皮肤贴图");
            }}
          >
            恢复默认
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,.skin.json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportSkin(f);
              e.target.value = "";
            }}
          />
        </div>
        {notice && <div style={{ fontSize: 11, color: "#0f766e", fontWeight: 600 }}>{notice}</div>}
      </div>

      {SKIN_SLOTS.map((slot) => {
        const currentUrl = skin[slot.key];
        return (
          <div key={slot.key} className="avatar-panel-meta" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 8,
                border: "1px solid rgba(15, 23, 42, 0.16)",
                background: currentUrl ? `url(${currentUrl}) center/cover no-repeat` : "#e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                color: "#475569",
                flexShrink: 0,
              }}
            >
              {currentUrl ? "" : "默认"}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#0f172a" }}>{slot.label}</div>
              <div style={{ fontSize: 11, color: "#475569" }}>{slot.desc}</div>
            </div>
            <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                className="filter"
                style={{ fontSize: 11 }}
                onClick={() => slotInputRefs.current[slot.key]?.click()}
              >
                上传
              </button>
              {currentUrl && (
                <button
                  type="button"
                  className="filter"
                  style={{ fontSize: 11 }}
                  onClick={() => commitSkin({ ...skin, [slot.key]: null })}
                >
                  清除
                </button>
              )}
              <input
                ref={(el) => {
                  slotInputRefs.current[slot.key] = el;
                }}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSlotUpload(slot.key, f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
