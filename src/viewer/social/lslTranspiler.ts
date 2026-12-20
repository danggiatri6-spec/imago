import {
  buildDefaultExhibitBehaviors,
  detectExhibitPartsFromNames,
  type ExhibitBehaviorConfig,
} from "./exhibitBehaviorSpec";

export interface SlLinkPartManifest {
  link: number;
  name: string;
  pos?: [number, number, number];
  rot?: [number, number, number, number];
  size?: [number, number, number];
  hasPointLight?: number;
  alpha?: number;
}

export interface SlLinksetManifest {
  format: "inrealm-sl-linkset";
  version: number;
  rootName: string;
  primCount: number;
  rootScripts?: string[];
  parts: SlLinkPartManifest[];
}

export interface TranspileReportItem {
  severity: "converted" | "warning" | "unsupported";
  source: string;
  message: string;
}

export interface LslTranspileResult {
  behaviors: ExhibitBehaviorConfig[];
  report: TranspileReportItem[];
  unsupportedApis: string[];
}

const UNSUPPORTED_LSL_APIS: Array<{ api: string; reason: string }> = [
  { api: "llGiveMoney", reason: "涉及支付交易，请改用展品 SL Marketplace 外链购买按钮" },
  { api: "llRequestPermissions", reason: "SL 权限系统在浏览器零脚本模式下不适用" },
  { api: "llInstantMessage", reason: "外部私信不在展厅沙盒中执行" },
  { api: "llHTTPRequest", reason: "出于安全与隐私保护，禁止展品直连第三方外部服务器" },
  { api: "llRezObject", reason: "请改为在 InRealm 场景中预先摆放展品" },
  { api: "llSensor", reason: "可改用区域触发器或点击交互" },
];

/**
 * Safely parses the JSON text printed by `inrealm_exporter.lsl`
 * (automatically stripping surrounding BEGIN/END markers and SL timestamps if present).
 */
export function parseSlLinksetManifest(rawText: string): SlLinksetManifest | null {
  try {
    const start = rawText.indexOf("{");
    const end = rawText.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    const cleaned = rawText
      .slice(start, end + 1)
      .replace(/^\[[^\]]+\]\s*/gm, ""); // strip optional SL chat timestamps
    const parsed = JSON.parse(cleaned) as SlLinksetManifest;
    if (!parsed || !Array.isArray(parsed.parts)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Transpiles an exported SL linkset manifest and optional mod-permitted LSL source
 * into deterministic zero-script InRealm `ExhibitBehaviorConfig[]` + compatibility report.
 */
export function transpileSlToInRealm(input: {
  manifest?: SlLinksetManifest | null;
  lslSource?: string;
}): LslTranspileResult {
  const report: TranspileReportItem[] = [];
  const behaviors: ExhibitBehaviorConfig[] = [];
  const seenKeys = new Set<string>();
  const unsupportedApis: string[] = [];

  const pushBehavior = (b: ExhibitBehaviorConfig, source: string, message: string) => {
    const key =
      b.type === "wind_sway"
        ? `${b.type}:${b.targetMeshNames.join(",")}`
        : b.type === "ambient_sound"
          ? `${b.type}:${b.preset}`
          : `${b.type}:${b.targetMeshName}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    behaviors.push(b);
    report.push({ severity: "converted", source, message });
  };

  // 1) Inspect linkset manifest part names & properties
  if (input.manifest) {
    const partNames = input.manifest.parts.map((p) => p.name);
    const detected = detectExhibitPartsFromNames(partNames);
    const defaults = buildDefaultExhibitBehaviors(detected);
    for (const b of defaults) {
      pushBehavior(b, "linkset-name", `根据部件命名自动映射为 ${b.type}`);
    }

    for (const part of input.manifest.parts) {
      if (part.hasPointLight && part.hasPointLight > 0) {
        pushBehavior(
          {
            type: "light_toggle",
            targetMeshName: part.name,
            defaultOn: true,
            colorHex: "#ffd8a8",
            intensity: 1.5,
            emissiveBoost: 0.75,
          },
          "linkset-param",
          `检测到部件「${part.name}」包含点光源（PRIM_POINT_LIGHT），已启用点击开关灯`,
        );
      }
      if (typeof part.alpha === "number" && part.alpha > 0.05 && part.alpha < 0.92) {
        pushBehavior(
          {
            type: "window_privacy",
            targetMeshName: part.name,
            modes: ["clear", "frosted", "opaque"],
          },
          "linkset-param",
          `检测到部件「${part.name}」含半透明材质（alpha=${part.alpha.toFixed(2)}），已启用三档隐私窗`,
        );
      }
    }

    if (input.manifest.rootScripts?.length) {
      report.push({
        severity: "warning",
        source: "root-scripts",
        message: `检测到根部件脚本线索：${input.manifest.rootScripts.join("、")}（如需精细转译请粘贴您有 mod 权限的源码）`,
      });
    }
  }

  // 2) Inspect optional LSL source code (for creator's own mod scripts)
  const src = input.lslSource?.trim() ?? "";
  if (src) {
    const targetName = input.manifest?.rootName || "Root";

    if (/PRIM_ROT_LOCAL|llSetLocalRot|llSetRot/.test(src)) {
      pushBehavior(
        {
          type: "door_hinge",
          targetMeshName: targetName,
          axis: "y",
          openAngleDeg: 90,
          autoCloseSec: 5,
          soundPreset: "modern_soft",
        },
        "lsl-source",
        "检测到旋转函数（PRIM_ROT_LOCAL / llSetLocalRot），已转译为 door_hinge",
      );
    }

    if (/PRIM_POS_LOCAL|llSetPos/.test(src)) {
      pushBehavior(
        {
          type: "door_slide",
          targetMeshName: targetName,
          axis: "x",
          slideDistanceMeters: 1.1,
          autoCloseSec: 5,
          soundPreset: "slide_glass",
        },
        "lsl-source",
        "检测到局部位移（PRIM_POS_LOCAL / llSetPos），已转译为 door_slide",
      );
    }

    if (/PRIM_POINT_LIGHT|PRIM_GLOW/.test(src)) {
      pushBehavior(
        {
          type: "light_toggle",
          targetMeshName: targetName,
          defaultOn: true,
          colorHex: "#ffd8a8",
          intensity: 1.6,
          emissiveBoost: 0.8,
        },
        "lsl-source",
        "检测到灯光/发光切换（PRIM_POINT_LIGHT / PRIM_GLOW），已转译为 light_toggle",
      );
    }

    if (/llSetAlpha|PRIM_COLOR/.test(src)) {
      pushBehavior(
        {
          type: "window_privacy",
          targetMeshName: targetName,
          modes: ["clear", "frosted", "opaque"],
        },
        "lsl-source",
        "检测到透明度切换（llSetAlpha / PRIM_COLOR），已转译为 window_privacy",
      );
    }

    if (/llSetTexture|PRIM_TEXTURE/.test(src)) {
      pushBehavior(
        {
          type: "texture_variants",
          targetMeshName: targetName,
          label: "外观切换",
          variants: [],
        },
        "lsl-source",
        "检测到贴图切换（llSetTexture / PRIM_TEXTURE），已转译为 texture_variants 框架",
      );
    }

    for (const rule of UNSUPPORTED_LSL_APIS) {
      if (new RegExp(`\\b${rule.api}\\b`).test(src)) {
        unsupportedApis.push(rule.api);
        report.push({
          severity: "unsupported",
          source: rule.api,
          message: `检测到 ${rule.api}：${rule.reason}`,
        });
      }
    }
  }

  return { behaviors, report, unsupportedApis };
}
