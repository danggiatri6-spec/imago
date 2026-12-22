/**
 * Pure helpers for real Pie Menu object utilities:
 * - Dump Object XML (Second Life-style object descriptor)
 * - Save Object Backup (structured JSON backup)
 * - Script Info inspection summary
 */

export interface PieExportableObject {
  instanceId: string;
  name: string;
  objectKind?: string;
  x: number;
  y: number;
  z: number;
  rotY?: number;
  scale?: number;
  accentHex?: string;
  ownerId?: string;
  inventory?: Array<{ id: string; name: string; kind: string; language?: string }>;
  inventoryItems?: Array<{ id: string; name: string; kind: string; language?: string }>;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function serializeObjectToSlXml(obj: PieExportableObject): string {
  const inventoryXml = (obj.inventoryItems ?? obj.inventory ?? [])
    .map(
      (entry) =>
        `    <item id="${escapeXml(entry.id)}" kind="${escapeXml(entry.kind)}"${
          entry.language ? ` language="${escapeXml(entry.language)}"` : ""
        }>${escapeXml(entry.name)}</item>`,
    )
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<slObject id="${escapeXml(obj.instanceId)}" kind="${escapeXml(obj.objectKind ?? "prim")}">`,
    `  <name>${escapeXml(obj.name)}</name>`,
    `  <owner>${escapeXml(obj.ownerId ?? "local")}</owner>`,
    `  <position x="${obj.x.toFixed(4)}" y="${obj.y.toFixed(4)}" z="${obj.z.toFixed(4)}" />`,
    `  <rotation y="${(obj.rotY ?? 0).toFixed(4)}" />`,
    `  <scale uniform="${(obj.scale ?? 1).toFixed(4)}" />`,
    `  <color hex="${escapeXml(obj.accentHex ?? "#ffffff")}" />`,
    inventoryXml ? `  <inventory>\n${inventoryXml}\n  </inventory>` : "  <inventory />",
    "</slObject>",
  ].join("\n");
}

export function serializeObjectToBackupJson(obj: PieExportableObject, exportedAt = new Date().toISOString()): string {
  return JSON.stringify(
    {
      format: "imago-object-backup/v1",
      exportedAt,
      object: obj,
    },
    null,
    2,
  );
}

export function buildScriptInfoSummary(
  objectName: string,
  runningScriptIds: readonly string[],
  inventoryScripts: ReadonlyArray<{ name: string; language?: string }>,
): string {
  const runningCount = runningScriptIds.length;
  const totalScripts = inventoryScripts.length;
  if (runningCount === 0 && totalScripts === 0) {
    return `「${objectName}」当前无运行中脚本，也未包含脚本资产。`;
  }
  const names = inventoryScripts.map((s) => `${s.name}${s.language ? ` (${s.language.toUpperCase()})` : ""}`);
  return `「${objectName}」脚本信息：运行中 ${runningCount} 个，资产脚本 ${totalScripts} 个${
    names.length > 0 ? ` [${names.join(", ")}]` : ""
  }。`;
}
