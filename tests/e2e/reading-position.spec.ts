// P63 (PL-10, D-023) — the reading position is saved while scrolling and
// restored after a reload.
import { test, expect } from "@playwright/test";
import { DEMO_STUDENT, findMathPamphletId, loginViaUI } from "./utils";

test("the reading position survives a reload", async ({ page }) => {
  await loginViaUI(page, DEMO_STUDENT.email, DEMO_STUDENT.password);
  const pamphletId = await findMathPamphletId(page.request);

  await page.goto(`/#/pamphlet/${pamphletId}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20000 });

  await page.evaluate(() => window.scrollTo({ top: 1600 }));
  await page.waitForTimeout(1500); // debounce is 800ms

  const saved = await page.evaluate(
    (id) => window.localStorage.getItem(`ma.reader.${id}`),
    pamphletId
  );
  expect(saved).not.toBeNull();
  expect(JSON.parse(saved!)).toMatchObject({ percent: expect.any(Number) });

  await page.reload();
  await expect
    .poll(() => page.evaluate(() => window.scrollY), { timeout: 15000 })
    .toBeGreaterThan(500);
});
