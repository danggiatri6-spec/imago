/**
 * Second Life native LLWearable skin asset text format (version 22).
 *
 * This is the wearable payload format used by the SL viewer, not a ZIP package.
 * Texture UUIDs must identify real SL-compatible texture assets; image bytes
 * are stored/uploaded as texture assets separately.
 */
export const SL_WEARABLE_VERSION = 22;
export const SL_SKIN_WEARABLE_TYPE = 1;

export const SL_SKIN_TEXTURE_INDEX = {
  head: 0,  // TEX_HEAD_BODYPAINT
  upper: 5, // TEX_UPPER_BODYPAINT
  lower: 6, // TEX_LOWER_BODYPAINT
} as const;

export type SlSkinTextureIds = Partial<Record<keyof typeof SL_SKIN_TEXTURE_INDEX, string>>;

export interface SlWearableSkin {
  name: string;
  description?: string;
  parameters: Record<number, number>;
  textures: SlSkinTextureIds;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const TEXTURE_INDEX_TO_ZONE = new Map<number, keyof typeof SL_SKIN_TEXTURE_INDEX>(
  Object.entries(SL_SKIN_TEXTURE_INDEX).map(([zone, index]) => [index, zone as keyof typeof SL_SKIN_TEXTURE_INDEX]),
);

function validateText(value: string, field: string): string {
  if (value.includes("\n") || value.includes("\r")) throw new Error(`SL Skin ${field} must be a single line.`);
  if (new TextEncoder().encode(value).length > 2047) throw new Error(`SL Skin ${field} exceeds 2047 UTF-8 bytes.`);
  return value;
}

function validateSkin(skin: SlWearableSkin): void {
  validateText(skin.name, "name");
  validateText(skin.description ?? "", "description");
  if (!skin.name.trim()) throw new Error("SL Skin name is required.");
  for (const [id, value] of Object.entries(skin.parameters)) {
    if (!/^\d+$/.test(id) || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`Invalid SL visual parameter: ${id}.`);
    }
  }
  for (const [zone, uuid] of Object.entries(skin.textures)) {
    if (!(zone in SL_SKIN_TEXTURE_INDEX) || typeof uuid !== "string" || !UUID_RE.test(uuid)) {
      throw new Error(`Invalid SL Skin texture UUID for ${zone}.`);
    }
  }
}

export function writeSlWearableSkin(skin: SlWearableSkin): string {
  validateSkin(skin);
  const parameters = Object.entries(skin.parameters)
    .map(([id, value]) => [Number(id), value] as const)
    .sort(([a], [b]) => a - b);
  const textures = Object.entries(skin.textures)
    .map(([zone, uuid]) => [SL_SKIN_TEXTURE_INDEX[zone as keyof typeof SL_SKIN_TEXTURE_INDEX], uuid] as const)
    .sort(([a], [b]) => a - b);

  return [
    `LLWearable version ${SL_WEARABLE_VERSION}`,
    skin.name,
    skin.description ?? "",
    "permissions 0",
    "{",
    `creator_id       ${ZERO_UUID}`,
    `owner_id         ${ZERO_UUID}`,
    `last_owner_id    ${ZERO_UUID}`,
    `group_id         ${ZERO_UUID}`,
    "base_mask        7fffffff",
    "owner_mask       7fffffff",
    "group_mask       00000000",
    "everyone_mask    00000000",
    "next_owner_mask  00082000",
    "}",
    "sale_info 0",
    "{",
    "sale_type       not",
    "sale_price      0",
    "}",
    `type ${SL_SKIN_WEARABLE_TYPE}`,
    `parameters ${parameters.length}`,
    ...parameters.map(([id, value]) => `${id} ${Number(value.toFixed(6))}`),
    `textures ${textures.length}`,
    ...textures.map(([index, uuid]) => `${index} ${uuid}`),
    "",
  ].join("\n");
}

export function readSlWearableSkin(source: string): SlWearableSkin {
  if (source.startsWith("\uFEFF")) throw new Error("SL Wearable files must not contain a UTF-8 BOM.");
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let cursor = 0;
  const take = () => {
    if (cursor >= lines.length) throw new Error("Unexpected end of SL Wearable file.");
    return lines[cursor++];
  };
  const expect = (expected: string) => {
    const actual = take().trim();
    if (actual !== expected) throw new Error(`Invalid SL Wearable structure: expected "${expected}".`);
  };
  const version = /^LLWearable version (\d+)$/.exec(take().trim());
  if (!version || Number(version[1]) !== SL_WEARABLE_VERSION) throw new Error("Only SL LLWearable version 22 is supported.");
  const name = take();
  const description = take();
  validateText(name, "name");
  validateText(description, "description");
  expect("permissions 0");
  expect("{");
  const permissionKeys = ["creator_id", "owner_id", "last_owner_id", "group_id", "base_mask", "owner_mask", "group_mask", "everyone_mask", "next_owner_mask"];
  for (const key of permissionKeys) {
    const line = take().trim();
    if (!new RegExp(`^${key}\\s+\\S+$`).test(line)) throw new Error(`Invalid SL Wearable permissions field: ${key}.`);
  }
  expect("}");
  expect("sale_info 0");
  expect("{");
  if (!/^sale_type\s+not$/.test(take().trim())) throw new Error("SL Skin sale_type must be not.");
  if (!/^sale_price\s+\d+$/.test(take().trim())) throw new Error("Invalid SL Wearable sale_price.");
  expect("}");
  const type = /^type (\d+)$/.exec(take().trim());
  if (!type || Number(type[1]) !== SL_SKIN_WEARABLE_TYPE) throw new Error("Wearable is not an SL Skin (type 1).");

  const parameterHeader = /^parameters (\d+)$/.exec(take().trim());
  if (!parameterHeader || Number(parameterHeader[1]) > 4096) throw new Error("Invalid SL Skin parameter count.");
  const parameters: Record<number, number> = {};
  for (let i = 0; i < Number(parameterHeader[1]); i += 1) {
    const match = /^(\d+)\s+(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i.exec(take().trim());
    if (!match) throw new Error("Invalid SL Skin visual parameter entry.");
    const id = Number(match[1]);
    const value = Number(match[2]);
    if (Object.hasOwn(parameters, id) || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`Invalid or duplicate SL visual parameter: ${id}.`);
    }
    parameters[id] = value;
  }

  const textureHeader = /^textures (\d+)$/.exec(take().trim());
  if (!textureHeader || Number(textureHeader[1]) > 64) throw new Error("Invalid SL Skin texture count.");
  const textures: SlSkinTextureIds = {};
  for (let i = 0; i < Number(textureHeader[1]); i += 1) {
    const match = /^(\d+)\s+([0-9a-f-]{36})$/i.exec(take().trim());
    if (!match) throw new Error("Invalid SL Skin texture entry.");
    const index = Number(match[1]);
    const zone = TEXTURE_INDEX_TO_ZONE.get(index);
    if (!zone || textures[zone] || !UUID_RE.test(match[2])) {
      throw new Error(`Unsupported, duplicate, or invalid SL Skin texture index: ${index}.`);
    }
    textures[zone] = match[2].toLowerCase();
  }
  if (lines.slice(cursor).some((line) => line.trim() !== "")) throw new Error("Unexpected trailing data in SL Wearable file.");
  const skin = { name, description, parameters, textures };
  validateSkin(skin);
  return skin;
}
