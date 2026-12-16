#!/usr/bin/env node
/**
 * Mirrors official CC-BY-4.0 RuthAndRoth/Max mesh files (.glb / .dae) from GitHub
 * into public/avatars/ruth-max/ for 100% offline local serving.
 */
import fs from "node:fs";
import path from "node:path";

const REPO = "RuthAndRoth/Max";
const BRANCH = "master";
const OUT_DIR = path.resolve(process.cwd(), "public/avatars/ruth-max");

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const treeRes = await fetch(
    `https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`,
    { headers: { Accept: "application/vnd.github+json", "User-Agent": "websl-ruth-max-sync" } },
  );
  if (!treeRes.ok) {
    throw new Error(`Failed to fetch ${REPO} tree: HTTP ${treeRes.status}`);
  }
  const treeJson = await treeRes.json();
  const meshEntries = (treeJson.tree || []).filter(
    (e) =>
      e.type === "blob" &&
      /\.(glb|gltf|dae)$/i.test(e.path) &&
      !/(?:hud|nail|teeth|tongue|alpha|box)/i.test(e.path),
  );

  if (meshEntries.length === 0) {
    console.log("No mesh .dae/.glb files found in RuthAndRoth/Max tree.");
    return;
  }

  for (const variant of ["maxine", "maxwell", "max"]) {
    const match =
      meshEntries.find((e) => e.path.toLowerCase().includes(variant)) || meshEntries[0];
    const ext = path.extname(match.path).toLowerCase();
    const encoded = match.path.split("/").map(encodeURIComponent).join("/");
    const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${encoded}`;
    console.log(`Downloading ${variant} <- ${rawUrl}`);
    const fileRes = await fetch(rawUrl);
    if (!fileRes.ok) {
      console.warn(`Skipped ${variant}: HTTP ${fileRes.status}`);
      continue;
    }
    const buf = Buffer.from(await fileRes.arrayBuffer());
    const outPath = path.join(OUT_DIR, `${variant}${ext}`);
    fs.writeFileSync(outPath, buf);
    console.log(`Saved ${outPath} (${buf.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
