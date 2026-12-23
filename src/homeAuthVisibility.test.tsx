import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "./i18n";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

describe("prominent home sign-in and registration entry", () => {
  it("keeps large high-contrast login and sign-up buttons in the top bar", () => {
    expect(app).toContain('className="topbar-auth-group"');
    expect(app).toContain('className="topbar-auth-login"');
    expect(app).toContain('className="topbar-auth-register"');
    expect(app).toContain('onClick={() => openAuthModal("login")}');
    expect(app).toContain('onClick={() => openAuthModal("register")}');
    expect(app).toContain("<AuthIcon");

    expect(css).toMatch(/\.topbar-auth-login,\s*\.topbar-auth-register\s*\{[\s\S]*?min-height: 42px/);
    expect(css).toMatch(/\.topbar-auth-login,\s*\.topbar-auth-register\s*\{[\s\S]*?font-size: 14\.5px/);
    expect(css).toMatch(/\.topbar-auth-login\s*\{[\s\S]*?background: #f8fafc/);
    expect(css).toMatch(/\.topbar-auth-register\s*\{[\s\S]*?linear-gradient\(135deg/);
  });

  it("adds a first-screen hero account bar with sign-up and login actions", () => {
    const heroIndex = app.indexOf('className="ir-hero"');
    const authBarIndex = app.indexOf('className="ir-hero-auth-bar"');
    const metricsIndex = app.indexOf('className="ir-hero-metrics"');
    expect(heroIndex).toBeGreaterThan(-1);
    expect(authBarIndex).toBeGreaterThan(heroIndex);
    expect(authBarIndex).toBeLessThan(metricsIndex);

    const authBar = app.slice(authBarIndex, metricsIndex);
    expect(authBar).toContain('className="ir-hero-auth-register"');
    expect(authBar).toContain('className="ir-hero-auth-login"');
    expect(authBar).toContain('onClick={() => openAuthModal("register")}');
    expect(authBar).toContain('onClick={() => openAuthModal("login")}');
    expect(authBar).toContain('t("免费注册账号")');
    expect(authBar).toContain('t("已有账号？登录")');

    expect(css).toMatch(/\.ir-hero-auth-bar\s*\{[\s\S]*?border: 1\.5px solid/);
    expect(css).toMatch(/\.ir-hero-auth-register,\s*\.ir-hero-auth-login\s*\{[\s\S]*?min-height: 46px/);
    expect(css).toMatch(/\.ir-hero-auth-register\s*\{[\s\S]*?box-shadow: 0 8px 26px/);
  });

  it("stretches account actions across mobile screens and translates all labels", () => {
    expect(css).toMatch(/@media \(max-width: 640px\)[\s\S]*?\.topbar-auth-group\s*\{[\s\S]*?width: 100%/);
    expect(css).toMatch(/@media \(max-width: 640px\)[\s\S]*?\.ir-hero-auth-register,\s*\.ir-hero-auth-login\s*\{[\s\S]*?width: 100%/);

    const labels = [
      "账号入口",
      "免费注册",
      "加入 InRealm · 免费账号",
      "注册后可保存穿搭、地标与物品栏，解锁创造模式",
      "免费注册账号",
      "已有账号？登录",
    ];
    for (const label of labels) {
      expect(translate("zh-CN", label)).toBe(label);
      expect(translate("en", label)).not.toBe(label);
      expect(translate("bi", label)).toContain(" / ");
    }
  });
});
