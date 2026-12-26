// P63 (PL-10, D-023) — the reading position is saved while scrolling and
// restored after a reload. Creates its own long pamphlet so the test does not
// depend on seeded data or on the tab state of a shared pamphlet.
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, loginViaUI } from "./utils";

test("the reading position survives a reload", async ({ page }) => {
  test.setTimeout(90_000); // long content + cold reader chunks on the shared dev server
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);

  const sections = Array.from(
    { length: 30 },
    (_, i) => `## بخش ${i + 1}\n\n${"این پاراگراف برای ایجاد ارتفاع کافی در خواننده تکرار شده است. ".repeat(6)}`
  ).join("\n\n");
  const created = await page.request.post("/api/v1/pamphlets", {
    data: {
      title: `جزوهٔ آزمون موقعیت ${Date.now()}`,
      grade: "دهم",
      subject: "ریاضی",
      teachingMethod: "مفهومی",
      difficulty: "متوسط",
      content: `## مقدمه\n\n${"متن مقدمه. ".repeat(40)}\n\n${sections}`,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };

  // ADR-0024 (P92.2): the reader with no library entry gets 200 { entry: null }, not 404.
  const libraryGets: number[] = [];
  page.on("response", (r) => {
    if (r.request().method() === "GET" && r.url().includes(`/api/v1/library/${id}`)) {
      libraryGets.push(r.status());
    }
  });

  await page.goto(`/#/pamphlet/${id}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".oeg-markdown")).toBeVisible({ timeout: 20000 });
  await expect.poll(() => libraryGets.length, { timeout: 20000 }).toBeGreaterThan(0);
  expect(libraryGets.every((status) => status === 200)).toBe(true);

  await page.evaluate(() => window.scrollTo({ top: 1600 }));
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 10000 }).toBeGreaterThan(0);

  await expect
    .poll(() => page.evaluate((pamphletId) => window.localStorage.getItem(`ma.reader.${pamphletId}`), id), {
      timeout: 10000,
    })
    .not.toBeNull();
  const saved = await page.evaluate((pamphletId) => window.localStorage.getItem(`ma.reader.${pamphletId}`), id);
  expect(JSON.parse(saved!)).toMatchObject({ percent: expect.any(Number) });

  await page.reload();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 15000 }).toBeGreaterThan(500);
});
