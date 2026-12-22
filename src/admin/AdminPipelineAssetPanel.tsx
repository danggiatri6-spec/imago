import { useMemo, useState } from "react";
import { t } from "../i18n";
import type { CustomSimRecord } from "../services/customSimsStore";
import { recordSceneStorageUploadBytes } from "../services/sceneBillingStore";
import {
  clearSimAssetPack,
  clearSimAssetSlot,
  exportSimAssetPackManifest,
  importSimAssetPackManifest,
  loadSimAssetPack,
  setSimAssetSlotUrl,
  uploadSimAssetSlotFile,
  type SimAssetPackConfig,
  type SimAssetSlotKey,
} from "../viewer/assets/ponlaiAssetPack";
import {
  detectRenderPipelineProfile,
  RENDER_TIER_BUDGETS,
  saveRenderTierPreference,
  type RenderTierPreference,
} from "../viewer/assets/renderPipelineTier";

interface AdminPipelineAssetPanelProps {
  customSims: CustomSimRecord[];
  onNotice: (msg: string) => void;
}

const ASSET_SLOTS: Array<{
  key: SimAssetSlotKey;
  title: string;
  accept: string;
  hint: string;
}> = [
  {
    key: "terrainGlb",
    title: "🏝️ 海蚀崖岛屿高模地形 (.glb / Draco)",
    accept: ".glb,.gltf",
    hint: "由 Blender / Gaea / World Machine 导出的海岛高模，替换程序化地形。",
  },
  {
    key: "bambooGlb",
    title: "🎋 高模写实竹子模型 (.glb / Draco+KTX2)",
    accept: ".glb,.gltf",
    hint: "由 SpeedTree / Blender 导出的单株或多株竹子，运行时自动全场 InstancedMesh 实例化。",
  },
  {
    key: "rockGlb",
    title: "🪨 扫描级海蚀礁石高模 (.glb)",
    accept: ".glb,.gltf",
    hint: "Megascans / Blender 雕刻礁石，自动替换浅海与海岸礁石并保留可踩踏碰撞体。",
  },
  {
    key: "cliffAlbedoTex",
    title: "🧱 2K 崖壁/草甸反照率贴图 (.ktx2 / .png / .webp)",
    accept: ".ktx2,.png,.jpg,.jpeg,.webp",
    hint: "推荐使用 KTX2 硬件压缩格式，移动端显存仅占 PNG 的 1/6。",
  },
  {
    key: "cliffNormalTex",
    title: "📐 2K 崖壁法线贴图 (.ktx2 / .png / .webp)",
    accept: ".ktx2,.png,.jpg,.jpeg,.webp",
    hint: "为海蚀崖岩层提供真实微表面凹凸光照与裂缝细节。",
  },
  {
    key: "bambooLeafTex",
    title: "🍃 高清竹叶枝条 Alpha 贴图 (.ktx2 / .png / .webp)",
    accept: ".ktx2,.png,.jpg,.jpeg,.webp",
    hint: "带透明通道的高清竹叶贴图，直接替换程序化竹叶纹理。",
  },
];

export function AdminPipelineAssetPanel({ customSims, onNotice }: AdminPipelineAssetPanelProps) {
  const [tierPref, setTierPref] = useState<RenderTierPreference>(
    () => detectRenderPipelineProfile().preference,
  );
  const profile = useMemo(() => detectRenderPipelineProfile(undefined, tierPref), [tierPref]);

  const [selectedSimId, setSelectedSimId] = useState<string>(
    () => customSims[0]?.id ?? "",
  );
  const [pack, setPack] = useState<SimAssetPackConfig | null>(() => selectedSimId ? loadSimAssetPack(selectedSimId) : null);
  const [urlDrafts, setUrlDrafts] = useState<Partial<Record<SimAssetSlotKey, string>>>({});
  const [manifestText, setManifestText] = useState("");
  const [uploadingSlot, setUploadingSlot] = useState<SimAssetSlotKey | null>(null);

  const handleSelectSim = (id: string) => {
    setSelectedSimId(id);
    setPack(id ? loadSimAssetPack(id) : null);
    setUrlDrafts({});
  };

  const handleChangeTier = (next: RenderTierPreference) => {
    saveRenderTierPreference(next);
    setTierPref(next);
    onNotice(`🚀 已更新渲染管线档位：${next === "auto" ? "自动分档（桌面高配 / 移动流畅）" : RENDER_TIER_BUDGETS[next].label}`);
  };

  const handleBindUrl = (slot: SimAssetSlotKey) => {
    if (!selectedSimId) return;
    const val = (urlDrafts[slot] ?? "").trim();
    if (!val) return;
    const updated = setSimAssetSlotUrl(selectedSimId, slot, val);
    setPack(updated);
    setUrlDrafts((prev) => ({ ...prev, [slot]: "" }));
    onNotice(`✅ 已为 ${selectedSimId} 绑定远程资产：${slot}`);
  };

  const handleUploadFile = async (slot: SimAssetSlotKey, file: File | null) => {
    if (!selectedSimId || !file) return;
    setUploadingSlot(slot);
    try {
      const updated = await uploadSimAssetSlotFile(selectedSimId, slot, file);
      recordSceneStorageUploadBytes(selectedSimId, file.size);
      setPack(updated);
      onNotice(`📦 已上传并持久化 ${file.name} (${(file.size / 1024).toFixed(0)} KB) 到 ${selectedSimId}`);
    } catch (err) {
      onNotice(`❌ 上传失败：${err instanceof Error ? err.message : "未知错误"}`);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleClearSlot = (slot: SimAssetSlotKey) => {
    if (!selectedSimId) return;
    const updated = clearSimAssetSlot(selectedSimId, slot);
    setPack(updated);
    onNotice(`↩️ 已清除 ${slot}，将自动回退到内置程序化高清资源`);
  };

  const handleResetAll = () => {
    if (!selectedSimId) return;
    clearSimAssetPack(selectedSimId);
    setPack(null);
    onNotice(`↩️ 已重置 ${selectedSimId} 的全部外部资产槽位`);
  };

  const handleExportManifest = () => {
    if (!selectedSimId) return;
    setManifestText(exportSimAssetPackManifest(selectedSimId));
    onNotice("📋 已生成当前 Sim 的资产包 Manifest JSON");
  };

  const handleImportManifest = () => {
    if (!selectedSimId) return;
    try {
      const updated = importSimAssetPackManifest(selectedSimId, manifestText);
      setPack(updated);
      onNotice(`✅ 已导入资产包 Manifest 到 ${selectedSimId}`);
    } catch (err) {
      onNotice(`❌ 导入失败：${err instanceof Error ? err.message : "JSON 格式错误"}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* 1. Hardware & Adaptive Device Tiering */}
      <section
        style={{
          padding: 18,
          borderRadius: 14,
          background: "rgba(15, 23, 42, 0.84)",
          border: "1px solid rgba(56, 189, 248, 0.28)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>{t("⚡ 双轨自适应渲染管线（桌面高配 / 移动流畅）")}</h2>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8" }}>
              {t("自动识别桌面与手机硬件，动态调节地形细分、草甸/竹林实例密度、阴影分辨率与 KTX2/Draco 硬件压缩。")}
            </p>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span
              style={{
                fontSize: 11,
                padding: "3px 9px",
                borderRadius: 999,
                background: profile.webGpuAvailable ? "rgba(34,197,94,0.18)" : "rgba(245,158,11,0.18)",
                color: profile.webGpuAvailable ? "#86efac" : "#fcd34d",
              }}
            >
              {profile.webGpuAvailable ? "WebGPU 就绪 (WebGL2 兼容运行)" : "WebGL2 全端兼容模式"}
            </span>
            <span
              style={{
                fontSize: 11,
                padding: "3px 9px",
                borderRadius: 999,
                background: "rgba(56,189,248,0.16)",
                color: "#7dd3fc",
              }}
            >
              Draco + KTX2 + Meshopt 已启用
            </span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          {(
            [
              { id: "auto", label: `🤖 自动分档（当前检出：${profile.detectedTier}）` },
              { id: "desktop-ultra", label: "🖥️ 桌面旗舰 (LOD0 · 320地形 / 22K草 / 2048阴影)" },
              { id: "desktop-balanced", label: "💻 桌面均衡 (LOD1 · 224地形 / 12K草)" },
              { id: "mobile-optimized", label: "📱 移动流畅 (LOD2 · 144地形 / 5.5K草 · 30–60FPS)" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={tierPref === opt.id ? "primary" : "filter"}
              style={{ fontSize: 12 }}
              onClick={() => handleChangeTier(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 10,
            background: "rgba(2, 6, 23, 0.55)",
            fontSize: 12,
            color: "#cbd5e1",
            display: "flex",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <span>当前生效：<strong>{profile.budget.label}</strong></span>
          <span>地形细分：{profile.budget.terrainSegments}²</span>
          <span>海面细分：{profile.budget.oceanSegments}²</span>
          <span>草甸实例：{profile.budget.grassBladeCount.toLocaleString()} 株</span>
          <span>竹叶层数：{profile.budget.bambooFoliageTiers} 层</span>
          <span>阴影贴图：{profile.budget.shadowMapSize}px</span>
        </div>
      </section>

      {/* 2. External High-Poly GLB + KTX2 PBR Asset Pack Slots */}
      <section
        style={{
          padding: 18,
          borderRadius: 14,
          background: "rgba(15, 23, 42, 0.84)",
          border: "1px solid rgba(148, 163, 184, 0.24)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>📦 外部高模资产流（Blender / SpeedTree GLB + KTX2 PBR）</h2>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8" }}>
              上传本地 .glb / .ktx2 / .png 文件（自动存入 IndexedDB）或填入 CDN URL，即可将专业美术高模直接注入指定 Sim。
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <select
              className="auth-input"
              style={{ width: "auto", minWidth: 180 }}
              value={selectedSimId}
              onChange={(e) => handleSelectSim(e.target.value)}
              aria-label="选择目标 Sim"
            >
              <option value="">请选择已有 Sim</option>
              {customSims.map((sim) => (
                <option key={sim.id} value={sim.id}>
                  {sim.title} ({sim.id})
                </option>
              ))}
            </select>
            <button type="button" className="filter" disabled={!selectedSimId} onClick={handleResetAll} style={{ fontSize: 12 }}>
              重置全部槽位
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 12 }}>
          {ASSET_SLOTS.map((slot) => {
            const bound = pack?.slots[slot.key];
            return (
              <div
                key={slot.key}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: "rgba(2, 6, 23, 0.56)",
                  border: bound
                    ? "1px solid rgba(52, 211, 153, 0.45)"
                    : "1px solid rgba(148, 163, 184, 0.18)",
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{slot.title}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 8 }}>{slot.hint}</div>

                {bound ? (
                  <div
                    style={{
                      fontSize: 11,
                      padding: "6px 8px",
                      borderRadius: 8,
                      background: "rgba(16, 185, 129, 0.14)",
                      color: "#a7f3d0",
                      marginBottom: 8,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      ✅ {bound.fileName} ({bound.format.toUpperCase()}
                      {bound.sizeBytes ? ` · ${(bound.sizeBytes / 1024).toFixed(0)} KB` : ""})
                    </span>
                    <button
                      type="button"
                      className="filter"
                      style={{ fontSize: 11, padding: "2px 8px" }}
                      onClick={() => handleClearSlot(slot.key)}
                    >
                      移除
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: "#64748b", marginBottom: 8 }}>
                    {selectedSimId ? "当前使用该场景的程序化默认资产" : "暂无 Sim。请先创建真实场景后再管理资产。"}
                  </div>
                )}

                <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                  <input
                    type="text"
                    className="auth-input"
                    style={{ flex: 1, fontSize: 11 }}
                    disabled={!selectedSimId} placeholder="粘贴远程 HTTPS URL（.glb / .ktx2 / .png）"
                    value={urlDrafts[slot.key] ?? ""}
                    onChange={(e) =>
                      setUrlDrafts((prev) => ({ ...prev, [slot.key]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="filter"
                    style={{ fontSize: 11 }}
                    disabled={!selectedSimId} onClick={() => handleBindUrl(slot.key)}
                  >
                    绑定 URL
                  </button>
                </div>

                <label
                  style={{
                    display: "inline-block",
                    fontSize: 11,
                    padding: "5px 10px",
                    borderRadius: 8,
                    background: "rgba(56, 189, 248, 0.16)",
                    color: "#7dd3fc",
                    cursor: "pointer",
                  }}
                >
                  {uploadingSlot === slot.key ? "上传中..." : "📁 上传本地文件 (GLB / KTX2 / PNG)"}
                  <input
                    type="file"
                    disabled={!selectedSimId}
                    accept={slot.accept}
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handleUploadFile(slot.key, f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            );
          })}
        </div>

        {/* 3. JSON Manifest Import/Export */}
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid rgba(148,163,184,0.16)" }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
            <button type="button" className="filter" style={{ fontSize: 12 }} disabled={!selectedSimId} onClick={handleExportManifest}>
              📤 导出资产包 Manifest JSON
            </button>
            <button type="button" className="primary" style={{ fontSize: 12 }} disabled={!selectedSimId} onClick={handleImportManifest}>
              📥 导入 Manifest JSON 到 {selectedSimId}
            </button>
          </div>
          <textarea
            className="auth-input"
            rows={4}
            style={{ width: "100%", fontFamily: "monospace", fontSize: 11 }}
            placeholder='粘贴资产包 JSON（支持批量配置 terrainGlb / bambooGlb / rockGlb / cliffAlbedoTex / cliffNormalTex / bambooLeafTex）'
            value={manifestText}
            onChange={(e) => setManifestText(e.target.value)}
          />
        </div>
      </section>
    </div>
  );
}
