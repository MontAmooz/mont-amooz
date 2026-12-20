// P79 — home horizontal card strips: hover lift, shadow and focus ring must
// stay inside the scroll container's visible box at every scroll position.
import { test, expect, type Locator, type Page } from "@playwright/test";

async function measure(card: Locator, scroller: Locator) {
  const scrollerHandle = await scroller.elementHandle();
  return card.evaluate((el, scrollerEl) => {
    const r = el.getBoundingClientRect();
    const s = scrollerEl!.getBoundingClientRect();
    return {
      card: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      // visible box = content + padding area (excludes borders and scrollbars)
      scroller: {
        top: s.top + scrollerEl!.clientTop,
        left: s.left + scrollerEl!.clientLeft,
        bottom: s.top + scrollerEl!.clientTop + scrollerEl!.clientHeight,
        right: s.left + scrollerEl!.clientLeft + scrollerEl!.clientWidth,
      },
      transform: getComputedStyle(el).transform,
      translate: getComputedStyle(el).translate,
    };
  }, scrollerHandle);
}

// Tailwind v4 emits the standalone `translate` property for translate-* utilities.
function translateY(style: string): number {
  if (!style || style === "none") return 0;
  const parts = style.split(/\s+/);
  // `translate: <x> <y> [<z>]`
  if (parts.length < 2) return 0;
  return parseFloat(parts[1]);
}

function translateYFromTransform(transform: string): number {
  if (!transform || transform === "none") return 0;
  const m = transform.match(/^matrix(3d)?\((.+)\)$/);
  if (!m) return NaN;
  const v = m[2].split(",").map((n) => parseFloat(n.trim()));
  return m[1] ? v[13] : v[5];
}

async function assertInsideOnHover(
  page: Page,
  card: Locator,
  scroller: Locator,
  label: string,
  expectedLift: number,
  shadowRight: number,
  shadowBottom: number
) {
  await card.evaluate((el) => el.scrollIntoView({ inline: "center", block: "center" }));
  await page.waitForTimeout(50);
  await card.hover();
  await expect
    .poll(async () => {
      const m = await measure(card, scroller);
      const cssY = translateY(m.translate);
      return cssY !== 0 ? cssY : translateYFromTransform(m.transform);
    }, { timeout: 2000 })
    .toBeCloseTo(-expectedLift, 1);
  await page.waitForTimeout(250);

  const m = await measure(card, scroller);
  const room = 3; // focus-visible:ring-[3px]
  const rightExtent = Math.max(room, shadowRight);
  const bottomExtent = Math.max(room, shadowBottom);
  const diagnostics = `${label} ${JSON.stringify(m)}`;

  expect(m.card.top, `${diagnostics} — card clips above scroller`).toBeGreaterThanOrEqual(
    m.scroller.top + room - 0.5
  );
  expect(m.card.bottom, `${diagnostics} — card clips below scroller`).toBeLessThanOrEqual(
    m.scroller.bottom - bottomExtent + 0.5
  );
  expect(m.card.left, `${diagnostics} — card clips left of scroller`).toBeGreaterThanOrEqual(
    m.scroller.left + room - 0.5
  );
  expect(m.card.right, `${diagnostics} — card clips right of scroller`).toBeLessThanOrEqual(
    m.scroller.right - rightExtent + 0.5
  );

  // move the pointer off the card so the next measurement starts clean
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
}

type Strip = {
  name: string;
  section: string;
  scroller: (section: Locator) => Locator;
  cards: (section: Locator) => Locator;
  expectedLift: number;
  shadowRight: number;
  shadowBottom: number;
};

const STRIPS: Strip[] = [
  {
    name: "interactive lessons",
    section: 'section[aria-label="درس‌های تعاملی"]',
    scroller: (s) => s.locator("div.oeg-scroll").first(),
    cards: (s) => s.locator('a[href^="#/lesson/"]'),
    expectedLift: 4,
    shadowRight: 5,
    shadowBottom: 5,
  },
  {
    name: "top teachers",
    section: "#top-teachers",
    scroller: (s) => s.locator("div.oeg-scroll").first(),
    cards: (s) => s.locator('a[href^="#/user/"]'),
    expectedLift: 2,
    shadowRight: 0,
    shadowBottom: 0,
  },
];

test.describe("home card strips hover clipping", () => {
  for (const width of [1280, 1440]) {
    test(`hovered cards, shadows and focus rings stay inside scrollers at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");

      for (const strip of STRIPS) {
        const section = page.locator(strip.section);
        await section.waitFor({ timeout: 20000 });
        await section.scrollIntoViewIfNeeded();
        const scroller = strip.scroller(section);
        const cards = strip.cards(section);
        await cards.first().waitFor({ timeout: 20000 });
        const count = await cards.count();
        expect(count, `${strip.name} has cards`).toBeGreaterThan(0);

        const indices = [...new Set([0, Math.floor((count - 1) / 2), count - 1])];
        for (const i of indices) {
          await assertInsideOnHover(
            page,
            cards.nth(i),
            scroller,
            `${strip.name}[${i}/${count}] @${width}`,
            strip.expectedLift,
            strip.shadowRight,
            strip.shadowBottom
          );
        }
      }
    });
  }

  test("mobile touch width has no page-level horizontal overflow from strip padding", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page
      .locator('section[aria-label="درس‌های تعاملی"] a[href^="#/lesson/"]')
      .first()
      .waitFor({ timeout: 20000 });
    await page.locator("#top-teachers a").first().waitFor({ timeout: 20000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, "page must not scroll horizontally on mobile").toBeLessThanOrEqual(0);
  });
});
