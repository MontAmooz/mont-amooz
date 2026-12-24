import { chromium } from "@playwright/test";
import { fileURLToPath } from "url";
import path from "path";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = "file://" + here + "/";
const results = [];

async function run(name, fn) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  try {
    await fn(page);
    if (errors.length) throw new Error("console: " + errors.join(" | "));
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: String(e.message || e) });
  } finally {
    await browser.close();
  }
}
function eq(a, b, label) {
  if (a !== b) throw new Error(`${label || "value"}: expected ${b}, got ${a}`);
}

await run("library: skip link, filter dialog focus return", async (page) => {
  await page.goto(base + "library.html");
  await page.keyboard.press("Tab");
  eq(await page.evaluate(() => document.activeElement.className), "skip", "first tab stop");
  await page.locator("[data-open-filters]").focus();
  await page.keyboard.press("Enter");
  eq(await page.evaluate(() => document.getElementById("filters-dialog").open), true, "dialog open");
  eq(await page.evaluate(() => document.getElementById("filters-dialog").contains(document.activeElement)), true, "focus inside dialog");
  await page.keyboard.press("Escape");
  eq(await page.evaluate(() => document.getElementById("filters-dialog").open), false, "dialog closed");
  eq(await page.evaluate(() => document.activeElement.hasAttribute("data-open-filters")), true, "focus returned");
});

await run("account sheet: keyboard open, focus trap, escape return", async (page) => {
  await page.goto(base + "index.html");
  const trigger = page.locator("[data-open-account]").first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  eq(await page.evaluate(() => document.getElementById("account-sheet").open), true, "sheet open");
  eq(await page.evaluate(() => document.getElementById("account-sheet").contains(document.activeElement)), true, "focus inside sheet");
  await page.keyboard.press("Escape");
  eq(await page.evaluate(() => document.getElementById("account-sheet").open), false, "sheet closed");
  eq(await page.evaluate(() => document.activeElement.hasAttribute("data-open-account")), true, "focus returned to trigger");
});

await run("reader: keyboard TOC, presets, save, visible focus", async (page) => {
  await page.goto(base + "reader.html?pamphlet=p1");
  await page.locator("[data-toggle-toc]").focus();
  await page.keyboard.press("Enter");
  eq(await page.locator("[data-toggle-toc]").getAttribute("aria-expanded"), "true", "toc expanded");
  eq(await page.locator("#reader-layout").evaluate((el) => el.classList.contains("toc-open")), true, "toc class");
  await page.locator("[data-textsize-cycle]").focus();
  await page.keyboard.press("Enter");
  eq(await page.locator("[data-size-label]").innerText(), "۱۷", "preset after one press");
  const save = page.locator(".reader-tools [data-save]");
  await save.focus();
  const before = await save.getAttribute("aria-pressed");
  await page.keyboard.press("Space");
  const after = await save.getAttribute("aria-pressed");
  if (before === after) throw new Error("save did not toggle by keyboard");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  if (outline === "none") throw new Error("no visible focus outline");
});

await run("no positive tabindex on any page", async (page) => {
  for (const f of ["index.html", "library.html", "reader.html?pamphlet=p1", "updates.html", "history.html?pamphlet=p1", "index.html?demo=guest"]) {
    await page.goto(base + f);
    const bad = await page.evaluate(() => [...document.querySelectorAll("[tabindex]")].filter((el) => Number(el.getAttribute("tabindex")) > 0).length);
    eq(bad, 0, "positive tabindex in " + f);
  }
});

const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
