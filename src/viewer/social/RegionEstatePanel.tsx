import { useEffect, useState, type CSSProperties } from "react";
import { t } from "../../i18n";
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
      setNotice(t("Terrain texture layers or elevation-threshold JSON is invalid."));
      return;
    }
    if (!Array.isArray(terrainLayers) || terrainLayers.length !== 4 ||
        terrainLayers.some((layer) => !layer || typeof layer !== "object" || Array.isArray(layer)) ||
        !terrainHeightRanges || typeof terrainHeightRanges !== "object" || Array.isArray(terrainHeightRanges)) {
      setNotice(t("Provide exactly four terrain texture-layer objects and one elevation-threshold JSON object."));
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
      setNotice(t("Region settings saved to the server."));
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
      setNotice(t("Estate manager added."));
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const addBan = async () => {
    if (!spaceId || !banUserId.trim()) return;
    try {
      applySettingsResponse(await addEstateBan(spaceId, banUserId.trim(), banReason));
      setBanUserId("");
      setBanReason("");
      setNotice(t("Account added to the estate ban list."));
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const queueRestart = async () => {
    if (!spaceId) return;
    if (!window.confirm(t("Submit a region restart request? The backend can only queue it right now and is not connected to the live region runtime."))) return;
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
    <div role="dialog" aria-modal="true" aria-label="Region & Estate Management" style={{ position: "fixed", inset: 0, zIndex: 180, background: "rgba(0,0,0,0.76)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <section style={{ width: "min(760px, 96vw)", maxHeight: "92vh", overflowY: "auto", background: "#171c24", border: "1px solid #596579", borderRadius: 8, padding: 14, color: "#e5e7eb", boxShadow: "0 20px 60px rgba(0,0,0,.65)" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <div>
            <strong style={{ color: "#fbbf24", fontSize: 15 }}>{t("Region & Estate Management")}</strong>
            <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 3 }}>{t("Server-persisted settings · Requires Creator ownership or Admin permission")}</div>
          </div>
          <button type="button" style={panelButton} onClick={onClose}>{t("Close")}</button>
        </header>

        <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 11, marginBottom: 10 }}>
          {t("Select a deployed Space / Region")}
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)} style={{ background: "#252b35", color: "#f8fafc", border: "1px solid #4b5563", borderRadius: 4, padding: 7 }}>
            {spaces.length === 0 && <option value="">{t("No manageable Spaces")}</option>}
            {spaces.map((space) => <option key={space.id} value={space.id}>{space.name} · {space.slug} · {space.status}</option>)}
          </select>
        </label>

        {loadingSpaces || loadingSettings ? <div role="status" style={{ padding: 14, color: "#94a3b8" }}>{t("Loading server configuration…")}</div> : !settings ? <div style={{ padding: 14, color: "#fca5a5" }}>{t("No region configuration is available. Create a Space first or check account permissions.")}</div> : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
              {([
                ["disableFlying", "Disable Flying"],
                ["disableScripts", "Disable Scripts"],
                ["disablePhysics", "Disable Physics"],
                ["allowDamage", "Allow Damage"],
              ] as const).map(([key, label]) => (
                <label key={key} style={{ display: "flex", alignItems: "center", gap: 7, background: "#222936", padding: 8, borderRadius: 5, fontSize: 12 }}>
                  <input type="checkbox" checked={settings[key]} onChange={() => toggleFlag(key)} />
                  {label}
                </label>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                {t("Four-Layer Terrain Texture Configuration JSON")}
                <textarea rows={7} value={terrainLayersText} onChange={(event) => setTerrainLayersText(event.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#0f141b", color: "#cbd5e1", border: "1px solid #475569", borderRadius: 4, padding: 7, fontFamily: "monospace", fontSize: 10 }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                {t("Terrain Elevation Thresholds JSON")}
                <textarea rows={7} value={heightRangesText} onChange={(event) => setHeightRangesText(event.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#0f141b", color: "#cbd5e1", border: "1px solid #475569", borderRadius: 4, padding: 7, fontFamily: "monospace", fontSize: 10 }} />
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                {t("Covenant URL")}
                <input value={settings.covenantUrl} onChange={(event) => setSettings((current) => current ? { ...current, covenantUrl: event.target.value } : current)} style={{ background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7 }} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
                {t("Covenant Text")}
                <textarea rows={3} value={settings.covenantText} onChange={(event) => setSettings((current) => current ? { ...current, covenantText: event.target.value } : current)} style={{ background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7 }} />
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <button type="button" style={panelButton} disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save Region Settings"}</button>
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <strong style={{ fontSize: 12 }}>{t("Estate Managers (up to 20)")} · {settings.managers.length}/20</strong>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input value={managerUserId} onChange={(event) => setManagerUserId(event.target.value)} placeholder="User UUID" style={{ flex: 1, minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <button type="button" style={panelButton} onClick={() => void addManager()}>{t("Add Manager")}</button>
              </div>
              {settings.managers.map((manager) => <div key={manager.userId} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 10, padding: "5px 2px", borderBottom: "1px solid #29313d" }}><span>{manager.displayName} · {manager.userId}</span><button type="button" style={panelButton} onClick={() => void removeEstateManager(spaceId, manager.userId).then(() => fetchRegionSettings(spaceId)).then(applySettingsResponse).catch((error: unknown) => setNotice(error instanceof Error ? error.message : String(error)))}>{t("Remove")}</button></div>)}
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <strong style={{ fontSize: 12 }}>{t("Estate Ban List (up to 500)")} · {settings.bans.length}/500</strong>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 6, marginTop: 6 }}>
                <input value={banUserId} onChange={(event) => setBanUserId(event.target.value)} placeholder="Banned User UUID" style={{ minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <input value={banReason} onChange={(event) => setBanReason(event.target.value)} placeholder="Ban reason (optional)" style={{ minWidth: 0, background: "#0f141b", color: "#e5e7eb", border: "1px solid #475569", borderRadius: 4, padding: 7, fontSize: 11 }} />
                <button type="button" style={panelButton} onClick={() => void addBan()}>{t("Ban")}</button>
              </div>
              {settings.bans.map((ban) => <div key={ban.userId} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 10, padding: "5px 2px", borderBottom: "1px solid #29313d" }}><span>{ban.displayName} · {ban.userId} · {ban.reason}</span><button type="button" style={panelButton} onClick={() => void removeEstateBan(spaceId, ban.userId).then(() => fetchRegionSettings(spaceId)).then(applySettingsResponse).catch((error: unknown) => setNotice(error instanceof Error ? error.message : String(error)))}>{t("Unban")}</button></div>)}
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10 }}>
              <InRealmPreviewAnchorPanel
                spaceId={spaceId}
                spaceSlug={spaces.find((s) => s.id === spaceId)?.slug ?? spaceId}
              />
            </div>

            <div style={{ borderTop: "1px solid #374151", marginTop: 12, paddingTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ fontSize: 10, color: "#94a3b8" }}>{t("Region restart status: ")}{restartJob?.status ?? "No pending jobs"}</div>
              <button type="button" style={panelButton} onClick={() => void queueRestart()}>{t("Queue Region Restart")}</button>
            </div>
          </>
        )}
        {notice && <div role="status" style={{ marginTop: 10, padding: 8, background: "#252b35", color: notice.toLowerCase().includes("fail") || notice.toLowerCase().includes("error") || notice.toLowerCase().includes("invalid") || notice.includes("失败") || notice.includes("错误") ? "#fca5a5" : "#86efac", borderRadius: 4, fontSize: 11, overflowWrap: "anywhere" }}>{notice}</div>}
        <p style={{ fontSize: 9, color: "#fbbf24", marginTop: 10 }}>{t("Note: These settings are persisted on the server, but flying, scripts, physics, damage, and ban rules are not yet connected to the simulator runtime. Restart requests are queued only; no execution worker is available.")}</p>
      </section>
    </div>
  );
}
