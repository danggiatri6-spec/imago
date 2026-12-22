import type { EepEnvironmentAsset } from "./dayCycle";

/**
 * Interchange representation for Firestorm/OpenSim environment settings.
 * This emits LLSD XML (the structured LLSD document format), not Firestorm's
 * packed EEP binary asset. EEP inventory assets can wrap this LLSD payload.
 */
const LLSD_KEYS = [
  "name", "sky", "water", "dayCycle",
] as const;

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function encodeValue(value: unknown): string {
  if (value === null || value === undefined) return "<undef />";
  if (typeof value === "boolean") return value ? "<boolean>true</boolean>" : "<boolean>false</boolean>";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("LLSD 不允许 NaN 或 Infinity");
    return Number.isInteger(value) ? `<integer>${value}</integer>` : `<real>${value}</real>`;
  }
  if (typeof value === "string") return `<string>${escapeXml(value)}</string>`;
  if (Array.isArray(value)) return `<array>${value.map(encodeValue).join("")}</array>`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return `<map>${entries.map(([key, item]) => `<key>${escapeXml(key)}</key>${encodeValue(item)}`).join("")}</map>`;
  }
  throw new Error("不支持的 LLSD 数据类型");
}

export function exportEepLlsdXml(asset: EepEnvironmentAsset): string {
  const payload = {
    name: asset.name,
    sky: asset.sky,
    water: asset.water,
    dayCycle: asset.dayCycle,
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<llsd>${encodeValue(payload)}</llsd>\n`;
}

function decodeElement(element: Element): unknown {
  const tag = element.tagName.toLowerCase();
  const text = element.textContent ?? "";
  switch (tag) {
    case "undef": return null;
    case "string": case "uri": case "uuid": case "date": return text;
    case "boolean": return text.trim() === "true" || text.trim() === "1";
    case "integer": return Number.parseInt(text.trim(), 10);
    case "real": return Number.parseFloat(text.trim());
    case "array": return Array.from(element.children).map(decodeElement);
    case "map": {
      const result: Record<string, unknown> = {};
      const children = Array.from(element.children);
      for (let index = 0; index < children.length; index += 2) {
        const key = children[index];
        const value = children[index + 1];
        if (!key || key.tagName.toLowerCase() !== "key" || !value) {
          throw new Error("LLSD map 必须由 key/value 成对组成");
        }
        const name = key.textContent ?? "";
        if (Object.prototype.hasOwnProperty.call(result, name)) throw new Error(`LLSD map 存在重复键：${name}`);
        result[name] = decodeElement(value);
      }
      return result;
    }
    default: throw new Error(`不支持的 LLSD 标签：${tag}`);
  }
}

/** Parse LLSD XML and validate the result against Imago's EEP asset schema. */
export function importEepLlsdXml(xml: string): EepEnvironmentAsset {
  if (xml.length > 2_000_000) throw new Error("LLSD XML 文件超过 2 MB 限制");
  if (typeof DOMParser === "undefined") throw new Error("当前环境不支持 XML DOMParser");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("LLSD XML 语法错误");
  const root = document.documentElement;
  if (root.tagName.toLowerCase() !== "llsd" || root.children.length !== 1) {
    throw new Error("文件根节点必须是包含一个值的 LLSD");
  }
  const decoded = decodeElement(root.children[0]);
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw new Error("EEP LLSD 顶层必须是 map");
  const input = decoded as Record<string, unknown>;
  for (const key of LLSD_KEYS) if (!(key in input)) throw new Error(`EEP LLSD 缺少字段：${key}`);
  return {
    format: "imago-eep",
    version: 1,
    name: typeof input.name === "string" ? input.name : "LLSD 导入环境",
    createdAt: new Date().toISOString(),
    sky: input.sky as EepEnvironmentAsset["sky"],
    water: input.water as EepEnvironmentAsset["water"],
    dayCycle: input.dayCycle as EepEnvironmentAsset["dayCycle"],
  };
}
