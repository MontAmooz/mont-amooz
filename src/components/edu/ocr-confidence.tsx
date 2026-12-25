"use client";

// مُنت‌آموز — OCR confidence & warning display pieces (P31.6).
// Text + color chips (never color alone, WCAG), the warning vocabulary of
// design §7.5, and the shared Persian labels for job/draft statuses.
// Design: docs/research/p31-ocr-pipeline-design.md §7.4/§7.5.

import { AlertTriangle } from "lucide-react";
import { faNumber } from "@/lib/format";
import type { OcrWarningCode } from "@/lib/ocr/types";
import { cn } from "@/lib/utils";

export type ConfidenceBand = "high" | "medium" | "low" | "unknown";

/** §7.4 thresholds: «مطمئن» ≥ 0.85, «نیازمند بازبینی» 0.6–0.85, «کم‌اعتماد» < 0.6. */
export function confidenceBand(confidence: number | null | undefined): ConfidenceBand {
  if (typeof confidence !== "number" || Number.isNaN(confidence)) return "unknown";
  if (confidence >= 0.85) return "high";
  if (confidence >= 0.6) return "medium";
  return "low";
}

export function confidencePercent(confidence: number | null | undefined): string {
  if (typeof confidence !== "number" || Number.isNaN(confidence)) return "—";
  return `${faNumber(Math.round(confidence * 100))}٪`;
}

const BAND_LABELS: Record<ConfidenceBand, string> = {
  high: "مطمئن",
  medium: "نیازمند بازبینی",
  low: "کم‌اعتماد",
  unknown: "نامشخص",
};

const BAND_STYLES: Record<ConfidenceBand, string> = {
  high: "border-success bg-success/10 text-success",
  medium: "border-gold bg-gold/15 text-[#8a6a24] max-lg:text-[#E8C97A]",
  low: "border-danger bg-danger/10 text-danger",
  unknown: "border-border bg-muted text-muted-foreground",
};

/** Solid dot used in the page strip (always paired with text elsewhere). */
export const CONFIDENCE_DOT_STYLES: Record<ConfidenceBand, string> = {
  high: "bg-success",
  medium: "bg-gold",
  low: "bg-danger",
  unknown: "bg-muted-foreground",
};

/** Text + percentage chip; `label` prefixes a context («صفحه»، «بلوک»…). */
export function ConfidenceChip({
  confidence,
  label,
  className,
}: {
  confidence: number | null | undefined;
  label?: string;
  className?: string;
}) {
  const band = confidenceBand(confidence);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] font-bold",
        BAND_STYLES[band],
        className
      )}
    >
      {label && <span>{label}:</span>}
      <span>{BAND_LABELS[band]}</span>
      <span className="oeg-mono">{confidencePercent(confidence)}</span>
    </span>
  );
}

export const OCR_WARNING_LABELS: Record<OcrWarningCode, string> = {
  LOW_CONFIDENCE_PAGE: "صفحهٔ کم‌اعتماد",
  LOW_CONFIDENCE_BLOCK: "بلوک کم‌اعتماد",
  FORMULA_MISMATCH: "اختلاف در فرمول",
  EMPTY_PAGE: "صفحهٔ خالی",
  UNBALANCED_MATH: "فرمول‌های ناقص",
  EQUATIONS_NOT_EXTRACTED: "فرمول‌ها استخراج نشدند",
  TEXT_LAYER_USED: "استفاده از لایهٔ متنی",
  RENDER_FALLBACK: "نمایش جایگزین",
  PARTIAL_DRAFT: "پیش‌نویس ناقص",
};

export function warningLabel(code: string): string {
  return OCR_WARNING_LABELS[code as OcrWarningCode] ?? code;
}

/** One warning code as a labelled badge (icon + text). */
export function WarningBadge({ code, className }: { code: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border border-gold bg-gold/10 px-1.5 py-0.5 text-[11px] font-bold text-[#8a6a24] max-lg:text-[#E8C97A]",
        className
      )}
    >
      <AlertTriangle className="size-3" aria-hidden="true" />
      {warningLabel(code)}
    </span>
  );
}

export function WarningList({ codes, className }: { codes: string[]; className?: string }) {
  if (codes.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="هشدارها">
      {codes.map((code) => (
        <li key={code}>
          <WarningBadge code={code} />
        </li>
      ))}
    </ul>
  );
}

// ---------- job / draft status display ----------

export const OCR_JOB_STATUS_LABELS: Record<string, string> = {
  QUEUED: "در صف",
  RUNNING: "در حال تبدیل",
  SUCCEEDED: "انجام شد",
  FAILED: "ناموفق",
  CANCELLED: "لغو شد",
};

export const OCR_JOB_STATUS_STYLES: Record<string, string> = {
  QUEUED: "border-border bg-muted text-muted-foreground",
  RUNNING: "border-gold bg-gold/15 text-[#8a6a24] max-lg:text-[#E8C97A]",
  SUCCEEDED: "border-success bg-success/10 text-success",
  FAILED: "border-danger bg-danger/10 text-danger",
  CANCELLED: "border-border bg-muted text-muted-foreground",
};

export function OcrJobStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center border-2 px-2 py-0.5 text-xs font-black",
        OCR_JOB_STATUS_STYLES[status] ?? "border-border bg-muted text-muted-foreground"
      )}
    >
      {OCR_JOB_STATUS_LABELS[status] ?? status}
    </span>
  );
}

export const OCR_DRAFT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  APPLIED: "اعمال‌شده",
  DISCARDED: "کنارگذاشته‌شده",
};
