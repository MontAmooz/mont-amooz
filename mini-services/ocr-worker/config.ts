// P31.8 — OCR worker configuration (design §3.2/§3.7/§3.8).
// Pure env parsing so Vitest can cover every default and validation rule
// without starting a process, a database or a model.
import { OCR_HEARTBEAT_MS, OCR_SHUTDOWN_GRACE_MS } from "../../src/lib/ocr/constants";

export interface OcrWorkerConfig {
  /** SQLite URL; the deployment adds ?connection_limit=1 (design §3.8). */
  databaseUrl: string;
  /** Readiness/health server (no public port). */
  healthPort: number;
  healthHost: string;
  /** Idle delay between queue checks. */
  pollIntervalMs: number;
  /** Lease heartbeat while a job runs. */
  heartbeatMs: number;
  /** Hard bound on graceful shutdown before the process exits. */
  shutdownGraceMs: number;
  /** Stable worker identity; a per-process default is derived when unset. */
  workerId?: string;
}

function intEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max} (got "${raw}")`);
  }
  return value;
}

export function parseWorkerConfig(env: NodeJS.ProcessEnv = process.env): OcrWorkerConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  return {
    databaseUrl,
    // 0 is allowed for tests (ephemeral port); the default matches the design.
    healthPort: intEnv(env, "OCR_WORKER_PORT", 3004, 0, 65_535),
    healthHost: env.OCR_WORKER_HOST?.trim() || "0.0.0.0",
    pollIntervalMs: intEnv(env, "OCR_WORKER_POLL_MS", 2_000, 100, 3_600_000),
    heartbeatMs: intEnv(env, "OCR_WORKER_HEARTBEAT_MS", OCR_HEARTBEAT_MS, 1_000, 600_000),
    shutdownGraceMs: intEnv(env, "OCR_SHUTDOWN_GRACE_MS", OCR_SHUTDOWN_GRACE_MS, 1_000, 600_000),
    ...(env.OCR_WORKER_ID?.trim() ? { workerId: env.OCR_WORKER_ID.trim() } : {}),
  };
}
