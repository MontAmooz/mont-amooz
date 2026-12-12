// P28 — legal & trust pages: #/terms and #/privacy render, and the footer
// legal links navigate between them. Selectors are role/text based (the app
// ships no data-testid attributes).
import { test, expect } from "@playwright/test";

const DRAFT_NOTICE = "این متن پیش‌نویس است و قبل از افتتاح رسمی باید بازبینی حقوقی شود.";

test("terms page renders (#/terms)", async ({ page }) => {
  await page.goto("/#/terms");
  await expect(page.getByRole("heading", { level: 1, name: "شرایط استفاده" })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText(DRAFT_NOTICE)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "محتوای کاربر و مجوزها" })).toBeVisible();
  await expect(page.getByText("CC BY-SA 4.0").first()).toBeVisible();
});

test("privacy page renders (#/privacy)", async ({ page }) => {
  await page.goto("/#/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "حریم خصوصی" })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText(DRAFT_NOTICE)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "حقوق شما" })).toBeVisible();
  await expect(page.getByText("ma_session").first()).toBeVisible();
});

test("footer legal links navigate to both pages", async ({ page }) => {
  await page.goto("/");
  const legalNav = page.getByRole("navigation", { name: "پیوندهای حقوقی" });
  await legalNav.getByRole("link", { name: "شرایط استفاده" }).click();
  await expect(page).toHaveURL(/#\/terms/, { timeout: 10000 });
  await expect(page.getByRole("heading", { level: 1, name: "شرایط استفاده" })).toBeVisible({
    timeout: 15000,
  });

  await legalNav.getByRole("link", { name: "حریم خصوصی" }).click();
  await expect(page).toHaveURL(/#\/privacy/, { timeout: 10000 });
  await expect(page.getByRole("heading", { level: 1, name: "حریم خصوصی" })).toBeVisible({
    timeout: 15000,
  });
});
