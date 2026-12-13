// P31.4 — draft assembly normalization helpers (design §4.3).
// Full draft assembly (page merging, block decisions, confidence math) stays
// P31.5; these are the pure string helpers it will compose.
//
// Every helper protects code first (fenced, inline and indented): OCR output is
// Markdown, and code is the one place where delimiters, spaces and ZWNJ are
// literal content.
import type { OcrWarningCode } from "./types";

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
