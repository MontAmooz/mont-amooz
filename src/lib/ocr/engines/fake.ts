// P31.3 — deterministic fake OCR engine for tests and local dev (design §4.1).
// Env knobs: OCR_FAKE_DELAY_MS, OCR_FAKE_FAIL_PAGES, OCR_FAKE_LOW_CONFIDENCE_PAGES
// (comma-separated 1-based page numbers). Fails closed in production: a fake
// engine must never be the one that produced a real draft.
import { OcrEngineError, type OcrEngine, type OcrPageInput } from "../engine";
import type { OcrBlock, OcrPageResult, OcrWarningCode } from "../types";

export interface FakeOcrEngineOptions {
  /** Artificial latency per page (abortable). */
  delayMs?: number;
  /** 1-based pages that throw a retryable ENGINE_UNAVAILABLE error. */
  failPages?: number[];
  /** 1-based pages whose blocks get low confidence + LOW_CONFIDENCE_PAGE. */
  lowConfidencePages?: number[];
  id?: string;
  version?: string;
}

function envInt(name: string): number | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function envPageList(name: string): number[] {
  const raw = process.env[name];
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new OcrEngineError("ENGINE_TIMEOUT", "fake engine aborted"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new OcrEngineError("ENGINE_TIMEOUT", "fake engine aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Deterministic output: the same page input always yields the same blocks.
 * Text comes from the text layer when present so text-source tests read
 * meaningfully; otherwise a Persian placeholder is used.
 */
export class FakeOcrEngine implements OcrEngine {
  readonly id: string;
  readonly version: string;
  private readonly opts: FakeOcrEngineOptions;

  constructor(opts: FakeOcrEngineOptions = {}) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("FakeOcrEngine must not run in production (design §4.1)");
    }
    this.opts = opts;
    this.id = opts.id ?? "fake";
    this.version = opts.version ?? "fake-1";
  }

  async health(): Promise<{ ok: boolean; detail?: string }> {
    return { ok: true };
  }

  async recognizePage(input: OcrPageInput): Promise<OcrPageResult> {
    const delay = this.opts.delayMs ?? envInt("OCR_FAKE_DELAY_MS") ?? 0;
    if (delay > 0) await sleep(delay, input.signal);
    if (input.signal?.aborted) throw new OcrEngineError("ENGINE_TIMEOUT", "fake engine aborted");

    const failPages = this.opts.failPages ?? envPageList("OCR_FAKE_FAIL_PAGES");
    if (failPages.includes(input.pageNumber)) {
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        `fake engine failure on page ${input.pageNumber}`
      );
    }
    const lowConfidencePages =
      this.opts.lowConfidencePages ?? envPageList("OCR_FAKE_LOW_CONFIDENCE_PAGES");
    const low = lowConfidencePages.includes(input.pageNumber);

    const n = input.pageNumber;
    const text = input.textLayer?.trim() || `صفحهٔ ${n}`;
    const firstLine = text.split("\n")[0].slice(0, 80);
    const paragraphConfidence = low ? 0.35 : 0.92;

    const blocks: OcrBlock[] = [
      {
        id: `p${n}-b01`,
        type: "heading",
        markdown: `## ${firstLine}`,
        text: firstLine,
        confidence: 0.97,
        source: "ocr",
      },
      {
        id: `p${n}-b02`,
        type: "paragraph",
        markdown: text,
        text,
        confidence: paragraphConfidence,
        source: input.textLayer ? "text-layer" : "ocr",
      },
      {
        id: `p${n}-b03`,
        type: "formula",
        markdown: "$$\\frac{a}{b}$$",
        latex: "\\frac{a}{b}",
        confidence: low ? 0.4 : 0.85,
        source: "ocr",
      },
    ];

    const weight = blocks.reduce((sum, b) => sum + b.markdown.length, 0);
    const confidence =
      weight === 0
        ? 0
        : Math.round(
            (blocks.reduce((sum, b) => sum + b.markdown.length * b.confidence, 0) / weight) * 1000
          ) / 1000;

    const warnings: OcrWarningCode[] = low ? ["LOW_CONFIDENCE_PAGE"] : [];

    return {
      pageNumber: n,
      width: input.width,
      height: input.height,
      dpi: input.dpi,
      text,
      markdown: blocks.map((b) => b.markdown).join("\n\n"),
      blocks,
      confidence,
      warnings,
      engine: {
        id: this.id,
        version: this.version,
        passes: ["layout", "text", "formula"],
        ...(delay > 0 ? { ms: delay } : {}),
      },
    };
  }
}
