// P31.2 — shared server helpers for the OCR job API.
// Authz, input validation, active-job conflict, rate-limit keys, list query
// parsing and source resolution live here so the five job routes stay thin.
// Design: docs/research/p31-ocr-pipeline-design.md §5.
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  OCR_ACTIVE_JOB_STATUSES,
  OCR_ATTACHMENT_CONTENT_TYPES,
  OCR_IMAGE_CONTENT_TYPES,
  OCR_JOB_STATUSES,
} from "@/lib/ocr/constants";
import type { OcrJobErrorCode, OcrJobStatus, OcrJobSummary } from "@/lib/ocr/types";
import { failRateLimit } from "@/lib/server/http";
import { checkRateLimit, RateLimitError } from "@/lib/server/rate-limit";

// ---------- rate limiting (design §5.2/§5.8) ----------

export const OCR_JOB_RATE_LIMIT = { limit: 10, windowSec: 3600 } as const;

export function ocrJobRateLimitKey(userId: string): string {
  return `ocr-job:${userId}`;
}

/** Enforce the per-user create limit; returns the 429 response when tripped. */
export async function checkOcrJobRateLimit(userId: string): Promise<NextResponse | null> {
  try {
    await checkRateLimit(
      ocrJobRateLimitKey(userId),
      OCR_JOB_RATE_LIMIT.limit,
      OCR_JOB_RATE_LIMIT.windowSec
    );
    return null;
  } catch (e) {
    if (e instanceof RateLimitError) return failRateLimit(e);
    throw e;
  }
}

// ---------- responses ----------

/** JSON error with a machine-readable code (JOB_ACTIVE, DRAFT_EDITED, …). */
export function failCode(
  message: string,
  status: number,
  code: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json({ error: message, code, ...extra }, { status });
}

// ---------- authorization (design §5.1) ----------

export interface OcrJobOwner {
  requestedById: string;
}

/** GET visibility: the requester, or an admin (read-only). */
export function canViewOcrJob(
  user: { id: string; isAdmin: boolean },
  job: OcrJobOwner
): boolean {
  return user.isAdmin || job.requestedById === user.id;
}

/** Mutations (cancel/retry/delete): the requester only; admins never mutate. */
export function canMutateOcrJob(user: { id: string }, job: OcrJobOwner): boolean {
  return job.requestedById === user.id;
}

// ---------- statuses ----------

export const OCR_ACTIVE_STATUS_LIST: string[] = [...OCR_ACTIVE_JOB_STATUSES];

export function isActiveOcrJobStatus(status: string): boolean {
  return (OCR_ACTIVE_JOB_STATUSES as readonly string[]).includes(status);
}

export function isOcrJobStatus(value: string): value is OcrJobStatus {
  return (OCR_JOB_STATUSES as readonly string[]).includes(value);
}

// ---------- create input (design §5.2 attachment, §5.7 upload) ----------

export type CreateOcrJobInput =
  | { sourceType: "ATTACHMENT"; attachmentId: string }
  | { sourceType: "UPLOAD"; uploadId: string; pamphletId: string };

/** Parse the create body; returns a Persian error message for invalid input. */
export function parseCreateOcrJobInput(
  body: Record<string, unknown>
): CreateOcrJobInput | { error: string } {
  const sourceType = body.sourceType;
  if (sourceType !== undefined && sourceType !== "ATTACHMENT" && sourceType !== "UPLOAD") {
    return { error: "نوع منبع نامعتبر است" };
  }
  const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
  if (sourceType === "UPLOAD" || uploadId) {
    const pamphletId = typeof body.pamphletId === "string" ? body.pamphletId.trim() : "";
    if (!uploadId) return { error: "uploadId الزامی است" };
    if (!pamphletId) return { error: "pamphletId الزامی است" };
    return { sourceType: "UPLOAD", uploadId, pamphletId };
  }
  const attachmentId = typeof body.attachmentId === "string" ? body.attachmentId.trim() : "";
  if (!attachmentId) return { error: "attachmentId الزامی است" };
  return { sourceType: "ATTACHMENT", attachmentId };
}

export function isOcrAttachmentContentType(contentType: string): boolean {
  return (OCR_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(contentType);
}

export function isOcrImageContentType(contentType: string): boolean {
  return (OCR_IMAGE_CONTENT_TYPES as readonly string[]).includes(contentType);
}

// ---------- active-job conflict (design §3.5, §5.2) ----------

/** Thrown inside a write transaction when a QUEUED/RUNNING job already exists. */
export class ActiveOcrJobError extends Error {
  constructor(public activeJobId: string) {
    super("یک تبدیل در جریان است");
    this.name = "ActiveOcrJobError";
  }
}

/** Thrown when an OcrUpload was consumed by another job first. */
export class OcrUploadConsumedError extends Error {
  constructor(public activeJobId: string) {
    super("این بارگذاری قبلاً مصرف شده است");
    this.name = "OcrUploadConsumedError";
  }
}

/**
 * One active job per attachment and per user. Runs inside the create
 * transaction so two concurrent submits cannot both pass (design §3.5).
 */
export async function assertNoActiveOcrJob(
  tx: Prisma.TransactionClient,
  where: { attachmentId?: string; requestedById?: string }
): Promise<void> {
  const or = [
    ...(where.attachmentId ? [{ attachmentId: where.attachmentId }] : []),
    ...(where.requestedById ? [{ requestedById: where.requestedById }] : []),
  ];
  if (or.length === 0) return;
  const active = await tx.ocrJob.findFirst({
    where: { status: { in: OCR_ACTIVE_STATUS_LIST }, OR: or },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (active) throw new ActiveOcrJobError(active.id);
}

// ---------- serializers ----------

export interface OcrJobRow {
  id: string;
  status: string;
  progress: number;
  pagesDone: number;
  pagesTotal: number | null;
  engineId: string;
  engineVersion: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  cancelRequestedAt: Date | null;
  draft?: { id: string } | null;
}

/** GET /ocr/jobs/[id] shape (design §5.3). */
export function toOcrJobSummary(job: OcrJobRow): OcrJobSummary {
  return {
    id: job.id,
    status: job.status as OcrJobStatus,
    progress: job.progress,
    pagesDone: job.pagesDone,
    pagesTotal: job.pagesTotal,
    engine: { id: job.engineId, version: job.engineVersion },
    error: job.errorCode
      ? { code: job.errorCode as OcrJobErrorCode, message: job.errorMessage ?? "" }
      : null,
    draftId: job.draft?.id ?? null,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    cancelRequested: job.cancelRequestedAt !== null,
  };
}

export interface OcrJobListItem extends OcrJobSummary {
  pamphletId: string;
  pamphletTitle: string | null;
  sourceType: string;
  draftStatus: string | null;
}

/** List item: the poll shape plus the fields the jobs list needs. */
export function toOcrJobListItem(
  job: OcrJobRow & {
    pamphletId: string;
    sourceType: string;
    pamphlet?: { title: string } | null;
    draft?: { id: string; status: string } | null;
  }
): OcrJobListItem {
  return {
    ...toOcrJobSummary(job),
    pamphletId: job.pamphletId,
    pamphletTitle: job.pamphlet?.title ?? null,
    sourceType: job.sourceType,
    draftStatus: job.draft?.status ?? null,
  };
}

// ---------- list query (design §5.1) ----------

export interface OcrJobListQuery {
  pamphletId?: string;
  status?: OcrJobStatus;
  page: number;
  pageSize: number;
}

export function parseOcrJobListQuery(url: URL): OcrJobListQuery | { error: string } {
  const status = url.searchParams.get("status")?.trim() || undefined;
  if (status !== undefined && !isOcrJobStatus(status)) return { error: "وضعیت نامعتبر است" };
  const pamphletId = url.searchParams.get("pamphletId")?.trim() || undefined;
  const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    50,
    Math.max(1, parseInt(url.searchParams.get("pageSize") ?? "20", 10) || 20)
  );
  return { pamphletId, status, page, pageSize };
}

// ---------- source resolution (design §5.1, §8) ----------

export interface OcrSourceRef {
  storageKey: string;
  /** storage.ts subdir; attachments use the default, uploads use ocr-inputs. */
  subdir?: string;
  contentType: string;
  fileName: string;
}

/**
 * Where the original source bytes live. Attachment sources are owned by the
 * attachment row; upload sources by the OcrUpload row bound to the storage key
 * (never by knowing the key).
 */
export async function resolveOcrSource(job: {
  storageKey: string | null;
  attachment?: { storageKey: string; contentType: string; fileName: string } | null;
}): Promise<OcrSourceRef | null> {
  if (job.attachment) {
    return {
      storageKey: job.attachment.storageKey,
      contentType: job.attachment.contentType,
      fileName: job.attachment.fileName,
    };
  }
  if (job.storageKey) {
    const upload = await db.ocrUpload.findUnique({
      where: { storageKey: job.storageKey },
      select: { contentType: true, fileName: true },
    });
    return {
      storageKey: job.storageKey,
      subdir: "ocr-inputs",
      contentType: upload?.contentType ?? "application/octet-stream",
      fileName: upload?.fileName ?? "source",
    };
  }
  return null;
}
