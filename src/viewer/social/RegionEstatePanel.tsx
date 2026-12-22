import { useEffect, useState, type CSSProperties } from "react";
import {
  addEstateBan,
  addEstateManager,
  fetchRegionSettings,
  listManagedSpaces,
  removeEstateBan,
  removeEstateManager,
  requestRegionRestart,
  updateRegionSettings,
  type ManagedSpace,
  type RegionSettings,
  type RegionSettingsResponse,
} from "../../services/regionEstateApi";
import { InRealmPreviewAnchorPanel } from "./InRealmPreviewAnchorPanel";

const panelButton: CSSProperties = {
  border: "1px solid rgba(148,163,184,0.35)",
  background: "#252b35",
  color: "#e5e7eb",
  borderRadius: 5,
  padding: "6px 9px",
  fontSize: 11,
  cursor: "pointer",
};

export interface RegionEstatePanelProps {
  open: boolean;
  onClose: () => void;
}

export function RegionEstatePanel({ open, onClose }: RegionEstatePanelProps) {
  const [spaces, setSpaces] = useState<ManagedSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [settings, setSettings] = useState<RegionSettings | null>(null);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [terrainLayersText, setTerrainLayersText] = useState("[]");
  const [heightRangesText, setHeightRangesText] = useState("{}");
  const [managerUserId, setManagerUserId] = useState("");
  const [banUserId, setBanUserId] = useState("");
  const [banReason, setBanReason] = useState("");
  const [restartJob, setRestartJob] = useState<RegionSettingsResponse["restart"]>();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoadingSpaces(true);
    setNotice("");
    listManagedSpaces({ signal: controller.signal })
      .then((items) => {
        setSpaces(items);
        setSpaceId((current) => current && items.some((item) => item.id === current) ? current : items[0]?.id ?? "");
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSpaces(false);
      });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open || !spaceId) {
      setSettings(null);
      return;
    }
    const controller = new AbortController();
    setLoadingSettings(true);
    fetchRegionSettings(spaceId, { signal: controller.signal })
      .then((response) => {
        setSettings(response.settings);
        setRestartJob(response.restart);
        setTerrainLayersText(JSON.stringify(response.settings.terrainLayers, null, 2));
        setHeightRangesText(JSON.stringify(response.settings.terrainHeightRanges, null, 2));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSettings(false);
      });
    return () => controller.abort();
  }, [open, spaceId]);

  if (!open) return null;

  const applySettingsResponse = (response: RegionSettingsResponse) => {
    setSettings(response.settings);
    setRestartJob(response.restart);
    setTerrainLayersText(JSON.stringify(response.settings.terrainLayers, null, 2));
    setHeightRangesText(JSON.stringify(response.settings.terrainHeightRanges, null, 2));
  };

  const save = async () => {
    if (!spaceId || !settings) return;
    let terrainLayers: unknown;
    let terrainHeightRanges: unknown;
    try {
      terrainLayers = JSON.parse(terrainLayersText);
      terrainHeightRanges = JSON.parse(heightRangesText);
    } catch {
      setNotice("地形贴图层或高度阈值 JSON 格式错误。");
      return;
    }
    if (!Array.isArray(terrainLayers) || terrainLayers.length !== 4 ||
        terrainLayers.some((layer) => !layer || typeof layer !== "object" || Array.isArray(layer)) ||
        !terrainHeightRanges || typeof terrainHeightRanges !== "object" || Array.isArray(terrainHeightRanges)) {
      setNotice("必须提供恰好 4 个地形贴图层对象，以及一个高度阈值 JSON 对象。");
      return;
    }
    setSaving(true);
    try {
      const response = await updateRegionSettings(spaceId, {
        disableFlying: settings.disableFlying,
        disableScripts: settings.disableScripts,
        disablePhysics: settings.disablePhysics,
        allowDamage: settings.allowDamage,
        terrainLayers: terrainLayers as Array<Record<string, unknown>>,
        terrainHeightRanges: terrainHeightRanges as Record<string, unknown>,
        covenantText: settings.covenantText,
        covenantUrl: settings.covenantUrl,
      });
      applySettingsResponse(response);
      setNotice("区域设置已保存到服务器。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const addManager = async () => {
    if (!spaceId || !managerUserId.trim()) return;
    try {
      applySettingsResponse(await addEstateManager(spaceId, managerUserId.trim()));
      setManagerUserId("");
      setNotice("领地管理员已添加。");
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const addBan = async () => {
    if (!spaceId || !banUserId.trim()) return;
    try {
      applySettingsResponse(await addEstateBan(spaceId, banUserId.trim(), banReason));
      setBanUserId("");
      setBanReason("");
      setNotice("账户已加入领地封禁列表。");
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const queueRestart = async () => {
    if (!spaceId) return;
    if (!window.confirm("确定提交区域重启请求？当前后端只能排队，尚未连接实际区域运行时。")) return;
    try {
      const response = await requestRegionRestart(spaceId);
      setRestartJob(response.job);
      setNotice(response.message);
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const toggleFlag = (key: "disableFlying" | "disableScripts" | "disablePhysics" | "allowDamage") => {
    setSettings((current) => current ? { ...current, [key]: !current[key] } : current);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Region and Estate 管理" style={{ position: "fixed", inset: 0, zIndex: "var(--z-modal)" as unknown as number, background: "rgba(0,0,0,0.76)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <section data-imago-window="region-estate" style={{ width: "min(760px, 96vw)", maxHeight: "92vh", overflowY: "auto", background: "#171c24", border: "1px solid #596579", borderRadius: 8, padding: 14, color: "#e5e7eb", boxShadow: "0 20px 60px rgba(0,0,0,.65)" }}>
        <header data-imago-window-header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, margin: "-14px -14px 10px", padding: "12px 14px 10px", background: "var(--imago-window-header-bg)", borderBottom: "1px solid rgba(148,163,184,0.22)" }}>
          <div>
            <strong style={{ color: "#fbbf24", fontSize: 15 }}>Region & Estate 管理</strong>
            <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 3 }}>服务端持久化配置 · 需要 Creator 所有权或 Admin 权限</div>
          </div>
          <button type="button" style={{ ...panelButton, fontSize: 16, padding: "2px 8px", lineHeight: 1 }} onClick={onClose} aria-label="关闭 Region & Estate 管理">×</button>
        </header>

        <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 11, marginBottom: 10 }}>
          选择已部署的 Space / Region
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)} style={{ background: "#252b35", color: "#f8fafc", border: "1px solid #4b5563", borderRadius: 4, padding: 7 }}>
            {spaces.length === 0 && <option value="">没有可管理的 Space</option>}
            {spaces.map((space) => <option key={space.id} value={space.id}>{space.name} · {space.slug} · {space.status}</option>)}
          </select>
        </label>

        {loadingSpaces || loadingSettings ? <div role="status" style={{ padding: 14, color: "#94a3b8" }}>正在读取服务器配置…</div> : !settings ? <div style={{ padding: 14, color: "#fca5a5" }}>没有可用的区域配置。请先创建 Space，或检查账户权限。</div> : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
              {([
                ["disableFlying", "禁止飞行"],
                ["disableScripts", "禁止脚本"],
                ["disablePhysics", "禁止物理"],
                ["allowDamage", "允许伤害"],
              ] as const).map(([key, label]) => (
                <label key={key} style={{ display: "flex", alignItems: "center", gap: 7, background: "#222936", padding: 8, borderRadius: 5, fontSize: 12 }}>
                  <input type="checkbox" checked={settings[key]} onChange={() => toggleFlag(key)} />
                  {label}
                </label>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                四层地形贴图配置 JSON
                <textarea rows={7} value={terrainLayersText} onChange={(event) => setTerrainLayersText(event.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#0f141b", color: "#cbd5e1", border: "1px solid #475569", borderRadius: 4, padding: 7, fontFamily: "monospace", fontSize: 10 }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                地形高度阈值 JSON
                <textarea rows={7} value={heightRangesText} onChange={(event) => setHeightRangesText(event.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#0f141b", color: "#cbd5e1", border: "1px solid #475569", borderRadius: 4, padding: 7, fontFamily: "monospace", fontSize: 10 }} />
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                Covenant 条约 URL
                <input value={settings.covenantUrl} onChange={(event) => setSettings((current) => current ? { ...current, covenantUrl: event.target.value } : current)} style={{ background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7 }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                Covenant 条约内容
                <textarea rows={3} value={settings.covenantText} onChange={(event) => setSettings((current) => current ? { ...current, covenantText: event.target.value } : current)} style={{ background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7 }} />
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <button type="button" style={panelButton} disabled={saving} onClick={() => void save()}>{saving ? "保存中…" : "保存 Region 设置"}</button>
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <strong style={{ fontSize: 12 }}>Estate Managers（最多 20） · {settings.managers.length}/20</strong>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input value={managerUserId} onChange={(event) => setManagerUserId(event.target.value)} placeholder="用户 UUID" style={{ flex: 1, minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <button type="button" style={panelButton} onClick={() => void addManager()}>添加管理员</button>
              </div>
              {settings.managers.map((manager) => <div key={manager.userId} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 10, padding: "5px 2px", borderBottom: "1px solid #29313d" }}><span>{manager.displayName} · {manager.userId}</span><button type="button" style={panelButton} onClick={() => void removeEstateManager(spaceId, manager.userId).then(() => fetchRegionSettings(spaceId)).then(applySettingsResponse).catch((error: unknown) => setNotice(error instanceof Error ? error.message : String(error)))}>移除</button></div>)}
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <strong style={{ fontSize: 12 }}>Estate Ban List（最多 500） · {settings.bans.length}/500</strong>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 6, marginTop: 6 }}>
                <input value={banUserId} onChange={(event) => setBanUserId(event.target.value)} placeholder="被封禁用户 UUID" style={{ minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <input value={banReason} onChange={(event) => setBanReason(event.target.value)} placeholder="封禁原因（可选）" style={{ minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <button type="button" style={panelButton} onClick={() => void addBan()}>封禁</button>
              </div>
              {settings.bans.map((ban) => <div key={ban.userId} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 10, padding: "5px 2px", borderBottom: "1px solid #29313d" }}><span>{ban.displayName} · {ban.userId} · {ban.reason}</span><button type="button" style={panelButton} onClick={() => void removeEstateBan(spaceId, ban.userId).then(() => fetchRegionSettings(spaceId)).then(applySettingsResponse).catch((error: unknown) => setNotice(error instanceof Error ? error.message : String(error)))}>解除</button></div>)}
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <InRealmPreviewAnchorPanel
                spaceId={spaceId}
                spaceSlug={spaces.find((s) => s.id === spaceId)?.slug ?? spaceId}
              />
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ fontSize: 10, color: "#94a3b8" }}>区域重启状态：{restartJob?.status ?? "无待处理任务"}</div>
              <button type="button" style={panelButton} onClick={() => void queueRestart()}>提交区域重启请求</button>
            </div>
          </>
        )}
        {notice && <div role="status" style={{ marginTop: 10, padding: 8, background: "#252b35", color: notice.includes("失败") || notice.includes("错误") ? "#fca5a5" : "#86efac", borderRadius: 4, fontSize: 11, overflowWrap: "anywhere" }}>{notice}</div>}
        <p style={{ fontSize: 9, color: "#fbbf24", marginTop: 10 }}>注意：这些设置已持久化到服务端，但禁飞、禁脚本、禁物理、伤害和封禁规则尚未接入实际模拟器运行时。重启目前仅排队，尚无执行 Worker。</p>
      </section>
    </div>
  );
}
