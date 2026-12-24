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
    await page.goto(base + "index.html");
    await page.evaluate(() => localStorage.clear());
    await fn(page);
    if (errors.length) throw new Error("console: " + errors.join(" | "));
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: String(e.message || e) });
  } finally {
    await browser.close();
  }
}

function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label || "value"}: expected ${expected}, got ${actual}`);
}
async function count(page, sel) { return page.locator(sel).count(); }

await run("home: continue card, shelf tabs, save, account, text size", async (page) => {
  await page.goto(base + "index.html");
  eq(await count(page, ".continue"), 1);
  if (!(await page.locator(".continue h2").innerText()).includes("مشتق")) throw new Error("continue title missing");
  await page.locator('[data-seg="saved"]').click();
  eq(await count(page, "#shelf-list .shelf-row"), 2, "saved shelf rows");
  const save = page.locator("#shelf-list [data-save]").first();
  eq(await save.getAttribute("aria-pressed"), "true", "saved before");
  await save.click();
  eq(await save.getAttribute("aria-pressed"), "false", "saved after");
  await page.locator("[data-open-account]").first().click();
  if (!(await page.locator("#account-sheet").evaluate((d) => d.open))) throw new Error("account dialog did not open");
  const before = await page.locator("#ts-value").innerText();
  await page.locator('[data-textsize="1"]').click();
  const after = await page.locator("#ts-value").innerText();
  if (before === after) throw new Error("text size did not change");
});

await run("home: new user empty state", async (page) => {
  await page.goto(base + "index.html?demo=new");
  if (!(await page.locator(".continue").innerText()).includes("هنوز مطالعه")) throw new Error("empty continue missing");
  await page.locator('[data-seg="saved"]').click();
  if (!(await page.locator("#shelf-list").innerText()).includes("هنوز")) throw new Error("empty shelf missing");
});

await run("library: search, filters, apply, clear, sort, saved view", async (page) => {
  await page.goto(base + "library.html");
  eq(await count(page, ".p-item"), 7, "all items");
  await page.locator("#lib-search").fill("ریاضی");
  eq(await count(page, ".p-item"), 2, "math search");
  await page.locator(".search-clear").click();
  eq(await count(page, ".p-item"), 7, "cleared search");
  await page.locator("[data-open-filters]").click();
  await page.locator('[data-opt="grade"][data-value="دهم"]').click();
  await page.locator("[data-apply-filters]").click();
  eq(await count(page, '#active-filters .af[data-clear="grade"]'), 1, "active filter chip");
  eq(await count(page, ".p-item"), 2, "grade filter");
  await page.locator("[data-clear-all]").first().click();
  eq(await count(page, ".p-item"), 7, "clear all");
  await page.selectOption("#sort", "rating");
  const firstTitle = await page.locator(".p-item .p-title").first().innerText();
  if (!firstTitle.includes("هندسه")) throw new Error("rating sort first item: " + firstTitle);
  await page.goto(base + "library.html?view=saved");
  eq(await count(page, ".p-item"), 2, "saved view");
});

await run("library: error and empty states", async (page) => {
  await page.goto(base + "library.html?demo=error");
  eq(await count(page, ".error-box"), 1, "error box");
  await page.goto(base + "library.html?demo=empty");
  eq(await count(page, ".empty"), 1, "empty box");
});

await run("reader: version notice, size, TOC, scroll progress, back", async (page) => {
  await page.goto(base + "reader.html?pamphlet=p1");
  eq(await count(page, "#new-version-notice"), 1, "version notice");
  await page.locator("[data-textsize-cycle]").click();
  eq(await page.locator("[data-size-label]").innerText(), "۱۷", "text size label");
  await page.locator("[data-toggle-toc]").click();
  if (!(await page.locator("#reader-layout").evaluate((el) => el.classList.contains("toc-open")))) throw new Error("toc did not open");
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(250);
  const w = await page.locator("#reader-progress").evaluate((el) => el.style.getPropertyValue("--p"));
  if (!w || w === "0%") throw new Error("progress did not move: " + w);
  await page.locator("[data-reader-back]").click();
  await page.waitForTimeout(200);
  if (!page.url().includes("library.html")) throw new Error("back fallback: " + page.url());
});

await run("updates: mark all as seen", async (page) => {
  await page.goto(base + "updates.html");
  if (!(await page.locator("[data-mark-all]").count())) throw new Error("mark all missing");
  await page.locator("[data-mark-all]").click();
  if (!(await page.locator("#toast").innerText()).includes("دیده‌شده")) throw new Error("toast missing");
  await page.locator('[data-updates-filter="unseen"]').click();
  if (!(await page.locator("#updates-list").innerText()).includes("نمانده")) throw new Error("unseen empty missing");
});

await run("history: versions, compare, no-history empty", async (page) => {
  await page.goto(base + "history.html?pamphlet=p1");
  eq(await count(page, ".tl-item"), 5, "versions");
  const before = await page.locator("#diff").innerText();
  await page.selectOption("#from-version", "1");
  await page.selectOption("#to-version", "3");
  const after = await page.locator("#diff").innerText();
  if (before === after) throw new Error("diff did not change");
  await page.goto(base + "history.html?pamphlet=p5");
  if (!(await page.locator(".empty").innerText()).includes("تاریخچه")) throw new Error("no-history empty missing");
});

await run("versions: pending never replaces published", async (page) => {
  await page.goto(base + "history.html?pamphlet=p1");
  const facts = await page.locator(".version-facts").innerText();
  if (!facts.includes("v۴") || !facts.includes("v۵")) throw new Error("version facts: " + facts);
  const opts = await page.locator("#from-version option").evaluateAll((os) => os.map((o) => o.value));
  eq(opts.join(","), "4,3,2,1", "published compare options");
  if (!(await page.locator(".timeline").innerText()).includes("در انتظار بازبینی")) throw new Error("pending state missing");
  await page.goto(base + "reader.html?pamphlet=p1&version=5");
  const reader = await page.locator(".reader-content").innerText();
  if (!reader.includes("منتشر نشده")) throw new Error("blocked notice missing");
  eq(await count(page, "#s1"), 0, "blocked version content");
});

await run("reader: four text presets cycle", async (page) => {
  await page.goto(base + "reader.html?pamphlet=p1");
  const values = [];
  for (let i = 0; i < 4; i++) {
    await page.locator("[data-textsize-cycle]").click();
    values.push(await page.locator("[data-size-label]").innerText());
  }
  eq(values.join(","), "۱۷,۱۹,۱۳,۱۵", "preset cycle");
});

await run("reader: anchor restore and fallback notice", async (page) => {
  await page.goto(base + "index.html");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("mont_living_library_v2", JSON.stringify({ positions: { p1: { sectionId: "s2", sectionIndex: 1, offset: 40, version: 4 } } }));
  });
  await page.goto(base + "reader.html?pamphlet=p1");
  await page.waitForTimeout(450);
  const y1 = await page.evaluate(() => window.scrollY);
  if (y1 < 100) throw new Error("position not restored: " + y1);
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("mont_living_library_v2"));
    raw.positions = { p1: { sectionId: "gone-section", sectionIndex: 1, offset: 40, version: 4 } };
    localStorage.setItem("mont_living_library_v2", JSON.stringify(raw));
  });
  await page.goto(base + "reader.html?pamphlet=p1");
  await page.waitForTimeout(450);
  eq(await count(page, ".position-note"), 1, "fallback note");
  const y2 = await page.evaluate(() => window.scrollY);
  if (y2 < 50) throw new Error("fallback did not scroll: " + y2);
});

await run("updates: only library pamphlets", async (page) => {
  await page.goto(base + "updates.html");
  const text = await page.locator("#updates-list").innerText();
  if (text.includes("عربی ۳")) throw new Error("non-library pamphlet shown");
  if (!text.includes("مشتق")) throw new Error("library update missing");
});

await run("guest: temporary library and transfer", async (page) => {
  await page.goto(base + "index.html?demo=guest");
  if (!(await page.locator(".guest-banner").isVisible())) throw new Error("guest banner missing");
  await page.locator('[data-seg="saved"]').click();
  eq(await count(page, "#shelf-list .shelf-row"), 2, "guest saved");
  await page.locator("[data-open-account]").first().click();
  if (!(await page.locator("#account-sheet").innerText()).includes("مهمان")) throw new Error("guest sheet missing");
  await page.locator("#account-sheet [data-login]").click();
  await page.waitForTimeout(150);
  if (await page.locator(".guest-banner").count()) throw new Error("guest banner still present");
  const toast = await page.locator("#toast").innerText();
  if (!toast.includes("تکراری")) throw new Error("transfer toast: " + toast);
  await page.locator('[data-seg="saved"]').click();
  eq(await count(page, "#shelf-list .shelf-row"), 3, "merged saved");
});

await run("offline: banner and cached-reader label", async (page) => {
  await page.goto(base + "reader.html?pamphlet=p1");
  eq(await page.locator("#offline-banner").isVisible(), false, "banner before");
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  eq(await page.locator("#offline-banner").isVisible(), true, "banner offline");
  eq(await page.locator("[data-source-label]").innerText(), "آفلاین", "source label");
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  eq(await page.locator("#offline-banner").isVisible(), false, "banner online");
});

await run("navigation: home tab to library and back", async (page) => {
  await page.goto(base + "index.html");
  await page.locator('.tab[data-nav="library"]').click();
  await page.waitForURL(/library\.html/);
  await page.locator('.tab[data-nav="home"]').click();
  await page.waitForURL(/index\.html/);
});

const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
