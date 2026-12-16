import type { TrustedSessionUser, WorldVisibility } from "./platformSession";

export interface CreatorPublishCheck {
  id: "auth" | "metadata" | "visibility" | "budget";
  label: string;
  passed: boolean;
  detail: string;
}

export interface CreatorPublishReport {
  ready: boolean;
  status: "draft" | "published";
  checks: CreatorPublishCheck[];
  publishedAtIso?: string;
}

const PUBLISH_STATE_KEY = "world_creator_publish_state_v1";

export function runCreatorPublishPreflight(params: {
  title: string;
  visibility: WorldVisibility;
  inviteCode?: string;
  session: TrustedSessionUser | null;
  drawCalls: number;
  triangles: number;
  isMobileTier?: boolean;
}): CreatorPublishReport {
  const maxDc = params.isMobileTier ? 95 : 180;
  const maxTris = params.isMobileTier ? 95_000 : 250_000;

  const authPassed =
    Boolean(params.session) &&
    (params.session!.role === "creator" || params.session!.role === "admin" || params.session!.role === "super_admin");
  const metaPassed = params.title.trim().length >= 2;
  const visPassed =
    params.visibility !== "private" ||
    Boolean(params.inviteCode && params.inviteCode.trim().length >= 4);
  const budgetPassed = params.drawCalls <= maxDc && params.triangles <= maxTris;

  const checks: CreatorPublishCheck[] = [
    {
      id: "auth",
      label: "创作者登录态",
      passed: authPassed,
      detail: authPassed
        ? `${params.session!.displayName} (${params.session!.handle})`
        : "请先点击「🔐 平台登录」验证创作者身份",
    },
    {
      id: "metadata",
      label: "世界基础信息",
      passed: metaPassed,
      detail: metaPassed ? `「${params.title.trim()}」` : "世界标题过短",
    },
    {
      id: "visibility",
      label: "可见性策略",
      passed: visPassed,
      detail: visPassed ? `已配置为 ${params.visibility}` : "私密空间需填写至少 4 位邀请码",
    },
    {
      id: "budget",
      label: "渲染性能预算",
      passed: budgetPassed,
      detail: budgetPassed
        ? `${params.drawCalls} DC / ${params.triangles.toLocaleString()} Tris 达标`
        : `超出预算（上限 ${maxDc} DC / ${maxTris.toLocaleString()} Tris）`,
    },
  ];

  const ready = checks.every((c) => c.passed);
  return {
    ready,
    status: ready ? "published" : "draft",
    checks,
    publishedAtIso: ready ? new Date().toISOString() : undefined,
  };
}

export function loadPublishedRecord(worldId: string): { publishedAtIso: string; visibility: WorldVisibility } | null {
  try {
    const raw = globalThis.window?.localStorage?.getItem(PUBLISH_STATE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { publishedAtIso: string; visibility: WorldVisibility }>;
    return map[worldId] ?? null;
  } catch {
    return null;
  }
}

export function savePublishedRecord(
  worldId: string,
  record: { publishedAtIso: string; visibility: WorldVisibility },
): void {
  try {
    const raw = globalThis.window?.localStorage?.getItem(PUBLISH_STATE_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, { publishedAtIso: string; visibility: WorldVisibility }>)
      : {};
    map[worldId] = record;
    globalThis.window?.localStorage?.setItem(PUBLISH_STATE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}
