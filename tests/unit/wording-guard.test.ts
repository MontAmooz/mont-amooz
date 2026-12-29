// موج ۱ بازطراحی (P104.3 / ADR-0028 §۵) — گارد واژه‌ها:
// هیچ واژهٔ گیت‌محورِ «فورک»، «ادغام»، «درخواست ادغام»، «کامیت» و متافور
// «گیت‌هاب» روی هیچ سطح کاربر نمی‌آید. برای هر استثنای آینده، فهرست پایین
// گسترش می‌یابد — نه حذفِ تست.
import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "../../src");

/** Files with placeholder/decorative content that never faces the user.
 * Everything else under src/ must keep the clean wording. */
const ALLOWED_FILES = new Set<string>([]);

const FORBIDDEN = ["فورک", "ادغام", "درخواست ادغام", "کامیت", "گیت‌هاب", "گیت‌محور"];

const EXTENSIONS = [".tsx", ".ts"];

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      // the lab is a design presentation, not the service surface
      if (full.includes("lab")) continue;
      yield* walk(full);
    } else if (EXTENSIONS.some((ext) => name.endsWith(ext))) {
      yield full;
    }
  }
}

describe("ADR-0028 §۵ — Persian wording guard", () => {
  test("no Git vocabulary anywhere in the user-facing source", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      if (ALLOWED_FILES.has(file)) continue;
      // API identifiers (MergeRequest, mergedCount, MR_RECEIVED) are code
      // names, not user-facing words — strip them before scanning.
      const text = readFileSync(file, "utf8")
        .replace(/MergeRequest|mergeRequest|mergedCount|MR_RECEIVED|MR_REVIEWED|MR_STATUS_LABELS|MRDetail|MRStatus|totalForks/g, "")
        .replace(/\/\*[\s\S]*?\*\//g, " ") // block comments
        .replace(/\/\/.*/g, " "); // line comments
      for (const word of FORBIDDEN) {
        if (text.includes(word)) offenders.push(`${file}: ${word}`);
      }
    }
    expect(offenders, `Git words leaked into: ${offenders.join(", ")}`).toEqual([]);
  });

  test("the new wording is actually present on the key surfaces", () => {
    const checks: Array<[string, string]> = [
      ["src/components/edu/pamphlet-view.tsx", "ساخت نسخهٔ خودم"],
      ["src/components/edu/pamphlet-view.tsx", "پیشنهاد اصلاح"],
      ["src/components/edu/navbar.tsx", "پیشنهادهای اصلاح"],
      ["src/components/edu/requests-view.tsx", "پیشنهادهای اصلاح"],
      ["src/components/edu/home-view.tsx", "پیشنهاد اصلاح و ثبت سهم"],
      ["src/app/api/v1/pamphlets/[id]/fork/route.ts", "برگرفته از"],
    ];
    for (const [file, phrase] of checks) {
      expect(readFileSync(join(__dirname, "../..", file), "utf8").includes(phrase), `${file} lacks «${phrase}»`).toBe(true);
    }
  });
});
