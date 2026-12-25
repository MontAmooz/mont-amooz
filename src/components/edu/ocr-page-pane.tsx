"use client";

// مُنت‌آموز — one OCR page under review (P31.6): page summary (confidence,
// warnings), immutable engine blocks with accept/reject decisions, and the
// formula alternatives when passes disagreed.
// Design: docs/research/p31-ocr-pipeline-design.md §7.3/§7.4.

import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { faNumber } from "@/lib/format";
import type { OcrBlock, OcrDraftPageState, OcrWarningCode } from "@/lib/ocr/types";
import { cn } from "@/lib/utils";
import { MarkdownViewer } from "./markdown-viewer";
import { ConfidenceChip, WarningList } from "./ocr-confidence";

/** GET /ocr/drafts/[id]/pages/[pageNumber] response (§5.5). */
export interface OcrPageDetail {
  pageNumber: number;
  confidence: number | null;
  warnings: OcrWarningCode[];
  state: OcrDraftPageState;
  blocks: OcrBlock[];
}

const BLOCK_TYPE_LABELS: Record<string, string> = {
  heading: "عنوان",
  paragraph: "متن",
  formula: "فرمول",
  list: "فهرست",
  table: "جدول",
  figure: "تصویر",
  unknown: "نامشخص",
};

/** Amber under 0.7, red under 0.5 (§7.4) — always paired with the chip text. */
function blockTone(confidence: number): string {
  if (confidence < 0.5) return "bg-danger/5";
  if (confidence < 0.7) return "bg-gold/10";
  return "";
}

function BlockRow({
  block,
  position,
  pageNumber,
  accepted,
  rejected,
  readOnly,
  onAccept,
  onReject,
}: {
  block: OcrBlock;
  position: number;
  pageNumber: number;
  accepted: boolean;
  rejected: boolean;
  readOnly?: boolean;
  onAccept: (blockId: string) => void;
  onReject: (blockId: string) => void;
}) {
  const label = `بلوک ${faNumber(position)} صفحهٔ ${faNumber(pageNumber)}`;
  return (
    <li className={cn("p-3", blockTone(block.confidence), rejected && "opacity-50")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="border border-border bg-muted px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground">
          {BLOCK_TYPE_LABELS[block.type] ?? block.type}
        </span>
        <ConfidenceChip confidence={block.confidence} />
        {block.source === "text-layer" && (
          <span className="text-[11px] font-bold text-muted-foreground">از لایهٔ متنی</span>
        )}
        <span className="ms-auto flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={accepted}
            aria-label={`پذیرش ${label}`}
            disabled={readOnly}
            onClick={() => onAccept(block.id)}
            className={cn(
              "h-9 border-2 px-2 font-bold",
              accepted
                ? "border-success bg-success/10 text-success"
                : "border-border text-muted-foreground hover:border-success hover:text-success"
            )}
          >
            <Check className="size-4" aria-hidden="true" /> پذیرش
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={rejected}
            aria-label={`رد ${label}`}
            disabled={readOnly}
            onClick={() => onReject(block.id)}
            className={cn(
              "h-9 border-2 px-2 font-bold",
              rejected
                ? "border-danger bg-danger/10 text-danger"
                : "border-border text-muted-foreground hover:border-danger hover:text-danger"
            )}
          >
            <X className="size-4" aria-hidden="true" /> رد
          </Button>
        </span>
      </div>

      <div className="mt-2 border-s-2 border-border ps-3">
        <MarkdownViewer content={block.markdown} />
      </div>

      {block.alternatives && block.alternatives.length > 0 && (
        <details className="mt-2 border border-border bg-muted p-2 text-xs">
          <summary className="cursor-pointer font-bold text-muted-foreground">
            گزینه‌های جایگزین ({block.alternatives.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {block.alternatives.map((alt, i) => (
              <li key={`${alt.engineId}-${i}`} className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-muted-foreground">{alt.engineId}</span>
                <ConfidenceChip confidence={alt.confidence} />
                <code dir="ltr" className="oeg-mono min-w-0 flex-1 overflow-x-auto whitespace-pre">
                  {alt.latex ?? alt.text ?? "—"}
                </code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

export function OcrPagePane({
  page,
  pageCount,
  position,
  readOnly,
  onPrev,
  onNext,
  onAccept,
  onReject,
}: {
  page: OcrPageDetail;
  pageCount: number;
  /** 1-based index of this page in the job's page list (numbers may be non-contiguous). */
  position: number;
  readOnly?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onAccept: (blockId: string) => void;
  onReject: (blockId: string) => void;
}) {
  const accepted = new Set(page.state.accepted);
  const rejected = new Set(page.state.rejected);

  return (
    <section
      className="mt-5 border-2 border-edge bg-card"
      aria-label={`صفحهٔ ${faNumber(page.pageNumber)} برای بازبینی`}
    >
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-border p-3">
        <h3 className="font-black">صفحهٔ {faNumber(page.pageNumber)}</h3>
        <span className="text-xs font-bold text-muted-foreground">
          ({faNumber(position)} از {faNumber(pageCount)})
        </span>
        <ConfidenceChip confidence={page.confidence} label="اعتماد" />
        <span className="oeg-mono text-xs text-muted-foreground">
          پذیرفته: {page.state.accepted.length} · ردشده: {page.state.rejected.length}
        </span>
        {page.state.editedMarkdown != null && (
          <span className="border border-edge bg-muted px-1.5 py-0.5 text-[11px] font-bold">
            ویرایش دستی
          </span>
        )}
        <span className="ms-auto flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrev}
            disabled={position <= 1}
            aria-label="صفحهٔ قبلی"
            className="h-9 border-2 font-bold"
          >
            <ChevronRight className="size-4" aria-hidden="true" /> قبلی
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onNext}
            disabled={position >= pageCount}
            aria-label="صفحهٔ بعدی"
            className="h-9 border-2 font-bold"
          >
            بعدی <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
        </span>
      </div>

      <div className="border-b-2 border-border p-3">
        <WarningList codes={page.warnings} />
        {page.warnings.length === 0 && (
          <p className="text-xs text-muted-foreground">هشدار صفحه‌ای ثبت نشده است.</p>
        )}
      </div>

      {page.blocks.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">بلوکی از این صفحه ثبت نشده است.</p>
      ) : (
        <ul className="divide-y divide-border">
          {page.blocks.map((block, i) => (
            <BlockRow
              key={block.id}
              block={block}
              position={i + 1}
              pageNumber={page.pageNumber}
              accepted={accepted.has(block.id)}
              rejected={rejected.has(block.id)}
              readOnly={readOnly}
              onAccept={onAccept}
              onReject={onReject}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
