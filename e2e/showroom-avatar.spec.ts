import { expect, test } from "@playwright/test";

test.describe("SL Ruth/Roth Showroom base avatars", () => {
  test("loads both real GLBs, validates the shared SL rig, and switches the walk clip", async ({ page }) => {
    const pageErrors: string[] = [];
    const webglErrors: string[] = [];
    const avatarResponses: Array<{ url: string; status: number }> = [];
    page.on("response", (response) => {
      if (response.url().includes("/models/avatars/")) {
        avatarResponses.push({ url: response.url(), status: response.status() });
      }
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /WebGL|shader|GLSL|THREE\.WebGLProgram/i.test(message.text())) {
        webglErrors.push(message.text());
      }
    });

    await page.goto("/showroom?preview=base-body", { waitUntil: "domcontentloaded" });
    await expect(page.locator("canvas")).toBeVisible({ timeout: 20_000 });
    const wearableUpload = page.getByLabel("上传 Rigged 衣服鞋子或头发");
    await expect(wearableUpload).toBeVisible();
    await expect(wearableUpload).toHaveAttribute("accept", ".glb,.gltf,.dae");
    await expect(page.getByText(/SL Ruth \+ AK Mesh Head 已就绪/)).toBeVisible({ timeout: 35_000 });
    const brightnessControl = page.getByLabel("整体亮度");
    const sunDirectionControl = page.getByLabel("日光方向");
    await expect(brightnessControl).toBeVisible();
    await expect(sunDirectionControl).toBeVisible();
    await expect(brightnessControl).toHaveValue("1");
    await expect(sunDirectionControl).toHaveValue("40");
    await brightnessControl.focus();
    await brightnessControl.press("ArrowRight");
    await expect(brightnessControl).toHaveValue("1.05");
    await sunDirectionControl.focus();
    await sunDirectionControl.press("ArrowRight");
    await expect(sunDirectionControl).toHaveValue("45");
    expect(avatarResponses).toContainEqual(expect.objectContaining({
      url: expect.stringContaining("/models/avatars/female-ak-final-sl.glb"),
      status: 200,
    }));
    await expect(page.getByText(/运行时 19\/19/)).toBeVisible();
    await expect(page.getByText(/层级异常 0/)).toBeVisible();

    const gestureSelect = page.locator("select").filter({
      has: page.locator('option[value="walk"]'),
    }).first();
    await gestureSelect.selectOption("walk");
    await expect(gestureSelect).toHaveValue("walk");
    await page.waitForTimeout(500);
    const femaleWalkFrameA = await page.locator("canvas").screenshot();
    await page.waitForTimeout(350);
    const femaleWalkFrameB = await page.locator("canvas").screenshot();
    expect(femaleWalkFrameB.equals(femaleWalkFrameA)).toBe(false);

    // Use the real female SL rig as a skinned wearable fixture. This exercises
    // the base-body target path and verifies that its meshes rebind to the avatar.
    await wearableUpload.setInputFiles("public/models/avatars/female-ak-final-sl.glb");
    await expect(page.getByText(/穿戴绑定结果：/)).toBeVisible({ timeout: 35_000 });
    await expect(page.getByText(/SL Rigged：\d+\/\d+ 骨骼已重绑定/)).toBeVisible();
    await page.waitForTimeout(500);
    const femaleWearableFrameA = await page.locator("canvas").screenshot();
    await page.waitForTimeout(350);
    const femaleWearableFrameB = await page.locator("canvas").screenshot();
    expect(femaleWearableFrameB.equals(femaleWearableFrameA)).toBe(false);

    await page.getByRole("button", { name: "男性 · 178 cm" }).click();
    await expect(page.getByText(/SL Roth \+ AK Mesh Head 已就绪/)).toBeVisible({ timeout: 35_000 });
    expect(avatarResponses).toContainEqual(expect.objectContaining({
      url: expect.stringContaining("/models/avatars/male-ak-final-sl.glb"),
      status: 200,
    }));
    await expect(page.getByText(/男性 178 cm/)).toBeVisible({ timeout: 35_000 });
    await expect(page.getByText(/SL Rigged：\d+\/\d+ 骨骼已重绑定/)).toBeVisible({ timeout: 35_000 });
    await expect(page.getByText(/运行时 19\/19/)).toBeVisible();
    await expect(page.getByText(/层级异常 0/)).toBeVisible();
    await expect(brightnessControl).toHaveValue("1.05");
    await expect(sunDirectionControl).toHaveValue("45");

    await expect(gestureSelect).toHaveValue("walk");
    await page.waitForTimeout(500);
    const maleWalkFrameA = await page.locator("canvas").screenshot();
    await page.waitForTimeout(350);
    const maleWalkFrameB = await page.locator("canvas").screenshot();
    expect(maleWalkFrameB.equals(maleWalkFrameA)).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(webglErrors).toEqual([]);
  });
});
