import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from "react";
import { t, type AppLanguage } from "../../i18n";
import type { FavoriteLandmarkItem } from "../social/favoritesAndSearch";
import {
  buildLandmarkOverviewSvg,
  buildLandmarkPreviewSvg,
  LANDMARK_TIER_LABELS,
} from "./landmarkPreview";
import {
  loadLandmarkPreview,
  prepareLandmarkPreviewImage,
  saveLandmarkPreview,
} from "./landmarkPreviewDb";

export interface LandmarkPreviewCardProps {
  landmark: FavoriteLandmarkItem;
  allLandmarks: readonly FavoriteLandmarkItem[];
  uiLanguage?: AppLanguage;
  onTeleport: (landmark: FavoriteLandmarkItem) => void;
  onCaptureSnapshot?: () => string | null;
}

/** Single landmark showcase: scenic preview, description, aerial overview, teleport button and click-to-teleport. */
export function LandmarkPreviewCard({
  landmark,
  allLandmarks,
  uiLanguage = "zh-CN",
  onTeleport,
  onCaptureSnapshot,
}: LandmarkPreviewCardProps) {
  const [customPreview, setCustomPreview] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultPreview = useMemo(() => buildLandmarkPreviewSvg(landmark), [landmark]);
  const overviewSvg = useMemo(
    () => buildLandmarkOverviewSvg(landmark, allLandmarks),
    [landmark, allLandmarks],
  );
  const tierLabel = uiLanguage === "en"
    ? LANDMARK_TIER_LABELS[landmark.spaceTier].en
    : LANDMARK_TIER_LABELS[landmark.spaceTier].zh;

  useEffect(() => {
    let cancelled = false;
    setPreviewError(null);
    setCustomPreview(null);
    void loadLandmarkPreview(landmark.id).then((saved) => {
      if (!cancelled) setCustomPreview(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [landmark.id]);

  const applyPreview = async (raw: File | string | null) => {
    setPreviewError(null);
    if (raw === null) {
      setCustomPreview(null);
      await saveLandmarkPreview(landmark.id, null);
      return;
    }
    const webp = await prepareLandmarkPreviewImage(raw);
    if (!webp) {
      setPreviewError(t("请上传 PNG / JPEG / WebP 图片（≤5MB）"));
      return;
    }
    setCustomPreview(webp);
    await saveLandmarkPreview(landmark.id, webp);
  };

  const onUploadChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (file) void applyPreview(file);
  };

  const stopAndRun = (e: MouseEvent, fn: () => void) => {
    e.stopPropagation();
    fn();
  };

  const onCardKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onTeleport(landmark);
    }
  };

  return (
    <div
      className="ir-landmark-card"
      role="button"
      tabIndex={0}
      aria-label={`${landmark.name} — ${t("点击快速传送")}`}
      title={t("点击卡片直接快速传送")}
      onClick={() => onTeleport(landmark)}
      onKeyDown={onCardKeyDown}
    >
      <div className="ir-landmark-preview-wrap">
        <img
          className="ir-landmark-preview"
          src={customPreview ?? defaultPreview}
          alt={`${landmark.name} ${t("预览图")}`}
        />
        <div className="ir-landmark-preview-actions">
          <button
            type="button"
            className="ir-landmark-icon-btn"
            title={t("点击上传地标预览图")}
            aria-label={t("点击上传地标预览图")}
            onClick={(e) => stopAndRun(e, () => fileInputRef.current?.click())}
          >
            🖼️
          </button>
          {onCaptureSnapshot && (
            <button
              type="button"
              className="ir-landmark-icon-btn"
              title={t("快照当前场景作为预览图")}
              aria-label={t("快照当前场景作为预览图")}
              onClick={(e) => stopAndRun(e, () => {
                const snap = onCaptureSnapshot();
                if (snap) void applyPreview(snap);
              })}
            >
              📷
            </button>
          )}
          {customPreview && (
            <button
              type="button"
              className="ir-landmark-icon-btn"
              title={t("恢复默认预览图")}
              aria-label={t("恢复默认预览图")}
              onClick={(e) => stopAndRun(e, () => void applyPreview(null))}
            >
              ↺
            </button>
          )}
        </div>
        <span className="ir-landmark-quick-hint">⚡ {t("点击快速传送")}</span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={onUploadChange}
        />
      </div>

      <div className="ir-landmark-info">
        <div className="ir-landmark-head">
          <strong>{landmark.name}</strong>
          <span className="ir-landmark-tier">{tierLabel}</span>
        </div>
        <p className="ir-landmark-desc">{landmark.subtitle}</p>
        <div className="ir-landmark-meta">
          <span>📍 ({landmark.x.toFixed(0)}, {landmark.z.toFixed(0)})</span>
          {landmark.terrainPreset && <span>🏔️ {landmark.terrainPreset}</span>}
        </div>
        {previewError && <div className="ir-landmark-error">{previewError}</div>}

        <button
          type="button"
          className="ir-landmark-overview-btn"
          title={t("点击俯瞰图快速传送")}
          onClick={(e) => stopAndRun(e, () => onTeleport(landmark))}
        >
          <img src={overviewSvg} alt={`${landmark.name} ${t("俯瞰图")}`} />
          <span>🗺️ {t("俯瞰图 · 点击直达")}</span>
        </button>

        <div className="ir-landmark-actions">
          <button
            type="button"
            className="ir-primary-btn ir-landmark-tp"
            onClick={(e) => stopAndRun(e, () => onTeleport(landmark))}
          >
            ⚡ {t("传送至此地标")}
          </button>
        </div>
      </div>
    </div>
  );
}
