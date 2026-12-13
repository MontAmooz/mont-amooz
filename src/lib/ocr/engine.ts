// P31.3 — model-serving boundary (design §4.1): the worker only ever talks to
// this interface; implementations live in src/lib/ocr/engines/. The model stack
// choice (P30) is a configuration detail.
import type {
  OcrBlock,
  OcrEngineMeta,
  OcrJobErrorCode,
  OcrPageResult,
  OcrWarningCode,
} from "./types";

export type { OcrBlock, OcrEngineMeta, OcrPageResult, OcrWarningCode };

/** One rendered source page handed to an engine. */
export interface OcrPageInput {
  pageNumber: number;
  /** Normalized PNG, metadata stripped. Rendering is P31.4. */
  image: Buffer;
  mimeType: "image/png";
  width: number;
  height: number;
  dpi: number;
  /** Page text layer when the PDF has one. */
  textLayer?: string;
  /** Page timeout / worker shutdown. */
  signal?: AbortSignal;
}

export interface OcrEngineHealth {
  ok: boolean;
  detail?: string;
}

export interface OcrEngine {
  readonly id: string;
  readonly version: string;
  health(): Promise<OcrEngineHealth>;
  recognizePage(input: OcrPageInput): Promise<OcrPageResult>;
}

/** Engine failures the worker maps to job error codes (design §9.1). */
export class OcrEngineError extends Error {
  readonly code: OcrJobErrorCode;
  readonly retryable: boolean;

  constructor(code: OcrJobErrorCode, message: string, retryable = isRetryableOcrErrorCode(code)) {
    super(message);
    this.name = "OcrEngineError";
    this.code = code;
    this.retryable = retryable;
  }
}

/** Transient engine failures are retried with backoff; the rest are terminal. */
export function isRetryableOcrErrorCode(code: string): boolean {
  return code === "ENGINE_UNAVAILABLE" || code === "ENGINE_TIMEOUT";
}

export function isOcrEngineError(e: unknown): e is OcrEngineError {
  return e instanceof OcrEngineError;
}

/** AbortSignal-driven failures (fetch/DOMException or our own timeout error). */
export function isAbortError(e: unknown): boolean {
  return e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
}
