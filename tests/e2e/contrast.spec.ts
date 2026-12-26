// P94.6 — automated text-contrast guard. The dark mobile shell (below lg)
// flips the design tokens, so a page that still hardcodes a light-palette
// colour renders light text on a light surface there — invisible content that
// no snapshot review reliably catches. This spec walks the public routes and
// the login dialog at 390px (dark shell) and 1440px (light desktop) and fails
// on every text below WCAG AA that is not on the exception list below.
// Exceptions are pairs of {reason, task}: a decision recorded elsewhere, not
// a permission slip — one that stops matching anything fails the spec.
import { test, expect, type Page } from "@playwright/test";
import { auditTextContrast, type ContrastFailure } from "./contrast-audit";

const VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
] as const;

interface Exception {
  /** Viewports the exception applies to (default: both). */
  widths?: number[];
  /** Route hashes the exception applies to (default: any). */
  routes?: RegExp;
  /** Regex against the visible text (form controls report as «label»: typed text). */
  text?: RegExp;
  /** Regex against the element class list. */
  cls?: RegExp;
  /** The painted foreground, composited, as #RRGGBB. */
  fgHex?: string;
  /** The effective background as #RRGGBB. */
  bgHex?: string;
  reason: string;
  task: string;
}

const EXCEPTIONS: Exception[] = [
  // The how-it-works step numerals sit at text-muted-foreground/30 (1.78:1);
  // they are decorative — the heading carries the meaning. Raising them to 3:1
  // visibly changes the card, so this is the owner's call (plan §4-4).
  {
    cls: /text-muted-foreground\/30/,
    reason: "decorative step numerals at /30 alpha; owner decision open",
    task: "P94.10",
  },
  // Desktop brand pairs (1440 only): below lg the same tokens resolve to the
  // dark shell's accessible values, so these pairs fail only on the light
  // theme. The owner decides between darkening the pair and switching the
  // label colour — plan §4-5, task P94.11.
  {
    widths: [1440],
    fgHex: "#DD614C",
    reason: "brand primary used as text on a light surface (3.57:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#FFFFFF",
    bgHex: "#DD614C",
    reason: "white label on the brand primary fill (3.57:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#DAA144",
    reason: "brand gold used as text on a light surface (2.29:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#8A6A24",
    reason: "dark gold ink on a gold tint (≈4.4:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#D97706",
    reason: "amber chip hex on its own tint (≈3.2:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#DC2626",
    reason: "danger chip hex on its own tint (≈3.5:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#16A34A",
    reason: "success chip hex on its own tint (≈3.9:1)",
    task: "P94.11",
  },
  {
    widths: [1440],
    fgHex: "#6B7280",
    bgHex: "#F4F4F5",
    reason: "muted-foreground on the muted fill measures 4.48:1 — a hair under AA",
    task: "P94.11",
  },
];

const PUBLIC_ROUTES = [
  "#/",
  "#/courses",
  "#/exams",
  "#/lessons",
  "#/market",
  "#/library",
  "#/sessions",
  "#/requests",
  "#/privacy",
  "#/terms",
  "#/pamphlet/<pamphletId>",
];

// One frame can catch a transient: a disabled button while its data is still
// loading (disabled:opacity-50) or a toast mid fade-in. The guard is about
// steady state, so a non-empty pass is confirmed once, 1.5s later.
async function steadyState(page: Page): Promise<ContrastFailure[]> {
  const first = await auditTextContrast(page);
  if (first.length === 0) return first;
  await page.waitForTimeout(1500);
  return auditTextContrast(page);
}

function describeFailure(f: ContrastFailure): string {
  return (
    `${f.cr.toFixed(2)} < ${f.need} | ${f.size}px/w${f.weight} | ${f.color} on ${f.bg} ` +
    `| ${f.fgHex}/${f.bgHex} | «${f.text}» | ${f.cls}`
  );
}

function matches(ex: Exception, f: ContrastFailure, route: string, width: number): boolean {
  if (ex.widths && !ex.widths.includes(width)) return false;
  if (ex.routes && !ex.routes.test(route)) return false;
  if (ex.text && !ex.text.test(f.text)) return false;
  if (ex.cls && !ex.cls.test(f.cls)) return false;
  if (ex.fgHex && f.fgHex !== ex.fgHex) return false;
  if (ex.bgHex && f.bgHex !== ex.bgHex) return false;
  return true;
}

async function openAuthDialog(page: Page, width: number): Promise<void> {
  await page.goto("/");
  // at 1280px+ the header carries the button; below it, the drawer does
  if (width >= 1280) {
    await page.getByRole("button", { name: "ورود | ثبت‌نام" }).first().click();
  } else {
    await page.getByRole("button", { name: "باز کردن منو" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "ورود | ثبت‌نام" }).click();
  }
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(400);
}

let pamphletId = "";

test.beforeAll(async ({ request }) => {
  const res = await request.get("/api/v1/pamphlets?pageSize=1");
  expect(res.ok(), "the pamphlet list API answers").toBeTruthy();
  pamphletId = ((await res.json()) as { items?: Array<{ id: string }> }).items?.[0]?.id ?? "";
  expect(pamphletId, "the seed must contain at least one pamphlet").toBeTruthy();
});

for (const vp of VIEWPORTS) {
  test.describe(`contrast @ ${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("public routes meet WCAG AA (or a recorded exception)", async ({ page }) => {
      test.setTimeout(600_000);
      const unexplained: string[] = [];
      const usedExceptions = new Set<number>();

      const audit = async (route: string) => {
        const failures = await steadyState(page);
        for (const f of failures) {
          const hit = EXCEPTIONS.findIndex((ex) => matches(ex, f, route, vp.width));
          if (hit >= 0) {
            usedExceptions.add(hit);
            continue;
          }
          unexplained.push(`${route} @ ${vp.name}px — ${describeFailure(f)}`);
        }
      };

      // one real load, then hash navigation — the SPA re-renders on hashchange,
      // so each route costs a render and a fetch instead of a cold compile
      let first = true;
      for (const route of PUBLIC_ROUTES) {
        const hash = route.replace("<pamphletId>", pamphletId);
        await test.step(hash, async () => {
          if (first) {
            first = false;
            await page.goto("/" + hash);
          } else {
            await page.goto(hash);
          }
          await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
          await page.waitForTimeout(400);
          await audit(hash);
        });
      }

      await test.step("auth dialog", async () => {
        await openAuthDialog(page, vp.width);
        await audit("#auth-dialog");
      });

      // staleness is judged against the exceptions this viewport could use
      const stale = EXCEPTIONS.map((ex, i) =>
        usedExceptions.has(i) || (ex.widths !== undefined && !ex.widths.includes(vp.width))
          ? null
          : `unused: [${ex.task}] ${ex.reason}`
      ).filter(Boolean) as string[];

      expect(
        unexplained,
        `${unexplained.length} unexplained AA failure(s):\n${unexplained.join("\n")}`
      ).toEqual([]);
      expect(
        stale,
        `${stale.length} exception(s) match nothing anymore — delete them from the list:\n${stale.join("\n")}`
      ).toEqual([]);
    });
  });
}

// P94.7 — the signed-in routes are audited with the same method. They are
// checked at 390px only: that is where the shell flips and where the
// light-palette leftovers were unreadable, while at 1440px they share the
// public theme and its recorded exceptions.
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const ACCOUNTS = {
  founder: { email: "montajebii@montamooz.ir", password: "123456" },
  student: { email: "hossein@montamooz.ir", password: "123456" },
} as const;

type Who = keyof typeof ACCOUNTS;
const SIGNED_IN_ROUTES: Array<{ hash: string; who: Who }> = [];

async function cookieFor(who: Who): Promise<string> {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ACCOUNTS[who]),
  });
  expect(res.status, `login as ${who} works`).toBe(200);
  return res.headers.get("set-cookie")!.split(";")[0];
}

async function firstId(path: string, cookie: string): Promise<string> {
  const res = await fetch(`${BASE}/api/v1${path}`, { headers: { cookie } });
  if (!res.ok) return "missing";
  const items = (await res.json() as { items?: Array<{ id: string }> }).items;
  return items?.[0]?.id ?? "missing";
}

test.beforeAll(async () => {
  const founder = await cookieFor("founder");
  const teacher = (await (await fetch(`${BASE}/api/v1/market/teachers`)).json() as { items?: Array<{ id: string; userId?: string }> }).items?.[0];
  const pamphlet = await firstId("/pamphlets?pageSize=1", founder);
  for (const [hash, who] of [
    ["#/welcome", "founder"],
    ["#/profile", "founder"],
    ["#/library", "founder"],
    ["#/saved", "founder"],
    ["#/updates", "founder"],
    ["#/notifications", "founder"],
    ["#/teach", "founder"],
    ["#/teach/analytics", "founder"],
    ["#/wallet", "founder"],
    ["#/ocr", "founder"],
    ["#/create", "founder"],
    ["#/exam/new", "founder"],
    ["#/lesson/new", "founder"],
    ["#/exams?mine=true", "founder"],
    ["#/lessons?mine=true", "founder"],
    ["#/admin", "founder"],
    [`#/pamphlet/${pamphlet}/history`, "founder"],
    [`#/edit/${pamphlet}`, "founder"],
    [`#/request/${await firstId("/merge-requests", founder)}`, "founder"],
    [`#/session/${await firstId("/sessions", founder)}`, "founder"],
    [`#/course/${await firstId("/courses", founder)}`, "founder"],
    [`#/learn/${await firstId("/courses", founder)}`, "founder"],
    [`#/exam/${await firstId("/exams", founder)}`, "founder"],
    [`#/exam/${await firstId("/exams", founder)}/edit`, "founder"],
    [`#/lesson/${await firstId("/interactive-lessons", founder)}`, "founder"],
    [`#/lesson/${await firstId("/interactive-lessons", founder)}/edit`, "founder"],
    [`#/book/${teacher?.id ?? "missing"}`, "founder"],
    [teacher?.userId ? `#/user/${teacher.userId}` : "#/user/missing", "founder"],
    ["#/subject/" + encodeURIComponent("ریاضی"), "founder"],
    ["#/my-learning", "student"],
    ["#/learn", "student"],
    ["#/wallet", "student"],
    ["#/profile", "student"],
  ] as Array<[string, Who]>) {
    SIGNED_IN_ROUTES.push({ hash, who });
  }
});

test.describe("contrast @ 390px — signed-in routes", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("signed-in routes meet WCAG AA (or a recorded exception)", async ({ browser }) => {
    test.setTimeout(1_200_000);
    const unexplained: string[] = [];
    const usedExceptions = new Set<number>();

    for (const who of ["founder", "student"] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: "fa-IR",
        timezoneId: "Asia/Tehran",
      });
      await context.addCookies([{ name: "ma_session", value: (await cookieFor(who)).replace(/^ma_session=/, ""), url: BASE }]);
      // a session restore must not land on the first-login welcome
      await context.addInitScript(() => window.localStorage.setItem("montamooz_welcomed", "1"));
      const page = await context.newPage();
      // a crashing view would audit a broken page — reload once and go on
      let crashed = false;
      page.on("pageerror", () => {
        crashed = true;
      });
      // the first route is a real load; the rest are hash navigations (the SPA
      // re-renders on hashchange), so a cold stack does not recompile per route
      let first = true;
      for (const { hash } of SIGNED_IN_ROUTES.filter((r) => r.who === who)) {
        await test.step(`${who} ${hash}`, async () => {
          if (first) {
            first = false;
            await page.goto("/" + hash, { waitUntil: "domcontentloaded", timeout: 45000 });
          } else {
            await page.goto(hash);
          }
          await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
          await page.waitForTimeout(400);
          if (crashed) {
            crashed = false;
            await page.reload();
            await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
            await page.waitForTimeout(400);
          }
          const failures = await steadyState(page);
          for (const f of failures) {
            const hit = EXCEPTIONS.findIndex((ex) => matches(ex, f, hash, 390));
            if (hit >= 0) {
              usedExceptions.add(hit);
              continue;
            }
            unexplained.push(`${who} ${hash} @ 390px — ${describeFailure(f)}`);
          }
        });
      }
      await context.close();
    }

    // staleness is judged against the exceptions 390px could use
    const stale = EXCEPTIONS.map((ex, i) =>
      usedExceptions.has(i) || (ex.widths !== undefined && !ex.widths.includes(390))
        ? null
        : `unused: [${ex.task}] ${ex.reason}`
    ).filter(Boolean) as string[];

    expect(
      unexplained,
      `${unexplained.length} unexplained AA failure(s):\n${unexplained.join("\n")}`
    ).toEqual([]);
  });
});
