// P95 — structured API access/error request logs (no PII).
//
// Access logs go out from the Node HTTP hook in request-log-node.ts once the
// response finishes; error logs come from instrumentation.ts onRequestError.
// Both share the same request id and keep only method, pathname, status,
// duration and error metadata — never query strings, bodies, cookies,
// authorization headers, client IPs, emails or tokens.
import { logger } from "./logger";
import {
  headerValue,
  pathnameFromUrl,
  REQUEST_ID_HEADER,
  sanitizeRequestId,
} from "./request-id";

export interface ApiRequestLogEntry {
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
}

export interface RequestErrorLogContext {
  routerKind?: string;
  routePath?: string;
  routeType?: string;
}

export interface RequestErrorLogRequest {
  path?: string;
  method?: string;
  headers?: Record<string, string | string[] | undefined> | Headers;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const QUERY_STRING = /\?[^\s"'`]+/g;
const SECRET_PAIR = /\b(password|token|secret|authorization|cookie)\s*[=:]\s*\S+/gi;

/**
 * Defence-in-depth scrub for free-text error messages: error text is opaque
 * input, so strip query strings, emails, bearer tokens and key=value secrets
 * before it reaches the structured logger.
 */
export function scrubErrorMessage(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(QUERY_STRING, "?[redacted]")
    .replace(EMAIL, "[redacted]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(SECRET_PAIR, "$1=[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function readHeader(
  headers: RequestErrorLogRequest["headers"],
  name: string
): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return headerValue(value);
  }
  return null;
}

/** One JSON line per finished API request; 4xx warns, 5xx errors. */
export function logApiRequest(entry: ApiRequestLogEntry): void {
  const status = Number.isFinite(entry.status) ? Math.trunc(entry.status) : 0;
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
  logger[level]("http.request", {
    requestId: sanitizeRequestId(entry.requestId) ?? "unknown",
    method: entry.method.toUpperCase(),
    path: pathnameFromUrl(entry.path),
    status,
    durationMs: Math.round(Math.max(0, entry.durationMs) * 10) / 10,
  });
}

/** Log an unhandled Next.js request error with the same request id. */
export function logRequestError(
  error: unknown,
  request?: RequestErrorLogRequest,
  context?: RequestErrorLogContext
): void {
  try {
    const requestId = sanitizeRequestId(readHeader(request?.headers, REQUEST_ID_HEADER)) ?? "unknown";
    const info =
      error && typeof error === "object"
        ? (error as { name?: unknown; message?: unknown; digest?: unknown })
        : null;
    const name = typeof info?.name === "string" ? info.name : "Error";
    const message = scrubErrorMessage(info?.message ?? error);
    const digest = typeof info?.digest === "string" ? scrubErrorMessage(info.digest) : null;
    logger.error("http.request_error", {
      requestId,
      method: (request?.method ?? "UNKNOWN").toUpperCase(),
      path: pathnameFromUrl(request?.path),
      ...(context?.routePath ? { routePath: pathnameFromUrl(context.routePath) } : {}),
      ...(context?.routeType ? { routeType: context.routeType } : {}),
      ...(context?.routerKind ? { routerKind: context.routerKind } : {}),
      errorName: name,
      errorMessage: message || null,
      ...(digest ? { digest } : {}),
    });
  } catch {
    // Observability must never change how the original error propagates.
  }
}
