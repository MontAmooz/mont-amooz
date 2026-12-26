// Unit tests — P96 in-process metrics snapshot and OCR queue aggregation.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import {
  buildMetricsSnapshot,
  currentMetrics,
  ocrQueueDepth,
  recordRequestMetric,
  resetMetrics,
} from "@/lib/server/metrics";

beforeEach(() => resetMetrics());

describe("metrics snapshot (P96)", () => {
  test("starts at zero and exposes uptime + OCR queue depth", () => {
    expect(currentMetrics(12, { queued: 2, running: 1, active: 3 })).toEqual({
      ok: true,
      uptimeSec: 12,
      requests: { total: 0, errors5xx: 0 },
      latencyMs: { count: 0, sumMs: 0, avgMs: 0, maxMs: 0 },
      ocr: { queued: 2, running: 1, active: 3 },
    });
  });

  test("counts requests, 5xx errors and latency since process start", () => {
    recordRequestMetric(200, 10);
    recordRequestMetric(404, 20.5);
    recordRequestMetric(503, 30);
    recordRequestMetric(500, 5);
    recordRequestMetric(429, -4); // non-positive duration clamps to 0
    const snap = currentMetrics(42.9, { queued: 0, running: 0, active: 0 });
    expect(snap.uptimeSec).toBe(42);
    expect(snap.requests).toEqual({ total: 5, errors5xx: 2 });
    expect(snap.latencyMs).toEqual({ count: 5, sumMs: 65.5, avgMs: 13.1, maxMs: 30 });
  });

  test("rounds latency fields and sanitises uptime/durations", () => {
    const snap = buildMetricsSnapshot(
      {
        total: 2,
        errors5xx: 0,
        latencyCount: 2,
        latencySumMs: 30.04,
        latencyMaxMs: 20.06,
      },
      -3,
      { queued: 1, running: 0, active: 1 }
    );
    expect(snap.uptimeSec).toBe(0);
    expect(snap.latencyMs).toEqual({ count: 2, sumMs: 30, avgMs: 15, maxMs: 20.1 });

    recordRequestMetric(200, Number.NaN);
    recordRequestMetric(204, Number.POSITIVE_INFINITY);
    const invalid = currentMetrics(0, { queued: 0, running: 0, active: 0 });
    expect(invalid).toMatchObject({
      requests: { total: 2, errors5xx: 0 },
      latencyMs: { count: 2, sumMs: 0, avgMs: 0, maxMs: 0 },
    });
  });

  test("ocrQueueDepth aggregates statuses with active = queued + running", () => {
    expect(
      ocrQueueDepth([
        { status: "QUEUED", count: 2 },
        { status: "RUNNING", count: 3 },
        { status: "SUCCEEDED", count: 9 },
        { status: "FAILED", count: 1 },
        { status: "QUEUED", count: 1 },
      ])
    ).toEqual({ queued: 3, running: 3, active: 6 });
    expect(ocrQueueDepth([])).toEqual({ queued: 0, running: 0, active: 0 });
  });

  test("P52 edge guard still applies to every endpoint except /health", () => {
    const headers = { "x-forwarded-for": "198.51.100.200" };
    let lastStatus = 0;
    for (let i = 0; i < 601; i++) {
      const res = proxy(new NextRequest("http://localhost/api/v1/metrics", { headers }));
      lastStatus = res.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
    // The readiness bypass is unchanged even now that the bucket is full.
    const health = proxy(
      new NextRequest("http://localhost/api/v1/health", { headers })
    );
    expect(health.status).toBe(200);
  });

  test("resetMetrics clears counters", () => {
    recordRequestMetric(500, 100);
    resetMetrics();
    expect(currentMetrics(1, { queued: 0, running: 0, active: 0 })).toMatchObject({
      requests: { total: 0, errors5xx: 0 },
      latencyMs: { count: 0, sumMs: 0, avgMs: 0, maxMs: 0 },
    });
  });
});
