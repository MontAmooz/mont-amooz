// P95 — request-id sanitising/propagation and log-safe URL/path helpers.
// Shared by proxy.ts, the Node HTTP request logger and instrumentation.ts.
export const REQUEST_ID_HEADER = "x-request-id";

// Printable identifier without spaces or quotes; bounded to keep log lines
// small and safe as a response header value.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** Accept a caller-supplied request id only when it is short and plain. */
export function sanitizeRequestId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return REQUEST_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/** Keep a sane incoming id, otherwise mint a UUID. */
export function resolveRequestId(value: string | null | undefined): string {
  return sanitizeRequestId(value) ?? globalThis.crypto.randomUUID();
}

/** First value of a header entry (Node exposes repeated headers as arrays). */
export function headerValue(value: string | string[] | null | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" ? value : null;
}

/** Pathname only: query strings and fragments never reach logs or ids. */
export function pathnameFromUrl(rawUrl: string | null | undefined): string {
  const raw = rawUrl || "/";
  if (/^https?:\/\//i.test(raw)) {
    try {
      return new URL(raw).pathname || "/";
    } catch {
      /* fall through to the origin-form stripping below */
    }
  }
  const withoutQuery = raw.split(/[?#]/, 1)[0];
  if (!withoutQuery) return "/";
  return withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
}

/** API surface covered by the request logger (proxy matcher is /api/:path*). */
export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}
