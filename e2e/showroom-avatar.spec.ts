import { expect, test } from "@playwright/test";

test.describe("SL Ruth/Roth Showroom base avatars", () => {
  test("loads both real GLBs, validates the shared SL rig, and switches the walk clip", async ({ page }) => {
    const pageErrors: string[] = [];
    const webglErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /WebGL|shader|GLSL|THREE\.WebGLProgram/i.test(message.text())) {
        webglErrors.push(message.text());
      }
    });

    const femaleAssetPromise = page.waitForResponse(
      (response) => response.url().includes("/models/avatars/female-ak-final-sl.glb"),
      { timeout: 60_000 },
    );
    await page.goto("/showroom", { waitUntil: "domcontentloaded" });
    await expect(page.locator("canvas")).toBeVisible({ timeout: 20_000 });
    const femaleAsset = await femaleAssetPromise;
    expect(femaleAsset.status()).toBe(200);
    await expect(page.getByText(/SL Ruth \+ AK Mesh Head 已就绪/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/运行时 19\/19/)).toBeVisible();
    await expect(page.getByText(/层级异常 0/)).toBeVisible();

    const maleAssetPromise = page.waitForResponse(
      (response) => response.url().includes("/models/avatars/male-ak-final-sl.glb"),
      { timeout: 60_000 },
    );
    await page.getByRole("button", { name: "男性 · 178 cm" }).click();
    const maleAsset = await maleAssetPromise;
    expect(maleAsset.status()).toBe(200);
    await expect(page.getByText(/SL Roth \+ AK Mesh Head 已就绪/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/男性 178 cm/)).toBeVisible();
    await expect(page.getByText(/运行时 19\/19/)).toBeVisible();
    await expect(page.getByText(/层级异常 0/)).toBeVisible();

    const gestureSelect = page.locator("select").filter({
      has: page.locator('option[value="walk"]'),
    }).first();
    await gestureSelect.selectOption("walk");
    await expect(gestureSelect).toHaveValue("walk");
    await page.waitForTimeout(800);

    expect(pageErrors).toEqual([]);
    expect(webglErrors).toEqual([]);
  });
});
