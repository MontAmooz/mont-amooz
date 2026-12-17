// P52 — edge flood guard shared by src/proxy.ts.
//
// A fixed-window counter per client IP, in process memory. It is deliberately
// generous (default 600 requests / 10 s): it stops trivial floods, not users,
// and Iranian CGNAT puts many real users behind one IP. Per-route limits in
// src/lib/server/rate-limit.ts keep their stricter, feature-specific budgets.
//
// Single instance only: the counters live in this process (the deployment is
// one VPS with one app container, docs/DEPLOYMENT.md §2).
export interface RateDecision {
  allowed: boolean
  retryAfterSec: number
  remaining: number
}

interface Bucket {
  count: number
  resetAt: number
}

export const EDGE_WINDOW_MS = 10_000
export const EDGE_MAX_REQUESTS = 600
const MAX_BUCKETS = 10_000

/** Count one request for `key`; mutates the caller-owned `store`. */
export function takeRequest(
  key: string,
  now: number,
  store: Map<string, Bucket>,
  max: number = EDGE_MAX_REQUESTS,
  windowMs: number = EDGE_WINDOW_MS
): RateDecision {
  if (store.size > MAX_BUCKETS) {
    for (const [bucketKey, bucket] of store) {
      if (now >= bucket.resetAt) store.delete(bucketKey)
    }
  }
  const bucket = store.get(key)
  if (!bucket || now >= bucket.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, retryAfterSec: Math.ceil(windowMs / 1000), remaining: max - 1 }
  }
  bucket.count++
  if (bucket.count > max) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)), remaining: 0 }
  }
  return { allowed: true, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)), remaining: max - bucket.count }
}

/** Client IP as seen through Caddy (it overwrites X-Forwarded-For). */
export function clientKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for") ?? ""
  const first = forwarded.split(",")[0]?.trim()
  return first || headers.get("x-real-ip")?.trim() || "unknown"
}
