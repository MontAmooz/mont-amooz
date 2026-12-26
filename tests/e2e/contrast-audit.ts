// P94.6 — text-contrast audit that runs inside the page. Shared by
// tests/e2e/contrast.spec.ts. The browser function is self-contained on
// purpose: page.evaluate() serialises its source, so it may not close over
// anything from this module.
import type { Page } from "@playwright/test";

export interface ContrastFailure {
  /** Visible text (trimmed, at most 60 characters); for form controls a «label» description. */
  text: string;
  /** Measured contrast ratio. */
  cr: number;
  /** Required ratio: 4.5 for text, 3 for large text (WCAG 2.2 1.4.3). */
  need: number;
  /** Font size in px. */
  size: number;
  weight: number;
  /** Computed colour of the text element. */
  color: string;
  /** Effective background behind the text (nearest opaque ancestor). */
  bg: string;
  /** Class list of the element (first 120 characters). */
  cls: string;
  /** The painted foreground, composited over the background, as #RRGGBB. */
  fgHex: string;
  /** The effective background as #RRGGBB. */
  bgHex: string;
}

function auditInPage(): ContrastFailure[] {
  // Any CSS colour (rgb, oklab, color-mix…) → sRGB through a 1×1 canvas.
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true })!;
  const toRGBA = (color: string): number[] => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "rgba(0, 0, 0, 0)";
    cx.fillStyle = color;
    if (cx.fillStyle === "rgba(0, 0, 0, 0)" && color !== "rgba(0, 0, 0, 0)") return [0, 0, 0, 0];
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const lum = (c: number[]) =>
    c
      .slice(0, 3)
      .map((v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      })
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: number[], b: number[]) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return +((x + 0.05) / (y + 0.05)).toFixed(2);
  };
  const over = (top: number[], bottom: number[]) =>
    [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  const effBg = (el: Element) => {
    const stack: number[][] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      if (!(e instanceof HTMLElement)) continue;
      const c = toRGBA(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) {
        stack.push(c);
        if (c[3] === 1) break;
      }
    }
    let bg = [255, 255, 255, 1];
    for (const c of stack.reverse()) bg = over(c, bg);
    return bg;
  };
  const opacityOf = (el: Element) => {
    let op = 1;
    for (let e: Element | null = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    return op;
  };
  const rgb = (c: number[]) => "rgb(" + c.slice(0, 3).map(Math.round).join(", ") + ")";
  const hex = (c: number[]) =>
    "#" +
    c
      .slice(0, 3)
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();

  const out: ContrastFailure[] = [];
  const seen = new Set<string>();
  /** Compare one foreground colour against the element's effective background. */
  const check = (label: string, color: string, el: Element, cs: CSSStyleDeclaration) => {
    const fgRaw = toRGBA(color);
    const bg = effBg(el);
    const fgPainted = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * opacityOf(el)], bg);
    const cr = ratio(fgPainted, bg);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
    const need = large ? 3 : 4.5;
    if (cr >= need) return;
    const cls = el instanceof SVGElement ? el.getAttribute("class") ?? "" : el.className;
    const key = label.slice(0, 40) + "|" + color + "|" + rgb(bg);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      text: label.slice(0, 60),
      cr,
      need,
      size: +size.toFixed(1),
      weight: +cs.fontWeight,
      color,
      bg: rgb(bg),
      cls: String(cls).slice(0, 120),
      fgHex: hex(fgPainted),
      bgHex: hex(bg),
    });
  };

  const SKIP_PARENT = ["SCRIPT", "STYLE", "NOSCRIPT", "OPTION"];
  // aria-hidden/inert also hide the page behind an open Radix dialog, so an
  // open dialog is audited on its own.
  const SKIP_INSIDE =
    '[aria-hidden="true"], [inert], nextjs-portal, [data-nextjs-toast], .sr-only, ' +
    "[disabled], [aria-disabled='true'], [data-disabled]";
  const shown = (el: Element, cs: CSSStyleDeclaration) => {
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  // 1. text nodes
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.nodeValue ?? "").trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el || SKIP_PARENT.includes(el.tagName) || el.closest(SKIP_INSIDE)) continue;
    const cs = getComputedStyle(el);
    if (!shown(el, cs)) continue;
    check(text, cs.color, el, cs);
  }

  // 2. form controls — typed text and placeholders are not text nodes
  const CONTROLS =
    "input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])" +
    ":not([type=range]):not([type=color]):not([type=submit]):not([type=button]), textarea";
  for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (el.closest(SKIP_INSIDE)) continue;
    const cs = getComputedStyle(el);
    if (!shown(el, cs)) continue;
    const name = el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.id || el.tagName.toLowerCase();
    check(`«${name}»: typed text`, cs.color, el, cs);
    if ("placeholder" in el && el.placeholder) {
      check(`«${name}»: placeholder`, getComputedStyle(el, "::placeholder").color, el, cs);
    }
  }
  return out;
}

/** Every visible text of the page below WCAG AA — text nodes, typed text and placeholders. */
export async function auditTextContrast(page: Page): Promise<ContrastFailure[]> {
  return page.evaluate(auditInPage);
}
