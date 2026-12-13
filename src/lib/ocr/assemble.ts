// P31.4/P31.5 — draft assembly: normalization helpers (P31.4) composed by the
// page assembler (P31.5, design §3.5/§4.3/§6.2).
//
// Every helper protects code first (fenced, inline and indented): OCR output is
// Markdown, and code is the one place where delimiters, spaces and ZWNJ are
// literal content.
import { OCR_MAX_MARKDOWN_BYTES, OCR_WARNING_CODES } from "./constants";
import type {
  OcrBlock,
  OcrDraftPageStateMap,
  OcrWarningCode,
} from "./types";

/**
 * Replace fenced/inline/indented code with placeholders, then restore them
 * after the caller normalizes the surrounding prose. Placeholders use NUL,
 * which never occurs in text OCR output.
 */
function protectCode(text: string): { masked: string; restore: (value: string) => string } {
  const parts: string[] = [];
  const stash = (value: string): string => {
    parts.push(value);
    return `\u0000code${parts.length - 1}\u0000`;
  };

  let masked = text.replace(/```[\s\S]*?(?:```|$)/g, (match) => stash(match));
  // Inline spans never cross a line break in Markdown.
  masked = masked.replace(/(`+)([^\n]*?)\1/g, (match) => stash(match));
  // Indented code: a tab or four spaces at line start.
  masked = masked.replace(/^(?: {4}|\t).*$/gm, (match) => stash(match));

  return {
    masked,
    // An indented line can contain an inline placeholder (nested masking), so
    // one pass is not enough: resolve until nothing is left, bounded by the
    // number of masked parts (each pass unwraps at least one level).
    restore: (value) => {
      let out = value;
      for (let pass = 0; pass < parts.length && /\u0000code\d+\u0000/.test(out); pass++) {
        out = out.replace(
          /\u0000code(\d+)\u0000/g,
          (_match, index: string) => parts[Number(index)] ?? ""
        );
      }
      return out;
    },
  };
}

/**
 * `\(…\)` → `$…$` and `\[…\]` → `$$…$$`, outside code. A delimiter is a single
 * backslash (`\\[` renders as a literal bracket, so it is left alone), the
 * inline pass never runs inside display math (and vice versa), and a `$` span
 * already in the source protects its content the same way.
 */
export function normalizeMathDelimiters(markdown: string): string {
  const { masked, restore } = protectCode(markdown);
  let out = "";
  let opener: "none" | "dollar" | "ddollar" | "paren" | "bracket" = "none";
  let i = 0;

  while (i < masked.length) {
    const ch = masked[i];

    if (ch === "\\") {
      let run = 1;
      while (masked[i + run] === "\\") run++;
      const next = masked[i + run];

      // Escapes first: an escaped dollar is literal and never changes state.
      if (run === 1 && next === "$") {
        out += "\\$";
        i += 2;
        continue;
      }

      // Openers only outside math; closers only for their own opener kind, so
      // a `$$` inside `\[…\]` is content and `\)` inside `$…$` is not a closer.
      if (run === 1 && next === "(" && opener === "none") {
        out += "$";
        i += 2;
        opener = "paren";
        continue;
      }
      if (run === 1 && next === ")" && opener === "paren") {
        out += "$";
        i += 2;
        opener = "none";
        continue;
      }
      if (run === 1 && next === "[" && opener === "none") {
        out += "$$";
        i += 2;
        opener = "bracket";
        continue;
      }
      if (run === 1 && next === "]" && opener === "bracket") {
        out += "$$";
        i += 2;
        opener = "none";
        continue;
      }

      out += masked.slice(i, i + run);
      i += run;
      continue;
    }

    if (ch === "$") {
      let run = 1;
      while (masked[i + run] === "$") run++;

      if (opener === "none") {
        if (run >= 2) {
          out += "$$";
          i += 2;
          opener = "ddollar";
        } else {
          out += "$";
          i += 1;
          opener = "dollar";
        }
        continue;
      }
      if (opener === "ddollar" && run >= 2) {
        out += "$$";
        i += 2;
        opener = "none";
        continue;
      }
      if (opener === "dollar" && run >= 1) {
        out += "$";
        i += 1;
        opener = "none";
        continue;
      }
      // Content: a lone $ inside $$, or any $ inside \(…\)/\[…\].
      out += "$";
      i += 1;
      continue;
    }

    out += ch;
    i++;
  }

  return restore(out);
}

/** Drop a full LaTeX document wrapper a model may return (design §4.3). */
export function stripLatexDocumentWrapper(markdown: string): string {
  return markdown
    .replace(/^\s*\\documentclass[^\n]*\n?/, "")
    .replace(/\\begin\{document\}/g, "")
    .replace(/\\end\{document\}/g, "")
    .trim();
}

export interface MathBalance {
  balanced: boolean;
  warnings: OcrWarningCode[];
}

/**
 * Detect an odd number of `$` delimiters outside code (fenced and inline) and
 * escaped `\$`. `$$…$$` counts as display math; a lone `$` inside display math
 * is treated as content, not a toggle.
 */
export function findUnbalancedMath(markdown: string): MathBalance {
  let state: "none" | "inline" | "display" = "none";
  let i = 0;
  while (i < markdown.length) {
    const ch = markdown[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (markdown.startsWith("```", i)) {
      const end = markdown.indexOf("```", i + 3);
      i = end === -1 ? markdown.length : end + 3;
      continue;
    }
    if (ch === "`") {
      const end = markdown.indexOf("`", i + 1);
      i = end === -1 ? markdown.length : end + 1;
      continue;
    }
    if (ch === "$") {
      let run = 1;
      while (markdown[i + run] === "$") run++;
      if (state === "none") {
        if (run >= 2) {
          state = "display";
          i += 2;
        } else {
          state = "inline";
          i += 1;
        }
      } else if (state === "display") {
        if (run >= 2) {
          state = "none";
          i += 2;
        } else {
          i += 1; // a single $ is math content inside display math
        }
      } else {
        state = "none";
        i += 1;
      }
      continue;
    }
    i++;
  }
  const balanced = state === "none";
  return { balanced, warnings: balanced ? [] : ["UNBALANCED_MATH"] };
}

/**
 * Whitespace cleanup: CRLF → LF, trailing spaces, collapsed space runs and
 * blank-line runs. Code (fenced, inline, indented) is preserved verbatim.
 * Math is not exempted (LaTeX ignores spaces).
 */
export function normalizeOcrWhitespace(markdown: string): string {
  const { masked, restore } = protectCode(markdown);
  return restore(
    masked
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/**
 * ZWNJ hygiene: collapse repeated ZWNJ and remove spaces/tabs around it
 * (`می ‌رود` → `می‌رود`). Code spans are left untouched and Persian letters are
 * never changed.
 */
export function normalizeZwnj(text: string): string {
  const { masked, restore } = protectCode(text);
  return restore(
    masked
      .replace(/\u200C+/g, "\u200C")
      .replace(/[ \t]*\u200C[ \t]*/g, "\u200C")
      .replace(/^\u200C+|\u200C+$/g, "")
  );
}

// ---------- P31.5: draft assembly (design §3.5, §4.3, §6.2) ----------

/** Blocks below this confidence count toward OcrDraft.lowConfidenceCount. */
export const LOW_CONFIDENCE_BLOCK = 0.7;
/** A page whose minimum block confidence is below this also warns. */
export const LOW_CONFIDENCE_PAGE_MIN = 0.5;

/** The OcrPage columns the assembler reads (engine output stays immutable). */
export interface OcrAssemblyPageRow {
  pageNumber: number;
  markdown: string | null;
  blocks: string | null;
  confidence: number | null;
  warnings: string | null;
}

export interface OcrAssemblyPageSummary {
  pageNumber: number;
  confidence: number | null;
  warnings: OcrWarningCode[];
}

export interface OcrAssemblyResult {
  /** Concatenated page Markdown in page order; what apply publishes. */
  markdown: string;
  /** JSON OcrDraftPageStateMap; one entry per assembled page. */
  pageState: string;
  /** Fewer pages than pagesTotal, or the size cap cut the draft short. */
  partial: boolean;
  lowConfidenceCount: number;
  /** Total warning occurrences (assembly-level warnings included). */
  warningCount: number;
  /** Distinct codes in first-seen order, for the draft banner. */
  warnings: OcrWarningCode[];
  pages: OcrAssemblyPageSummary[];
}

function isWarningCode(value: unknown): value is OcrWarningCode {
  return typeof value === "string" && (OCR_WARNING_CODES as readonly string[]).includes(value);
}

/** OcrPage.warnings (JSON string[]) → known codes; corrupt JSON is empty. */
export function parseOcrWarnings(raw: string | null | undefined): OcrWarningCode[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isWarningCode);
  } catch {
    return [];
  }
}

/** OcrPage.blocks (JSON OcrBlock[]) → blocks; corrupt JSON is empty. */
export function parseOcrBlocks(raw: string | null | undefined): OcrBlock[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (block): block is Record<string, unknown> =>
          !!block && typeof block === "object" && typeof block.id === "string"
      )
      .map(
        (block) =>
          ({
            ...block,
            // Confidence math needs a number; a missing value is treated as 0
            // (review-worthy), never as trusted.
            confidence: typeof block.confidence === "number" ? block.confidence : 0,
          }) as OcrBlock
      );
  } catch {
    return [];
  }
}

/** OcrDraft.pageState (JSON map) → a well-formed map; corrupt JSON is empty. */
export function parseDraftPageState(raw: string | null | undefined): OcrDraftPageStateMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: OcrDraftPageStateMap = {};
    for (const [page, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const entry = value as Record<string, unknown>;
      const strings = (v: unknown) =>
        Array.isArray(v) ? v.filter((item): item is string => typeof item === "string") : [];
      out[page] = {
        accepted: strings(entry.accepted),
        rejected: strings(entry.rejected),
        ...(typeof entry.editedMarkdown === "string"
          ? { editedMarkdown: entry.editedMarkdown }
          : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Normalize one page exactly as the draft will store it. */
export function normalizePageMarkdown(markdown: string): string {
  return normalizeOcrWhitespace(
    normalizeZwnj(normalizeMathDelimiters(stripLatexDocumentWrapper(markdown)))
  );
}

/**
 * Assemble the draft from the DONE pages (design §3.5/§4.3/§6.2):
 * - pages are ordered by pageNumber, never by DB order;
 * - each page is normalized and checked (EMPTY_PAGE, UNBALANCED_MATH,
 *   LOW_CONFIDENCE_PAGE);
 * - pageState seeds every page with all blocks accepted (no rejection yet);
 * - the draft is capped at maxBytes (default 1 MB): a page that would overflow
 *   is left out and the draft is marked partial with PARTIAL_DRAFT.
 *
 * The cap never cuts a page in half: a half page would desynchronize the
 * markdown from pageState's accepted blocks. With the default cap and the
 * worker's per-page cap, page 1 always fits.
 */
export function assembleDraft(opts: {
  pages: OcrAssemblyPageRow[];
  pagesTotal?: number | null;
  maxBytes?: number;
}): OcrAssemblyResult {
  const maxBytes = opts.maxBytes ?? OCR_MAX_MARKDOWN_BYTES;
  const ordered = [...opts.pages].sort((a, b) => a.pageNumber - b.pageNumber);

  const chunks: string[] = [];
  const pageState: OcrDraftPageStateMap = {};
  const pages: OcrAssemblyPageSummary[] = [];
  const seenWarnings = new Set<OcrWarningCode>();
  let warningCount = 0;
  let lowConfidenceCount = 0;
  let bytes = 0;
  let overCap = false;

  for (const page of ordered) {
    const blocks = parseOcrBlocks(page.blocks);
    const pageWarnings = new Set(parseOcrWarnings(page.warnings));
    const markdown = normalizePageMarkdown(page.markdown ?? "");

    if (!markdown) pageWarnings.add("EMPTY_PAGE");
    if (!findUnbalancedMath(markdown).balanced) pageWarnings.add("UNBALANCED_MATH");
    if (blocks.length > 0 && Math.min(...blocks.map((b) => b.confidence)) < LOW_CONFIDENCE_PAGE_MIN) {
      pageWarnings.add("LOW_CONFIDENCE_PAGE");
    }

    const separator = chunks.length > 0 && markdown ? 2 : 0;
    const pageBytes = Buffer.byteLength(markdown, "utf8");
    if (pageBytes > 0 && bytes + separator + pageBytes > maxBytes) {
      overCap = true;
      break;
    }
    if (pageBytes > 0) {
      chunks.push(markdown);
      bytes += separator + pageBytes;
    }

    lowConfidenceCount += blocks.filter((b) => b.confidence < LOW_CONFIDENCE_BLOCK).length;
    pageState[String(page.pageNumber)] = {
      accepted: blocks.map((b) => b.id),
      rejected: [],
    };
    for (const warning of pageWarnings) {
      seenWarnings.add(warning);
      warningCount += 1;
    }
    pages.push({
      pageNumber: page.pageNumber,
      confidence: page.confidence,
      warnings: [...pageWarnings],
    });
  }

  const partial = overCap || (opts.pagesTotal != null && pages.length < opts.pagesTotal);
  if (partial) {
    seenWarnings.add("PARTIAL_DRAFT");
    warningCount += 1;
  }

  return {
    markdown: chunks.join("\n\n"),
    pageState: JSON.stringify(pageState),
    partial,
    lowConfidenceCount,
    warningCount,
    warnings: [...seenWarnings],
    pages,
  };
}
