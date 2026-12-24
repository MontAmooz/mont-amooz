// UX persona runner — shared types and small utilities.
// Runs under bun from the repo root; Playwright comes from the project's own
// node_modules (same engine the E2E suite and the Playwright MCP use).

export interface PersonaTraits {
  digitalLiteracy: number;
  serviceFamiliarity: number;
  patience: number;
  complexitySensitivity: number;
  trustSensitivity: number;
  precision: number;
  exploration: number;
  speed: number;
}

export interface Persona {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  traits: PersonaTraits;
  goal: string;
  expectations: string[];
  decisionStyle: string;
  errorBehavior: "reread_retry" | "abandon_fast" | "reload" | "inspect_console" | "try_alternative" | "ask_for_help";
  priorities: string[];
  device: { kind: "desktop" | "mobile"; viewport: { width: number; height: number }; hasTouch: boolean; mobile?: boolean };
  network: "normal" | "slow3g";
  accessibility: { mode: "none" | "keyboard" | "low-vision"; zoom: number };
  exploration: {
    searchFirst: number;
    navBreadth: number;
    contentDepth: number;
    menuAffinity: number;
    filterAffinity: number;
    avoidAuth: number;
    maxSteps: number;
    maxMs: number;
    waitAfterActionMs: number;
    maxRetries: number;
    scrollsPerPage: number;
    typingDelayMs: number;
    typoRate: number;
  };
  interests: string[];
  avoidActions: string[];
  voice: { tone: string; sampleQuotes: string[] };
}

export interface ScenarioSuccess {
  hashPrefix?: string;
  hashIn?: string[];
  selector?: string;
  textAny?: string[];
  minTextLength?: number;
  scrollProgressMin?: number;
  errorsSeen?: number;
  routesVisited?: { from: string[]; min: number };
  dialogOpened?: string;
}

export interface Scenario {
  id: string;
  title: string;
  goal: string;
  type: "discovery" | "task" | "reading" | "auth" | "negative" | "form" | "mobile" | "a11y" | "performance" | "payment";
  startHash: string;
  query?: string;
  credentials?: { email: string; password: string };
  preAuth?: { email: string; password: string };
  formData?: Record<string, string>;
  autoEngage?: boolean;
  featureRoutes?: string[];
  networkOverride?: "slow3g";
  success: ScenarioSuccess;
  sensitive?: boolean;
  notes?: string;
}

export interface MatrixEntry {
  scenario: string;
  personas: string[];
  runs: number;
}

export interface ControlInfo {
  probe: string;
  tag: string;
  role: string;
  name: string;
  href?: string;
  type?: string;
  disabled: boolean;
  box: { x: number; y: number; w: number; h: number };
  inViewport: boolean;
  region: "header" | "bottom-nav" | "footer" | "main" | "dialog" | "other";
  dialog?: string;
}

export interface FieldInfo {
  probe: string;
  labelProbe?: string;
  group?: string;
  tag: string;
  type: string;
  name: string;
  label: string;
  placeholder: string;
  value: string;
  required: boolean;
  invalid: boolean;
  inDialog: boolean;
  options?: string[];
}

export interface DialogInfo {
  name: string;
  text: string;
  controls: ControlInfo[];
}

export interface Snapshot {
  at: number;
  url: string;
  hash: string;
  title: string;
  h1: string;
  headings: string[];
  text: string;
  textLength: number;
  controls: ControlInfo[];
  fields: FieldInfo[];
  dialogs: DialogInfo[];
  listboxOptions: string[];
  alerts: string[];
  overflowX: boolean;
  scroll: { y: number; progress: number };
  fingerprint: string;
  counts: { links: number; buttons: number; unlabeled: number; tinyTargets: number };
}

export type Decision =
  | { kind: "click"; probe: string; label: string; why: string }
  | { kind: "fill"; probe: string; value: string; label: string; fieldType: string; why: string }
  | { kind: "select"; probe: string; value: string; label: string; why: string }
  | { kind: "choose_option"; probe: string; label: string; why: string }
  | { kind: "submit"; probe?: string; label: string; why: string }
  | { kind: "tab"; shift?: boolean; why: string }
  | { kind: "enter"; why: string }
  | { kind: "escape"; why: string }
  | { kind: "scroll"; direction: "down" | "up"; why: string }
  | { kind: "back"; why: string }
  | { kind: "wait"; ms: number; why: string }
  | { kind: "abandon"; reason: string; why: string };

export interface MentalModel {
  simulated: true;
  whereAmI: string;
  whatDoesThisPageDo: string;
  nextStep: string;
  canReachGoal: string;
  trust: string;
  confusing: string;
  worthContinuing: string;
  betterThanExpected: string;
}

export interface StepRecord {
  i: number;
  atMs: number;
  action: Decision;
  routeBefore: string;
  routeAfter: string;
  changed: boolean;
  alerts: string[];
  consoleErrors: Array<{ text: string; at: number }>;
  pageErrors: Array<{ text: string; at: number }>;
  networkFailures: Array<{ url: string; status?: number; failure?: string; at: number }>;
  timing: { actionMs: number; settleMs: number };
  screenshot?: string;
  thought: MentalModel;
  focused?: { name: string; role: string; visibleFocus: boolean };
  observed?: { h1: string; textLength: number; dialogs: string[]; overflowX: boolean; scrollProgress: number; controls: number };
}

export interface FrictionEvent {
  kind:
    | "console_error"
    | "page_error"
    | "network_failure"
    | "no_change_click"
    | "auth_wall"
    | "overflow_x"
    | "tiny_target"
    | "unlabeled_control"
    | "jargon_overload"
    | "slow_content"
    | "dead_end"
    | "focus_lost"
    | "click_blocked"
    | "form_error_unclear";
  at: number;
  step: number;
  route: string;
  label: string;
  detail: string;
  severity: "low" | "medium" | "high";
}

export interface RunRecord {
  runId: string;
  personaId: string;
  personaName: string;
  scenarioId: string;
  scenarioTitle: string;
  repeat: number;
  seed: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  outcome: "success" | "partial" | "abandoned" | "blocked" | "error";
  outcomeReason: string;
  steps: StepRecord[];
  friction: FrictionEvent[];
  metrics: {
    steps: number;
    routeVisits: Record<string, number>;
    uniqueRoutes: number;
    clicks: number;
    fills: number;
    formSubmissions: number;
    consoleErrors: number;
    pageErrors: number;
    networkFailures: number;
    noOpClicks: number;
    authWalls: number;
    errorsSeen: number;
    scrollProgressMax: number;
    screenshots: number;
    avgStepMs: number;
  };
  final: {
    hash: string;
    h1: string;
    textLength: number;
    mentalModel: MentalModel;
  };
  environment: {
    baseUrl: string;
    viewport: string;
    network: string;
    accessibility: string;
    preAuthed: boolean;
    browser: string;
  };
  screenshots: string[];
}

// ---------- utilities ----------

/** Deterministic PRNG so every run is reproducible from its seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Persian-aware normalization for matching (ي/ك variants, ZWNJ, digits kept). */
export function norm(s: string): string {
  return (s || "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/[\[\]«»()،.,؛:!?"'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function tokens(s: string): string[] {
  return norm(s)
    .split(" ")
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

const STOPWORDS = new Set(["یک", "را", "از", "به", "در", "با", "که", "این", "آن", "من", "ما", "شما", "او", "برای", "هم", "یا", "و", "اما", "شده", "شد", "است", "هست", "می", "کن", "کنم", "باز", "چه"]);

/** Overlap between a text and a token bag, 0..1. */
export function overlap(textOrTokens: string | string[], bag: string[]): number {
  const ts = Array.isArray(textOrTokens) ? textOrTokens : tokens(textOrTokens);
  if (bag.length === 0) return 0;
  let hit = 0;
  for (const b of bag) if (ts.some((t) => t.includes(b) || b.includes(t))) hit++;
  return hit / bag.length;
}

/** Raw number of goal-token hits in a text (not diluted by bag length). */
export function hitCount(textOrTokens: string | string[], bag: string[]): number {
  const ts = Array.isArray(textOrTokens) ? textOrTokens : tokens(textOrTokens);
  let hit = 0;
  for (const b of bag) if (ts.some((t) => t.includes(b) || b.includes(t))) hit++;
  return hit;
}

export function routeOf(href: string | undefined): string {
  if (!href) return "";
  const i = href.indexOf("?");
  return (i === -1 ? href : href.slice(0, i)) || href;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function slug(s: string): string {
  return s
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function nowIso(): string {
  return new Date().toISOString();
}
