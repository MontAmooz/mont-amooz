// PL-04 remainder — dark mobile shell (DD-0001 §2/§3, §14 mapping):
// the mobile token block must meet AA contrast, desktop tokens stay light,
// main screens must not keep light-theme utility leftovers, and the
// four-tab bottom-nav logic must match DD-0001 §3.3.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { MOBILE_TABS, mobileNavState } from "@/lib/mobile-nav";

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

function mobileVars(): Record<string, string> {
  const start = css.indexOf("@media (width < 64rem)");
  expect(start, "mobile token block exists").toBeGreaterThan(-1);
  const block = css.slice(start, css.indexOf("\n}\n", start));
  const vars: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars[m[1]] = m[2].toUpperCase();
  }
  return vars;
}

function luminance(hex: string): number {
  const rgb = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(1 + i, 3 + i), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("dark mobile tokens (DD-0001 §2.1 seed values)", () => {
  const vars = mobileVars();

  test("seed palette is present verbatim", () => {
    expect(vars["background"]).toBe("#0B0B0B");
    expect(vars["card"]).toBe("#151515");
    expect(vars["muted"]).toBe("#252525");
    expect(vars["border"]).toBe("#303030");
    expect(vars["foreground"]).toBe("#F1F1EE");
    expect(vars["muted-foreground"]).toBe("#A6A6A0");
    expect(vars["primary"]).toBe("#D98260");
    expect(vars["primary-foreground"]).toBe("#0B0B0B");
  });

  test("text pairs meet WCAG AA on canvas and surface", () => {
    for (const bg of ["background", "card", "muted"]) {
      expect(contrast(vars["foreground"], vars[bg]), `foreground/${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["muted-foreground"], vars[bg]), `muted-foreground/${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(vars["primary-foreground"], vars["primary"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(vars["primary"], vars["background"])).toBeGreaterThanOrEqual(4.5);
  });

  test("status text and focus ring stay visible on dark surfaces", () => {
    expect(contrast(vars["danger"], vars["card"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(vars["success"], vars["card"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(vars["ring"], vars["background"])).toBeGreaterThanOrEqual(3);
  });

  test("desktop root palette is unchanged (light brutalist web, DD-0001 §8)", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf("\n}\n", css.indexOf(":root {")));
    expect(root).toContain("--background: #ffffff");
    expect(root).toContain("--card: #ffffff");
  });

  test("reader markdown colors come from mobile-safe variables", () => {
    expect(css).toContain("color: var(--md-fg)");
    expect(vars["md-fg"]).toBe("#F1F1EE");
    expect(vars["md-soft"]).toBe("#252525");
  });
});

describe("main screens carry no light-theme utility leftovers", () => {
  const MAIN_FILES = [
    "navbar.tsx",
    "bits.tsx",
    "footer.tsx",
    "home-view.tsx",
    "library-views.tsx",
    "pamphlet-view.tsx",
    "pamphlet-card.tsx",
    "related-pamphlets.tsx",
    "courses-view.tsx",
    "sessions-view.tsx",
    "notifications-view.tsx",
    "notification-bell.tsx",
    "mobile-bottom-nav.tsx",
    // P94.6 — the eight public pages the 2026-12-25 audit found unreadable on
    // the dark shell; they use the same tokens now
    "auth-dialog.tsx",
    "welcome-view.tsx",
    "exams-view.tsx",
    "lessons-view.tsx",
    "market-view.tsx",
    "requests-view.tsx",
    "privacy-view.tsx",
    "terms-view.tsx",
  ];
  const BANNED: Array<[RegExp, string]> = [
    [/(?<![\w/-])bg-white(?!['\w/-])/, "bg-white"],
    [/(?<![\w/-])bg-gray-\d/, "bg-gray-"],
    [/(?<![\w/-])text-gray-\d/, "text-gray-"],
    [/(?<![\w/-])border-gray-\d/, "border-gray-"],
    [/(?<![\w/-])divide-gray-\d/, "divide-gray-"],
    [/(?<![\w/-])border-ink(?!['\w/-])/, "border-ink"],
    [/(?<![\w/-])text-ink(?!['\w/-])/, "text-ink"],
  ];

  for (const file of MAIN_FILES) {
    test(`${file} uses design tokens instead of hardcoded light utilities`, () => {
      const src = readFileSync(new URL(`../../src/components/edu/${file}`, import.meta.url), "utf8");
      for (const [pattern, label] of BANNED) {
        expect(src, `${file} still contains ${label}`).not.toMatch(pattern);
      }
    });
  }
});

describe("bottom navigation (DD-0001 §3.3)", () => {
  test("exactly four tabs in RTL order with approved labels and destinations", () => {
    expect(MOBILE_TABS.map((t) => [t.label, t.hash])).toEqual([
      ["خانه", "#/"],
      ["کتابخانه", "#/library"],
      ["دوره‌ها", "#/courses"],
      ["کلاس‌ها", "#/sessions"],
    ]);
  });

  test("active tab follows the route family", () => {
    expect(mobileNavState("home").active).toBe("home");
    expect(mobileNavState("library").active).toBe("library");
    expect(mobileNavState("saved").active).toBe("library");
    expect(mobileNavState("updates").active).toBe("library");
    expect(mobileNavState("courses").active).toBe("courses");
    expect(mobileNavState("course").active).toBe("courses");
    expect(mobileNavState("learn-course").active).toBe("courses");
    expect(mobileNavState("sessions").active).toBe("sessions");
    expect(mobileNavState("session").active).toBe("sessions");
    expect(mobileNavState("exams").active).toBeNull();
  });

  test("navigation is hidden in the reader (pamphlet and its history)", () => {
    expect(mobileNavState("pamphlet").visible).toBe(false);
    expect(mobileNavState("history").visible).toBe(false);
    expect(mobileNavState("home").visible).toBe(true);
    expect(mobileNavState("exams").visible).toBe(true);
  });
});
