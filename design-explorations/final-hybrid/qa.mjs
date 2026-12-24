import { chromium } from "@playwright/test";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = "file://" + here + "/";
const pages = [
  "index.html",
  "library.html",
  "reader.html?pamphlet=p1",
  "updates.html",
  "history.html?pamphlet=p1",
  "history.html?pamphlet=p5",
  "library.html?demo=error",
  "library.html?demo=empty",
  "library.html?view=saved",
  "index.html?demo=new",
  "index.html?demo=guest",
  "reader.html?pamphlet=p1&version=5"
];
const widths = [320, 360, 390, 430, 768, 1280];

const browser = await chromium.launch();
const results = [];

for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  for (const p of pages) {
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(base + p);
    await page.waitForTimeout(350);
    const info = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const overflowX = document.documentElement.scrollWidth > vw + 1;
      const all = [...document.querySelectorAll("button, a, input, select, summary")].filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
      });
      const small = all
        .map((el) => ({ label: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30), h: Math.round(el.getBoundingClientRect().height) }))
        .filter((x) => x.h < 44);
      return {
        overflowX,
        small: small.slice(0, 12),
        smallCount: small.length,
        tabbar: !!document.querySelector(".tabbar"),
        title: document.title
      };
    });
    results.push({ width: w, page: p, errors, ...info });
    if (w === 390 || w === 1280) {
      fs.mkdirSync(path.join(here, "qa"), { recursive: true });
      await page.screenshot({
        path: path.join(here, "qa", `${w}-${p.replace(/[^a-z0-9]/gi, "-")}.png`),
        fullPage: true
      });
    }
    await page.close();
  }
  await ctx.close();
}
await browser.close();

fs.writeFileSync(path.join(here, "qa", "results.json"), JSON.stringify(results, null, 2));
const summary = {
  runs: results.length,
  failedOverflow: results.filter((r) => r.overflowX).map((r) => `${r.width}:${r.page}`),
  consoleErrorRuns: results.filter((r) => r.errors.length).map((r) => ({ w: r.width, p: r.page, e: r.errors })),
  smallTargetRuns: results.filter((r) => r.smallCount > 0).map((r) => ({ w: r.width, p: r.page, n: r.smallCount, s: r.small }))
};
console.log(JSON.stringify(summary, null, 2));
