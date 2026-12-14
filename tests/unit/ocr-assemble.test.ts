// Unit tests — P31.5 draft assembly (design §3.5/§4.3/§6.2): page ordering,
// normalization, per-page pageState, warning/confidence aggregation and the
// size cap. Pure functions, no DB.
import { describe, test, expect } from "vitest";
import {
  assembleDraft,
  parseDraftPageState,
  parseOcrBlocks,
  parseOcrWarnings,
  type OcrAssemblyPageRow,
} from "../../src/lib/ocr/assemble";
import type { OcrBlock } from "../../src/lib/ocr/types";

function block(id: string, confidence = 0.9, markdown = `متن ${id}`): OcrBlock {
  return { id, type: "paragraph", markdown, confidence, source: "ocr" };
}

function pageRow(
  pageNumber: number,
  overrides: Partial<Omit<OcrAssemblyPageRow, "pageNumber">> = {}
): OcrAssemblyPageRow {
  return { pageNumber, markdown: "", blocks: null, confidence: null, warnings: null, ...overrides };
}

describe("assembleDraft", () => {
  test("orders pages by pageNumber and joins them with a blank line", () => {
    const result = assembleDraft({
      pages: [
        pageRow(2, { markdown: "صفحهٔ دو" }),
        pageRow(1, { markdown: "صفحهٔ یک" }),
        pageRow(3, { markdown: "صفحهٔ سه" }),
      ],
    });
    expect(result.markdown).toBe("صفحهٔ یک\n\nصفحهٔ دو\n\nصفحهٔ سه");
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1, 2, 3]);
    expect(result.partial).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.warningCount).toBe(0);
  });

  test("normalizes each page: delimiters, document wrapper and whitespace", () => {
    const result = assembleDraft({
      pages: [
        pageRow(1, {
          markdown:
            "\\documentclass{article}\n\\begin{document}\nقبل  \\(a^2\\)   بعد\n\\end{document}",
        }),
      ],
    });
    expect(result.markdown).toBe("قبل $a^2$ بعد");
  });

  test("seeds pageState with every block accepted, keyed by page number", () => {
    const result = assembleDraft({
      pages: [
        pageRow(1, { blocks: JSON.stringify([block("p1-b01"), block("p1-b02")]) }),
        pageRow(2, { blocks: JSON.stringify([block("p2-b01")]) }),
      ],
    });
    expect(parseDraftPageState(result.pageState)).toEqual({
      "1": { accepted: ["p1-b01", "p1-b02"], rejected: [] },
      "2": { accepted: ["p2-b01"], rejected: [] },
    });
  });

  test("aggregates page warnings, adds assembly warnings and marks missing pages partial", () => {
    const result = assembleDraft({
      pages: [
        pageRow(1, { markdown: "$x باز", warnings: JSON.stringify(["FORMULA_MISMATCH"]) }),
        pageRow(2, { markdown: null }),
      ],
      pagesTotal: 3,
    });
    expect(result.warnings).toEqual([
      "FORMULA_MISMATCH",
      "UNBALANCED_MATH",
      "EMPTY_PAGE",
      "PARTIAL_DRAFT",
    ]);
    expect(result.warningCount).toBe(4); // one occurrence per code here
    expect(result.partial).toBe(true);
    expect(result.pages[1].warnings).toContain("EMPTY_PAGE");
  });

  test("counts low-confidence blocks and flags a low-confidence page", () => {
    const result = assembleDraft({
      pages: [
        pageRow(1, {
          markdown: "متن یک",
          blocks: JSON.stringify([block("p1-b01", 0.8), block("p1-b02", 0.4)]),
        }),
        pageRow(2, { markdown: "متن دو", blocks: JSON.stringify([block("p2-b01", 0.65)]) }),
      ],
    });
    expect(result.lowConfidenceCount).toBe(2); // 0.4 and 0.65 are below 0.7
    expect(result.pages[0].warnings).toEqual(["LOW_CONFIDENCE_PAGE"]); // min 0.4 < 0.5
    expect(result.pages[1].warnings).toEqual([]); // 0.65 is review-worthy but not a page warning
  });

  test("size cap: a page that would overflow is left out and the draft is partial", () => {
    const result = assembleDraft({
      pages: [pageRow(1, { markdown: "aaaa" }), pageRow(2, { markdown: "bbbb" })],
      maxBytes: 7,
    });
    expect(result.markdown).toBe("aaaa");
    expect(Buffer.byteLength(result.markdown, "utf8")).toBeLessThanOrEqual(7);
    expect(result.partial).toBe(true);
    expect(result.warnings).toEqual(["PARTIAL_DRAFT"]);
    expect(result.pages.map((p) => p.pageNumber)).toEqual([1]);
  });

  test("empty page: EMPTY_PAGE warning, empty markdown and no accepted blocks", () => {
    const result = assembleDraft({
      pages: [pageRow(1, { markdown: null, blocks: null, warnings: null })],
    });
    expect(result.markdown).toBe("");
    expect(result.pages[0].warnings).toEqual(["EMPTY_PAGE"]);
    expect(parseDraftPageState(result.pageState)).toEqual({
      "1": { accepted: [], rejected: [] },
    });
  });

  test("corrupt JSON in blocks/warnings is treated as empty, never thrown", () => {
    const result = assembleDraft({
      pages: [pageRow(1, { markdown: "متن", blocks: "{oops", warnings: "not-json" })],
    });
    expect(result.markdown).toBe("متن");
    expect(parseDraftPageState(result.pageState)["1"].accepted).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});

describe("parsers", () => {
  test("parseOcrWarnings keeps known codes only", () => {
    expect(parseOcrWarnings(JSON.stringify(["EMPTY_PAGE", "NOPE", 3]))).toEqual(["EMPTY_PAGE"]);
    expect(parseOcrWarnings(null)).toEqual([]);
    expect(parseOcrWarnings("{}")).toEqual([]);
  });

  test("parseOcrBlocks keeps blocks with an id and defaults confidence to 0", () => {
    const parsed = parseOcrBlocks(
      JSON.stringify([{ id: "p1-b01", type: "paragraph", markdown: "x" }, { nope: true }])
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("p1-b01");
    expect(parsed[0].confidence).toBe(0);
  });

  test("parseDraftPageState drops malformed entries", () => {
    expect(
      parseDraftPageState(
        JSON.stringify({
          "1": { accepted: ["a", 2], rejected: [], editedMarkdown: "x" },
          "2": "nope",
        })
      )
    ).toEqual({ "1": { accepted: ["a"], rejected: [], editedMarkdown: "x" } });
    expect(parseDraftPageState("[1,2]")).toEqual({});
  });
});
