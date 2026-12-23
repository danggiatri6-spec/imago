#!/usr/bin/env node
/**
 * Mirrors official RuthAndRoth/Max CC-BY-4.0 avatar meshes.
 * Never silently copy one variant into another variant's filename.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const REPO = "RuthAndRoth/Max";
const BRANCH = "master";
const OUT_DIR = path.resolve(process.cwd(), "public/avatars/ruth-max");
const VARIANTS = ["maxine", "maxwell", "max"];
const EXCLUDED = /(?:hud|nail|teeth|tongue|eyelash|alpha|box|packaging)/i;

function isVariantPath(filePath, variant) {
  const p = filePath.toLowerCase();
  if (variant === "maxine") return p.includes("maxine") || /(^|[\/_ .-])female([\/_ .-]|$)/i.test(p);
  if (variant === "maxwell") return p.includes("maxwell") || /(^|[\/_ .-])male([\/_ .-]|$)/i.test(p);
  return !p.includes("maxine") && !p.includes("maxwell") && /(^|[\/_ .-])max([\/_ .-]|$)/i.test(p);
}

function selectVariantMesh(entries, variant) {
  const candidates = entries.filter((entry) =>
    entry.type === "blob" &&
    /\.(glb|gltf|dae)$/i.test(entry.path) &&
    !EXCLUDED.test(entry.path) &&
    isVariantPath(entry.path, variant)
  );
  candidates.sort((a, b) => {
    const score = (entry) => {
      const p = entry.path.toLowerCase();
      return (p.endsWith(".glb") ? 30 : p.endsWith(".gltf") ? 20 : 10) +
        (p.includes("ada radius") || p.includes("adaradius") ? 10 : 0) +
        (p.includes("body") || p.includes("avatar") ? 5 : 0) -
        (p.startsWith("contrib/") ? 5 : 0);
    };
    return score(b) - score(a);
  });
  return candidates[0] ?? null;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const treeUrl = `https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`;
  const treeRes = await fetch(treeUrl, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "imago-ruth-max-sync" },
  });
  if (!treeRes.ok) throw new Error(`Failed to fetch ${REPO} tree: HTTP ${treeRes.status}`);
  const treeJson = await treeRes.json();
  const entries = treeJson.tree ?? [];
  const manifest = {
    repository: `https://github.com/${REPO}`,
    branch: BRANCH,
    license: "CC-BY-4.0",
    syncedAt: new Date().toISOString(),
    variants: {},
  };

  for (const variant of VARIANTS) {
    const match = selectVariantMesh(entries, variant);
    if (!match) {
      const available = entries
        .filter((e) => e.type === "blob" && /\.(glb|gltf|dae)$/i.test(e.path) && !EXCLUDED.test(e.path))
        .map((e) => e.path);
      throw new Error(`No unambiguous upstream mesh found for "${variant}". Refusing to substitute another body. Candidates: ${available.join(", ") || "(none)"}`);
    }

    const ext = path.extname(match.path).toLowerCase();
    const encodedPath = match.path.split("/").map(encodeURIComponent).join("/");
    const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${encodedPath}`;
    console.log(`Downloading ${variant} <- ${match.path}`);
    const fileRes = await fetch(rawUrl);
    if (!fileRes.ok) throw new Error(`Failed to download ${match.path}: HTTP ${fileRes.status}`);

    const buffer = Buffer.from(await fileRes.arrayBuffer());
    if (buffer.length < 1024) throw new Error(`Downloaded mesh is unexpectedly small: ${match.path}`);
    const outputName = `${variant}${ext}`;
    fs.writeFileSync(path.join(OUT_DIR, outputName), buffer);

    manifest.variants[variant] = {
      file: outputName,
      upstreamPath: match.path,
      gitBlobSha: match.sha,
      bytes: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
    };
    console.log(`Saved ${outputName} (${buffer.length} bytes)`);
  }

  fs.writeFileSync(path.join(OUT_DIR, "source-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log("Wrote public/avatars/ruth-max/source-manifest.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
