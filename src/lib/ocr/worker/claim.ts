// P31.3 — atomic job claim (design §3.4).
// Two workers may read the same candidate; exactly one updateMany affects the
// row because the WHERE re-checks status, so the claim is safe without raw SQL.
// attempts is incremented here: a worker that dies still consumes an attempt.
import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { OCR_LEASE_MS } from "../constants";
import type { OcrEngine } from "../engine";
import { withBusyRetry } from "./retry";

export interface ClaimedOcrJob {
  jobId: string;
  leaseToken: string;
}

export interface ClaimNextOcrJobOptions {
  db: PrismaClient;
  workerId: string;
  engine: Pick<OcrEngine, "id" | "version">;
  /** Frozen clock for tests; defaults to the real time. */
  now?: Date;
  leaseMs?: number;
  /** Candidate read → CAS loops before giving up (another worker won each time). */
  maxClaimLoops?: number;
}

export async function claimNextOcrJob(opts: ClaimNextOcrJobOptions): Promise<ClaimedOcrJob | null> {
  const now = opts.now ?? new Date();
  const leaseMs = opts.leaseMs ?? OCR_LEASE_MS;

  return withBusyRetry(async () => {
    for (let i = 0; i < (opts.maxClaimLoops ?? 5); i++) {
      const candidate = await opts.db.ocrJob.findFirst({
        where: { status: "QUEUED", nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: "asc" },
        select: { id: true },
      });
      if (!candidate) return null;

      const leaseToken = crypto.randomUUID();
      const won = await opts.db.ocrJob.updateMany({
        where: { id: candidate.id, status: "QUEUED", nextAttemptAt: { lte: now } },
        data: {
          status: "RUNNING",
          workerId: opts.workerId,
          leaseToken, // fencing token for every later write; never reused
          leaseExpiresAt: new Date(now.getTime() + leaseMs),
          attempts: { increment: 1 },
          startedAt: now,
          engineId: opts.engine.id,
          engineVersion: opts.engine.version,
          errorCode: null,
          errorMessage: null,
        },
      });
      if (won.count === 1) return { jobId: candidate.id, leaseToken };
      // Lost the race: the row is no longer QUEUED, try the next candidate.
    }
    return null;
  });
}
