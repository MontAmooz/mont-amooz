// Unit tests — P95 request logging: request ids, path-only URLs, JSON line
// shape/redaction, the Node HTTP hook and proxy request-id propagation.
import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { EventEmitter } from "node:events";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import {
  headerValue,
  isApiPath,
  pathnameFromUrl,
  resolveRequestId,
  sanitizeRequestId,
} from "@/lib/server/request-id";
import {
  logApiRequest,
  logRequestError,
  scrubErrorMessage,
} from "@/lib/server/request-log";
import {
  installHttpRequestLogging,
  observeApiRequest,
} from "@/lib/server/request-log-node";

afterEach(() => vi.restoreAllMocks());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function withServer(
  handler: http.RequestListener,
  run: (port: number) => Promise<void>
): Promise<void> {
  installHttpRequestLogging();
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(port);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  }
}

describe("request id and path helpers", () => {
  test("accepts only short plain request ids", () => {
    expect(sanitizeRequestId("trace-ABC_123.456")).toBe("trace-ABC_123.456");
    expect(sanitizeRequestId("  padded-id  ")).toBe("padded-id");
    for (const bad of ["", "   ", "has space", "bad<id>", "id;cookie=1", "x".repeat(65), null, undefined]) {
      expect(sanitizeRequestId(bad)).toBeNull();
    }
  });

  test("keeps a sane id and mints a UUID otherwise", () => {
    expect(resolveRequestId("client-trace-1")).toBe("client-trace-1");
    expect(resolveRequestId("not a valid id")).toMatch(UUID);
    expect(resolveRequestId(null)).toMatch(UUID);
  });

  test("strips query strings and fragments, including absolute URLs", () => {
    expect(pathnameFromUrl("/api/v1/pamphlets?email=alice@example.com&token=x#frag")).toBe(
      "/api/v1/pamphlets"
    );
    expect(pathnameFromUrl("https://example.com/api/v1/health?token=t")).toBe(
      "/api/v1/health"
    );
    expect(pathnameFromUrl("api/v1/stats?x=1")).toBe("/api/v1/stats");
    expect(pathnameFromUrl("")).toBe("/");
  });

  test("recognises the API surface and header value shape", () => {
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/api/v1/health")).toBe(true);
    expect(isApiPath("/")).toBe(false);
    expect(isApiPath("/apifoo")).toBe(false);
    expect(headerValue(["first", "second"])).toBe("first");
    expect(headerValue("plain")).toBe("plain");
    expect(headerValue(undefined)).toBeNull();
  });
});

describe("request log lines", () => {
  test("access log carries id/method/path/status/duration and no query or PII", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    logApiRequest({
      requestId: "req-1",
      method: "get",
      path: "/api/v1/pamphlets?email=alice@example.com&token=topsecret#frag",
      status: 200,
      durationMs: 12.345,
    });
    const line = String(log.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({
      level: "info",
      event: "http.request",
      requestId: "req-1",
      method: "GET",
      path: "/api/v1/pamphlets",
      status: 200,
      durationMs: 12.3,
    });
    for (const secret of ["alice@example.com", "topsecret", "token=", "?email", "#frag"]) {
      expect(line).not.toContain(secret);
    }
  });

  test("levels follow status: 4xx warn, 5xx error", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logApiRequest({
      requestId: "req-warn",
      method: "POST",
      path: "/api/v1/config",
      status: 403,
      durationMs: 3,
    });
    logApiRequest({
      requestId: "req-err",
      method: "POST",
      path: "/api/v1/config",
      status: 503,
      durationMs: 4,
    });
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({
      level: "warn",
      status: 403,
    });
    expect(JSON.parse(String(error.mock.calls[0][0]))).toMatchObject({
      level: "error",
      status: 503,
    });
  });

  test("error log keeps the request id, route context and scrubs PII/secrets", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(
      new Error("boom for alice@example.com?token=topsecret Bearer abc.def"),
      { digest: "digest-9" }
    );
    logRequestError(
      err,
      {
        path: "/api/v1/pamphlets/xyz?email=alice@example.com&token=topsecret",
        method: "post",
        headers: {
          "X-Request-Id": "err-req-7",
          cookie: "ma_session=SECRETCOOKIE",
          authorization: "Bearer SECRETTOKEN",
          "x-forwarded-for": "203.0.113.9",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/app/api/v1/pamphlets/[id]/route",
        routeType: "route",
      }
    );
    const line = String(error.mock.calls[0][0]);
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({
      level: "error",
      event: "http.request_error",
      requestId: "err-req-7",
      method: "POST",
      path: "/api/v1/pamphlets/xyz",
      routePath: "/app/api/v1/pamphlets/[id]/route",
      routeType: "route",
      routerKind: "App Router",
      errorName: "Error",
      digest: "digest-9",
    });
    expect(String(parsed.errorMessage)).toContain("[redacted]");
    for (const secret of [
      "alice@example.com",
      "topsecret",
      "abc.def",
      "SECRETCOOKIE",
      "SECRETTOKEN",
      "203.0.113.9",
      "?email",
    ]) {
      expect(line).not.toContain(secret);
    }
  });

  test("error log falls back to unknown id and handles non-Error values", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logRequestError("plain failure for bob@example.org", { path: "/api/v1/x?token=s" }, {});
    const parsed = JSON.parse(String(error.mock.calls[0][0]));
    expect(parsed.requestId).toBe("unknown");
    expect(parsed.path).toBe("/api/v1/x");
    expect(parsed.errorMessage).toContain("[redacted]");
    expect(String(error.mock.calls[0][0])).not.toContain("bob@example.org");
  });

  test("scrubErrorMessage strips emails, query strings, bearer tokens and secret pairs", () => {
    const cleaned = scrubErrorMessage(
      "GET /x?email=a@b.co&token=s failed; user=c@d.co password=hunter2 Bearer zzz.yyy"
    );
    expect(cleaned).not.toContain("a@b.co");
    expect(cleaned).not.toContain("c@d.co");
    expect(cleaned).not.toContain("hunter2");
    expect(cleaned).not.toContain("zzz.yyy");
    expect(cleaned).not.toContain("token=s");
    expect(scrubErrorMessage(null)).toBe("");
  });
});

describe("proxy request-id propagation (P95)", () => {
  test("forwards a sane incoming x-request-id upstream and back on the response", () => {
    const req = new NextRequest("http://localhost/api/v1/stats?email=alice@example.com", {
      headers: {
        "x-request-id": "client-id_1",
        "x-forwarded-for": "198.51.100.10",
      },
    });
    const res = proxy(req);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-request-id")).toBe("client-id_1");
    expect(res.headers.get("x-middleware-request-x-request-id")).toBe("client-id_1");
    expect(res.headers.get("x-middleware-override-headers")).toContain("x-request-id");
  });

  test("health bypass still carries a generated x-request-id", () => {
    const req = new NextRequest("http://localhost/api/v1/health", {
      headers: { "x-forwarded-for": "198.51.100.11" },
    });
    const res = proxy(req);
    const id = res.headers.get("x-request-id");
    expect(id).toMatch(UUID);
    expect(res.headers.get("x-middleware-request-x-request-id")).toBe(id);
  });

  test("replaces an unsafe incoming id and keeps the early 403/429 responses tagged", () => {
    const bad = new NextRequest("http://localhost/api/v1/config", {
      headers: {
        "x-request-id": "bad id <script>",
        "x-forwarded-for": "198.51.100.12",
      },
    });
    const ok = proxy(bad);
    const generated = ok.headers.get("x-request-id");
    expect(generated).toMatch(UUID);
    expect(generated).not.toBe("bad id <script>");
    expect(ok.headers.get("x-middleware-request-x-request-id")).toBe(generated);

    const crossOrigin = new NextRequest("http://localhost/api/v1/config", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        host: "localhost",
        "x-request-id": "deny-req-1",
        "x-forwarded-for": "198.51.100.13",
      },
    });
    const denied = proxy(crossOrigin);
    expect(denied.status).toBe(403);
    expect(denied.headers.get("x-request-id")).toBe("deny-req-1");
  });
});

describe("Node HTTP request logging hook (P95)", () => {
  test("logs API status and real duration with id; query, cookies, auth and IP stay out", async () => {
    const errorLine = new Promise<string>((resolve) => {
      vi.spyOn(console, "error").mockImplementation((line) => resolve(String(line)));
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await withServer(
      (_req, res) => {
        res.statusCode = 503;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ ok: false }));
      },
      async (port) => {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/v1/health?email=alice%40example.com&token=topsecret#frag`,
          {
            headers: {
              "x-request-id": "trace-42",
              cookie: "ma_session=SECRETCOOKIE",
              authorization: "Bearer SECRETTOKEN",
              "x-forwarded-for": "203.0.113.9",
            },
          }
        );
        expect(res.headers.get("x-request-id")).toBe("trace-42");
        await res.text();
      }
    );

    const line = await Promise.race([
      errorLine,
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("no request log line emitted")), 2000)
      ),
    ]);
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({
      level: "error",
      event: "http.request",
      requestId: "trace-42",
      method: "GET",
      path: "/api/v1/health",
      status: 503,
    });
    expect(parsed.ts).toBeTypeOf("string");
    expect(parsed.durationMs).toBeGreaterThanOrEqual(0);
    expect(parsed).not.toHaveProperty("query");
    expect(parsed).not.toHaveProperty("headers");
    for (const secret of [
      "alice@example.com",
      "alice",
      "topsecret",
      "SECRETCOOKIE",
      "SECRETTOKEN",
      "203.0.113.9",
      "?email",
      "#frag",
    ]) {
      expect(line).not.toContain(secret);
    }
  });

  test("generates and echoes a request id for a malformed incoming header on 200", async () => {
    const infoLine = new Promise<string>((resolve) => {
      vi.spyOn(console, "log").mockImplementation((line) => resolve(String(line)));
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    let responseId: string | null = null;
    await withServer(
      (_req, res) => {
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end("{}");
      },
      async (port) => {
        const res = await fetch(`http://127.0.0.1:${port}/api/v1/config?email=secret%40example.com`, {
          headers: { "x-request-id": "bad id" },
        });
        responseId = res.headers.get("x-request-id");
        expect(responseId).toMatch(UUID);
        await res.text();
      }
    );

    const line = await Promise.race([
      infoLine,
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("no request log line emitted")), 2000)
      ),
    ]);
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({
      level: "info",
      event: "http.request",
      requestId: responseId,
      method: "GET",
      path: "/api/v1/config",
      status: 200,
    });
    expect(line).not.toContain("secret@example.com");
  });

  test("skips non-API paths and logs aborted requests as 499", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const setHeader = vi.fn();
    const nonApi = {
      headersSent: false,
      setHeader,
    } as unknown as ServerResponse;
    observeApiRequest(
      { url: "/favicon.ico", method: "GET", headers: {} } as unknown as IncomingMessage,
      nonApi
    );
    observeApiRequest(
      { url: "/", method: "GET", headers: {} } as unknown as IncomingMessage,
      nonApi
    );
    expect(setHeader).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();

    const req = {
      url: "/api/v1/config?token=hidden",
      method: "GET",
      headers: {},
    } as unknown as IncomingMessage;
    const res = Object.assign(new EventEmitter(), {
      headersSent: false,
      writableFinished: false,
      statusCode: 200,
      setHeader,
    }) as unknown as ServerResponse;
    observeApiRequest(req, res);
    expect(setHeader).toHaveBeenCalledWith("x-request-id", expect.stringMatching(UUID));
    expect(req.headers["x-request-id"]).toMatch(UUID);
    res.emit("close");
    const line = String(warn.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({
      level: "warn",
      event: "http.request",
      path: "/api/v1/config",
      status: 499,
    });
    expect(line).not.toContain("hidden");
  });

  test("installHttpRequestLogging is idempotent", async () => {
    installHttpRequestLogging();
    installHttpRequestLogging();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const line = new Promise<string>((resolve) => {
      log.mockImplementation((value) => resolve(String(value)));
    });
    await withServer(
      (_req, res) => {
        res.statusCode = 200;
        res.end("ok");
      },
      async (port) => {
        const res = await fetch(`http://127.0.0.1:${port}/api/v1/config`);
        await res.text();
      }
    );
    const parsed = JSON.parse(await line);
    expect(parsed.event).toBe("http.request");
    expect(parsed.status).toBe(200);
    // One line only, despite two install calls.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(log).toHaveBeenCalledTimes(1);
  });
});
