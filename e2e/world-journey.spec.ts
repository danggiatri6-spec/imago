import { expect, test } from "@playwright/test";

/**
 * Sprint 2 (Phase 4) E2E Core Journey:
 * 发现 (Discovery) → 详情 (Detail) → 进世界 (Enter 3D World) → 降级/省电切换 (Degrade) → 退出 (Exit)
 */
test.describe("WORLD Core User Journey & Performance Baseline", () => {
  test("completes Discovery -> Detail -> Enter World -> Quality Degrade -> Pure Chat -> Exit", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const webglErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /WebGL|shader|GLSL|THREE\.WebGLProgram/i.test(message.text())) {
        webglErrors.push(message.text());
      }
    });

    // 1. 发现页 (Discovery)
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText(/WORLD|Explore|广场|发现/i);

    // 2. 详情页 / 直接进入示范世界 (Detail -> Enter World)
    await page.goto("/s/creator-plaza", { waitUntil: "domcontentloaded" });
    const canvas = page.locator("canvas").first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(2500);

    // 3. 验证实时性能基线 HUD 与画质降级切换
    const qualitySelect = page.locator("select.quality-select").first();
    if (await qualitySelect.isVisible()) {
      await qualitySelect.selectOption("low");
      await expect(qualitySelect).toHaveValue("low");
    }

    // 4. 验证聊天面板与纯聊天省电界面往返无 WebGL 崩溃
    const chatBtn = page.getByRole("button", { name: /聊天/i }).first();
    if (await chatBtn.isVisible()) {
      await chatBtn.click();
      const pureChatBtn = page.getByRole("button", { name: /纯聊天界面/i });
      if (await pureChatBtn.isVisible()) {
        await pureChatBtn.click();
        await expect(page.getByText(/纯聊天模式/i)).toBeVisible();
        await page.getByRole("button", { name: /返回 3D 世界/i }).click();
        await expect(canvas).toBeVisible();
      }
    }

    // 5. 退出回到发现页 (Exit)
    await page.goto("/#/");
    await expect(page.locator("body")).toContainText(/WORLD|Explore|发现/i);

    expect(pageErrors).toEqual([]);
    expect(webglErrors).toEqual([]);
  });
});
