// Perceive the page like a user would: what is visible, what can be pressed,
// what was announced. Everything is read-only except temporary `data-uxprobe`
// attributes used to target elements with real Playwright clicks.
import type { Page } from "playwright";
import type { Snapshot } from "./core";
import { hashString } from "./core";

export async function takeSnapshot(page: Page): Promise<Snapshot> {
  const raw = await page.evaluate(() => {
    const probeAttr = "data-uxprobe";
    let counter = ((window as unknown as { __uxprobeCounter?: number }).__uxprobeCounter ??= 0);
    const nextProbe = (el: Element) => {
      const id = `p${++counter}`;
      el.setAttribute(probeAttr, id);
      return id;
    };
    (window as unknown as { __uxprobeCounter?: number }).__uxprobeCounter = counter;

    const isVisible = (el: Element): boolean => {
      if (el.closest("nextjs-portal")) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
    };

    const accName = (el: Element): string => {
      const aria = el.getAttribute("aria-label");
      if (aria?.trim()) return aria.trim();
      const lb = el.getAttribute("aria-labelledby");
      if (lb) {
        const t = lb
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
          .trim();
        if (t) return t;
      }
      if (el.id) {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l?.textContent?.trim()) return l.textContent.trim();
      }
      const wrap = el.closest("label");
      if (wrap?.textContent?.trim()) return wrap.textContent.trim();
      const ph = el.getAttribute("placeholder");
      if (ph?.trim()) return ph.trim();
      const alt = el.getAttribute("alt") || el.getAttribute("title");
      if (alt?.trim()) return alt.trim();
      const txt = (el as HTMLElement).innerText?.trim();
      if (txt) return txt.slice(0, 90);
      return "";
    };

    const regionOf = (el: Element): "header" | "bottom-nav" | "footer" | "main" | "dialog" | "other" => {
      if (el.closest('[role="dialog"]')) return "dialog";
      if (el.closest("footer")) return "footer";
      const r = el.getBoundingClientRect();
      if (r.top > window.innerHeight - 140 && el.closest("nav")) return "bottom-nav";
      if (el.closest("header")) return "header";
      if (el.closest("main")) return "main";
      return "other";
    };

    const selector = 'a[href], button, input, textarea, select, [contenteditable="true"], [role="button"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="combobox"], [role="switch"], [role="checkbox"]';
    const els = Array.from(document.querySelectorAll(selector)).filter(isVisible);
    const seen = new Set<Element>();
    const controls = [] as Array<{
      probe: string; tag: string; role: string; name: string; href?: string; type?: string;
      disabled: boolean; box: { x: number; y: number; w: number; h: number }; inViewport: boolean;
      region: string; dialog?: string;
    }>;
    const fields = [] as Array<{
      probe: string; tag: string; type: string; name: string; label: string; placeholder: string;
      value: string; required: boolean; invalid: boolean; inDialog: boolean; options?: string[];
    }>;

    for (const el of els) {
      if (seen.has(el)) continue;
      seen.add(el);
      const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute("role") || (tag === "a" ? "link" : tag === "button" ? "button" : tag);
      const name = accName(el);
      const probe = nextProbe(el);
      const disabled = (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true";
      const dialogEl = el.closest('[role="dialog"]');
      const dialogName = dialogEl ? (dialogEl.getAttribute("aria-label") || dialogEl.querySelector("h2,h1")?.textContent?.trim() || "") : undefined;
      controls.push({
        probe, tag, role, name,
        href: el.getAttribute("href") ?? undefined,
        type: el.getAttribute("type") ?? undefined,
        disabled,
        box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        inViewport: r.top < window.innerHeight && r.bottom > 0,
        region: regionOf(el),
        dialog: dialogName,
      });
      if (tag === "input" || tag === "textarea" || tag === "select" || el.getAttribute("role") === "combobox" || el.getAttribute("contenteditable") === "true") {
        const input = el as HTMLInputElement & { isContentEditable?: boolean };
        const labelEl = input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
        const wrapped = el.closest("label");
        // Many fields render a sibling <label> without htmlFor. Climb a few
        // ancestors and take a label only from a wrapper that holds exactly
        // this one form control, so unrelated group labels never leak in.
        let labelText = (labelEl?.textContent || wrapped?.textContent || el.getAttribute("aria-label") || "").trim();
        if (!labelText) {
          let a = el.parentElement;
          for (let depth = 0; a && depth < 4; depth++, a = a.parentElement) {
            const l = a.querySelector("label");
            const controls = a.querySelectorAll("input, textarea, select, [contenteditable='true'], [role='combobox']").length;
            if (l?.textContent?.trim() && controls <= 1) {
              labelText = l.textContent.trim();
              break;
            }
          }
        }
        fields.push({
          probe,
          labelProbe: tag === "input" && (input.type === "radio" || input.type === "checkbox") && el.closest("label") ? nextProbe(el.closest("label")!) : undefined,
          group:
            tag === "input" && (input.type === "radio" || input.type === "checkbox")
              ? input.name || el.closest("fieldset")?.querySelector("legend")?.textContent?.trim().slice(0, 60) || ""
              : undefined,
          tag,
          type: el.getAttribute("contenteditable") === "true" ? "richtext" : tag === "button" ? "select" : (input.type || tag),
          name: input.name || "",
          label: labelText.slice(0, 80),
          placeholder: input.placeholder || el.getAttribute("data-placeholder") || "",
          value: String(el.getAttribute("contenteditable") === "true" ? (el.textContent ?? "") : (input.value ?? "")),
          required: input.required === true || el.getAttribute("aria-required") === "true",
          invalid: el.getAttribute("aria-invalid") === "true",
          inDialog: Boolean(dialogEl),
          options: tag === "select" ? Array.from((el as HTMLSelectElement).options).map((o) => o.text) : undefined,
        });
      }
    }

    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
      .filter(isVisible)
      .map((d) => ({
        name: d.getAttribute("aria-label") || d.querySelector("h2,h1")?.textContent?.trim() || "",
        text: ((d as HTMLElement).innerText || "").slice(0, 800),
        controls: controls.filter((c) => c.region === "dialog" && c.dialog === (d.getAttribute("aria-label") || d.querySelector("h2,h1")?.textContent?.trim() || "")),
      }));

    const listboxOptions = Array.from(document.querySelectorAll('[role="listbox"] [role="option"], [role="menu"] [role="menuitem"], [role="menu"] [role="menuitemradio"]'))
      .filter(isVisible)
      .map((o) => (o as HTMLElement).innerText?.trim().slice(0, 80) || "");

    const alerts = Array.from(document.querySelectorAll('[role="alert"], [data-sonner-toast], [data-radix-toast]'))
      .filter(isVisible)
      .map((a) => (a as HTMLElement).innerText?.trim().slice(0, 300))
      .filter(Boolean);

    const text = ((document.body.innerText || "") as string)
      .split("\n")
      .filter((line) => !/^(Next\.js|Turbopack|Route \(app\)|Build Error|Console Error)/.test(line.trim()))
      .join("\n")
      .trim();

    const h1 = document.querySelector("main h1, h1")?.textContent?.trim() || "";
    const headings = Array.from(document.querySelectorAll("main h2, main h3, h2")).map((h) => h.textContent?.trim() || "").filter(Boolean).slice(0, 20);
    const scrollHeight = document.documentElement.scrollHeight;
    const progress = scrollHeight <= window.innerHeight + 10 ? 1 : Math.min(1, (window.scrollY + window.innerHeight) / scrollHeight);
    const unlabeled = controls.filter((c) => !c.name && ["button", "link", "tab", "menuitem"].includes(c.role)).length;
    const tiny = controls.filter((c) => Math.min(c.box.w, c.box.h) < 24).length;
    const links = controls.filter((c) => c.role === "link").length;
    const buttons = controls.filter((c) => ["button", "tab", "menuitem", "switch", "checkbox"].includes(c.role)).length;

    return {
      url: location.href,
      hash: location.hash || "#/",
      title: document.title,
      h1,
      headings,
      text: text.slice(0, 8000),
      textLength: text.length,
      controls,
      fields,
      dialogs,
      listboxOptions: listboxOptions.filter(Boolean),
      alerts,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
      scroll: { y: Math.round(window.scrollY), progress: Math.round(progress * 100) / 100 },
      counts: { links, buttons, unlabeled, tinyTargets: tiny },
    };
  });

  const fpSource = [
    raw.hash,
    raw.dialogs.map((d) => d.name).join("|"),
    raw.text.replace(/\d+/g, "#").replace(/\s+/g, " ").slice(0, 4000),
    raw.alerts.join("|"),
  ].join("::");

  return { ...raw, at: Date.now(), fingerprint: String(hashString(fpSource)) };
}
