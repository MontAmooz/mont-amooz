// P31 — OCR → LaTeX draft pipeline: shared vocabularies and limits.
// Statuses are plain strings in the Prisma schema (SQLite has no enums); these
// `as const` arrays are the single source of truth for routes, worker and UI.
// Design: docs/research/p31-ocr-pipeline-design.md.

export const OCR_SOURCE_TYPES = ["ATTACHMENT", "UPLOAD"] as const;

export const OCR_JOB_STATUSES = [
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
] as const;

/** Statuses that count as "active" (one active job per attachment/user). */
export const OCR_ACTIVE_JOB_STATUSES = ["QUEUED", "RUNNING"] as const;

export const OCR_PAGE_STATUSES = ["PENDING", "DONE", "FAILED"] as const;

export const OCR_DRAFT_STATUSES = ["DRAFT", "APPLIED", "DISCARDED"] as const;

// "auto" is the schema default and means "resolve from OCR_ENGINE at runtime".
export const OCR_ENGINE_KINDS = ["auto", "fake", "http", "ensemble"] as const;

export const OCR_BLOCK_TYPES = [
  "heading",
  "paragraph",
  "formula",
  "list",
  "table",
  "figure",
  "unknown",
] as const;

/** Warning codes carried by OcrPage.warnings / the draft banner (§7.5). */
export const OCR_WARNING_CODES = [
  "LOW_CONFIDENCE_PAGE",
  "LOW_CONFIDENCE_BLOCK",
  "FORMULA_MISMATCH",
  "EMPTY_PAGE",
  "UNBALANCED_MATH",
  "EQUATIONS_NOT_EXTRACTED",
  "TEXT_LAYER_USED",
  "RENDER_FALLBACK",
  "PARTIAL_DRAFT",
] as const;

/** Job-level error codes stored in OcrJob.errorCode (§7.5 / §9.1). */
export const OCR_JOB_ERROR_CODES = [
  "ENGINE_UNAVAILABLE",
  "ENGINE_TIMEOUT",
  "INVALID_SOURCE",
  "PAGE_LIMIT_EXCEEDED",
  "STORAGE_ERROR",
  "WORKER_LOST",
] as const;

// ---------- limits (design §5.8) ----------

export const OCR_MAX_PAGES = 100;
export const OCR_MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const OCR_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const OCR_MAX_MARKDOWN_BYTES = 1024 * 1024;
export const OCR_MAX_SOURCE_PIXELS = 50_000_000;
export const OCR_PAGE_TIMEOUT_MS = 180_000;
export const OCR_JOB_TIMEOUT_MS = 30 * 60_000;
export const OCR_SHUTDOWN_GRACE_MS = 30_000;

// ---------- worker lease / retry (design §3) ----------

export const OCR_LEASE_MS = 90_000;
export const OCR_HEARTBEAT_MS = 20_000;
export const OCR_MAX_ATTEMPTS = 3;
export const OCR_RETRY_BASE_MS = 30_000;
export const OCR_RETRY_MAX_MS = 10 * 60_000;
/** Progress stays at 99 until the draft assembly commits. */
export const OCR_PROGRESS_CAP = 99;

// ---------- retention (design §2.3) ----------

export const OCR_UPLOAD_RETENTION_MS = 24 * 60 * 60_000;
export const OCR_RETENTION_DAYS = {
  discardedDraft: 30,
  failedJob: 30,
  staleDraft: 90,
  appliedBlocks: 90,
} as const;

// ---------- accepted source types ----------

/** Attachment MIME types accepted as an OCR source (mirrors ADR-0012). */
export const OCR_ATTACHMENT_CONTENT_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "text/markdown",
  "text/plain",
] as const;

/** Direct image uploads (P31.7). */
export const OCR_IMAGE_CONTENT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
