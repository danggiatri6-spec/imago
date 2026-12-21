#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("Usage: node scripts/generate-sl-animation-catalog.mjs <path-to-viewer>/indra/llcharacter/llanimationstates.cpp");
  process.exit(1);
}

const source = fs.readFileSync(path.resolve(sourcePath), "utf8");
const assetDir = path.resolve(process.cwd(), "public/animations/sl");
const outputPath = path.resolve(process.cwd(), "src/viewer/avatar/core/slAnimationStateCatalog.ts");

const definitions = [...source.matchAll(/LLUUID const (ANIM_AGENT_[A-Z0-9_]+)\s*\(\s*"([0-9a-f-]{36})"\s*\)\s*;/gi)]
  .map((match) => ({ symbol: match[1], uuid: match[2] }));
const nameMap = new Map([...source.matchAll(/mAnimMap\[(ANIM_AGENT_[A-Z0-9_]+)\]\s*=\s*mAnimStringTable\.addString\("([^"]+)"\)/g)]
  .map((match) => [match[1], match[2]]));
const userBlockStart = source.indexOf("const LLAnimStateEntry gUserAnimStates[]");
const userBlockEnd = source.indexOf("const S32 gUserAnimStatesCount", userBlockStart);
if (userBlockStart < 0 || userBlockEnd < 0) throw new Error("Could not locate gUserAnimStates in Viewer source.");
const userBlock = source.slice(userBlockStart, userBlockEnd);
const userMap = new Map([...userBlock.matchAll(/LLAnimStateEntry\("([^"]+)",\s*(ANIM_AGENT_[A-Z0-9_]+)\)/g)]
  .map((match) => [match[2], match[1]]));

const chineseLabels = {
  stand: "站立", walk: "行走", run: "奔跑", fly: "飞行", jump: "跳跃",
  prejump: "起跳准备", crouch: "蹲伏", hover: "悬停", bow: "鞠躬",
  dance1: "舞蹈 1", hello: "挥手问候", jumpforjoy: "欢呼",
  laugh_short: "短笑", sit: "坐姿",
};
const filenameOverrides = {
  prejump: "avatar_prejump.bvh",
  jumpforjoy: "avatar_jumpforjoy.bvh",
};
const entries = definitions.map(({ symbol, uuid }) => {
  const name = userMap.get(symbol) ?? nameMap.get(symbol) ?? symbol.replace(/^ANIM_AGENT_/, "").toLowerCase();
  const expectedFile = filenameOverrides[name] ?? `avatar_${name}.bvh`;
  const bvhFile = fs.existsSync(path.join(assetDir, expectedFile)) ? expectedFile : undefined;
  const category = /^express_|_emote$/.test(name)
    ? "expression"
    : /(walk|run|fly|jump|crouch|hover|stand|sit|turn|land|stride)/.test(name)
      ? "locomotion"
      : userMap.has(symbol) ? "gesture" : "viewer";
  return {
    name,
    uuid,
    viewerSymbol: symbol,
    userPlayable: userMap.has(symbol),
    category,
    ...(bvhFile ? { bvhFile } : {}),
    ...(chineseLabels[name] ? { labelZh: chineseLabels[name] } : {}),
    labelEn: name.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
  };
});

const uniqueUuids = new Set(entries.map((entry) => entry.uuid.toLowerCase()));
if (uniqueUuids.size !== entries.length) throw new Error("Duplicate UUID detected in Viewer animation states.");
const type = `/**
 * Generated from Second Life Viewer develop:
 * indra/llcharacter/llanimationstates.cpp (ANIM_AGENT UUID constants and gUserAnimStates).
 * This is a state/UUID catalogue, not a claim that every state has a bundled BVH file.
 */
export interface SlAnimationStateRecord {
  name: string;
  uuid: string;
  viewerSymbol: string;
  userPlayable: boolean;
  category: "locomotion" | "gesture" | "expression" | "viewer";
  bvhFile?: string;
  labelZh?: string;
  labelEn: string;
}

export const SL_ANIMATION_STATE_CATALOG: readonly SlAnimationStateRecord[] = ${JSON.stringify(entries, null, 2)} as const;

export const SL_ANIMATION_STATE_BY_UUID: ReadonlyMap<string, SlAnimationStateRecord> =
  new Map(SL_ANIMATION_STATE_CATALOG.map((entry) => [entry.uuid.toLowerCase(), entry]));

export const SL_ANIMATION_STATE_BY_NAME: ReadonlyMap<string, SlAnimationStateRecord> = (() => {
  const index = new Map<string, SlAnimationStateRecord>();
  for (const entry of SL_ANIMATION_STATE_CATALOG) {
    if (!index.has(entry.name)) index.set(entry.name, entry);
  }
  return index;
})();

export function getSlAnimationStateByUuid(uuid: string): SlAnimationStateRecord | undefined {
  return SL_ANIMATION_STATE_BY_UUID.get(uuid.toLowerCase());
}

export function getSlAnimationStateByName(name: string): SlAnimationStateRecord | undefined {
  return SL_ANIMATION_STATE_BY_NAME.get(name);
}

export function getSlAnimationStatesByName(name: string): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.name === name);
}

export function getBundledSlAnimationStates(): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.bvhFile !== undefined);
}

export function getUnbundledUserSlAnimationStates(): SlAnimationStateRecord[] {
  return SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.userPlayable && entry.bvhFile === undefined);
}
`;
fs.writeFileSync(outputPath, type, "utf8");
console.log(`Generated ${entries.length} animation states (${userMap.size} user-playable, ${entries.filter((entry) => entry.bvhFile).length} BVH files bundled).`);
