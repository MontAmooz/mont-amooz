// P8 — pamphlet detail: title/author, the section tabs, version cards, KaTeX.
import { test, expect } from "@playwright/test";
import { DEMO_FOUNDER, apiLogin, findMathPamphletId } from "./utils";

test("detail loads title and author", async ({ page }) => {
  const res = await page.request.get("/api/v1/pamphlets?pageSize=1");
  const { items } = (await res.json()) as { items: Array<{ id: string }> };
  await page.goto(`#/pamphlet/${items[0].id}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/نوشتهٔ/)).toBeVisible();
});

test("detail shows the seven sections/tabs", async ({ page }) => {
  const res = await page.request.get("/api/v1/pamphlets?pageSize=1");
  const { items } = (await res.json()) as { items: Array<{ id: string }> };
  await page.goto(`#/pamphlet/${items[0].id}`);
  for (const tab of ["محتوا", "دریافت", "نسخه‌ها", "نویسندگان و کمک‌کننده‌ها", "بازخوردها", "پیشنهادهای اصلاح", "پرسش و پاسخ"]) {
    await expect(page.getByRole("tab", { name: new RegExp(tab) })).toBeVisible({ timeout: 20000 });
  }
});

test("version cards speak plain language («چه عوض شد؟»)", async ({ page }) => {
  // P104.6 (ADR-0028 §۸): the versions tab renders simple cards — the summary
  // line carries the «چه عوض شد؟» label, the full comparison stays on its page.
  // A fresh pamphlet guarantees an approved v1 (seed forks ship draft-only).
  const cookie = await apiLogin(page.request, DEMO_FOUNDER.email, DEMO_FOUNDER.password);
  const created = await page.request.post("/api/v1/pamphlets", {
    headers: { cookie },
    data: {
      title: `جزوهٔ کارت نسخه E2E ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: "# کارت نسخه\n\nاین جزوه برای آزمون کارت‌های نسخه ساخته شده و بیش از سی نویسه دارد.",
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  await page.goto(`#/pamphlet/${id}`);
  await page.getByRole("tab", { name: /نسخه‌ها/ }).click({ timeout: 20000 });
  const card = page.locator("li").filter({ hasText: /چه عوض شد؟/ }).first();
  await expect(card).toBeVisible({ timeout: 20000 });
  await expect(card.getByText("چه عوض شد؟")).toBeVisible();
  // the comparison lives on its own page, one clear entry point
  await expect(page.getByRole("link", { name: "مقایسهٔ دو نسخه" })).toBeVisible();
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
