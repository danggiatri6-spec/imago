import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "../i18n";

const HINT_KEYS = [
  "WASD 移动 · 左键拖拽转镜头 · 滚轮或按 M 切第一人称 · F 切换飞行 · 按 ? 查看全部快捷键",
  "地形雕刻中",
  "按住左键在地面拖拽雕刻（松开自动重算近岸海岸线浪花）",
  "第一人称双眼视角 (Mouselook) · 左键拖拽环顾四周 · WASD 移动 · 滚轮向后或按 M / Esc 退出",
  "自由焦点视角 (Alt-Zoom) · 左键 360° 环绕 · 滚轮特写 · Alt+左键可切换焦点 · 按 Esc 复位跟随",
  "脚本接管机位",
  "可在「镜头控制」切换导演机位 · 按 Esc 复位跟随",
  "自由飞拍 (Flycam) · WASD 飞行 · Q/Space 上升 · C/E 下降 · Shift 加速 · 左键拖拽转向 · 按 Esc 复位",
  "隐藏底部操作提示",
] as const;

const hasChinese = (value: string) => /[一-龥]/.test(value);

describe("viewer onboarding hints localization", () => {
  it("localizes every onboarding hint into English and bilingual mode", () => {
    for (const key of HINT_KEYS) {
      expect(hasChinese(key)).toBe(true);
      const en = translate("en", key);
      expect(hasChinese(en)).toBe(false);
      expect(en).not.toBe(key);

      const bi = translate("bi", key);
      expect(bi).toContain(" / ");
      expect(hasChinese(bi)).toBe(true);
      expect(bi).toContain(en);
    }
  });

  it("does not leave any bare Chinese text inside viewer-hint elements", () => {
    const runtime = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");
    const hintBlocks = runtime.match(/className="viewer-hint"[\s\S]*?<\/div>/g) ?? [];
    expect(hintBlocks.length).toBe(6);

    for (const block of hintBlocks) {
      const bareTextNodes = [...block.matchAll(/>([^<>]+)</g)]
        .map((m) => m[1]!.replace(/\{[^}]*\}/g, "").trim())
        .filter((text) => hasChinese(text));
      expect(bareTextNodes).toEqual([]);
    }
  });
});
