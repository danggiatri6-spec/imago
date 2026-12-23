import { useEffect, useMemo, useRef, useState } from "react";
import { t, type AppLanguage } from "../../i18n";
import { FREE_VRM_AVATARS, type OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type { AvatarAccessoryId } from "../avatar/freeAvatarCatalogue";
import type { FavoriteBodyItem } from "../social/favoritesAndSearch";
import {
  deleteOutfitPreset,
  exportOutfitShareCode,
  importOutfitShareCode,
  isSafeOutfitPreviewUrl,
  loadSavedOutfits,
  makeOutfitPreviewDataUrl,
  saveOutfitPreset,
  toggleOutfitFavorite,
  updateOutfitPreset,
  type SavedOutfitPreset,
} from "../social/outfitPresetsStore";
import { loadOutfitPreviewWebp, pruneOutfitPreviews, saveOutfitPreviewWebp } from "../social/outfitPreviewDb";
import {
  buildTakeOffState,
  collectOutfitTags,
  loadCustomTags,
  matchesOutfitFilter,
  parseCustomTags,
  saveCustomTags,
  type OutfitFilterId,
} from "./outfitCardLayout";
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
  /** Tab state lives in the single frozen docked titlebar (one close button per panel). */
  tab: AvatarTab;
}

export type AvatarTab = "presets" | "outfits";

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

/** Free-form custom tag editor: add user-defined tags, click a tag to remove it. */
function CustomTagEditor({
  value,
  knownTags,
  onChange,
}: {
  value: string[];
  knownTags: readonly string[];
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const commit = () => {
    const parsed = parseCustomTags(draft);
    if (parsed.length > 0) onChange([...new Set([...value, ...parsed])].slice(0, 8));
    setDraft("");
  };
  return (
    <div className="ir-custom-tag-editor">
      <div className="ir-tag-input-row">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }}
          placeholder={t("Custom tags, comma separated")}
          aria-label={t("Custom tags")}
          maxLength={128}
        />
        <button type="button" className="ir-ghost-btn" onClick={commit}>{t("Add")}</button>
      </div>
      {value.map((tag) => (
        <button
          key={tag}
          type="button"
          className="ir-tag-pick active"
          onClick={() => onChange(value.filter((item) => item !== tag))}
          title={t("Remove tag")}
        >
          {tag}
        </button>
      ))}
      {knownTags.filter((tag) => !value.includes(tag)).slice(0, 8).map((tag) => (
        <button
          key={`known-${tag}`}
          type="button"
          className="ir-tag-pick"
          onClick={() => onChange([...value, tag].slice(0, 8))}
        >
          + {tag}
        </button>
      ))}
    </div>
  );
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
  tab,
}: AvatarOutfitsFloaterProps) {
  const [filter, setFilter] = useState<OutfitFilterId>("all");
  const [customTags, setCustomTags] = useState<string[]>(() => loadCustomTags());
  const [tagDraftOpen, setTagDraftOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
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
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetId = useRef<string | null>(null);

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
    const matched = outfits.filter((preset) => matchesOutfitFilter(preset, filter));
    return [...matched].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.savedAtMs - a.savedAtMs);
  }, [outfits, filter]);

  const filterTags = useMemo(() => collectOutfitTags(outfits, customTags), [outfits, customTags]);
  const knownTags = useMemo(() => collectOutfitTags(outfits, [...customTags, ...parseCustomTags(`${saveTags.join(",")} ${editTags.join(",")}`)]), [outfits, customTags, saveTags, editTags]);

  const persist = (next: SavedOutfitPreset[]) => {
    setOutfits(next);
    return next;
  };

  const addCustomTags = (raw: string, selectFirst = false) => {
    const parsed = parseCustomTags(raw);
    if (parsed.length === 0) return;
    const next = saveCustomTags([...customTags, ...parsed]);
    setCustomTags(next);
    if (selectFirst) setFilter(`tag:${parsed[0]}`);
  };

  const applyPreviewToPreset = (preset: SavedOutfitPreset, preview: string | null, message: string) => {
    if (!isSafeOutfitPreviewUrl(preview)) {
      setNotice(t("分享码无效或为空"));
      return;
    }
    persist(updateOutfitPreset(preset.id, { previewImageUrl: preview }));
    void saveOutfitPreviewWebp(preset.id, preview);
    setNotice(message);
  };

  const handleSnapshot = (preset: SavedOutfitPreset) => {
    const preview = onCaptureOutfitPreview();
    applyPreviewToPreset(preset, preview, t("Snapshot updated"));
  };

  const handlePreviewFile = (file: File | undefined) => {
    const targetId = uploadTargetId.current;
    uploadTargetId.current = null;
    const preset = outfits.find((item) => item.id === targetId);
    if (!file || !preset) return;
    if (!/^image\/(?:png|jpeg|webp)$/i.test(file.type) || file.size > 5 * 1024 * 1024) {
      setNotice(t("请上传 PNG / JPEG / WebP 图片（≤5MB）"));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0);
        const dataUrl = makeOutfitPreviewDataUrl(canvas, 180, 240);
        applyPreviewToPreset(preset, dataUrl, t("Preview image updated"));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setNotice(t("请上传 PNG / JPEG / WebP 图片（≤5MB）"));
    };
    image.src = url;
  };

  const handleTakeOff = () => {
    onApplyOutfitPreset(buildTakeOffState({ vrmUrl: activeVrmUrl }));
    setNotice(t("Taken off outfit"));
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
    if (saveTags.length > 0) addCustomTags(saveTags.join(","));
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
    // Preserve a manually uploaded preview; auto-capture only when the card has none.
    const hasPreview = Boolean(idbPreviews[preset.id] ?? preset.previewImageUrl);
    const preview = hasPreview ? null : onCaptureOutfitPreview();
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
              <CustomTagEditor value={saveTags} knownTags={knownTags} onChange={setSaveTags} />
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
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              className={filter === "all" ? "ir-filter-chip active" : "ir-filter-chip"}
              onClick={() => setFilter("all")}
            >
              {t("全部")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "favorite"}
              className={filter === "favorite" ? "ir-filter-chip active" : "ir-filter-chip"}
              onClick={() => setFilter("favorite")}
            >
              {t("收藏")}
            </button>
            {filterTags.map((tag) => (
              <button
                key={tag}
                type="button"
                role="tab"
                aria-selected={filter === `tag:${tag}`}
                className={filter === `tag:${tag}` ? "ir-filter-chip active" : "ir-filter-chip"}
                onClick={() => setFilter(`tag:${tag}`)}
              >
                {tag}
              </button>
            ))}
            <button
              type="button"
              className={tagDraftOpen ? "ir-filter-chip active" : "ir-filter-chip"}
              onClick={() => setTagDraftOpen((v) => !v)}
              title={t("Add custom tag")}
            >
              + {t("Custom tag")}
            </button>
          </div>
          {tagDraftOpen && (
            <div className="ir-tag-input-row">
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomTags(tagDraft, true);
                    setTagDraft("");
                    setTagDraftOpen(false);
                  }
                }}
                placeholder={t("Custom tags, comma separated")}
                aria-label={t("Add custom tag")}
                maxLength={128}
              />
              <button
                type="button"
                className="ir-ghost-btn"
                onClick={() => {
                  addCustomTags(tagDraft, true);
                  setTagDraft("");
                  setTagDraftOpen(false);
                }}
              >
                {t("Add")}
              </button>
              {customTags.length > 0 && (
                <button
                  type="button"
                  className="ir-ghost-btn"
                  onClick={() => {
                    setCustomTags(saveCustomTags([]));
                    setFilter("all");
                  }}
                >
                  {t("Clear custom tags")}
                </button>
              )}
            </div>
          )}

          {visibleOutfits.length === 0 ? (
            <div className="ir-empty">{t("No saved outfits yet. Click + Save Current to capture one.")}</div>
          ) : (
            <div className="ir-outfit-list">
              {visibleOutfits.map((preset) => {
                const preview = idbPreviews[preset.id] ?? preset.previewImageUrl;
                const isEditing = editingId === preset.id;
                return (
                  <div key={preset.id} className="ir-outfit-card">
                    <div className="ir-outfit-preview-wrap">
                      <button
                        type="button"
                        className="ir-outfit-thumb-btn"
                        onClick={() => {
                          uploadTargetId.current = preset.id;
                          imageInputRef.current?.click();
                        }}
                        title={t("Upload preview image")}
                        aria-label={t("Upload preview image")}
                      >
                        {preview
                          ? <img src={preview} alt={preset.name} className="ir-outfit-thumb" />
                          : <span className="ir-outfit-thumb-placeholder" aria-hidden="true">🖼</span>}
                        <span className="ir-outfit-thumb-hint">{t("Upload")}</span>
                      </button>
                      <button
                        type="button"
                        className="ir-outfit-snap-btn"
                        onClick={() => handleSnapshot(preset)}
                        title={t("Snapshot")}
                        aria-label={t("Snapshot")}
                      >
                        📷
                      </button>
                    </div>
                    <div className="ir-outfit-side">
                      <div className="ir-outfit-head">
                        <strong title={preset.name}>{preset.name}</strong>
                        <div className="ir-outfit-mini-actions">
                          <button
                            type="button"
                            className={preset.favorite ? "active" : ""}
                            onClick={() => persist(toggleOutfitFavorite(preset.id))}
                            title={t("Favorite / pin")}
                            aria-label={t("Favorite / pin")}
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
                            aria-label={t("Edit outfit")}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() => persist(deleteOutfitPreset(preset.id))}
                            title={t("Delete")}
                            aria-label={t("Delete")}
                          >
                            🗑
                          </button>
                        </div>
                      </div>
                      <div className="ir-outfit-tags">
                        {(preset.tags ?? []).length > 0
                          ? (preset.tags ?? []).map((tag) => <span key={tag} className="ir-outfit-tag">{tag}</span>)
                          : <span className="ir-outfit-tag muted">{t("Untagged")}</span>}
                      </div>
                      <div className="ir-outfit-main-actions">
                        <button type="button" className="ir-primary-btn" onClick={() => handleWear(preset)}>{t("Wear")}</button>
                        <button type="button" className="ir-ghost-btn" onClick={handleTakeOff}>{t("Take Off")}</button>
                        <button type="button" className="ir-ghost-btn" onClick={() => handleUpdate(preset)}>{t("Save")}</button>
                      </div>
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
                        <CustomTagEditor value={editTags} knownTags={knownTags} onChange={setEditTags} />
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

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          handlePreviewFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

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
