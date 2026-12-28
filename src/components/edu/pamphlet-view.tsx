"use client";

// مُنت‌آموز — pamphlet detail view: header, actions (fork/edit/propose-merge),
// GitHub-style tabs: محتوا / پیوست‌ها / تاریخچه / مشارکت‌کنندگان / بازخوردها / درخواست‌های ادغام.

import { GitMerge, Pencil, Star, ThumbsDown, ThumbsUp, ArrowRight, Eye, FileScan, Flag, GitFork, History, Paperclip, Download, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { api, ApiError } from "@/lib/client";
import { DIFFICULTY_STYLES, METHOD_STYLES, PAMPHLET_UNKNOWN_BADGE, UNKNOWN_FIELD_STYLE } from "@/lib/constants";
import { faFileSize, faNumber, faRating, faRelative, toFaDigits } from "@/lib/format";
import { OCR_ATTACHMENT_CONTENT_TYPES } from "@/lib/ocr/constants";
import type {
  MergeRequestItem,
  PamphletDetail,
  ReviewItem,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyBox, ErrorBox, InitialsAvatar, MRStatusBadge, Spinner } from "./bits";
import { navigate } from "./router";
import { RatingStars } from "./rating-stars";
import { PamphletSaveControls } from "./library-views";
import { ReadingContent } from "./reading-progress";
import { PamphletFeedbackCard } from "./pamphlet-feedback";
import { MarkdownViewer } from "./markdown-viewer";
import { PamphletContent } from "./pamphlet-content";
import {
  cacheLabel,
  clearPdfDownloads,
  exportDownloadId,
  generatedDownloadLabel,
  pdfDownloadLabel,
  readOfflineCopy,
  readPdfDownloads,
  readReadingCache,
  recordPdfDownload,
  removeOfflineCopy,
  removePdfDownload,
  saveOfflineCopy,
  writeReadingCache,
  type CachedReading,
  type DownloadedPdf,
} from "@/lib/reader-cache";

// PL-09: explicit interactive offline copy (separate from the automatic
// fallback cache). Device-local by design; the server never stores it.
function OfflineCopyBox({
  pamphletId,
  versionId,
  versionNumber,
  title,
  content,
}: {
  pamphletId: string;
  versionId: string;
  versionNumber: number;
  title: string;
  content: string;
}) {
  const [copy, setCopy] = useState<CachedReading | null>(() =>
    typeof window === "undefined" ? null : readOfflineCopy(pamphletId, window.localStorage)
  );

  function save() {
    saveOfflineCopy(pamphletId, { versionId, versionNumber, title, content }, window.localStorage);
    setCopy(readOfflineCopy(pamphletId, window.localStorage));
  }
  function remove() {
    removeOfflineCopy(pamphletId, window.localStorage);
    setCopy(null);
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-2 border-border bg-muted p-3 text-xs">
      <span className="font-black text-muted-foreground">مطالعهٔ آفلاین (نسخهٔ تعاملی):</span>
      {copy ? (
        <>
          <span className="border border-gold bg-gold/10 px-2 py-0.5 font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">
            {cacheLabel(copy)}
          </span>
          <button type="button" onClick={remove} className="font-bold text-danger underline decoration-2 underline-offset-4">
            حذف ذخیرهٔ آفلاین
          </button>
        </>
      ) : (
        <>
          <span className="text-muted-foreground">این نسخه روی این دستگاه ذخیره نشده است.</span>
          <button type="button" onClick={save} className="font-bold text-primary underline decoration-2 underline-offset-4">
            ذخیره برای آفلاین
          </button>
        </>
      )}
    </div>
  );
}
import { useFetch } from "./hooks";
import { PamphletQA } from "./pamphlet-qa";
import { RelatedPamphlets } from "./related-pamphlets";
import { ReportDialog } from "./report-dialog";
import { useEduStore } from "./store";

/* ---------------- reviews ---------------- */

function ReviewForm({
  pamphletId,
  initial,
  onDone,
}: {
  pamphletId: string;
  initial?: ReviewItem | null;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (rating < 1) {
      toast({
        title: "امتیاز یادتان رفته",
        description: "با ستاره‌ها به جزوه امتیاز بدهید (۱ تا ۵).",
        variant: "destructive",
      });
      return;
    }
    if (comment.trim().length < 3) {
      toast({
        title: "متن بازخورد خیلی کوتاه است",
        description: "چند خط دربارهٔ نقاط قوت و ضعف جزوه بنویسید.",
        variant: "destructive",
      });
      return;
    }
    setBusy(true);
    try {
      await api(`/pamphlets/${pamphletId}/reviews`, {
        method: "POST",
        json: { rating, comment: comment.trim() },
      });
      toast({
        title: "بازخورد شما ثبت شد؛ ممنون!",
        description: "نظر شما به بهتر شدن جزوه‌ها کمک می‌کند.",
      });
      onDone();
    } catch (err) {
      toast({
        title: "ثبت بازخورد ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="border-2 border-edge bg-card p-4 md:p-5"
      aria-label={initial ? "ویرایش بازخورد شما" : "ثبت بازخورد جدید"}
    >
      <h3 className="font-black">{initial ? "بازخورد شما (قابل ویرایش)" : "ثبت بازخورد شما"}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        امتیاز و نظرتان دربارهٔ این جزوه را بنویسید؛ برای مؤلف و سایر معلم‌ها ارزشمند است.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <RatingStars value={rating} onChange={setRating} size="lg" />
        <span className="oeg-mono text-sm font-bold text-muted-foreground">
          {rating > 0 ? `${toFaDigits(rating)} از ۵` : "بدون امتیاز"}
        </span>
      </div>
      <Textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="مثلاً: توضیح مفهومی فصل ۲ عالی بود، اما تمرین‌های کم داشت…"
        className="mt-4 min-h-24 border-2 bg-card leading-7"
      />
      <Button type="submit" disabled={busy} className="mt-3 h-11 border-2 border-edge font-black md:h-10">
        {busy && <Spinner />}
        {initial ? "به‌روزرسانی بازخورد" : "ثبت بازخورد"}
      </Button>
    </form>
  );
}

function ReviewRow({
  review,
  onVote,
  isMine,
}: {
  review: ReviewItem;
  onVote: (review: ReviewItem, value: 1 | -1) => void;
  isMine: boolean;
}) {
  return (
    <article className="p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <InitialsAvatar name={review.user.fullName} className="size-9 border-2 border-edge text-xs" />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">
            {review.user.fullName}
            {isMine && <span className="ms-2 text-xs font-bold text-primary">(شما)</span>}
          </p>
          <p className="text-xs text-muted-foreground">{faRelative(review.createdAt)}</p>
        </div>
        <span className="ms-auto flex items-center gap-1.5">
          <RatingStars value={review.rating} />
          <span className="oeg-mono text-xs font-bold text-muted-foreground">{faRating(review.rating)}</span>
        </span>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{review.comment}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onVote(review, 1)}
          aria-pressed={review.myVote === 1}
          aria-label="این بازخورد مفید بود"
          className={cn(
            "h-9 border-2 font-bold",
            review.myVote === 1
              ? "border-success bg-success/10 text-success"
              : "border-border text-muted-foreground hover:border-success hover:text-success"
          )}
        >
          <ThumbsUp className={cn("size-4", review.myVote === 1 && "fill-success")} aria-hidden="true" />
          <span className="oeg-mono">{faNumber(review.helpful)}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onVote(review, -1)}
          aria-pressed={review.myVote === -1}
          aria-label="این بازخورد مفید نبود"
          className={cn(
            "h-9 border-2 font-bold",
            review.myVote === -1
              ? "border-danger bg-danger/10 text-danger"
              : "border-border text-muted-foreground hover:border-danger hover:text-danger"
          )}
        >
          <ThumbsDown className={cn("size-4", review.myVote === -1 && "fill-danger")} aria-hidden="true" />
          <span className="oeg-mono">{faNumber(review.unhelpful)}</span>
        </Button>
        <span className="text-xs text-muted-foreground">آیا این بازخورد مفید بود؟</span>
      </div>
    </article>
  );
}

/* ---------------- main view ---------------- */

/** Attachment types the OCR pipeline accepts (mirrors the API's 415 gate). */
const OCR_ATTACHMENT_TYPES = new Set<string>(OCR_ATTACHMENT_CONTENT_TYPES);

export function PamphletView({ id }: { id: string }) {
  const { toast } = useToast();
  const { user, openAuth } = useEduStore();

  const [tab, setTab] = useState("content");
  // ADR-0012 — the PDF-first default tab applies only until the user picks one
  const [tabTouched, setTabTouched] = useState(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
  const [ocrAttachmentId, setOcrAttachmentId] = useState<string | null>(null);
  const [forking, setForking] = useState(false);
  const [mrOpen, setMrOpen] = useState(false);
  const [mrTitle, setMrTitle] = useState("");
  const [mrDesc, setMrDesc] = useState("");
  const [mrBusy, setMrBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "html" | null>(null);

  const detail = useFetch<PamphletDetail>(
    () => api<PamphletDetail>(`/pamphlets/${id}`),
    [id, user?.id] // refetch after login so isMine/myReview update
  );
  const reviews = useFetch<{ items: ReviewItem[] }>(
    () => api<{ items: ReviewItem[] }>(`/pamphlets/${id}/reviews`),
    [id, user?.id]
  );
  const mrs = useFetch<{ items: MergeRequestItem[] }>(
    () => api<{ items: MergeRequestItem[] }>(`/merge-requests?targetId=${id}`),
    [id],
    { enabled: tab === "mrs" } // lazy — fetched when the tab is first opened
  );

  const p = detail.data;

  // PL-14: lazy read (SSR-safe) + refresh on every successful load. The cache
  // is an offline fallback only; the live request always wins.
  const [cached] = useState<CachedReading | null>(() =>
    typeof window === "undefined" ? null : readReadingCache(id, window.localStorage)
  );
  const [offlineCopy] = useState<CachedReading | null>(() =>
    typeof window === "undefined" ? null : readOfflineCopy(id, window.localStorage)
  );
  // PL-09: PDF download records are device-side only (§7.8 option a).
  const [pdfDownloads, setPdfDownloads] = useState<Record<string, DownloadedPdf>>(() =>
    typeof window === "undefined" ? {} : readPdfDownloads(id, window.localStorage)
  );
  function markPdfDownloaded(attachmentId: string, fileName: string, versionNumber: number | null) {
    recordPdfDownload(id, { attachmentId, fileName, versionNumber }, window.localStorage);
    setPdfDownloads(readPdfDownloads(id, window.localStorage));
  }
  // P93.10: device-side download records can be removed one by one or all at once.
  function removeDownloadRecord(recordId: string) {
    removePdfDownload(id, recordId, window.localStorage);
    setPdfDownloads(readPdfDownloads(id, window.localStorage));
  }
  function clearDownloadRecords() {
    clearPdfDownloads(id, window.localStorage);
    setPdfDownloads({});
  }

  // P93.5 (ADR-0023): PDF/HTML generated on demand from the pamphlet content.
  // Errors (503 tool missing, 429 rate limit, 404 access) surface in a toast.
  async function downloadExport(target: "pdf" | "html") {
    if (!p || exporting) return;
    setExporting(target);
    try {
      const res = await fetch(`/api/v1/pamphlets/${id}/export?target=${target}`, {
        credentials: "same-origin",
      });
      if (!res.ok) {
        let message = "ساخت فایل خروجی ناموفق بود";
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {
          /* non-JSON error body */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const fileName = `${p.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "جزوه"}.${target}`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      markPdfDownloaded(
        exportDownloadId(target),
        fileName,
        sortedVersions[0]?.versionNumber ?? null
      );
    } catch (err) {
      toast({
        title: "دانلود خروجی ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  }
  const exportFormat = p?.format ?? "markdown";
  const canExportPdf =
    exportFormat === "markdown" || exportFormat === "html" || exportFormat === "latex" || exportFormat === "typst";
  const canExportHtml = exportFormat === "markdown" || exportFormat === "html";
  const exportFormatLabel =
    exportFormat === "latex" ? "LaTeX" : exportFormat === "typst" ? "Typst" : "";
  const htmlDisabledReason = !canExportHtml
    ? exportFormatLabel
      ? `خروجی HTML برای جزوهٔ ${exportFormatLabel} فعال نیست؛ از خروجی PDF استفاده کنید`
      : "ساخت خروجی این قالب هنوز فعال نیست"
    : "";

  useEffect(() => {
    if (!p) return;
    // Only Markdown interactive reading is cached offline; generated export
    // downloads are tracked separately by device-side records (P93.10).
    if ((p.format ?? "markdown") !== "markdown") return;
    const latest = p.versions[0];
    writeReadingCache(
      p.id,
      {
        versionId: latest?.id ?? "",
        versionNumber: latest?.versionNumber ?? 0,
        title: p.title,
        content: p.content,
      },
      window.localStorage
    );
  }, [p]);

  // keep the MR dialog title/desc fresh-ish — clear drafts whenever the
  // pamphlet id changes; adjust state during render on prop change
  // (react.dev/learn/you-might-not-need-an-effect)
  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setMrTitle("");
    setMrDesc("");
  }

  async function deleteAttachment(attachmentId: string) {
    setDeletingAttachmentId(attachmentId);
    try {
      await api(`/attachments/${attachmentId}`, { method: "DELETE" });
      toast({
        title: "پیوست حذف شد",
        description: "فایل پیوست از این جزوه برداشته شد.",
      });
      setTab("content");
      setTabTouched(false);
      detail.retry();
    } catch (err) {
      toast({
        title: "حذف پیوست ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setDeletingAttachmentId(null);
    }
  }

  async function startOcr(attachmentId: string) {
    setOcrAttachmentId(attachmentId);
    try {
      const job = await api<{ id: string }>("/ocr/jobs", {
        method: "POST",
        json: { attachmentId },
      });
      navigate(`#/ocr/${job.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // One active job per user/attachment: the list shows the running one.
        toast({
          title: "یک تبدیل دیگر در جریان است",
          description: "از فهرست تبدیل‌ها همان تبدیل را پیگیری کنید.",
        });
        navigate("#/ocr");
        return;
      }
      toast({
        title: "شروع تبدیل OCR ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setOcrAttachmentId(null);
    }
  }

  async function handleFork() {
    if (!user) {
      openAuth("برای فورک کردن جزوه باید وارد حساب کاربری شوید.");
      return;
    }
    setForking(true);
    try {
      const { id: newId } = await api<{ id: string }>(`/pamphlets/${id}/fork`, {
        method: "POST",
      });
      toast({
        title: "فورک شد!",
        description: "حالا جزوه را بهبود ببخشید — تغییرات شما به‌عنوان نسخهٔ جدید ذخیره می‌شود.",
      });
      navigate(`#/edit/${newId}`);
    } catch (err) {
      toast({
        title: "فورک ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setForking(false);
    }
  }

  async function submitMergeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!p?.forkedFromId) return;
    if (mrTitle.trim().length < 5) {
      toast({
        title: "عنوان درخواست خیلی کوتاه است",
        description: "در ۵ کلمه بگویید چه چیزی را بهبود داده‌اید.",
        variant: "destructive",
      });
      return;
    }
    setMrBusy(true);
    try {
      const { id: mrId } = await api<{ id: string }>("/merge-requests", {
        method: "POST",
        json: {
          sourceId: p.id,
          targetId: p.forkedFromId,
          title: mrTitle.trim(),
          description: mrDesc.trim() || undefined,
        },
      });
      toast({
        title: "درخواست ادغام ثبت شد",
        description: "نویسندهٔ جزوهٔ اصلی تغییرات شما را بررسی خواهد کرد.",
      });
      setMrOpen(false);
      navigate(`#/request/${mrId}`);
    } catch (err) {
      toast({
        title: "ثبت درخواست ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setMrBusy(false);
    }
  }

  async function vote(review: ReviewItem, value: 1 | -1) {
    if (!user) {
      openAuth("برای مشارکت در بازخوردها وارد حساب کاربری شوید.");
      return;
    }
    try {
      const result = await api<{ helpful: number; unhelpful: number; myVote: number }>(
        `/reviews/${review.id}/vote`,
        { method: "POST", json: { value: review.myVote === value ? 0 : value } }
      );
      reviews.setData((prev) =>
        prev
          ? {
              items: prev.items.map((r) =>
                r.id === review.id ? { ...r, ...result } : r
              ),
            }
          : prev
      );
    } catch (err) {
      toast({
        title: "ثبت رأی ناموفق بود",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    }
  }

  /* ----- loading / error ----- */
  if (detail.loading && !detail.data) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10" aria-busy="true" aria-label="در حال بارگذاری جزوه">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-6 h-10 w-3/4" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-7 w-24" />
        </div>
        <div className="mt-6 flex gap-2">
          <Skeleton className="h-11 w-48" />
          <Skeleton className="h-11 w-40" />
        </div>
        <Skeleton className="mt-8 h-96 w-full" />
      </div>
    );
  }

  if (detail.error || !p) {
    // The cache must never outlive access: only a network/5xx failure may show
    // it, never a 401/403/404 (a hidden pamphlet stays hidden).
    const offlineFailure =
      detail.errorStatus === null || detail.errorStatus === 0 || detail.errorStatus >= 500;
    const fallback = offlineCopy ?? cached;
    if (fallback && offlineFailure) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-10">
          <div role="status" className="border-2 border-gold bg-gold/10 p-3 text-sm font-medium leading-6 text-[#7a5c1e] max-lg:text-[#E8C97A]">
            {cacheLabel(fallback)} — اتصال برقرار نیست؛ ممکن است این ذخیره‌شده جدیدترین نسخه نباشد.
          </div>
          <h1 className="mt-5 text-2xl font-black md:text-3xl">{fallback.title}</h1>
          <div className="mt-4 border-2 border-edge bg-card p-4 md:p-8">
            <MarkdownViewer content={fallback.content} />
          </div>
          <Button onClick={detail.retry} className="mt-5 h-11 border-2 border-edge font-black">
            تلاش دوباره
          </Button>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorBox
          message={detail.error ?? "جزوه پیدا نشد."}
          onRetry={detail.retry}
          status={detail.errorStatus}
          offline={detail.errorOffline}
        />
      </div>
    );
  }

  const myUserId = user?.id;
  const sortedVersions = [...p.versions].sort((a, b) => b.versionNumber - a.versionNumber);

  // ADR-0012 — a short pamphlet with a PDF attachment is a PDF-first pamphlet:
  // land on پیوست‌ها instead of محتوا (until the user picks a tab themselves).
  const pdfFirst =
    p.content.length < 200 &&
    p.attachments.some((a) => a.contentType === "application/pdf");
  if (pdfFirst && !tabTouched && tab !== "attachments") {
    setTab("attachments");
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* back + fork lineage */}
      <a
        href="#/"
        className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به کتابخانه
      </a>

      {p.forkedFromId && (
        <div className="mt-4 border-2 border-gold bg-gold/10 p-3 text-sm font-medium text-[#7a5c1e] max-lg:text-[#E8C97A]">
          این جزوه فورکی از{" "}
          <a
            href={`#/pamphlet/${p.forkedFromId}`}
            className="font-black underline decoration-gold decoration-2 underline-offset-4 hover:text-primary"
          >
            «{p.forkedFromTitle ?? "جزوهٔ اصلی"}»
          </a>{" "}
          است — یعنی بر پایهٔ کار یک معلم دیگر بهبود یافته است.
        </div>
      )}

      {/* header */}
      <h1 className="mt-4 text-3xl font-black leading-snug md:text-4xl">{p.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        نوشتهٔ{" "}
        <a
          href={`#/user/${p.author.id}`}
          className="font-black text-primary hover:underline"
        >
          {p.author.fullName}
        </a>
        {p.author.title ? ` — ${p.author.title}` : ""}
      </p>

      {/* meta badges */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 border border-gold bg-gold/10 px-2 py-0.5 text-xs font-black text-[#8a6a24] max-lg:text-[#E8C97A]">
          <History className="size-3.5" aria-hidden="true" />
          نسخهٔ {faNumber(sortedVersions[0]?.versionNumber ?? 1)}
        </span>
        <Badge variant="outline" className="border-2 border-edge px-2 font-bold">{p.stage} · پایهٔ {p.grade}</Badge>
        {p.subject ? (
          <Badge variant="outline" className="border-2 border-edge px-2 font-bold">{p.subject}</Badge>
        ) : (
          <span
            className={cn(
              "border-2 border-dashed px-2 py-0.5 text-xs font-black",
              UNKNOWN_FIELD_STYLE
            )}
          >
            درس: {PAMPHLET_UNKNOWN_BADGE}
          </span>
        )}
        {p.chapter && (
          <Badge variant="outline" className="border-2 border-edge px-2 font-bold">فصل: {p.chapter}</Badge>
        )}
        <span
          className={cn(
            "border px-2 py-0.5 text-xs font-bold",
            p.teachingMethod
              ? (METHOD_STYLES[p.teachingMethod] ?? "border-border bg-muted text-muted-foreground")
              : UNKNOWN_FIELD_STYLE
          )}
        >
          {p.teachingMethod ?? PAMPHLET_UNKNOWN_BADGE}
        </span>
        <span
          className={cn(
            "border px-2 py-0.5 text-xs font-bold",
            p.difficulty
              ? (DIFFICULTY_STYLES[p.difficulty] ?? "border-border bg-muted text-muted-foreground")
              : UNKNOWN_FIELD_STYLE
          )}
        >
          {p.difficulty ?? PAMPHLET_UNKNOWN_BADGE}
        </span>
        {user && !p.isMine && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setReportOpen(true)}
            className="h-7 gap-1 px-2 text-xs font-bold text-muted-foreground hover:text-danger"
          >
            <Flag className="size-3.5" aria-hidden="true" /> گزارش
          </Button>
        )}
      </div>

      {user && !p.isMine && (
        <ReportDialog targetType="pamphlet" targetId={p.id} open={reportOpen} onOpenChange={setReportOpen} />
      )}

      {/* stats */}
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <RatingStars value={p.ratingAvg} />
          <b className="text-foreground">{faRating(p.ratingAvg)}</b>
          <span className="text-xs">({faNumber(p.ratingCount)} بازخورد)</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Eye className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="oeg-mono">{faNumber(p.viewCount)}</span> بازدید
        </span>
        <span className="flex items-center gap-1.5">
          <GitFork className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="oeg-mono">{faNumber(p.forkCount)}</span> فورک
        </span>
        <span className="flex items-center gap-1.5">
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="oeg-mono">{faNumber(p.versionCount)}</span> نسخه
        </span>
        {p.openMergeRequestCount > 0 && (
          <span className="flex items-center gap-1.5 border-2 border-gold bg-gold/15 px-2 py-0.5 text-xs font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">
            <GitMerge className="size-4" aria-hidden="true" />
            {faNumber(p.openMergeRequestCount)} درخواست ادغام باز
          </span>
        )}
      </div>

      {/* actions */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <PamphletSaveControls pamphletId={p.id} />
        <Button
          variant="outline"
          onClick={() => void downloadExport("pdf")}
          disabled={exporting !== null || !canExportPdf}
          aria-busy={exporting === "pdf"}
          title={
            !canExportPdf
              ? "ساخت خروجی این قالب هنوز فعال نیست"
              : "دانلود نسخهٔ PDF از محتوای این جزوه"
          }
          className="h-11 border-2 border-edge font-black hover:bg-muted md:h-10"
        >
          {exporting === "pdf" ? <Spinner /> : <Download className="size-4" aria-hidden="true" />}
          {exporting === "pdf" ? "در حال ساخت PDF…" : "دانلود PDF"}
        </Button>
        <Button
          variant="outline"
          onClick={() => void downloadExport("html")}
          disabled={exporting !== null || !canExportHtml}
          aria-busy={exporting === "html"}
          title={htmlDisabledReason || "دانلود نسخهٔ HTML از محتوای این جزوه"}
          aria-label={!canExportHtml ? `دانلود HTML — ${htmlDisabledReason}` : undefined}
          className="h-11 border-2 border-edge font-black hover:bg-muted md:h-10"
        >
          {exporting === "html" ? <Spinner /> : <Download className="size-4" aria-hidden="true" />}
          {exporting === "html" ? "در حال ساخت HTML…" : "دانلود HTML"}
        </Button>
        <Button
          onClick={() => void handleFork()}
          disabled={forking}
          className="h-11 border-2 border-edge px-5 font-black md:h-10"
        >
          {forking ? <Spinner /> : <GitFork className="size-4" aria-hidden="true" />}
          فورک (کپی و بهبود)
        </Button>

        {p.isMine && (
          <>
            <Button
              variant="outline"
              onClick={() => navigate(`#/edit/${id}`)}
              className="h-11 border-2 border-edge font-black hover:bg-muted md:h-10"
            >
              <Pencil className="size-4" aria-hidden="true" /> ویرایش و نسخهٔ جدید
            </Button>
            {p.forkedFromId && (
              <Button
                variant="outline"
                onClick={() => setMrOpen(true)}
                className="h-11 border-2 border-gold font-black text-[#8a6a24] max-lg:text-[#E8C97A] hover:bg-gold/10 md:h-10"
              >
                <GitMerge className="size-4" aria-hidden="true" /> پیشنهاد ادغام با نسخهٔ اصلی
              </Button>
            )}
          </>
        )}

        {!user && (
          <button
            type="button"
            onClick={() => openAuth("برای فورک، بازخورد و ثبت امتیاز وارد حساب کاربری شوید.")}
            className="h-11 px-3 text-sm font-bold text-primary underline decoration-2 underline-offset-4 md:h-10"
          >
            برای فورک و بازخورد وارد شوید
          </button>
        )}
      </div>

      {(pdfDownloads[exportDownloadId("pdf")] || pdfDownloads[exportDownloadId("html")]) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
          {(["pdf", "html"] as const).map((t) => {
            const recordId = exportDownloadId(t);
            const rec = pdfDownloads[recordId];
            return rec ? (
              <span
                key={t}
                className="inline-flex items-center gap-1 border border-gold bg-gold/10 px-2 py-0.5 font-bold text-[#8a6a24] max-lg:text-[#E8C97A]"
              >
                {generatedDownloadLabel(rec, sortedVersions[0]?.versionNumber ?? null)}
                <button
                  type="button"
                  onClick={() => removeDownloadRecord(recordId)}
                  aria-label={`حذف رکورد دانلود ${t === "pdf" ? "PDF" : "HTML"}`}
                  title="حذف این رکورد دانلود از این دستگاه"
                  className="rounded p-0.5 text-[#8a6a24] hover:bg-gold/20 max-lg:text-[#E8C97A]"
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                </button>
              </span>
            ) : null;
          })}
          <button
            type="button"
            onClick={clearDownloadRecords}
            className="text-[11px] font-bold text-muted-foreground underline decoration-1 underline-offset-2 hover:text-danger"
          >
            حذف همهٔ رکوردهای دانلود این دستگاه
          </button>
        </div>
      )}

      {sortedVersions[0] && sortedVersions[0].approvedAt === null && (
        <div className="mt-6 border-2 border-danger bg-danger/5 p-3 text-sm font-medium leading-6 text-danger">
          پیش‌نویس: نسخهٔ {faNumber(sortedVersions[0].versionNumber)} هنوز تأیید نشده است و فقط شما (و مدیر) آن را
          می‌بینید؛ بقیهٔ کاربران آخرین نسخهٔ تأییدشده را می‌خوانند.
        </div>
      )}

      {/* tabs */}
      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTabTouched(true);
          setTab(v);
        }}
        className="mt-8"
      >
        <TabsList className="h-auto w-full justify-start gap-0 rounded-none border-b-2 border-border bg-transparent p-0 sm:w-fit">
          <TabsTrigger
            value="content"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            محتوا
          </TabsTrigger>
          {p.attachments.length > 0 && (
            <TabsTrigger
              value="attachments"
              className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
            >
              پیوست‌ها
              <span className="oeg-mono ms-1 bg-muted px-1.5 text-xs">
                {faNumber(p.attachments.length)}
              </span>
            </TabsTrigger>
          )}
          <TabsTrigger
            value="history"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            تاریخچه
            <span className="oeg-mono ms-1 bg-muted px-1.5 text-xs">
              {faNumber(p.versions.length)}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="contributors"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            مشارکت‌کنندگان
            <span className="oeg-mono ms-1 bg-muted px-1.5 text-xs">
              {faNumber(p.contributors.length)}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="reviews"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            بازخوردها
          </TabsTrigger>
          <TabsTrigger
            value="qa"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            پرسش و پاسخ
            {p.commentCount > 0 && (
              <span className="oeg-mono ms-1 bg-muted px-1.5 text-xs">
                {faNumber(p.commentCount)}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="mrs"
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            درخواست‌های ادغام
            <span className="oeg-mono ms-1 bg-muted px-1.5 text-xs">
              {faNumber(p.openMergeRequestCount)}
            </span>
          </TabsTrigger>
        </TabsList>

        {/* محتوا */}
        <TabsContent value="content" className="mt-4">
          {pdfFirst && (
            <div className="mb-4 border-2 border-gold bg-gold/10 p-3 text-sm font-medium text-[#7a5c1e] max-lg:text-[#E8C97A]">
              این جزوه به‌صورت PDF ارائه شده است — از تب «پیوست‌ها» ببینید یا دانلود کنید.
            </div>
          )}
          <div className="border-2 border-edge bg-card p-4 md:p-8">
            {(p.format ?? "markdown") === "markdown" ? (
              <ReadingContent
                pamphletId={p.id}
                versionId={sortedVersions[0]?.id ?? ""}
                versionNumber={sortedVersions[0]?.versionNumber ?? 0}
                content={p.content}
              />
            ) : (
              <PamphletContent
                content={p.content}
                format={p.format}
                renderedHtml={p.renderedHtml}
                pamphletId={p.id}
              />
            )}
          </div>
          {(p.format ?? "markdown") === "markdown" && (
            <OfflineCopyBox
              pamphletId={p.id}
              versionId={sortedVersions[0]?.id ?? ""}
              versionNumber={sortedVersions[0]?.versionNumber ?? 0}
              title={p.title}
              content={p.content}
            />
          )}
          {/* ADR-0026 — community feedback: the card every reader sees at the
              end of the content, plus the author's suggestion banner. */}
          <div className="mt-4">
            <PamphletFeedbackCard pamphlet={p} onVoted={detail.retry} />
          </div>
        </TabsContent>

        {/* پیوست‌ها (ADR-0012) */}
        {p.attachments.length > 0 && (
          <TabsContent value="attachments" className="mt-4 space-y-4">
            {p.attachments.map((a) => (
              <div key={a.id} className="border-2 border-edge bg-card">
                <div className="flex flex-wrap items-center gap-3 border-b-2 border-border p-4">
                  <Paperclip className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 break-all text-sm font-black">{a.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {faFileSize(a.sizeBytes)} · این پیوست در تاریخ {faRelative(a.createdAt)} آپلود شده است
                  </span>
                  <span className="ms-auto flex items-center gap-2">
                    <Button variant="outline" size="sm" asChild
                      className="h-9 border-2 border-edge font-bold">
                      <a
                        href={a.signedUrl}
                        download={a.fileName}
                        onClick={() => markPdfDownloaded(a.id, a.fileName, a.versionNumber)}
                      >
                        <Download className="size-4" aria-hidden="true" /> دانلود
                      </a>
                    </Button>
                    {p.isMine && OCR_ATTACHMENT_TYPES.has(a.contentType) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={ocrAttachmentId === a.id}
                        onClick={() => void startOcr(a.id)}
                        className="h-9 border-2 border-edge font-bold"
                      >
                        {ocrAttachmentId === a.id ? (
                          <Spinner />
                        ) : (
                          <FileScan className="size-4" aria-hidden="true" />
                        )}
                        استخراج متن با OCR
                      </Button>
                    )}
                    {p.isMine && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deletingAttachmentId === a.id}
                        onClick={() => void deleteAttachment(a.id)}
                        aria-label={`حذف پیوست ${a.fileName}`}
                        className="h-9 border-2 border-danger font-bold text-danger hover:bg-danger/10"
                      >
                        {deletingAttachmentId === a.id ? <Spinner /> : <Trash2 className="size-4" aria-hidden="true" />}
                        حذف
                      </Button>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b-2 border-border px-4 py-2 text-[11px]">
                  <span className="font-bold text-muted-foreground">
                    آنلاین · {a.versionNumber !== null ? `نسخهٔ ${faNumber(a.versionNumber)}` : "نسخهٔ نامشخص"}
                  </span>
                  {pdfDownloads[a.id] && (
                    <span className="inline-flex items-center gap-1 border border-gold bg-gold/10 px-2 py-0.5 font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">
                      {pdfDownloadLabel(pdfDownloads[a.id], sortedVersions[0]?.versionNumber ?? null)}
                      <button
                        type="button"
                        onClick={() => removeDownloadRecord(a.id)}
                        aria-label={`حذف رکورد دانلود ${a.fileName}`}
                        title="حذف این رکورد دانلود از این دستگاه"
                        className="rounded p-0.5 text-[#8a6a24] hover:bg-gold/20 max-lg:text-[#E8C97A]"
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
                {a.contentType === "application/pdf" ? (
                  <iframe
                    src={a.signedUrl}
                    className="h-[800px] w-full"
                    title={a.fileName}
                  />
                ) : a.htmlUrl ? (
                  // P17 — Word/Markdown inline preview. Sandboxed: the HTML is
                  // user content; scripts/forms/same-origin access stay off.
                  <div>
                    <div className="flex items-center justify-between border-b-2 border-border px-4 py-2 text-xs text-muted-foreground">
                      <span>پیش‌نمایش از محتوای فایل — برای قالب‌بندی اصلی، فایل را دانلود کنید</span>
                      <a href={a.signedUrl} download={a.fileName} className="font-bold text-primary hover:underline">
                        دانلود فایل اصلی
                      </a>
                    </div>
                    <iframe
                      src={a.htmlUrl}
                      className="h-[700px] w-full bg-card"
                      title={`پیش‌نمایش ${a.fileName}`}
                      sandbox="allow-same-origin"
                    />
                  </div>
                ) : (
                  <p className="p-4 text-xs text-muted-foreground">
                    پیش‌نمایش این نوع فایل در دسترس نیست؛ برای مشاهده دانلود کنید.
                  </p>
                )}
              </div>
            ))}
          </TabsContent>
        )}

        {/* تاریخچه */}
        <TabsContent value="history" className="mt-4">
          <div className="mb-3 flex justify-end">
            <Button variant="outline" size="sm" asChild className="h-9 border-2 border-edge font-bold">
              <a href={`#/pamphlet/${p.id}/history`}>صفحهٔ کامل تاریخچه و مقایسه</a>
            </Button>
          </div>
          {sortedVersions.length === 0 ? (
            <EmptyBox title="نسخه‌ای ثبت نشده است" />
          ) : (
            <ul className="oeg-scroll max-h-96 divide-y divide-border overflow-y-auto border-2 border-edge bg-card">
              {sortedVersions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 p-4">
                  <span className="oeg-mono border-2 border-edge bg-muted px-2 py-1 text-xs font-bold">
                    v{toFaDigits(v.versionNumber)}
                  </span>
                  {v.approvedAt === null ? (
                    <span className="border border-danger px-1.5 py-0.5 text-[11px] font-black text-danger">
                      پیش‌نویس
                    </span>
                  ) : (
                    <span className="border border-gold bg-gold/10 px-1.5 py-0.5 text-[11px] font-black text-[#8a6a24] max-lg:text-[#E8C97A]">
                      تأییدشده
                    </span>
                  )}
                  <span className="min-w-0 flex-1 text-sm font-medium leading-6">
                    {v.changeSummary || <span className="text-muted-foreground">بدون توضیح تغییرات</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {v.createdBy.fullName} · {faRelative(v.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* مشارکت‌کنندگان */}
        <TabsContent value="contributors" className="mt-4">
          <div className="border-2 border-edge bg-card p-4 md:p-6">
            <h3 className="font-black">
              سهم مالکیت فکری — جمع: <span className="oeg-mono text-primary">۱۰۰٪</span>
            </h3>
            <p className="mt-1 text-xs leading-6 text-muted-foreground">
              سهم هر نفر بر اساس خطوط محتوای نوشته‌شده (جزوهٔ اولیه، نسخه‌های جدید و ادغام‌های تأییدشده) محاسبه می‌شود.
            </p>
            <div className="mt-6 space-y-5">
              {p.contributors.map((c) => (
                <div key={c.userId}>
                  <div className="flex flex-wrap items-center gap-3">
                    <InitialsAvatar name={c.fullName} className="size-9 border-2 border-edge text-xs" />
                    <a
                      href={`#/user/${c.userId}`}
                      className="font-bold transition-colors hover:text-primary"
                    >
                      {c.fullName}
                    </a>
                    {c.isAuthor && (
                      <Badge className="border-2 border-edge bg-edge px-2 text-xs font-bold text-white">
                        مؤلف اصلی
                      </Badge>
                    )}
                    <span className="oeg-mono ms-auto text-sm font-black">
                      {toFaDigits(c.percentage)}٪
                    </span>
                  </div>
                  <div className="mt-2 h-3 border-2 border-edge bg-muted" role="presentation">
                    {/* runtime-computed width: contribution percentage */}
                    <div
                      className={cn(
                        "h-full transition-all duration-500",
                        c.isAuthor ? "bg-primary" : "bg-gold"
                      )}
                      style={{ width: `${c.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* بازخوردها */}
        <TabsContent value="reviews" className="mt-4 space-y-4">
          {user ? (
            <ReviewForm
              key={p.myReview?.id ?? "new"}
              pamphletId={id}
              initial={p.myReview ?? null}
              onDone={() => {
                reviews.retry();
                detail.retry();
              }}
            />
          ) : (
            <EmptyBox
              title="برای ثبت بازخورد وارد شوید"
              description="تجربهٔ شما از استفادهٔ این جزوه در کلاس، برای مؤلف و سایر معلم‌ها راهنمای خوبی است."
              action={
                <Button
                  className="h-11 border-2 border-edge font-black"
                  onClick={() => openAuth("برای ثبت بازخورد و امتیاز وارد حساب کاربری شوید.")}
                >
                  ورود | ثبت‌نام
                </Button>
              }
            />
          )}

          {reviews.loading && !reviews.data ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : reviews.error ? (
            <ErrorBox message={reviews.error} onRetry={reviews.retry} status={reviews.errorStatus} offline={reviews.errorOffline} />
          ) : reviews.data && reviews.data.items.length > 0 ? (
            <div className="divide-y divide-border border-2 border-edge bg-card">
              <p className="p-4 text-sm font-black">
                {faNumber(reviews.data.items.length)} بازخورد ثبت‌شده
              </p>
              {reviews.data.items.map((r) => (
                <ReviewRow
                  key={r.id}
                  review={r}
                  onVote={vote}
                  isMine={r.user.id === myUserId}
                />
              ))}
            </div>
          ) : (
            <EmptyBox
              title="هنوز بازخوردی ثبت نشده است"
              description="اولین نفری باشید که تجربهٔ خود را از این جزوه می‌نویسد."
            />
          )}
        </TabsContent>

        {/* پرسش و پاسخ (P19) */}
        <TabsContent value="qa" className="mt-4">
          <PamphletQA pamphletId={p.id} onChanged={detail.retry} />
        </TabsContent>

        {/* درخواست‌های ادغام */}
        <TabsContent value="mrs" className="mt-4">
          {mrs.loading && !mrs.data ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : mrs.error ? (
            <ErrorBox message={mrs.error} onRetry={mrs.retry} status={mrs.errorStatus} offline={mrs.errorOffline} />
          ) : mrs.data && mrs.data.items.length > 0 ? (
            <ul className="divide-y divide-border border-2 border-edge bg-card">
              {mrs.data.items.map((mr) => (
                <li key={mr.id}>
                  <a
                    href={`#/request/${mr.id}`}
                    className="block p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <MRStatusBadge status={mr.status} />
                      <span className="font-black">{mr.title}</span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {mr.createdBy.fullName} · {faRelative(mr.createdAt)}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyBox
              title="درخواست ادغامی برای این جزوه ثبت نشده است"
              description="اگر جزوهٔ دیگری را فورک و بهبود داده‌اید، از صفحهٔ همان فورک می‌توانید ادغام پیشنهاد دهید."
            />
          )}
        </TabsContent>
      </Tabs>

      {/* P17 — content discovery strip (promotional; renders nothing when empty) */}
      <RelatedPamphlets pamphletId={p.id} enabled />

      {/* propose merge dialog */}
      <Dialog open={mrOpen} onOpenChange={setMrOpen}>
        <DialogContent className="border-2 border-edge sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-black">پیشنهاد ادغام با جزوهٔ اصلی</DialogTitle>
            <DialogDescription>
              تغییرات شما برای بررسی به نویسندهٔ «{p.forkedFromTitle ?? "جزوهٔ اصلی"}» ارسال می‌شود؛
              در صورت تأیید، سهم شما در جزوهٔ اصلی ثبت خواهد شد.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submitMergeRequest}>
            <div className="space-y-1.5">
              <Label htmlFor="mr-title" className="text-sm font-black">عنوان درخواست</Label>
              <Input
                id="mr-title"
                value={mrTitle}
                onChange={(e) => setMrTitle(e.target.value)}
                placeholder="مثلاً: افزودن ۱۵ تمرین کنکوری به فصل ۲"
                className="h-11 border-2 bg-card md:h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mr-desc" className="text-sm font-black">توضیح تغییرات (اختیاری)</Label>
              <Textarea
                id="mr-desc"
                value={mrDesc}
                onChange={(e) => setMrDesc(e.target.value)}
                placeholder="چه چیزهایی را بهبود دادید و چرا؟"
                className="min-h-24 border-2 bg-card leading-7"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                disabled={mrBusy}
                className="h-11 w-full border-2 border-edge font-black md:h-10 sm:w-auto"
              >
                {mrBusy && <Spinner />} <GitMerge className="size-4" aria-hidden="true" /> ثبت درخواست ادغام
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
