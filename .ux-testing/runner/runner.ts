// One persona × one scenario × one repeat = one real browser session.
// Records every decision, what changed, console/network errors, screenshots
// and timings into a RunRecord (JSON) on disk.
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import fs from "node:fs";
import path from "node:path";
import type { FrictionEvent, MentalModel, Persona, RunRecord, Scenario, Snapshot, StepRecord } from "./core";
import { hashString, mulberry32, norm, overlap, sleep, tokens } from "./core";
import { takeSnapshot } from "./snapshot";
import { buildThought, decide, decisionLabel, isAuthDialog, newState, resolveData, type RunState } from "./policy";

export interface RunSpec {
  runId: string;
  persona: Persona;
  scenario: Scenario;
  repeat: number;
  seed: number;
  baseUrl: string;
  evidenceRoot: string;
  warmRoutes: Set<string>;
  headless?: boolean;
}

interface NetEvent { url: string; status?: number; failure?: string; at: number }
interface LogEvent { text: string; at: number }

const JARGON = ["فورک", "MR", "merge", "OCR", "Git", "کامیت", "درفت", "ورژن", "نسخه", "API", "دپلوی"];

export async function launchBrowser(headless = true): Promise<Browser> {
  return chromium.launch({ headless });
}

export async function runOne(browser: Browser, spec: RunSpec): Promise<RunRecord> {
  const { persona, scenario, repeat, seed, baseUrl, warmRoutes } = spec;
  const rng = mulberry32(seed);
  const ts = `${Date.now()}-${repeat}`;
  const data = resolveData(scenario, ts);
  const runDir = path.join(spec.evidenceRoot, spec.runId);
  fs.mkdirSync(runDir, { recursive: true });

  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const consoleErrors: LogEvent[] = [];
  const pageErrors: LogEvent[] = [];
  const netFailures: NetEvent[] = [];
  const steps: StepRecord[] = [];
  const friction: FrictionEvent[] = [];
  const screenshots: string[] = [];
  const warm = warmRoutes;
  const state: RunState = newState(rng() < 0.35 + persona.exploration.searchFirst * 0.6, Boolean(scenario.preAuth));
  const dialogNames = new Set<string>();

  const context = await browser.newContext({
    viewport: persona.device.viewport,
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    hasTouch: persona.device.hasTouch,
    isMobile: Boolean(persona.device.mobile),
    colorScheme: "light",
    reducedMotion: persona.accessibility.zoom > 1 ? "reduce" : "no-preference",
  });
  let outcomeReason = "";

  try {
    if (scenario.preAuth) {
      const res = await context.request.post(`${baseUrl}/api/v1/auth/login`, {
        data: scenario.preAuth,
        headers: { "X-Forwarded-For": `10.${Math.floor(rng() * 250)}.${Math.floor(rng() * 250)}.${Math.floor(rng() * 250)}` },
      });
      if (res.status() !== 200) {
        outcomeReason = `preauth_failed_${res.status()}`;
        return errorRecord(spec, runDir, startedAt, t0, outcomeReason);
      }
    }

    const page = await context.newPage();
    if (persona.network !== "normal" || scenario.networkOverride === "slow3g") {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 400,
        downloadThroughput: 50 * 1024,
        uploadThroughput: 20 * 1024,
      });
    }

    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push({ text: m.text().slice(0, 500), at: Date.now() });
    });
    page.on("pageerror", (e) => pageErrors.push({ text: String(e.message ?? e).slice(0, 500), at: Date.now() }));
    page.on("requestfailed", (r) => {
      const failure = r.failure()?.errorText ?? "";
      if (/ERR_ABORTED/.test(failure)) return; // navigation cancels in-flight requests
      netFailures.push({ url: r.url().slice(0, 300), failure, at: Date.now() });
    });
    page.on("response", (r) => {
      const s = r.status();
      if (s >= 400 && !/favicon|\.png|\.jpg|\.svg|\.woff/.test(r.url())) {
        netFailures.push({ url: r.url().slice(0, 300), status: s, at: Date.now() });
      }
    });

    // ---------- first contact ----------
    const gotoStart = Date.now();
    await page.goto(`${baseUrl}/${scenario.startHash}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForFunction(() => (document.body.innerText || "").trim().length > 0, { timeout: 20000 }).catch(() => null);
    if (scenario.preAuth) {
      // A returning user lands with a session; wait for it to resolve so the
      // transient auth box of a hard load doesn't derail the whole visit.
      await page.waitForSelector('[aria-label="حساب کاربری"]', { timeout: 8000 }).catch(() => null);
    }
    await page.waitForTimeout(persona.network === "normal" ? 900 : 2500);
    const firstContentMs = Date.now() - gotoStart;
    if (firstContentMs > 5000 && warm.has("__shell__")) {
      friction.push({ kind: "slow_content", at: Date.now(), step: 0, route: scenario.startHash, label: "بارگذاری اولیه", detail: `محتوای اولیه بعد از ${firstContentMs}ms آمد`, severity: "medium" });
    }
    warm.add("__shell__");

    let snap = await takeSnapshot(page);
    for (const d of snap.dialogs) dialogNames.add(d.name);

    let lastFocused: { name: string; role: string; visibleFocus: boolean } | null = null;
    let outcome: RunRecord["outcome"] = "abandoned";
    let finalThought: MentalModel | null = null;
    let maxScroll = snap.scroll.progress;
    const maxSteps = persona.exploration.maxSteps;

    for (let i = 0; i < maxSteps; i++) {
      const elapsed = Date.now() - t0;
      if (elapsed > persona.exploration.maxMs) {
        outcome = "abandoned";
        outcomeReason = "time_budget";
        friction.push({ kind: "dead_end", at: Date.now(), step: i, route: snap.hash, label: "بودجهٔ زمانی", detail: "کاربر در بودجهٔ زمانی‌اش به هدف نرسید", severity: "medium" });
        break;
      }

      // success?
      const succ = await checkSuccess(page, snap, scenario, state, dialogNames, data);
      if (succ.ok) {
        outcome = "success";
        outcomeReason = "goal_reached";
        state.goalProgress = true;
        finalThought = buildThought({ persona, scenario, snap, state, rng, data, focused: lastFocused }, { kind: "wait", ms: 0, why: "هدف انجام شد." });
        await screenshot(page, runDir, screenshots, i, "success");
        break;
      }

      // keyboard focus info
      const focused = persona.accessibility.mode === "keyboard" ? await focusedInfo(page) : null;
      if (focused && lastFocused && focused.name === lastFocused.name) state.keyboardFocusStuck++;
      else state.keyboardFocusStuck = 0;
      if (focused && persona.accessibility.mode === "keyboard" && !focused.visibleFocus) {
        friction.push({ kind: "focus_lost", at: Date.now(), step: i, route: snap.hash, label: focused.name || focused.role, detail: "عنصر فوکوس‌شده حلقهٔ فوکوس مرئی ندارد", severity: "medium" });
      }

      const decision = decide({ persona, scenario, snap, state, rng, data, focused });
      const thought = buildThought({ persona, scenario, snap, state, rng, data, focused }, decision);

      if (decision.kind === "abandon") {
        outcome = "abandoned";
        outcomeReason = decision.reason;
        finalThought = thought;
        friction.push({ kind: "dead_end", at: Date.now(), step: i, route: snap.hash, label: decisionLabel(decision), detail: decision.why, severity: "medium" });
        await screenshot(page, runDir, screenshots, i, "abandon");
        steps.push({ i, atMs: elapsed, action: decision, routeBefore: snap.hash, routeAfter: snap.hash, changed: false, alerts: [], consoleErrors: [], pageErrors: [], networkFailures: [], timing: { actionMs: 0, settleMs: 0 }, thought });
        break;
      }

      const before = snap;
      const ceBefore = consoleErrors.length;
      const peBefore = pageErrors.length;
      const nfBefore = netFailures.length;
      const actionMs0 = Date.now();
      let actionError = "";
      try {
        await executeAction(page, decision, persona, rng);
      } catch (e) {
        actionError = e instanceof Error ? e.message.slice(0, 300) : String(e);
      }
      const actionMs = Date.now() - actionMs0;

      const settleMs = persona.exploration.waitAfterActionMs * (persona.network === "normal" ? 1 : 1.6);
      await page.waitForTimeout(Math.min(settleMs, 8000));
      // let SPA route/data settle briefly
      await page.waitForTimeout(250);

      // track clicked/filled so the policy does not repeat blindly
      if (decision.kind === "click") {
        const key = `${before.hash}|${decision.label}`;
        state.clicks.set(key, (state.clicks.get(key) ?? 0) + 1);
      }
      if (decision.kind === "fill") state.filled.add(`${before.hash}|${decision.fieldType}|${decision.label}`);
      if (decision.kind === "scroll") state.scrollsOnRoute.set(before.hash, (state.scrollsOnRoute.get(before.hash) ?? 0) + 1);
      if (decision.kind === "enter") state.searched = true;
      if (decision.kind === "tab") state.keyboardTabs++;

      const after = await takeSnapshot(page);
      const afterFocus = decision.kind === "tab" ? await focusedInfo(page) : null;
      const tabMoved = Boolean(afterFocus && afterFocus.name !== (lastFocused?.name ?? ""));
      const newCe = consoleErrors.slice(ceBefore);
      const newPe = pageErrors.slice(peBefore);
      const newNf = netFailures.slice(nfBefore);
      const routeChanged = after.hash !== before.hash;
      const contentChanged = after.fingerprint !== before.fingerprint;
      const alertsDuring = after.alerts;
      const newDialogs = after.dialogs.filter((d) => !before.dialogs.some((b) => b.name === d.name));
      for (const d of newDialogs) dialogNames.add(d.name);
      if (newDialogs.length && decision.kind === "click") {
        state.lastDialogOpener = decision.label;
        state.escapeAttempts = 0;
      }
      if (after.dialogs.length === 0) {
        state.escapeAttempts = 0;
        state.lastDialogOpener = undefined;
      }
      const isInteraction = decision.kind === "click" || decision.kind === "enter" || decision.kind === "tab";
      const reallyChanged = routeChanged || contentChanged || newDialogs.length > 0 || tabMoved;
      if (decision.kind === "click" && /ارسال|ثبت|ایجاد|ذخیره|ورود به حساب|ایجاد حساب|پرداخت|شروع آزمون|ادامه/.test(decision.label)) state.submitted++;
      maxScroll = Math.max(maxScroll, after.scroll.progress);

      // error observations → friction
      for (const e of newCe) {
        // An anonymous visitor always triggers a 401 on the session probe; the
        // browser logs it as a red console error. Keep it as evidence but not
        // as a product defect unless something else is attached.
        const benign401 = /Failed to load resource.*401/.test(e.text);
        friction.push({ kind: "console_error", at: e.at, step: i, route: after.hash, label: "کنسول مرورگر", detail: benign401 ? `${e.text} (401؛ کاوش نشست ناشناس)` : e.text, severity: benign401 ? "low" : "medium" });
      }
      for (const e of newPe) friction.push({ kind: "page_error", at: e.at, step: i, route: after.hash, label: "خطای اجرای صفحه", detail: e.text, severity: "high" });
      for (const n of newNf) {
        const expectedAuth = /\/api\/v1\/auth\//.test(n.url) && (scenario.type === "auth" || scenario.type === "negative");
        const sev = expectedAuth ? "low" : n.status && n.status >= 500 ? "high" : n.status === 401 || n.status === 403 ? "low" : "medium";
        friction.push({ kind: "network_failure", at: n.at, step: i, route: after.hash, label: n.url, detail: n.failure ?? `HTTP ${n.status}`, severity: sev });
      }
      if (isInteraction && !reallyChanged && !actionError) {
        state.noChange++;
        state.noChangeStreak++;
        if (decision.kind === "click") state.blockedActions.add(decision.label);
        friction.push({ kind: "no_change_click", at: Date.now(), step: i, route: after.hash, label: decisionLabel(decision), detail: "کلیک/فشار انجام شد ولی هیچ تغییری در صفحه دیده نشد", severity: "medium" });
      } else {
        state.noChangeStreak = 0;
      }
      if (actionError && decision.kind === "click") {
        const forced = (page as unknown as { __uxForcedClick?: string }).__uxForcedClick;
        (page as unknown as { __uxForcedClick?: string }).__uxForcedClick = undefined;
        if (!forced) state.blockedActions.add(decision.label);
        friction.push({
          kind: "click_blocked",
          at: Date.now(),
          step: i,
          route: after.hash,
          label: decision.label,
          detail: forced ? `کلیک عادی مسدود شد؛ با force اجرا شد: ${actionError.replace(/\n/g, " ").slice(0, 160)}` : `کلیک ممکن نشد: ${actionError.replace(/\n/g, " ").slice(0, 200)}`,
          severity: forced ? "low" : "medium",
        });
      }
      const authWall = newDialogs.find((d) => isAuthDialog(d)) && scenario.type !== "auth" && scenario.type !== "negative" && !state.preAuthed;
      if (authWall) {
        friction.push({ kind: "auth_wall", at: Date.now(), step: i, route: after.hash, label: decisionLabel(decision), detail: "برای ادامه، ورود به حساب لازم شد", severity: "medium" });
      }
      if (persona.device.kind === "mobile" && after.overflowX) {
        friction.push({ kind: "overflow_x", at: Date.now(), step: i, route: after.hash, label: after.h1 || after.hash, detail: "اسکرول افقی در viewport موبایل", severity: "medium" });
      }
      const small = after.controls.filter((c) => Math.min(c.box.w, c.box.h) < 44 && c.region !== "footer").length;
      if (persona.device.kind === "mobile" && small > 6 && !state.visitedRoutes.has(`tiny:${after.hash}`)) {
        state.visitedRoutes.add(`tiny:${after.hash}`);
        friction.push({ kind: "tiny_target", at: Date.now(), step: i, route: after.hash, label: after.h1 || after.hash, detail: `${small} کنترل کوچک‌تر از ۴۴px`, severity: "low" });
      }
      if ((persona.accessibility.mode !== "none" || persona.id === "reza-a11y") && after.counts.unlabeled > 0 && !state.visitedRoutes.has(`unl:${after.hash}`)) {
        state.visitedRoutes.add(`unl:${after.hash}`);
        friction.push({ kind: "unlabeled_control", at: Date.now(), step: i, route: after.hash, label: after.h1 || after.hash, detail: `${after.counts.unlabeled} کنترل بدون نام قابل‌دسترس`, severity: "medium" });
      }
      const jargonHits = JARGON.filter((j) => after.text.includes(j)).length;
      if (persona.traits.complexitySensitivity >= 4 && jargonHits >= 4 && !state.visitedRoutes.has(`jargon:${after.hash}`)) {
        state.visitedRoutes.add(`jargon:${after.hash}`);
        friction.push({ kind: "jargon_overload", at: Date.now(), step: i, route: after.hash, label: after.h1 || after.hash, detail: `اصطلاحات فنی در متن: ${JARGON.filter((j) => after.text.includes(j)).slice(0, 5).join("، ")}`, severity: "low" });
      }
      const newErrorTexts = after.alerts.filter((a) => !state.errorTexts.has(a));
      for (const a of newErrorTexts) state.errorTexts.add(a);
      if (newErrorTexts.length) state.errorsSeen += newErrorTexts.length;

      // screenshot on first step / route change / trouble
      if (i === 0 || routeChanged || !reallyChanged || newPe.length || newCe.length) {
        await screenshot(page, runDir, screenshots, i, routeChanged ? `route-${after.hash.replace(/[^\w]+/g, "-").slice(0, 30)}` : !reallyChanged ? "no-change" : "error");
      }

      // route bookkeeping: count arrivals, not idle steps
      if (state.routeLog[state.routeLog.length - 1] !== after.hash) state.routeLog.push(after.hash);
      state.visitedRoutes.add(after.hash);
      if (routeChanged || !state.routeVisits.has(after.hash)) {
        state.routeVisits.set(after.hash, (state.routeVisits.get(after.hash) ?? 0) + 1);
      }
      if (routeChanged) {
        state.scrollsOnRoute.clear();
        warm.add(after.hash);
      }
      state.lastActions.push(decisionLabel(decision));
      if (authWall) state.blockedActions.add(decisionLabel(decision).replace(/^کلیک روی «|»$/g, ""));

      const stepRecord: StepRecord = {
        i,
        atMs: elapsed,
        action: decision,
        routeBefore: before.hash,
        routeAfter: after.hash,
        changed: reallyChanged,
        alerts: alertsDuring,
        consoleErrors: newCe,
        pageErrors: newPe,
        networkFailures: newNf,
        timing: { actionMs, settleMs },
        thought,
        focused: focused ?? undefined,
        observed: { h1: after.h1, textLength: after.textLength, dialogs: after.dialogs.map((d) => d.name), overflowX: after.overflowX, scrollProgress: after.scroll.progress, controls: after.controls.length },
      };
      if (actionError) stepRecord.alerts = [...stepRecord.alerts, `action_error: ${actionError}`];
      steps.push(stepRecord);
      snap = after;
      lastFocused = focused;

      // low-patience personas give up after repeated no-ops
      const tolerance = Math.max(1, Math.round(persona.traits.patience * 0.8));
      if (state.noChangeStreak >= tolerance) {
        outcome = "abandoned";
        outcomeReason = `no_feedback_x${state.noChangeStreak}`;
        finalThought = thought;
        await screenshot(page, runDir, screenshots, i, "gave-up");
        break;
      }
    }

    if (!finalThought) {
      finalThought = buildThought({ persona, scenario, snap, state, rng, data, focused: lastFocused }, { kind: "wait", ms: 0, why: "پایان بودجهٔ قدم‌ها." });
    }
    if (outcome === "abandoned" && !outcomeReason) outcomeReason = "max_steps";

    const finishedAt = new Date().toISOString();
    const durationMs = Date.now() - t0;
    const record: RunRecord = {
      runId: spec.runId,
      personaId: persona.id,
      personaName: persona.name,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      repeat,
      seed,
      startedAt,
      finishedAt,
      durationMs,
      outcome,
      outcomeReason,
      steps,
      friction,
      metrics: {
        steps: steps.length,
        routeVisits: Object.fromEntries(state.routeVisits),
        uniqueRoutes: [...state.routeVisits.keys()].filter((k) => k.startsWith("#/")).length,
        clicks: state.clicks.size,
        fills: [...state.filled].length,
        formSubmissions: state.submitted,
        consoleErrors: consoleErrors.length,
        pageErrors: pageErrors.length,
        networkFailures: netFailures.length,
        noOpClicks: state.noChange,
        authWalls: friction.filter((f) => f.kind === "auth_wall").length,
        errorsSeen: state.errorsSeen,
        scrollProgressMax: maxScroll,
        screenshots: screenshots.length,
        avgStepMs: steps.length ? Math.round(steps.reduce((a, s) => a + s.timing.actionMs + s.timing.settleMs, 0) / steps.length) : 0,
      },
      final: { hash: snap.hash, h1: snap.h1, textLength: snap.textLength, mentalModel: finalThought },
      environment: {
        baseUrl,
        viewport: `${persona.device.viewport.width}x${persona.device.viewport.height}`,
        network: scenario.networkOverride ?? persona.network,
        accessibility: persona.accessibility.mode,
        preAuthed: Boolean(scenario.preAuth),
        browser: "chromium (Playwright)",
      },
      screenshots,
    };
    fs.writeFileSync(path.join(runDir, "run.json"), JSON.stringify(record, null, 2));
    return record;
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function checkSuccess(
  page: Page,
  snap: Snapshot,
  scenario: Scenario,
  state: RunState,
  dialogNames: Set<string>,
  data: { title: string }
): Promise<{ ok: boolean; selectorFound: boolean }> {
  const s = scenario.success;
  let selectorFound = false;
  if (s.selector) {
    const count = await page.locator(s.selector).count().catch(() => 0);
    selectorFound = count > 0;
  }
  let ok = true;
  if (s.hashPrefix) ok &&= snap.hash.startsWith(s.hashPrefix);
  if (s.hashIn) ok &&= s.hashIn.some((p) => snap.hash.startsWith(p));
  if (s.minTextLength) ok &&= snap.textLength >= s.minTextLength;
  if (s.scrollProgressMin) ok &&= snap.scroll.progress >= s.scrollProgressMin;
  if (s.textAny) ok &&= s.textAny.some((t) => snap.text.includes(t.replaceAll("{{title}}", data.title)));
  if (s.selector) ok &&= selectorFound;
  if (s.errorsSeen) ok &&= state.errorsSeen >= s.errorsSeen;
  if (s.routesVisited) ok &&= s.routesVisited.from.filter((r) => state.visitedRoutes.has(r)).length >= s.routesVisited.min;
  if (s.dialogOpened) ok &&= [...dialogNames].some((d) => norm(d).includes(norm(s.dialogOpened!)));
  return { ok, selectorFound };
}

async function executeAction(page: Page, d: ReturnType<typeof decide>, persona: Persona, rng: () => number): Promise<void> {
  const loc = (probe: string) => page.locator(`[data-uxprobe="${probe}"]`).first();
  switch (d.kind) {
    case "click": {
      const l = loc(d.probe);
      await l.scrollIntoViewIfNeeded({ timeout: 4000 });
      await page.waitForTimeout(180 + Math.round(rng() * 220));
      try {
        await l.click({ timeout: 2500 });
      } catch (e) {
        // Keep the run human: retry once through whatever intercepts the
        // pointer (dev overlay), but record that it needed forcing so the
        // analyst can tell a real obstruction from a dev-mode artifact.
        await l.click({ timeout: 2000, force: true });
        (page as unknown as { __uxForcedClick?: string }).__uxForcedClick = d.label;
        throw e;
      }
      break;
    }
    case "fill": {
      const l = loc(d.probe);
      await l.scrollIntoViewIfNeeded({ timeout: 4000 });
      await l.click({ timeout: 4000 });
      const delay = persona.exploration.typingDelayMs;
      const typo = rng() < persona.exploration.typoRate && d.value.length > 4;
      if (d.fieldType === "richtext" || d.fieldType === "textarea" || d.value.length > 60) {
        await l.fill(d.value, { timeout: 8000 });
      } else if (typo) {
        const cut = Math.max(2, Math.floor(d.value.length / 2));
        await l.pressSequentially(d.value.slice(0, cut), { delay });
        await page.keyboard.type("x", { delay });
        await page.keyboard.press("Backspace");
        await l.pressSequentially(d.value.slice(cut), { delay });
      } else {
        await l.pressSequentially(d.value, { delay, timeout: Math.max(8000, d.value.length * delay + 4000) });
      }
      break;
    }
    case "select": {
      await loc(d.probe).selectOption({ label: d.value }).catch(async () => {
        await loc(d.probe).selectOption({ index: 1 });
      });
      break;
    }
    case "choose_option": {
      await loc(d.probe).click({ timeout: 5000 });
      break;
    }
    case "submit": {
      if (d.probe) await loc(d.probe).click({ timeout: 5000 });
      else await page.keyboard.press("Enter");
      break;
    }
    case "tab":
      await page.keyboard.press(d.shift ? "Shift+Tab" : "Tab");
      break;
    case "enter":
      await page.keyboard.press("Enter");
      break;
    case "escape":
      await page.keyboard.press("Escape");
      break;
    case "scroll":
      await page.mouse.move(200, 300);
      await page.mouse.wheel(0, d.direction === "down" ? 850 : -850);
      break;
    case "back":
      await page.goBack({ timeout: 8000 }).catch(() => null);
      break;
    case "wait":
      await sleep(Math.min(d.ms, 5000));
      break;
  }
}

async function focusedInfo(page: Page): Promise<{ name: string; role: string; visibleFocus: boolean } | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el);
    const visibleFocus =
      (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
      (s.boxShadow !== "none" && s.boxShadow !== "") ||
      s.borderColor !== s.outlineColor;
    const name = el.getAttribute("aria-label") || (el.innerText || "").trim().slice(0, 70) || el.getAttribute("placeholder") || el.tagName.toLowerCase();
    return { name, role: el.getAttribute("role") || el.tagName.toLowerCase(), visibleFocus };
  });
}

async function screenshot(page: Page, runDir: string, list: string[], step: number, label: string): Promise<void> {
  if (list.length >= 14) return;
  const file = `step-${String(step).padStart(2, "0")}-${label.replace(/[^\w-]+/g, "-").slice(0, 40)}.png`;
  try {
    await page.screenshot({ path: path.join(runDir, file), fullPage: false, timeout: 10000 });
    list.push(file);
  } catch {
    /* screenshot failure must not kill the run */
  }
}

function errorRecord(spec: RunSpec, runDir: string, startedAt: string, t0: number, reason: string): RunRecord {
  const finishedAt = new Date().toISOString();
  const record: RunRecord = {
    runId: spec.runId,
    personaId: spec.persona.id,
    personaName: spec.persona.name,
    scenarioId: spec.scenario.id,
    scenarioTitle: spec.scenario.title,
    repeat: spec.repeat,
    seed: spec.seed,
    startedAt,
    finishedAt,
    durationMs: Date.now() - t0,
    outcome: "error",
    outcomeReason: reason,
    steps: [],
    friction: [],
    metrics: { steps: 0, routeVisits: {}, uniqueRoutes: 0, clicks: 0, fills: 0, formSubmissions: 0, consoleErrors: 0, pageErrors: 0, networkFailures: 0, noOpClicks: 0, authWalls: 0, errorsSeen: 0, scrollProgressMax: 0, screenshots: 0, avgStepMs: 0 },
    final: { hash: "", h1: "", textLength: 0, mentalModel: { simulated: true, whereAmI: "", whatDoesThisPageDo: "", nextStep: "", canReachGoal: "", trust: "", confusing: "", worthContinuing: "", betterThanExpected: "" } },
    environment: { baseUrl: spec.baseUrl, viewport: `${spec.persona.device.viewport.width}x${spec.persona.device.viewport.height}`, network: spec.persona.network, accessibility: spec.persona.accessibility.mode, preAuthed: Boolean(spec.scenario.preAuth), browser: "chromium (Playwright)" },
    screenshots: [],
  };
  fs.writeFileSync(path.join(runDir, "run.json"), JSON.stringify(record, null, 2));
  return record;
}
