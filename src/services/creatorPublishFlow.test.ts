import { describe, expect, it } from "vitest";
import { createCreatorDemoSession } from "./platformSession";
import { runCreatorPublishPreflight } from "./creatorPublishFlow";

describe("Sprint 4 Frontend creatorPublishFlow", () => {
  it("passes preflight when creator is signed in and within render budget", () => {
    const report = runCreatorPublishPreflight({
      title: "二次元海滨小镇",
      visibility: "public",
      session: createCreatorDemoSession(),
      drawCalls: 64,
      triangles: 78_000,
    });
    expect(report.ready).toBe(true);
    expect(report.status).toBe("published");
  });

  it("blocks publish when not signed in or exceeding mobile draw-call budget", () => {
    const report = runCreatorPublishPreflight({
      title: "测试空间",
      visibility: "private",
      session: null,
      drawCalls: 140,
      triangles: 110_000,
      isMobileTier: true,
    });
    expect(report.ready).toBe(false);
    expect(report.checks.find((c) => c.id === "auth")?.passed).toBe(false);
    expect(report.checks.find((c) => c.id === "visibility")?.passed).toBe(false);
    expect(report.checks.find((c) => c.id === "budget")?.passed).toBe(false);
  });
});
