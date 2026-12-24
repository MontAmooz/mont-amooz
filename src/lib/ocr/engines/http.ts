// P31.4 — HTTP OCR engine adapter (design §4.1).
// The worker only knows the OcrEngine interface; this adapter speaks a small
// JSON contract to any self-hosted or hosted OCR service:
//
//   POST {base}/v1/recognize  →  { pageNumber, markdown, text?, blocks?,
//                                 confidence?, warnings?, engine? }
//     request: { pageNumber, image (base64 PNG), mimeType, width, height,
//                dpi, textLayer? }
//   GET {base}/health        →  { ok: boolean, detail?: string }
//
// Model output is untrusted data: the response is validated, capped and only
// mapped into OcrPageResult fields (never executed or used as a path).
import {
  OcrEngineError,
  isAbortError,
  type OcrEngine,
  type OcrEngineHealth,
  type OcrPageInput,
} from "../engine";
import { FakeOcrEngine } from "./fake";
import {
  OCR_BLOCK_TYPES,
  OCR_MAX_MARKDOWN_BYTES,
  OCR_PAGE_TIMEOUT_MS,
  OCR_WARNING_CODES,
} from "../constants";
import type {
  OcrAlternative,
  OcrBlock,
  OcrBlockType,
  OcrPageResult,
  OcrWarningCode,
} from "../types";

export interface HttpOcrEngineOptions {
  /** Origin of the OCR service, e.g. http://127.0.0.1:8123 (no trailing slash needed). */
  baseUrl: string;
  /** Sent as `Authorization: Bearer <apiKey>` when set. */
  apiKey?: string;
  /** Header used for the key (default Authorization). */
  authHeaderName?: string;
  /** Extra headers merged last (a caller can override the auth header). */
  headers?: Record<string, string>;
  /** Per-request timeout; the worker's page timeout is the outer bound. */
  timeoutMs?: number;
  healthTimeoutMs?: number;
  /** Injected in tests; defaults to global fetch. */
  fetch?: typeof fetch;
  id?: string;
  version?: string;
  /** Output cap per field (markdown/text/blocks). Defaults to OCR_MAX_MARKDOWN_BYTES. */
  maxMarkdownBytes?: number;
  /** Raw response body cap. Defaults to 4× maxMarkdownBytes (JSON overhead). */
  maxResponseBytes?: number;
}

interface TimeoutSignal {
  signal: AbortSignal;
  timedOut: () => boolean;
  dispose: () => void;
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): TimeoutSignal {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function malformed(detail: string): OcrEngineError {
  return new OcrEngineError("ENGINE_UNAVAILABLE", `پاسخ موتور تبدیل معتبر نیست (${detail})`, false);
}

function parseBlock(raw: unknown, index: number): OcrBlock {
  if (!isRecord(raw)) throw malformed(`blocks[${index}]`);
  if (typeof raw.id !== "string" || raw.id.length === 0) throw malformed(`blocks[${index}].id`);
  if (!OCR_BLOCK_TYPES.includes(raw.type as OcrBlockType)) {
    throw malformed(`blocks[${index}].type`);
  }
  if (typeof raw.markdown !== "string") throw malformed(`blocks[${index}].markdown`);

  let bbox: OcrBlock["bbox"];
  if (raw.bbox !== undefined) {
    if (!isRecord(raw.bbox)) throw malformed(`blocks[${index}].bbox`);
    const { x, y, w, h } = raw.bbox;
    if ([x, y, w, h].some((v) => typeof v !== "number" || !Number.isFinite(v))) {
      throw malformed(`blocks[${index}].bbox`);
    }
    bbox = {
      x: clamp01(x as number),
      y: clamp01(y as number),
      w: clamp01(w as number),
      h: clamp01(h as number),
    };
  }

  const source =
    raw.source === "text-layer" || raw.source === "ensemble" ? raw.source : ("ocr" as const);

  const alternatives: OcrAlternative[] | undefined = Array.isArray(raw.alternatives)
    ? raw.alternatives.filter(isRecord).map((alt) => ({
        engineId: typeof alt.engineId === "string" ? alt.engineId : "unknown",
        ...(typeof alt.latex === "string" ? { latex: alt.latex } : {}),
        ...(typeof alt.text === "string" ? { text: alt.text } : {}),
        confidence: clamp01(typeof alt.confidence === "number" ? alt.confidence : 0),
      }))
    : undefined;

  return {
    id: raw.id,
    type: raw.type as OcrBlockType,
    ...(bbox ? { bbox } : {}),
    ...(typeof raw.text === "string" ? { text: raw.text } : {}),
    ...(typeof raw.latex === "string" ? { latex: raw.latex } : {}),
    markdown: raw.markdown,
    confidence: clamp01(typeof raw.confidence === "number" ? raw.confidence : 0),
    source,
    ...(alternatives && alternatives.length > 0 ? { alternatives } : {}),
  };
}

export class HttpOcrEngine implements OcrEngine {
  readonly id: string;
  readonly version: string;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly authHeaderName: string;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;
  private readonly healthTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly maxMarkdownBytes: number;
  private readonly maxResponseBytes: number;

  constructor(opts: HttpOcrEngineOptions) {
    let base: URL;
    try {
      base = new URL(opts.baseUrl);
    } catch {
      throw new OcrEngineError("ENGINE_UNAVAILABLE", "آدرس موتور تبدیل معتبر نیست", false);
    }
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      throw new OcrEngineError("ENGINE_UNAVAILABLE", "آدرس موتور تبدیل باید HTTP(S) باشد", false);
    }
    this.baseUrl = base.toString().replace(/\/+$/, "");
    this.id = opts.id ?? "http";
    this.version = opts.version ?? "http-1";
    this.apiKey = opts.apiKey;
    this.authHeaderName = opts.authHeaderName ?? "Authorization";
    this.headers = opts.headers ?? {};
    this.timeoutMs = opts.timeoutMs ?? OCR_PAGE_TIMEOUT_MS;
    this.healthTimeoutMs = opts.healthTimeoutMs ?? Math.min(this.timeoutMs, 10_000);
    this.fetchImpl = opts.fetch ?? fetch;
    this.maxMarkdownBytes = opts.maxMarkdownBytes ?? OCR_MAX_MARKDOWN_BYTES;
    this.maxResponseBytes = opts.maxResponseBytes ?? this.maxMarkdownBytes * 4;
  }

  /** Build from OCR_ENGINE_URL / OCR_ENGINE_API_KEY (selection is P31.8). */
  static fromEnv(
    env: NodeJS.ProcessEnv = process.env,
    overrides: Partial<Omit<HttpOcrEngineOptions, "baseUrl">> = {}
  ): HttpOcrEngine {
    if (!env.OCR_ENGINE_URL) {
      throw new OcrEngineError("ENGINE_UNAVAILABLE", "OCR_ENGINE_URL تنظیم نشده است", false);
    }
    return new HttpOcrEngine({
      ...overrides,
      baseUrl: env.OCR_ENGINE_URL,
      apiKey: env.OCR_ENGINE_API_KEY || undefined,
    });
  }

  private url(path: string): URL {
    return new URL(path, `${this.baseUrl}/`);
  }

  private requestHeaders(json: boolean): Record<string, string> {
    return {
      ...(json ? { "content-type": "application/json" } : {}),
      ...(this.apiKey ? { [this.authHeaderName]: `Bearer ${this.apiKey}` } : {}),
      ...this.headers,
    };
  }

  async health(): Promise<OcrEngineHealth> {
    const timer = withTimeout(undefined, this.healthTimeoutMs);
    try {
      const res = await this.fetchImpl(this.url("health"), {
        method: "GET",
        headers: this.requestHeaders(false),
        signal: timer.signal,
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return { ok: false, detail: `HTTP ${res.status}` };
      }
      const raw = await this.readBody(res, 10_000);
      try {
        const body: unknown = JSON.parse(raw);
        if (isRecord(body) && typeof body.ok === "boolean") {
          return {
            ok: body.ok,
            ...(typeof body.detail === "string" ? { detail: body.detail } : {}),
          };
        }
      } catch {
        // Non-JSON 2xx is still a reachable service.
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : "موتور تبدیل در دسترس نیست" };
    } finally {
      timer.dispose();
    }
  }

  async recognizePage(input: OcrPageInput): Promise<OcrPageResult> {
    const timer = withTimeout(input.signal, this.timeoutMs);
    const body = JSON.stringify({
      pageNumber: input.pageNumber,
      image: input.image.toString("base64"),
      mimeType: input.mimeType,
      width: input.width,
      height: input.height,
      dpi: input.dpi,
      ...(input.textLayer ? { textLayer: input.textLayer } : {}),
    });

    try {
      let res: Response;
      try {
        res = await this.fetchImpl(this.url("v1/recognize"), {
          method: "POST",
          headers: this.requestHeaders(true),
          body,
          signal: timer.signal,
        });
      } catch (e) {
        throw this.transportError(e, timer, input.signal);
      }

      if (res.status < 200 || res.status >= 300) {
        // Drain the error body so the connection is not left half-read, then
        // map the status (never parse an error page as a result).
        await res.body?.cancel().catch(() => {});
        this.assertStatus(res.status);
      }

      let raw: string;
      try {
        raw = await this.readBody(res);
      } catch (e) {
        if (e instanceof OcrEngineError) throw e;
        throw this.transportError(e, timer, input.signal);
      }
      return this.parseResult(raw, input);
    } finally {
      timer.dispose();
    }
  }

  /** Read the response body with a hard byte cap, even when it is chunked. */
  private async readBody(res: Response, maxBytes = this.maxResponseBytes): Promise<string> {
    const contentLength = Number(res.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      await res.body?.cancel().catch(() => {});
      throw new OcrEngineError("ENGINE_UNAVAILABLE", "پاسخ موتور بیش از حد بزرگ است", false);
    }
    if (!res.body) return "";
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new OcrEngineError("ENGINE_UNAVAILABLE", "پاسخ موتور بیش از حد بزرگ است", false);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  private transportError(
    e: unknown,
    timer: TimeoutSignal,
    inputSignal?: AbortSignal
  ): OcrEngineError {
    if (timer.timedOut()) {
      return new OcrEngineError("ENGINE_TIMEOUT", "مهلت درخواست به موتور تبدیل تمام شد");
    }
    if (inputSignal?.aborted || isAbortError(e)) {
      return new OcrEngineError("ENGINE_TIMEOUT", "درخواست موتور تبدیل لغو شد");
    }
    const message = e instanceof Error ? e.message : String(e);
    return new OcrEngineError("ENGINE_UNAVAILABLE", `اتصال به موتور تبدیل ممکن نشد: ${message}`);
  }

  private assertStatus(status: number): void {
    if (status >= 200 && status < 300) return;
    if (status === 408 || status === 429 || status >= 500) {
      throw new OcrEngineError("ENGINE_UNAVAILABLE", `موتور تبدیل خطا داد (HTTP ${status})`, true);
    }
    throw new OcrEngineError(
      "ENGINE_UNAVAILABLE",
      `موتور تبدیل درخواست را رد کرد (HTTP ${status})`,
      false
    );
  }

  private assertWithinCap(label: string, value: string): void {
    if (Buffer.byteLength(value, "utf8") > this.maxMarkdownBytes) {
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        `خروجی موتور (${label}) از حد مجاز بزرگ‌تر است`,
        false
      );
    }
  }

  private parseResult(raw: string, input: OcrPageInput): OcrPageResult {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw malformed("JSON");
    }
    if (!isRecord(body)) throw malformed("root");

    if (body.pageNumber !== input.pageNumber) {
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        `پاسخ موتور مربوط به صفحهٔ ${String(body.pageNumber)} است، نه ${input.pageNumber}`,
        false
      );
    }
    if (typeof body.markdown !== "string") throw malformed("markdown");
    const markdown = body.markdown;
    const text = typeof body.text === "string" ? body.text : "";
    const blocks = Array.isArray(body.blocks)
      ? body.blocks.map((block, index) => parseBlock(block, index))
      : [];

    this.assertWithinCap("markdown", markdown);
    this.assertWithinCap("text", text);
    this.assertWithinCap("blocks", JSON.stringify(blocks));

    const warnings: OcrWarningCode[] = Array.isArray(body.warnings)
      ? body.warnings.filter(
          (w): w is OcrWarningCode =>
            typeof w === "string" && (OCR_WARNING_CODES as readonly string[]).includes(w)
        )
      : [];

    // Page confidence is the length-weighted mean of blocks unless the
    // service reports its own aggregate (design §4.3).
    const weight = blocks.reduce((sum, b) => sum + b.markdown.length, 0);
    const derivedConfidence =
      weight === 0
        ? 0
        : blocks.reduce((sum, b) => sum + b.markdown.length * b.confidence, 0) / weight;
    const confidence =
      typeof body.confidence === "number" ? clamp01(body.confidence) : clamp01(derivedConfidence);

    const engine = isRecord(body.engine) ? body.engine : {};
    const passes = Array.isArray(engine.passes)
      ? engine.passes.filter((p): p is string => typeof p === "string")
      : [];
    const ms =
      typeof engine.ms === "number" && Number.isFinite(engine.ms) ? engine.ms : undefined;

    return {
      pageNumber: input.pageNumber,
      // The adapter knows the raster it sent; the service cannot override it.
      width: input.width,
      height: input.height,
      dpi: input.dpi,
      text,
      markdown,
      blocks,
      confidence,
      warnings,
      engine: {
        id: typeof engine.id === "string" && engine.id ? engine.id : this.id,
        version: typeof engine.version === "string" && engine.version ? engine.version : this.version,
        passes,
        ...(ms !== undefined ? { ms } : {}),
      },
    };
  }
}

/**
 * Resolve OCR_ENGINE for the worker (design §4.1, P31.8). Fails closed in
 * production: an unset engine or `fake` never runs there, and `http` without
 * OCR_ENGINE_URL throws instead of silently degrading to the fake engine.
 * Dev/test defaults to `fake`; `auto` picks http when a URL is set.
 */
export function createOcrEngineFromEnv(env: NodeJS.ProcessEnv = process.env): OcrEngine {
  const production = env.NODE_ENV === "production";
  const configured = env.OCR_ENGINE?.trim().toLowerCase();
  const kind = configured || (production ? undefined : "fake");
  // Keep one worker /health probe under the Compose healthcheck timeout: the
  // DB check can also wait up to busy_timeout (5 s).
  const http = () => HttpOcrEngine.fromEnv(env, { healthTimeoutMs: 5_000 });

  switch (kind) {
    case "fake":
      if (production) {
        throw new OcrEngineError(
          "ENGINE_UNAVAILABLE",
          "موتور آزمایشی در پروداکشن مجاز نیست",
          false
        );
      }
      return new FakeOcrEngine();
    case "http":
      return http();
    case "auto":
      if (env.OCR_ENGINE_URL) return http();
      if (production) {
        throw new OcrEngineError("ENGINE_UNAVAILABLE", "OCR_ENGINE_URL تنظیم نشده است", false);
      }
      return new FakeOcrEngine();
    case "ensemble":
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        "موتور ترکیبی (ensemble) هنوز پیاده‌سازی نشده است",
        false
      );
    case undefined:
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        "OCR_ENGINE در پروداکشن باید صریحاً تنظیم شود",
        false
      );
    default:
      throw new OcrEngineError(
        "ENGINE_UNAVAILABLE",
        `نوع موتور تبدیل ناشناخته است: ${kind}`,
        false
      );
  }
}
