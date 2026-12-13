// P31 — OCR → LaTeX draft pipeline: shared types (server, worker, UI).
// The Prisma models are the storage truth (prisma/schema.prisma); these types
// are the serialized shapes exchanged between the API, the worker and the
// review UI. Design: docs/research/p31-ocr-pipeline-design.md.

import type {
  OCR_BLOCK_TYPES,
  OCR_DRAFT_STATUSES,
  OCR_JOB_ERROR_CODES,
  OCR_JOB_STATUSES,
  OCR_PAGE_STATUSES,
  OCR_SOURCE_TYPES,
  OCR_WARNING_CODES,
} from "./constants";

export type OcrSourceType = (typeof OCR_SOURCE_TYPES)[number];
export type OcrJobStatus = (typeof OCR_JOB_STATUSES)[number];
export type OcrPageStatus = (typeof OCR_PAGE_STATUSES)[number];
export type OcrDraftStatus = (typeof OCR_DRAFT_STATUSES)[number];
export type OcrBlockType = (typeof OCR_BLOCK_TYPES)[number];
export type OcrWarningCode = (typeof OCR_WARNING_CODES)[number];
export type OcrJobErrorCode = (typeof OCR_JOB_ERROR_CODES)[number];

// ---------- engine output (stored immutable in OcrPage) ----------

export interface OcrAlternative {
  engineId: string;
  latex?: string;
  text?: string;
  confidence: number;
}

export interface OcrBlock {
  /** Stable within a page, e.g. "p3-b07". */
  id: string;
  type: OcrBlockType;
  /** Normalized 0..1, origin top-left. */
  bbox?: { x: number; y: number; w: number; h: number };
  /** Plain text, inline math already wrapped in $…$. */
  text?: string;
  /** Raw LaTeX for type=formula (no delimiters). */
  latex?: string;
  /** The block's own Markdown fragment. */
  markdown: string;
  /** 0..1. */
  confidence: number;
  source?: "ocr" | "text-layer" | "ensemble";
  /** Populated when passes disagree. */
  alternatives?: OcrAlternative[];
}

export interface OcrEngineMeta {
  id: string;
  version: string;
  passes: string[];
  ms?: number;
}

export interface OcrPageResult {
  pageNumber: number;
  width: number;
  height: number;
  dpi: number;
  text: string;
  /** Full-page Markdown+KaTeX in reading order. */
  markdown: string;
  blocks: OcrBlock[];
  /** 0..1 page aggregate. */
  confidence: number;
  warnings: OcrWarningCode[];
  engine: OcrEngineMeta;
}

// ---------- draft review state (JSON in OcrDraft.pageState) ----------

export interface OcrDraftPageState {
  accepted: string[];
  rejected: string[];
  /** Manual page edit; wins over block decisions when set. */
  editedMarkdown?: string | null;
}

/** Keyed by 1-based page number as a string. */
export type OcrDraftPageStateMap = Record<string, OcrDraftPageState>;

// ---------- API-facing summaries ----------

export interface OcrJobError {
  code: OcrJobErrorCode;
  message: string;
}

/** GET /ocr/jobs/[id] poll shape (§5.3). */
export interface OcrJobSummary {
  id: string;
  status: OcrJobStatus;
  /** 0..100; 100 only after the draft assembly commits. */
  progress: number;
  pagesDone: number;
  pagesTotal: number | null;
  engine: { id: string; version: string | null };
  error: OcrJobError | null;
  /** The draft is 1:1 with the job once created. */
  draftId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  cancelRequested: boolean;
}

/** Per-page summary in the draft review payload. */
export interface OcrDraftPageSummary {
  pageNumber: number;
  confidence: number | null;
  warnings: OcrWarningCode[];
  hasEdits: boolean;
}

/** GET /ocr/drafts/[id] shape (§5.5). */
export interface OcrDraftDetail {
  id: string;
  jobId: string;
  pamphletId: string;
  status: OcrDraftStatus;
  partial: boolean;
  revision: number;
  markdown: string;
  baseVersion: { id: string | null; versionNumber: number | null };
  sourceVersionNumber: number | null;
  lowConfidenceCount: number;
  warningCount: number;
  warnings: OcrWarningCode[];
  pages: OcrDraftPageSummary[];
  appliedVersionId: string | null;
  updatedAt: string;
}

/** POST /ocr/uploads response (P31.7). */
export interface OcrUploadSummary {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
}
