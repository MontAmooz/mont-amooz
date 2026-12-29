// P8 — pamphlet detail: title/author, 5 tabs, KaTeX math (3 scenarios).
import { test, expect } from "@playwright/test";
import { findMathPamphletId } from "./utils";

test("detail loads title and author", async ({ page }) => {
  const res = await page.request.get("/api/v1/pamphlets?pageSize=1");
  const { items } = (await res.json()) as { items: Array<{ id: string }> };
  await page.goto(`#/pamphlet/${items[0].id}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/نوشتهٔ/)).toBeVisible();
});

test("detail shows the six tabs", async ({ page }) => {
  const res = await page.request.get("/api/v1/pamphlets?pageSize=1");
  const { items } = (await res.json()) as { items: Array<{ id: string }> };
  await page.goto(`#/pamphlet/${items[0].id}`);
  for (const tab of ["محتوا", "تاریخچه", "مشارکت‌کنندگان", "بازخوردها", "پیشنهادهای اصلاح", "پرسش و پاسخ"]) {
    await expect(page.getByRole("tab", { name: new RegExp(tab) })).toBeVisible({ timeout: 20000 });
  }
});

test("KaTeX math renders as MathML/KaTeX, not raw $$", async ({ page }) => {
  // The detail page may land on the attachments tab (ADR-0012 PDF-first rule)
  // and the content route can be slow to compile on a cold CI server, so open
  // the content tab explicitly and allow a longer render budget.
  test.setTimeout(120000);
  const id = await findMathPamphletId(page.request);
  await page.goto(`#/pamphlet/${id}`);
  await page.getByRole("tab", { name: /محتوا/ }).click();
  const katex = page.locator(".katex").first();
  await expect(katex).toBeVisible({ timeout: 45000 });
  const body = await page.locator("main").innerText();
  expect(body).not.toContain("$$f'(x)");
});
