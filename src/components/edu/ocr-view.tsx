"use client";

// مُنت‌آموز — OCR job list (#/ocr, P31.6): my extraction jobs with status,
// progress, pamphlet and date, plus a link into the review view. Polls while
// a job is QUEUED/RUNNING so the list stays fresh without a manual refresh.
// Design: docs/research/p31-ocr-pipeline-design.md §7.1/§7.2.

import { AlertTriangle, ArrowRight, FileScan, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { api, ApiError } from "@/lib/client";
import { faNumber, faRelative } from "@/lib/format";
import type { OcrJobSummary } from "@/lib/ocr/types";
import { cn } from "@/lib/utils";
import { EmptyBox, ErrorBox, PageSkeleton, Spinner } from "./bits";
import { OcrJobStatusBadge } from "./ocr-confidence";
import { navigate } from "./router";

/** GET /ocr/jobs item: the poll shape plus list-only fields (§5.1). */
interface OcrJobListItem extends OcrJobSummary {
  pamphletId: string;
  pamphletTitle: string | null;
  sourceType: string;
  draftStatus: string | null;
}

interface OcrJobListResponse {
  items: OcrJobListItem[];
  total: number;
  page: number;
  pageSize: number;
}

const PAGE_SIZE = 20;
const POLL_MS = 4000;

function isActive(status: string): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

export function OcrView() {
  const [data, setData] = useState<OcrJobListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorOffline, setErrorOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    api<OcrJobListResponse>(`/ocr/jobs?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "خطای نامشخص");
        setErrorStatus(e instanceof ApiError ? e.status : null);
        setErrorOffline(e instanceof ApiError ? e.offline : false);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, nonce]);

  // Poll only while something is in flight; terminal lists are static.
  const hasActive = data?.items.some((job) => isActive(job.status)) ?? false;
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(() => setNonce((n) => n + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [hasActive]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <a
        href="#/"
        className="inline-flex h-9 items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به کتابخانه
      </a>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black md:text-3xl">
            <FileScan className="size-7 text-primary" aria-hidden="true" />
            استخراج متن و فرمول (OCR)
          </h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            تبدیل پیوست‌های جزوه به متن و فرمول قابل بازبینی — تا وقتی خودتان تأیید نکنید،
            چیزی به جزوه اضافه نمی‌شود.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button
            variant="outline"
            onClick={() => {
              setLoading(true);
              setNonce((n) => n + 1);
            }}
            disabled={loading}
            className="h-11 border-2 border-edge font-bold md:h-10"
          >
            {loading ? <Spinner /> : <RefreshCw className="size-4" aria-hidden="true" />}
            به‌روزرسانی
          </Button>
          {/* Small live region: the list itself must not be announced wholesale. */}
          <span role="status" aria-live="polite" className="text-[11px] text-muted-foreground">
            {hasActive ? "در حال پیگیری تبدیل‌های در جریان…" : ""}
          </span>
        </div>
      </div>

      <div className="mt-8">
        {loading && !data ? (
          <PageSkeleton />
        ) : error ? (
          <ErrorBox
            message={error}
            onRetry={() => setNonce((n) => n + 1)}
            status={errorStatus}
            offline={errorOffline}
          />
        ) : data && data.items.length > 0 ? (
          <>
            <ul className="divide-y divide-border border-2 border-edge bg-card">
              {data.items.map((job) => (
                <li key={job.id} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <OcrJobStatusBadge status={job.status} />
                    <a
                      href={`#/pamphlet/${job.pamphletId}`}
                      className="min-w-0 truncate font-black transition-colors hover:text-primary"
                    >
                      {job.pamphletTitle ?? "جزوه"}
                    </a>
                    {job.draftStatus === "APPLIED" && (
                      <span className="border border-success bg-success/10 px-1.5 py-0.5 text-[11px] font-bold text-success">
                        در جزوه اعمال شد
                      </span>
                    )}
                    {job.draftStatus === "DISCARDED" && (
                      <span className="border border-border bg-muted px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                        کنارگذاشته شد
                      </span>
                    )}
                    <span className="ms-auto text-xs text-muted-foreground">
                      {faRelative(job.createdAt)}
                    </span>
                  </div>

                  {isActive(job.status) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Progress
                        value={job.progress}
                        aria-label="پیشرفت تبدیل"
                        className="h-2 max-w-64 rounded-none border border-edge bg-muted"
                      />
                      <span className="oeg-mono text-xs text-muted-foreground">
                        {faNumber(job.progress)}٪
                        {job.pagesTotal
                          ? ` (${faNumber(job.pagesDone)} از ${faNumber(job.pagesTotal)} صفحه)`
                          : ""}
                      </span>
                    </div>
                  )}

                  {job.error && (
                    <p className="mt-2 flex items-center gap-1 text-xs font-bold text-danger">
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                      {job.error.message || job.error.code}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`#/ocr/${job.id}`}
                      className={cn(
                        "inline-flex h-9 items-center gap-1 border-2 px-3 text-sm font-bold transition-colors",
                        isActive(job.status)
                          ? "border-gold text-[#8a6a24] max-lg:text-[#E8C97A] hover:bg-gold/10"
                          : "border-edge hover:bg-muted"
                      )}
                    >
                      {isActive(job.status) ? "پیگیری تبدیل" : "بازبینی پیش‌نویس"}
                    </a>
                    <a
                      href={`#/pamphlet/${job.pamphletId}`}
                      className="text-xs font-bold text-muted-foreground hover:text-primary"
                    >
                      مشاهدهٔ جزوه
                    </a>
                  </div>
                </li>
              ))}
            </ul>
            {totalPages > 1 && (
              <nav className="mt-4 flex items-center justify-center gap-3" aria-label="صفحه‌بندی">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  className="h-9 border-2 border-edge font-bold"
                >
                  قبلی
                </Button>
                <span className="text-sm font-bold text-muted-foreground">
                  صفحه {faNumber(page)} از {faNumber(totalPages)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => p + 1);
                  }}
                  className="h-9 border-2 border-edge font-bold"
                >
                  بعدی
                </Button>
              </nav>
            )}
          </>
        ) : (
          <EmptyBox
            title="هنوز تبدیلی ندارید"
            description="تبدیل متن و فرمول از پیوست‌های جزوه از همین‌جا پیگیری می‌شود. برای ساخت تبدیل، از صفحهٔ جزوه پیوست موردنظر را انتخاب کنید."
            action={
              <Button
                onClick={() => navigate("#/")}
                className="h-11 border-2 border-edge font-black md:h-10"
              >
                کتابخانهٔ جزوه‌ها
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
