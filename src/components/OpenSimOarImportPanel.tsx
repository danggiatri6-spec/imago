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
  const [downloadUrl, setDownloadUrl] = useState("");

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

  const handleDownloadFromUrl = async () => {
    const raw = downloadUrl.trim();
    if (!raw) { setError("请输入 OAR 下载链接。"); return; }
    setBusy(true); setError(null); setDone(null); setFile(null); setArchive(null);
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("只支持 HTTP 或 HTTPS 下载链接。");
      if (parsed.username || parsed.password) throw new Error("下载链接不能包含嵌入式用户名或密码。");
      const response = await fetch(parsed.toString(), { method: "GET", mode: "cors", credentials: "omit", redirect: "follow" });
      if (!response.ok) throw new Error(`下载失败：HTTP ${response.status} ${response.statusText}`);
      const declaredLength = Number(response.headers.get("content-length") || 0);
      if (declaredLength > 512 * 1024 * 1024) throw new Error("OAR 文件超过 512 MB 的浏览器导入上限。");
      if (!response.body) throw new Error("下载服务器未提供可读取的文件流。");
      const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
      while (true) {
        const { done: streamDone, value } = await reader.read();
        if (streamDone) break;
        if (value) { total += value.byteLength; if (total > 512 * 1024 * 1024) { await reader.cancel(); throw new Error("OAR 文件超过 512 MB 的浏览器导入上限。"); } chunks.push(value); }
      }
      if (total === 0) throw new Error("下载结果为空。");
      const pathName = decodeURIComponent(parsed.pathname.split("/").pop() || "region.oar").replace(/[\\/]/g, "_");
      const fileName = /\.(oar|tar|gz)$/i.test(pathName) ? pathName : `${pathName}.oar`;
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const downloaded = new File([bytes.buffer], fileName, { type: response.headers.get("content-type") || "application/gzip", lastModified: Date.now() });
      await inspect(downloaded);
    } catch (cause) {
      setError(cause instanceof TypeError ? "无法读取该下载链接。常见原因是文件服务器未开放 CORS 跨域访问；请开放当前站点的 GET 跨域读取，或改用本地文件上传。" : cause instanceof Error ? cause.message : "通过链接下载 OAR 失败。");
    } finally { setBusy(false); }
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
      {mode === "admin" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, borderRadius: 9, background: "rgba(15,23,42,.38)", border: "1px solid rgba(148,163,184,.18)" }}>
          <label htmlFor="admin-oar-download-url" style={{ fontSize: 11, color: "#cbd5e1" }}>或粘贴 OAR 下载链接 / Or import from URL</label>
          <input id="admin-oar-download-url" type="url" value={downloadUrl} onChange={(event) => setDownloadUrl(event.target.value)} placeholder="https://example.com/region.oar" disabled={busy} style={{ width: "100%", boxSizing: "border-box", minHeight: 38, padding: "8px 10px", borderRadius: 7, border: "1px solid rgba(148,163,184,.35)", background: "rgba(15,23,42,.8)", color: "#f8fafc", fontSize: 11 }} />
          <button type="button" className="filter" disabled={busy || !downloadUrl.trim()} onClick={() => void handleDownloadFromUrl()} style={{ width: "100%", fontSize: 11 }}>⬇️ 下载并检查 OAR / Download & inspect</button>
          <p className="muted" style={{ fontSize: 9, margin: 0, lineHeight: 1.45 }}>链接服务器必须允许当前站点通过 CORS 读取文件；仅支持公开可直接下载的 HTTP(S) 链接，不会提交浏览器登录凭据。</p>
        </div>
      )}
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
