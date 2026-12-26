// P98 (P52 re-verification) — exercise the edge flood guard through the real
// proxy layer of the ephemeral dev server, not only the pure unit rules.
//
// The exhausted bucket belongs to a dedicated TEST-NET-3 client key so it can
// never collide with the random 10.x keys other tests send (and the fixed auth
// rate-limit keys); the 10 s window keeps the in-memory bucket harmless anyway.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import { EDGE_MAX_REQUESTS, EDGE_WINDOW_MS } from "@/lib/server/edge-rate-limit";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

const WARM_KEY = "203.0.113.97";
const EXHAUSTED_KEY = "203.0.113.98";
const OTHER_KEY = "203.0.113.99";

function get(path: string, ip: string): Promise<Response> {
  return fetch(`${baseUrl()}${path}`, { headers: { "X-Forwarded-For": ip } });
}

describe("Edge flood guard — proxy layer (P52 re-verification)", () => {
  test("blocks past the per-key limit with 429 + Retry-After; other keys and /health pass", async () => {
    // Warm the route and proxy compile with a third key so the flood measures
    // only the guard, not a cold Turbopack compile.
    const warm = await get("/api/v1/config", WARM_KEY);
    expect(warm.status).toBe(200);

    const started = Date.now();
    const statuses: number[] = [];
    const CONCURRENCY = 40;
    for (let sent = 0; sent < EDGE_MAX_REQUESTS + 1; sent += CONCURRENCY) {
      const batch = Array.from(
        { length: Math.min(CONCURRENCY, EDGE_MAX_REQUESTS + 1 - sent) },
        async () => (await get("/api/v1/config", EXHAUSTED_KEY)).status
      );
      statuses.push(...(await Promise.all(batch)));
    }
    const elapsed = Date.now() - started;
    expect(elapsed, `flood took ${elapsed}ms (window ${EDGE_WINDOW_MS}ms)`).toBeLessThan(EDGE_WINDOW_MS);
    expect(statuses.filter((s) => s === 200)).toHaveLength(EDGE_MAX_REQUESTS);
    expect(statuses.filter((s) => s === 429)).toHaveLength(1);

    // A follow-up request in the same window is still blocked.
    const blocked = await get("/api/v1/config", EXHAUSTED_KEY);
    expect(blocked.status).toBe(429);
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(Math.ceil(EDGE_WINDOW_MS / 1000));
    const body = (await blocked.json()) as { error?: string };
    expect(body.error).toContain("بیش از حد مجاز");

    // Another client key keeps its own fresh bucket.
    const other = await get("/api/v1/config", OTHER_KEY);
    expect(other.status).toBe(200);

    // Readiness probes bypass the guard even for the exhausted key.
    const health = await get("/api/v1/health", EXHAUSTED_KEY);
    expect(health.status).toBe(200);
  }, 60_000);
});
