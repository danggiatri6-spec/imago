import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InRealmMenuSheet } from "./InRealmMenuSheet";
import { showroomStore } from "../store/useShowroomStore";

const shellSource = readFileSync(resolve(process.cwd(), "src/viewer/ui/SlDesktopShell.tsx"), "utf8");
const runtimeSource = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");
const registerSource = readFileSync(resolve(process.cwd(), "src/services/worldApi.ts"), "utf8");

describe("No client-side Creator self-elevation", () => {
  it("removes the role badge toggle and URL role escalation path", () => {
    expect(shellSource).not.toContain("showroomStore.setRole(");
    expect(runtimeSource).not.toContain('params?.get("role")');
    expect(runtimeSource).not.toContain('urlRole === "creator"');
    expect(registerSource).toContain('role: "player"');
  });

  it("offers a promotion application entry to Players, not to approved Creators", () => {
    showroomStore.setRole("player", false);
    const playerHtml = renderToStaticMarkup(
      <InRealmMenuSheet
        isSignedIn
        uiLanguage="zh-CN"
        onSetLanguage={() => {}}
        onDispatchMenuAction={() => {}}
        onClose={() => {}}
        envFilter="anime-clear"
        onEnvFilterChange={() => {}}
        layoutMode="minimal"
        onLayoutModeChange={() => {}}
        fps={60}
        drawDistance={192}
        lodFactor={2}
        onDrawDistanceChange={() => {}}
        onLodFactorChange={() => {}}
        onApplyForCreator={() => {}}
      />,
    );
    expect(playerHtml).toContain("申请 Creator 提权");
    expect(playerHtml).toContain("PLAYER");

    showroomStore.setRole("creator", false);
    const creatorHtml = renderToStaticMarkup(
      <InRealmMenuSheet
        isSignedIn
        uiLanguage="zh-CN"
        onSetLanguage={() => {}}
        onDispatchMenuAction={() => {}}
        onClose={() => {}}
        envFilter="anime-clear"
        onEnvFilterChange={() => {}}
        layoutMode="minimal"
        onLayoutModeChange={() => {}}
        fps={60}
        drawDistance={192}
        lodFactor={2}
        onDrawDistanceChange={() => {}}
        onLodFactorChange={() => {}}
        onApplyForCreator={() => {}}
      />,
    );
    expect(creatorHtml).not.toContain("申请 Creator 提权");
    expect(creatorHtml).toContain("CREATOR");
  });
});
