import { useEffect, useState } from "react";
import { t } from "../i18n";
import {
  SIM_SIZE_QUOTA_TABLE,
  createCustomSim,
  getDefaultTrialDays,
  slugifyCustomSimTitle,
  type CustomSimRecord,
  type CustomSimScenePreset,
  type CustomSimSizeMeters,
  type ScenePublishStatus,
} from "../services/customSimsStore";
import type { TerrainPreset } from "../viewer/terrain/terrainEngine";

export interface SceneOwnerOption {
  id: string;
  label: string;
}

export interface CreateSceneModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (record: CustomSimRecord) => void;
  currentUserId: string;
  currentUserName: string;
  isAdmin: boolean;
  ownerOptions?: SceneOwnerOption[];
}

const SIZE_OPTIONS: CustomSimSizeMeters[] = [64, 128, 256, 512, 1024];

const TERRAIN_OPTIONS: Array<{ value: TerrainPreset; label: string }> = [
  { value: "flat-sandbox", label: "Flat Sandbox (ideal for flexible layouts)" },
  { value: "island", label: "Island (ideal for coastal villas and landscapes)" },
  { value: "coastal-bay", label: "Coastal Bay" },
  { value: "alpine-valley", label: "Mountain Forest Highlands" },
];

const PRESET_OPTIONS: Array<{ value: CustomSimScenePreset; label: string }> = [
  { value: "default", label: "Standard Showroom / Landscape Template" },
  { value: "ponlai", label: "Penglai Wind-Swept Bamboo Forest & Azure Sea" },
  { value: "ultrawater", label: "Ultra-Water 4-Tier Cascade Ocean" },
  { value: "skybox-golden", label: "Golden Sunset Cloud Sea Skybox" },
  { value: "skybox-aurora", label: "Aurora Galaxy Skybox" },
  { value: "skybox-cloud", label: "Clear-Sky Cloud Court Skybox" },
];

export function CreateSceneModal({
  open,
  onClose,
  onCreated,
  currentUserId,
  currentUserName,
  isAdmin,
  ownerOptions = [],
}: CreateSceneModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"sim" | "skybox">("sim");
  const [sizeMeters, setSizeMeters] = useState<CustomSimSizeMeters>(256);
  const [oceanEnabled, setOceanEnabled] = useState<boolean>(true);
  const [terrainPreset, setTerrainPreset] = useState<TerrainPreset>("island");
  const [scenePreset, setScenePreset] = useState<CustomSimScenePreset>("default");
  const [publishStatus, setPublishStatus] = useState<ScenePublishStatus>("draft");
  const [scheduledPublishAt, setScheduledPublishAt] = useState("");
  const [estateGroupId, setEstateGroupId] = useState("");
  const [ownerId, setOwnerId] = useState(currentUserId);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setOwnerId(currentUserId);
      setError(null);
    }
  }, [open, currentUserId]);

  if (!open) return null;

  const slugPreview = slugifyCustomSimTitle(title || "my-scene", "my-scene");
  const trialDays = getDefaultTrialDays();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Please enter a scene name");
      return;
    }

    const pickedOwner = ownerOptions.find((o) => o.id === ownerId);
    const finalOwnerId = isAdmin && pickedOwner ? pickedOwner.id : currentUserId;
    const finalOwnerName = isAdmin && pickedOwner ? pickedOwner.label : currentUserName;

    const scheduledIso =
      publishStatus === "draft" && scheduledPublishAt
        ? new Date(scheduledPublishAt).toISOString()
        : null;

    const record = createCustomSim({
      kind,
      title: trimmedTitle,
      description: description.trim() || undefined,
      sizeMeters,
      oceanEnabled,
      terrainPreset,
      scenePreset,
      publishStatus,
      scheduledPublishAtIso: scheduledIso,
      estateGroupId: estateGroupId.trim() || undefined,
      billingTier: isAdmin ? "admin_exempt" : "trial",
      trialDays,
      createdByUserId: finalOwnerId,
      createdByName: finalOwnerName,
    });

    setTitle("");
    setDescription("");
    setScheduledPublishAt("");
    setEstateGroupId("");
    setError(null);
    onCreated(record);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-scene-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1300,
        background: "rgba(9, 10, 20, 0.72)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: "100%",
          maxWidth: 560,
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 16,
          background: "#131629",
          color: "#f8fafc",
          border: "1px solid rgba(148, 163, 184, 0.25)",
          padding: 24,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 id="create-scene-modal-title" style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
              {t("+ Create New Scene")}
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
              {t("Shareable link preview:")}<code style={{ color: "#38bdf8" }}>/s/{slugPreview}</code>
              {!isAdmin && ` · ${t("Free trial")} ${trialDays} ${t("days")}`}
            </p>
          </div>
          <button type="button" className="filter" onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>{t("Scene Name (required)")}</span>
          <input
            type="text"
            className="auth-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            placeholder={t("e.g. Sylvan Spring Garden")}
            style={{ padding: "10px 12px", borderRadius: 10 }}
            autoFocus
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>{t("Scene Description (optional)")}</span>
          <textarea
            className="auth-input"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Shown in the Discover lobby and world detail cards…"
            style={{ padding: "10px 12px", borderRadius: 10, resize: "vertical" }}
          />
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Scene Type")}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={kind === "sim" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => {
                  setKind("sim");
                  setOceanEnabled(true);
                  if (scenePreset.startsWith("skybox-")) setScenePreset("default");
                }}
              >
                {t("Ground Sim")}
              </button>
              <button
                type="button"
                className={kind === "skybox" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => {
                  setKind("skybox");
                  setOceanEnabled(false);
                  if (!scenePreset.startsWith("skybox-")) setScenePreset("skybox-golden");
                }}
              >
                {t("Skybox")}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Ocean Surround (required)")}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={oceanEnabled ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setOceanEnabled(true)}
              >
                {t("Enable Ocean")}
              </button>
              <button
                type="button"
                className={!oceanEnabled ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setOceanEnabled(false)}
              >
                {t("Disable Ocean")}
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>{t("Land Area (select one)")}</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: 6 }}>
            {SIZE_OPTIONS.map((size) => {
              const locked = size === 1024 && !isAdmin;
              const info = SIM_SIZE_QUOTA_TABLE[size];
              return (
                <button
                  key={size}
                  type="button"
                  disabled={locked}
                  className={sizeMeters === size ? "filter active" : "filter"}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    padding: "8px 6px",
                    borderRadius: 10,
                    opacity: locked ? 0.45 : 1,
                    cursor: locked ? "not-allowed" : "pointer",
                  }}
                  title={locked ? t("1024×1024㎡ only available to Admins") : `${t(info.hint)} · ${t("Default quota")} ${info.liQuota} LI`}
                  onClick={() => setSizeMeters(size)}
                >
                  <strong style={{ fontSize: 12 }}>{size}×{size}</strong>
                  <span style={{ fontSize: 10, color: "#94a3b8" }}>{info.liQuota} LI</span>
                </button>
              );
            })}
          </div>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>
            {t("Current tier:")} {t(SIM_SIZE_QUOTA_TABLE[sizeMeters].hint)} ({t("Default quota")} {SIM_SIZE_QUOTA_TABLE[sizeMeters].liQuota.toLocaleString()} LI)
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Initial Terrain")}</span>
            <select
              className="filter"
              value={terrainPreset}
              onChange={(e) => setTerrainPreset(e.target.value as TerrainPreset)}
              style={{ borderRadius: 10, padding: "9px 10px" }}
            >
              {TERRAIN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Showroom Template")}</span>
            <select
              className="filter"
              value={scenePreset}
              onChange={(e) => setScenePreset(e.target.value as CustomSimScenePreset)}
              style={{ borderRadius: 10, padding: "9px 10px" }}
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("After Creation")}</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={publishStatus === "draft" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setPublishStatus("draft")}
              >
                {t("Save as Draft")}
              </button>
              <button
                type="button"
                className={publishStatus === "published" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setPublishStatus("published")}
              >
                {t("Publish Now")}
              </button>
            </div>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Estate Group ID (optional)")}</span>
            <input
              type="text"
              className="auth-input"
              value={estateGroupId}
              onChange={(e) => setEstateGroupId(e.target.value)}
              placeholder="e.g. sylvan-estate"
              style={{ padding: "8px 10px", borderRadius: 10 }}
            />
          </label>
        </div>

        {publishStatus === "draft" && (
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Scheduled Publish Time (optional)")}</span>
            <input
              type="datetime-local"
              className="auth-input"
              value={scheduledPublishAt}
              onChange={(e) => setScheduledPublishAt(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 10 }}
            />
          </label>
        )}

        {isAdmin && ownerOptions.length > 0 && (
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>{t("Owner (Admin only)")}</span>
            <select
              className="filter"
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              style={{ borderRadius: 10, padding: "9px 10px" }}
            >
              {ownerOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {error && (
          <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 600 }}>{error}</div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
          <button type="button" className="filter" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="primary">
            {t("Create Scene & Generate Page")}
          </button>
        </div>
      </form>
    </div>
  );
}
