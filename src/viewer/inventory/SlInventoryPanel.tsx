import { useEffect, useMemo, useState } from "react";
import { OUTFIT_THEMES, type OutfitThemeId } from "../avatar/freeAvatarCatalogue";
import type {
  FavoriteBodyItem,
  FavoriteClothingItem,
  FavoriteItem,
  FavoriteObjectItem,
  FavoriteTextureItem,
} from "../social/favoritesAndSearch";

type MainTab = "inventory" | "recent" | "worn";
type FolderId = "body" | "clothing" | "objects" | "animations" | "textures" | "outfits" | "trash";
type SavedOutfit = { id: string; name: string; avatarUrl: string | null; theme: OutfitThemeId; baseOutfit: boolean; createdAt: number };

const RECENT_KEY = "imago_sl_inventory_recent_v1";
const OUTFITS_KEY = "imago_sl_inventory_outfits_v1";
const FOLDERS: Array<{ id: FolderId; label: string }> = [
  { id: "body", label: "Body Parts" },
  { id: "clothing", label: "Clothing" },
  { id: "objects", label: "Objects" },
  { id: "animations", label: "Animations" },
  { id: "textures", label: "Textures" },
  { id: "outfits", label: "Outfits" },
  { id: "trash", label: "Trash" },
];

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export interface SlInventoryPanelProps {
  open: boolean;
  onClose: () => void;
  items: FavoriteItem[];
  trashItems: FavoriteItem[];
  activeAvatarUrl: string | null;
  activeOutfitTheme: OutfitThemeId;
  baseOutfitEquipped: boolean;
  onWearBody: (item: FavoriteBodyItem) => void;
  onWearClothing: (item: FavoriteClothingItem) => void;
  onTrashItem: (item: FavoriteItem) => void;
  onRestoreTrash: (item: FavoriteItem) => void;
  onPurgeTrash: (id: string) => void;
  onApplyOutfit: (outfit: SavedOutfit) => void;
  onToggleBaseOutfit: () => void;
  onChangeOutfitTheme: (theme: OutfitThemeId) => void;
}

export function SlInventoryPanel({
  open, onClose, items, trashItems, activeAvatarUrl, activeOutfitTheme, baseOutfitEquipped,
  onWearBody, onWearClothing, onTrashItem, onRestoreTrash, onPurgeTrash, onApplyOutfit,
  onToggleBaseOutfit, onChangeOutfitTheme,
}: SlInventoryPanelProps) {
  const [tab, setTab] = useState<MainTab>("inventory");
  const [folder, setFolder] = useState<FolderId>("body");
  const [recentIds, setRecentIds] = useState<string[]>(() => readJson(RECENT_KEY, []));
  const [outfits, setOutfits] = useState<SavedOutfit[]>(() => readJson(OUTFITS_KEY, []));
  const [outfitName, setOutfitName] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const recordRecent = (id: string) => {
    setRecentIds((previous) => {
      const next = [id, ...previous.filter((value) => value !== id)].slice(0, 30);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const byFolder = useMemo(() => ({
    body: items.filter((item): item is FavoriteBodyItem => item.category === "body"),
    clothing: items.filter((item): item is FavoriteClothingItem => item.category === "clothing"),
    objects: items.filter((item): item is FavoriteObjectItem => item.category === "object"),
    textures: items.filter((item): item is FavoriteTextureItem => item.category === "texture"),
  }), [items]);

  const recentItems = recentIds.map((id) => items.find((item) => item.id === id)).filter((item): item is FavoriteItem => Boolean(item));
  const activeBody = byFolder.body.find((item) => item.vrmUrl === activeAvatarUrl);
  const saveOutfit = () => {
    const name = outfitName.trim();
    if (!name) return;
    const outfit: SavedOutfit = {
      id: `outfit-${Date.now().toString(36)}`,
      name,
      avatarUrl: activeAvatarUrl,
      theme: activeOutfitTheme,
      baseOutfit: baseOutfitEquipped,
      createdAt: Date.now(),
    };
    const next = [outfit, ...outfits].slice(0, 100);
    setOutfits(next);
    localStorage.setItem(OUTFITS_KEY, JSON.stringify(next));
    setOutfitName("");
  };
  const deleteOutfit = (id: string) => {
    const next = outfits.filter((item) => item.id !== id);
    setOutfits(next);
    localStorage.setItem(OUTFITS_KEY, JSON.stringify(next));
  };

  if (!open) return null;

  const renderItem = (item: FavoriteItem) => {
    const body = item.category === "body" ? item : null;
    const clothing = item.category === "clothing" ? item : null;
    const canWear = Boolean(body || clothing);
    return (
      <div key={item.id} className="avatar-panel-meta" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: "block", fontSize: 12 }}>{item.name}</strong>
          <span style={{ display: "block", fontSize: 10, opacity: 0.72 }}>{item.subtitle}</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {body && <button className="filter active" type="button" onClick={() => { recordRecent(item.id); onWearBody(body); }}>Wear</button>}
          {clothing && <button className="filter active" type="button" onClick={() => { recordRecent(item.id); onWearClothing(clothing); }}>Add</button>}
          {canWear && <button className="filter" type="button" onClick={() => onTrashItem(item)} title="Move to Trash">×</button>}
        </div>
      </div>
    );
  };

  return (
    <aside className="avatar-panel" aria-label="SL Inventory" style={{ zIndex: 90 }}>
      <div className="avatar-panel-header">
        <div>
          <strong>Inventory</strong>
          <div className="avatar-panel-label">SL Bento Inventory · local profile</div>
        </div>
        <button type="button" className="filter" onClick={onClose} aria-label="Close inventory">×</button>
      </div>
      <div style={{ display: "flex", gap: 5, marginBottom: 8 }}>
        {([{ id: "inventory", label: "My Inventory" }, { id: "recent", label: "Recent" }, { id: "worn", label: "Worn" }] as const).map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? "filter active" : "filter"} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>

      {tab === "inventory" && (
        <div style={{ display: "grid", gridTemplateColumns: "112px minmax(0,1fr)", gap: 8, minHeight: 250 }}>
          <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {FOLDERS.map((item) => {
              const count = item.id === "body" ? byFolder.body.length : item.id === "clothing" ? byFolder.clothing.length : item.id === "objects" ? byFolder.objects.length : item.id === "textures" ? byFolder.textures.length : item.id === "trash" ? trashItems.length : item.id === "outfits" ? outfits.length : 14;
              return <button key={item.id} type="button" className={folder === item.id ? "filter active" : "filter"} onClick={() => setFolder(item.id)} style={{ textAlign: "left" }}>{item.label} <small>({count})</small></button>;
            })}
          </nav>
          <section style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
            {folder === "body" && byFolder.body.map(renderItem)}
            {folder === "clothing" && (byFolder.clothing.length ? byFolder.clothing.map(renderItem) : <p className="avatar-panel-label">尚无 SL Bento 兼容衣物。可从库存导入绑定网格后再穿戴。</p>)}
            {folder === "objects" && byFolder.objects.map(renderItem)}
            {folder === "textures" && byFolder.textures.map(renderItem)}
            {folder === "animations" && <div className="avatar-panel-meta"><strong>SL BVH Library</strong><p className="avatar-panel-label">14 个内置 BVH 动画已随客户端提供。AO 槽位与播放规则正在接入。</p></div>}
            {folder === "outfits" && (
              <>
                <div style={{ display: "flex", gap: 4 }}>
                  <input value={outfitName} onChange={(event) => setOutfitName(event.target.value)} placeholder="Outfit 名称" aria-label="Outfit name" />
                  <button type="button" className="filter active" onClick={saveOutfit} disabled={!outfitName.trim()}>Save</button>
                </div>
                {outfits.map((outfit) => <div key={outfit.id} className="avatar-panel-meta" style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                  <div><strong>{outfit.name}</strong><div className="avatar-panel-label">{outfit.theme} · {outfit.baseOutfit ? "Base outfit" : "No base outfit"}</div></div>
                  <div style={{ display: "flex", gap: 4 }}><button type="button" className="filter active" onClick={() => onApplyOutfit(outfit)}>Wear</button><button type="button" className="filter" onClick={() => deleteOutfit(outfit.id)}>×</button></div>
                </div>)}
              </>
            )}
            {folder === "trash" && trashItems.map((item) => <div key={item.id} className="avatar-panel-meta" style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
              <strong>{item.name}</strong><div style={{ display: "flex", gap: 4 }}><button type="button" className="filter" onClick={() => onRestoreTrash(item)}>Restore</button><button type="button" className="filter" onClick={() => onPurgeTrash(item.id)}>Delete</button></div>
            </div>)}
            {folder === "trash" && trashItems.length === 0 && <p className="avatar-panel-label">Trash is empty.</p>}
          </section>
        </div>
      )}

      {tab === "recent" && <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>{recentItems.map(renderItem)}{recentItems.length === 0 && <p className="avatar-panel-label">最近使用的物品会显示在这里。</p>}</section>}

      {tab === "worn" && (
        <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="avatar-panel-meta"><strong>Body</strong><div className="avatar-panel-label">{activeBody?.name ?? activeAvatarUrl ?? "No SL Bento body selected"}</div></div>
          <div className="avatar-panel-meta"><strong>Outfit</strong><div className="avatar-panel-label">{activeOutfitTheme} · {baseOutfitEquipped ? "Base outfit worn" : "Base outfit removed"}</div><button type="button" className="filter" onClick={onToggleBaseOutfit}>{baseOutfitEquipped ? "Detach base outfit" : "Wear base outfit"}</button></div>
          <div className="avatar-panel-meta"><strong>Outfit themes</strong><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{OUTFIT_THEMES.map((theme) => <button key={theme.id} type="button" className={activeOutfitTheme === theme.id ? "filter active" : "filter"} onClick={() => onChangeOutfitTheme(theme.id)}>{theme.label}</button>)}</div></div>
        </section>
      )}
    </aside>
  );
}
