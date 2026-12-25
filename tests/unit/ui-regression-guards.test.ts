// Guards for two defects the 2026-12-25 UI verification could only expose in a
// browser: two-column layouts that silently rendered as one column since the
// first release, and Persian words inside mono spans rendered in whatever
// system font the browser picked instead of the brand font.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const src = fileURLToPath(new URL("../../src", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sourceFiles(join(dir, entry.name));
    return /\.tsx$/.test(entry.name) ? [join(dir, entry.name)] : [];
  });
}

const css = readFileSync(join(src, "app/globals.css"), "utf8");

describe("layout utilities", () => {
  test("no grid-cols-[…,…] class — a comma is not a track separator and compiles to an empty rule", () => {
    const offenders = sourceFiles(src)
      .filter((file) => /grid-cols-\[[^\]]*,/.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(src.length + 1));
    expect(offenders).toEqual([]);
  });
});

describe("typography", () => {
  test("the mono stacks list the brand font right behind JetBrains Mono", () => {
    // JetBrains Mono ships no Persian glyphs; Vazirmatn must be next in line.
    const stack = 'var(--font-mono-code), "JetBrains Mono", var(--font-vazir), "Vazirmatn"';
    expect(css).toContain(`--font-mono: ${stack}`);
    expect(css).toMatch(new RegExp(`\\.oeg-mono \\{\\s*font-family: ${stack.replace(/[.*+?^${}()|[\]\\"]/g, "\\$&")}`));
  });
});
