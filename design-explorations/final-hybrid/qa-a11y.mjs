import { chromium } from "@playwright/test";
import { fileURLToPath } from "url";
import path from "path";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = "file://" + here + "/";
const pages = [
  "index.html",
  "library.html",
  "reader.html?pamphlet=p1",
  "updates.html",
  "history.html?pamphlet=p1",
  "index.html?demo=guest",
  "reader.html?pamphlet=p1&version=5"
];

const browser = await chromium.launch();
const report = [];

for (const file of pages) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.goto(base + file);
  await page.waitForTimeout(250);
  const res = await page.evaluate(() => {
    const out = { page: document.title, issues: [] };
    const html = document.documentElement;
    if (!html.getAttribute("lang")) out.issues.push("html بدون lang");
    if (!html.getAttribute("dir")) out.issues.push("html بدون dir");

    const h1 = [...document.querySelectorAll("h1")];
    if (h1.length !== 1) out.issues.push("تعداد h1: " + h1.length);

    const heads = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => h.offsetParent !== null);
    let prev = 0;
    heads.forEach((h) => {
      const n = Number(h.tagName[1]);
      if (prev && n > prev + 1) out.issues.push("پرش سطح عنوان: " + h.tagName + " «" + h.textContent.trim().slice(0, 24) + "» بعد از h" + prev);
      prev = n;
    });

    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    const dup = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (dup.length) out.issues.push("id تکراری: " + dup.join(", "));

    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
    };
    const nameOf = (el) =>
      (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "").trim();
    [...document.querySelectorAll("button, a[href]")].filter(visible).forEach((el) => {
      if (!nameOf(el)) out.issues.push("کنترل بدون نام: " + el.outerHTML.slice(0, 70));
    });
    [...document.querySelectorAll("input, select, textarea")].filter(visible).forEach((el) => {
      const labelled =
        el.getAttribute("aria-label") ||
        (el.id && document.querySelector('label[for="' + el.id + '"]')) ||
        el.closest("label") ||
        el.getAttribute("aria-labelledby");
      if (!labelled) out.issues.push("فیلد بدون برچسب: " + (el.id || el.name || el.type));
    });

    if (!document.querySelector("main")) out.issues.push("بدون main");
    if (!document.querySelector("header")) out.issues.push("بدون header");
    if (!document.querySelector("nav")) out.issues.push("بدون nav");

    [...document.querySelectorAll("[aria-current]")].forEach((el) => {
      if (!["page", "step", "location", "date", "time", "true"].includes(el.getAttribute("aria-current"))) out.issues.push("aria-current نامعتبر");
    });
    [...document.querySelectorAll("[aria-pressed]")].forEach((el) => {
      if (el.tagName !== "BUTTON") out.issues.push("aria-pressed روی غیردکمه");
    });
    [...document.querySelectorAll("dialog")].forEach((d) => {
      const ref = d.getAttribute("aria-labelledby");
      if (!ref || !document.getElementById(ref)) out.issues.push("دیالوگ بدون نام: " + d.id);
    });

    // approximate contrast audit on visible text nodes
    function parse(s) {
      const m = s.match(/[\d.]+/g);
      if (!m) return { r: 0, g: 0, b: 0, a: 0 };
      return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] };
    }
    function blend(fg, bg) {
      return {
        r: fg.r * fg.a + bg.r * (1 - fg.a),
        g: fg.g * fg.a + bg.g * (1 - fg.a),
        b: fg.b * fg.a + bg.b * (1 - fg.a),
        a: 1
      };
    }
    function bgOf(el) {
      const chain = [];
      let n = el;
      while (n && n !== document.documentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c.a > 0) chain.push(c);
        n = n.parentElement;
      }
      let out = { r: 5, g: 5, b: 5, a: 1 };
      for (let i = chain.length - 1; i >= 0; i--) out = blend(chain[i], out);
      return out;
    }
    function lum(c) {
      const v = [c.r, c.g, c.b].map((x) => {
        x /= 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    }
    function ratio(a, b) {
      const l1 = lum(a), l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    let worst = { ratio: 99, text: "", color: "" };
    [...document.querySelectorAll("body *")].filter(visible).forEach((el) => {
      const direct = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
      if (!direct) return;
      if (el.closest(".sr-only, .skip")) return;
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      if (fg.a === 0) return;
      const bg = bgOf(el);
      const r = ratio(blend(fg, bg), bg);
      const size = parseFloat(cs.fontSize);
      const weight = Number(cs.fontWeight) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const need = large ? 3 : 4.5;
      if (r < worst.ratio) worst = { ratio: +r.toFixed(2), text: direct.slice(0, 30), color: cs.color };
      if (r < need) out.issues.push("کنتراست کم (" + r.toFixed(2) + "): «" + direct.slice(0, 24) + "»");
    });
    out.worstContrast = worst;
    return out;
  });
  report.push(res);
  await page.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
process.exit(report.some((r) => r.issues.length) ? 1 : 0);
