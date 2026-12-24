// P76 — home search: scroll to #search-results happens only on explicit submit.
import { test, expect, type Page } from "@playwright/test";

const QUERY = "زیست";

function heroForm(page: Page) {
  return page.locator('form[role="search"]').last();
}

function heroInput(page: Page) {
  return page.locator('form[role="search"] input[type="search"]').last();
}

function urlWithQueryRegex(q: string) {
  return new RegExp("#/\\?q=" + encodeURIComponent(q));
}

/** Wait until #search-results is inside the viewport (top in [0, viewport height)),
 * then until the smooth scroll has settled (scrollY stops changing). */
async function waitForResultsScrolledIntoView(page: Page) {
  await page.waitForFunction(() => {
    const el = document.getElementById("search-results");
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.top < window.innerHeight;
  }, null, { timeout: 15000 });
  // smooth scroll: wait until scrollY stops changing (two samples 250ms apart)
  await expect
    .poll(
      async () => {
        const y1 = await page.evaluate(() => window.scrollY);
        await page.waitForTimeout(250);
        const y2 = await page.evaluate(() => window.scrollY);
        return Math.abs(y1 - y2) < 1 ? "stable" : "moving";
      },
      { timeout: 5000 }
    )
    .toBe("stable");
}

test("submit after typing scrolls to #search-results; clear button removes q", async ({ page }) => {
  await page.goto("/");
  const input = heroInput(page);
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.click();
  await input.pressSequentially(QUERY, { delay: 50 });
  // explicit submit: click the hero «جستجو» button (not the debounce path)
  await heroForm(page).locator('button[type="submit"]').click();
  // URL carries q=زیستان
  await expect(page).toHaveURL(urlWithQueryRegex(QUERY));
  // header text matches
  await expect(page.locator("#search-results h2")).toHaveText(`نتایج جست‌وجو برای «${QUERY}»`);
  // count/status line shows the loaded total (N جزوه)
  const status = page.locator('#search-results [aria-live="polite"]');
  await expect(status).toContainText("جزوه", { timeout: 20000 });
  // scroll assertions: #search-results in viewport, scrollY > 0
  await waitForResultsScrolledIntoView(page);
  const box = await page.locator("#search-results").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  expect(box!.y).toBeLessThan(viewportHeight);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  // clear button: q removed from URL, results bar gone, hero input empty
  await page.getByRole("button", { name: "حذف جستجو" }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.locator("#search-results")).toHaveCount(0);
  await expect(heroInput(page)).toHaveValue("");
});

test("typing alone does not scroll", async ({ page }) => {
  await page.goto("/");
  const input = heroInput(page);
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.click();
  await input.pressSequentially(QUERY, { delay: 50 });
  // wait past the debounce + API response
  await expect(page).toHaveURL(urlWithQueryRegex(QUERY), { timeout: 10000 });
  await page.waitForResponse((r) => r.url().includes("/api/v1/pamphlets") && r.url().includes("query="), { timeout: 20000 });
  // bar is rendered (params.q is set) but the page stays at the top
  await expect(page.locator("#search-results")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("direct load of the hash URL with q renders the bar without scrolling", async ({ page }) => {
  await page.goto(`/#/?q=${encodeURIComponent(QUERY)}`);
  await expect(page.locator("#search-results h2")).toHaveText(`نتایج جست‌وجو برای «${QUERY}»`);
  await expect(page.locator("#search-results")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
