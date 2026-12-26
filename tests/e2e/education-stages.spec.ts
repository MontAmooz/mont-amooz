// P77 / ADR-0021 — education stages in the landing filters: the stage pill
// narrows the grade options, shows a toolbar chip and resets incompatible grades.
import { test, expect } from "@playwright/test";

const aside = (page: import("@playwright/test").Page) =>
  page.locator('aside[aria-label="فیلترهای جستجو"]');
const waitCards = async (page: import("@playwright/test").Page) => {
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });
};

test("stage pill narrows grade options and adds a toolbar chip", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const panel = aside(page);
  // متوسطه grades exist before any stage is chosen (P91.7: open the group first)
  await panel.getByRole("button", { name: /^پایهٔ تحصیلی/ }).click();
  await expect(panel.getByRole("button", { name: "دهم", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: /^مقطع تحصیلی/ }).click();
  await panel.getByRole("button", { name: "ابتدایی", exact: true }).click();
  await expect(page).toHaveURL(/stage=/);
  // only ابتدایی grades remain in the grade group
  await expect(panel.getByRole("button", { name: "دوم", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "دهم", exact: true })).toHaveCount(0);
  // summary and toolbar chip reflect the stage
  await expect(panel.getByText(/مقطع ابتدایی/)).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف فیلتر مقطع: ابتدایی" })).toBeVisible();
});

test("changing the stage drops an incompatible grade", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const panel = aside(page);
  await panel.getByRole("button", { name: /^پایهٔ تحصیلی/ }).click();
  await panel.getByRole("button", { name: "هفتم", exact: true }).click();
  await expect(page).toHaveURL(/grade=/);
  await panel.getByRole("button", { name: /^مقطع تحصیلی/ }).click();
  await panel.getByRole("button", { name: "دانشگاهی", exact: true }).click();
  await expect(page).toHaveURL(/stage=/);
  await expect(page).not.toHaveURL(/grade=/);
  await expect(panel.getByRole("button", { name: "کارشناسی", exact: true })).toBeVisible();
});
