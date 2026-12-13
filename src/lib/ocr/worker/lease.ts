// P31.3 — worker lease and fencing (design §3.4/§3.7).
// A claim sets a fresh leaseToken; every worker write carries it in its WHERE
// clause. A fenced write that matches 0 rows means the lease was lost: throw
// LeaseLostError, abort the engine call and write nothing else.
import type { Prisma, PrismaClient } from "@prisma/client";
import { OCR_HEARTBEAT_MS, OCR_LEASE_MS } from "../constants";

export class LeaseLostError extends Error {
  constructor(
    public readonly jobId: string,
    /** Row state observed after the failed CAS, for logs/support. */
    public readonly observed?: { status: string; leaseToken: string | null } | null
  ) {
    super(
      `OCR job ${jobId} is no longer leased to this worker` +
        (observed ? ` (now ${observed.status})` : "")
    );
    this.name = "LeaseLostError";
  }
}

export interface FencedJobUpdateOptions {
  jobId: string;
  leaseToken: string;
  data: Prisma.OcrJobUpdateManyMutationInput;
}

/**
 * Fenced job write. Must be the first statement of its transaction when it
 * guards subsequent writes (page upsert, progress, finish, release).
 */
export async function fencedJobUpdate(
  tx: Prisma.TransactionClient,
  opts: FencedJobUpdateOptions
): Promise<void> {
  const res = await tx.ocrJob.updateMany({
    where: { id: opts.jobId, status: "RUNNING", leaseToken: opts.leaseToken },
    data: opts.data,
  });
  if (res.count !== 1) throw new LeaseLostError(opts.jobId);
}

export interface LeaseHeartbeatOptions {
  db: PrismaClient;
  jobId: string;
  leaseToken: string;
  leaseMs?: number;
  heartbeatMs?: number;
  /** Called once when the lease is gone (another worker or the sweeper took it). */
  onLost: () => void;
  onError?: (e: unknown) => void;
  /** Called after a successful beat (lets callers reset error-log state). */
  onBeat?: () => void;
}

/**
 * Refresh the lease every heartbeatMs (design §3.4). A 0-row update means the
 * lease was lost: stop beating and let the caller abort the job. Returns a
 * stop function (always called by the run loop's finally).
 */
export function startLeaseHeartbeat(opts: LeaseHeartbeatOptions): () => void {
  const leaseMs = opts.leaseMs ?? OCR_LEASE_MS;
  const heartbeatMs = opts.heartbeatMs ?? OCR_HEARTBEAT_MS;
  let stopped = false;
  let inFlight = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
  };

  const tick = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const res = await opts.db.ocrJob.updateMany({
        where: { id: opts.jobId, status: "RUNNING", leaseToken: opts.leaseToken },
        data: { leaseExpiresAt: new Date(Date.now() + leaseMs) },
      });
      if (res.count === 0) {
        stop();
        opts.onLost();
      } else {
        opts.onBeat?.();
      }
    } catch (e) {
      // A transient SQLite busy must not kill the job; the next tick retries.
      opts.onError?.(e);
    } finally {
      inFlight = false;
    }
  };

  const timer = setInterval(() => void tick(), heartbeatMs);
  timer.unref?.();
  return stop;
}
