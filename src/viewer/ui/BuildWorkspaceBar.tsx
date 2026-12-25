import React, { useRef } from "react";
import {
  CORE_QUICK_PRIMS,
  CREATOR_WORKSPACE_TABS,
  getWorkspaceTabAccess,
  type CreatorWorkspacePermissions,
  type CreatorWorkspaceTab,
  type QuickPrimSpec,
} from "./creatorWorkspaceState";

export interface BuildWorkspaceBarProps {
  open: boolean;
  activeTab: CreatorWorkspaceTab | null;
  permissions: CreatorWorkspacePermissions;
  roleLabel: string;
  selectedObjectName: string | null;
  multiSelectedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  lastUndoLabel: string | null;
  lastRedoLabel: string | null;
  dirtyCount: number;
  lastSavedAt: number | null;
  inRealmControlOpen: boolean;
  onSelectTab: (tab: CreatorWorkspaceTab) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveWorkspace: () => void;
  onToggleInRealmControl: () => void;
  onCloseWorkspace: () => void;
  // Import / Export actions
  onImportGlb: () => void;
  onImportSlXml: () => void;
  onImportRawHeightmap: (file: File) => void;
  onExportHeightmapPng: () => void;
  onExportRawHeightmap: () => void;
  onExportOpenSimHeightmap: () => void;
  onSaveToInRealm?: () => void | Promise<void>;
  primPlaceShape?: QuickPrimSpec["shape"] | null;
  primGridSnap?: boolean;
  onSelectPrimPlaceShape?: (shape: QuickPrimSpec["shape"] | null) => void;
  onTogglePrimGridSnap?: () => void;
}

function formatSavedTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export const BuildWorkspaceBar: React.FC<BuildWorkspaceBarProps> = ({
  open,
  activeTab,
  permissions,
  roleLabel,
  selectedObjectName,
  multiSelectedCount,
  canUndo,
  canRedo,
  lastUndoLabel,
  lastRedoLabel,
  dirtyCount,
  lastSavedAt,
  inRealmControlOpen,
  onSelectTab,
  onUndo,
  onRedo,
  onSaveWorkspace,
  onToggleInRealmControl,
  onCloseWorkspace,
  onImportGlb,
  onImportSlXml,
  onImportRawHeightmap,
  onExportHeightmapPng,
  onExportRawHeightmap,
  onExportOpenSimHeightmap,
  onSaveToInRealm,
  primPlaceShape = null,
  primGridSnap = true,
  onSelectPrimPlaceShape,
  onTogglePrimGridSnap,
}) => {
  const rawInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const selectionSummary =
    multiSelectedCount > 1
      ? `已选 ${multiSelectedCount} 个物体`
      : selectedObjectName
        ? `选中: ${selectedObjectName}`
        : "未选中物体";

  return (
    <div
      role="region"
      aria-label="PC 统一创作工作区"
      data-imago-window="build-workspace"
      style={{
        position: "fixed",
        top: 86,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: "var(--z-floater)" as unknown as number,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        pointerEvents: "none",
        maxWidth: "calc(100vw - 32px)",
      }}
    >
      {/* Main Unified Workspace Bar */}
      <div
        data-imago-window-header
        title="拖动标题栏可移动工作区窗口"
        style={{
          pointerEvents: "auto",
          position: "static",
          borderBottom: "none",
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 6,
          padding: "5px 10px",
          borderRadius: 10,
          background: "rgba(15, 23, 42, 0.92)",
          border: "1px solid rgba(148, 163, 184, 0.35)",
          boxShadow: "0 10px 28px rgba(2, 6, 23, 0.45)",
          backdropFilter: "blur(10px)",
          color: "#e2e8f0",
          fontSize: 12,
        }}
      >
        <span
          style={{
            fontWeight: 700,
            color: "#38bdf8",
            letterSpacing: "0.02em",
            paddingRight: 4,
            borderRight: "1px solid rgba(148, 163, 184, 0.25)",
          }}
        >
          Build
        </span>

        {/* 6 Unified Workspace Tabs */}
        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
          {CREATOR_WORKSPACE_TABS.map((tab) => {
            const access = getWorkspaceTabAccess(tab.id, permissions);
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={!access.allowed}
                title={access.allowed ? `${tab.label} (${tab.labelZh})` : access.reason}
                onClick={() => onSelectTab(tab.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 8px",
                  borderRadius: 6,
                  border: isActive
                    ? "1px solid rgba(56, 189, 248, 0.75)"
                    : "1px solid rgba(148, 163, 184, 0.2)",
                  background: isActive
                    ? "rgba(14, 165, 233, 0.28)"
                    : access.allowed
                      ? "rgba(30, 41, 59, 0.75)"
                      : "rgba(15, 23, 42, 0.45)",
                  color: !access.allowed ? "#64748b" : isActive ? "#f0f9ff" : "#cbd5e1",
                  cursor: access.allowed ? "pointer" : "not-allowed",
                  fontWeight: isActive ? 600 : 500,
                  fontSize: 11.5,
                  opacity: access.allowed ? 1 : 0.65,
                }}
              >
                <span>{access.allowed ? tab.icon : "🔒"}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Shared Selection & Permission Pill */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            paddingLeft: 6,
            borderLeft: "1px solid rgba(148, 163, 184, 0.25)",
            color: "#94a3b8",
            fontSize: 11,
          }}
        >
          <span
            style={{
              maxWidth: 140,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              color: selectedObjectName || multiSelectedCount > 1 ? "#e2e8f0" : "#64748b",
            }}
            title={selectionSummary}
          >
            {selectionSummary}
          </span>
          <span
            style={{
              padding: "1px 6px",
              borderRadius: 999,
              background: "rgba(56, 189, 248, 0.14)",
              color: "#7dd3fc",
              fontSize: 10.5,
            }}
          >
            {roleLabel}
          </span>
        </div>

        {/* Shared Cross-Domain Undo / Redo */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
            paddingLeft: 6,
            borderLeft: "1px solid rgba(148, 163, 184, 0.25)",
          }}
        >
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={canUndo ? `撤销 (Ctrl+Z): ${lastUndoLabel ?? "上一步"}` : "无可撤销操作"}
            style={{
              padding: "3px 7px",
              borderRadius: 5,
              border: "1px solid rgba(148, 163, 184, 0.25)",
              background: canUndo ? "rgba(30, 41, 59, 0.9)" : "rgba(15, 23, 42, 0.4)",
              color: canUndo ? "#e2e8f0" : "#475569",
              cursor: canUndo ? "pointer" : "not-allowed",
              fontSize: 11.5,
            }}
          >
            ↶ 撤销
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={canRedo ? `重做 (Ctrl+Shift+Z): ${lastRedoLabel ?? "下一步"}` : "无可重做操作"}
            style={{
              padding: "3px 7px",
              borderRadius: 5,
              border: "1px solid rgba(148, 163, 184, 0.25)",
              background: canRedo ? "rgba(30, 41, 59, 0.9)" : "rgba(15, 23, 42, 0.4)",
              color: canRedo ? "#e2e8f0" : "#475569",
              cursor: canRedo ? "pointer" : "not-allowed",
              fontSize: 11.5,
            }}
          >
            ↷ 重做
          </button>
        </div>

        {/* Unified Save Status */}
        <button
          type="button"
          onClick={onSaveWorkspace}
          title="标记并同步当前工作区保存状态"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 8px",
            borderRadius: 6,
            border:
              dirtyCount > 0
                ? "1px solid rgba(251, 191, 36, 0.55)"
                : "1px solid rgba(52, 211, 153, 0.4)",
            background:
              dirtyCount > 0 ? "rgba(245, 158, 11, 0.16)" : "rgba(16, 185, 129, 0.14)",
            color: dirtyCount > 0 ? "#fcd34d" : "#6ee7b7",
            cursor: "pointer",
            fontSize: 11,
          }}
        >
          {dirtyCount > 0
            ? `● 未保存 (${dirtyCount})`
            : lastSavedAt
              ? `✓ 已保存 ${formatSavedTime(lastSavedAt)}`
              : "✓ 已同步"}
        </button>

        {activeTab === "environment" && permissions.allowEditEnvironment && (
          <button
            type="button"
            onClick={onToggleInRealmControl}
            title="打开/关闭 InRealm 天海扩展控制面板"
            style={{
              padding: "3px 8px",
              borderRadius: 6,
              border: inRealmControlOpen
                ? "1px solid rgba(167, 139, 250, 0.75)"
                : "1px solid rgba(148, 163, 184, 0.25)",
              background: inRealmControlOpen
                ? "rgba(139, 92, 246, 0.28)"
                : "rgba(30, 41, 59, 0.8)",
              color: "#ddd6fe",
              cursor: "pointer",
              fontSize: 11,
            }}
          >
            ✨ InRealm 天海
          </button>
        )}

        <button
          type="button"
          onClick={onCloseWorkspace}
          title="退出创作工作区"
          aria-label="退出创作工作区"
          style={{
            padding: "2px 6px",
            borderRadius: 5,
            border: "none",
            background: "transparent",
            color: "#94a3b8",
            cursor: "pointer",
            fontSize: 13,
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      {/* Quick Prim Wand Strip when Object tab is active */}
      {activeTab === "object" && permissions.allowCreateObjects && onSelectPrimPlaceShape && (
        <div
          style={{
            pointerEvents: "auto",
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 5,
            padding: "5px 10px",
            borderRadius: 9,
            background: "rgba(15, 23, 42, 0.9)",
            border: primPlaceShape
              ? "1px solid rgba(56, 189, 248, 0.65)"
              : "1px solid rgba(148, 163, 184, 0.28)",
            boxShadow: "0 8px 20px rgba(2, 6, 23, 0.35)",
            color: "#e2e8f0",
            fontSize: 11.5,
          }}
        >
          <span style={{ color: "#94a3b8", fontSize: 11 }}>🪄 点地创建 Prim:</span>
          {CORE_QUICK_PRIMS.map((prim) => {
            const active = primPlaceShape === prim.shape;
            return (
              <button
                key={prim.shape}
                type="button"
                onClick={() => onSelectPrimPlaceShape(active ? null : prim.shape)}
                title={active ? `取消点地创建 ${prim.label}` : `启用点地创建：点击地面生成 ${prim.label}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "3px 7px",
                  borderRadius: 5,
                  border: active
                    ? "1px solid rgba(56, 189, 248, 0.85)"
                    : "1px solid rgba(148, 163, 184, 0.22)",
                  background: active ? "rgba(14, 165, 233, 0.3)" : "rgba(30, 41, 59, 0.8)",
                  color: active ? "#f0f9ff" : "#cbd5e1",
                  cursor: "pointer",
                  fontSize: 11,
                }}
              >
                <span>{prim.icon}</span>
                <span>{prim.label}</span>
              </button>
            );
          })}
          {onTogglePrimGridSnap && (
            <button
              type="button"
              onClick={onTogglePrimGridSnap}
              title="切换 0.25m 网格吸附落点"
              style={{
                padding: "3px 7px",
                borderRadius: 5,
                border: primGridSnap
                  ? "1px solid rgba(52, 211, 153, 0.55)"
                  : "1px solid rgba(148, 163, 184, 0.22)",
                background: primGridSnap ? "rgba(16, 185, 129, 0.18)" : "rgba(30, 41, 59, 0.65)",
                color: primGridSnap ? "#6ee7b7" : "#94a3b8",
                cursor: "pointer",
                fontSize: 10.5,
              }}
            >
              {primGridSnap ? "🧲 0.25m 吸附" : "自由落点"}
            </button>
          )}
          {primPlaceShape && (
            <span style={{ color: "#38bdf8", fontSize: 11, marginLeft: 2 }}>
              点击地面落点生成（按 Esc 退出）
            </span>
          )}
        </div>
      )}

      {/* Attached Import / Export Quick Drawer */}
      {(activeTab === "import" || activeTab === "export") && (
        <div
          style={{
            pointerEvents: "auto",
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 10,
            background: "rgba(15, 23, 42, 0.94)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            boxShadow: "0 12px 30px rgba(2, 6, 23, 0.5)",
            color: "#e2e8f0",
            fontSize: 12,
          }}
        >
          {activeTab === "import" ? (
            <>
              <span style={{ color: "#94a3b8", fontSize: 11 }}>统一导入入口：</span>
              <button
                type="button"
                disabled={!permissions.allowCreateObjects}
                title={permissions.allowCreateObjects ? "导入本地 GLB / 网格模型" : "需要 Creator 建造权限"}
                onClick={onImportGlb}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.allowCreateObjects ? "#e2e8f0" : "#64748b",
                  cursor: permissions.allowCreateObjects ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                📦 导入 GLB / Mesh
              </button>
              <button
                type="button"
                disabled={!permissions.allowCreateObjects}
                title={permissions.allowCreateObjects ? "导入 Second Life XML 物体" : "需要 Creator 建造权限"}
                onClick={onImportSlXml}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.allowCreateObjects ? "#e2e8f0" : "#64748b",
                  cursor: permissions.allowCreateObjects ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                📄 导入 SL XML
              </button>
              <button
                type="button"
                disabled={!permissions.canEditLand}
                title={permissions.canEditLand ? "导入 Second Life .raw 地形高度图" : "需要地形编辑权限"}
                onClick={() => rawInputRef.current?.click()}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.canEditLand ? "#e2e8f0" : "#64748b",
                  cursor: permissions.canEditLand ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                ⛰️ 导入 .raw 高度图
              </button>
              <input
                ref={rawInputRef}
                type="file"
                accept=".raw,.r32"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportRawHeightmap(file);
                  e.target.value = "";
                }}
              />
            </>
          ) : (
            <>
              <span style={{ color: "#94a3b8", fontSize: 11 }}>统一导出入口：</span>
              {onSaveToInRealm && (
                <button
                  type="button"
                  onClick={() => { void onSaveToInRealm(); }}
                  title="将当前 Imago 场景和 GLB 资源保存到 InRealm Viewer 云端场景库"
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: "1px solid rgba(52, 211, 153, 0.55)",
                    background: "rgba(5, 150, 105, 0.22)",
                    color: "#a7f3d0",
                    cursor: "pointer",
                    fontSize: 11.5,
                    fontWeight: 700,
                  }}
                >
                  ☁️ 保存到 InRealm Viewer
                </button>
              )}
              <button
                type="button"
                disabled={!permissions.canEditLand}
                title={permissions.canEditLand ? "导出 16-bit/PNG 地形高度图" : "需要地形编辑权限"}
                onClick={onExportHeightmapPng}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.canEditLand ? "#e2e8f0" : "#64748b",
                  cursor: permissions.canEditLand ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                🖼️ 导出高度图 (PNG)
              </button>
              <button
                type="button"
                disabled={!permissions.canEditLand}
                title={permissions.canEditLand ? "导出 Second Life .raw 地形" : "需要地形编辑权限"}
                onClick={onExportRawHeightmap}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.canEditLand ? "#e2e8f0" : "#64748b",
                  cursor: permissions.canEditLand ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                ⛰️ 导出 SL .raw
              </button>
              <button
                type="button"
                disabled={!permissions.canEditLand}
                title={permissions.canEditLand ? "导出 OpenSim .r32 地形" : "需要地形编辑权限"}
                onClick={onExportOpenSimHeightmap}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: permissions.canEditLand ? "#e2e8f0" : "#64748b",
                  cursor: permissions.canEditLand ? "pointer" : "not-allowed",
                  fontSize: 11.5,
                }}
              >
                🌐 导出 OpenSim .r32
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
