export type RuthMaxVariant = "max" | "maxine" | "maxwell";

export interface RuthMaxPresetSpec {
  id: RuthMaxVariant;
  uri: string;
  name: string;
  labelZh: string;
  description: string;
  license: string;
  repoUrl: string;
}

export const RUTH_MAX_GITHUB_REPO = "RuthAndRoth/Max";
export const RUTH_MAX_GITHUB_BRANCH = "master";
export const RUTH_MAX_GITHUB_URL = "https://github.com/RuthAndRoth/Max";
export const RUTH_MAX_LICENSE = "CC-BY-4.0 (RuthAndRoth Community / Linden Lab UV)";
export const RUTH_MAX_URI_PREFIX = "ruth-max://";

export const RUTH_MAX_PRESETS: readonly RuthMaxPresetSpec[] = [
  {
    id: "max",
    uri: "ruth-max://max",
    name: "RuthAndRoth Max",
    labelZh: "RuthAndRoth Max (内置默认 · SL Bento 开源素体)",
    description: "GitHub RuthAndRoth/Max 标准中性 SL Bento 网格与 BOM UV 骨架",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
  {
    id: "maxine",
    uri: "ruth-max://maxine",
    name: "RuthAndRoth Maxine",
    labelZh: "RuthAndRoth Maxine (女性体态 · SL Bento)",
    description: "RuthAndRoth/Max 女性形变体，兼容 SL BOM 皮肤与 Bento 动作",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
  {
    id: "maxwell",
    uri: "ruth-max://maxwell",
    name: "RuthAndRoth Maxwell",
    labelZh: "RuthAndRoth Maxwell (男性体态 · SL Bento)",
    description: "RuthAndRoth/Max 男性形变体，兼容 SL BOM 皮肤与 Bento 动作",
    license: "CC-BY-4.0",
    repoUrl: RUTH_MAX_GITHUB_URL,
  },
] as const;
