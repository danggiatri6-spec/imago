import { useEffect, useMemo, useState } from "react";

interface AnimationAssetOption {
  id: string;
  name: string;
  fileName: string;
}
interface DefaultAnimationState {
  id: string;
  label: string;
  maleAssetId: string | null;
  femaleAssetId: string | null;
}
interface Payload {
  states: DefaultAnimationState[];
  assets: AnimationAssetOption[];
}
interface Props { onNotice: (message: string) => void }

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").trim().replace(/\\/+$/, "");

async function api<T>(method: "GET" | "PUT", body?: unknown): Promise<T> {
  if (!API_BASE) throw new Error("未配置 VITE_API_BASE_URL，无法连接线上动作配置服务。");
  const response = await fetch(`${API_BASE}/api/admin/avatar-default-animations`, {
    method,
    credentials: "include",
    headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    let message = response.status === 403 ? "只有超级管理员可以管理平台默认动作。" : `动作配置请求失败（HTTP ${response.status}）。`;
    try { const data = await response.json() as { error?: string; message?: string }; message = data.error || data.message || message; } catch { /* fallback */ }
    throw new Error(message);
  }
  return await response.json() as T;
}

export function AdminAvatarAnimationPanel({ onNotice }: Props) {
  const [payload, setPayload] = useState<Payload>({ states: [], assets: [] });
  const [draft, setDraft] = useState<DefaultAnimationState[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const assetById = useMemo(() => new Map(payload.assets.map((asset) => [asset.id, asset])), [payload.assets]);

  const reload = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<Payload>("GET");
      setPayload(result);
      setDraft(result.states);
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法读取默认动作配置。");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void reload(); }, []);

  const update = (stateId: string, gender: "male" | "female", assetId: string) => {
    setDraft((current) => current.map((state) => state.id === stateId
      ? { ...state, [gender === "male" ? "maleAssetId" : "femaleAssetId"]: assetId || null }
      : state));
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await api<Payload>("PUT", { states: draft.map((state) => ({
        id: state.id, maleAssetId: state.maleAssetId, femaleAssetId: state.femaleAssetId,
      })) });
      setPayload(result);
      setDraft(result.states);
      onNotice("已保存男女 Avatar 的逐动作默认 BVH 映射。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存默认动作配置失败。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section style={{ padding: 18, borderRadius: 14, background: "rgba(15, 23, 42, 0.88)", border: "1px solid rgba(148, 163, 184, 0.24)", color: "#e2e8f0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Avatar 默认动作 · BVH 映射</h2>
          <p style={{ margin: "6px 0 0", color: "#94a3b8", fontSize: 12, lineHeight: 1.6 }}>
            下列动作状态由 Viewer 自动触发。超级管理员从平台 Inventory 的 Animations 中分别选择男性和女性 BVH；未选择时使用 SL 内置默认动作。
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="filter" onClick={() => void reload()} disabled={loading || saving}>重新载入</button>
          <button type="button" className="primary" onClick={() => void save()} disabled={loading || saving || draft.length === 0}>{saving ? "保存中…" : "保存全部映射"}</button>
        </div>
      </div>
      {error && <p role="alert" style={{ color: "#fca5a5", fontSize: 13 }}>{error}</p>}
      {loading ? <p style={{ color: "#94a3b8", fontSize: 13 }}>正在读取平台动画库存…</p> : (
        <>
          {payload.assets.length === 0 && <p style={{ color: "#fbbf24", fontSize: 12 }}>平台 Animations 文件夹中还没有可用的 BVH 文件。请先以超级管理员身份上传 .bvh 动画。</p>}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(130px, 1fr) repeat(2, minmax(180px, 1.5fr))", gap: 8, padding: "10px 8px", borderBottom: "1px solid rgba(148,163,184,.24)", fontSize: 12, fontWeight: 700 }}>
            <span>自动动作状态</span><span>男性默认 BVH</span><span>女性默认 BVH</span>
          </div>
          {draft.map((state) => (
            <div key={state.id} style={{ display: "grid", gridTemplateColumns: "minmax(130px, 1fr) repeat(2, minmax(180px, 1.5fr))", gap: 8, alignItems: "center", padding: "9px 8px", borderBottom: "1px solid rgba(148,163,184,.12)" }}>
              <div><div style={{ fontSize: 13, fontWeight: 600 }}>{state.label}</div><div style={{ fontSize: 10, color: "#64748b" }}>{state.id}</div></div>
              {(["male", "female"] as const).map((gender) => {
                const selected = gender === "male" ? state.maleAssetId : state.femaleAssetId;
                return (
                  <select key={gender} aria-label={`${state.label} ${gender === "male" ? "男性" : "女性"} BVH`} value={selected ?? ""} onChange={(event) => update(state.id, gender, event.target.value)} style={{ width: "100%", minWidth: 0, minHeight: 38, borderRadius: 7, padding: "6px 8px", color: "#e2e8f0", background: "#0f172a", border: "1px solid #475569", fontSize: 12 }}>
                    <option value="">使用 SL 内置默认动作</option>
                    {payload.assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} · {asset.fileName}</option>)}
                  </select>
                );
              })}
              {(state.maleAssetId && !assetById.has(state.maleAssetId)) || (state.femaleAssetId && !assetById.has(state.femaleAssetId)) ? <div style={{ gridColumn: "2 / 4", color: "#fbbf24", fontSize: 11 }}>已配置的 BVH 已不在平台 Animations 列表中；保存时请重新选择或清空。</div> : null}
            </div>
          ))}
        </>
      )}
      <p style={{ margin: "12px 0 0", color: "#64748b", fontSize: 11, lineHeight: 1.5 }}>
        提示：Animation 与 Gesture 是两种独立库存类型；此处只允许 BVH Animation，不会把 Gesture 当作身体默认动作。
      </p>
    </section>
  );
}
