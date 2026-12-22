import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

describe("viewer window contrast", () => {
  it("uses a visible header background instead of near-black panels", () => {
    expect(css).toContain("--imago-window-header-bg: rgba(40, 48, 74, 0.98)");
    expect(css).not.toContain("background: #000000");

    expect(css).toMatch(/\.avatar-panel-header,\s*\[data-imago-window-header\]\s*\{[\s\S]*?background: var\(--imago-window-header-bg\)/);
    expect(css).toMatch(/\.sl-floater-header\s*\{[\s\S]*?background: var\(--imago-window-header-bg\)/);
    expect((css.match(/background: var\(--imago-window-header-bg\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(css).not.toContain("--glass-bg-strong: rgba(19, 22, 41, 0.96)");
  });

  it("gives every close ✕ button an explicit high-contrast foreground", () => {
    expect(css).toContain(".avatar-panel-close,");
    expect(css).toContain(".icon-btn,");
    expect(css).toContain("[data-imago-window-close] {");
    expect(css).toMatch(/\.avatar-panel-close,\s*\.icon-btn,\s*\[data-imago-window-close\]\s*\{[\s\S]*?color: #ffffff !important;/);
    expect(css).toMatch(/\.sl-floater-header button\s*\{[\s\S]*?color: #f8fafc;/);
  });
});
