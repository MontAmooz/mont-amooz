// P38 — OCR retention sweep (design §2.3).
// Deletes derived, non-published data only: unconsumed uploads after 24 h,
// uploads whose owning job is gone (consumedByJobId has no FK), and terminal
// jobs past their retention window together with their pages, draft and
// uploaded source file. APPLIED drafts and the jobs that own them are never
// deleted; attachment sources belong to the attachment and are left alone.
// Runs from the worker's idle loop at most once per hour (see run.ts) and is
// plain DI, so tests drive it against the throwaway SQLite DB with a storage
// stub. Orphan FILES with no row are not reconciled here (optional in the task):
// a crash between the row delete and the file delete can leave one behind.
import type { PrismaClient } from "@prisma/client";
import { OCR_RETENTION_DAYS, OCR_UPLOAD_RETENTION_MS } from "../constants";
import { withBusyRetry } from "./retry";

/** The slice of storage.ts retention needs; injected in tests. */
export interface OcrRetentionStorage {
  deleteFile(storageKey: string, subdir?: string): Promise<void>;
}

/** At most one sweep per hour on idle ticks (design §2.3). */
export const OCR_RETENTION_INTERVAL_MS = 60 * 60_000;

/**
 * Kept by the worker loop across runOnce() calls. lastRunAt is written by the
 * sweep, so the object must outlive one call.
 */
export interface OcrRetentionSchedule {
  intervalMs?: number;
  lastRunAt?: Date;
}

export interface SweepOcrRetentionOptions {
  db: PrismaClient;
  storage: OcrRetentionStorage;
  now?: Date;
  /** Policy overrides for tests; production uses the design constants. */
  uploadRetentionMs?: number;
  retentionDays?: Partial<typeof OCR_RETENTION_DAYS>;
}

export interface SweepOcrRetentionResult {
  /** Unconsumed upload rows deleted after the upload retention window. */
  expiredUploads: number;
  /** Consumed upload rows whose job no longer exists. */
  orphanUploads: number;
  /** Terminal jobs deleted with their pages and draft. */
  jobs: number;
  /** Stored source files deleted (best effort). */
  files: number;
}

interface RetentionCutoffs {
  upload: Date;
  failedJob: Date;
  discardedDraft: Date;
  staleDraft: Date;
}

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60_000);
}

/**
 * Delete the stored file after its row is gone. The real storage.deleteFile is
 * already best-effort; a stub may throw, which must not abort the sweep.
 */
async function deleteSourceFile(
  storage: OcrRetentionStorage,
  storageKey: string
): Promise<number> {
  try {
    await storage.deleteFile(storageKey, "ocr-inputs");
    return 1;
  } catch {
    return 0;
  }
}

/**
 * Row first, file second (the task sketch says file first): a create-job
 * transaction can consume an upload between our read and our delete, and
 * deleting the file first would then destroy the source of a live job. A
 * crash between the two leaves only an orphan file, never a job without its
 * source.
 */
async function deleteUploadRow(
  db: PrismaClient,
  upload: { id: string; storageKey: string },
  guard: { consumedByJobId: string | null }
): Promise<boolean> {
  const deleted = await db.ocrUpload.deleteMany({
    where: { id: upload.id, consumedByJobId: guard.consumedByJobId },
  });
  return deleted.count === 1;
}

async function sweepUploads(
  opts: SweepOcrRetentionOptions,
  cutoffs: RetentionCutoffs,
  result: SweepOcrRetentionResult
): Promise<void> {
  // Unconsumed uploads expire 24 h after upload (design §2.3 / §5.7).
  const expired = await opts.db.ocrUpload.findMany({
    where: { consumedByJobId: null, createdAt: { lt: cutoffs.upload } },
    select: { id: true, storageKey: true },
  });
  for (const upload of expired) {
    if (!(await deleteUploadRow(opts.db, upload, { consumedByJobId: null }))) continue;
    result.expiredUploads++;
    result.files += await deleteSourceFile(opts.storage, upload.storageKey);
  }

  // Consumed uploads follow their job; a missing job (no FK) orphans the row.
  const consumed = await opts.db.ocrUpload.findMany({
    where: { consumedByJobId: { not: null } },
    select: { id: true, storageKey: true, consumedByJobId: true },
  });
  if (consumed.length === 0) return;
  const jobIds = [...new Set(consumed.map((u) => u.consumedByJobId!))];
  const existing = new Set(
    (
      await opts.db.ocrJob.findMany({ where: { id: { in: jobIds } }, select: { id: true } })
    ).map((job) => job.id)
  );
  for (const upload of consumed) {
    const jobId = upload.consumedByJobId!;
    if (existing.has(jobId)) continue;
    if (!(await deleteUploadRow(opts.db, upload, { consumedByJobId: jobId }))) continue;
    result.orphanUploads++;
    result.files += await deleteSourceFile(opts.storage, upload.storageKey);
  }
}

/** Is this job past one of the design §2.3 retention rules (APPLIED excluded)? */
function isJobExpired(
  job: {
    status: string;
    finishedAt: Date | null;
    updatedAt: Date;
    draft: { status: string; updatedAt: Date } | null;
  },
  cutoffs: RetentionCutoffs
): boolean {
  if (job.draft?.status === "APPLIED") return false;
  if (job.status === "FAILED" || job.status === "CANCELLED") {
    if ((job.finishedAt ?? job.updatedAt) < cutoffs.failedJob) return true;
  }
  if (job.draft?.status === "DISCARDED" && job.draft.updatedAt < cutoffs.discardedDraft) return true;
  if (job.draft?.status === "DRAFT" && job.draft.updatedAt < cutoffs.staleDraft) return true;
  return false;
}

/**
 * Delete one expired job in a transaction that re-checks the rule: a retry,
 * apply or human edit between the scan and this write must win. Returns the
 * source files to delete after the commit (the rows are already gone).
 */
async function deleteExpiredJob(
  opts: SweepOcrRetentionOptions,
  jobId: string,
  cutoffs: RetentionCutoffs
): Promise<string[] | null> {
  return withBusyRetry(() =>
    opts.db.$transaction(async (tx) => {
      const job = await tx.ocrJob.findUnique({
        where: { id: jobId },
        select: {
          status: true,
          sourceType: true,
          storageKey: true,
          finishedAt: true,
          updatedAt: true,
          draft: { select: { status: true, updatedAt: true } },
        },
      });
      // Active jobs are never retention candidates, even if a clock skew made
      // an old draft look stale.
      if (!job || job.status === "QUEUED" || job.status === "RUNNING") return null;
      if (!isJobExpired(job, cutoffs)) return null;

      // The upload row has no FK to the job, so it would outlive the cascade.
      const uploads = await tx.ocrUpload.findMany({
        where: { consumedByJobId: jobId },
        select: { id: true, storageKey: true },
      });
      if (uploads.length > 0) {
        await tx.ocrUpload.deleteMany({ where: { id: { in: uploads.map((u) => u.id) } } });
      }
      // Cascades OcrPage and OcrDraft (only reached when the draft is not APPLIED).
      await tx.ocrJob.delete({ where: { id: jobId } });

      const files = new Set(uploads.map((u) => u.storageKey));
      if (job.sourceType === "UPLOAD" && job.storageKey) files.add(job.storageKey);
      return [...files];
    })
  );
}

async function sweepJobs(
  opts: SweepOcrRetentionOptions,
  cutoffs: RetentionCutoffs,
  result: SweepOcrRetentionResult
): Promise<void> {
  const candidates = await opts.db.ocrJob.findMany({
    where: {
      OR: [
        {
          status: { in: ["FAILED", "CANCELLED"] },
          OR: [
            { finishedAt: { lt: cutoffs.failedJob } },
            { finishedAt: null, updatedAt: { lt: cutoffs.failedJob } },
          ],
        },
        { draft: { is: { status: "DISCARDED", updatedAt: { lt: cutoffs.discardedDraft } } } },
        {
          status: { notIn: ["QUEUED", "RUNNING"] },
          draft: { is: { status: "DRAFT", updatedAt: { lt: cutoffs.staleDraft } } },
        },
      ],
    },
    select: { id: true },
  });

  for (const candidate of candidates) {
    const files = await deleteExpiredJob(opts, candidate.id, cutoffs);
    if (!files) continue;
    result.jobs++;
    for (const key of files) result.files += await deleteSourceFile(opts.storage, key);
  }
}

/** One retention pass over uploads and jobs (design §2.3). */
export async function sweepOcrRetention(
  opts: SweepOcrRetentionOptions
): Promise<SweepOcrRetentionResult> {
  const now = opts.now ?? new Date();
  const days = { ...OCR_RETENTION_DAYS, ...opts.retentionDays };
  const cutoffs: RetentionCutoffs = {
    upload: new Date(now.getTime() - (opts.uploadRetentionMs ?? OCR_UPLOAD_RETENTION_MS)),
    failedJob: daysAgo(now, days.failedJob),
    discardedDraft: daysAgo(now, days.discardedDraft),
    staleDraft: daysAgo(now, days.staleDraft),
  };
  const result: SweepOcrRetentionResult = {
    expiredUploads: 0,
    orphanUploads: 0,
    jobs: 0,
    files: 0,
  };
  await sweepUploads(opts, cutoffs, result);
  await sweepJobs(opts, cutoffs, result);
  return result;
}

/**
 * Hourly-throttled variant for the worker loop: returns null when the schedule
 * is not due yet, otherwise runs the sweep and stamps lastRunAt (also on
 * failure, so a broken sweep cannot retry on every idle tick).
 */
export async function runScheduledOcrRetention(
  deps: { db: PrismaClient; storage: OcrRetentionStorage; now?: Date },
  schedule: OcrRetentionSchedule
): Promise<SweepOcrRetentionResult | null> {
  const now = deps.now ?? new Date();
  const interval = schedule.intervalMs ?? OCR_RETENTION_INTERVAL_MS;
  if (schedule.lastRunAt && now.getTime() - schedule.lastRunAt.getTime() < interval) return null;
  schedule.lastRunAt = now;
  return sweepOcrRetention({ ...deps, now });
}
