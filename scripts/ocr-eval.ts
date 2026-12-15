#!/usr/bin/env bun
// P31.9 — manual OCR evaluation harness (design §6 evaluation plan, §10 P31.9
// row). Runs the real preprocessing + engine adapter page by page over a
// fixture set (image/PDF + expected Markdown), computes Persian-aware text,
// LaTeX, table, hallucination, latency and confidence metrics, and gates on the
// research thresholds unless --no-thresholds is given.
//
// This is NOT a required CI check: no golden-file OCR comparison runs in CI
// (design §11.5). It needs no database and no worker — only the OCR engine
// boundary (src/lib/ocr), so it never imports src/lib/db.ts or storage.ts.
//
// Usage:
//   bun scripts/ocr-eval.ts [--fixtures <dir>] [--engine fake|http] [--limit N]
//                           [--json <file>] [--no-thresholds] [--help]
//
// Engine selection: --engine wins over OCR_ENGINE (default fake in dev/test).
// `http` needs OCR_ENGINE_URL (and optionally OCR_ENGINE_API_KEY).
//
// Fixture layout (see tests/ocr-eval/fixtures/README.md):
//   <name>.png|jpg|jpeg|webp|pdf   source page(s)
//   <name>.expected.md            expected Markdown+LaTeX; for multi-page
//                                 sources split pages with `<!-- page N -->`
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import { normalizeMathDelimiters, normalizePageMarkdown } from "../src/lib/ocr/assemble";
import type { OcrEngine, OcrPageInput } from "../src/lib/ocr/engine";
import { createOcrEngineFromEnv } from "../src/lib/ocr/engines/http";
import { normalizeImage } from "../src/lib/ocr/preprocess/images";
import { renderPdfPages } from "../src/lib/ocr/preprocess/pdf";

// ---------- thresholds (P30 research §6.3, proposal) ----------

export interface EvalThresholds {
  /** Scanned printed Persian: CER ≤ 3%. */
  textCer: number;
  /** Scanned printed Persian: WER ≤ 10%. */
  textWer: number;
  /**
   * Formula similarity ≥ 0.90. The research doc's primary formula metric is
   * CDM; this harness scores normalized LaTeX edit similarity (its secondary
   * metric) because CDM needs a model, so 0.90 here is a proxy, not a CDM result.
   */
  formulaSimilarity: number;
  /** Offline stand-in for the compile-rate gate (≥ 98%): balanced delimiters. */
  formulaStructuralRate: number;
  /** Table TEDS ≥ 0.85 (TEDS-lite here). */
  tableTedsLite: number;
  /** Not in the research doc: project-chosen first proposal for the proxy. */
  hallucinationRate: number;
}

export const DEFAULT_THRESHOLDS: EvalThresholds = {
  textCer: 0.03,
  textWer: 0.1,
  formulaSimilarity: 0.9,
  formulaStructuralRate: 0.98,
  tableTedsLite: 0.85,
  hallucinationRate: 0.05,
};

// ---------- Persian-aware normalization ----------

const DIGIT_MAP = new Map<string, string>([
  ...Array.from("۰۱۲۳۴۵۶۷۸۹", (d, i) => [d, String(i)] as const),
  ...Array.from("٠١٢٣٤٥٦٧٨٩", (d, i) => [d, String(i)] as const),
]);

/**
 * Normalization shared by every text metric (P30 research §6.2): Arabic
 * yeh/kaf → Persian, alef variants (أ/إ/آ → ا) and ة → ه, Persian and
 * Arabic-Indic digits → ASCII, ZWNJ/ZWJ folded to a word boundary (space),
 * tatweel and harakat removed, whitespace collapsed. Applied to BOTH sides, so
 * a model is never punished for a spelling the reference also uses.
 *
 * Folding آ → ا drops the hamza: the base CER cannot distinguish آب from اب.
 * That is deliberate (a diacritic-aware CER is a secondary research metric this
 * harness does not implement), and it is symmetric, so it never favors a model.
 */
export function normalizePersian(text: string): string {
  let out = text.normalize("NFC");
  out = out.replace(/[يى]/g, "ی").replace(/ك/g, "ک");
  out = out.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه");
  out = out.replace(/[۰-۹٠-٩]/g, (d) => DIGIT_MAP.get(d) ?? d);
  out = out.replace(/[\u200C\u200D]/g, " "); // ZWNJ / ZWJ: word boundary, not deletion
  out = out.replace(/\u0640/g, ""); // tatweel
  out = out.replace(/[\u064B-\u065F\u0670]/g, ""); // harakat
  return out.replace(/\s+/g, " ").trim();
}

// ---------- edit distance ----------

/** Levenshtein distance over arbitrary comparable arrays, two rows of memory. */
export function levenshtein<T>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = new Array<number>(b.length + 1);
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

function chars(text: string): string[] {
  return Array.from(text);
}

function words(text: string): string[] {
  const normalized = normalizePersian(text);
  return normalized ? normalized.split(" ") : [];
}

/** Character error rate; an empty reference scores 1 when anything was output. */
export function cer(expected: string, actual: string): number {
  const e = chars(normalizePersian(expected));
  const a = chars(normalizePersian(actual));
  if (e.length === 0) return a.length === 0 ? 0 : 1;
  return levenshtein(e, a) / e.length;
}

/** Word error rate with the same empty-reference convention as CER. */
export function wer(expected: string, actual: string): number {
  const e = words(expected);
  const a = words(actual);
  if (e.length === 0) return a.length === 0 ? 0 : 1;
  return levenshtein(e, a) / e.length;
}

export interface TextMetrics {
  cer: number;
  wer: number;
  charErrors: number;
  expectedChars: number;
  wordErrors: number;
  expectedWords: number;
}

/** Raw counts are kept so the aggregate is a pooled micro-average. */
export function textMetrics(expected: string, actual: string): TextMetrics {
  const e = chars(normalizePersian(expected));
  const a = chars(normalizePersian(actual));
  const ew = words(expected);
  const aw = words(actual);
  return {
    cer: e.length === 0 ? (a.length === 0 ? 0 : 1) : levenshtein(e, a) / e.length,
    wer: ew.length === 0 ? (aw.length === 0 ? 0 : 1) : levenshtein(ew, aw) / ew.length,
    charErrors: levenshtein(e, a),
    expectedChars: e.length,
    wordErrors: levenshtein(ew, aw),
    expectedWords: ew.length,
  };
}

// ---------- Markdown → text / math ----------

export interface MathExtraction {
  /** Markdown with math spans removed (code preserved). */
  text: string;
  /** Raw formulas in reading order, without delimiters. */
  formulas: string[];
  /** An opener was never closed (the content stays in `text`). */
  unbalanced: boolean;
}

/**
 * Split Markdown into prose and `$…$` / `$$…$$` formulas (after normalizing
 * `\(…\)`/`\[…\]`). Fenced and inline code are skipped, escaped `\$` is literal.
 * A lone `$` (currency) is treated as an opener exactly like the assembler does.
 */
export function extractMathSpans(markdown: string): MathExtraction {
  const input = normalizeMathDelimiters(markdown);
  let text = "";
  const formulas: string[] = [];
  let buffer = "";
  let state: "none" | "inline" | "display" = "none";
  let i = 0;

  const push = (chunk: string) => {
    if (state === "none") text += chunk;
    else buffer += chunk;
  };

  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\") {
      push(input.slice(i, i + 2));
      i += 2;
      continue;
    }
    if (input.startsWith("```", i)) {
      const end = input.indexOf("```", i + 3);
      const segment = input.slice(i, end === -1 ? input.length : end + 3);
      push(segment);
      i += segment.length;
      continue;
    }
    if (ch === "`") {
      const end = input.indexOf("`", i + 1);
      const segment = input.slice(i, end === -1 ? input.length : end + 1);
      push(segment);
      i += segment.length;
      continue;
    }
    if (ch === "$") {
      let run = 1;
      while (input[i + run] === "$") run++;
      if (state === "none") {
        state = run >= 2 ? "display" : "inline";
        buffer = "";
        i += run >= 2 ? 2 : 1;
      } else if (state === "display") {
        if (run >= 2) {
          formulas.push(buffer);
          buffer = "";
          state = "none";
          i += 2;
        } else {
          buffer += "$";
          i += 1;
        }
      } else {
        formulas.push(buffer);
        buffer = "";
        state = "none";
        i += 1;
      }
      continue;
    }
    push(ch);
    i++;
  }

  const unbalanced = state !== "none";
  if (unbalanced) text += buffer;
  return { text, formulas, unbalanced };
}

/** Strip Markdown structure so CER/WER compare content, not syntax. */
export function markdownToPlainText(markdown: string): string {
  return extractMathSpans(markdown)
    .text.replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/`+/g, "")
    .replace(/[*_~]{1,3}/g, "")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- LaTeX metrics ----------

/**
 * Tokenize LaTeX: a control word (`\frac`), a control symbol (`\{`), a brace,
 * or one character. Whitespace is not a token (TeX ignores it), which is why
 * token comparison treats `\frac ab` and `\frac{a}{b}` as equal.
 */
export function latexTokens(latex: string): string[] {
  const source = latex.replace(/\$+/g, "").trim();
  const tokens: string[] = [];
  for (let i = 0; i < source.length; ) {
    const ch = source[i];
    if (ch === "\\") {
      const match = /^\\(?:[a-zA-Z]+|.)/.exec(source.slice(i));
      const token = match ? match[0] : "\\";
      tokens.push(token);
      i += token.length;
      continue;
    }
    if (!/\s/.test(ch)) tokens.push(ch);
    i++;
  }

  const normalized: string[] = [];
  for (const token of tokens) {
    if (token === "\\left" || token === "\\right") continue;
    if (token === "\\dfrac" || token === "\\tfrac") normalized.push("\\frac");
    else if (["\\,", "\\;", "\\:", "\\!", "\\ "].includes(token)) continue;
    else normalized.push(token);
  }

  // `{x}` around a single token is redundant: x^{2} ≡ x^2, \frac{a}{b} ≡ \frac a b.
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i + 2 < normalized.length; i++) {
      if (
        normalized[i] === "{" &&
        normalized[i + 2] === "}" &&
        normalized[i + 1] !== "{" &&
        normalized[i + 1] !== "}"
      ) {
        normalized.splice(i, 1); // {
        normalized.splice(i + 1, 1); // } (the token now sits at i)
        changed = true;
        break;
      }
    }
  }
  return normalized;
}

/**
 * Canonical spelling for formula comparison: token sequence joined by spaces.
 * Deliberately does NOT try to prove semantic equivalence (that is CDM's job).
 */
export function normalizeLatex(latex: string): string {
  return latexTokens(latex).join(" ");
}

/**
 * Cheap structural validity check standing in for a KaTeX compile gate:
 * balanced braces, matching `\left`/`\right`, matching `\begin`/`\end`.
 */
export function latexStructuralIssues(latex: string): string[] {
  const issues = new Set<string>();
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    if (latex[i] === "\\") {
      i++; // escaped character or command start: \{ and \} are literal
      continue;
    }
    if (latex[i] === "{") depth++;
    else if (latex[i] === "}") {
      depth--;
      if (depth < 0) issues.add("brace");
    }
  }
  if (depth !== 0) issues.add("brace");

  const count = (re: RegExp) => (latex.match(re) ?? []).length;
  if (count(/\\left(?![a-zA-Z])/g) !== count(/\\right(?![a-zA-Z])/g)) issues.add("left-right");

  // Nested environments must close in LIFO order, so a positional comparison
  // of begin/end lists would wrongly flag \begin{aligned}\begin{matrix}….
  const stack: string[] = [];
  for (const m of latex.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
    if (m[1] === "begin") stack.push(m[2]);
    else if (stack.pop() !== m[2]) issues.add("environment");
  }
  if (stack.length > 0) issues.add("environment");
  return [...issues];
}

export interface FormulaMetrics {
  /** 1 − mean normalized edit distance, with missing/extra formulas as errors. */
  similarity: number;
  pairs: number;
  expected: number;
  actual: number;
  structuralOk: number;
  structuralIssues: string[];
  /** Raw numerator/denominator for pooling across fixtures. */
  scoreSum: number;
  denominator: number;
  /** max(expected, actual): an extra formula is a miss for the structural rate too. */
  structuralDenominator: number;
}

export function formulaMetrics(expected: string[], actual: string[]): FormulaMetrics {
  const pairs = Math.min(expected.length, actual.length);
  const structuralIssues: string[] = [];
  let scoreSum = 0;
  let structuralOk = 0;

  for (let i = 0; i < pairs; i++) {
    const e = latexTokens(expected[i]);
    const a = latexTokens(actual[i]);
    const distance = e.length === 0 ? (a.length === 0 ? 0 : 1) : levenshtein(e, a) / e.length;
    const issues = latexStructuralIssues(actual[i]);
    if (issues.length === 0) {
      structuralOk++;
      scoreSum += 1 - Math.min(1, distance);
    } else {
      // An unbalanced formula gets no partial credit: it is a hard gate.
      structuralIssues.push(...issues.map((issue) => `${issue}@${i + 1}`));
    }
  }

  const extra = actual.length - pairs;
  const denominator = Math.max(1, expected.length + extra);
  return {
    similarity: scoreSum / denominator,
    pairs,
    expected: expected.length,
    actual: actual.length,
    structuralOk,
    structuralIssues,
    scoreSum,
    denominator,
    structuralDenominator: Math.max(expected.length, actual.length),
  };
}

// ---------- tables (TEDS-lite) ----------

export interface MarkdownTable {
  rows: string[][];
}

/**
 * Parse GitHub-style pipe tables. TEDS-lite below is a flat approximation of
 * TEDS: it compares cells at the same grid position and does not model row/col
 * spans or the table tree, so read it as a cheap regression signal only.
 */
export function parseMarkdownTables(markdown: string): MarkdownTable[] {
  const lines = markdown.split("\n");
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
  const isSeparator = (line: string) =>
    line.includes("|") &&
    splitRow(line).length > 0 &&
    splitRow(line).every((cell) => /^:?-{2,}:?$/.test(cell));

  const tables: MarkdownTable[] = [];
  const fence = /^\s*(`{3,}|~{3,})/;
  let inFence: string | null = null;
  for (let i = 0; i < lines.length - 1; i++) {
    const fenceMatch = fence.exec(lines[i]);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (inFence === null) inFence = marker;
      else if (inFence === marker) inFence = null;
      continue;
    }
    if (inFence !== null) continue;
    if (!lines[i].includes("|") || !isSeparator(lines[i + 1])) continue;
    const rows = [splitRow(lines[i])];
    let j = i + 2;
    while (j < lines.length && lines[j].includes("|")) {
      rows.push(splitRow(lines[j]));
      j++;
    }
    tables.push({ rows });
    i = j - 1;
  }
  return tables;
}

function cellSimilarity(expected: string, actual: string): number {
  const e = normalizePersian(expected);
  const a = normalizePersian(actual);
  if (e.length === 0) return a.length === 0 ? 1 : 0;
  return 1 - Math.min(1, levenshtein(chars(e), chars(a)) / e.length);
}

export interface TableMetrics {
  tedsLite: number;
  tables: number;
}

export function tableTedsLite(
  expected: MarkdownTable[],
  actual: MarkdownTable[]
): TableMetrics | null {
  if (expected.length === 0) return null;
  const scores: number[] = [];
  for (let t = 0; t < expected.length; t++) {
    const e = expected[t];
    const a = actual[t];
    if (!a) {
      scores.push(0);
      continue;
    }
    const rows = Math.max(e.rows.length, a.rows.length);
    const cols = Math.max(...e.rows.map((r) => r.length), ...a.rows.map((r) => r.length), 0);
    if (rows === 0 || cols === 0) {
      scores.push(1);
      continue;
    }
    let similarity = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        similarity += cellSimilarity(e.rows[r]?.[c] ?? "", a.rows[r]?.[c] ?? "");
      }
    }
    scores.push(similarity / (rows * cols));
  }
  // An extra table the reference does not have counts as a miss.
  const extras = Math.max(0, actual.length - expected.length);
  for (let i = 0; i < extras; i++) scores.push(0);
  return {
    tedsLite: scores.reduce((sum, s) => sum + s, 0) / scores.length,
    tables: expected.length,
  };
}

// ---------- hallucination proxy ----------

function hallucinationWords(text: string): string[] {
  const normalized = normalizePersian(text).replace(/[^\p{L}\p{N}\s]/gu, "");
  return normalized ? normalized.split(" ") : [];
}

/**
 * Proxy for invented content: the share of output words that never appear in
 * the source text layer. Only meaningful when the source HAS a text layer
 * (image-only scans return null). Word-set membership, not a proof of
 * hallucination: a real engine may legitimately reorder or correct the layer.
 */
export function hallucinationRate(outputText: string, sourceText: string | undefined): number | null {
  if (!sourceText || sourceText.trim().length === 0) return null;
  const out = hallucinationWords(outputText);
  if (out.length === 0) return 0;
  const source = new Set(hallucinationWords(sourceText));
  const unsupported = out.filter((word) => !source.has(word)).length;
  return unsupported / out.length;
}

// ---------- aggregate helpers ----------

/** Nearest-rank percentile over unsorted values; 0 for an empty list. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank];
}

// ---------- fixture discovery ----------

const SOURCE_KINDS = new Map<string, "image" | "pdf">([
  ["png", "image"],
  ["jpg", "image"],
  ["jpeg", "image"],
  ["webp", "image"],
  ["pdf", "pdf"],
]);

export interface EvalFixture {
  /** Relative path without extension, e.g. "persian-text". */
  name: string;
  sourcePath: string;
  expectedPath: string | null;
  kind: "image" | "pdf";
}

async function walkFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

export async function loadFixtures(dir: string, limit?: number): Promise<EvalFixture[]> {
  const files = (await walkFiles(dir)).sort();
  const fixtures: EvalFixture[] = [];
  for (const file of files) {
    const ext = path.extname(file).slice(1).toLowerCase();
    const kind = SOURCE_KINDS.get(ext);
    if (!kind) continue;
    const base = file.slice(0, -(ext.length + 1));
    const expectedPath = `${base}.expected.md`;
    let hasExpected = false;
    try {
      await fs.access(expectedPath);
      hasExpected = true;
    } catch {
      /* no expected file: reported as a skipped fixture */
    }
    fixtures.push({
      name: path.relative(dir, base).split(path.sep).join("/"),
      sourcePath: file,
      expectedPath: hasExpected ? expectedPath : null,
      kind,
    });
  }
  return limit !== undefined ? fixtures.slice(0, limit) : fixtures;
}

// ---------- expected pages ----------

/**
 * `<!-- page N -->` markers split a multi-page expected file. No markers means
 * one document-level reference compared against all actual pages joined.
 */
export function splitExpectedPages(markdown: string): string[] {
  const marker = /^\s*<!--\s*page\s+\d+\s*-->\s*$/;
  const lines = markdown.split("\n");
  if (!lines.some((line) => marker.test(line))) return [];
  const pages: string[] = [];
  let current: string[] = [];
  let started = false;
  for (const line of lines) {
    if (marker.test(line)) {
      // The first marker starts page 1: content before it stays at its top.
      if (started) {
        pages.push(current.join("\n").trim());
        current = [];
      }
      started = true;
    } else if (started || line.trim() !== "") {
      current.push(line);
    }
  }
  pages.push(current.join("\n").trim());
  return pages;
}

// ---------- report types ----------

export interface PageResult {
  pageNumber: number;
  confidence: number;
  warnings: string[];
  /** Engine call duration only; fixture total includes preprocessing. */
  engineMs: number;
  /** Display flag: the source page had a text layer. */
  textLayer: boolean;
  /** The SOURCE text layer (not the OCR output); feeds the hallucination proxy. */
  sourceText?: string;
  /** Normalized engine Markdown output. */
  markdown: string;
  /** Engine plain-text output. */
  text: string;
}

export interface FixtureResult {
  name: string;
  source: string;
  kind: "image" | "pdf";
  pages: PageResult[];
  text: TextMetrics;
  formula: FormulaMetrics;
  table: TableMetrics | null;
  hallucination: {
    rate: number;
    outputWords: number;
    unsupportedWords: number;
  } | null;
  confidence: { mean: number; min: number; lowPages: number };
  latency: { p50: number; p95: number };
  totalMs: number;
}

export interface ThresholdCheck {
  metric: string;
  label: string;
  value: number | null;
  threshold: number;
  comparison: "max" | "min";
  applicable: boolean;
  passed: boolean;
}

export interface EvalReport {
  generatedAt: string;
  engine: { id: string; version: string };
  fixtures: FixtureResult[];
  skipped: { name: string; reason: string }[];
  errors: { name: string; message: string }[];
  aggregate: {
    text: { cer: number; wer: number; expectedChars: number; expectedWords: number };
    formula: { similarity: number; structuralRate: number | null; expected: number };
    table: { tedsLite: number | null; tables: number };
    hallucination: { rate: number | null; outputWords: number };
    confidence: { mean: number; min: number; lowPages: number };
    latency: { p50: number; p95: number; totalMs: number };
    pages: number;
  };
  thresholds: { passed: boolean; checks: ThresholdCheck[] } | null;
  durationMs: number;
}

// ---------- running ----------

export interface RunEvalOptions {
  fixturesDir: string;
  /** Pre-built engine (tests); otherwise resolved from engineKind + env. */
  engine?: OcrEngine;
  engineKind?: string;
  limit?: number;
  /** null disables gating (--no-thresholds). */
  thresholds?: EvalThresholds | null;
  env?: NodeJS.ProcessEnv;
  onFixture?: (result: FixtureResult) => void;
}

/** Resolve the engine for a CLI kind, reusing the worker's fail-closed rules. */
export function resolveEngine(kind: string, env: NodeJS.ProcessEnv = process.env): OcrEngine {
  return createOcrEngineFromEnv({ ...env, OCR_ENGINE: kind });
}

function hasCommand(command: string): boolean {
  return !spawnSync(command, ["-v"], { stdio: "ignore" }).error;
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

async function evaluateFixture(
  fixture: EvalFixture,
  engine: OcrEngine,
  pdfAvailable: boolean
): Promise<FixtureResult | { skipped: string }> {
  if (!fixture.expectedPath) return { skipped: "no-expected-file" };
  if (fixture.kind === "pdf" && !pdfAvailable) return { skipped: "poppler-unavailable" };

  const source = await fs.readFile(fixture.sourcePath);
  const expectedRaw = await fs.readFile(fixture.expectedPath, "utf8");
  const expectedPages = splitExpectedPages(expectedRaw);
  const expectedWhole = expectedPages.length > 0 ? expectedPages.join("\n\n") : expectedRaw;

  const pages: PageResult[] = [];
  const started = performance.now();
  const evaluatePage = async (page: OcrPageInput) => {
    const at = performance.now();
    const result = await engine.recognizePage(page);
    pages.push({
      pageNumber: page.pageNumber,
      confidence: result.confidence,
      warnings: [...result.warnings],
      engineMs: performance.now() - at,
      textLayer: !!page.textLayer,
      ...(page.textLayer ? { sourceText: page.textLayer } : {}),
      markdown: normalizePageMarkdown(result.markdown),
      text: result.text,
    });
  };

  if (fixture.kind === "pdf") {
    for await (const page of renderPdfPages(source)) await evaluatePage(page);
  } else {
    const image = await normalizeImage(source);
    // dpi is unknown for direct images (the worker records 0 as well, P38).
    await evaluatePage({
      pageNumber: 1,
      image: image.data,
      mimeType: "image/png",
      width: image.width,
      height: image.height,
      dpi: 0,
    });
  }
  const totalMs = performance.now() - started;

  const actualJoined = pages.map((p) => p.markdown).join("\n\n");

  // Text: per page when the expected file has page markers, else document-level.
  let charErrors = 0;
  let expectedChars = 0;
  let wordErrors = 0;
  let expectedWords = 0;
  if (expectedPages.length > 0) {
    for (let i = 0; i < Math.max(expectedPages.length, pages.length); i++) {
      const m = textMetrics(
        markdownToPlainText(expectedPages[i] ?? ""),
        markdownToPlainText(pages[i]?.markdown ?? "")
      );
      charErrors += m.charErrors;
      expectedChars += m.expectedChars;
      wordErrors += m.wordErrors;
      expectedWords += m.expectedWords;
    }
  } else {
    const m = textMetrics(markdownToPlainText(expectedWhole), markdownToPlainText(actualJoined));
    charErrors = m.charErrors;
    expectedChars = m.expectedChars;
    wordErrors = m.wordErrors;
    expectedWords = m.expectedWords;
  }

  const expectedMath = extractMathSpans(expectedWhole);
  const actualMath = extractMathSpans(actualJoined);
  const formula = formulaMetrics(expectedMath.formulas, actualMath.formulas);

  const table = tableTedsLite(
    parseMarkdownTables(expectedWhole),
    parseMarkdownTables(actualJoined)
  );

  // Hallucination needs a text layer: compare the OUTPUT against the SOURCE
  // layer of the page (never the engine's own text, which would always match).
  let unsupported = 0;
  let outputWords = 0;
  let hallucinationApplicable = false;
  for (const page of pages) {
    if (!page.sourceText || page.sourceText.trim() === "") continue;
    const outputText = markdownToPlainText(page.markdown);
    const rate = hallucinationRate(outputText, page.sourceText);
    if (rate === null) continue;
    hallucinationApplicable = true;
    const wordsInPage = hallucinationWords(outputText).length;
    outputWords += wordsInPage;
    unsupported += Math.round(rate * wordsInPage);
  }

  const confidences = pages.map((p) => p.confidence);
  const engineTimes = pages.map((p) => p.engineMs);

  return {
    name: fixture.name,
    source: fixture.sourcePath,
    kind: fixture.kind,
    pages,
    text: {
      cer: expectedChars === 0 ? (charErrors === 0 ? 0 : 1) : charErrors / expectedChars,
      wer: expectedWords === 0 ? (wordErrors === 0 ? 0 : 1) : wordErrors / expectedWords,
      charErrors,
      expectedChars,
      wordErrors,
      expectedWords,
    },
    formula,
    table,
    hallucination: hallucinationApplicable
      ? { rate: outputWords === 0 ? 0 : unsupported / outputWords, outputWords, unsupportedWords: unsupported }
      : null,
    confidence: {
      mean: confidences.length === 0 ? 0 : confidences.reduce((s, c) => s + c, 0) / confidences.length,
      min: confidences.length === 0 ? 0 : Math.min(...confidences),
      lowPages: confidences.filter((c) => c < 0.5).length,
    },
    latency: { p50: percentile(engineTimes, 50), p95: percentile(engineTimes, 95) },
    totalMs,
  };
}

function aggregate(fixtures: FixtureResult[], pages: number): EvalReport["aggregate"] {
  const expectedChars = fixtures.reduce((s, f) => s + f.text.expectedChars, 0);
  const charErrors = fixtures.reduce((s, f) => s + f.text.charErrors, 0);
  const expectedWords = fixtures.reduce((s, f) => s + f.text.expectedWords, 0);
  const wordErrors = fixtures.reduce((s, f) => s + f.text.wordErrors, 0);

  const formulaDenominator = fixtures.reduce((s, f) => s + f.formula.denominator, 0);
  const formulaScore = fixtures.reduce((s, f) => s + f.formula.scoreSum, 0);
  const structuralDenominator = fixtures.reduce((s, f) => s + f.formula.structuralDenominator, 0);
  const structuralOk = fixtures.reduce((s, f) => s + f.formula.structuralOk, 0);
  const expectedFormulas = fixtures.reduce((s, f) => s + f.formula.expected, 0);

  const tableScores = fixtures.map((f) => f.table).filter((t): t is TableMetrics => t !== null);
  const tableTeds =
    tableScores.length === 0
      ? null
      : tableScores.reduce((s, t) => s + t.tedsLite, 0) / tableScores.length;

  const hallucinationFixtures = fixtures.filter((f) => f.hallucination !== null);
  const hallucinationWords = hallucinationFixtures.reduce(
    (s, f) => s + (f.hallucination?.outputWords ?? 0),
    0
  );
  const hallucinationUnsupported = hallucinationFixtures.reduce(
    (s, f) => s + (f.hallucination?.unsupportedWords ?? 0),
    0
  );

  const allPages = fixtures.flatMap((f) => f.pages);
  const confidences = allPages.map((p) => p.confidence);
  const engineTimes = allPages.map((p) => p.engineMs);

  return {
    text: {
      cer:
        expectedChars === 0
          ? fixtures.every((f) => f.text.cer === 0)
            ? 0
            : 1
          : charErrors / expectedChars,
      wer:
        expectedWords === 0
          ? fixtures.every((f) => f.text.wer === 0)
            ? 0
            : 1
          : wordErrors / expectedWords,
      expectedChars,
      expectedWords,
    },
    formula: {
      similarity: formulaScore / Math.max(1, formulaDenominator),
      structuralRate: structuralDenominator === 0 ? null : structuralOk / structuralDenominator,
      expected: expectedFormulas,
    },
    table: { tedsLite: tableTeds, tables: tableScores.reduce((s, t) => s + t.tables, 0) },
    hallucination: {
      rate: hallucinationWords === 0 ? null : hallucinationUnsupported / hallucinationWords,
      outputWords: hallucinationWords,
    },
    confidence: {
      mean: confidences.length === 0 ? 0 : confidences.reduce((s, c) => s + c, 0) / confidences.length,
      min: confidences.length === 0 ? 0 : Math.min(...confidences),
      lowPages: confidences.filter((c) => c < 0.5).length,
    },
    latency: { p50: percentile(engineTimes, 50), p95: percentile(engineTimes, 95), totalMs: 0 },
    pages,
  };
}

/** Apply the research thresholds to the aggregate; inapplicable metrics skip. */
export function evaluateThresholds(
  summary: EvalReport["aggregate"],
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS
): ThresholdCheck[] {
  const check = (
    metric: string,
    label: string,
    value: number | null,
    threshold: number,
    comparison: "max" | "min"
  ): ThresholdCheck => {
    const applicable = value !== null;
    return {
      metric,
      label,
      value,
      threshold,
      comparison,
      applicable,
      passed: !applicable || (comparison === "max" ? value <= threshold : value >= threshold),
    };
  };

  return [
    check("text.cer", "text CER", summary.text.expectedChars > 0 ? summary.text.cer : null, thresholds.textCer, "max"),
    check("text.wer", "text WER", summary.text.expectedWords > 0 ? summary.text.wer : null, thresholds.textWer, "max"),
    check(
      "formula.similarity",
      "formula similarity",
      summary.formula.expected > 0 ? summary.formula.similarity : null,
      thresholds.formulaSimilarity,
      "min"
    ),
    check(
      "formula.structuralRate",
      "formula structural rate",
      summary.formula.structuralRate,
      thresholds.formulaStructuralRate,
      "min"
    ),
    check(
      "table.tedsLite",
      "table TEDS-lite",
      summary.table.tedsLite,
      thresholds.tableTedsLite,
      "min"
    ),
    check(
      "hallucination.rate",
      "hallucination proxy",
      summary.hallucination.rate,
      thresholds.hallucinationRate,
      "max"
    ),
  ];
}

export async function runEval(options: RunEvalOptions): Promise<EvalReport> {
  const started = performance.now();
  const env = options.env ?? process.env;
  const engine =
    options.engine ?? resolveEngine(options.engineKind ?? env.OCR_ENGINE ?? "fake", env);

  const health = await engine.health();
  if (!health.ok) {
    throw new Error(`engine ${engine.id} is not healthy${health.detail ? `: ${health.detail}` : ""}`);
  }

  const fixtures = await loadFixtures(options.fixturesDir, options.limit);
  if (fixtures.length === 0) throw new Error(`no fixtures found in ${options.fixturesDir}`);
  const pdfAvailable = hasCommand("pdfinfo") && hasCommand("pdftoppm");
  const results: FixtureResult[] = [];
  const skipped: { name: string; reason: string }[] = [];
  const errors: { name: string; message: string }[] = [];

  for (const fixture of fixtures) {
    try {
      const result = await evaluateFixture(fixture, engine, pdfAvailable);
      if ("skipped" in result) {
        skipped.push({ name: fixture.name, reason: result.skipped });
      } else {
        results.push(result);
        options.onFixture?.(result);
      }
    } catch (e) {
      errors.push({ name: fixture.name, message: e instanceof Error ? e.message : String(e) });
    }
  }

  const pages = results.reduce((s, f) => s + f.pages.length, 0);
  const summary = aggregate(results, pages);
  summary.latency.totalMs = results.reduce((s, f) => s + f.totalMs, 0);

  const thresholds =
    options.thresholds === null
      ? null
      : {
          passed: false,
          checks: evaluateThresholds(summary, options.thresholds ?? DEFAULT_THRESHOLDS),
        };
  if (thresholds) thresholds.passed = thresholds.checks.every((c) => c.passed);

  return {
    generatedAt: new Date().toISOString(),
    engine: { id: engine.id, version: engine.version },
    fixtures: results,
    skipped,
    errors,
    aggregate: summary,
    thresholds,
    durationMs: performance.now() - started,
  };
}

// ---------- report formatting ----------

function pct(value: number | null): string {
  return value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function ms(value: number): string {
  return `${Math.round(value)}ms`;
}

export function formatReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`OCR evaluation — engine ${report.engine.id} (${report.engine.version})`);
  lines.push(
    `fixtures: ${report.fixtures.length} evaluated, ${report.skipped.length} skipped, ${report.errors.length} errors · ${report.aggregate.pages} pages · ${ms(report.durationMs)}`
  );

  for (const fixture of report.fixtures) {
    lines.push("");
    lines.push(`${fixture.name} (${fixture.kind})`);
    for (const page of fixture.pages) {
      lines.push(
        `  page ${page.pageNumber}: confidence ${page.confidence.toFixed(2)} · ${ms(page.engineMs)}${page.textLayer ? " · text layer" : ""}${page.warnings.length > 0 ? ` · warnings: ${page.warnings.join(", ")}` : ""}`
      );
    }
    lines.push(
      `  text: CER ${pct(fixture.text.cer)} · WER ${pct(fixture.text.wer)} (${fixture.text.expectedChars} ref chars)`
    );
    lines.push(
      `  formula: similarity ${pct(fixture.formula.similarity)} · structural ${fixture.formula.structuralOk}/${fixture.formula.pairs} (${fixture.formula.expected} expected, ${fixture.formula.actual} found)`
    );
    if (fixture.formula.structuralIssues.length > 0) {
      lines.push(`    issues: ${fixture.formula.structuralIssues.join(", ")}`);
    }
    lines.push(
      `  table: ${fixture.table ? `TEDS-lite ${pct(fixture.table.tedsLite)}` : "n/a (no parseable table)"}`
    );
    lines.push(
      `  hallucination proxy: ${fixture.hallucination ? pct(fixture.hallucination.rate) : "n/a (no text layer)"}`
    );
    lines.push(
      `  confidence: mean ${fixture.confidence.mean.toFixed(2)} · min ${fixture.confidence.min.toFixed(2)} · low pages ${fixture.confidence.lowPages}`
    );
    lines.push(`  latency: p50 ${ms(fixture.latency.p50)} · p95 ${ms(fixture.latency.p95)}`);
  }

  for (const skip of report.skipped) lines.push(`skipped ${skip.name}: ${skip.reason}`);
  for (const error of report.errors) lines.push(`ERROR ${error.name}: ${error.message}`);

  const a = report.aggregate;
  lines.push("");
  lines.push("aggregate");
  lines.push(`  text: CER ${pct(a.text.cer)} · WER ${pct(a.text.wer)}`);
  lines.push(
    `  formula: similarity ${pct(a.formula.similarity)} · structural ${pct(a.formula.structuralRate)}`
  );
  lines.push(`  table: ${a.table.tedsLite === null ? "n/a" : `TEDS-lite ${pct(a.table.tedsLite)}`}`);
  lines.push(`  hallucination proxy: ${a.hallucination.rate === null ? "n/a" : pct(a.hallucination.rate)}`);
  lines.push(
    `  confidence: mean ${a.confidence.mean.toFixed(2)} · min ${a.confidence.min.toFixed(2)} · low pages ${a.confidence.lowPages}`
  );
  lines.push(`  latency: p50 ${ms(a.latency.p50)} · p95 ${ms(a.latency.p95)}`);

  if (!report.thresholds) {
    lines.push("");
    lines.push("thresholds: disabled (--no-thresholds)");
  } else {
    lines.push("");
    lines.push("thresholds:");
    for (const check of report.thresholds.checks) {
      if (!check.applicable) {
        lines.push(`  ${check.label}: n/a`);
        continue;
      }
      const op = check.comparison === "max" ? "≤" : "≥";
      lines.push(
        `  ${check.label}: ${pct(check.value)} ${op} ${pct(check.threshold)} → ${check.passed ? "PASS" : "FAIL"}`
      );
    }
    lines.push(`thresholds: ${report.thresholds.passed ? "PASS" : "FAIL"}`);
  }
  return lines.join("\n");
}

// ---------- CLI ----------

export interface CliOptions {
  fixturesDir: string;
  engine?: string;
  limit?: number;
  jsonPath?: string;
  noThresholds: boolean;
  help: boolean;
}

export interface CliIo {
  log: (line: string) => void;
  error: (line: string) => void;
}

const USAGE = `Usage: bun scripts/ocr-eval.ts [options]

Manual OCR evaluation harness (not a CI check). Fixtures are a directory of
image/PDF sources with a matching <name>.expected.md reference.

Options:
  --fixtures <dir>   fixture directory (default tests/ocr-eval/fixtures)
  --engine <kind>    fake | http (default OCR_ENGINE, else fake in dev/test)
  --limit <n>        evaluate at most n fixtures
  --json <file>      also write the full report as JSON
  --no-thresholds    report only; exit 0 unless a fixture errored or nothing was evaluated
  --help             show this help

Environment: OCR_ENGINE, OCR_ENGINE_URL, OCR_ENGINE_API_KEY (http engine).`;

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    fixturesDir: path.join("tests", "ocr-eval", "fixtures"),
    noThresholds: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      i++;
      return next;
    };
    switch (arg) {
      case "--fixtures":
        options.fixturesDir = value();
        break;
      case "--engine": {
        const kind = value();
        if (kind !== "fake" && kind !== "http") {
          throw new Error(`unknown engine "${kind}" (expected fake or http)`);
        }
        options.engine = kind;
        break;
      }
      case "--limit": {
        const n = Number.parseInt(value(), 10);
        if (!Number.isInteger(n) || n < 0) throw new Error("--limit must be a non-negative integer");
        options.limit = n;
        break;
      }
      case "--json":
        options.jsonPath = value();
        break;
      case "--no-thresholds":
        options.noThresholds = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`unknown option "${arg}"`);
    }
  }
  return options;
}

/** Exit code: 0 pass (or --no-thresholds without fixture errors), 1 otherwise. */
export async function main(argv: string[], io: CliIo = { log: console.log, error: console.error }): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (e) {
    io.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    io.error(USAGE);
    return 1;
  }
  if (options.help) {
    io.log(USAGE);
    return 0;
  }

  try {
    const report = await runEval({
      fixturesDir: options.fixturesDir,
      engineKind: options.engine,
      limit: options.limit,
      thresholds: options.noThresholds ? null : DEFAULT_THRESHOLDS,
    });
    io.log(formatReport(report));
    if (options.jsonPath) {
      await fs.mkdir(path.dirname(path.resolve(options.jsonPath)), { recursive: true });
      await fs.writeFile(options.jsonPath, `${JSON.stringify(report, null, 2)}\n`);
      io.log(`\nJSON report written to ${options.jsonPath}`);
    }
    if (report.errors.length > 0) return 1;
    if (report.fixtures.length === 0) {
      io.error("error: no fixtures were evaluated");
      return 1;
    }
    return report.thresholds && !report.thresholds.passed ? 1 : 0;
  } catch (e) {
    io.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invoked === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e);
      process.exitCode = 1;
    }
  );
}
