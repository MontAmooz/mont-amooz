// P31.3 — expired-lease sweeper (design §3.4).
// Runs on the worker's idle ticks. Requeues (or fails, after max attempts) a
// RUNNING job whose lease expired, but ONLY while the observed leaseToken and
// expiry are still the current ones: a new claim between the read and the
// write makes the CAS match 0 rows and the row is left alone.
// Comparisons happen in JS/Prisma, never with SQLite date functions (Prisma
// stores DateTime as epoch milliseconds).
import type { PrismaClient } from "@prisma/client";
import { withBusyRetry } from "./retry";

export interface ExpiredLease {
  id: string;
  leaseToken: string | null;
  attempts: number;
  maxAttempts: number;
}

/** Requeue delay after a lost worker, mirroring the design's 30s. */
export const OCR_SWEEP_REQUEUE_DELAY_MS = 30_000;

export type SweepOutcome = "REQUEUED" | "FAILED" | "SKIPPED";

export async function findExpiredLeases(
  db: PrismaClient,
  now: Date = new Date()
): Promise<ExpiredLease[]> {
  return db.ocrJob.findMany({
    where: { status: "RUNNING", leaseExpiresAt: { lt: now } },
    select: { id: true, leaseToken: true, attempts: true, maxAttempts: true },
  });
}

/** CAS on (id, RUNNING, observed token, still-expired lease). */
export async function requeueExpiredLease(
  db: PrismaClient,
  job: ExpiredLease,
  now: Date = new Date()
): Promise<SweepOutcome> {
  const failed = job.attempts >= job.maxAttempts;
  return withBusyRetry(async () => {
    const res = await db.ocrJob.updateMany({
      where: {
        id: job.id,
        status: "RUNNING",
        leaseToken: job.leaseToken,
        leaseExpiresAt: { lt: now },
      },
      data: failed
        ? {
            status: "FAILED",
            workerId: null,
            leaseToken: null,
            leaseExpiresAt: null,
            errorCode: "WORKER_LOST",
            errorMessage: "پردازش‌کنندهٔ تبدیل از دست رفت؛ دوباره تلاش کنید",
            finishedAt: now,
          }
        : {
            status: "QUEUED",
            workerId: null,
            leaseToken: null,
            leaseExpiresAt: null,
            nextAttemptAt: new Date(now.getTime() + OCR_SWEEP_REQUEUE_DELAY_MS),
            errorCode: "WORKER_LOST",
          },
    });
    if (res.count === 0) return "SKIPPED";
    return failed ? "FAILED" : "REQUEUED";
  });
}

export async function sweepExpiredLeases(opts: {
  db: PrismaClient;
  now?: Date;
}): Promise<{ requeued: number; failed: number; skipped: number }> {
  const now = opts.now ?? new Date();
  const expired = await findExpiredLeases(opts.db, now);
  const out = { requeued: 0, failed: 0, skipped: 0 };
  for (const job of expired) {
    const outcome = await requeueExpiredLease(opts.db, job, now);
    if (outcome === "REQUEUED") out.requeued++;
    else if (outcome === "FAILED") out.failed++;
    else out.skipped++;
  }
  return out;
}
