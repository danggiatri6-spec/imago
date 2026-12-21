import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "../../i18n";
import { OPEN_APPEARANCE_FLOATER_EVENT, SlShapeEditorPanel, SlSkinEditorPanel } from "../avatar/SlShapeAndSkinEditor";
import {
  createInventoryFolder,
  downloadUnifiedInventoryAsset,
  listInventoryFolders,
  listUnifiedInventory,
  moveUnifiedInventoryItem,
  type InventoryFolderRecord,
  type UnifiedInventoryRecord,
} from "../../services/inventoryCloudApi";

function folderPath(folder: InventoryFolderRecord, folders: InventoryFolderRecord[]): string {
  const parent = folders.find((candidate) => candidate.id === folder.parentId);
  return parent ? folderPath(parent, folders) + " / " + folder.name : folder.name;
}

export interface UnifiedInventoryTreePanelProps {
  onRezDecor?: (item: UnifiedInventoryRecord) => void;
}

export function UnifiedInventoryTreePanel({ onRezDecor }: UnifiedInventoryTreePanelProps = {}) {
  const [folders, setFolders] = useState<InventoryFolderRecord[]>([]);
  const [items, setItems] = useState<UnifiedInventoryRecord[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [movingId, setMovingId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [moveTarget, setMoveTarget] = useState("");
  const [error, setError] = useState("");
  const [appearanceModal, setAppearanceModal] = useState<"shape" | "skin" | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextFolders, nextItems] = await Promise.all([listInventoryFolders(), listUnifiedInventory()]);
      setFolders(nextFolders);
      setItems(nextItems);
      setSelectedFolder((current) => current && nextFolders.some((folder) => folder.id === current) ? current : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法读取云端库存。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!appearanceModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAppearanceModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appearanceModal]);

  const selected = folders.find((folder) => folder.id === selectedFolder) ?? null;
  const visibleFolders = useMemo(
    () => folders.filter((folder) => (folder.parentId || "") === (selected?.id || "")),
    [folders, selected],
  );
  const visibleItems = useMemo(() => items.filter((item) => {
    if (selectedFolder && item.folderId !== selectedFolder) return false;
    if (!selectedFolder && item.folderId) return false;
    const normalized = query.trim().toLocaleLowerCase();
    return !normalized || item.name.toLocaleLowerCase().includes(normalized) || item.assetType.includes(normalized);
  }), [items, query, selectedFolder]);

  const addFolder = async () => {
    const name = newFolderName.trim();
    if (!name || busy) return;
    setBusy(true);
    setError("");
    try {
      const folder = await createInventoryFolder(name, selectedFolder ?? undefined);
      setNewFolderName("");
      await refresh();
      setSelectedFolder(folder.parentId || null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "创建文件夹失败。");
    } finally {
      setBusy(false);
    }
  };

  const moveItem = async (item: UnifiedInventoryRecord, folderId: string) => {
    if (!folderId || movingId) return;
    setMovingId(item.id);
    setError("");
    try {
      await moveUnifiedInventoryItem(item.assetType, item.id, folderId);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "移动库存项目失败。");
    } finally {
      setMovingId("");
    }
  };

  const downloadItem = async (item: UnifiedInventoryRecord) => {
    if (downloadingId) return;
    setDownloadingId(item.id);
    setError("");
    try {
      const blob = await downloadUnifiedInventoryAsset(item);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = item.fileName || item.name + (item.assetType === "skin" ? ".imskin" : item.format ? "." + item.format : "");
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "下载云端资产失败。");
    } finally {
      setDownloadingId("");
    }
  };

  const restoreItem = async (item: UnifiedInventoryRecord) => {
    const key = item.assetType === "inrealm-decor" ? "inrealm-decor"
      : item.assetType === "shape" ? "shapes"
      : item.assetType === "skin" ? "skins"
      : item.assetType === "object-script" ? "scripts" : "notecards";
    const target = folders.find((folder) => folder.folderKey === key);
    if (target) await moveItem(item, target.id);
  };

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.folderId ?? "", (counts.get(item.folderId ?? "") ?? 0) + 1);
    return counts;
  }, [items]);

  return (
    <section aria-label={t("Inventory")} style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 280 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="filter" onClick={() => setSelectedFolder(null)}>{t("Inventory")}</button>
        {selected && <span className="muted" style={{ fontSize: 11 }}> / {folderPath(selected, folders)}</span>}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="filter"
          style={{ fontSize: 11 }}
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_APPEARANCE_FLOATER_EVENT, { detail: { mode: "shape" } }))}
        >
          Edit Shape
        </button>
        <button
          type="button"
          className="filter"
          style={{ fontSize: 11 }}
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_APPEARANCE_FLOATER_EVENT, { detail: { mode: "skin" } }))}
        >
          Edit Skin
        </button>
        <button type="button" className="filter" onClick={() => void refresh()} disabled={loading}>{t("Refresh")}</button>
      </div>
      <input className="auth-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索名称或资产类型…" aria-label="搜索库存" />
      <div style={{ display: "flex", gap: 6 }}>
        <input className="auth-input" value={newFolderName} onChange={(event) => setNewFolderName(event.target.value)} placeholder={selected ? "在「" + selected.name + "」中新建文件夹" : "新建文件夹"} maxLength={80} aria-label="新文件夹名称" />
        <button type="button" className="filter" disabled={!newFolderName.trim() || busy} onClick={() => void addFolder()}>新建</button>
      </div>
      {error && <p role="alert" style={{ color: "#fca5a5", fontSize: 12 }}>{error}</p>}
      {loading ? <p className="muted" style={{ fontSize: 12 }}>正在同步云端库存…</p> : (
        <>
          {visibleFolders.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(145px,1fr))", gap: 6 }}>
              {visibleFolders.map((folder) => (
                <button key={folder.id} type="button" className="filter" onClick={() => { setSelectedFolder(folder.id); setQuery(""); }} style={{ textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8, padding: "8px" }}>
                  <span>📁 {folder.name}</span><span className="muted">{folderCounts.get(folder.id) ?? 0}</span>
                </button>
              ))}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {visibleItems.map((item) => {
              const canRezDecor = !item.isTrashed && item.assetType === "inrealm-decor" && Boolean(item.assetUrl);
              return (
              <article
                key={item.assetType + ":" + item.id}
                className="avatar-panel-meta"
                draggable={canRezDecor}
                title={canRezDecor ? "拖拽到 3D 场景中直接放置" : undefined}
                onDragStart={(event) => {
                  if (!canRezDecor) return;
                  const payload = JSON.stringify({
                    id: item.id,
                    name: item.name,
                    assetUrl: item.assetUrl,
                    fileName: item.fileName || `${item.name}.glb`,
                  });
                  event.dataTransfer.setData("application/x-inrealm-unified-decor", payload);
                  event.dataTransfer.setData("text/plain", `inrealm-decor:${payload}`);
                  event.dataTransfer.effectAllowed = "copy";
                }}
                style={{ display: "flex", alignItems: "center", gap: 8, cursor: canRezDecor ? "grab" : undefined }}
              >
                <span aria-hidden="true">{item.isTrashed ? "🗑️" : item.assetType === "inrealm-decor" ? "🪄" : item.assetType === "shape" ? "🧍" : item.assetType === "skin" ? "🎨" : item.assetType === "object-script" ? "📜" : "📝"}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ display: "block", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</strong>
                  <span className="muted" style={{ fontSize: 10 }}>{item.assetType}{item.format ? " · " + item.format.toUpperCase() : ""}{item.size ? " · " + (item.size / 1024 / 1024).toFixed(1) + " MB" : ""} · {item.isTrashed ? "回收站" : item.allowCopy ? "可复制" : "不可复制"}</span>
                </span>
                {canRezDecor && onRezDecor && (
                  <button type="button" className="primary" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => onRezDecor(item)}>
                    摆放
                  </button>
                )}
                {(item.assetType === "shape" || item.assetType === "skin") && (
                  <button type="button" className="filter" disabled={downloadingId === item.id} onClick={() => void downloadItem(item)}>
                    {downloadingId === item.id ? "下载中…" : "下载"}
                  </button>
                )}
                {item.assetUrl && <a href={item.assetUrl} target="_blank" rel="noreferrer" className="filter">查看资产</a>}
                {item.isTrashed ? (
                  <button type="button" className="filter" disabled={movingId === item.id} onClick={() => void restoreItem(item)}>恢复</button>
                ) : (
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <select aria-label={"移动 " + item.name + " 到文件夹"} value={moveTarget} onChange={(event) => setMoveTarget(event.target.value)} style={{ maxWidth: 110, fontSize: 10 }}>
                      <option value="">移动到…</option>
                      {folders.map((folder) => <option key={folder.id} value={folder.id}>{folderPath(folder, folders)}</option>)}
                    </select>
                    <button type="button" className="filter" disabled={!moveTarget || movingId === item.id} onClick={() => void moveItem(item, moveTarget)}>{movingId === item.id ? "…" : "移动"}</button>
                  </div>
                )}
              </article>
              );
            })}
            {visibleItems.length === 0 && visibleFolders.length === 0 && <p className="muted" style={{ fontSize: 12 }}>{query ? "没有匹配的库存项目。" : "此文件夹为空。"}</p>}
          </div>
        </>
      )}
      <p className="muted" style={{ fontSize: 10, marginTop: 4 }}>云端统一库存：脚本、记事卡、Shape、Skin 与 InRealm 0-LI 装饰。系统文件夹按需初始化；资产仍保留原始权限记录。</p>

      {appearanceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={appearanceModal === "shape" ? "Editing Shape" : "Editing Skin"}
          onClick={() => setAppearanceModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1450,
            background: "rgba(9, 10, 20, 0.52)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ width: "100%", maxWidth: 420, maxHeight: "90vh", overflowY: "auto", position: "relative" }}
          >
            <button
              type="button"
              onClick={() => setAppearanceModal(null)}
              aria-label="关闭编辑窗口"
              style={{
                position: "absolute",
                top: 8,
                right: 8,
                zIndex: 10,
                width: 26,
                height: 26,
                borderRadius: 999,
                border: "1px solid rgba(148,163,184,0.35)",
                background: "#1e293b",
                color: "#f8fafc",
                cursor: "pointer",
                fontSize: 14,
                lineHeight: 1,
              }}
            >
              ×
            </button>
            {appearanceModal === "shape" ? <SlShapeEditorPanel /> : <SlSkinEditorPanel />}
          </div>
        </div>
      )}
    </section>
  );
}
