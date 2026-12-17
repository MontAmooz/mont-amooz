// P56 (auth review) — same-origin check for unsafe API requests, used by the
// proxy as CSRF defense in depth on top of the SameSite=Lax session cookie.
//
// A browser sends Origin on POST/PUT/PATCH/DELETE. Requests without it (curl,
// server-to-server, node tests) pass: they cannot ride a victim's cookie from
// a browser. A cross-site form/fetch carries a foreign Origin and is rejected.
export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isAllowedOrigin(
  method: string,
  origin: string | null,
  host: string | null
): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // Origin: null or malformed
  }
}
