// P31.3/P31.5 — worker run loop: one job per runOnce() call (design §3.3–§3.7).
// Dependency-injected (db, engine, storage) so integration tests drive it
// in-process against the throwaway SQLite DB. Pages are written incrementally;
// at a terminal status the draft is assembled in the same transaction as the
// job update (CAS on revision = 0, so reviewed edits are never overwritten).
import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  OCR_ACTIVE_JOB_STATUSES,
  OCR_HEARTBEAT_MS,
  OCR_JOB_TIMEOUT_MS,
  OCR_LEASE_MS,
  OCR_MAX_MARKDOWN_BYTES,
  OCR_MAX_PAGES,
  OCR_PAGE_TIMEOUT_MS,
  OCR_PROGRESS_CAP,
} from "../constants";
import {
  OcrEngineError,
  isOcrEngineError,
  type OcrEngine,
  type OcrPageInput,
} from "../engine";
import type { OcrJobErrorCode, OcrPageResult } from "../types";
import { assembleDraft } from "../assemble";
import { logger } from "../../server/logger";
import { claimNextOcrJob } from "./claim";
import { LeaseLostError, fencedJobUpdate, startLeaseHeartbeat } from "./lease";
import { OcrRetryBlockedError, retryBackoffMs, withBusyRetry } from "./retry";
import { sweepExpiredLeases } from "./sweeper";
import {
  runScheduledOcrRetention,
  type OcrRetentionSchedule,
} from "./retention";
import { loadPageInputs, type OcrWorkerStorage } from "./source";

const ACTIVE_STATUSES: string[] = [...OCR_ACTIVE_JOB_STATUSES];

export interface RunOnceDeps {
  db: PrismaClient;
  engine: OcrEngine;
  storage: OcrWorkerStorage;
  workerId?: string;
  /** Graceful shutdown: checked at every page boundary. */
  signal?: AbortSignal;
  /** Frozen clock for tests; defaults to the real time. */
  now?: () => Date;
  leaseMs?: number;
  heartbeatMs?: number;
  pageTimeoutMs?: number;
  jobTimeoutMs?: number;
  /**
   * Retention scheduling (design §2.3). The worker loop keeps ONE schedule
   * object across runOnce() calls; the sweep then runs on idle ticks at most
   * once per interval. Omit it for one-shot runs (retention stays off).
   */
  retention?: OcrRetentionSchedule;
}

export type RunOnceResult =
  | { kind: "IDLE"; swept: number }
  | { kind: "SUCCEEDED"; jobId: string }
  | { kind: "FAILED"; jobId: string; errorCode: string }
  | { kind: "CANCELLED"; jobId: string }
  | { kind: "RELEASED"; jobId: string }
  | { kind: "RETRIED"; jobId: string; nextAttemptAt: Date }
  | { kind: "LEASE_LOST"; jobId: string };

type ClaimedJobRow = Prisma.OcrJobGetPayload<{ include: { attachment: true } }>;

interface JobContext {
  db: PrismaClient;
  engine: OcrEngine;
  storage: OcrWorkerStorage;
  job: ClaimedJobRow;
  leaseToken: string;
  abort: AbortSignal;
  now: () => Date;
  pageTimeoutMs: number;
  jobTimeoutMs: number;
}

function defaultWorkerId(): string {
  return `ocr-worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

/** 0..99 while pages run; the terminal assembly write sets 100 on success. */
function progressFor(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(OCR_PROGRESS_CAP, Math.floor((done / total) * 100));
}

function asEngineError(e: unknown): OcrEngineError {
  if (isOcrEngineError(e)) return e;
  return new OcrEngineError(
    "ENGINE_UNAVAILABLE",
    e instanceof Error ? e.message : "خطای موتور تبدیل"
  );
}

/**
 * Claim one job and process it. When nothing is claimable the idle tick also
 * runs the expired-lease sweeper (design §3.4).
 */
export async function runOnce(deps: RunOnceDeps): Promise<RunOnceResult> {
  const now = deps.now ?? (() => new Date());
  const workerId = deps.workerId ?? defaultWorkerId();

  // Shutdown means stop claiming; a job already in flight is released by the
  // page-boundary checks below.
  if (deps.signal?.aborted) return { kind: "IDLE", swept: 0 };

  const claimed = await claimNextOcrJob({
    db: deps.db,
    workerId,
    engine: deps.engine,
    now: now(),
    leaseMs: deps.leaseMs,
  });
  if (!claimed) {
    const at = now();
    const swept = await sweepExpiredLeases({ db: deps.db, now: at });
    if (deps.retention) {
      try {
        const result = await runScheduledOcrRetention(
          { db: deps.db, storage: deps.storage, now: at },
          deps.retention
        );
        if (result) logger.info("ocr.worker.retention", { ...result });
      } catch (e) {
        // Cleanup must never stop the worker from polling for jobs.
        logger.warn("ocr.worker.retention_failed", { error: e });
      }
    }
    return { kind: "IDLE", swept: swept.requeued + swept.failed };
  }

  const job = await withBusyRetry(() =>
    deps.db.ocrJob.findUniqueOrThrow({
      where: { id: claimed.jobId },
      include: { attachment: true },
    })
  );

  const abort = new AbortController();
  const onExternalAbort = () => abort.abort();
  if (deps.signal?.aborted) abort.abort();
  else deps.signal?.addEventListener("abort", onExternalAbort, { once: true });

  // One warning per contiguous failure period: a flapping SQLite busy must be
  // visible without flooding the log every heartbeat.
  let heartbeatFailureLogged = false;
  const stopHeartbeat = startLeaseHeartbeat({
    db: deps.db,
    jobId: claimed.jobId,
    leaseToken: claimed.leaseToken,
    leaseMs: deps.leaseMs ?? OCR_LEASE_MS,
    heartbeatMs: deps.heartbeatMs ?? OCR_HEARTBEAT_MS,
    onLost: () => abort.abort(),
    onError: (e) => {
      if (heartbeatFailureLogged) return;
      heartbeatFailureLogged = true;
      logger.warn("ocr.worker.heartbeat_failed", { jobId: claimed.jobId, error: e });
    },
    onBeat: () => {
      heartbeatFailureLogged = false;
    },
  });

  try {
    return await processJob({
      db: deps.db,
      engine: deps.engine,
      storage: deps.storage,
      job,
      leaseToken: claimed.leaseToken,
      abort: abort.signal,
      now,
      pageTimeoutMs: deps.pageTimeoutMs ?? OCR_PAGE_TIMEOUT_MS,
      jobTimeoutMs: deps.jobTimeoutMs ?? OCR_JOB_TIMEOUT_MS,
    });
  } catch (e) {
    // Any fenced write that matched 0 rows lands here.
    if (e instanceof LeaseLostError) return { kind: "LEASE_LOST", jobId: claimed.jobId };
    throw e;
  } finally {
    stopHeartbeat();
    deps.signal?.removeEventListener("abort", onExternalAbort);
  }
}

async function processJob(ctx: JobContext): Promise<RunOnceResult> {
  const jobId = ctx.job.id;

  let pages: OcrPageInput[];
  try {
    pages = await loadPageInputs({ db: ctx.db, storage: ctx.storage, job: ctx.job });
  } catch (e) {
    const err = asEngineError(e);
    return failJob(ctx, err.code, err.message);
  }

  if (pages.length > OCR_MAX_PAGES) {
    return failJob(ctx, "PAGE_LIMIT_EXCEEDED", `حداکثر ${OCR_MAX_PAGES} صفحه پشتیبانی می‌شود`);
  }
  if (pages.length === 0) {
    // pagesTotal is always set before any division; 0 is a bad source, not a crash.
    await writePagesTotal(ctx, 0, 0);
    return failJob(ctx, "INVALID_SOURCE", "منبع تبدیل هیچ صفحه‌ای ندارد");
  }

  const donePageNumbers = new Set(
    (
      await ctx.db.ocrPage.findMany({
        where: { jobId, status: "DONE" },
        select: { pageNumber: true },
      })
    ).map((p) => p.pageNumber)
  );
  // pagesDone survives retries; reconcile it with the actual DONE rows.
  let done = Math.max(ctx.job.pagesDone, donePageNumbers.size);
  await writePagesTotal(ctx, pages.length, done);

  const startedAt = ctx.job.startedAt?.getTime() ?? ctx.now().getTime();

  for (const page of pages) {
    if (ctx.abort.aborted) return releaseJob(ctx);
    if (await isCancelRequested(ctx)) return cancelJob(ctx);
    if (donePageNumbers.has(page.pageNumber)) continue;
    if (ctx.now().getTime() - startedAt > ctx.jobTimeoutMs) {
      return handlePageError(ctx, new OcrEngineError("ENGINE_TIMEOUT", "مهلت کلی تبدیل تمام شد"));
    }

    let result: OcrPageResult;
    try {
      result = await recognizePageWithTimeout(ctx, page);
    } catch (e) {
      if (ctx.abort.aborted) return releaseJob(ctx);
      return handlePageError(ctx, e);
    }

    await writePage(ctx, page, result, done + 1, pages.length);
    done += 1;
    donePageNumbers.add(page.pageNumber);

    if (ctx.abort.aborted) return releaseJob(ctx);
  }

  return succeedJob(ctx);
}

async function recognizePageWithTimeout(
  ctx: JobContext,
  page: OcrPageInput
): Promise<OcrPageResult> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (ctx.abort.aborted) controller.abort();
  else ctx.abort.addEventListener("abort", onAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;

  // A real race, not just the AbortSignal: an engine that ignores the signal
  // must not hold the worker past the page timeout. Shutdown still relies on
  // the signal (a completed page is committed before the boundary check).
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new OcrEngineError("ENGINE_TIMEOUT", "مهلت پردازش صفحه تمام شد"));
    }, ctx.pageTimeoutMs);
  });

  try {
    const call = ctx.engine.recognizePage({ ...page, signal: controller.signal });
    call.catch(() => {
      // The race below owns the outcome; a late rejection is not unhandled.
    });
    const result = await Promise.race([call, deadline]);
    return validatePageResult(page, result);
  } finally {
    clearTimeout(timer);
    ctx.abort.removeEventListener("abort", onAbort);
  }
}

/** Engine output is untrusted: it must describe this page and respect the cap. */
function validatePageResult(page: OcrPageInput, result: OcrPageResult): OcrPageResult {
  if (result.pageNumber !== page.pageNumber) {
    throw new OcrEngineError(
      "ENGINE_UNAVAILABLE",
      `نتیجهٔ موتور مربوط به صفحهٔ ${result.pageNumber} است، نه ${page.pageNumber}`,
      false
    );
  }
  if (Buffer.byteLength(result.markdown, "utf8") > OCR_MAX_MARKDOWN_BYTES) {
    throw new OcrEngineError("ENGINE_UNAVAILABLE", "خروجی موتور از حد مجاز بزرگ‌تر است", false);
  }
  return result;
}

async function handlePageError(ctx: JobContext, e: unknown): Promise<RunOnceResult> {
  const err = asEngineError(e);
  const canRetry = err.retryable && ctx.job.attempts < ctx.job.maxAttempts;
  return canRetry ? retryJob(ctx, err) : failJob(ctx, err.code, err.message);
}

async function isCancelRequested(ctx: JobContext): Promise<boolean> {
  const row = await ctx.db.ocrJob.findUnique({
    where: { id: ctx.job.id },
    select: { cancelRequestedAt: true },
  });
  return row?.cancelRequestedAt != null;
}

// ---------- fenced writes ----------

/** Terminal/finish write; the fence lives in the WHERE clause. */
async function finish(
  ctx: JobContext,
  data: Prisma.OcrJobUpdateManyMutationInput
): Promise<boolean> {
  return withBusyRetry(async () => {
    const res = await ctx.db.ocrJob.updateMany({
      where: { id: ctx.job.id, status: "RUNNING", leaseToken: ctx.leaseToken },
      data,
    });
    return res.count === 1;
  });
}

/** OcrPage columns the assembler needs; blocks stay immutable in the DB. */
const ASSEMBLY_PAGE_SELECT = {
  pageNumber: true,
  markdown: true,
  blocks: true,
  confidence: true,
  warnings: true,
} as const;

/**
 * Terminal write (design §3.5/§6.1): the fenced job update and the draft
 * assembly commit in ONE transaction. The draft write is a compare-and-set on
 * `(status DRAFT, revision 0)`, so a draft the human edited or applied is
 * never overwritten by the worker; the job still finishes normally.
 */
async function finishWithAssembly(
  ctx: JobContext,
  data: Prisma.OcrJobUpdateManyMutationInput
): Promise<boolean> {
  return withBusyRetry(async () => {
    // Reads happen before the write transaction (pages are this worker's own,
    // immutable rows) to keep the single SQLite writer lock short.
    const [jobRow, pages] = await Promise.all([
      ctx.db.ocrJob.findUnique({ where: { id: ctx.job.id }, select: { pagesTotal: true } }),
      ctx.db.ocrPage.findMany({
        where: { jobId: ctx.job.id, status: "DONE" },
        orderBy: { pageNumber: "asc" },
        select: ASSEMBLY_PAGE_SELECT,
      }),
    ]);
    const assembled =
      pages.length > 0
        ? assembleDraft({ pages, pagesTotal: jobRow?.pagesTotal ?? null })
        : null;

    return ctx.db.$transaction(async (tx) => {
      const fenced = await tx.ocrJob.updateMany({
        where: { id: ctx.job.id, status: "RUNNING", leaseToken: ctx.leaseToken },
        data,
      });
      if (fenced.count !== 1) return false;
      if (assembled) {
        await tx.ocrDraft.updateMany({
          where: { jobId: ctx.job.id, status: "DRAFT", revision: 0 },
          data: {
            markdown: assembled.markdown,
            pageState: assembled.pageState,
            partial: assembled.partial,
            lowConfidenceCount: assembled.lowConfidenceCount,
            warningCount: assembled.warningCount,
          },
        });
      }
      return true;
    });
  });
}

async function writePagesTotal(ctx: JobContext, total: number, done: number): Promise<void> {
  await withBusyRetry(() =>
    ctx.db.$transaction((tx) =>
      fencedJobUpdate(tx, {
        jobId: ctx.job.id,
        leaseToken: ctx.leaseToken,
        data: { pagesTotal: total, progress: progressFor(done, total) },
      })
    )
  );
}

/** Page row + progress counters commit together, behind the fence. */
async function writePage(
  ctx: JobContext,
  page: OcrPageInput,
  result: OcrPageResult,
  doneAfter: number,
  total: number
): Promise<void> {
  const fields = {
    status: "DONE",
    width: result.width,
    height: result.height,
    dpi: result.dpi,
    text: result.text,
    markdown: result.markdown,
    blocks: JSON.stringify(result.blocks),
    confidence: result.confidence,
    warnings: JSON.stringify(result.warnings),
    engineMeta: JSON.stringify(result.engine),
  };
  await withBusyRetry(() =>
    ctx.db.$transaction(async (tx) => {
      // First statement takes the write lock and proves the lease is still ours.
      await fencedJobUpdate(tx, {
        jobId: ctx.job.id,
        leaseToken: ctx.leaseToken,
        data: { pagesDone: { increment: 1 }, progress: progressFor(doneAfter, total) },
      });
      await tx.ocrPage.upsert({
        where: { jobId_pageNumber: { jobId: ctx.job.id, pageNumber: page.pageNumber } },
        create: { jobId: ctx.job.id, pageNumber: page.pageNumber, ...fields },
        update: fields,
      });
    })
  );
}

// ---------- terminal outcomes ----------

async function succeedJob(ctx: JobContext): Promise<RunOnceResult> {
  const ok = await finishWithAssembly(ctx, {
    status: "SUCCEEDED",
    // 100 is only written together with the assembly commit (§3.6).
    progress: 100,
    finishedAt: ctx.now(),
    workerId: null,
    leaseToken: null,
    leaseExpiresAt: null,
  });
  return ok ? { kind: "SUCCEEDED", jobId: ctx.job.id } : { kind: "LEASE_LOST", jobId: ctx.job.id };
}

async function failJob(
  ctx: JobContext,
  code: OcrJobErrorCode,
  message: string
): Promise<RunOnceResult> {
  // A terminal failure still keeps the work done so far: the draft is
  // assembled as a partial draft from the DONE pages (design §3.3).
  const ok = await finishWithAssembly(ctx, {
    status: "FAILED",
    errorCode: code,
    errorMessage: truncate(message, 500),
    finishedAt: ctx.now(),
    workerId: null,
    leaseToken: null,
    leaseExpiresAt: null,
  });
  return ok
    ? { kind: "FAILED", jobId: ctx.job.id, errorCode: code }
    : { kind: "LEASE_LOST", jobId: ctx.job.id };
}

async function cancelJob(ctx: JobContext): Promise<RunOnceResult> {
  const ok = await finishWithAssembly(ctx, {
    status: "CANCELLED",
    finishedAt: ctx.now(),
    workerId: null,
    leaseToken: null,
    leaseExpiresAt: null,
  });
  return ok ? { kind: "CANCELLED", jobId: ctx.job.id } : { kind: "LEASE_LOST", jobId: ctx.job.id };
}

/** Graceful shutdown (§3.7): hand the job back, or cancel if asked to. */
async function releaseJob(ctx: JobContext): Promise<RunOnceResult> {
  const cancelled = await isCancelRequested(ctx);
  const ok = await finish(
    ctx,
    cancelled
      ? {
          status: "CANCELLED",
          finishedAt: ctx.now(),
          workerId: null,
          leaseToken: null,
          leaseExpiresAt: null,
        }
      : {
          status: "QUEUED",
          nextAttemptAt: ctx.now(),
          workerId: null,
          leaseToken: null,
          leaseExpiresAt: null,
        }
  );
  if (!ok) return { kind: "LEASE_LOST", jobId: ctx.job.id };
  return cancelled
    ? { kind: "CANCELLED", jobId: ctx.job.id }
    : { kind: "RELEASED", jobId: ctx.job.id };
}

/**
 * Requeue after a retryable engine failure. The tentative requeue is the first
 * statement (write lock), then the active-job and draft guards are re-checked
 * inside the same transaction; a guard failure rolls the requeue back.
 */
async function retryJob(ctx: JobContext, err: OcrEngineError): Promise<RunOnceResult> {
  const nextAttemptAt = new Date(ctx.now().getTime() + retryBackoffMs(ctx.job.attempts));
  try {
    await withBusyRetry(() =>
      ctx.db.$transaction(async (tx) => {
        const cas = await tx.ocrJob.updateMany({
          where: { id: ctx.job.id, status: "RUNNING", leaseToken: ctx.leaseToken },
          data: {
            status: "QUEUED",
            nextAttemptAt,
            workerId: null,
            leaseToken: null,
            leaseExpiresAt: null,
            // pages DONE stay; counters are rebuilt when the source reopens
            pagesTotal: null,
            progress: 0,
            errorCode: err.code,
            errorMessage: truncate(err.message, 500),
          },
        });
        if (cas.count === 0) {
          const current = await tx.ocrJob.findUnique({
            where: { id: ctx.job.id },
            select: { status: true, leaseToken: true },
          });
          throw new LeaseLostError(ctx.job.id, current);
        }

        const or = [
          ...(ctx.job.attachmentId ? [{ attachmentId: ctx.job.attachmentId }] : []),
          { requestedById: ctx.job.requestedById },
        ];
        const other = await tx.ocrJob.findFirst({
          where: { id: { not: ctx.job.id }, status: { in: ACTIVE_STATUSES }, OR: or },
          select: { id: true },
        });
        if (other) throw new OcrRetryBlockedError("JOB_ACTIVE", other.id);

        const draft = await tx.ocrDraft.findUnique({
          where: { jobId: ctx.job.id },
          select: { status: true, revision: true },
        });
        if (draft?.status === "APPLIED") throw new OcrRetryBlockedError("DRAFT_APPLIED", null);
        if ((draft?.revision ?? 0) > 0) throw new OcrRetryBlockedError("DRAFT_EDITED", null);
      })
    );
    return { kind: "RETRIED", jobId: ctx.job.id, nextAttemptAt };
  } catch (e) {
    if (e instanceof LeaseLostError) return { kind: "LEASE_LOST", jobId: ctx.job.id };
    if (e instanceof OcrRetryBlockedError) {
      // The requeue rolled back. Fail this attempt so the job cannot run twice;
      // the block reason is kept in the message for support.
      const ok = await finish(ctx, {
        status: "FAILED",
        errorCode: "WORKER_LOST",
        errorMessage: truncate(`تکرار تبدیل ممکن نیست (${e.code})`, 500),
        finishedAt: ctx.now(),
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
      });
      return ok
        ? { kind: "FAILED", jobId: ctx.job.id, errorCode: "WORKER_LOST" }
        : { kind: "LEASE_LOST", jobId: ctx.job.id };
    }
    throw e;
  }
}
