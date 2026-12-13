// Unit tests — P31.4 assembly normalization helpers (design §4.3): LaTeX
// delimiter normalization, unbalanced-math detection, whitespace and ZWNJ.
import { describe, test, expect } from "vitest";
import {
  findUnbalancedMath,
  normalizeMathDelimiters,
  normalizeOcrWhitespace,
  normalizeZwnj,
  stripLatexDocumentWrapper,
} from "../../src/lib/ocr/assemble";

describe("normalizeMathDelimiters", () => {
  test("converts inline and display LaTeX delimiters", () => {
    expect(normalizeMathDelimiters("قبل \\(a^2+b^2\\) بعد")).toBe("قبل $a^2+b^2$ بعد");
    expect(normalizeMathDelimiters("\\[\\frac{a}{b}\\]")).toBe("$$\\frac{a}{b}$$");
  });

  test("handles multiline display math", () => {
    expect(normalizeMathDelimiters("\\[\n\\begin{aligned}x &= 1 \\\\ y &= 2\\end{aligned}\n\\]")).toBe(
      "$$\n\\begin{aligned}x &= 1 \\\\ y &= 2\\end{aligned}\n$$"
    );
  });

  test("leaves escaped delimiters alone", () => {
    expect(normalizeMathDelimiters("\\\\(not math\\\\)")).toBe("\\\\(not math\\\\)");
    // Three backslashes still render as a literal bracket, not math.
    expect(normalizeMathDelimiters("\\\\\\[not math\\\\\\]")).toBe("\\\\\\[not math\\\\\\]");
  });

  test("does not run the inline pass inside display math", () => {
    expect(normalizeMathDelimiters("\\[ x \\( y \\) \\]")).toBe("$$ x \\( y \\) $$");
    expect(normalizeMathDelimiters("$$ x \\( y \\) $$")).toBe("$$ x \\( y \\) $$");
  });

  test("does not rewrite delimiters inside code", () => {
    expect(normalizeMathDelimiters("```\n\\(a\\)\n```")).toBe("```\n\\(a\\)\n```");
    expect(normalizeMathDelimiters("`\\(a\\)`")).toBe("`\\(a\\)`");
  });

  test("pairs closers with their matching opener and ignores escaped dollars", () => {
    expect(normalizeMathDelimiters("$5 and \\(x\\)")).toBe("$5 and \\(x\\)");
    expect(normalizeMathDelimiters("\\$5 and \\(x\\)")).toBe("\\$5 and $x$");
    expect(normalizeMathDelimiters("\\[ a $$ b \\]")).toBe("$$ a $$ b $$");
    expect(normalizeMathDelimiters("\\(a $ b\\)")).toBe("$a $ b$");
    expect(normalizeMathDelimiters("$a \\(b\\) c$")).toBe("$a \\(b\\) c$");
  });
});

describe("stripLatexDocumentWrapper", () => {
  test("removes documentclass/begin/end document", () => {
    const input = "\\documentclass{article}\n\\begin{document}\nسلام $x$\n\\end{document}";
    expect(stripLatexDocumentWrapper(input)).toBe("سلام $x$");
  });

  test("keeps content without a wrapper untouched", () => {
    expect(stripLatexDocumentWrapper("سلام")).toBe("سلام");
  });
});

describe("findUnbalancedMath", () => {
  test("balanced inline and display math yields no warning", () => {
    expect(findUnbalancedMath("$x$ و $$\\frac{a}{b}$$")).toEqual({
      balanced: true,
      warnings: [],
    });
  });

  test("an unclosed inline delimiter warns UNBALANCED_MATH", () => {
    expect(findUnbalancedMath("$x")).toEqual({ balanced: false, warnings: ["UNBALANCED_MATH"] });
  });

  test("an unclosed display delimiter warns even with single dollars inside", () => {
    expect(findUnbalancedMath("$$x$").warnings).toEqual(["UNBALANCED_MATH"]);
  });

  test("escaped dollars and code spans do not count", () => {
    expect(findUnbalancedMath("قیمت \\$5 و `$`").balanced).toBe(true);
    expect(findUnbalancedMath("```\n$x\n```").balanced).toBe(true);
  });
});

describe("normalizeOcrWhitespace", () => {
  test("normalizes CRLF, trailing spaces, space runs and blank lines", () => {
    const input = "a  b   \r\n\r\n\r\n\r\nc\t d";
    expect(normalizeOcrWhitespace(input)).toBe("a b\n\nc d");
  });

  test("preserves fenced code verbatim", () => {
    const input = "متن  متن\n```\nx  y\n\n\n\nz\n```\n\n\n\nپایان";
    expect(normalizeOcrWhitespace(input)).toBe("متن متن\n```\nx  y\n\n\n\nz\n```\n\nپایان");
  });

  test("preserves inline and indented code verbatim", () => {
    expect(normalizeOcrWhitespace("`a  b`")).toBe("`a  b`");
    expect(normalizeOcrWhitespace("    a  b")).toBe("    a  b");
    expect(normalizeOcrWhitespace("متن  متن `a  b` پایان")).toBe("متن متن `a  b` پایان");
  });

  test("restores nested code placeholders without leaking NUL markers", () => {
    const nested = "    use `foo`  bar";
    expect(normalizeOcrWhitespace(nested)).toBe(nested);
    expect(normalizeOcrWhitespace(nested)).not.toContain("\u0000");

    const nestedZwnj = "    می ‌رود `x  y`";
    expect(normalizeZwnj(nestedZwnj)).toBe(nestedZwnj);
  });

  test("inline code does not span lines", () => {
    expect(normalizeOcrWhitespace("`a\nb`  c")).toBe("`a\nb` c");
  });
});

describe("normalizeZwnj", () => {
  test("collapses repeated ZWNJ and removes spaces around it", () => {
    expect(normalizeZwnj("می ‌رود")).toBe("می‌رود");
    expect(normalizeZwnj("می‌‌رود")).toBe("می‌رود");
    expect(normalizeZwnj("‌می‌")).toBe("می");
  });

  test("leaves text without ZWNJ untouched", () => {
    expect(normalizeZwnj("سلام دنیا")).toBe("سلام دنیا");
  });

  test("does not touch code spans", () => {
    expect(normalizeZwnj("`می ‌رود`")).toBe("`می ‌رود`");
    expect(normalizeZwnj("    می ‌رود")).toBe("    می ‌رود");
  });
});
