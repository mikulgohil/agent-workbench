import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test("public review at " + width + "px checks the current version, exports history and resets", async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/review/index.html");
    const action = page.locator("#mainAction");
    for (const rule of ["Delivery", "Discount", "Refund"]) {
      await page.getByRole("button", { name: rule, exact: true }).click();
      await expect(action).toHaveText("Run boundary checks");
      await action.click();
      await expect(page.getByRole("status").filter({ hasText: "Approval blocked" })).toBeVisible();
      await expect(action).toHaveText("Try corrected patch");
      await action.click();
      await expect(action).toHaveText("Rerun checks");
      await action.click();
      await expect(action).toHaveText("Approve patch");
      await action.click();
      const [download] = await Promise.all([page.waitForEvent("download"), action.click()]);
      const { readFile } = await import("node:fs/promises");
      const result = JSON.parse(await readFile(await download.path(), "utf8"));
      expect(result.decision).toBe("approved");
      expect(result.history[0].gates[1].status).toBe("failed");
      expect(result.history[1].gates[1].status).toBe("passed");
      await page.getByText("Start over").click();
      await page.getByRole("button", { name: "Reject" }).click();
      await expect(page.getByText("Patch rejected")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
