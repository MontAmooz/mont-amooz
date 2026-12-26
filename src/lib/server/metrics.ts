// P96 — in-process base metrics for GET /api/v1/metrics (ADR-0025).
//
// Counters reset with the process and live on globalThis (Symbol.for) so the
// instrumentation-bundled HTTP hook and the route-handler bundle share one
// state in the single-server deployment. No PII: only numeric counts/latency.
import { OCR_ACTIVE_JOB_STATUSES } from "../ocr/constants";

export interface RequestCounters {
  total: number;
  errors5xx: number;
}

export interface LatencySummary {
  count: number;
  sumMs: number;
  avgMs: number;
  maxMs: number;
}

export interface OcrQueueDepth {
  queued: number;
  running: number;
  active: number;
}

export interface MetricsCounters {
  total: number;
  errors5xx: number;
  latencyCount: number;
  latencySumMs: number;
  latencyMaxMs: number;
}

export interface MetricsSnapshot {
  ok: true;
  uptimeSec: number;
  requests: RequestCounters;
  latencyMs: LatencySummary;
  ocr: OcrQueueDepth;
}

export interface OcrStatusCount {
  status: string;
  count: number;
}

const STATE_KEY = Symbol.for("montamooz.metrics.v1");

function freshCounters(): MetricsCounters {
  return { total: 0, errors5xx: 0, latencyCount: 0, latencySumMs: 0, latencyMaxMs: 0 };
}

function state(): MetricsCounters {
  const g = globalThis as unknown as Record<symbol, MetricsCounters | undefined>;
  g[STATE_KEY] ??= freshCounters();
  return g[STATE_KEY]!;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function safeDuration(durationMs: number): number {
  return Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
}

/** Count one finished API request; called from the Node HTTP hook (P95). */
export function recordRequestMetric(status: number, durationMs: number): void {
  const ms = safeDuration(durationMs);
  const s = state();
  s.total += 1;
  if (status >= 500) s.errors5xx += 1;
  s.latencyCount += 1;
  s.latencySumMs += ms;
  if (ms > s.latencyMaxMs) s.latencyMaxMs = ms;
}

/** Test helper: drop the process-global counters. */
export function resetMetrics(): void {
  (globalThis as unknown as Record<symbol, MetricsCounters | undefined>)[STATE_KEY] = undefined;
}

/** Summarise OCR jobs into queue depth (QUEUED + RUNNING = active). */
export function ocrQueueDepth(rows: Iterable<OcrStatusCount>): OcrQueueDepth {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.status, (counts.get(row.status) ?? 0) + row.count);
  }
  const queued = counts.get("QUEUED") ?? 0;
  const running = counts.get("RUNNING") ?? 0;
  const active = OCR_ACTIVE_JOB_STATUSES.reduce(
    (sum, status) => sum + (counts.get(status) ?? 0),
    0
  );
  return { queued, running, active };
}

/** Pure builder for the metrics response body. */
export function buildMetricsSnapshot(
  counters: MetricsCounters,
  uptimeSec: number,
  ocr: OcrQueueDepth
): MetricsSnapshot {
  const count = counters.latencyCount;
  return {
    ok: true,
    uptimeSec: Number.isFinite(uptimeSec) ? Math.max(0, Math.floor(uptimeSec)) : 0,
    requests: { total: counters.total, errors5xx: counters.errors5xx },
    latencyMs: {
      count,
      sumMs: round1(counters.latencySumMs),
      avgMs: count > 0 ? round1(counters.latencySumMs / count) : 0,
      maxMs: round1(counters.latencyMaxMs),
    },
    ocr: { queued: ocr.queued, running: ocr.running, active: ocr.active },
  };
}

/** Snapshot of the current process counters. */
export function currentMetrics(uptimeSec: number, ocr: OcrQueueDepth): MetricsSnapshot {
  return buildMetricsSnapshot(state(), uptimeSec, ocr);
}
