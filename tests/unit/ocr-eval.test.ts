// Unit tests — P31.9 OCR evaluation harness: metric functions on known inputs
// (text/ZWNJ/digits, LaTeX structure, tables, hallucination, percentiles) and an
// end-to-end fake-engine run over tests/ocr-eval/fixtures. This is a plumbing
// self-check, NOT a real-OCR accuracy check (that is the manual harness).
import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type { OcrEngine } from "../../src/lib/ocr/engine";
import {
  DEFAULT_THRESHOLDS,
  cer,
  evaluateThresholds,
  extractMathSpans,
  formulaMetrics,
  hallucinationRate,
  latexStructuralIssues,
  levenshtein,
  loadFixtures,
  main,
  markdownToPlainText,
  normalizeLatex,
  normalizePersian,
  parseArgs,
  parseMarkdownTables,
  percentile,
  runEval,
  splitExpectedPages,
  tableTedsLite,
  textMetrics,
  wer,
} from "../../scripts/ocr-eval";

const FIXTURES = path.join(process.cwd(), "tests", "ocr-eval", "fixtures");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "oeg-ocr-eval-"));
const silent = { log: () => {}, error: () => {} };
// Only the PDF fixture has a text layer, so poppler gates the layer regression test.
const hasPoppler =
  !spawnSync("pdfinfo", ["-v"], { stdio: "ignore" }).error &&
  !spawnSync("pdftoppm", ["-v"], { stdio: "ignore" }).error;

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("Persian text normalization and CER/WER", () => {
  test("a perfect match is zero error", () => {
    expect(cer("سلام دنیا", "سلام دنیا")).toBe(0);
    expect(wer("سلام دنیا", "سلام دنیا")).toBe(0);
  });

  test("one substituted character scores 1/len", () => {
    expect(cer("abcde", "abxde")).toBeCloseTo(0.2, 10);
    expect(cer("سلام", "سلم")).toBeCloseTo(0.25, 10); // one deletion over 4 chars
  });

  test("normalizes Arabic yeh/kaf, digits, alef variants, ta marbuta and ZWNJ", () => {
    // ZWNJ is a word boundary, so it folds to a space (not deleted).
    expect(normalizePersian("مي‌رود ۱۲۳")).toBe("می رود 123");
    expect(normalizePersian("كتاب ٤٢")).toBe("کتاب 42");
    expect(normalizePersian("آب")).toBe("اب");
    expect(normalizePersian("إسلام")).toBe("اسلام");
    expect(normalizePersian("مدرسة")).toBe("مدرسه");
    // The same text written with different yeh variants / digits / ZWNJ is equal.
    expect(cer("می‌رود ۱۲۳", "می رود 123")).toBe(0);
    expect(cer("كتاب", "کتاب")).toBe(0);
    // ... but dropping the word boundary is a real difference.
    expect(wer("می‌رود", "می رود")).toBe(0);
    expect(wer("می‌رود", "میرود")).toBeGreaterThan(0);
  });

  test("empty reference convention: 0 only when the output is empty too", () => {
    expect(cer("", "")).toBe(0);
    expect(cer("", "x")).toBe(1);
    expect(wer("", "x")).toBe(1);
  });

  test("Levenshtein works on arbitrary comparable arrays", () => {
    expect(levenshtein([1, 2, 3], [1, 3])).toBe(1);
    expect(levenshtein([], [])).toBe(0);
  });

  test("textMetrics keeps raw counts for pooling", () => {
    const m = textMetrics("abcd", "abxd");
    expect(m).toMatchObject({ charErrors: 1, expectedChars: 4, wordErrors: 1, expectedWords: 1 });
  });
});

describe("math extraction and Markdown text", () => {
  test("separates inline and display formulas, in order", () => {
    const m = extractMathSpans("متن $a+b$ و $$\\frac{1}{2}$$ پایان");
    expect(m.formulas).toEqual(["a+b", "\\frac{1}{2}"]);
    expect(m.text).not.toContain("frac");
    expect(m.unbalanced).toBe(false);
  });

  test("normalizes \\(…\\) delimiters and skips code", () => {
    expect(extractMathSpans("\\(x\\)").formulas).toEqual(["x"]);
    expect(extractMathSpans("`$x$`").formulas).toEqual([]);
    expect(extractMathSpans("```\n$x$\n```").formulas).toEqual([]);
  });

  test("flags an unclosed delimiter without losing its content", () => {
    const m = extractMathSpans("$x");
    expect(m.unbalanced).toBe(true);
    expect(m.text).toContain("x");
  });

  test("strips Markdown structure for text metrics", () => {
    expect(markdownToPlainText("# عنوان\n\n**متن** `کد`")).toBe("عنوان متن کد");
  });
});

describe("LaTeX metrics", () => {
  test("canonicalizes whitespace, brace groups and equivalent commands", () => {
    expect(normalizeLatex("\\frac{a}{b}")).toBe("\\frac a b");
    expect(normalizeLatex("\\frac ab")).toBe("\\frac a b");
    expect(normalizeLatex("\\dfrac {a}{b}")).toBe("\\frac a b");
    expect(normalizeLatex("x^{2} + \\left(y\\right)")).toBe("x ^ 2 + ( y )");
  });

  test("structural check catches unbalanced braces/delimiters/environments", () => {
    expect(latexStructuralIssues("\\frac{a}{b}")).toEqual([]);
    expect(latexStructuralIssues("\\frac{a}{b")).toContain("brace");
    expect(latexStructuralIssues("\\left( x")).toContain("left-right");
    expect(latexStructuralIssues("\\begin{aligned} x")).toContain("environment");
  });

  test("nested environments are valid when they close in LIFO order", () => {
    expect(
      latexStructuralIssues("\\begin{aligned}\\begin{matrix}a\\end{matrix}\\end{aligned}")
    ).toEqual([]);
    // Wrong nesting order and an extra closer are still flagged.
    expect(
      latexStructuralIssues("\\begin{aligned}\\begin{matrix}a\\end{aligned}\\end{matrix}")
    ).toContain("environment");
    expect(latexStructuralIssues("\\end{matrix}")).toContain("environment");
  });

  test("perfect formula match scores 1", () => {
    const m = formulaMetrics(["\\frac{a}{b}"], ["\\frac{a}{b}"]);
    expect(m.similarity).toBe(1);
    expect(m.structuralOk).toBe(1);
  });

  test("a typo keeps partial credit, unbalanced output gets none", () => {
    expect(formulaMetrics(["abcdef"], ["abcxef"]).similarity).toBeCloseTo(1 - 1 / 6, 10);
    const unbalanced = formulaMetrics(["\\frac{a}{b}"], ["\\frac{a}{b"]);
    expect(unbalanced.similarity).toBe(0);
    expect(unbalanced.structuralOk).toBe(0);
    expect(unbalanced.structuralIssues).toEqual(["brace@1"]);
  });

  test("missing and extra formulas count as errors", () => {
    const missing = formulaMetrics(["x"], []);
    expect(missing.similarity).toBe(0);
    expect(missing.structuralDenominator).toBe(1);
    const extra = formulaMetrics(["x"], ["x", "y"]);
    expect(extra.similarity).toBe(0.5);
    // An extra formula dilutes the structural rate as well.
    expect(extra.structuralDenominator).toBe(2);
  });
});

describe("tables, hallucination, percentiles, expected pages", () => {
  const table = "| a | b |\n| --- | --- |\n| 1 | 2 |";

  test("parses pipe tables and scores identical tables 1", () => {
    expect(parseMarkdownTables(table)).toHaveLength(1);
    expect(tableTedsLite(parseMarkdownTables(table), parseMarkdownTables(table))?.tedsLite).toBe(1);
  });

  test("one wrong cell of four costs a quarter", () => {
    const wrong = table.replace("| 2 |", "| 3 |");
    expect(
      tableTedsLite(parseMarkdownTables(table), parseMarkdownTables(wrong))?.tedsLite
    ).toBeCloseTo(0.75, 10);
  });

  test("no expected tables means not applicable", () => {
    expect(tableTedsLite([], [])).toBeNull();
    expect(tableTedsLite(parseMarkdownTables(table), [])?.tedsLite).toBe(0);
  });

  test("ignores tables inside fenced code blocks", () => {
    expect(parseMarkdownTables("```\n| a | b |\n| --- | --- |\n| 1 | 2 |\n```")).toEqual([]);
    expect(
      parseMarkdownTables("```\ncode\n```\n\n| a |\n| --- |\n| 1 |")
    ).toHaveLength(1);
  });

  test("hallucination proxy needs a source text layer", () => {
    expect(hallucinationRate("سلام دنیا", "سلام دنیا")).toBe(0);
    expect(hallucinationRate("سلام دنیا فو", "سلام دنیا")).toBeCloseTo(1 / 3, 10);
    expect(hallucinationRate("سلام", undefined)).toBeNull();
    expect(hallucinationRate("", "سلام")).toBe(0);
  });

  test("nearest-rank percentile", () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([3, 1, 2], 50)).toBe(2);
    expect(percentile([1, 2, 3, 4], 95)).toBe(4);
  });

  test("splits expected pages on marker lines", () => {
    expect(splitExpectedPages("سلام")).toEqual([]);
    expect(splitExpectedPages("<!-- page 1 -->\nیک\n<!-- page 2 -->\nدو")).toEqual(["یک", "دو"]);
  });
});

describe("fixtures and the fake-engine self-check", () => {
  test("discovers the small fixture set and honors --limit", async () => {
    const all = await loadFixtures(FIXTURES);
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect((await loadFixtures(FIXTURES, 1)).length).toBe(1);
    expect(all.every((f) => f.expectedPath !== null)).toBe(true);
  });

  test("rejects an http engine without OCR_ENGINE_URL", async () => {
    await expect(
      runEval({ fixturesDir: FIXTURES, engineKind: "http", env: { NODE_ENV: "test" } })
    ).rejects.toThrow(/OCR_ENGINE_URL/);
  });

  test("runs end-to-end with the fake engine and writes a JSON report", async () => {
    const jsonPath = path.join(tmp, "report.json");
    const code = await main(
      [
        "--engine",
        "fake",
        "--fixtures",
        FIXTURES,
        "--no-thresholds",
        "--json",
        jsonPath,
      ],
      silent
    );
    expect(code).toBe(0);

    const report = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(report.engine.id).toBe("fake");
    expect(report.thresholds).toBeNull();
    expect(report.errors).toEqual([]);
    expect(report.fixtures.length).toBeGreaterThan(0);
    for (const fixture of report.fixtures) {
      expect(Number.isFinite(fixture.text.cer)).toBe(true);
      expect(Number.isFinite(fixture.text.wer)).toBe(true);
      expect(Number.isFinite(fixture.formula.similarity)).toBe(true);
      expect(fixture.pages.length).toBeGreaterThan(0);
      expect(fixture.pages.every((p: { engineMs: number }) => p.engineMs >= 0)).toBe(true);
    }
    // The PDF fixture needs poppler; without it the run skips instead of failing.
    expect(report.fixtures.length + report.skipped.length).toBeGreaterThanOrEqual(2);
  });

  test("thresholds gate the exit code (the fake engine is not real OCR)", async () => {
    expect(await main(["--engine", "fake", "--fixtures", FIXTURES], silent)).toBe(1);
  });

  test.skipIf(!hasPoppler)(
    "hallucination proxy compares output against the SOURCE text layer",
    async () => {
      const dir = fs.mkdtempSync(path.join(tmp, "layer-"));
      fs.copyFileSync(path.join(FIXTURES, "sample.pdf"), path.join(dir, "sample.pdf"));
      fs.writeFileSync(path.join(dir, "sample.expected.md"), "Hello MontAmooz\n");

      // The stub invents "zorblax" and echoes it in its own `text` too: a
      // harness that used the OCR output as the "source" would score 0.
      const stub: OcrEngine = {
        id: "stub",
        version: "stub-1",
        health: async () => ({ ok: true }),
        recognizePage: async (input) => ({
          pageNumber: input.pageNumber,
          width: input.width,
          height: input.height,
          dpi: input.dpi,
          text: "Hello MontAmooz zorblax",
          markdown: "Hello MontAmooz zorblax",
          blocks: [],
          confidence: 0.9,
          warnings: [],
          engine: { id: "stub", version: "stub-1", passes: [] },
        }),
      };

      const report = await runEval({ fixturesDir: dir, engine: stub });
      expect(report.fixtures).toHaveLength(1);
      const hallucination = report.fixtures[0].hallucination;
      expect(hallucination).not.toBeNull();
      expect(hallucination?.rate).toBeCloseTo(1 / 3, 10);
      expect(hallucination?.unsupportedWords).toBe(1);
    }
  );

  test("threshold checks pass on a perfect aggregate and skip inapplicable metrics", () => {
    const aggregate = {
      text: { cer: 0, wer: 0, expectedChars: 10, expectedWords: 2 },
      formula: { similarity: 1, structuralRate: 1, expected: 1 },
      table: { tedsLite: null, tables: 0 },
      hallucination: { rate: null, outputWords: 0 },
      confidence: { mean: 1, min: 1, lowPages: 0 },
      latency: { p50: 1, p95: 1, totalMs: 1 },
      pages: 1,
    };
    const checks = evaluateThresholds(aggregate, DEFAULT_THRESHOLDS);
    expect(checks.every((c) => c.passed)).toBe(true);
    expect(checks.find((c) => c.metric === "table.tedsLite")?.applicable).toBe(false);

    const failing = evaluateThresholds(
      { ...aggregate, text: { ...aggregate.text, cer: 0.5 } },
      DEFAULT_THRESHOLDS
    );
    expect(failing.find((c) => c.metric === "text.cer")?.passed).toBe(false);
  });

  test("argument parsing rejects unknown engines and options", () => {
    expect(() => parseArgs(["--engine", "auto"])).toThrow(/unknown engine/);
    expect(() => parseArgs(["--limit", "x"])).toThrow(/--limit/);
    expect(() => parseArgs(["--nope"])).toThrow(/unknown option/);
    expect(parseArgs(["--no-thresholds"]).noThresholds).toBe(true);
  });
});
