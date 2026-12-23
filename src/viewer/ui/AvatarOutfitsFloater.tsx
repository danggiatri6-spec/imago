import { useEffect, useMemo, useRef, useState } from "react";
import { t, type AppLanguage } from "../../i18n";
import { FREE_VRM_AVATARS, type OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { AvatarAccessoryId } from "../avatar/freeAvatarCatalogue";
import type { FavoriteBodyItem } from "../social/favoritesAndSearch";
import {
  deleteOutfitPreset,
  exportOutfitShareCode,
  importOutfitShareCode,
  loadSavedOutfits,
  saveOutfitPreset,
  toggleOutfitFavorite,
  updateOutfitPreset,
  type SavedOutfitPreset,
} from "../social/outfitPresetsStore";
import { loadOutfitPreviewWebp, pruneOutfitPreviews, saveOutfitPreviewWebp } from "../social/outfitPreviewDb";
import type { SlActionId } from "./slMenuSchema";

export interface AvatarOutfitsFloaterProps {
  isSignedIn: boolean;
  uiLanguage: AppLanguage;
  activeVrmUrl: string | null;
  baseOutfitEquipped: boolean;
  outfitTheme: OutfitThemeId;
  accessories: AvatarAccessoryId[];
  makehumanIds: string[];
  favorites: readonly FavoriteBodyItem[];
  onApplyBody: (item: FavoriteBodyItem) => void;
  onApplyOutfitPreset: (preset: SavedOutfitPreset) => void;
  onToggleBaseOutfit: () => void;
  onChangeOutfitTheme: (theme: OutfitThemeId) => void;
  onToggleAccessory: (id: AvatarAccessoryId) => void;
  onCaptureOutfitPreview: () => string | null;
  onDispatchMenuAction: (actionId: SlActionId) => void;
  onClose: () => void;
}

type AvatarTab = "presets" | "outfits";
type OutfitFilter = "all" | "favorite" | "daily" | "scifi" | "classic";

interface EditSelection {
  body: boolean;
  baseOutfit: boolean;
  theme: boolean;
  accessories: boolean;
  makehuman: boolean;
}

const ALL_SELECTED: EditSelection = {
  body: true, baseOutfit: true, theme: true, accessories: true, makehuman: true,
};

const TAG_LABELS: Record<Exclude<OutfitFilter, "all" | "favorite">, { zh: string; en: string; tag: string }> = {
  daily: { zh: "日常", en: "Daily", tag: "日常" },
  scifi: { zh: "科幻", en: "Sci-Fi", tag: "科幻" },
  classic: { zh: "古风", en: "Classic", tag: "古风" },
};

const FILTERS: readonly OutfitFilter[] = ["all", "favorite", "daily", "scifi", "classic"];

function filterLabel(filter: OutfitFilter, uiLanguage: AppLanguage): string {
  if (filter === "all") return t("全部");
  if (filter === "favorite") return t("收藏");
  const entry = TAG_LABELS[filter];
  return uiLanguage === "en" ? entry.en : entry.zh;
}

function matchesFilter(preset: SavedOutfitPreset, filter: OutfitFilter): boolean {
  if (filter === "all") return true;
  if (filter === "favorite") return Boolean(preset.favorite);
  return (preset.tags ?? []).includes(TAG_LABELS[filter].tag);
}

function presetBodyItem(vrmUrl: string | null, name: string, labelZh: string): FavoriteBodyItem | null {
  if (!vrmUrl) return null;
  return {
    id: `ir-preset-${vrmUrl}`,
    category: "body",
    name,
    subtitle: labelZh,
    vrmUrl,
  };
}

/**
 * Avatar & Outfits: one container for base body/initial-look Presets and
 * saved My Outfits cards. Thumbnails are WebP in IndexedDB; the JSON reference
 * list stays in localStorage and can be exported/imported as a share code.
 */
export function AvatarOutfitsFloater({
  isSignedIn,
  uiLanguage,
  activeVrmUrl,
  baseOutfitEquipped,
  outfitTheme,
  accessories,
  makehumanIds,
  favorites,
  onApplyBody,
  onApplyOutfitPreset,
  onToggleBaseOutfit,
  onChangeOutfitTheme,
  onToggleAccessory,
  onCaptureOutfitPreview,
  onDispatchMenuAction,
  onClose,
}: AvatarOutfitsFloaterProps) {
  const [tab, setTab] = useState<AvatarTab>("presets");
  const [filter, setFilter] = useState<OutfitFilter>("all");
  const [outfits, setOutfits] = useState<SavedOutfitPreset[]>(() => loadSavedOutfits());
  const [idbPreviews, setIdbPreviews] = useState<Record<string, string>>({});
  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveTags, setSaveTags] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editSelection, setEditSelection] = useState<EditSelection>(ALL_SELECTED);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareDraft, setShareDraft] = useState("");
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        outfits.map(async (preset) => [preset.id, await loadOutfitPreviewWebp(preset.id)] as const),
      );
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const [id, url] of entries) if (url) map[id] = url;
      setIdbPreviews(map);
    })();
    return () => { cancelled = true; };
  }, [outfits.map((p) => p.id).join("|")]);

  useEffect(() => {
    void pruneOutfitPreviews(outfits.map((p) => p.id));
  }, [outfits.map((p) => p.id).join("|")]);

  const currentRefs = useMemo(() => ({
    vrmUrl: activeVrmUrl,
    baseOutfitEquipped,
    outfitTheme,
    accessories,
    makehumanIds,
  }), [activeVrmUrl, baseOutfitEquipped, outfitTheme, accessories, makehumanIds]);

  const visibleOutfits = useMemo(() => {
    const matched = outfits.filter((preset) => matchesFilter(preset, filter));
    return [...matched].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.savedAtMs - a.savedAtMs);
  }, [outfits, filter]);

  const persist = (next: SavedOutfitPreset[]) => {
    setOutfits(next);
    return next;
  };

  const handleSaveCurrent = () => {
    if (!isSignedIn) {
      setNotice(t("请先登录账号，然后再保存穿搭。"));
      return;
    }
    const preview = onCaptureOutfitPreview();
    const saved = saveOutfitPreset({
      name: saveName.trim() || t("Untitled Outfit"),
      vrmUrl: currentRefs.vrmUrl,
      baseOutfitEquipped: currentRefs.baseOutfitEquipped,
      outfitTheme: currentRefs.outfitTheme,
      accessories: currentRefs.accessories,
      makehumanIds: currentRefs.makehumanIds,
      bodyAssetId: currentRefs.vrmUrl,
      itemAssetIds: [
        ...(currentRefs.baseOutfitEquipped ? ["base-outfit"] : []),
        ...currentRefs.accessories,
        ...currentRefs.makehumanIds,
      ],
      tags: saveTags,
      favorite: false,
      previewImageUrl: preview,
    });
    const created = saved[0];
    if (created && preview) void saveOutfitPreviewWebp(created.id, preview);
    persist(saved);
    setSaveFormOpen(false);
    setSaveName("");
    setSaveTags([]);
    setNotice(t("已保存当前穿搭并抓拍预览图"));
  };

  const handleWear = (preset: SavedOutfitPreset, selection: EditSelection = ALL_SELECTED) => {
    if (selection.body && preset.vrmUrl) {
      const body = presetBodyItem(preset.vrmUrl, preset.name, preset.name)
        ?? favorites.find((fav) => fav.vrmUrl === preset.vrmUrl);
      if (body) onApplyBody(body);
    }
    if (selection.baseOutfit && preset.baseOutfitEquipped !== baseOutfitEquipped) {
      onToggleBaseOutfit();
    }
    if (selection.theme) onChangeOutfitTheme(preset.outfitTheme);
    if (selection.accessories) {
      const current = new Set(accessories);
      const target = new Set(preset.accessories);
      for (const id of current) if (!target.has(id)) onToggleAccessory(id);
      for (const id of target) if (!current.has(id)) onToggleAccessory(id);
    }
    if (selection.makehuman) {
      const clean = { ...preset, makehumanIds: preset.makehumanIds };
      onApplyOutfitPreset(clean);
    }
    setEditingId(null);
    setNotice(`${t("已穿戴")}「${preset.name}」`);
  };

  const handleUpdate = (preset: SavedOutfitPreset) => {
    const preview = onCaptureOutfitPreview();
    const next = updateOutfitPreset(preset.id, {
      vrmUrl: currentRefs.vrmUrl,
      baseOutfitEquipped: currentRefs.baseOutfitEquipped,
      outfitTheme: currentRefs.outfitTheme,
      accessories: currentRefs.accessories,
      makehumanIds: currentRefs.makehumanIds,
      bodyAssetId: currentRefs.vrmUrl,
      itemAssetIds: [
        ...(currentRefs.baseOutfitEquipped ? ["base-outfit"] : []),
        ...currentRefs.accessories,
        ...currentRefs.makehumanIds,
      ],
      savedAtMs: Date.now(),
      ...(preview ? { previewImageUrl: preview } : {}),
    });
    if (preview) void saveOutfitPreviewWebp(preset.id, preview);
    persist(next);
    setNotice(`${t("已覆盖更新")}「${preset.name}」`);
  };

  const handleImport = (raw: string) => {
    const incoming = importOutfitShareCode(raw);
    if (incoming.length === 0) {
      setNotice(t("分享码无效或为空"));
      return;
    }
    let next = outfits;
    for (const item of incoming) {
      next = saveOutfitPreset({ ...item, id: undefined });
    }
    persist(next);
    setShareOpen(false);
    setShareDraft("");
    setNotice(`${t("已导入")} ${incoming.length} ${t("套穿搭")}`);
  };

  const presetCards = FREE_VRM_AVATARS.flatMap((base) => [
    {
      id: `${base.id}-initial`,
      name: uiLanguage === "en" ? `${base.name} · Styled` : `${base.labelZh} · 初始穿搭`,
      body: base,
      baseOutfitEquipped: true,
    },
    {
      id: `${base.id}-minimal`,
      name: uiLanguage === "en" ? `${base.name} · Minimal` : `${base.labelZh} · 极简素体`,
      body: base,
      baseOutfitEquipped: false,
    },
  ]);

  return (
    <div className="ir-panel-body ir-avatar-outfits">
      <div className="ir-tab-row" role="tablist" aria-label={t("Avatar & Outfits")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "presets"}
          className={tab === "presets" ? "ir-tab active" : "ir-tab"}
          onClick={() => setTab("presets")}
        >
          {t("Presets")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "outfits"}
          className={tab === "outfits" ? "ir-tab active" : "ir-tab"}
          onClick={() => setTab("outfits")}
        >
          {t("My Outfits")}
        </button>
        <button type="button" className="ir-panel-x" onClick={onClose} aria-label={t("Close")}>✕</button>
      </div>

      {notice && (
        <div className="ir-notice" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t("Dismiss")}>✕</button>
        </div>
      )}

      {tab === "presets" ? (
        <div className="ir-preset-grid">
          {presetCards.map((card) => {
            const active = activeVrmUrl === card.body.url && baseOutfitEquipped === card.baseOutfitEquipped;
            return (
              <button
                key={card.id}
                type="button"
                className={active ? "ir-preset-card active" : "ir-preset-card"}
                aria-pressed={active}
                onClick={() => {
                  const item = presetBodyItem(card.body.url, card.body.name, card.body.labelZh);
                  if (item) onApplyBody(item);
                  if (card.baseOutfitEquipped !== baseOutfitEquipped) onToggleBaseOutfit();
                  setNotice(`${t("已切换预设")}「${card.name}」`);
                }}
              >
                <span className="ir-preset-thumb" aria-hidden="true">
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="7" r="3" />
                    <path d="M6.5 20c.5-3.3 2.7-5.2 5.5-5.2s5 1.9 5.5 5.2" />
                  </svg>
                </span>
                <span className="ir-preset-name">{card.name}</span>
                <span className="ir-preset-sub">{card.body.vrmVersion} · {card.body.url}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="ir-outfit-toolbar">
            <button type="button" className="ir-primary-btn" onClick={() => setSaveFormOpen((v) => !v)}>
              + {t("Save Current")}
            </button>
            <button type="button" className="ir-ghost-btn" onClick={() => setShareOpen((v) => !v)}>
              {t("Share Code")}
            </button>
          </div>

          {saveFormOpen && (
            <div className="ir-inline-form">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder={t("Outfit name")}
                aria-label={t("Outfit name")}
                maxLength={64}
                onKeyDown={(e) => { if (e.key === "Enter") handleSaveCurrent(); }}
              />
              <div className="ir-tag-picks" role="group" aria-label={t("Outfit tags")}>
                {(["daily", "scifi", "classic"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={saveTags.includes(TAG_LABELS[key].tag) ? "ir-tag-pick active" : "ir-tag-pick"}
                    onClick={() =>
                      setSaveTags((cur) =>
                        cur.includes(TAG_LABELS[key].tag)
                          ? cur.filter((tag) => tag !== TAG_LABELS[key].tag)
                          : [...cur, TAG_LABELS[key].tag],
                      )
                    }
                  >
                    {uiLanguage === "en" ? TAG_LABELS[key].en : TAG_LABELS[key].zh}
                  </button>
                ))}
              </div>
              <div className="ir-inline-form-actions">
                <button type="button" className="ir-primary-btn" onClick={handleSaveCurrent}>{t("Save")}</button>
                <button type="button" className="ir-ghost-btn" onClick={() => setSaveFormOpen(false)}>{t("Cancel")}</button>
              </div>
            </div>
          )}

          {shareOpen && (
            <div className="ir-inline-form">
              <textarea
                value={shareDraft}
                onChange={(e) => setShareDraft(e.target.value)}
                placeholder={t("Paste outfit share code (JSON)")}
                aria-label={t("Outfit share code")}
                rows={3}
              />
              <div className="ir-inline-form-actions">
                <button type="button" className="ir-primary-btn" onClick={() => handleImport(shareDraft)}>{t("Import")}</button>
                <button
                  type="button"
                  className="ir-ghost-btn"
                  onClick={() => {
                    const code = exportOutfitShareCode(outfits);
                    setShareDraft(code);
                    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(code).catch(() => {});
                  }}
                >
                  {t("Export")}
                </button>
                <button
                  type="button"
                  className="ir-ghost-btn"
                  onClick={() => importInputRef.current?.click()}
                >
                  {t("Import File")}
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    void file.text().then(handleImport);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>
          )}

          <div className="ir-filter-bar" role="tablist" aria-label={t("Outfit filters")}>
            {FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={filter === item}
                className={filter === item ? "ir-filter-chip active" : "ir-filter-chip"}
                onClick={() => setFilter(item)}
              >
                {filterLabel(item, uiLanguage)}
              </button>
            ))}
          </div>

          {visibleOutfits.length === 0 ? (
            <div className="ir-empty">{t("No saved outfits yet. Click + Save Current to capture one.")}</div>
          ) : (
            <div className="ir-outfit-grid">
              {visibleOutfits.map((preset) => {
                const preview = idbPreviews[preset.id] ?? preset.previewImageUrl;
                const isEditing = editingId === preset.id;
                return (
                  <div key={preset.id} className="ir-outfit-card">
                    <button
                      type="button"
                      className="ir-outfit-thumb-btn"
                      onClick={() => handleWear(preset)}
                      title={t("Wear")}
                    >
                      {preview
                        ? <img src={preview} alt={preset.name} className="ir-outfit-thumb" />
                        : <span className="ir-outfit-thumb-placeholder" aria-hidden="true">{preset.name.slice(0, 1).toUpperCase()}</span>}
                    </button>
                    <div className="ir-outfit-meta">
                      <strong title={preset.name}>{preset.name}</strong>
                      <span>{(preset.tags ?? []).join(" · ") || t("Untagged")}</span>
                    </div>
                    <div className="ir-outfit-actions">
                      <button type="button" onClick={() => handleWear(preset)} title={t("Wear")}>{t("Wear")}</button>
                      <button type="button" onClick={() => handleUpdate(preset)} title={t("Update")}>{t("Update")}</button>
                      <button
                        type="button"
                        className={preset.favorite ? "active" : ""}
                        onClick={() => persist(toggleOutfitFavorite(preset.id))}
                        title={t("Favorite / pin")}
                      >
                        ★
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(isEditing ? null : preset.id);
                          setEditName(preset.name);
                          setEditTags(preset.tags ?? []);
                          setEditSelection(ALL_SELECTED);
                        }}
                        title={t("Edit outfit")}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => persist(deleteOutfitPreset(preset.id))}
                        title={t("Delete")}
                      >
                        ✕
                      </button>
                    </div>

                    {isEditing && (
                      <div className="ir-outfit-editor">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label={t("Rename outfit")}
                          maxLength={64}
                        />
                        <div className="ir-tag-picks">
                          {(["daily", "scifi", "classic"] as const).map((key) => (
                            <button
                              key={key}
                              type="button"
                              className={editTags.includes(TAG_LABELS[key].tag) ? "ir-tag-pick active" : "ir-tag-pick"}
                              onClick={() =>
                                setEditTags((cur) =>
                                  cur.includes(TAG_LABELS[key].tag)
                                    ? cur.filter((tag) => tag !== TAG_LABELS[key].tag)
                                    : [...cur, TAG_LABELS[key].tag],
                                )
                              }
                            >
                              {uiLanguage === "en" ? TAG_LABELS[key].en : TAG_LABELS[key].zh}
                            </button>
                          ))}
                        </div>
                        <div className="ir-edit-checks" role="group" aria-label={t("Items to apply")}>
                          {(
                            [
                              ["body", t("Body")],
                              ["baseOutfit", t("Base outfit")],
                              ["theme", t("Theme")],
                              ["accessories", t("Accessories")],
                              ["makehuman", t("Clothing pieces")],
                            ] as const
                          ).map(([key, label]) => (
                            <label key={key}>
                              <input
                                type="checkbox"
                                checked={editSelection[key]}
                                onChange={(e) => setEditSelection((cur) => ({ ...cur, [key]: e.target.checked }))}
                              />
                              <span>{label}</span>
                            </label>
                          ))}
                        </div>
                        <div className="ir-inline-form-actions">
                          <button
                            type="button"
                            className="ir-primary-btn"
                            onClick={() => {
                              persist(updateOutfitPreset(preset.id, { name: editName, tags: editTags }));
                              handleWear(preset, editSelection);
                            }}
                          >
                            {t("Apply Changes")}
                          </button>
                          <button type="button" className="ir-ghost-btn" onClick={() => setEditingId(null)}>
                            {t("Cancel")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="ir-panel-footer">
        <button
          type="button"
          className={customizeOpen ? "ir-primary-btn active" : "ir-primary-btn"}
          onClick={() => setCustomizeOpen((v) => !v)}
          aria-expanded={customizeOpen}
        >
          {t("Customize")}
        </button>
        {customizeOpen && (
          <div className="ir-customize-drawer">
            <button type="button" onClick={() => onDispatchMenuAction("me.appearance.shape")}>{t("Body Shape")}</button>
            <button type="button" onClick={() => onDispatchMenuAction("me.appearance.skin")}>{t("Skin & Double UV")}</button>
            <button type="button" onClick={() => onDispatchMenuAction("me.appearance.poseStand")}>{t("Pose Stand")}</button>
            <button type="button" onClick={() => onDispatchMenuAction("me.appearance.outfit")}>{t("Avatar Studio")}</button>
          </div>
        )}
      </div>
    </div>
  );
}
