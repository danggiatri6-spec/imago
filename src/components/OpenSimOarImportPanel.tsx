import { useRef, useState } from "react";
import { readOpenSimOarFile, type OpenSimOarPackage } from "../viewer/social/openSimOarImport";

export interface OpenSimOarImportPanelProps {
  mode: "creator" | "admin";
  targetLabel?: string;
  onImport: (archive: OpenSimOarPackage, file: File) => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function OpenSimOarImportPanel({ mode, targetLabel, onImport }: OpenSimOarImportPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [archive, setArchive] = useState<OpenSimOarPackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const inspect = async (nextFile: File | null) => {
    setFile(nextFile);
    setArchive(null);
    setError(null);
    setDone(null);
    if (!nextFile) return;
    setBusy(true);
    try {
      const result = await readOpenSimOarFile(nextFile);
      setArchive(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "OAR 文件检查失败。");
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!archive || !file) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await onImport(archive, file);
      setDone(mode === "creator"
        ? `已处理 ${archive.objectXmlFiles.length} 个对象 XML 文件。`
        : `已将 OAR 归档保存到管理端本地档案库（目标：${targetLabel || "未指定 Sim"}）。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "OAR 导入失败。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="avatar-panel-section" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      <div>
        <p className="avatar-panel-label" style={{ marginBottom: 4 }}>🗺️ OpenSim OAR 导入 / Import OpenSim Region Archive</p>
        <p className="muted" style={{ fontSize: 10, margin: 0, lineHeight: 1.55 }}>
          {mode === "creator"
            ? "检查 OAR 归档 / Inspect the OAR package，并将可识别的场景对象 XML 导入当前世界 / import recognized object XML into this world。地形与二进制资产暂不自动应用 / Terrain and binary assets are reported but not applied yet。"
            : "检查完整 OAR 归档 / Inspect the full OAR package，并保存到本浏览器的管理端档案库 / local admin archive。不会上传云端或覆盖在线 Sim / No cloud upload or live-region replacement。"}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".oar,.tar,.gz,application/gzip,application/x-tar"
        style={{ display: "none" }}
        onChange={(event) => {
          const next = event.target.files?.[0] ?? null;
          event.target.value = "";
          void inspect(next);
        }}
      />
      <button type="button" className="filter" style={{ width: "100%", fontSize: 12 }} disabled={busy}
        onClick={() => inputRef.current?.click()}>
        📂 {file ? "更换 OAR 文件 / Choose another OAR" : "选择 OpenSim OAR 文件 / Choose OAR (.oar)"}
      </button>
      {file && <div className="muted" style={{ fontSize: 11 }}>{file.name} · {formatBytes(file.size)}</div>}
      {busy && <p className="muted" role="status" style={{ fontSize: 11 }}>正在检查 / 导入 OAR…</p>}
      {error && <p role="alert" style={{ color: "#fca5a5", fontSize: 11, margin: 0 }}>{error}</p>}
      {archive && (
        <div style={{ padding: 10, borderRadius: 9, background: "rgba(15,23,42,.55)", border: "1px solid rgba(148,163,184,.22)", display: "flex", flexDirection: "column", gap: 6 }}>
          <strong style={{ fontSize: 12, color: "#e2e8f0" }}>归档检查结果 (Archive inspection)</strong>
          {archive.regionName && <div className="muted" style={{ fontSize: 11 }}>区域名称 / Region: {archive.regionName}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 6 }}>
            {[
              ["文件条目 / Entries", archive.entries.length],
              ["对象 XML / Object XML", archive.objectXmlFiles.length],
              ["地形文件 / Terrain", archive.terrainFiles.length],
              ["资产文件 / Assets", archive.assetFiles.length],
            ].map(([label, value]) => (
              <div key={label} style={{ padding: "7px 8px", borderRadius: 7, background: "rgba(30,41,59,.75)" }}>
                <div className="muted" style={{ fontSize: 9 }}>{label}</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#f8fafc" }}>{value}</div>
              </div>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 10 }}>解压后大小 / Expanded size: {formatBytes(archive.uncompressedSize)}</div>
          {archive.warnings.map((warning) => <p key={warning} style={{ color: "#fbbf24", fontSize: 10, margin: 0 }}>⚠️ {warning}</p>)}
          <button type="button" className="primary" disabled={busy || (mode === "creator" && archive.objectXmlFiles.length === 0)}
            style={{ width: "100%", fontSize: 11, marginTop: 3 }} onClick={() => void handleImport()}>
            {mode === "creator" ? "导入对象到当前世界 / Import objects" : "保存到管理端 OAR 档案库 / Store archive"}
          </button>
        </div>
      )}
      {done && <p role="status" style={{ color: "#86efac", fontSize: 11, margin: 0 }}>✅ {done}</p>}
    </section>
  );
}
