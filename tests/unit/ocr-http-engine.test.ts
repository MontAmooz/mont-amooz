// Unit tests — P31.4 HttpOcrEngine contract against a local stub server:
// request shape/auth, happy path mapping, malformed responses, retryable vs
// terminal statuses, timeout/abort and output caps.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { OCR_MAX_MARKDOWN_BYTES } from "../../src/lib/ocr/constants";
import { HttpOcrEngine } from "../../src/lib/ocr/engines/http";
import type { OcrPageInput } from "../../src/lib/ocr/engine";

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}
type Handler = (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void;

let server: http.Server;
let baseUrl: string;
let handler: Handler;
let requests: RecordedRequest[];

function json(res: http.ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(payload));
}

function input(overrides: Partial<OcrPageInput> = {}): OcrPageInput {
  return {
    pageNumber: 3,
    image: Buffer.from("fake-png-bytes"),
    mimeType: "image/png",
    width: 612,
    height: 792,
    dpi: 300,
    ...overrides,
  };
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      requests.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      handler(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  requests = [];
  handler = (_req, res) => {
    res.statusCode = 500;
    res.end();
  };
});

describe("HttpOcrEngine", () => {
  test("posts the page to the service and maps a valid response", async () => {
    handler = (_req, res) =>
      json(res, 200, {
        pageNumber: 3,
        markdown: "## سلام\n\n$\\frac{a}{b}$",
        text: "سلام",
        blocks: [
          {
            id: "p3-b01",
            type: "paragraph",
            markdown: "سلام",
            confidence: 0.9,
            bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
            source: "ocr",
          },
        ],
        confidence: 0.8,
        warnings: ["LOW_CONFIDENCE_PAGE", "NOT_A_WARNING"],
        engine: { id: "svc", version: "2.1", passes: ["layout", "formula"], ms: 42 },
      });
    const engine = new HttpOcrEngine({ baseUrl, apiKey: "secret-key" });

    const result = await engine.recognizePage(input({ textLayer: "لایهٔ متن" }));

    expect(result.pageNumber).toBe(3);
    expect(result.width).toBe(612);
    expect(result.height).toBe(792);
    expect(result.dpi).toBe(300);
    expect(result.markdown).toContain("\\frac");
    expect(result.blocks[0]).toMatchObject({
      id: "p3-b01",
      type: "paragraph",
      confidence: 0.9,
      bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
    });
    expect(result.warnings).toEqual(["LOW_CONFIDENCE_PAGE"]);
    expect(result.engine).toMatchObject({
      id: "svc",
      version: "2.1",
      passes: ["layout", "formula"],
      ms: 42,
    });

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("POST");
    expect(requests[0].url).toBe("/v1/recognize");
    expect(requests[0].headers.authorization).toBe("Bearer secret-key");
    const sent = JSON.parse(requests[0].body);
    expect(sent).toMatchObject({
      pageNumber: 3,
      mimeType: "image/png",
      width: 612,
      height: 792,
      dpi: 300,
      textLayer: "لایهٔ متن",
    });
    expect(sent.image).toBe(Buffer.from("fake-png-bytes").toString("base64"));
  });

  test("rejects invalid JSON, a missing markdown field and a wrong page number", async () => {
    const engine = new HttpOcrEngine({ baseUrl });

    handler = (_req, res) => {
      res.statusCode = 200;
      res.end("not json");
    };
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });

    handler = (_req, res) => json(res, 200, { pageNumber: 3 });
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });

    handler = (_req, res) => json(res, 200, { pageNumber: 4, markdown: "x" });
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });
  });

  test("5xx and 429 are retryable; other 4xx are terminal", async () => {
    const engine = new HttpOcrEngine({ baseUrl });

    handler = (_req, res) => json(res, 503, {});
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: true,
    });

    handler = (_req, res) => json(res, 429, {});
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: true,
    });

    handler = (_req, res) => json(res, 400, {});
    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });
  });

  test("times out when the service never answers", async () => {
    handler = (_req, res) => {
      res.on("error", () => {});
      setTimeout(() => {
        if (!res.writableEnded) res.end("{}");
      }, 300);
    };
    const engine = new HttpOcrEngine({ baseUrl, timeoutMs: 50 });

    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_TIMEOUT",
      retryable: true,
    });
  });

  test("honors the caller's AbortSignal", async () => {
    handler = (_req, res) => {
      res.on("error", () => {});
    };
    const engine = new HttpOcrEngine({ baseUrl, timeoutMs: 10_000 });
    const controller = new AbortController();
    const pending = engine.recognizePage(input({ signal: controller.signal }));
    setTimeout(() => controller.abort(), 20);

    await expect(pending).rejects.toMatchObject({ code: "ENGINE_TIMEOUT" });
  });

  test("caps oversized markdown output", async () => {
    handler = (_req, res) =>
      json(res, 200, {
        pageNumber: 3,
        markdown: "x".repeat(OCR_MAX_MARKDOWN_BYTES + 1),
      });
    const engine = new HttpOcrEngine({ baseUrl });

    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });
  });

  test("caps a chunked response while reading it", async () => {
    handler = (_req, res) => {
      res.on("error", () => {});
      res.setHeader("content-type", "application/json");
      const chunk = "x".repeat(1024);
      for (let i = 0; i < 20; i++) res.write(chunk);
      res.end();
    };
    const engine = new HttpOcrEngine({ baseUrl, maxMarkdownBytes: 100 });

    await expect(engine.recognizePage(input())).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
      retryable: false,
    });
  });

  test("health reports reachable, unhealthy and unreachable services", async () => {
    const engine = new HttpOcrEngine({ baseUrl });

    handler = (_req, res) => json(res, 200, { ok: true });
    expect(await engine.health()).toEqual({ ok: true });
    expect(requests[0].url).toBe("/health");

    handler = (_req, res) => json(res, 200, { ok: false, detail: "model loading" });
    expect(await engine.health()).toEqual({ ok: false, detail: "model loading" });

    handler = (_req, res) => {
      res.statusCode = 503;
      res.end();
    };
    expect((await engine.health()).ok).toBe(false);

    const unreachable = new HttpOcrEngine({ baseUrl: "http://127.0.0.1:1", healthTimeoutMs: 200 });
    expect((await unreachable.health()).ok).toBe(false);
  });

  test("fromEnv requires OCR_ENGINE_URL", () => {
    const engine = HttpOcrEngine.fromEnv({
      ...process.env,
      OCR_ENGINE_URL: baseUrl,
      OCR_ENGINE_API_KEY: "k",
    });
    expect(engine).toBeInstanceOf(HttpOcrEngine);
    expect(engine.id).toBe("http");

    const missing: NodeJS.ProcessEnv = { ...process.env };
    delete missing.OCR_ENGINE_URL;
    expect(() => HttpOcrEngine.fromEnv(missing)).toThrow(/OCR_ENGINE_URL/);
  });

  test("rejects a non-HTTP base URL", () => {
    expect(() => new HttpOcrEngine({ baseUrl: "not a url" })).toThrow();
    expect(() => new HttpOcrEngine({ baseUrl: "ftp://example.com" })).toThrow();
  });
});
