// P31.8/P38 review fixes — the worker poll loop, kept out of the process
// entry so tests can drive it with fakes:
// - ONE retention schedule object is shared by every runOnce() call (the
//   hourly sweep state lives on it, so a fresh object each tick would sweep
//   every tick);
// - exactly one sleep per iteration, with capped exponential backoff after
//   repeated errors (never two sleeps on the error path);
// - the engine probe is cached for a few seconds instead of one /health
//   request per 2 s poll.
import type { OcrRetentionSchedule } from "../../src/lib/ocr/worker/retention";
import type { RunOnceResult } from "../../src/lib/ocr/worker/run";

export interface WorkerLoopDeps {
  /** One poll iteration; the loop supplies the shared schedule and signal. */
  runOnce: (opts: {
    signal: AbortSignal;
    retention: OcrRetentionSchedule;
  }) => Promise<RunOnceResult>;
  checkEngine: () => Promise<{ ok: boolean; detail?: string }>;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  signal: AbortSignal;
  pollIntervalMs: number;
  /** Engine probe cache window (default 10 s). */
  engineCheckMs?: number;
  /** Kept across calls by the caller; defaults to a fresh object. */
  retention?: OcrRetentionSchedule;
  now?: () => number;
  onResult?: (result: RunOnceResult) => void;
  onEngineUnhealthy?: (detail?: string) => void;
  onError?: (error: unknown) => void;
}

export const WORKER_MAX_BACKOFF_MS = 60_000;

/** 1× poll after the first error, doubling per consecutive error, capped. */
export function errorBackoffMs(consecutiveErrors: number, pollIntervalMs: number): number {
  const exponent = Math.max(0, consecutiveErrors - 1);
  return Math.min(pollIntervalMs * 2 ** exponent, WORKER_MAX_BACKOFF_MS);
}

/** Poll until the signal aborts; resolves after the in-flight iteration. */
export async function runWorkerLoop(deps: WorkerLoopDeps): Promise<void> {
  const retention = deps.retention ?? {};
  const now = deps.now ?? Date.now;
  const engineCheckMs = deps.engineCheckMs ?? 10_000;
  let lastEngineCheck = Number.NEGATIVE_INFINITY;
  let engineOk = true;
  let consecutiveErrors = 0;

  while (!deps.signal.aborted) {
    let delayMs = deps.pollIntervalMs;
    try {
      const at = now();
      if (at - lastEngineCheck >= engineCheckMs) {
        lastEngineCheck = at;
        const health = await deps.checkEngine();
        engineOk = health.ok;
        if (!health.ok) deps.onEngineUnhealthy?.(health.detail);
      }
      if (engineOk) {
        // Never claim a job while the engine is down: every claim would burn
        // an attempt on connect errors (design §9.1, circuit breaker).
        const result = await deps.runOnce({ signal: deps.signal, retention });
        deps.onResult?.(result);
        consecutiveErrors = 0;
      }
    } catch (e) {
      consecutiveErrors += 1;
      delayMs = errorBackoffMs(consecutiveErrors, deps.pollIntervalMs);
      deps.onError?.(e);
    }
    if (!deps.signal.aborted) await deps.sleep(delayMs, deps.signal);
  }
}
