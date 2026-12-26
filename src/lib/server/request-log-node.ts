// P95 — central API access logging at the Node HTTP boundary.
//
// Next 16's proxy.ts runs before route handlers and does not see their final
// status/duration; after() would require editing every route handler. Patching
// http.Server.prototype.emit once from instrumentation.ts register() observes
// each request/response pair instead (docs/ARCHITECTURE.md §5): it stamps x-request-id before
// Next runs, records duration on response finish, and emits one JSON line per
// /api request. The P52 proxy guard stays in place and reads the same id.
import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { logApiRequest } from "./request-log";
import {
  headerValue,
  isApiPath,
  pathnameFromUrl,
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "./request-id";
import { recordRequestMetric } from "./metrics";

const INSTALLED_KEY = Symbol.for("montamooz.request-log.installed");
const CLIENT_CLOSED_STATUS = 499;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Observe one API request from request arrival through response completion. */
export function observeApiRequest(req: IncomingMessage, res: ServerResponse): void {
  const path = pathnameFromUrl(req.url);
  if (!isApiPath(path)) return;

  const incoming = headerValue(
    req.headers[REQUEST_ID_HEADER] as string | string[] | undefined
  );
  const requestId = resolveRequestId(incoming);
  // Make the id visible to proxy.ts, route handlers and onRequestError; the
  // proxy forwards it again for direct/test invocations without this hook.
  req.headers[REQUEST_ID_HEADER] = requestId;
  if (!res.headersSent) {
    try {
      res.setHeader(REQUEST_ID_HEADER, requestId);
    } catch {
      /* a closed response cannot take headers; logging still proceeds */
    }
  }

  const startedAt = performance.now();
  let logged = false;
  const finish = (status: number) => {
    if (logged) return;
    logged = true;
    const durationMs = round1(Math.max(0, performance.now() - startedAt));
    recordRequestMetric(status, durationMs);
    logApiRequest({
      requestId,
      method: req.method ?? "UNKNOWN",
      path,
      status,
      durationMs,
    });
  };

  res.once("finish", () => finish(res.statusCode || 200));
  res.once("close", () => {
    if (!logged) finish(CLIENT_CLOSED_STATUS);
  });
}

/** Idempotently wrap the Node HTTP server request event (once per process). */
export function installHttpRequestLogging(): void {
  const proto = http.Server.prototype;
  if ((proto as unknown as Record<symbol, boolean>)[INSTALLED_KEY]) return;
  const originalEmit = proto.emit as unknown as (
    this: http.Server,
    event: string | symbol,
    ...args: unknown[]
  ) => boolean;

  proto.emit = function (
    this: http.Server,
    event: string | symbol,
    ...args: unknown[]
  ): boolean {
    if (event === "request" && args.length >= 2) {
      try {
        observeApiRequest(args[0] as IncomingMessage, args[1] as ServerResponse);
      } catch {
        // Logging must never break request handling.
      }
    }
    return originalEmit.call(this, event, ...args);
  } as typeof proto.emit;
  (proto as unknown as Record<symbol, boolean>)[INSTALLED_KEY] = true;
}
