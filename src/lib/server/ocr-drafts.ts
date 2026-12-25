// P31.5 — shared server helpers for the OCR draft review API.
// Authz (author mutates, admin reads only), revision/pageState validation,
// detail serialization and the CAS apply transaction live here so the four
// draft routes stay thin. Design: docs/research/p31-ocr-pipeline-design.md §5.5,
// §5.6 and §6.1.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isPamphletFormat } from "@/lib/constants";
import { countContentLines, lineDiff } from "@/lib/diff";
import {
  findUnbalancedMath,
  parseDraftPageState,
  parseOcrWarnings,
} from "@/lib/ocr/assemble";
import { OCR_MAX_MARKDOWN_BYTES } from "@/lib/ocr/constants";
import type {
  OcrDraftDetail,
  OcrDraftPageStateMap,
  OcrDraftStatus,
  OcrWarningCode,
} from "@/lib/ocr/types";
import { isSqliteBusyError, withBusyRetry } from "@/lib/ocr/worker/retry";
import { failRateLimit } from "@/lib/server/http";
import { extractPlainText } from "@/lib/server/pamphlet-engine";
import { checkRateLimit, RateLimitError } from "@/lib/server/rate-limit";
import { approvalFor } from "@/lib/server/versions";
import { notifyBookmarkersOfApprovedVersion } from "@/lib/server/version-notify";

// ---------- authorization (design §5.1) ----------

export interface OcrDraftOwner {
  job: { requestedById: string };
}

/** GET visibility: the requester, or an admin (read-only). */
export function canViewOcrDraft(
  user: { id: string; isAdmin: boolean },
  draft: OcrDraftOwner
): boolean {
  return user.isAdmin || draft.job.requestedById === user.id;
}

/** Mutations (PATCH/apply/discard): the requester only; admins never mutate. */
export function canMutateOcrDraft(user: { id: string }, draft: OcrDraftOwner): boolean {
  return draft.job.requestedById === user.id;
}

// ---------- readiness (design §5.5) ----------

/**
 * Review actions need produced pages: SUCCEEDED, or FAILED/CANCELLED when the
 * worker assembled a partial draft from the pages it did finish.
 */
export function isOcrDraftReady(
  jobStatus: string,
  draft: { markdown: string; partial: boolean }
): boolean {
  if (jobStatus === "SUCCEEDED") return true;
  if (jobStatus !== "FAILED" && jobStatus !== "CANCELLED") return false;
  return draft.partial || draft.markdown.length > 0;
}

// ---------- input validation (design §5.5) ----------

/**
 * Optimistic concurrency token. Must be a real integer: Prisma treats
 * `undefined` as "no condition", which would turn the CAS into an
 * unconditional write (a string "3" would be silently... not equal).
 */
export function parseExpectedRevision(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

export function parseMarkdownInput(value: unknown): { markdown: string } | { error: string } {
  if (typeof value !== "string") return { error: "متن پیش‌نویس باید رشته باشد" };
  if (Buffer.byteLength(value, "utf8") > OCR_MAX_MARKDOWN_BYTES) {
    return { error: "متن پیش‌نویس حداکثر ۱ مگابایت است" };
  }
  return { markdown: value };
}

function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((item) => typeof item === "string")) return null;
  return value;
}

/**
 * Validate a full pageState replacement: a JSON object keyed by page numbers
 * that exist on this job, each value an accept/reject decision set. Stored as
 * the exact JSON string the client sent (normalized to known fields).
 */
export function parsePageStateInput(
  value: unknown,
  existingPageNumbers: ReadonlySet<number>
): { pageState: string } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "pageState باید یک شیء کلید‌دار بر اساس شمارهٔ صفحه باشد" };
  }
  const out: OcrDraftPageStateMap = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const pageNumber = Number(key);
    if (!Number.isInteger(pageNumber) || !existingPageNumbers.has(pageNumber)) {
      return { error: `شمارهٔ صفحهٔ نامعتبر در pageState: ${key}` };
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `وضعیت صفحهٔ ${key} نامعتبر است` };
    }
    const entry = raw as Record<string, unknown>;
    const accepted = stringArray(entry.accepted);
    const rejected = stringArray(entry.rejected);
    if (!accepted || !rejected) {
      return { error: `accepted/rejected صفحهٔ ${key} باید آرایه‌ای از شناسه‌ها باشد` };
    }
    if (accepted.some((id) => rejected.includes(id))) {
      return { error: `یک بلوک نمی‌تواند هم پذیرفته و هم رد شود (صفحهٔ ${key})` };
    }
    const edited = entry.editedMarkdown;
    if (edited !== undefined && edited !== null && typeof edited !== "string") {
      return { error: `editedMarkdown صفحهٔ ${key} نامعتبر است` };
    }
    out[key] = {
      accepted,
      rejected,
      ...(typeof edited === "string" ? { editedMarkdown: edited } : {}),
    };
  }
  return { pageState: JSON.stringify(out) };
}

// ---------- detail serialization (design §5.5) ----------

export interface OcrDraftPageRow {
  pageNumber: number;
  confidence: number | null;
  warnings: string | null;
}

export interface OcrDraftDetailRow {
  id: string;
  jobId: string;
  pamphletId: string;
  status: string;
  partial: boolean;
  revision: number;
  markdown: string;
  pageState: string | null;
  baseVersionId: string | null;
  baseVersionNumber: number | null;
  sourceVersionId: string | null;
  lowConfidenceCount: number;
  warningCount: number;
  appliedVersionId: string | null;
  updatedAt: Date;
  job: { requestedById: string; status: string };
}

/** The documented detail shape plus the job status the review UI gates on. */
export interface OcrDraftDetailResponse extends OcrDraftDetail {
  jobStatus: string;
}

export function toOcrDraftDetail(
  draft: OcrDraftDetailRow,
  pages: OcrDraftPageRow[],
  sourceVersionNumber: number | null
): OcrDraftDetailResponse {
  const state = parseDraftPageState(draft.pageState);
  const ordered = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const seen = new Set<OcrWarningCode>();
  for (const page of ordered) {
    for (const warning of parseOcrWarnings(page.warnings)) seen.add(warning);
  }
  // Assembly-level warnings are not stored on any page row: derive them from
  // the draft itself so the review banner can show them.
  if (draft.partial) seen.add("PARTIAL_DRAFT");
  if (!findUnbalancedMath(draft.markdown).balanced) seen.add("UNBALANCED_MATH");
  return {
    id: draft.id,
    jobId: draft.jobId,
    pamphletId: draft.pamphletId,
    status: draft.status as OcrDraftStatus,
    partial: draft.partial,
    revision: draft.revision,
    markdown: draft.markdown,
    baseVersion: { id: draft.baseVersionId, versionNumber: draft.baseVersionNumber },
    sourceVersionNumber,
    lowConfidenceCount: draft.lowConfidenceCount,
    warningCount: draft.warningCount,
    warnings: [...seen],
    pages: ordered.map((page) => ({
      pageNumber: page.pageNumber,
      confidence: page.confidence,
      warnings: parseOcrWarnings(page.warnings),
      hasEdits: state[String(page.pageNumber)]?.editedMarkdown != null,
    })),
    appliedVersionId: draft.appliedVersionId,
    updatedAt: draft.updatedAt.toISOString(),
    jobStatus: draft.job.status,
  };
}

/**
 * Load one draft with its job status and page summaries, then serialize it.
 * Returns the requester id alongside so the route can decide visibility.
 */
export async function getOcrDraftDetailForReview(
  id: string
): Promise<{ requestedById: string; detail: OcrDraftDetailResponse } | null> {
  const draft = await db.ocrDraft.findUnique({
    where: { id },
    include: {
      job: {
        select: {
          requestedById: true,
          status: true,
          pages: {
            orderBy: { pageNumber: "asc" },
            select: { pageNumber: true, confidence: true, warnings: true },
          },
        },
      },
    },
  });
  if (!draft) return null;
  const source = draft.sourceVersionId
    ? await db.pamphletVersion.findUnique({
        where: { id: draft.sourceVersionId },
        select: { versionNumber: true },
      })
    : null;
  return {
    requestedById: draft.job.requestedById,
    detail: toOcrDraftDetail(draft, draft.job.pages, source?.versionNumber ?? null),
  };
}

// ---------- apply (design §6.1) ----------

export const OCR_APPLY_RATE_LIMIT = { limit: 10, windowSec: 3600 } as const;

/** Enforce the per-user apply limit; returns the 429 response when tripped. */
export async function checkOcrApplyRateLimit(userId: string): Promise<NextResponse | null> {
  try {
    await checkRateLimit(`ocr-apply:${userId}`, OCR_APPLY_RATE_LIMIT.limit, OCR_APPLY_RATE_LIMIT.windowSec);
    return null;
  } catch (e) {
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }
}

export type OcrDraftApplyCode =
  | "ALREADY_APPLIED"
  | "REVISION_CONFLICT"
  | "STALE_BASE"
  | "VERSION_CONFLICT"
  | "DB_BUSY";

/**
 * Thrown inside the apply transaction. The transaction rolls back (the draft
 * stays DRAFT), and the route turns the code into the documented 409/503 body.
 */
export class OcrDraftApplyError extends Error {
  constructor(
    public readonly code: OcrDraftApplyCode,
    public readonly status: number,
    public readonly extra: Record<string, unknown> = {}
  ) {
    super(`OCR draft apply failed: ${code}`);
    this.name = "OcrDraftApplyError";
  }
}

const APPLY_MESSAGES: Record<OcrDraftApplyCode, string> = {
  ALREADY_APPLIED: "این پیش‌نویس قبلاً اعمال شده است",
  REVISION_CONFLICT: "پیش‌نویس هم‌زمان تغییر کرده است؛ دوباره بارگذاری کنید",
  STALE_BASE: "جزوه از زمان ساخت پیش‌نویس تغییر کرده است",
  VERSION_CONFLICT: "نسخهٔ جدید هم‌زمان ثبت شد؛ دوباره تلاش کنید",
  DB_BUSY: "پایگاه داده مشغول است؛ کمی بعد دوباره تلاش کنید",
};

export function applyFailureResponse(error: OcrDraftApplyError): NextResponse {
  return NextResponse.json(
    { error: APPLY_MESSAGES[error.code], code: error.code, ...error.extra },
    {
      status: error.status,
      ...(error.code === "DB_BUSY" ? { headers: { "Retry-After": "5" } } : {}),
    }
  );
}

export function prismaErrorCode(e: unknown): string | null {
  if (e && typeof e === "object" && "code" in e) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}

/**
 * Map an apply failure to its API error:
 * - P2002 (unique pamphletId+versionNumber) → 409 VERSION_CONFLICT, never a success;
 * - P2034/SQLITE_BUSY after the bounded retry → 503 DB_BUSY.
 * Anything else is a real bug and is rethrown by the route.
 */
export function classifyApplyFailure(e: unknown): OcrDraftApplyError | null {
  if (e instanceof OcrDraftApplyError) return e;
  const code = prismaErrorCode(e);
  if (code === "P2002") return new OcrDraftApplyError("VERSION_CONFLICT", 409);
  if (code === "P2034" || isSqliteBusyError(e)) return new OcrDraftApplyError("DB_BUSY", 503);
  return null;
}

export interface ApplyOcrDraftInput {
  draftId: string;
  expectedRevision: number;
  changeSummary: string;
  userId: string;
}

/**
 * The only transition that moves OCR content into a pamphlet (design §6.1).
 *
 * One interactive transaction: the draft CAS is the first statement (it takes
 * SQLite's single writer lock, so no other version can appear between the base
 * re-read and the create), then the authoritative latest-version check, the
 * `base + 1` version, the contribution and the draft provenance.
 */
export async function applyOcrDraft(
  input: ApplyOcrDraftInput
): Promise<{ versionId: string; versionNumber: number }> {
  const applied = await withBusyRetry(
    () =>
      db.$transaction(async (tx) => {
        // (a) claim the draft: only one apply can win.
        const cas = await tx.ocrDraft.updateMany({
          where: { id: input.draftId, status: "DRAFT", revision: input.expectedRevision },
          data: {
            status: "APPLIED",
            revision: { increment: 1 },
            approvedById: input.userId,
            approvedAt: new Date(),
          },
        });
        if (cas.count === 0) {
          // Report the real state, not a guess: applied and edited differ.
          const current = await tx.ocrDraft.findUnique({
            where: { id: input.draftId },
            select: { status: true, revision: true, appliedVersionId: true },
          });
          throw new OcrDraftApplyError(
            current?.status === "APPLIED" ? "ALREADY_APPLIED" : "REVISION_CONFLICT",
            409,
            {
              currentRevision: current?.revision ?? null,
              ...(current?.appliedVersionId
                ? { appliedVersionId: current.appliedVersionId }
                : {}),
            }
          );
        }

        const draft = await tx.ocrDraft.findUniqueOrThrow({ where: { id: input.draftId } });

        // (b) authoritative base check INSIDE the write transaction.
        const latest = await tx.pamphletVersion.findFirst({
          where: { pamphletId: draft.pamphletId },
          orderBy: { versionNumber: "desc" },
          select: { id: true, versionNumber: true, content: true, format: true },
        });
        const baseNumber = draft.baseVersionNumber ?? 0;
        if ((latest?.versionNumber ?? 0) !== baseNumber) {
          throw new OcrDraftApplyError("STALE_BASE", 409, {
            latestVersionId: latest?.id ?? null,
            latestVersionNumber: latest?.versionNumber ?? 0,
          });
        }

        // (c) create base + 1 and (d) bookkeeping in the same transaction.
        const pamphletAuthor = await tx.pamphlet.findUniqueOrThrow({
          where: { id: draft.pamphletId },
          select: { authorId: true, title: true },
        });
        const version = await tx.pamphletVersion.create({
          data: {
            pamphletId: draft.pamphletId,
            versionNumber: baseNumber + 1,
            content: draft.markdown,
            // OCR drafts are Markdown + math, so the applied version records
            // that format explicitly (ADR-0023 §8: format is per version).
            format: "markdown",
            changeSummary: input.changeSummary || null,
            createdById: input.userId,
            // ADR-0018: only the content owner's apply is a publication; a
            // typist/admin apply stays a draft for the author to approve.
            ...(input.userId === pamphletAuthor.authorId ? approvalFor(input.userId) : {}),
          },
          select: { id: true, versionNumber: true },
        });
        await tx.pamphlet.update({
          where: { id: draft.pamphletId },
          data: { updatedAt: new Date() },
        });
        // Same score formula as POST /pamphlets/[id]/versions. The base version
        // may be another format (LaTeX/Typst/HTML): compare its extracted
        // plain text against the Markdown draft (ADR-0023 §8).
        const latestFormat = isPamphletFormat(latest?.format) ? latest.format : "markdown";
        const addedCount = latest
          ? latestFormat === "markdown"
            ? lineDiff(latest.content, draft.markdown).addedCount
            : lineDiff(
                extractPlainText(latestFormat, latest.content),
                extractPlainText("markdown", draft.markdown)
              ).addedCount
          : countContentLines(draft.markdown);
        await tx.contribution.upsert({
          where: { pamphletId_userId: { pamphletId: draft.pamphletId, userId: input.userId } },
          create: {
            pamphletId: draft.pamphletId,
            userId: input.userId,
            score: Math.max(addedCount, 10),
          },
          update: { score: { increment: addedCount } },
        });
        await tx.ocrDraft.update({
          where: { id: input.draftId },
          data: {
            appliedVersionId: version.id,
            appliedVersionNumber: version.versionNumber,
          },
        });

        return {
          versionId: version.id,
          versionNumber: version.versionNumber,
          pamphletId: draft.pamphletId,
          pamphletTitle: pamphletAuthor.title,
          approved: input.userId === pamphletAuthor.authorId,
        };
      }),
    // Only write conflicts are retried; the whole transaction rolled back.
    { retries: 2, baseMs: 50 }
  );

  // PL-13: only an apply by the content owner is a publication; bookmarkers
  // are notified after the transaction committed.
  if (applied.approved) {
    await notifyBookmarkersOfApprovedVersion({
      pamphletId: applied.pamphletId,
      pamphletTitle: applied.pamphletTitle,
      versionNumber: applied.versionNumber,
      actorId: input.userId,
    });
  }
  return { versionId: applied.versionId, versionNumber: applied.versionNumber };
}
