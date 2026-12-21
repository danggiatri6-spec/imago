import React, { useEffect, useState } from "react";
import { t } from "../../i18n";
import {
  buildInRealmShareUrl,
  buildSlurl,
  getSpaceInRealmPlacement,
  saveSpaceInRealmPlacement,
  type InRealmSpatialPlacement,
} from "../../services/inrealmPreviewBridge";

interface InRealmPreviewAnchorPanelProps {
  spaceId: string;
  spaceSlug: string;
  onSaved?: (placement: InRealmSpatialPlacement) => void;
}

export const InRealmPreviewAnchorPanel: React.FC<InRealmPreviewAnchorPanelProps> = ({
  spaceId,
  spaceSlug,
  onSaved,
}) => {
  const [placement, setPlacement] = useState<InRealmSpatialPlacement>({
    spaceId,
    regionName: "",
    parcelUuid: "",
    anchorPosition: [128, 128, 25],
    yawDegrees: 0,
    footprintMeters: [32, 32],
    allowRelativeFallback: false,
    previewEnabled: true,
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    let alive = true;
    const defaults: InRealmSpatialPlacement = {
      spaceId,
      regionName: "",
      parcelUuid: "",
      anchorPosition: [128, 128, 25],
      yawDegrees: 0,
      footprintMeters: [32, 32],
      allowRelativeFallback: false,
      previewEnabled: true,
    };
    setPlacement(defaults);
    setStatus("");
    void getSpaceInRealmPlacement(spaceId)
      .then((loaded) => {
        if (alive) setPlacement(loaded);
      })
      .catch(() => {
        if (alive) setPlacement(defaults);
      });
    return () => {
      alive = false;
    };
  }, [spaceId]);

  const shareUrl = placement.shareUrl || buildInRealmShareUrl(spaceSlug);
  const slurl = buildSlurl(placement.regionName, placement.anchorPosition);

  const handleSave = async () => {
    setSaving(true);
    setStatus("");
    try {
      const saved = await saveSpaceInRealmPlacement(spaceId, placement);
      setPlacement(saved);
      setStatus("Saved SL spatial anchor for 10-minute InRealm Viewer preview.");
      onSaved?.(saved);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to save placement");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 12, background: "#11161f", color: "#e5e7eb", borderRadius: 8, display: "grid", gap: 10 }}>
      <div style={{ fontWeight: 600 }}>{t("InRealm SL Viewer Space Anchor (10-minute temporary preview)")}</div>
      <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
        SL Region Name
        <input
          value={placement.regionName}
          placeholder="e.g. InRealmExpo"
          onChange={(e) => setPlacement((p) => ({ ...p, regionName: e.target.value }))}
          style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
        />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        {(["X (0-256)", "Y (0-256)", "Z (0-4096)"] as const).map((label, idx) => (
          <label key={label} style={{ display: "grid", gap: 4, fontSize: 12 }}>
            {label}
            <input
              type="number"
              step="0.5"
              value={placement.anchorPosition[idx]}
              onChange={(e) => {
                const next: [number, number, number] = [...placement.anchorPosition] as [number, number, number];
                next[idx] = Number(e.target.value) || 0;
                setPlacement((p) => ({ ...p, anchorPosition: next }));
              }}
              style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
            />
          </label>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          Yaw (°)
          <input
            type="number"
            step="5"
            value={placement.yawDegrees}
            onChange={(e) => setPlacement((p) => ({ ...p, yawDegrees: Number(e.target.value) || 0 }))}
            style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          {t("Width X (m)")}
          <input
            type="number"
            min={1}
            max={256}
            value={placement.footprintMeters[0]}
            onChange={(e) =>
              setPlacement((p) => ({ ...p, footprintMeters: [Number(e.target.value) || 1, p.footprintMeters[1]] }))
            }
            style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          {t("Depth Y (m)")}
          <input
            type="number"
            min={1}
            max={256}
            value={placement.footprintMeters[1]}
            onChange={(e) =>
              setPlacement((p) => ({ ...p, footprintMeters: [p.footprintMeters[0], Number(e.target.value) || 1] }))
            }
            style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
          />
        </label>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
        <input
          type="checkbox"
          checked={placement.previewEnabled}
          onChange={(e) => setPlacement((p) => ({ ...p, previewEnabled: e.target.checked }))}
        />
        {t("Allow 10-minute temporary previews through inrealm.cc")}
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
        <input
          type="checkbox"
          checked={placement.allowRelativeFallback}
          onChange={(e) => setPlacement((p) => ({ ...p, allowRelativeFallback: e.target.checked }))}
        />
        {t("Allow a preview at the player's current location when outside the target Region")}
      </label>
      <div style={{ fontSize: 12, color: "#94a3b8", display: "grid", gap: 4 }}>
        <div>{t("Preview URL:")} <code>{shareUrl}</code></div>
        {slurl && <div>{t("SL booth teleport:")} <code>{slurl}</code></div>}
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        style={{ background: "#0ea5e9", color: "#fff", border: "none", borderRadius: 6, padding: "8px 12px", cursor: "pointer" }}
      >
        {saving ? "Saving..." : "Save Space Anchor"}
      </button>
      {status && <div style={{ fontSize: 12, color: "#38bdf8" }}>{status}</div>}
    </div>
  );
};
