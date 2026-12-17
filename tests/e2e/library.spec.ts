// P61 (PL-06) — library, bookmarks and updates UI on top of the PL-05 APIs.
// Selectors are role/text based (the app ships no data-testid attributes).
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, findMathPamphletId, loginViaUI } from "./utils";

test("a pamphlet can be bookmarked, seen under saved, and un-bookmarked", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const pamphletId = await findMathPamphletId(page.request);

  await page.goto(`/#/pamphlet/${pamphletId}`);
  const title = (await page.getByRole("heading", { level: 1 }).first().textContent())!.trim();

  const bookmark = page.getByRole("button", { name: "بوکمارک کردن" });
  await expect(bookmark).toBeEnabled({ timeout: 20000 });
  await bookmark.click();
  await expect(page.getByRole("button", { name: "حذف بوکمارک" })).toBeVisible();

  await page.goto("/#/saved");
  await expect(page.getByRole("heading", { level: 1, name: "ذخیره‌شده‌ها" })).toBeVisible();
  const row = page.getByRole("list", { name: "بوکمارک‌ها" }).getByRole("listitem").filter({ hasText: title });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: `حذف بوکمارک «${title}»` }).click();
  await expect(row).toHaveCount(0);
});

test("a pamphlet can be added to the library, shows a version badge and an unseen update", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const pamphletId = await findMathPamphletId(page.request);

  await page.goto(`/#/pamphlet/${pamphletId}`);
  const title = (await page.getByRole("heading", { level: 1 }).first().textContent())!.trim();

  const add = page.getByRole("button", { name: "افزودن به کتابخانه" });
  await expect(add).toBeEnabled({ timeout: 20000 });
  await add.click();
  await expect(page.getByRole("button", { name: "در کتابخانه" })).toBeVisible();

  await page.goto("/#/library");
  await expect(page.getByRole("heading", { level: 1, name: "کتابخانهٔ من" })).toBeVisible();
  const row = page.getByRole("list", { name: "جزوه‌های کتابخانه" }).getByRole("listitem").filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row.getByText(/نسخهٔ/)).toBeVisible();

  // Added but not opened yet → it is an unseen change (D-007/D-011).
  await page.goto("/#/updates");
  await expect(page.getByRole("heading", { level: 1, name: "تغییرات کتابخانه" })).toBeVisible();
  await expect(page.getByRole("list", { name: "تغییرات کتابخانه" }).getByRole("listitem").filter({ hasText: title })).toBeVisible();

  await page.goto("/#/library");
  await page
    .getByRole("list", { name: "جزوه‌های کتابخانه" })
    .getByRole("listitem")
    .filter({ hasText: title })
    .getByRole("button", { name: `حذف «${title}» از کتابخانه` })
    .click();
  await expect(page.getByRole("list", { name: "جزوه‌های کتابخانه" }).getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

test("the library asks anonymous visitors to log in", async ({ page }) => {
  await page.goto("/#/library");
  await expect(page.getByText("برای دیدن کتابخانه وارد حساب کاربری شوید")).toBeVisible();
});
