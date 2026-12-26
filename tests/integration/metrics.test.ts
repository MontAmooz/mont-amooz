// Integration tests — P96 base metrics endpoint GET /api/v1/metrics.
import { describe, expect, test } from "vitest";
import fs from "node:fs";
import { api } from "../helpers/server";

const baseUrl = () => fs.readFileSync("/tmp/oeg-test-url.txt", "utf8").trim();

interface Metrics {
  ok: boolean;
  uptimeSec: number;
  requests: { total: number; errors5xx: number };
  latencyMs: { count: number; sumMs: number; avgMs: number; maxMs: number };
  ocr: { queued: number; running: number; active: number };
}

describe("Metrics — GET /api/v1/metrics (P96)", () => {
  test("anonymous request returns JSON with no-store and the full contract", async () => {
    const r = await api<Metrics>(baseUrl(), "/api/v1/metrics", {
      headers: { "x-request-id": "metrics-probe-1", "x-forwarded-for": "10.200.0.1" },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-request-id")).toBe("metrics-probe-1");
    expect(r.data.ok).toBe(true);
    expect(Number.isInteger(r.data.uptimeSec)).toBe(true);
    expect(r.data.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(r.data.requests.total)).toBe(true);
    expect(r.data.requests.total).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(r.data.requests.errors5xx)).toBe(true);
    expect(r.data.requests.errors5xx).toBeGreaterThanOrEqual(0);
    expect(r.data.requests.errors5xx).toBeLessThanOrEqual(r.data.requests.total);
    expect(r.data.latencyMs.count).toBe(r.data.requests.total);
    expect(r.data.latencyMs.sumMs).toBeGreaterThanOrEqual(0);
    expect(r.data.latencyMs.avgMs).toBeGreaterThanOrEqual(0);
    expect(r.data.latencyMs.maxMs).toBeGreaterThanOrEqual(r.data.latencyMs.avgMs);
    expect(r.data.ocr.queued).toBeGreaterThanOrEqual(0);
    expect(r.data.ocr.running).toBeGreaterThanOrEqual(0);
    expect(r.data.ocr.active).toBe(r.data.ocr.queued + r.data.ocr.running);
    // No PII: only the known numeric/ok keys are present.
    expect(Object.keys(r.data).sort()).toEqual(
      ["latencyMs", "ocr", "ok", "requests", "uptimeSec"].sort()
    );
  });

  test("completed API requests increase the in-process counters", async () => {
    const before = await api<Metrics>(baseUrl(), "/api/v1/metrics");
    expect(before.status).toBe(200);
    await api(baseUrl(), "/api/v1/health");
    await api(baseUrl(), "/api/v1/config");
    const after = await api<Metrics>(baseUrl(), "/api/v1/metrics");
    expect(after.status).toBe(200);
    expect(after.data.requests.total).toBeGreaterThanOrEqual(
      before.data.requests.total + 2
    );
    expect(after.data.latencyMs.count).toBe(after.data.requests.total);
    expect(after.data.uptimeSec).toBeGreaterThanOrEqual(before.data.uptimeSec);
  });

});
