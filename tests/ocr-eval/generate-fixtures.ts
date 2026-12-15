#!/usr/bin/env bun
// P31.9 fixture generator. Renders tests/ocr-eval/fixtures/persian-text.png
// deterministically with sharp from the SVG below (Vazirmatn must be installed;
// the committed PNG is the fixture, so tests never depend on fonts).
//
// Run from the repo root: bun tests/ocr-eval/generate-fixtures.ts
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "fixtures");

// Persian line with a ZWNJ and a Latin formula line. The expected text lives
// next to the fixture in persian-text.expected.md.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="180">
  <rect width="560" height="180" fill="#ffffff"/>
  <text x="280" y="64" text-anchor="middle" font-family="Vazirmatn" font-size="32"
        fill="#111111" direction="rtl">می‌خواهم یاد بگیرم</text>
  <text x="280" y="140" text-anchor="middle" font-family="Vazirmatn" font-size="30"
        fill="#111111">x^2 + y^2 = z^2</text>
</svg>`;

await fs.mkdir(outDir, { recursive: true });
const target = path.join(outDir, "persian-text.png");
const info = await sharp(Buffer.from(svg)).png().toFile(target);
console.log(`wrote ${path.relative(process.cwd(), target)} (${info.width}×${info.height})`);
