// P78 — landing filter UX: grouped pills/chips, grade→subject cascade,
// active summary, per-group clear, mobile sheet, overflow checks.
import { test, expect } from "@playwright/test";

const waitCards = async (page: import("@playwright/test").Page) => {
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });
};

/** P91.7 — filter groups are collapsed unless they hold an active value. */
const openGroup = async (
  scope: import("@playwright/test").Locator,
  label: string
) => {
  await scope.getByRole("button", { name: new RegExp(`^${label}`) }).click();
};

test("groups start collapsed unless active; the disclosure toggles", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const aside = page.locator('aside[aria-label="فیلترهای جستجو"]');
  for (const label of ["مقطع تحصیلی", "پایهٔ تحصیلی", "درس", "روش تدریس", "سطح جزوه"]) {
    await expect(aside.getByRole("button", { name: new RegExp(`^${label}`) })).toHaveAttribute("aria-expanded", "false");
  }
  // chips are not rendered while the group is closed
  await expect(aside.getByRole("button", { name: "دهم", exact: true })).toHaveCount(0);
  await openGroup(aside, "پایهٔ تحصیلی");
  await expect(aside.getByRole("button", { name: /^پایهٔ تحصیلی/ })).toHaveAttribute("aria-expanded", "true");
  await expect(aside.getByRole("button", { name: "دهم", exact: true })).toBeVisible();
  // a deep link with an active filter opens its group
  await page.goto("/#/?grade=دهم");
  await waitCards(page);
  await expect(aside.getByRole("button", { name: /^پایهٔ تحصیلی/ })).toHaveAttribute("aria-expanded", "true");
  await expect(aside.getByRole("button", { name: "دهم", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("grade pill narrows subject options (فیزیک disabled) and summary shows grade", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const aside = page.locator('aside[aria-label="فیلترهای جستجو"]');
  await openGroup(aside, "پایهٔ تحصیلی");
  await aside.getByRole("button", { name: "هفتم", exact: true }).click();
  await expect(page).toHaveURL(/grade=/);
  await openGroup(aside, "درس");
  // grade هفتم is متوسطه first cycle: علوم covers the split sciences
  await expect(aside.getByRole("button", { name: "فیزیک", exact: true })).toBeDisabled();
  await expect(aside.getByRole("button", { name: "دینی", exact: true })).toBeEnabled();
  // summary shows the grade and the cascade note under it
  await expect(aside.getByText("پایه هفتم", { exact: true })).toBeVisible();
  await expect(aside.getByText(/مقطع: متوسطه/).first()).toBeVisible();
  // consequence helper under the subject group
  await expect(aside.getByText(/درس‌های سازگار با پایه هفتم/).first()).toBeVisible();
});

test("selecting an incompatible subject then a grade resets the subject", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const aside = page.locator('aside[aria-label="فیلترهای جستجو"]');
  await openGroup(aside, "درس");
  await aside.getByRole("button", { name: "فیزیک", exact: true }).click();
  await expect(page).toHaveURL(/subject=/);
  await openGroup(aside, "پایهٔ تحصیلی");
  await aside.getByRole("button", { name: "هفتم", exact: true }).click();
  await expect(page).toHaveURL(/grade=/);
  // subject=فیزیک must be dropped by the cascade
  await expect(page).not.toHaveURL(/subject=/);
  // the reason stays on screen until the grade that caused it changes
  await expect(aside.getByText(/سازگار نیست و حذف شد/)).toBeVisible();
  // فیزیک is disabled in the subject group after the grade is set
  await expect(aside.getByRole("button", { name: "فیزیک", exact: true })).toBeDisabled();
  // clearing the grade from the toolbar hides the now-stale notice
  await page.getByRole("button", { name: "حذف فیلتر پایه: هفتم" }).click();
  await expect(aside.getByText(/سازگار نیست و حذف شد/)).toBeHidden();
});

test("active summary and toolbar chips reflect choices", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const aside = page.locator('aside[aria-label="فیلترهای جستجو"]');
  await openGroup(aside, "پایهٔ تحصیلی");
  await aside.getByRole("button", { name: "دهم", exact: true }).click();
  await openGroup(aside, "درس");
  await aside.getByRole("button", { name: "ریاضی", exact: true }).click();
  await openGroup(aside, "روش تدریس");
  await aside.getByRole("button", { name: "جمع‌بندی", exact: true }).click();
  await openGroup(aside, "سطح جزوه");
  await aside.getByRole("button", { name: "متوسط", exact: true }).click();
  // summary sentence
  await expect(aside.getByText("پایه دهم · ریاضی · جمع‌بندی · متوسط")).toBeVisible();
  // a real count with Persian digits, not the «…» loading placeholder
  await expect(aside.getByText(/نتایج: [۰-۹٬]+ جزوه/).first()).toBeVisible();
  // toolbar chips for each active filter
  await expect(page.getByRole("button", { name: "حذف فیلتر پایه: دهم" })).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف فیلتر درس: ریاضی" })).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف فیلتر روش: جمع‌بندی" })).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف فیلتر سطح: متوسط" })).toBeVisible();
});

test("clearing via the toolbar chip removes the filter", async ({ page }) => {
  await page.goto("/");
  await waitCards(page);
  const aside = page.locator('aside[aria-label="فیلترهای جستجو"]');
  await openGroup(aside, "پایهٔ تحصیلی");
  await aside.getByRole("button", { name: "دهم", exact: true }).click();
  await expect(page).toHaveURL(/grade=/);
  // the toolbar chip above the results is the second clear path
  await page.getByRole("button", { name: "حذف فیلتر پایه: دهم" }).click();
  await expect(page).not.toHaveURL(/grade=/);
  await expect(aside.getByText("هیچ فیلتری انتخاب نشده")).toBeVisible();
});

test("mobile viewport opens the filters sheet and applies the cascade", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitCards(page);
  await page.getByRole("button", { name: "فیلترها" }).first().click();
  const sheet = page.locator('[data-slot="sheet-content"]');
  await expect(sheet).toBeVisible({ timeout: 20000 });
  // footer with the result count stays inside the viewport
  const footer = sheet.getByRole("button", { name: /مشاهدهٔ نتایج \(/ });
  await expect(footer).toBeVisible();
  const footerBox = await footer.boundingBox();
  expect(footerBox).not.toBeNull();
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(844);
  // grade pills inside the sheet (the group starts collapsed)
  await openGroup(sheet, "پایهٔ تحصیلی");
  await sheet.getByRole("button", { name: "هفتم", exact: true }).click();
  // فیزیک is disabled with grade هفتم inside the sheet too
  await openGroup(sheet, "درس");
  await expect(sheet.getByRole("button", { name: "فیزیک", exact: true })).toBeDisabled();
  await expect(page).toHaveURL(/grade=/);
});

test("no horizontal overflow and a bounded sidebar at 1280 and 1440", async ({ page }) => {
  // one navigation: the second width is measured by resizing (a second cold
  // page load can eat the whole test timeout on the ephemeral dev server)
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitCards(page);
  const panel = page.locator('aside[aria-label="فیلترهای جستجو"] > div');
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // the taller pill panel must scroll inside the sticky sidebar, not run past the viewport
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeLessThanOrEqual(900);
    expect(await panel.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    const clearAll = panel.getByRole("button", { name: "حذف فیلترها" });
    await clearAll.scrollIntoViewIfNeeded();
    await expect(clearAll).toBeVisible();
  }
});
