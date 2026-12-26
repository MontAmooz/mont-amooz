// UI — responsive header: no overlap, no wrapped labels, no horizontal
// overflow from 360px to 1536px. Below xl (1280px) navigation is in the
// hamburger drawer; at xl+ the four primary links stay in the bar and the
// remaining four destinations sit under «بیشتر».
import { test, expect } from "@playwright/test";

const WIDTHS = [360, 480, 640, 768, 900, 1024, 1100, 1180, 1279, 1280, 1366, 1440, 1536];

test.describe("responsive header", () => {
  test("no overlap, no wrapped labels, no horizontal overflow at any width", async ({ page }) => {
    await page.goto("/");
    await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);

      const m = await page.evaluate(() => {
        const header = document.querySelector("header");
        const row = header?.firstElementChild as HTMLElement | null;
        if (!header || !row) throw new Error("header not found");
        const vw = document.documentElement.clientWidth;

        const visible = (el: Element) => {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          const cs = getComputedStyle(el);
          return cs.display !== "none" && cs.visibility !== "hidden";
        };

        const controls = [...row.querySelectorAll("a, button, form[role='search']")]
          .filter(visible)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              label: (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40),
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
            };
          });

        // A text node split into more than one client rect means its label wrapped.
        const wrapped: string[] = [];
        for (const el of row.querySelectorAll("a, button")) {
          if (!visible(el)) continue;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node = walker.nextNode();
          while (node) {
            const text = node.textContent?.trim();
            const parent = node.parentElement;
            if (text && parent && !parent.closest("svg") && !(parent.className || "").toString().includes("sr-only")) {
              const range = document.createRange();
              range.selectNodeContents(node);
              if (range.getClientRects().length > 1) {
                wrapped.push((el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40));
                break;
              }
            }
            node = walker.nextNode();
          }
        }

        const overlaps: string[] = [];
        for (let i = 0; i < controls.length; i++) {
          for (let j = i + 1; j < controls.length; j++) {
            const a = controls[i];
            const b = controls[j];
            const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (ox > 1 && oy > 1) overlaps.push(`${a.label} <> ${b.label}`);
          }
        }

        const hamburger = row.querySelector('button[aria-label="باز کردن منو"]');
        const nav = row.querySelector('nav[aria-label="ناوبری اصلی"]');
        const search = row.querySelector('form[role="search"]');

        return {
          hScroll: document.documentElement.scrollWidth - vw,
          offscreen: controls.filter((c) => c.left < -0.5 || c.right > vw + 0.5).map((c) => c.label),
          wrapped,
          overlaps,
          hamburger: !!hamburger && visible(hamburger),
          desktopNav: !!nav && visible(nav),
          searchWidth: search ? Math.round(search.getBoundingClientRect().width) : 0,
        };
      });

      expect(m.hScroll, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
      expect(m.offscreen, `offscreen header controls at ${width}px`).toEqual([]);
      expect(m.wrapped, `wrapped header labels at ${width}px`).toEqual([]);
      expect(m.overlaps, `overlapping header controls at ${width}px`).toEqual([]);
      if (width < 1280) {
        expect(m.hamburger, `hamburger visible at ${width}px`).toBe(true);
        expect(m.desktopNav, `desktop nav hidden at ${width}px`).toBe(false);
      } else {
        expect(m.hamburger, `hamburger hidden at ${width}px`).toBe(false);
        expect(m.desktopNav, `desktop nav visible at ${width}px`).toBe(true);
        expect(m.searchWidth, `search width at ${width}px`).toBeGreaterThanOrEqual(180);
      }
    }
  });

  test("all destinations stay reachable: drawer below xl, «بیشتر» at xl+", async ({ page }) => {
    await page.goto("/");
    await page.locator('a[href^="#/pamphlet/"]').first().waitFor({ timeout: 20000 });

    // P91.1: below lg the four primary destinations are the bottom tabs only
    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByLabel("باز کردن منو").click();
    const narrowDrawer = page.locator('[data-slot="sheet-content"]');
    for (const href of ["#/", "#/library", "#/courses", "#/sessions"]) {
      await expect(narrowDrawer.locator(`a[href="${href}"]`)).toBeHidden();
    }
    await page.keyboard.press("Escape");

    // lg–xl: no bottom tabs, so the drawer carries the four primary links again
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.getByLabel("باز کردن منو").click();
    const drawer = page.locator('[data-slot="sheet-content"]');
    for (const href of ["#/", "#/courses", "#/sessions", "#/market", "#/exams", "#/lessons", "#/library", "#/saved", "#/requests"]) {
      await expect(drawer.locator(`a[href="${href}"]`).first()).toBeVisible();
    }
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1280, height: 800 });
    const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
    for (const label of ["جزوه‌ها", "دوره‌ها", "بازارچهٔ تدریس", "آزمون‌ها"]) {
      await expect(nav.getByRole("link", { name: label })).toBeVisible();
    }
    await nav.getByRole("button", { name: "بیشتر" }).click();
    for (const label of ["درس تعاملی", "کتابخانه", "ذخیره‌شده‌ها", "درخواست‌های ادغام"]) {
      await expect(page.getByRole("menuitem", { name: label })).toBeVisible();
    }
    await page.getByRole("menuitem", { name: "درس تعاملی" }).click();
    await expect(page).toHaveURL(/#\/lessons/);
  });
});
