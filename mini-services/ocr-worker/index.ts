// P31.8 — OCR worker entrypoint (design §3.2/§3.7/§3.9/§9.2).
// Thin process wrapper: env config, engine selection, Prisma + storage wiring,
// the readiness server, the poll loop around runOnce() and graceful shutdown.
// Job logic lives in src/lib/ocr/worker/* so Vitest drives it in-process.
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import pkg from "../../package.json";
import { createOcrEngineFromEnv } from "../../src/lib/ocr/engines/http";
import type { RunOnceResult } from "../../src/lib/ocr/worker/run";
import { runOnce } from "../../src/lib/ocr/worker/run";
import { logger } from "../../src/lib/server/logger";
import { deleteFile, readFile } from "../../src/lib/server/storage";
import { parseWorkerConfig } from "./config";
import { startHealthServer, type OcrWorkerHealthState } from "./health";
import { runWorkerLoop } from "./loop";

const VERSION = typeof pkg.version === "string" ? pkg.version : "unknown";

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

function logResult(result: RunOnceResult): void {
  switch (result.kind) {
    case "SUCCEEDED":
      logger.info("ocr.job.succeeded", { jobId: result.jobId });
      break;
    case "FAILED":
      logger.error("ocr.job.failed", { jobId: result.jobId, code: result.errorCode });
      break;
    case "CANCELLED":
      logger.info("ocr.job.cancelled", { jobId: result.jobId });
      break;
    case "RETRIED":
      logger.info("ocr.job.retry", { jobId: result.jobId, nextAttemptAt: result.nextAttemptAt });
      break;
    case "RELEASED":
      logger.info("ocr.job.released", { jobId: result.jobId });
      break;
    case "LEASE_LOST":
      logger.warn("ocr.job.lease_lost", { jobId: result.jobId });
      break;
    case "IDLE":
      if (result.swept > 0) logger.info("ocr.worker.swept", { requeued: result.swept });
      break;
  }
}

async function main(): Promise<void> {
  const config = parseWorkerConfig(process.env);
  const engine = createOcrEngineFromEnv(process.env);
  const workerId =
    config.workerId ?? `ocr-worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  const db = new PrismaClient({ datasourceUrl: config.databaseUrl, log: ["error"] });

  // WAL is persistent in the file; busy_timeout is per connection, which is why
  // the deployment DATABASE_URL carries connection_limit=1 (design §3.8).
  await db.$queryRawUnsafe("PRAGMA journal_mode=WAL");
  await db.$queryRawUnsafe("PRAGMA synchronous=NORMAL");
  await db.$queryRawUnsafe("PRAGMA busy_timeout=5000");

  const shutdown = new AbortController();
  let stopping = false;
  let forceExit: ReturnType<typeof setTimeout> | undefined;

  const requestShutdown = (signal: string) => {
    if (stopping) {
      logger.warn("ocr.worker.force_exit", { signal });
      process.exit(1);
    }
    stopping = true;
    logger.info("ocr.worker.shutdown_requested", { signal, workerId });
    shutdown.abort();
    // Hard bound: a stuck engine call must not hold the container forever.
    forceExit = setTimeout(() => {
      logger.error("ocr.worker.shutdown_timeout", { graceMs: config.shutdownGraceMs });
      process.exit(1);
    }, config.shutdownGraceMs);
  };
  process.on("SIGTERM", () => requestShutdown("SIGTERM"));
  process.on("SIGINT", () => requestShutdown("SIGINT"));

  const readHealth = async (): Promise<OcrWorkerHealthState> => {
    let dbUp = true;
    try {
      await db.$queryRawUnsafe("SELECT 1");
    } catch {
      dbUp = false;
    }
    let engineUp = false;
    try {
      engineUp = (await engine.health()).ok;
    } catch {
      engineUp = false;
    }
    let queued: number | undefined;
    let running: number | undefined;
    if (dbUp) {
      try {
        [queued, running] = await Promise.all([
          db.ocrJob.count({ where: { status: "QUEUED" } }),
          db.ocrJob.count({ where: { status: "RUNNING" } }),
        ]);
      } catch {
        // Counters are best-effort; readiness only needs db/engine.
      }
    }
    return {
      db: dbUp ? "up" : "down",
      engine: engineUp ? "up" : "down",
      ...(queued !== undefined ? { queued } : {}),
      ...(running !== undefined ? { running } : {}),
    };
  };

  const health = await startHealthServer({
    port: config.healthPort,
    host: config.healthHost,
    version: VERSION,
    getHealth: readHealth,
  });

  logger.info("ocr.worker.start", {
    workerId,
    engine: engine.id,
    engineVersion: engine.version,
    pollMs: config.pollIntervalMs,
    heartbeatMs: config.heartbeatMs,
    healthPort: health.port,
    version: VERSION,
  });

  await runWorkerLoop({
    signal: shutdown.signal,
    pollIntervalMs: config.pollIntervalMs,
    runOnce: (opts) =>
      runOnce({
        db,
        engine,
        storage: { readFile, deleteFile },
        workerId,
        heartbeatMs: config.heartbeatMs,
        ...opts,
      }),
    checkEngine: () => engine.health(),
    sleep,
    onResult: logResult,
    onEngineUnhealthy: (detail) =>
      logger.warn("ocr.engine.unhealthy", { engine: engine.id, detail }),
    onError: (e) => logger.error("ocr.worker.loop_error", { error: e }),
  });

  if (forceExit) clearTimeout(forceExit);
  await health.close().catch((e: unknown) => logger.warn("ocr.worker.health_close_failed", { error: e }));
  await db.$disconnect().catch(() => {});
  logger.info("ocr.worker.shutdown", { workerId });
}

main().catch((e: unknown) => {
  logger.error("ocr.worker.fatal", { error: e });
  process.exit(1);
});
