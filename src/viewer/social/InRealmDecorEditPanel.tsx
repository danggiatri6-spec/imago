import React, { useEffect, useMemo, useState } from "react";
import { t } from "../../i18n";
import {
  copyParcelDecorInstance,
  groupSiblingInstances,
  removeAllSameItemCopies,
  removeParcelDecorInstance,
  updateParcelDecorInstance,
  type InRealmParcelInstance,
} from "../../services/inrealmDecorApi";

interface InRealmDecorEditPanelProps {
  parcelUuid: string;
  instances: InRealmParcelInstance[];
  selectedInstanceId: string | null;
  onSelectInstance: (instanceId: string | null) => void;
  onInstancesChanged: (next: InRealmParcelInstance[]) => void;
}

export const InRealmDecorEditPanel: React.FC<InRealmDecorEditPanelProps> = ({
  parcelUuid,
  instances,
  selectedInstanceId,
  onSelectInstance,
  onInstancesChanged,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draftPos, setDraftPos] = useState<[string, string, string]>(["0", "0", "0"]);

  const selected = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? null,
    [instances, selectedInstanceId],
  );

  useEffect(() => {
    if (!selected) return;
    setDraftPos([
      String(selected.position[0]),
      String(selected.position[1]),
      String(selected.position[2]),
    ]);
  }, [selected?.id, selected?.position[0], selected?.position[1], selected?.position[2]]);

  const siblingOptions = useMemo(
    () => (selected ? groupSiblingInstances(instances, selected.ownedItemId) : []),
    [instances, selected],
  );

  if (!selected) {
    return (
      <div style={{ padding: 12, background: "#11161f", color: "#94a3b8", borderRadius: 8, fontSize: 12 }}>
        {t("Select a 0-LI decor item in the scene or InRealm Inventory before moving or copying it.")}
      </div>
    );
  }

  const handleMove = async (nextPos: [number, number, number], nextScale = selected.scale) => {
    setBusy(true);
    setError("");
    try {
      const updated = await updateParcelDecorInstance(parcelUuid, selected.id, {
        position: nextPos,
        scale: nextScale,
        expectedRevision: selected.revision,
      });
      onInstancesChanged(
        instances.map((item) => (item.id === selected.id ? { ...item, ...updated } : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Move could not be saved");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!selected.allowCopy) return;
    setBusy(true);
    setError("");
    try {
      const copied = await copyParcelDecorInstance(parcelUuid, selected.id, [0.5, 0, 0]);
      onInstancesChanged([...instances, copied]);
      onSelectInstance(copied.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Copy failed");
    } finally {
      setBusy(false);
    }
  };

  const handleTake = async () => {
    setBusy(true);
    setError("");
    try {
      await removeParcelDecorInstance(parcelUuid, selected.id);
      const remaining = instances.filter((item) => item.id !== selected.id);
      onInstancesChanged(remaining);
      const nextSibling = remaining.find((item) => item.ownedItemId === selected.ownedItemId);
      onSelectInstance(nextSibling?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Return failed");
    } finally {
      setBusy(false);
    }
  };

  const handleTakeAllSame = async () => {
    setBusy(true);
    setError("");
    try {
      await removeAllSameItemCopies(parcelUuid, selected.ownedItemId);
      const remaining = instances.filter((item) => item.ownedItemId !== selected.ownedItemId);
      onInstancesChanged(remaining);
      onSelectInstance(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk return failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ padding: 12, background: "#11161f", color: "#e5e7eb", borderRadius: 8, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontWeight: 600 }}>{t("Edit / Move (0 LI)")}</span>
        <span style={{ fontSize: 11, color: "#38bdf8" }}>
          {selected.allowCopy ? "Copyable" : "No-Copy"}
        </span>
      </div>

      {/* 同类商品下拉式菜单 */}
      <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
        {t("Copies of this item")} ({siblingOptions.length})
        <select
          value={selected.id}
          onChange={(e) => onSelectInstance(e.target.value)}
          style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
        >
          {siblingOptions.map((opt) => (
            <option key={opt.instanceId} value={opt.instanceId}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      {/* 位置 X/Y/Z 精调（本地草稿态，失焦或回车提交，避免逐键发 PATCH 与清空归零） */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        {(["X", "Y", "Z"] as const).map((axis, idx) => (
          <label key={axis} style={{ display: "grid", gap: 4, fontSize: 12 }}>
            {axis}
            <input
              type="number"
              step="0.25"
              value={draftPos[idx]}
              disabled={busy}
              onChange={(e) => {
                const next: [string, string, string] = [...draftPos] as [string, string, string];
                next[idx] = e.target.value;
                setDraftPos(next);
              }}
              onBlur={() => {
                const parsed = Number(draftPos[idx]);
                if (!Number.isFinite(parsed) || draftPos[idx].trim() === "") {
                  setDraftPos([
                    String(selected.position[0]),
                    String(selected.position[1]),
                    String(selected.position[2]),
                  ]);
                  return;
                }
                if (parsed === selected.position[idx]) return;
                const next: [number, number, number] = [...selected.position] as [number, number, number];
                next[idx] = parsed;
                void handleMove(next);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLInputElement).blur();
                }
              }}
              style={{ background: "#0b0f16", color: "#e5e7eb", border: "1px solid #334155", borderRadius: 4, padding: 6 }}
            />
          </label>
        ))}
      </div>

      {/* Copy 按键与收回操作 */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button
          type="button"
          disabled={busy || !selected.allowCopy}
          onClick={() => void handleCopy()}
          style={{
            background: selected.allowCopy ? "#0ea5e9" : "#334155",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "8px 10px",
            cursor: selected.allowCopy ? "pointer" : "not-allowed",
            fontWeight: 600,
          }}
        >
          {selected.allowCopy ? "Copy (Duplicate)" : "No-Copy"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleTake()}
          style={{
            background: "#475569",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "8px 10px",
            cursor: "pointer",
          }}
        >
          {t("Return Current")}
        </button>
      </div>

      {siblingOptions.length > 1 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleTakeAllSame()}
          style={{
            background: "#7f1d1d",
            color: "#fecaca",
            border: "none",
            borderRadius: 6,
            padding: "6px 10px",
            cursor: "pointer",
            fontSize: 12,
          }}
        >
          {t("Return All")} {siblingOptions.length} {t("copies of this item")}
        </button>
      )}

      {error && <div style={{ fontSize: 12, color: "#f87171" }}>{error}</div>}
    </div>
  );
};
