// P8 — home: render, search, filters, pagination, upload-CTA hover (5 scenarios).
import { test, expect } from "@playwright/test";

test("home renders with stats and pamphlet cards", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/مُنت‌آموز/);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  // cards live in the browse section; each is an <a href="#/pamphlet/{id}">
  await expect(page.locator('a[href^="#/pamphlet/"]').first()).toBeVisible({
    timeout: 10000,
  });
});

// P91.4 — the hero has one primary action, one quieter secondary and a plain link.
test("hero action hierarchy: one primary, one secondary, a how-it-works link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  const hero = page.locator("section").filter({ has: page.getByRole("heading", { level: 1 }) }).first();
  const primary = hero.locator("button.oeg-hard-shadow");
  await expect(primary).toHaveCount(1);
  await expect(primary).toContainText("بارگذاری جزوه");
  const secondary = hero.getByRole("button", { name: "شروع کنید — رایگان" });
  await expect(secondary).toBeVisible();
  // the quieter secondary has no hard shadow (only the primary carries it)
  expect(await secondary.evaluate((el) => el.className)).not.toContain("oeg-hard-shadow");
  expect(await secondary.evaluate((el) => getComputedStyle(el).boxShadow)).not.toContain("6px 6px");
  // the how-it-works entry is a plain text link, and it scrolls to the section
  const how = hero.getByRole("button", { name: /چطور کار می‌کند/ });
  await expect(how).toBeVisible();
  expect(await how.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
  await how.click();
  await expect.poll(async () => {
    const top = await page.locator("#how-it-works").evaluate((el) => el.getBoundingClientRect().top);
    return top >= -20 && top < 200;
  }, { timeout: 10000 }).toBe(true);
});

// P91.6 — the stats band left the home page; one footer line carries the same numbers.
test("stats band is gone from home; the footer shows one stats line", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator("main").getByRole("region", { name: "آمار پلتفرم" })).toHaveCount(0);
  const line = page.getByRole("contentinfo").locator('[aria-label="آمار پلتفرم"]');
  await expect(line).toBeVisible();
  await expect.poll(async () => (await line.textContent()) ?? "", { timeout: 20000 }).toMatch(/[۰-۹]/);
  for (const label of ["جزوه", "معلم", "آزمون", "دوره"]) {
    await expect(line).toContainText(label);
  }
});

test("search filters results (debounced)", async ({ page }) => {
  await page.goto("/");
  const firstCard = page.locator('a[href^="#/pamphlet/"]').first();
  await firstCard.waitFor({ timeout: 20000 });

  // scope to the browse-section input (the navbar has a same-labeled input).
  // Type with key events so React's onChange fires (fill() can bypass it on
  // search inputs), then let the 300ms debounce drive the URL + refetch.
  const input = page.locator('form[role="search"] input[type="search"]').last();
  await input.click();
  await input.pressSequentially("حسابان", { delay: 50 });
  await page.waitForResponse((r) => r.url().includes("/api/v1/pamphlets") && r.url().includes("query="), { timeout: 20000 });
  const cards = page.locator('a[href^="#/pamphlet/"]');
  await expect.poll(async () => cards.count(), { timeout: 20000 }).toBeLessThan(12);
  expect(await cards.count()).toBeGreaterThan(0);
  // URL carries the query — the observable contract of the debounced search
  await expect(page).toHaveURL(/q=%D8%AD%D8%B3%D8%A7%D8%A8%D8%A7%D9%86/);
});

test("grade filter narrows results", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  // scope to the desktop aside (mobile sheet copy is hidden but present in DOM)
  const aside = page.locator('aside[aria-label]').first();
  // new filter UI: grade is a segmented pill inside a collapsible group (P91.7)
  // arm the listener BEFORE choosing — the refetch can land within milliseconds
  const gradeResp = page.waitForResponse(
    (r) => r.url().includes("/api/v1/pamphlets") && decodeURIComponent(r.url()).includes("grade=دهم"),
    { timeout: 20000 }
  );
  await aside.getByRole("button", { name: /^پایهٔ تحصیلی/ }).click();
  await aside.getByRole("button", { name: "دهم", exact: true }).click();
  await gradeResp;
  await expect(page).toHaveURL(/grade=/);
});

test("pagination navigates pages", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

  const next = page.getByLabel("صفحهٔ بعد");
  await next.waitFor({ timeout: 20000 }); // seed (>12) + shared-DB pamphlets ⇒ 2 pages
  await next.click();
  // user-visible signal: the current-page chip moves to ۲ after the refetch
  await expect(page.locator('nav[aria-label="صفحه‌بندی نتایج"] [aria-current="page"]')).toHaveText(/۲|2/, { timeout: 15000 });
});

test("upload CTA presses on hover and releases on mouse-out", async ({ page }) => {
  await page.goto("/");
  const cta = page.locator("button.oeg-hard-shadow").filter({ hasText: "بارگذاری جزوه" });
  await cta.scrollIntoViewIfNeeded();

  const style = () =>
    cta.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        translate: cs.translate,
        shadow: cs.boxShadow,
        transitionProperty: cs.transitionProperty,
        transitionDuration: cs.transitionDuration,
      };
    });
  const idle = await style();
  expect(idle.translate).toBe("none");
  expect(idle.shadow).toContain("6px 6px");
  // the same transition drives the reverse animation on mouse-out
  expect(idle.transitionProperty).toContain("all");
  expect(idle.transitionDuration).toBe("0.15s");

  await cta.hover();
  await expect.poll(async () => (await style()).translate).toBe("4px 4px");
  await expect.poll(async () => (await style()).shadow).not.toContain("6px 6px");

  // moving the pointer away plays the same transition backwards
  await page.mouse.move(0, 0);
  await expect.poll(async () => (await style()).translate).toBe("none");
  await expect.poll(async () => (await style()).shadow).toContain("6px 6px");
});
