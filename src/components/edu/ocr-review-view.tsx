"use client";

// مُنت‌آموز — OCR review view (#/ocr/{jobId}, P31.6): poll the job while it
// runs, then review the 1:1 draft beside the original source, edit the
// Markdown with optimistic autosave, per-page block decisions, and apply or
// discard with explicit confirmation.
// Design: docs/research/p31-ocr-pipeline-design.md §5.5/§5.6/§6/§7.

import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  Eye,
  ExternalLink,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Progress } from "@/components/ui/progress";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { api, ApiError } from "@/lib/client";
import { faNumber, faRelative, toFaDigits } from "@/lib/format";
import type {
  OcrDraftDetail,
  OcrDraftPageStateMap,
  OcrJobSummary,
} from "@/lib/ocr/types";
import { cn } from "@/lib/utils";
import { AuthRequiredBox, EmptyBox, ErrorBox, PageSkeleton, Spinner } from "./bits";
import { MarkdownViewer } from "./markdown-viewer";
import {
  CONFIDENCE_DOT_STYLES,
  OcrJobStatusBadge,
  WarningList,
  confidenceBand,
} from "./ocr-confidence";
import { OcrPagePane, type OcrPageDetail } from "./ocr-page-pane";
import { navigate } from "./router";
import { useEduStore } from "./store";

/** GET /ocr/drafts/[id] adds the job status the review gates on (§5.5). */
interface OcrDraftDetailResponse extends OcrDraftDetail {
  jobStatus: string;
}

type UiError = { message: string; status: number; offline: boolean };

function toUiError(e: unknown): UiError {
  if (e instanceof ApiError) return { message: e.message, status: e.status, offline: e.offline };
  if (e instanceof Error) return { message: e.message, status: 0, offline: false };
  return { message: "خطای نامشخص", status: 0, offline: false };
}

function isActive(status: string): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

/** Same rule as the server's isOcrDraftReady (src/lib/server/ocr-drafts.ts). */
function isDraftReady(jobStatus: string, draft: OcrDraftDetail | null): boolean {
  if (!draft) return false;
  if (jobStatus === "SUCCEEDED") return true;
  if (jobStatus !== "FAILED" && jobStatus !== "CANCELLED") return false;
  return draft.partial || draft.markdown.length > 0;
}

/** Full pageState replacement built from every loaded page (§5.5). */
function stateMapOf(pages: Record<number, OcrPageDetail>): OcrDraftPageStateMap {
  const map: OcrDraftPageStateMap = {};
  for (const page of Object.values(pages)) map[String(page.pageNumber)] = page.state;
  return map;
}

/**
 * Page Markdown for the current decisions (§7.3.2): rejected blocks are
 * dropped, accepted and undecided blocks stay in engine order. Null when a
 * manual page edit wins over decisions. With no decisions this is the engine
 * block join, which is also what restores a page after un-rejecting.
 */
function pageMarkdownForDecisions(page: OcrPageDetail): string | null {
  if (page.state.editedMarkdown != null) return null;
  const rejectedIds = new Set(page.state.rejected);
  return page.blocks
    .filter((block) => !rejectedIds.has(block.id))
    .map((block) => block.markdown)
    .join("\n\n");
}

/**
 * Replace one page's text inside the full draft Markdown, reversibly.
 * `lastPageText` is what the previous decision wrote for this page (if any):
 * replacing that instead of the original anchor is what makes un-rejecting
 * restore a removed block. The pages API exposes blocks, not the engine's page
 * Markdown, so the first splice anchors on the block join; when that does not
 * match (the engine wrapped the blocks in extra text) rejected fragments are
 * removed one by one and the record falls back to the kept-block text.
 * shortcut: the first anchor occurrence wins, and the fragment fallback cannot
 * remove a rejected block whose text the user manually edited (nor restore it
 * later) — page-scoped offsets would need the engine page Markdown in the
 * draft response.
 */
function splicePageMarkdown(
  fullMarkdown: string,
  page: OcrPageDetail,
  nextPageMarkdown: string,
  lastPageText: string | undefined
): { markdown: string; pageText: string } {
  const anchors = [
    ...(lastPageText !== undefined ? [lastPageText] : []),
    page.blocks.map((block) => block.markdown).join("\n\n"),
  ];
  for (const anchor of anchors) {
    if (!anchor || !fullMarkdown.includes(anchor)) continue;
    // Function replacement: a string replacement expands $&, $`, $' and $$,
    // which corrupts display math such as $$\frac{a}{b}$$ even on a no-op.
    return {
      markdown: fullMarkdown.replace(anchor, () => nextPageMarkdown),
      pageText: nextPageMarkdown,
    };
  }
  let next = fullMarkdown;
  const rejectedIds = new Set(page.state.rejected);
  for (const block of page.blocks) {
    if (!rejectedIds.has(block.id)) continue;
    const at = next.indexOf(block.markdown);
    if (at >= 0) next = next.slice(0, at) + next.slice(at + block.markdown.length);
  }
  return { markdown: next, pageText: nextPageMarkdown };
}

type SaveState = "idle" | "saving" | "saved" | "conflict" | "error";

function SaveIndicator({ state, dirty }: { state: SaveState; dirty: boolean }) {
  if (state === "saving")
    return (
      <span className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
        <Spinner /> در حال ذخیره…
      </span>
    );
  if (state === "conflict")
    return (
      <span className="flex items-center gap-1 text-xs font-black text-danger">
        <AlertTriangle className="size-3.5" aria-hidden="true" /> تعارض ذخیره
      </span>
    );
  if (state === "error")
    return (
      <span className="flex items-center gap-1 text-xs font-black text-danger">
        <AlertTriangle className="size-3.5" aria-hidden="true" /> ذخیره ناموفق
      </span>
    );
  if (state === "saved" && !dirty)
    return (
      <span className="flex items-center gap-1 text-xs font-bold text-success">
        <Check className="size-3.5" aria-hidden="true" /> ذخیره شد
      </span>
    );
  if (dirty)
    return <span className="text-xs font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">تغییرات ذخیره‌نشده</span>;
  return null;
}

function SourcePane({ jobId, activePage }: { jobId: string; activePage: number }) {
  const src = `/api/v1/ocr/jobs/${jobId}/source`;
  return (
    <div className="flex h-full min-h-0 flex-col bg-muted">
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-border px-3 py-2">
        <span className="text-sm font-black">فایل منبع</span>
        <span className="text-[11px] text-muted-foreground">صفحهٔ {faNumber(activePage)}</span>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="ms-auto flex items-center gap-1 text-xs font-bold text-primary hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" /> باز کردن در تب جدید
        </a>
      </div>
      <iframe
        src={`${src}#page=${activePage}&zoom=page-width`}
        title="پیش‌نمایش فایل منبع"
        className="min-h-0 w-full flex-1 bg-card"
      />
      <p className="border-t-2 border-border px-3 py-1.5 text-[11px] leading-5 text-muted-foreground">
        اگر پیش‌نمایش نمایش داده نشد، فایل را از لینک بالا باز کنید.
      </p>
    </div>
  );
}

function PageStrip({
  pages,
  activePage,
  onSelect,
}: {
  pages: OcrDraftDetail["pages"];
  activePage: number;
  onSelect: (pageNumber: number) => void;
}) {
  return (
    <nav aria-label="صفحه‌های پیش‌نویس" className="flex flex-wrap gap-1 border-b-2 border-border px-3 py-2">
      {pages.map((page) => {
        const band = confidenceBand(page.confidence);
        const active = page.pageNumber === activePage;
        return (
          <button
            key={page.pageNumber}
            type="button"
            onClick={() => onSelect(page.pageNumber)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-8 items-center gap-1 border-2 px-2 py-1 text-xs font-bold transition-colors",
              active
                ? "border-edge bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:border-edge hover:text-foreground"
            )}
          >
            <span>صفحهٔ {faNumber(page.pageNumber)}</span>
            <span
              className={cn("size-2", CONFIDENCE_DOT_STYLES[band])}
              aria-hidden="true"
            />
            {page.warnings.length > 0 && (
              <AlertTriangle className="size-3 text-gold" aria-label="دارای هشدار" />
            )}
          </button>
        );
      })}
    </nav>
  );
}

function GeneratedPane({
  markdown,
  onMarkdownChange,
  editMode,
  onToggleEdit,
  pages,
  activePage,
  onSelectPage,
  saveState,
  dirty,
  canEdit,
}: {
  markdown: string;
  onMarkdownChange: (value: string) => void;
  editMode: boolean;
  onToggleEdit: () => void;
  pages: OcrDraftDetail["pages"];
  activePage: number;
  onSelectPage: (pageNumber: number) => void;
  saveState: SaveState;
  dirty: boolean;
  canEdit: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-border px-3 py-2">
        <span className="text-sm font-black">متن استخراج‌شده</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onToggleEdit}
          aria-pressed={editMode}
          disabled={!canEdit}
          className={cn("h-9 border-2 font-bold", editMode ? "border-edge" : "border-border")}
        >
          {editMode ? (
            <>
              <Eye className="size-4" aria-hidden="true" /> پیش‌نمایش
            </>
          ) : (
            <>
              <Pencil className="size-4" aria-hidden="true" /> ویرایش
            </>
          )}
        </Button>
        <span className="ms-auto">
          <SaveIndicator state={saveState} dirty={dirty} />
        </span>
      </div>

      {pages.length > 0 && (
        <PageStrip pages={pages} activePage={activePage} onSelect={onSelectPage} />
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {editMode ? (
          <Textarea
            dir="rtl"
            aria-label="متن پیش‌نویس"
            value={markdown}
            readOnly={!canEdit}
            onChange={(e) => onMarkdownChange(e.target.value)}
            placeholder={"# عنوان\n\nمتن استخراج‌شده…\n\nفرمول: $x^2$ یا $$\\frac{a}{b}$$"}
            className="min-h-full resize-none border-2 bg-card p-3 text-sm leading-8"
          />
        ) : (
          <div className="border-2 border-border p-3 md:p-5">
            <MarkdownViewer content={markdown} />
          </div>
        )}
      </div>
    </div>
  );
}

export function OcrReviewView({ jobId }: { jobId: string }) {
  const { toast } = useToast();
  const user = useEduStore((s) => s.user);

  // ---------- job + polling ----------
  const [job, setJob] = useState<OcrJobSummary | null>(null);
  const [jobError, setJobError] = useState<UiError | null>(null);
  const [pollNonce, setPollNonce] = useState(0);
  const [jobBusy, setJobBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 2000;
    async function tick() {
      try {
        const next = await api<OcrJobSummary>(`/ocr/jobs/${jobId}`);
        if (!alive) return;
        setJob(next);
        setJobError(null);
        if (isActive(next.status)) {
          delay = Math.min(delay + 500, 5000); // 2s → 5s backoff (§5.3)
          timer = setTimeout(() => void tick(), delay);
        }
      } catch (e) {
        if (!alive) return;
        const err = toUiError(e);
        setJobError(err);
        // Transient failures keep retrying; auth/not-found stop here.
        if (err.status !== 401 && err.status !== 403 && err.status !== 404) {
          timer = setTimeout(() => void tick(), 5000);
        }
      }
    }
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, pollNonce]);

  // ---------- draft ----------
  const [draft, setDraft] = useState<OcrDraftDetailResponse | null>(null);
  const draftRef = useRef<OcrDraftDetailResponse | null>(null);
  const [draftError, setDraftError] = useState<UiError | null>(null);
  const [draftNonce, setDraftNonce] = useState(0);
  const revisionRef = useRef(0);

  useEffect(() => {
    if (!job?.draftId || isActive(job.status)) return;
    let alive = true;
    api<OcrDraftDetailResponse>(`/ocr/drafts/${job.draftId}`)
      .then((res) => {
        if (!alive) return;
        draftRef.current = res;
        revisionRef.current = res.revision;
        setDraft(res);
        setDraftError(null);
        setMarkdown(res.markdown);
        markdownRef.current = res.markdown;
        setMarkdownDirty(false);
        setSaveState("idle");
        setSaveError(null);
        setActivePage(res.pages[0]?.pageNumber ?? 1);
        setEditMode(false);
        pageTextRef.current = {};
      })
      .catch((e: unknown) => {
        if (alive) setDraftError(toUiError(e));
      });
    return () => {
      alive = false;
    };
  }, [job?.draftId, job?.status, draftNonce]);

  // ---------- editor + autosave ----------
  const [markdown, setMarkdown] = useState("");
  const markdownRef = useRef("");
  const [markdownDirty, setMarkdownDirty] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const inflightRef = useRef<Promise<void> | null>(null);

  async function persist(payload: {
    markdown?: string;
    pageState?: OcrDraftPageStateMap;
  }): Promise<void> {
    const run = async () => {
      const current = draftRef.current;
      if (!current) return;
      setSaveState("saving");
      setSaveError(null);
      try {
        const res = await api<OcrDraftDetailResponse>(`/ocr/drafts/${current.id}`, {
          method: "PATCH",
          json: { expectedRevision: revisionRef.current, ...payload },
        });
        revisionRef.current = res.revision;
        draftRef.current = res;
        setDraft(res);
        if (payload.markdown !== undefined && markdownRef.current === payload.markdown) {
          setMarkdownDirty(false);
        }
        setSaveState("saved");
      } catch (e) {
        const err = toUiError(e);
        if (err.status === 409) {
          setSaveState("conflict");
        } else {
          setSaveState("error");
        }
        setSaveError(err.message);
      }
    };
    const chained = (inflightRef.current ?? Promise.resolve()).then(run);
    inflightRef.current = chained.then(
      () => undefined,
      () => undefined
    );
    await chained;
  }

  function onMarkdownChange(value: string) {
    markdownRef.current = value;
    setMarkdown(value);
    setMarkdownDirty(true);
    if (saveState === "saved" || saveState === "error") setSaveState("idle");
  }

  function saveNow() {
    if (markdownDirty && draftRef.current?.status === "DRAFT" && saveState !== "conflict") {
      void persist({ markdown: markdownRef.current });
    }
  }

  function retrySave() {
    const pages = pageDetailsRef.current;
    const allLoaded = draft ? draft.pages.every((p) => pages[p.pageNumber]) : false;
    const markdownChanged =
      markdownDirty || markdownRef.current !== (draftRef.current?.markdown ?? "");
    void persist({
      ...(markdownChanged ? { markdown: markdownRef.current } : {}),
      ...(allLoaded ? { pageState: stateMapOf(pages) } : {}),
    });
  }

  // 2s debounce autosave (§7.3); conflicts and hard errors wait for the user.
  useEffect(() => {
    if (!markdownDirty || !draft || draft.status !== "DRAFT") return;
    if (saveState === "conflict" || saveState === "error" || saveState === "saving") return;
    const timer = setTimeout(() => void persist({ markdown: markdownRef.current }), 2000);
    return () => clearTimeout(timer);
  }, [markdown, markdownDirty, saveState, draft?.status]);

  // ---------- pages under review ----------
  const [pageDetails, setPageDetails] = useState<Record<number, OcrPageDetail>>({});
  const pageDetailsRef = useRef<Record<number, OcrPageDetail>>({});
  /** Last page text this UI spliced into the draft, per page (reversibility). */
  const pageTextRef = useRef<Record<number, string>>({});
  const [pagesLoading, setPagesLoading] = useState(false);
  const [pagesError, setPagesError] = useState<string | null>(null);
  const [pagesNonce, setPagesNonce] = useState(0);
  const [activePage, setActivePage] = useState(1);

  const pageNumbersKey = draft?.pages.map((p) => p.pageNumber).join(",") ?? "";
  const pageNumbers = useMemo(
    () => (pageNumbersKey ? pageNumbersKey.split(",").map(Number) : []),
    [pageNumbersKey]
  );

  useEffect(() => {
    if (!draft || draft.status !== "DRAFT") return;
    const numbers = pageNumbersKey ? pageNumbersKey.split(",").map(Number) : [];
    if (numbers.length === 0) return;
    let alive = true;
    setPagesLoading(true);
    setPagesError(null);
    (async () => {
      // One page at a time: the pageState PATCH is a full replacement, so every
      // page must be loaded before a decision can be saved (§5.5), and
      // sequential first hits avoid racing the dev server's lazy compilation.
      for (const n of numbers) {
        // Next dev can answer an HTML 404 for an already-registered route while
        // its route manifest recompiles (see tests/e2e/infra.ts warm-up note);
        // back off instead of failing the review on the first miss.
        let detail: OcrPageDetail | null = null;
        let lastError: unknown;
        for (const delay of [0, 1000, 3000]) {
          if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
          if (!alive) return;
          try {
            detail = await api<OcrPageDetail>(`/ocr/drafts/${draft.id}/pages/${n}`);
            break;
          } catch (e) {
            lastError = e;
          }
        }
        if (!detail) throw lastError ?? new Error("بارگذاری صفحه‌ها ناموفق بود");
        if (!alive) return;
        pageDetailsRef.current = { ...pageDetailsRef.current, [n]: detail };
        setPageDetails((prev) => ({ ...prev, [n]: detail }));
      }
    })()
      .catch((e: unknown) => {
        if (alive) setPagesError(toUiError(e).message);
      })
      .finally(() => {
        if (alive) setPagesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [draft?.id, draft?.status, pageNumbersKey, pagesNonce]);

  const allPagesLoaded = draft
    ? draft.pages.length === 0 || draft.pages.every((p) => pageDetails[p.pageNumber])
    : false;

  // Mutations are the author's only; admins get read-only access in the UI
  // (the API answers 403 for them) and non-DRAFT drafts are frozen.
  const canMutate = !!draft && !!user && !user.isAdmin && draft.status === "DRAFT";

  function decideBlock(pageNumber: number, blockId: string, kind: "accept" | "reject") {
    if (!canMutate || !allPagesLoaded) return;
    const current = pageDetailsRef.current[pageNumber];
    if (!current) return;
    const accepted = new Set(current.state.accepted);
    const rejected = new Set(current.state.rejected);
    if (kind === "accept") {
      if (accepted.has(blockId)) accepted.delete(blockId);
      else {
        accepted.add(blockId);
        rejected.delete(blockId);
      }
    } else if (rejected.has(blockId)) {
      rejected.delete(blockId);
    } else {
      rejected.add(blockId);
      accepted.delete(blockId);
    }
    const nextPage: OcrPageDetail = {
      ...current,
      state: { ...current.state, accepted: [...accepted], rejected: [...rejected] },
    };
    const next = { ...pageDetailsRef.current, [pageNumber]: nextPage };
    pageDetailsRef.current = next;
    setPageDetails(next);

    // §7.3.2: the decision must reach the APPLIED content, not just pageState.
    // Splice the reduced page into the current editor text and save both in
    // one CAS PATCH so apply never publishes a rejected block. The page text
    // record makes the splice reversible (un-reject restores the block).
    let nextMarkdown = markdownRef.current;
    const nextPageMarkdown = pageMarkdownForDecisions(nextPage);
    if (nextPageMarkdown !== null) {
      const spliced = splicePageMarkdown(
        nextMarkdown,
        nextPage,
        nextPageMarkdown,
        pageTextRef.current[pageNumber]
      );
      pageTextRef.current[pageNumber] = spliced.pageText;
      if (spliced.markdown !== nextMarkdown) {
        nextMarkdown = spliced.markdown;
        markdownRef.current = nextMarkdown;
        setMarkdown(nextMarkdown);
        // A failed decision PATCH must be retried with the markdown too,
        // never pageState alone (the server text would keep the block).
        setMarkdownDirty(true);
      }
    }
    void persist({ markdown: nextMarkdown, pageState: stateMapOf(next) });
  }

  function goPrev() {
    const i = pageNumbers.indexOf(activePage);
    if (i > 0) setActivePage(pageNumbers[i - 1]);
  }

  function goNext() {
    const i = pageNumbers.indexOf(activePage);
    if (i >= 0 && i < pageNumbers.length - 1) setActivePage(pageNumbers[i + 1]);
  }

  // ---------- apply / discard ----------
  const [applyOpen, setApplyOpen] = useState(false);
  const [warningsAck, setWarningsAck] = useState(false);
  const [changeSummary, setChangeSummary] = useState("بازسازی از پیوست با OCR");
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applyConflict, setApplyConflict] = useState(false);

  const [discardOpen, setDiscardOpen] = useState(false);

  async function submitApply() {
    if (!draft) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res = await api<{ versionId: string; versionNumber: number; draftStatus: string }>(
        `/ocr/drafts/${draft.id}/apply`,
        {
          method: "POST",
          json: {
            expectedRevision: revisionRef.current,
            changeSummary: changeSummary.trim(),
            acknowledgedWarnings: warningsAck,
            confirm: true,
          },
        }
      );
      toast({
        title: "نسخهٔ جدید ثبت شد",
        description: `نسخهٔ ${faNumber(res.versionNumber)} از پیش‌نویس OCR ساخته شد.`,
      });
      setApplyOpen(false);
      navigate(`#/pamphlet/${draft.pamphletId}`);
    } catch (e) {
      const err = toUiError(e);
      setApplyError(err.message);
      if (err.status === 409) {
        setApplyConflict(true);
        setSaveState("conflict");
        setSaveError(err.message);
      }
    } finally {
      setApplying(false);
    }
  }

  async function discardDraft() {
    if (!draft) return;
    try {
      await api(`/ocr/drafts/${draft.id}/discard`, { method: "POST" });
      toast({ title: "پیش‌نویس کنار گذاشته شد" });
      navigate("#/ocr");
    } catch (e) {
      toast({
        title: "کنار گذاشتن ناموفق بود",
        description: toUiError(e).message,
        variant: "destructive",
      });
    }
  }

  async function cancelJob() {
    setJobBusy(true);
    try {
      const res = await api<{ status: string; cancelRequested?: boolean }>(
        `/ocr/jobs/${jobId}/cancel`,
        { method: "POST" }
      );
      toast(
        res.cancelRequested
          ? { title: "درخواست لغو ثبت شد", description: "تبدیل در اولین مرز صفحه متوقف می‌شود." }
          : { title: "تبدیل لغو شد" }
      );
      setPollNonce((n) => n + 1);
    } catch (e) {
      toast({
        title: "لغو ناموفق بود",
        description: toUiError(e).message,
        variant: "destructive",
      });
    } finally {
      setJobBusy(false);
    }
  }

  async function retryJob() {
    setJobBusy(true);
    try {
      await api(`/ocr/jobs/${jobId}/retry`, { method: "POST" });
      toast({ title: "تبدیل دوباره در صف قرار گرفت" });
      setPollNonce((n) => n + 1);
    } catch (e) {
      toast({
        title: "تکرار ناموفق بود",
        description: toUiError(e).message,
        variant: "destructive",
      });
    } finally {
      setJobBusy(false);
    }
  }

  function reloadDraft() {
    setDraftNonce((n) => n + 1);
    setPagesNonce((n) => n + 1);
    setPageDetails({});
    pageDetailsRef.current = {};
    pageTextRef.current = {};
    setSaveState("idle");
    setSaveError(null);
  }

  // ---------- keyboard shortcuts (§7.6) ----------
  const shortcutsRef = useRef({
    save: () => {},
    prev: () => {},
    next: () => {},
  });
  shortcutsRef.current = { save: saveNow, prev: goPrev, next: goNext };
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        shortcutsRef.current.save();
        return;
      }
      // RTL: the "next" page is to the left.
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        shortcutsRef.current.next();
      }
      if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        shortcutsRef.current.prev();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------- render ----------
  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <AuthRequiredBox
          title="برای بازبینی تبدیل وارد حساب کاربری شوید"
          hint="پیش‌نویس‌های OCR فقط برای نویسندهٔ جزوه (و مدیر به‌صورت خواندنی) قابل مشاهده‌اند."
        />
      </div>
    );
  }

  if (jobError?.status === 401) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <AuthRequiredBox
          title="نشست شما منقضی شده است"
          hint="برای ادامه دوباره وارد حساب کاربری شوید."
        />
      </div>
    );
  }

  if (jobError && !job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorBox
          message={jobError.message}
          onRetry={() => setPollNonce((n) => n + 1)}
          status={jobError.status}
          offline={jobError.offline}
        />
      </div>
    );
  }

  if (!job) return <PageSkeleton />;

  const ready = isDraftReady(job.status, draft);
  const readOnly = !canMutate || !allPagesLoaded;
  const activePageDetail = pageDetails[activePage];
  // The draft summary and the page detail both come from the immutable
  // OcrPage row; show their union so a warning surfaced on the page strip is
  // never missing from the pane (observed once on a cold CI run).
  const activePageSummary = draft?.pages.find((page) => page.pageNumber === activePage);
  const activePageWarnings = activePageDetail
    ? [...new Set([...activePageDetail.warnings, ...(activePageSummary?.warnings ?? [])])]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <a
        href="#/ocr"
        className="inline-flex h-9 items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به فهرست تبدیل‌ها
      </a>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black md:text-3xl">بازبینی استخراج متن و فرمول</h1>
        <OcrJobStatusBadge status={job.status} />
        {draft && (
          <a
            href={`#/pamphlet/${draft.pamphletId}`}
            className="text-sm font-bold text-primary hover:underline"
          >
            مشاهدهٔ جزوه
          </a>
        )}
      </div>

      {/* job progress / error / actions */}
      <section className="mt-5 border-2 border-edge bg-card p-4" aria-label="وضعیت تبدیل">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-black">وضعیت تبدیل</span>
          <span className="text-xs text-muted-foreground">{faRelative(job.createdAt)}</span>
          <span className="oeg-mono text-xs text-muted-foreground">
            موتور: {job.engine.id}
            {job.engine.version ? ` (${job.engine.version})` : ""}
          </span>
          <span className="ms-auto flex flex-wrap gap-2">
            {isActive(job.status) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void cancelJob()}
                disabled={jobBusy}
                className="h-9 border-2 border-danger font-bold text-danger hover:bg-danger/10"
              >
                {jobBusy ? <Spinner /> : <Ban className="size-4" aria-hidden="true" />}
                {job.cancelRequested ? "درخواست لغو ثبت شده" : "لغو تبدیل"}
              </Button>
            )}
            {(job.status === "FAILED" || job.status === "CANCELLED") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void retryJob()}
                disabled={jobBusy}
                className="h-9 border-2 border-edge font-bold"
              >
                {jobBusy ? <Spinner /> : <RotateCcw className="size-4" aria-hidden="true" />}
                تکرار تبدیل
              </Button>
            )}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Progress
            value={job.progress}
            aria-label="پیشرفت تبدیل"
            className="h-2 max-w-md rounded-none border border-edge bg-muted"
          />
          <span className="oeg-mono text-xs font-bold text-muted-foreground">
            {faNumber(job.progress)}٪
            {job.pagesTotal
              ? ` (${faNumber(job.pagesDone)} از ${faNumber(job.pagesTotal)} صفحه)`
              : ""}
          </span>
        </div>

        {job.error && (
          <p role="alert" className="mt-3 flex items-center gap-1 border-2 border-danger bg-danger/5 p-2 text-sm font-bold text-danger">
            <AlertTriangle className="size-4" aria-hidden="true" />
            {job.error.message || job.error.code}
          </p>
        )}
        {jobError && (
          <p role="alert" className="mt-3 text-sm font-bold text-danger">
            {jobError.message}
          </p>
        )}
        {isActive(job.status) && (
          <p className="mt-3 text-xs leading-6 text-muted-foreground" aria-live="polite">
            تبدیل در جریان است؛ این صفحه به‌طور خودکار به‌روزرسانی می‌شود. می‌توانید بعداً از فهرست
            «OCR» ادامه دهید.
          </p>
        )}
      </section>

      {draftError ? (
        <div className="mt-5">
          <ErrorBox
            message={draftError.message}
            onRetry={() => setDraftNonce((n) => n + 1)}
            status={draftError.status}
            offline={draftError.offline}
          />
        </div>
      ) : !ready ? (
        <div className="mt-5">
          {isActive(job.status) ? (
            <EmptyBox
              title="پیش‌نویس هنوز آماده نیست"
              description="پس از پایان تبدیل، متن استخراج‌شده برای بازبینی همین‌جا نمایش داده می‌شود."
            />
          ) : job.draftId && !draft ? (
            <div className="flex items-center gap-2 border-2 border-dashed border-border p-4 text-sm text-muted-foreground">
              <Spinner /> در حال دریافت پیش‌نویس…
            </div>
          ) : (
            <EmptyBox
              title="پیش‌نویسی برای این تبدیل موجود نیست"
              description="تبدیل بدون پیش‌نویس تمام شده است. می‌توانید آن را دوباره اجرا کنید یا از پیوست دیگری تبدیل بسازید."
            />
          )}
        </div>
      ) : draft ? (
        <>
          {/* draft toolbar */}
          <section className="mt-6" aria-label="پیش‌نویس">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black">پیش‌نویس استخراج‌شده</h2>
              <span className="border-2 border-edge bg-muted px-2 py-0.5 text-xs font-bold">
                بازبینی: {faNumber(draft.revision)}
              </span>
              {draft.status === "APPLIED" && (
                <span className="border-2 border-success bg-success/10 px-2 py-0.5 text-xs font-bold text-success">
                  اعمال‌شده
                </span>
              )}
              {draft.status === "DISCARDED" && (
                <span className="border-2 border-border bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                  کنارگذاشته‌شده
                </span>
              )}
              {draft.baseVersion.versionNumber != null && (
                <span className="text-xs text-muted-foreground">
                  بر پایهٔ نسخهٔ {toFaDigits(draft.baseVersion.versionNumber)}
                </span>
              )}
              <span className="ms-auto">
                <SaveIndicator state={saveState} dirty={markdownDirty} />
              </span>
            </div>

            {canMutate && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  onClick={saveNow}
                  disabled={!markdownDirty || saveState === "saving" || saveState === "conflict"}
                  className="h-11 border-2 border-edge font-black md:h-10"
                >
                  {saveState === "saving" ? <Spinner /> : <Check className="size-4" aria-hidden="true" />}
                  ذخیره
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setWarningsAck(false);
                    setApplyError(null);
                    setApplyConflict(false);
                    setApplyOpen(true);
                  }}
                  disabled={markdownDirty || saveState === "saving" || saveState === "conflict"}
                  className="h-11 border-2 border-edge font-black md:h-10"
                >
                  <Send className="size-4" aria-hidden="true" /> اعمال پیش‌نویس…
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setDiscardOpen(true)}
                  className="h-11 border-2 border-danger font-bold text-danger hover:bg-danger/10 md:h-10"
                >
                  <Trash2 className="size-4" aria-hidden="true" /> کنار گذاشتن
                </Button>
                {markdownDirty && (
                  <span className="text-xs text-muted-foreground">برای اعمال، ابتدا تغییرات را ذخیره کنید.</span>
                )}
              </div>
            )}

            {draft.status === "DRAFT" && user.isAdmin && (
              <p className="mt-3 border-2 border-border bg-muted p-2 text-xs font-bold leading-6 text-muted-foreground">
                نمای مدیر: این پیش‌نویس فقط خواندنی است؛ ویرایش و اعمال فقط برای نویسندهٔ جزوه ممکن است.
              </p>
            )}

            {/* conflict / error banners */}
            {saveState === "conflict" && (
              <div role="alert" className="mt-3 border-2 border-danger bg-danger/5 p-3 text-sm">
                <p className="font-black text-danger">پیش‌نویس هم‌زمان از جای دیگری تغییر کرده است</p>
                <p className="mt-1 leading-6 text-muted-foreground">{saveError}</p>
                <p className="mt-1 leading-6 text-muted-foreground">
                  برای ادامه، نسخهٔ تازه را بارگذاری کنید؛ ویرایش‌های ذخیره‌نشدهٔ شما از بین می‌رود.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={reloadDraft}
                  className="mt-2 h-9 border-2 border-edge font-bold"
                >
                  <RefreshCw className="size-4" aria-hidden="true" /> بارگذاری نسخهٔ تازه
                </Button>
              </div>
            )}
            {saveState === "error" && (
              <div role="alert" className="mt-3 border-2 border-danger bg-danger/5 p-3 text-sm">
                <p className="font-black text-danger">ذخیرهٔ تغییرات ناموفق بود</p>
                <p className="mt-1 leading-6 text-muted-foreground">{saveError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={retrySave}
                  className="mt-2 h-9 border-2 border-edge font-bold"
                >
                  <RefreshCw className="size-4" aria-hidden="true" /> تلاش دوباره
                </Button>
              </div>
            )}

            {/* warnings banner (§7.4) */}
            {draft.warnings.length > 0 && (
              <div role="status" className="mt-3 border-2 border-gold bg-gold/10 p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm font-black text-[#7a5c1e] max-lg:text-[#E8C97A]">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  هشدارهای پیش‌نویس
                  <span className="font-bold">
                    {faNumber(draft.lowConfidenceCount)} صفحهٔ کم‌اعتماد ·{" "}
                    {faNumber(draft.warningCount)} هشدار
                    {draft.partial ? " · پیش‌نویس ناقص" : ""}
                  </span>
                </p>
                <WarningList codes={draft.warnings} className="mt-2" />
              </div>
            )}
          </section>

          {/* split view: original beside generated (§7.2) */}
          <div className="mt-4 hidden h-[70vh] min-h-[30rem] border-2 border-edge bg-card md:block">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel defaultSize={50} minSize={25}>
                <SourcePane jobId={jobId} activePage={activePage} />
              </ResizablePanel>
              <ResizableHandle
                withHandle
                aria-label="تغییر اندازهٔ پنل منبع و متن"
                className="bg-ink/20"
              />
              <ResizablePanel defaultSize={50} minSize={25}>
                <GeneratedPane
                  markdown={markdown}
                  onMarkdownChange={onMarkdownChange}
                  editMode={editMode}
                  onToggleEdit={() => setEditMode((v) => !v)}
                  pages={draft.pages}
                  activePage={activePage}
                  onSelectPage={setActivePage}
                  saveState={saveState}
                  dirty={markdownDirty}
                  canEdit={canMutate}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          {/* mobile: tabs instead of split panels */}
          <div className="mt-4 md:hidden">
            <Tabs defaultValue="generated">
              <TabsList className="h-auto w-full justify-start gap-0 rounded-none border-b-2 border-border bg-transparent p-0">
                <TabsTrigger
                  value="generated"
                  className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                >
                  متن استخراج‌شده
                </TabsTrigger>
                <TabsTrigger
                  value="original"
                  className="rounded-none border-b-2 border-transparent px-4 py-3 text-sm font-bold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                >
                  اصل
                </TabsTrigger>
              </TabsList>
              <TabsContent value="generated" className="mt-2 h-[60vh] min-h-[26rem] border-2 border-edge">
                <GeneratedPane
                  markdown={markdown}
                  onMarkdownChange={onMarkdownChange}
                  editMode={editMode}
                  onToggleEdit={() => setEditMode((v) => !v)}
                  pages={draft.pages}
                  activePage={activePage}
                  onSelectPage={setActivePage}
                  saveState={saveState}
                  dirty={markdownDirty}
                  canEdit={canMutate}
                />
              </TabsContent>
              <TabsContent value="original" className="mt-2 h-[60vh] min-h-[26rem] border-2 border-edge">
                <SourcePane jobId={jobId} activePage={activePage} />
              </TabsContent>
            </Tabs>
          </div>

          {/* per-page pane */}
          {pagesError ? (
            <div className="mt-4 border-2 border-danger bg-danger/5 p-3 text-sm">
              <p className="font-black text-danger">بارگذاری صفحه‌ها ناموفق بود</p>
              <p className="mt-1 text-muted-foreground">{pagesError}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPagesNonce((n) => n + 1)}
                className="mt-2 h-9 border-2 border-edge font-bold"
              >
                <RefreshCw className="size-4" aria-hidden="true" /> تلاش دوباره
              </Button>
            </div>
          ) : pagesLoading && !activePageDetail ? (
            <div className="mt-4 flex items-center gap-2 border-2 border-dashed border-border p-4 text-sm text-muted-foreground">
              <Spinner /> در حال بارگذاری صفحه‌ها…
            </div>
          ) : !activePageDetail && pageNumbers.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-2 border-dashed border-border p-4 text-sm text-muted-foreground">
              صفحهٔ انتخاب‌شده بارگذاری نشد.
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPagesNonce((n) => n + 1)}
                className="h-9 border-2 border-edge font-bold"
              >
                <RefreshCw className="size-4" aria-hidden="true" /> تلاش دوباره
              </Button>
            </div>
          ) : null}

          {activePageDetail ? (
            <OcrPagePane
              page={{ ...activePageDetail, warnings: activePageWarnings }}
              pageCount={pageNumbers.length}
              position={pageNumbers.indexOf(activePage) + 1}
              readOnly={readOnly}
              onPrev={goPrev}
              onNext={goNext}
              onAccept={(blockId) => decideBlock(activePage, blockId, "accept")}
              onReject={(blockId) => decideBlock(activePage, blockId, "reject")}
            />
          ) : null}

          {draft.pages.length > 0 && !allPagesLoaded && !pagesError && (
            <p className="mt-2 text-xs text-muted-foreground">
              تصمیم‌های بلوک تا بارگذاری کامل صفحه‌ها غیرفعال است.
            </p>
          )}

          {/* apply dialog (§6.4/§7.4) */}
          <Dialog
            open={applyOpen}
            onOpenChange={(open) => {
              setApplyOpen(open);
              if (!open) {
                setApplyError(null);
                setApplyConflict(false);
              }
            }}
          >
            <DialogContent className="border-2 border-edge sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="text-xl font-black">
                  اعمال پیش‌نویس به‌عنوان نسخهٔ جدید
                </DialogTitle>
                <DialogDescription className="leading-6">
                  پیش‌نویس فعلی به‌عنوان نسخهٔ{" "}
                  {toFaDigits((draft.baseVersion.versionNumber ?? 0) + 1)} این جزوه ثبت می‌شود.
                  نسخه‌های قبلی حفظ می‌شوند و این پیش‌نویس بسته می‌شود.
                </DialogDescription>
              </DialogHeader>

              <dl className="grid grid-cols-2 gap-2 border-2 border-border p-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">صفحه‌ها</dt>
                  <dd className="font-black">{faNumber(draft.pages.length)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">صفحه‌های کم‌اعتماد</dt>
                  <dd className="font-black">{faNumber(draft.lowConfidenceCount)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">نسخهٔ پایه</dt>
                  <dd className="font-black">
                    {draft.baseVersion.versionNumber != null
                      ? `v${toFaDigits(draft.baseVersion.versionNumber)}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">حجم متن</dt>
                  <dd className="font-black">{faNumber(draft.markdown.length)} نویسه</dd>
                </div>
              </dl>

              {(draft.warnings.length > 0 || draft.warningCount > 0) && (
                <div className="border-2 border-gold bg-gold/10 p-3">
                  <p className="text-sm font-black text-[#7a5c1e] max-lg:text-[#E8C97A]">
                    هشدارهای پیش‌نویس ({faNumber(draft.warningCount)})
                  </p>
                  {draft.warnings.length > 0 && (
                    <WarningList codes={draft.warnings} className="mt-2" />
                  )}
                  {draft.warningCount > 0 && (
                    <label className="mt-3 flex items-start gap-2 text-sm font-bold leading-6">
                      <Checkbox
                        checked={warningsAck}
                        onCheckedChange={(v) => setWarningsAck(v === true)}
                        className="mt-1 border-2 border-edge"
                        aria-label="همهٔ هشدارها را بررسی کردم"
                      />
                      <span>
                        همهٔ هشدارها را بررسی کردم و مسئولیت ثبت این نسخه را می‌پذیرم.
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="ocr-change-summary" className="text-sm font-black">
                  خلاصهٔ تغییرات (اختیاری)
                </Label>
                <Input
                  id="ocr-change-summary"
                  value={changeSummary}
                  maxLength={200}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="مثلاً: بازسازی فصل ۲ از پیوست PDF"
                  className="h-11 border-2 bg-card md:h-10"
                />
              </div>

              {applyError && (
                <div role="alert" className="border-2 border-danger bg-danger/5 p-3 text-sm">
                  <p className="font-black text-danger">اعمال پیش‌نویس ناموفق بود</p>
                  <p className="mt-1 leading-6 text-muted-foreground">{applyError}</p>
                  {applyConflict && (
                    <p className="mt-1 leading-6 text-muted-foreground">
                      جزوه یا پیش‌نویس از زمان بارگذاری تغییر کرده است. برای جلوگیری از
                      از‌دست‌رفتن تغییرات جدید، این پیش‌نویس قابل ثبت نیست؛ متن را می‌توانید کپی
                      کنید یا از پیوست دوباره پیش‌نویس بسازید.
                    </p>
                  )}
                </div>
              )}

              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  onClick={() => setApplyOpen(false)}
                  className="h-11 border-2 font-bold"
                >
                  انصراف
                </Button>
                <Button
                  onClick={() => void submitApply()}
                  disabled={applying || (draft.warningCount > 0 && !warningsAck)}
                  className="h-11 border-2 border-edge font-black"
                >
                  {applying ? <Spinner /> : <Send className="size-4" aria-hidden="true" />}
                  تأیید و ثبت نسخهٔ جدید
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* discard confirmation */}
          <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
            <AlertDialogContent className="border-2 border-edge">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-black">
                  کنار گذاشتن پیش‌نویس؟
                </AlertDialogTitle>
                <AlertDialogDescription className="leading-6">
                  این پیش‌نویس بسته می‌شود و دیگر قابل بازبینی یا اعمال نیست. نسخه‌های جزوه
                  دست‌نخورده می‌مانند.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11 border-2 font-bold">انصراف</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => void discardDraft()}
                  className="h-11 border-2 border-danger bg-danger font-black text-white max-lg:text-[#0B0B0B] hover:bg-danger/90"
                >
                  <X className="size-4" aria-hidden="true" /> کنار گذاشتن
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        <div className="mt-5 flex items-center gap-2 border-2 border-dashed border-border p-4 text-sm text-muted-foreground">
          <Spinner /> در حال دریافت پیش‌نویس…
        </div>
      )}
    </div>
  );
}
