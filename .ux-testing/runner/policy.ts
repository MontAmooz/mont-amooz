// The persona's decision brain. It only sees what a user sees (the snapshot)
// plus the persona's own traits and a plain-language goal. It never receives
// the success path or selectors from the scenario definition.
import type { ControlInfo, Decision, FieldInfo, MentalModel, Persona, Scenario, Snapshot } from "./core";
import { clamp, hitCount, norm, overlap, routeOf, tokens } from "./core";

export interface DataBag {
  email: string;
  password: string;
  fullName: string;
  title: string;
  description: string;
  content: string;
  subject: string;
  grade: string;
  amount: string;
  query: string;
}

export interface RunState {
  visitedRoutes: Set<string>;
  routeVisits: Map<string, number>;
  routeLog: string[];
  clicks: Map<string, number>;
  filled: Set<string>;
  searched: boolean;
  willSearch: boolean;
  submitted: number;
  tabs: number;
  scrollsOnRoute: Map<string, number>;
  authOpened: boolean;
  dialogSeen: Set<string>;
  noChange: number;
  noChangeStreak: number;
  retries: number;
  errorsSeen: number;
  errorTexts: Set<string>;
  negPhase: number;
  pendingSelectValue?: string;
  pendingSelectKey?: string;
  escapeAttempts: number;
  dismissCount: Map<string, number>;
  lastDialogOpener?: string;
  lastActionKey: string;
  lastActions: string[];
  blockedActions: Set<string>;
  repeated: number;
  keyboardTabs: number;
  keyboardDrawerOpened: boolean;
  keyboardFocusStuck: number;
  goalProgress: boolean;
  preAuthed: boolean;
}

export function newState(seedWillSearch: boolean, preAuthed: boolean): RunState {
  return {
    visitedRoutes: new Set(),
    routeVisits: new Map(),
    routeLog: [],
    clicks: new Map(),
    filled: new Set(),
    searched: false,
    willSearch: seedWillSearch,
    submitted: 0,
    tabs: 0,
    scrollsOnRoute: new Map(),
    authOpened: false,
    dialogSeen: new Set(),
    noChange: 0,
    noChangeStreak: 0,
    retries: 0,
    errorsSeen: 0,
    errorTexts: new Set(),
    negPhase: 0,
    escapeAttempts: 0,
    dismissCount: new Map(),
    lastActionKey: "",
    lastActions: [],
    blockedActions: new Set(),
    repeated: 0,
    keyboardTabs: 0,
    keyboardDrawerOpened: false,
    keyboardFocusStuck: 0,
    goalProgress: false,
    preAuthed,
  };
}

const DANGER = /حذف|پاک کردن|خرید|پرداخت واقعی|خروج از حساب|لغو آزمون|انصراف/;
const AUTH_ROUTES = ["#/profile", "#/library", "#/saved", "#/updates", "#/wallet", "#/sessions", "#/my-learning", "#/ocr", "#/notifications", "#/admin"];

export function resolveData(scenario: Scenario, ts: string): DataBag {
  const fd = scenario.formData ?? {};
  const sub = (s: string | undefined) => (s ?? "").replaceAll("{{ts}}", ts);
  return {
    email: sub(fd.email) || scenario.credentials?.email || "",
    password: sub(fd.password) || scenario.credentials?.password || "",
    fullName: sub(fd.fullName) || "کاربر آزمایشی",
    title: sub(fd.title) || `جزوهٔ آزمایشی ${ts}`,
    description: sub(fd.description) || "توضیح آزمایشی",
    content: sub(fd.content) || "# عنوان\n\nاین یک متن آزمایشی با بیش از سی نویسه است.",
    subject: sub(fd.subject) || "ریاضی",
    grade: sub(fd.grade) || "دهم",
    amount: sub(fd.amount) || "50000",
    query: scenario.query ?? "",
  };
}

function fieldKey(f: FieldInfo): string {
  return `${f.type}|${f.label || f.placeholder || f.name}`;
}

export function valueForField(f: FieldInfo, scenario: Scenario, data: DataBag, state: RunState): string | null {
  const lbl = norm(`${f.label} ${f.placeholder} ${f.name}`);
  const negative = scenario.type === "negative";
  if (f.type === "search" || lbl.includes("جستجو")) return data.query || null;
  if (f.type === "email" || lbl.includes("ایمیل")) {
    if (negative && state.negPhase === 1) return "wrong-user@example.com";
    return data.email || null;
  }
  if (f.type === "password" || lbl.includes("رمز")) {
    if (negative && state.negPhase === 1) return "wrong-password";
    if (negative && state.negPhase === 2) return "123";
    return data.password || null;
  }
  if (lbl.includes("مبلغ")) return data.amount;
  if (lbl.includes("نام و نام") || lbl.includes("نام خانوادگی") || (lbl === "نام" && f.type === "text")) return data.fullName;
  if (lbl.includes("عنوان")) return data.title;
  if (lbl.includes("توضیح")) return data.description;
  if (lbl.includes("محتوا") || f.tag === "textarea" || f.type === "richtext") return data.content;
  if (lbl.includes("کارت")) return "0000000000000000";
  if (lbl.includes("cvv") || lbl.includes("cv2")) return "000";
  if (lbl.includes("انقضا") || lbl.includes("تاریخ")) return "00/00";
  if (lbl.includes("موجودی") || lbl.includes("مبلغ برداشت")) return "10000";
  return null;
}

function desiredOption(f: FieldInfo, scenario: Scenario, data: DataBag): string | null {
  const lbl = norm(`${f.label} ${f.placeholder}`);
  if (lbl.includes("درس") || lbl.includes("دسته") || lbl.includes("موضوع")) return data.subject;
  if (lbl.includes("پایه")) return data.grade;
  if (lbl.includes("مقطع")) return "متوسطه";
  if (lbl.includes("روش")) return "مفهومی";
  if (lbl.includes("سطح") || lbl.includes("دشواری") || lbl.includes("سختی")) return "متوسط";
  if (lbl.includes("نقش")) return "معلم";
  if (lbl.includes("مرتب") || lbl.includes("چیدمان")) return "جدیدترین";
  return null;
}

export function isAuthDialog(d: { name: string; text: string; controls: ControlInfo[] }): boolean {
  const hasPassword = d.controls.some((c) => c.type === "password") || /رمز عبور/.test(d.text);
  const title = norm(d.name);
  return hasPassword || title === norm("ورود / ثبت‌نام") || title === norm("ورود") || title === norm("ثبت‌نام");
}

function clickables(snap: Snapshot): ControlInfo[] {
  return snap.controls.filter(
    (c) => !c.disabled && ["link", "button", "tab", "menuitem", "menuitemradio", "switch", "checkbox", "option"].includes(c.role)
  );
}

/** Best visible control matching a matcher, preferring header, then main. */
function findControl(snap: Snapshot, re: RegExp, region?: ControlInfo["region"]): ControlInfo | undefined {
  const cs = clickables(snap).filter((c) => re.test(c.name));
  if (region) {
    const r = cs.find((c) => c.region === region);
    if (r) return r;
  }
  return cs.find((c) => c.region === "header") ?? cs.find((c) => c.region === "main") ?? cs[0];
}

function submitButton(snap: Snapshot, scope: ControlInfo[] | undefined, re: RegExp): ControlInfo | undefined {
  const pool = scope ?? clickables(snap);
  return pool.find((c) => c.role === "button" && !c.disabled && re.test(c.name));
}

export interface DecideInput {
  persona: Persona;
  scenario: Scenario;
  snap: Snapshot;
  state: RunState;
  rng: () => number;
  data: DataBag;
  focused?: { name: string; role: string; visibleFocus: boolean } | null;
}

export function decide(input: DecideInput): Decision {
  const { persona, scenario, snap, state, rng, data } = input;
  const p = persona.exploration;

  // ---------- keyboard-only mode ----------
  // Takes precedence over generic dialog handling: a keyboard user entering
  // the mobile drawer must keep tabbing inside it, not have the drawer closed
  // for them because its text mentions login.
  if (persona.accessibility.mode === "keyboard" && scenario.type === "a11y") {
    return decideKeyboard(input);
  }

  // ---------- dialogs ----------
  const authDialog = snap.dialogs.find((d) => isAuthDialog(d));
  if (authDialog) {
    state.authOpened = true;
    return decideInAuthDialog(input, snap.controls.filter((c) => c.region === "dialog"));
  }
  if (snap.dialogs.length > 0 && (state.dismissCount.get(snap.dialogs[0].name) ?? 0) < 3) {
    const d = snap.dialogs[0];
    const scope = snap.controls.filter((c) => c.region === "dialog");
    // A navigation drawer (mobile menu) is not a modal to dismiss: it is the
    // only way to reach the rest of the app on a phone. Pick an entry from it.
    const isDrawer = snap.fields.filter((f) => f.inDialog && f.type !== "search").length === 0 && scope.filter((c) => c.role === "link" && c.name).length >= 4 && !/حذف|پاک/.test(d.text);
    if (isDrawer) {
      const goalBag = tokens(`${scenario.goal} ${persona.goal} ${persona.interests.join(" ")}`);
      const items = scope.filter((c) => ["link", "menuitem", "button"].includes(c.role) && c.name && !/بستن|Close|لغو|خروج/i.test(c.name));
      let bestItem: ControlInfo | undefined;
      let bestScore = -Infinity;
      for (const c of items) {
        const route = routeOf(c.href);
        let s = hitCount(c.name, goalBag) * 1.6 + (route && !state.routeVisits.has(route) ? 0.9 : -0.4);
        if (state.lastActions.slice(-2).includes(c.name)) s -= 3;
        if (s > bestScore) { bestScore = s; bestItem = c; }
      }
      if (bestItem && bestScore > -0.2) return { kind: "click", probe: bestItem.probe, label: bestItem.name, why: "منوی موبایل باز شد؛ نزدیک‌ترین گزینه به هدفم را انتخاب می‌کنم." };
      const closeDrawer = scope.find((c) => c.role === "button" && /بستن|Close|لغو/i.test(c.name));
      if (closeDrawer) return { kind: "click", probe: closeDrawer.probe, label: closeDrawer.name, why: "منو چیز مفیدی نداشت؛ می‌بندمش." };
      return { kind: "escape", why: "منو را می‌بندم." };
    }
    if (/حذف|پاک/.test(d.text)) {
      const cancel = submitButton(snap, scope, /انصراف|بستن|لغو|نه/) ?? scope.find((c) => c.role === "button" && /بستن|لغو|انصراف/.test(c.name));
      if (cancel) return { kind: "click", probe: cancel.probe, label: cancel.name, why: "این دیالوگ خطر حذف دارد؛ محتاطانه برمی‌گردم." };
      return { kind: "escape", why: "بستن دیالوگ خطرناک با Escape." };
    }
    // Generic dialog: do the primary thing if the scenario is about forms,
    // otherwise just read and close it.
    const fields = snap.fields.filter((f) => f.inDialog);
    if (fields.length && (scenario.type === "form" || scenario.type === "payment" || scenario.type === "auth")) {
      const fill = nextFieldToFill(fields, scenario, data, state, snap.hash);
      if (fill) return fill;
      const primary = submitButton(snap, scope, /ادامه|پرداخت|تأیید|تایید|ثبت|ذخیره|ارسال|شارژ|ورود|ایجاد/);
      if (primary) return { kind: "click", probe: primary.probe, label: primary.name, why: "فرم دیالوگ پر است؛ دکمهٔ اصلی را می‌زنم." };
    }
    const close = scope.find((c) => c.role === "button" && /بستن|لغو|انصراف|Close/.test(c.name));
    if (close) return { kind: "click", probe: close.probe, label: close.name, why: "فقط دیالوگ را دیدم و می‌بندم." };
    // Escape didn't dismiss it before: toggle it from its trigger instead.
    if (state.escapeAttempts >= 1 && state.lastDialogOpener) {
      const opener = snap.controls.find((c) => c.name === state.lastDialogOpener && !c.disabled && c.region !== "dialog");
      if (opener) {
        state.escapeAttempts = 0;
        state.dismissCount.set(d.name, (state.dismissCount.get(d.name) ?? 0) + 1);
        return { kind: "click", probe: opener.probe, label: opener.name, why: "Escape این پنجره را نبست؛ از همان دکمهٔ بازکننده می‌بندمش." };
      }
    }
    state.escapeAttempts++;
    state.dismissCount.set(d.name, (state.dismissCount.get(d.name) ?? 0) + 1);
    return { kind: "escape", why: "بستن دیالوگ با Escape." };
  }

  // ---------- auth flows ----------
  if (scenario.type === "auth" || scenario.type === "negative") {
    const opener = findControl(snap, /ورود|ثبت\s*نام|حساب/, "header");
    if (opener && !state.authOpened) {
      return { kind: "click", probe: opener.probe, label: opener.name, why: "دنبال ورود/ثبت‌نام می‌گردم و این دکمه در بالای صفحه است." };
    }
    if (!state.authOpened) {
      const anyOpener = findControl(snap, /ورود|ثبت\s*نام|حساب/);
      if (anyOpener) return { kind: "click", probe: anyOpener.probe, label: anyOpener.name, why: "دنبال فرم ورود می‌گردم." };
    }
  }

  // ---------- search ----------
  const searchField = snap.fields.find((f) => f.type === "search" || norm(`${f.label} ${f.placeholder}`).includes("جستجو"));
  if (searchField && scenario.query && !state.searched && state.willSearch) {
    if (!searchField.value) {
      return { kind: "fill", probe: searchField.probe, value: scenario.query, label: searchField.label || searchField.placeholder, fieldType: "search", why: "برای رسیدن به هدفم دنبال موضوع می‌گردم؛ جستجو سریع‌ترین راه است." };
    }
    return { kind: "enter", why: "عبارت جستجو را نوشتم؛ Enter می‌زنم." };
  }

  // ---------- reading behavior ----------
  if (snap.hash.startsWith("#/pamphlet/") && (scenario.type === "reading" || scenario.type === "discovery")) {
    if (scenario.type === "reading" && snap.scroll.progress < 0.92) {
      return { kind: "scroll", direction: "down", why: "دارم جزوه را می‌خوانم؛ ادامهٔ متن پایین‌تر است." };
    }
    if (scenario.type === "discovery" && snap.scroll.progress < 0.5 && rng() < p.contentDepth) {
      return { kind: "scroll", direction: "down", why: "جزوه را باز کردم؛ کمی پایین‌تر را هم می‌بینم." };
    }
    state.goalProgress = true;
  }

  // ---------- exam automation ----------
  if (scenario.autoEngage && /#\/exam/.test(snap.hash)) {
    const start = submitButton(snap, undefined, /شروع آزمون/);
    if (start) return { kind: "click", probe: start.probe, label: start.name, why: "آزمون را باز کردم؛ دکمهٔ شروع واضح است." };
    // answer one radio group at a time
    const radios = snap.fields.filter((f) => f.type === "radio");
    const groups = new Map<string, FieldInfo[]>();
    for (const r of radios) {
      const key = r.group || r.name || r.label || "group";
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    for (const [g, rs] of groups) {
      const groupKey = g || rs[0].label || "group";
      if (!state.filled.has(`radio:${groupKey}`)) {
        state.filled.add(`radio:${groupKey}`);
        return { kind: "click", probe: rs[0].labelProbe ?? rs[0].probe, label: rs[0].label || `گزینهٔ ۱ سؤال ${groupKey}`, why: "به سؤال پاسخ می‌دهم؛ اولین گزینه را انتخاب می‌کنم." };
      }
    }
    const desc = snap.fields.find((f) => f.type === "textarea" && !f.value);
    if (desc) {
      return { kind: "fill", probe: desc.probe, value: "پاسخ آزمایشی: به نظر می‌رسد گزینهٔ اول درست باشد؛ دلیل: داده‌های صورت سؤال.", label: desc.label || desc.placeholder, fieldType: "textarea", why: "سؤال تشریحی است؛ پاسخ کوتاهی می‌نویسم." };
    }
    const submit = submitButton(snap, undefined, /ارسال پاسخ|ثبت پاسخ|پایان آزمون/);
    if (submit) return { kind: "click", probe: submit.probe, label: submit.name, why: "همهٔ پاسخ‌ها را دادم؛ ارسال می‌کنم." };
  }

  // ---------- listbox open (filter/select choice) ----------
  // Must come before form filling: while a select menu is open, its trigger
  // still looks like an empty field and re-clicking it would close the menu.
  if (snap.listboxOptions.length > 0 && (state.pendingSelectKey || state.pendingSelectValue !== undefined)) {
    const want = state.pendingSelectValue ?? data.subject;
    const best = (want ? snap.listboxOptions.find((o) => overlap(o, tokens(want)) > 0) : undefined) ?? snap.listboxOptions[0];
    const optionCtrl = snap.controls.find((c) => c.role === "option" && c.name === best) ??
      snap.controls.find((c) => c.role === "menuitemradio" && c.name === best) ??
      snap.controls.find((c) => (c.role === "option" || c.role === "menuitem") && c.name.includes(best));
    if (optionCtrl) {
      if (state.pendingSelectKey) state.filled.add(state.pendingSelectKey);
      state.pendingSelectValue = undefined;
      state.pendingSelectKey = undefined;
      return { kind: "click", probe: optionCtrl.probe, label: optionCtrl.name, why: `گزینهٔ «${best}» را انتخاب می‌کنم.` };
    }
  }

  // ---------- forms (upload / payment / registered dialogs) ----------
  const isFormScenario = scenario.type === "form" || scenario.type === "payment" || Boolean(scenario.formData);
  if (isFormScenario) {
    const fields = snap.fields.filter((f) => !["search", "radio", "checkbox"].includes(f.type));
    if (fields.length) {
      const fill = nextFieldToFill(fields, scenario, data, state, snap.hash);
      if (fill) return fill;
    }
    // Also covers the review step, which has no fields left but still needs
    // the final publish button.
    const pageScope = snap.controls.filter((c) => c.region !== "header" && c.region !== "footer");
    const primary = submitButton(snap, pageScope, /ثبت|ایجاد|بارگذاری|ذخیره|ارسال|ادامه|پرداخت|شارژ|انتشار|مرحلهٔ بعد|بعد/);
    if (primary && !DANGER.test(primary.name) && !state.blockedActions.has(primary.name)) {
      return { kind: "click", probe: primary.probe, label: primary.name, why: "فرم را پر کردم؛ حالا آن را ثبت می‌کنم." };
    }
  }

  // ---------- open dropdown menu ----------
  // Once a menu is open, choose the entry closest to the goal instead of
  // scoring the trigger against the items (which can re-click the trigger).
  const menuItems = snap.controls.filter((c) => (c.role === "menuitem" || c.role === "menuitemradio") && !c.disabled);
  if (menuItems.length) {
    const goalBag = tokens(`${scenario.goal} ${scenario.query ?? ""} ${persona.goal}`);
    const ranked = menuItems.map((c) => ({ c, h: hitCount(c.name, goalBag) })).sort((a, b) => b.h - a.h);
    if (ranked[0].h > 0) {
      return { kind: "click", probe: ranked[0].c.probe, label: ranked[0].c.name, why: "منو باز است؛ نزدیک‌ترین گزینه به هدفم را انتخاب می‌کنم." };
    }
  }

  // Nothing to act on yet (data still loading): a user waits instead of wandering off.
  const mainCtrls = snap.controls.filter((c) => c.region === "main").length;
  const waits = state.scrollsOnRoute.get(`wait:${snap.hash}`) ?? 0;
  const goalBagNow = tokens(`${scenario.goal} ${scenario.query ?? ""} ${persona.goal}`);
  const anyGoalControl = clickables(snap).some((c) => hitCount(c.name, goalBagNow) > 0);
  if (!anyGoalControl && waits < 2 && snap.textLength < 4000) {
    state.scrollsOnRoute.set(`wait:${snap.hash}`, waits + 1);
    return { kind: "wait", ms: 1200, why: "هنوز چیزی که دنبالش هستم در صفحه نیست؛ کمی صبر می‌کنم تا بارگذاری شود." };
  }
  if (mainCtrls === 0 && snap.textLength < 1200 && waits < 2) {
    state.scrollsOnRoute.set(`wait:${snap.hash}`, waits + 1);
    return { kind: "wait", ms: 1200, why: "صفحه هنوز چیزی برای تعامل نشان نمی‌دهد؛ کمی صبر می‌کنم." };
  }

  // ---------- general exploration ----------
  const goalBag = tokens(`${scenario.goal} ${scenario.query ?? ""} ${persona.goal}`);
  const interestBag = tokens(persona.interests.join(" "));
  const wantsContent = scenario.type === "reading" || /جزوه|خواندن|مطالعه/.test(scenario.goal);
  const candidates = clickables(snap).filter((c) => {
    if (DANGER.test(c.name) && scenario.type !== "payment") return false;
    if (c.region === "dialog") return false;
    return true;
  });
  let bestScore = -Infinity;
  let best: ControlInfo | undefined;
  for (const c of candidates) {
    const route = routeOf(c.href) || `${snap.hash}:${c.name}`;
    const goalHit = overlap(c.name, goalBag);
    const goalHits = hitCount(c.name, goalBag);
    const interestHit = overlap(c.name, interestBag);
    const visits = state.routeVisits.get(route) ?? 0;
    const clicks = state.clicks.get(`${snap.hash}|${c.name}`) ?? 0;
    let score = Math.min(3, goalHits) * 1.1 + 0.4 * goalHit + 0.7 * interestHit * (0.5 + persona.traits.exploration / 5);
    score += goalHits > 0 ? 0.9 : visits === 0 ? 1.6 : -2.2 * visits;
    if (c.region === "header") score += (1 - p.navBreadth) * 1.3 + 0.2;
    if (c.region === "bottom-nav") score += (persona.device.kind === "mobile" ? 1.8 : 0) + (1 - p.navBreadth) * 0.5;
    if (c.region === "footer") score += 0.1 + p.navBreadth * 0.2;
    if (c.region === "main") score += 0.9 * p.contentDepth;
    if (c.role === "menuitem" || c.role === "menuitemradio") score += p.menuAffinity * 1.4 - 0.2;
    if (/بیشتر/.test(c.name)) score += p.menuAffinity * 1.6 - 0.3;
    if (/باز کردن منو/.test(c.name)) score += 0.9 + p.menuAffinity * 0.4;
    if (scenario.query && /فیلتر|مرتب|چیدمان|جستجو/.test(c.name)) score += p.searchFirst * 1.2 + p.filterAffinity * 0.8;
    if (/حساب کاربری|پروفایل|کیف پول|کتابخانه/.test(c.name)) score += p.menuAffinity * 0.4;
    if (c.href?.startsWith("#/pamphlet/")) score += wantsContent ? 1.6 * (0.5 + p.contentDepth) : -0.8;
    if (/حساب کاربری/.test(c.name) && /کیف|حساب|پروفایل|تنظیمات|اعلان/.test(`${scenario.goal} ${persona.goal}`)) score += 1.5;
    if (c.href?.startsWith("#/course/") && /دوره/.test(scenario.goal + scenario.query)) score += 1.4;
    const r = routeOf(c.href);
    if (AUTH_ROUTES.some((a) => r.startsWith(a))) score -= p.avoidAuth * 1.6;
    if (state.blockedActions.has(c.name)) score -= 5;
    if (state.lastActions.slice(-2).includes(c.name)) score -= 3;
    score -= 1.2 * clicks;
    score += (rng() - 0.5) * (1.4 - persona.traits.precision * 0.1);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  if (best && bestScore > 0.1) {
    return { kind: "click", probe: best.probe, label: best.name, why: describeChoice(best, goalBag, persona) };
  }

  // Nothing attractive: scroll to reveal more, then go back, then give up.
  const scrolled = state.scrollsOnRoute.get(snap.hash) ?? 0;
  if (scrolled < p.scrollsPerPage) return { kind: "scroll", direction: "down", why: "چیز جدیدی نمی‌بینم؛ پایین صفحه را نگاه می‌کنم شاید گزینهٔ دیگری باشد." };
  if (state.routeLog.length > 1) return { kind: "back", why: "در این صفحه به بن‌بست خوردم؛ برمی‌گردم." };
  return { kind: "abandon", reason: "dead_end", why: "چیز مفیدی برای ادامه پیدا نکردم." };
}

function nextFieldToFill(fields: FieldInfo[], scenario: Scenario, data: DataBag, state: RunState, route: string): Decision | null {
  for (const f of fields) {
    const key = `${route}|${fieldKey(f)}`;
    // Sort/filter widgets are not part of a data-entry form; a user filling
    // the upload form does not stop to re-sort the home list.
    if (/مرتب|چیدمان|فیلتر/.test(norm(`${f.label} ${f.placeholder}`)) && scenario.type !== "task" && scenario.type !== "discovery") continue;
    if (f.tag === "select") {
      if (state.filled.has(key)) continue;
      const want = desiredOption(f, scenario, data);
      const option = f.options?.find((o) => want && overlap(o, tokens(want)) > 0) ?? f.options?.[1] ?? f.options?.[0];
      if (!option) continue;
      state.filled.add(key);
      return { kind: "select", probe: f.probe, value: option, label: f.label || f.placeholder || "انتخاب", why: `برای «${f.label || f.placeholder}» گزینهٔ «${option}» را انتخاب می‌کنم.` };
    }
    if (f.type === "select" || f.tag === "button") {
      if (state.filled.has(key)) continue;
      const want = desiredOption(f, scenario, data);
      if (!want && f.tag !== "button" && !(scenario.type === "form" || scenario.type === "payment")) continue;
      state.pendingSelectValue = want ?? "";
      state.pendingSelectKey = key;
      return { kind: "click", probe: f.probe, label: f.label || f.placeholder || "انتخاب", why: `برای «${f.label || f.placeholder}» گزینه‌ها را باز می‌کنم.` };
    }
    if (f.value) continue;
    if (state.filled.has(key)) continue;
    const v = valueForField(f, scenario, data, state);
    if (v == null) continue;
    return { kind: "fill", probe: f.probe, value: v, label: f.label || f.placeholder || f.name, fieldType: f.type, why: `«${f.label || f.placeholder || f.name}» را پر می‌کنم.` };
  }
  return null;
}

function decideInAuthDialog(input: DecideInput, scope: ControlInfo[]): Decision {
  const { scenario, snap, state, data, persona } = input;
  const fields = snap.fields.filter((f) => f.inDialog);
  const wantsRegister = Boolean(scenario.formData?.fullName);
  const hasData = Boolean(scenario.credentials || scenario.formData);

  // Incidental auth wall (the persona was doing something else): a real user
  // looks at it once, maybe peeks at the register tab, then closes it and
  // keeps browsing. They do not keep pressing "login" with an empty form.
  if (!hasData && scenario.type !== "auth" && scenario.type !== "negative") {
    const regTab = scope.find((c) => c.role === "tab" && /ثبت/.test(c.name));
    if (regTab && !state.dialogSeen.has("auth-register-peek")) {
      state.dialogSeen.add("auth-register-peek");
      return { kind: "click", probe: regTab.probe, label: regTab.name, why: "فرم ورود باز شد؛ تب ثبت‌نام را هم نگاه می‌کنم." };
    }
    const close = scope.find((c) => c.role === "button" && /بستن|لغو|انصراف|Close|×/i.test(c.name));
    if (close) return { kind: "click", probe: close.probe, label: close.name, why: "حسابی ندارم؛ این فرم را می‌بندم و به گشتن ادامه می‌دهم." };
    return { kind: "escape", why: "حسابی ندارم؛ فرم را با Escape می‌بندم." };
  }

  // switch tab when the register form is wanted but the name field is absent
  const hasNameField = fields.some((f) => norm(f.label).includes("نام"));
  const regTab = scope.find((c) => c.role === "tab" && /ثبت/.test(c.name));
  const loginTab = scope.find((c) => c.role === "tab" && /^ورود/.test(c.name));
  if (wantsRegister && !hasNameField && regTab) {
    return { kind: "click", probe: regTab.probe, label: regTab.name, why: "برای ساختن حساب، تب ثبت‌نام را انتخاب می‌کنم." };
  }
  if (!wantsRegister && scenario.type === "negative" && state.negPhase >= 2 && regTab) {
    return { kind: "click", probe: regTab.probe, label: regTab.name, why: "می‌خواهم خطای رمز کوتاه در ثبت‌نام را هم ببینم." };
  }

  // negative scenario: deliberately submit empty first
  if (scenario.type === "negative" && state.negPhase === 0) {
    const submit = submitButton(snap, scope, /ورود به حساب|ایجاد حساب|ورود|ثبت/);
    if (submit) {
      state.negPhase = 1;
      return { kind: "click", probe: submit.probe, label: submit.name, why: "عمداً فرم خالی را می‌فرستم تا ببینم چه خطایی می‌دهد." };
    }
  }

  for (const f of fields) {
    if (f.type === "select" || f.tag === "button") continue;
    if (f.value) continue;
    const key = `${snap.hash}|${fieldKey(f)}`;
    if (state.filled.has(key)) continue;
    let v = valueForField(f, scenario, data, state);
    if (v == null) continue;
    if (scenario.type === "negative" && state.negPhase === 2 && /رمز/.test(norm(f.label)) && f.type === "password") v = "123";
    return { kind: "fill", probe: f.probe, value: v, label: f.label || f.placeholder, fieldType: f.type, why: "فیلد را پر می‌کنم." };
  }

  const submit = submitButton(snap, scope, /ورود به حساب|ایجاد حساب|ورود|ثبت/);
  if (submit) {
    if (scenario.type === "negative" && state.negPhase === 1) {
      state.negPhase = 2;
    } else if (scenario.type === "negative" && state.negPhase === 2) {
      state.negPhase = 3;
    }
    return { kind: "click", probe: submit.probe, label: submit.name, why: "فرم را فرستادم/دوباره می‌فرستم." };
  }
  const close = scope.find((c) => c.role === "button" && /بستن|لغو/.test(c.name));
  if (close) return { kind: "click", probe: close.probe, label: close.name, why: "فرم را می‌بندم." };
  return { kind: "escape", why: "بستن فرم با Escape." };
}

function decideKeyboard(input: DecideInput): Decision {
  const { state, focused } = input;
  const name = focused?.name ?? "";
  if (state.keyboardTabs > 70) return { kind: "abandon", reason: "keyboard_trap", why: "بعد از کلی Tab هنوز به فرم ورود نرسیدم." };
  if (/باز کردن منو/.test(name) && !state.keyboardDrawerOpened) {
    state.keyboardDrawerOpened = true;
    return { kind: "enter", why: "فوکوس روی دکمهٔ منو است؛ با Enter بازش می‌کنم." };
  }
  if (/ورود|ثبت/.test(name)) return { kind: "enter", why: "فوکوس روی «ورود/ثبت‌نام» است؛ Enter می‌زنم." };
  return { kind: "tab", why: "با Tab به جلو می‌روم تا کنترل بعدی را ببینم." };
}

function describeChoice(c: ControlInfo, goalBag: string[], persona: Persona): string {
  const hit = overlap(c.name, goalBag);
  if (hit > 0.2) return `«${c.name}» به هدفم نزدیک به نظر می‌رسد.`;
  if (c.region === "bottom-nav") return "از نوار پایین صفحه استفاده می‌کنم.";
  if (c.region === "header") return "این گزینه در منوی اصلی است و واضح به نظر می‌رسد.";
  if (persona.exploration.menuAffinity > 0.6) return "کنجکاوم؛ این گزینه را امتحان می‌کنم.";
  return "این گزینه را امتحان می‌کنم.";
}

export function buildThought(input: DecideInput, decision: Decision): MentalModel {
  const { persona, scenario, snap, state } = input;
  const goalBag = tokens(`${scenario.goal} ${scenario.query ?? ""}`);
  const nearGoal = overlap(snap.text, goalBag) > 0.15;
  const jargon = ["فورک", "MR", "merge", "OCR", "Git", "کامیت", "درفت", "ورژن", "نسخه", "API"].filter((j) => snap.text.includes(j));
  const trustLinks = snap.controls.filter((c) => /قوانین|حریم خصوصی|درباره|تماس/.test(c.name)).map((c) => c.name);
  const unlabeled = snap.counts.unlabeled;
  const confusion: string[] = [];
  if (persona.traits.complexitySensitivity >= 4 && jargon.length > 0) confusion.push(`اصطلاحات ناآشنا: ${jargon.slice(0, 4).join("، ")}`);
  if (unlabeled > 0) confusion.push(`${unlabeled} کنترل بدون نام مشخص`);
  if (snap.textLength < 80) confusion.push("صفحه تقریباً خالی است");
  return {
    simulated: true,
    whereAmI: `«${snap.h1 || snap.title || "بدون عنوان"}» (${snap.hash})`,
    whatDoesThisPageDo: snap.text.replace(/\s+/g, " ").slice(0, 140) || "صفحه چیز قابل خواندنی نشان نمی‌دهد.",
    nextStep: decisionLabel(decision),
    canReachGoal: nearGoal ? "فکر می‌کنم جای درستی هستم؛ نشانه‌هایی از هدفم دیده می‌شود." : "هنوز مطمئن نیستم به هدفم نزدیک شده باشم.",
    trust: trustLinks.length ? `نشانه‌های اعتماد دیدم: ${trustLinks.slice(0, 3).join("، ")}` : "هنوز نشانهٔ اعتماد روشنی (قوانین/حریم خصوصی/درباره) ندیدم.",
    confusing: confusion.length ? confusion.join("؛ ") : "چیز مشخصاً گیج‌کننده‌ای ندیدم.",
    worthContinuing: state.noChangeStreak >= 2 ? "دو بار پشت سر هم هیچ اتفاقی نیفتاد؛ دارم دلسرد می‌شوم." : "فعلاً ارزش ادامه دادن دارد.",
    betterThanExpected: state.goalProgress || state.errorsSeen === 0 ? "هنوز قضاوت زود است." : "خطاها بیشتر از انتظارم بود.",
  };
}

export function decisionLabel(d: Decision): string {
  switch (d.kind) {
    case "click":
      return `کلیک روی «${d.label}»`;
    case "fill":
      return `پر کردن «${d.label}» با مقدار آزمایشی`;
    case "choose_option":
      return `انتخاب «${d.label}»`;
    case "submit":
      return `ارسال فرم (${d.label})`;
    case "tab":
      return "Tab بعدی";
    case "enter":
      return "Enter";
    case "escape":
      return "Escape";
    case "scroll":
      return `اسکرول ${d.direction === "down" ? "به پایین" : "به بالا"}`;
    case "back":
      return "بازگشت به صفحهٔ قبل";
    case "wait":
      return `صبر (${d.ms}ms)`;
    case "abandon":
      return `رها کردن کار (${d.reason})`;
    case "select":
      return `انتخاب مقدار «${d.value}»`;
  }
}
