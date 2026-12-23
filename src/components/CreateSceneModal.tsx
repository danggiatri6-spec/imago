import { useEffect, useState } from "react";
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
  { value: "flat-sandbox", label: "平坦沙盒（适合自由布展）" },
  { value: "island", label: "海岛（适合海岸别墅/景观）" },
  { value: "coastal-bay", label: "海岸港湾" },
  { value: "alpine-valley", label: "山林高地" },
];

const PRESET_OPTIONS: Array<{ value: CustomSimScenePreset; label: string }> = [
  { value: "default", label: "标准展厅 / 景观模板" },
  { value: "ponlai", label: "Ponlai 蓬莱海岛（海蚀崖 / 竹林 / 浅海礁盘）" },
  { value: "tidewater", label: "Tidewater 热带渔村（沙滩 / 木栈桥 / 渔船 / 棕榈林）" },
  { value: "ultrawater", label: "Ultra-Water 4级联海洋" },
  { value: "skybox-golden", label: "日落云海天空盒" },
  { value: "skybox-aurora", label: "极光银河天空盒" },
  { value: "skybox-cloud", label: "晴空云庭天空盒" },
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
      setError("请输入场景名称");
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
        zIndex: "var(--z-modal)" as unknown as number,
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
              + 创建新场景
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#94a3b8" }}>
              独立短链预览：<code style={{ color: "#38bdf8" }}>/s/{slugPreview}</code>
              {!isAdmin && ` · 免费试用期 ${trialDays} 天`}
            </p>
          </div>
          <button type="button" className="filter" onClick={onClose} aria-label="关闭弹窗">
            ×
          </button>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>场景名称（必填）</span>
          <input
            type="text"
            className="auth-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            placeholder="例如：Sylvan Spring Garden"
            style={{ padding: "10px 12px", borderRadius: 10 }}
            autoFocus
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>场景简介（可选）</span>
          <textarea
            className="auth-input"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="展示在探索大厅与世界详情卡片中…"
            style={{ padding: "10px 12px", borderRadius: 10, resize: "vertical" }}
          />
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>场景类型</span>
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
                地面场景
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
                空中天空盒
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>是否需要海洋环绕（必填）</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={oceanEnabled ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setOceanEnabled(true)}
              >
                开启海洋
              </button>
              <button
                type="button"
                className={!oceanEnabled ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setOceanEnabled(false)}
              >
                关闭海洋
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>土地面积（必填单选）</span>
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
                  title={locked ? "1024×1024㎡ 仅限 Admin 创建" : `${info.hint} · 默认 ${info.liQuota} LI`}
                  onClick={() => setSizeMeters(size)}
                >
                  <strong style={{ fontSize: 12 }}>{size}×{size}</strong>
                  <span style={{ fontSize: 10, color: "#94a3b8" }}>{info.liQuota} LI</span>
                </button>
              );
            })}
          </div>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>
            当前档位：{SIM_SIZE_QUOTA_TABLE[sizeMeters].hint}（默认配额 {SIM_SIZE_QUOTA_TABLE[sizeMeters].liQuota.toLocaleString()} LI）
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>初始地形</span>
            <select
              className="filter"
              value={terrainPreset}
              onChange={(e) => setTerrainPreset(e.target.value as TerrainPreset)}
              style={{ borderRadius: 10, padding: "9px 10px" }}
            >
              {TERRAIN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>展厅模板</span>
            <select
              className="filter"
              value={scenePreset}
              onChange={(e) => setScenePreset(e.target.value as CustomSimScenePreset)}
              style={{ borderRadius: 10, padding: "9px 10px" }}
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>创建后状态</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={publishStatus === "draft" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setPublishStatus("draft")}
              >
                先存为草稿
              </button>
              <button
                type="button"
                className={publishStatus === "published" ? "filter active" : "filter"}
                style={{ flex: 1 }}
                onClick={() => setPublishStatus("published")}
              >
                立即发布
              </button>
            </div>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>庄园分组 ID（可选）</span>
            <input
              type="text"
              className="auth-input"
              value={estateGroupId}
              onChange={(e) => setEstateGroupId(e.target.value)}
              placeholder="例如：sylvan-estate"
              style={{ padding: "8px 10px", borderRadius: 10 }}
            />
          </label>
        </div>

        {publishStatus === "draft" && (
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>定时发布时间（可选）</span>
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
            <span style={{ fontWeight: 600 }}>归属人（仅 Admin 可选）</span>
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
            取消
          </button>
          <button type="submit" className="primary">
            确认创建并生成页面
          </button>
        </div>
      </form>
    </div>
  );
}
