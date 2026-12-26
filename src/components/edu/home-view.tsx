"use client";

// مُنت‌آموز — home view: hero, live stats, browse (filters + grid), how-it-works, top teachers.

import {
  Award,
  ChevronLeft,
  ClipboardCheck,
  ChevronRight,
  FileText,
  Filter,
  GitFork,
  GitMerge,
  GraduationCap,
  PlayCircle,
  Search,
  Star,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HomeLibraryStrip } from "./library-views";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/client";
import { faNumber, faRating, toFaDigits } from "@/lib/format";
import type {
  LessonSummary,
  PamphletListResponse,
  PlatformStats,
  TopTeacher,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyBox, ErrorBox, InitialsAvatar, SkeletonCards } from "./bits";
import { useDebounced, useFetch } from "./hooks";
import { PamphletCard } from "./pamphlet-card";
import { FiltersPanel } from "./pamphlet-filters";
import { isValidStageGrade } from "@/lib/constants";
import { isSubjectAllowedForGrade } from "./filter-taxonomy";
import { homeHash, navigate, type HomeParams } from "./router";
import { useEduStore } from "./store";

const PAGE_SIZE = 12;

/** GET /stats extended in Phase 2 with sessions + courses (older responses may omit them). */
interface PlatformStatsP2 extends PlatformStats {
  sessions?: number;
  courses?: number;
  exams?: number;
  openSlots?: number;
}

function SectionHead({
  overline,
  title,
  desc,
}: {
  overline: string;
  title: string;
  desc?: string;
}) {
  return (
    <div>
      <p className="text-xs font-bold text-gold">{overline}</p>
      <h2 className="mt-2 text-2xl font-black md:text-3xl">{title}</h2>
      {desc && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{desc}</p>}
    </div>
  );
}

function pageWindow(current: number, total: number): Array<number | "…"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="mt-8 flex flex-wrap items-center justify-center gap-2" aria-label="صفحه‌بندی نتایج">
      <Button
        variant="outline"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="h-11 w-11 border-2 border-edge p-0 md:h-10 md:w-10"
        aria-label="صفحهٔ قبل"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
      {pageWindow(page, totalPages).map((item, i) =>
        item === "…" ? (
          <span key={`gap-${i}`} className="px-1 font-bold text-muted-foreground" aria-hidden="true">
            …
          </span>
        ) : (
          <Button
            key={item}
            variant="outline"
            onClick={() => onPage(item)}
            aria-current={item === page ? "page" : undefined}
            className={cn(
              "oeg-mono h-11 w-11 border-2 p-0 font-bold md:h-10 md:w-10",
              item === page
                ? "border-edge bg-foreground text-background hover:bg-foreground/90"
                : "border-edge bg-card hover:bg-muted"
            )}
          >
            {faNumber(item)}
          </Button>
        )
      )}
      <Button
        variant="outline"
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
        className="h-11 w-11 border-2 border-edge p-0 md:h-10 md:w-10"
        aria-label="صفحهٔ بعد"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}

const HOW_IT_WORKS: Array<{ icon: LucideIcon; title: string; desc: string }> = [
  {
    icon: Upload,
    title: "آپلود جزوه",
    desc: "جزوهٔ خود را با فرمت مارک‌داون منتشر کنید؛ نام شما برای همیشه کنار آن می‌ماند.",
  },
  {
    icon: Star,
    title: "بازبینی و امتیاز جامعه",
    desc: "معلم‌های دیگر جزوهٔ شما را می‌بینند، امتیاز می‌دهند و بازخورد فنی می‌گذارند.",
  },
  {
    icon: GitFork,
    title: "فورک و بهبود",
    desc: "هر معلمی می‌تواند نسخه‌ای از جزوه بردارد و آن را برای کلاس خودش بهبود دهد.",
  },
  {
    icon: GitMerge,
    title: "پیشنهاد ادغام و ثبت سهم",
    desc: "بهبودها با «درخواست ادغام» به جزوهٔ اصلی برمی‌گردد و سهم فکری هر نفر ثبت می‌شود.",
  },
];

function scrollToSearchResults() {
  const el = document.getElementById("search-results");
  if (!el) return;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  el.scrollIntoView({ behavior, block: "start" });
}

export function HomeView({ params }: { params: HomeParams }) {
  const { user, openAuth } = useEduStore();

  // search input — synced to URL (debounced 300ms)
  const [q, setQ] = useState(params.q ?? "");
  const debouncedQ = useDebounced(q, 300);
  const urlQ = params.q ?? "";
  // canonical "adjust state when a prop changes" pattern (react.dev): adopt URL q
  // when it changed from outside (navbar search, chip removal, back-navigation) —
  // but never wipe in-flight typing: a URL value equal to q or the pending
  // debounce value is a change we pushed ourselves.
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ);
  if (urlQ !== prevUrlQ) {
    setPrevUrlQ(urlQ);
    if (urlQ !== q && urlQ !== debouncedQ) {
      setQ(urlQ);
    }
  }

  // pending scroll target for an explicit hero-search submit (fires when
  // params.q reaches the target)
  const pendingScrollQuery = useRef<string | null>(null);

  useEffect(() => {
    if (debouncedQ !== (params.q ?? "")) {
      navigate(homeHash({ ...params, q: debouncedQ || undefined, page: 1 }));
    }
  }, [debouncedQ]);

  // scroll to the search-results header once a submitted query lands
  useEffect(() => {
    const target = pendingScrollQuery.current;
    if (target === null || params.q !== target) return;
    pendingScrollQuery.current = null;
    scrollToSearchResults();
  }, [params.q]);

  const [filtersOpen, setFiltersOpen] = useState(false);

  function setFilter(key: keyof HomeParams, value: string | undefined) {
    navigate(homeHash({ ...params, [key]: value || undefined, page: 1 }));
  }

  // one navigation for a grade change: an incompatible subject is dropped with it
  function setGrade(grade: string | undefined) {
    const next: HomeParams = { ...params, grade: grade || undefined, page: 1 };
    if (grade && params.subject && !isSubjectAllowedForGrade(params.subject, grade)) {
      next.subject = undefined;
    }
    navigate(homeHash(next));
  }

  // one navigation for a stage change: an incompatible grade and subject are dropped
  function setStage(stage: string | undefined) {
    const next: HomeParams = { ...params, stage: stage || undefined, page: 1 };
    if (stage && params.grade && !isValidStageGrade(stage, params.grade)) {
      next.grade = undefined;
      next.subject = undefined;
    }
    navigate(homeHash(next));
  }

  // pamphlet list (URL-state driven)
  const listQuery = useMemo(() => {
    const query = new URLSearchParams();
    if (params.q) query.set("query", params.q);
    if (params.stage) query.set("stage", params.stage);
    if (params.grade) query.set("grade", params.grade);
    if (params.subject) query.set("subject", params.subject);
    if (params.method) query.set("method", params.method);
    if (params.difficulty) query.set("difficulty", params.difficulty);
    query.set("sort", params.sort ?? "newest");
    query.set("page", String(params.page ?? 1));
    query.set("pageSize", String(PAGE_SIZE));
    return query.toString();
  }, [params.q, params.stage, params.grade, params.subject, params.method, params.difficulty, params.sort, params.page]);

  const list = useFetch<PamphletListResponse>(
    () => api<PamphletListResponse>(`/pamphlets?${listQuery}`),
    [listQuery]
  );

  const stats = useFetch<PlatformStatsP2>(() => api<PlatformStatsP2>("/stats"), []);
  const teachers = useFetch<{ items: TopTeacher[] }>(
    () => api<{ items: TopTeacher[] }>("/users/top"),
    []
  );

  function goToCreate() {
    if (!user) {
      openAuth("برای بارگذاری جزوه ابتدا وارد حساب کاربری شوید.");
      return;
    }
    navigate("#/create");
  }

  const activeFilters = useMemo(() => {
    const chips: Array<{ key: keyof HomeParams; label: string }> = [];
    if (params.q) chips.push({ key: "q", label: `جستجو: ${params.q}` });
    if (params.stage) chips.push({ key: "stage", label: `مقطع: ${params.stage}` });
    if (params.grade) chips.push({ key: "grade", label: `پایه: ${params.grade}` });
    if (params.subject) chips.push({ key: "subject", label: `درس: ${params.subject}` });
    if (params.method) chips.push({ key: "method", label: `روش: ${params.method}` });
    if (params.difficulty) chips.push({ key: "difficulty", label: `سطح: ${params.difficulty}` });
    return chips;
  }, [params]);

  const total = list.data?.total ?? 0;
  const page = params.page ?? 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const statsCells: Array<{ icon: LucideIcon; label: string; value: string }> = [
    { icon: FileText, label: "جزوه‌ها", value: stats.loading ? "…" : stats.data ? faNumber(stats.data.pamphlets) : "—" },
    { icon: Users, label: "معلم‌ها", value: stats.loading ? "…" : stats.data ? faNumber(stats.data.teachers) : "—" },
    { icon: ClipboardCheck, label: "آزمون‌ها", value: stats.loading ? "…" : stats.data ? faNumber(stats.data.exams ?? 0) : "—" },
    { icon: PlayCircle, label: "دوره‌ها", value: stats.loading ? "…" : stats.data ? faNumber(stats.data.courses ?? 0) : "—" },
  ];

  return (
    <div>
      {/* ---------- hero ---------- */}
      <section className="oeg-grid-bg border-b-2 border-edge bg-card">
        <div className="mx-auto max-w-7xl px-4 py-12 text-center md:py-16">
          <p className="text-sm font-bold text-gold">⟨ پلتفرم آموزشی گیت‌محور ⟩</p>
          <h1 className="mt-4 text-4xl font-black leading-[1.25] md:text-5xl lg:text-6xl">
            کتابخانهٔ زندهٔ
            <br />
            جزوه‌های درسی ایران
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-sm leading-8 text-muted-foreground md:text-base">
            همه‌چیز را همه‌کس می‌داند؛ ما تصمیم گرفتیم همه را کنار هم بیاوریم.
            معلم‌ها جزوه می‌گذارند، جامعه بهترش می‌کند — مثل گیت‌هاب، برای آموزش.
          </p>

          <form
            role="search"
            className="mx-auto mt-8 flex max-w-xl gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              // the debounced effect pushes q to the URL; submit forces it immediately
              const trimmed = q.trim();
              if (trimmed !== (params.q ?? "")) {
                if (trimmed) pendingScrollQuery.current = trimmed;
                navigate(homeHash({ ...params, q: trimmed || undefined, page: 1 }));
              } else {
                scrollToSearchResults();
              }
            }}
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جستجو در عنوان، توضیحات و محتوای جزوه‌ها…"
                aria-label="جستجو در جزوه‌ها"
                className="h-12 border-2 border-edge bg-card ps-12 text-base focus-visible:border-primary"
              />
            </div>
            <Button
              type="submit"
              className="h-12 border-2 border-edge px-5 font-black md:px-6"
              aria-label="جستجو"
            >
              جستجو
            </Button>
          </form>

          {/* P91.4 — one primary action, a quieter secondary, and a plain link. */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
            <Button
              onClick={goToCreate}
              className="oeg-hard-shadow h-12 border-2 border-edge px-6 text-base font-black transition-all duration-150 hover:translate-x-1 hover:translate-y-1 hover:shadow-none! active:translate-x-1 active:translate-y-1 active:shadow-none!"
            >
              <Upload className="size-5" aria-hidden="true" /> بارگذاری جزوه
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                document.getElementById("browse")?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="h-12 border-2 border-border bg-transparent px-6 text-base font-bold text-foreground hover:border-edge hover:bg-muted"
            >
              شروع کنید — رایگان
            </Button>
            <button
              type="button"
              onClick={() =>
                document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
            >
              چطور کار می‌کند؟ ←
            </button>
          </div>
        </div>
      </section>

      <HomeLibraryStrip />

      {/* ---------- stats strip ---------- */}
      <section className="border-b-2 border-edge bg-[#111827] text-white" aria-label="آمار پلتفرم">
        <div className="mx-auto grid max-w-7xl grid-cols-2 md:grid-cols-4">
          {statsCells.map((cell, i) => (
            <div
              key={cell.label}
              className={cn(
                "p-4 text-center md:p-6",
                i % 2 === 1 && "border-s-2 border-white/15",
                i >= 2 && "border-t-2 border-white/15 md:border-t-0",
                i >= 1 && "md:border-s-2 md:border-white/15"
              )}
            >
              <cell.icon className="mx-auto size-6 text-gold" aria-hidden="true" />
              <p className="oeg-mono mt-2 text-2xl font-bold md:text-3xl">{cell.value}</p>
              <p className="mt-1 text-xs text-white/60">{cell.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Phase 2 promo band ---------- */}
      <section className="border-b-2 border-edge bg-secondary" aria-label="تازه‌های مُنت‌آموز">
        <div className="mx-auto max-w-7xl px-4 py-8 md:py-10">
          <p className="text-center text-xs font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">
            جدید | فاز ۲
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <a
              href="#/market"
              className="group flex items-start gap-4 border-2 border-edge bg-card p-5 transition-all duration-150 hover:-translate-y-1 hover:shadow-[5px_5px_0_0_#111827] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="flex size-12 shrink-0 items-center justify-center border-2 border-edge bg-primary text-white max-lg:text-[#0B0B0B]">
                <GraduationCap className="size-6" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-black">بازارچهٔ تدریس</span>
                <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                  از همان معلمی که جزوه‌اش را خواندی، کلاس خصوصی رزرو کن — با تختهٔ سفید زنده.
                </span>
              </span>
            </a>
            <a
              href="#/courses"
              className="group flex items-start gap-4 border-2 border-edge bg-card p-5 transition-all duration-150 hover:-translate-y-1 hover:shadow-[5px_5px_0_0_#111827] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="flex size-12 shrink-0 items-center justify-center border-2 border-edge bg-gold text-white max-lg:text-[#0B0B0B]">
                <PlayCircle className="size-6" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-black">دوره‌های ویدیویی</span>
                <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                  دوره‌های ساختارمند معلم‌ها؛ درس‌به‌درس تماشا کن، پیشرفتت ثبت می‌شود.
                </span>
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* ---------- browse ---------- */}
      <section id="browse" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-10 md:py-14">
        <SectionHead
          overline="مرور و فیلتر"
          title="جزوه‌های کتابخانه"
          desc="با فیلترهای پایه، درس، روش تدریس و سطح، دقیقاً همان جزوه‌ای را پیدا کنید که برای کلاس خودتان لازم دارید."
        />

        {params.q ? (
          <div id="search-results" className="scroll-mt-20">
            <h2 className="mt-6 text-2xl font-black md:text-3xl">
              نتایج جست‌وجو برای «{params.q}»
            </h2>
            <div className="mt-2" aria-live="polite">
              {list.loading ? (
                <Skeleton className="h-5 w-24" />
              ) : total > 0 ? (
                <>
                  {faNumber(total)} <span className="text-muted-foreground">جزوه</span>
                </>
              ) : (
                "هیچ نتیجه"
              )}
            </div>
            <button
              type="button"
              aria-label="حذف جستجو"
              onClick={() => setFilter("q", undefined)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* 260px filter rail + results; the underscore matters: a comma compiles to an empty rule */}
        <div className="mt-8 grid gap-6 lg:grid-cols-[260px_1fr]">
          {/* desktop filters */}
          <aside className="hidden lg:block" aria-label="فیلترهای جستجو">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto overscroll-contain border-2 border-edge bg-card p-4">
              <h3 className="mb-4 flex items-center gap-2 font-black">
                <Filter className="size-4 text-primary" aria-hidden="true" /> فیلترها
                {activeFilters.length > 0 && (
                  <span className="oeg-mono border-2 border-edge bg-gold px-1.5 text-xs font-bold text-white max-lg:text-[#0B0B0B]">
                    {toFaDigits(activeFilters.length)}
                  </span>
                )}
              </h3>
              <FiltersPanel
                params={params}
                onSet={setFilter}
                onGrade={setGrade}
                onStage={setStage}
                onClear={() => navigate(homeHash({ q: params.q }))}
                total={list.loading && !list.data ? undefined : total}
              />
            </div>
          </aside>

          <div>
            {/* toolbar */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="font-black">
                {list.loading && !list.data ? (
                  <Skeleton className="h-6 w-24" />
                ) : (
                  <>
                    {faNumber(total)} <span className="text-muted-foreground">جزوه</span>
                  </>
                )}
              </div>

              <Button
                variant="outline"
                className="h-11 border-2 border-edge font-bold lg:hidden"
                onClick={() => setFiltersOpen(true)}
              >
                <Filter className="size-4" aria-hidden="true" /> فیلترها
                {activeFilters.length > 0 && (
                  <span className="oeg-mono border-2 border-edge bg-gold px-1.5 text-xs font-bold text-white max-lg:text-[#0B0B0B]">
                    {toFaDigits(activeFilters.length)}
                  </span>
                )}
              </Button>

              <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
                {activeFilters.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setFilter(chip.key, undefined)}
                    className="inline-flex min-h-11 lg:min-h-8 items-center gap-1 border-2 border-border bg-muted px-2 text-xs font-bold text-muted-foreground transition-colors hover:border-danger hover:text-danger"
                    aria-label={`حذف فیلتر ${chip.label}`}
                  >
                    {chip.label}
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>

            {/* results */}
            {list.loading ? (
              <SkeletonCards count={6} />
            ) : list.error ? (
              <ErrorBox message={list.error} onRetry={list.retry} />
            ) : list.data && list.data.items.length === 0 ? (
              <EmptyBox
                title="جزوه‌ای مطابق جستجوی شما پیدا نشد"
                description="فیلترها را تغییر دهید، عبارت دیگری را جستجو کنید یا اولین جزوه در این موضوع را خودتان بارگذاری کنید."
                action={
                  <Button
                    variant="outline"
                    className="h-11 border-2 border-edge font-bold"
                    onClick={() => navigate(homeHash({}))}
                  >
                    حذف فیلترها
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.data?.items.map((p) => (
                  <PamphletCard key={p.id} pamphlet={p} />
                ))}
              </div>
            )}

            <Pagination
              page={page}
              totalPages={totalPages}
              onPage={(p) => navigate(homeHash({ ...params, page: p }))}
            />
          </div>
        </div>
      </section>

      {/* ---------- P15 — interactive lessons band ---------- */}
      <LessonsBand />

      {/* ---------- how it works ---------- */}
      <section id="how-it-works" className="border-y-2 border-edge bg-muted scroll-mt-20" aria-label="چطور کار می‌کند">
        <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
          <SectionHead
            overline="چرخهٔ همکاری"
            title="چطور کار می‌کند؟"
            desc="مثل گیت‌هاب، اما برای جزوه‌های درسی؛ هر بهبودی ثبت می‌شود و سهم صاحبانش محفوظ می‌ماند."
          />
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((step, i) => (
              <li
                key={step.title}
                className="border-2 border-edge bg-card p-5 transition-all duration-200 hover:-translate-y-1 hover:shadow-[4px_4px_0_0_#111827]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center border-2 border-edge bg-gold font-black text-white max-lg:text-[#0B0B0B]">
                    <step.icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="oeg-mono text-3xl font-bold text-muted-foreground/30">
                    {faNumber(i + 1)}
                  </span>
                </div>
                <h3 className="mt-4 font-black">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- top teachers ---------- */}
      {teachers.data && teachers.data.items.length > 0 && (
        <section id="top-teachers" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-10 md:py-14">
          <SectionHead
            overline="جامعهٔ معلم‌ها"
            title="معلم‌های برتر"
            desc="فعال‌ترین مؤلفان و مشارکت‌کنندگان کتابخانه — با جزوه، ادغام و امتیاز واقعی جامعه."
          />
          <div className="oeg-scroll -mx-4 mt-6 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-2 pb-3">
            {teachers.data.items.map((t) => (
              <a
                key={t.id}
                href={`#/user/${t.id}`}
                className="w-[240px] shrink-0 snap-start border-2 border-edge bg-card p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <div className="flex items-center gap-3">
                  <InitialsAvatar name={t.fullName} className="size-12 border-2 border-edge text-base" />
                  <div className="min-w-0">
                    <p className="truncate font-black">{t.fullName}</p>
                    {t.title && <p className="truncate text-xs text-muted-foreground">{t.title}</p>}
                  </div>
                </div>
                {t.expertise && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {t.expertise
                      .split(/[,،]/)
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .slice(0, 3)
                      .map((tag) => (
                        <span
                          key={tag}
                          className="border border-border bg-muted px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between border-t-2 border-border pt-3 text-xs text-muted-foreground">
                  <span>
                    جزوه: <b className="oeg-mono">{faNumber(t.pamphletCount)}</b>
                  </span>
                  <span>
                    ادغام: <b className="oeg-mono">{faNumber(t.mergedCount)}</b>
                  </span>
                  <span className="flex items-center gap-1">
                    <Award className="size-3.5 text-gold" aria-hidden="true" />
                    <b className="oeg-mono">{faRating(t.avgRating)}</b>
                  </span>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* mobile filters sheet */}
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" className="flex w-[300px] flex-col gap-0 overflow-hidden p-0 sm:w-[320px]">
          <SheetHeader className="border-b-2 border-edge">
            <SheetTitle className="flex items-center gap-2 font-black">
              <Filter className="size-5 text-primary" aria-hidden="true" /> فیلترها
            </SheetTitle>
            <SheetDescription className="sr-only">
              فیلتر جزوه‌ها بر اساس پایه، درس، روش تدریس و سطح
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">
            <FiltersPanel
              params={params}
              onSet={setFilter}
              onGrade={setGrade}
              onStage={setStage}
              onClear={() => navigate(homeHash({ q: params.q }))}
              total={list.loading && !list.data ? undefined : total}
            />
          </div>
          <SheetFooter className="border-t-2 border-border bg-card">
            <Button
              className="h-11 w-full border-2 border-edge font-black"
              onClick={() => setFiltersOpen(false)}
            >
              مشاهدهٔ نتایج ({list.loading && !list.data ? "…" : faNumber(total)})
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// ===================== P15 — interactive lessons band =====================

function LessonsBand() {
  const list = useFetch<{ items: LessonSummary[]; total: number }>(
    () => api("/interactive-lessons?pageSize=6"),
    []
  );
  const items = list.data?.items ?? [];
  // silent on error/empty — the band is promotional, never load-bearing
  if (list.error || items.length === 0) return null;

  return (
    <section className="border-b-2 border-edge bg-card" aria-label="درس‌های تعاملی">
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-primary">جدید | یادگیری گام‌به‌گام</p>
            <h2 className="mt-2 text-2xl font-black md:text-3xl">درس‌های تعاملی</h2>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">
              بخوان، پاسخ بده، جلو برو — درس‌های کوتاهی که مثل تمرینِ حل‌مسئله پیش می‌روند.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => navigate("#/lessons")}
            className="h-11 border-2 border-edge font-bold md:h-10"
          >
            مشاهدهٔ همه ({faNumber(list.data?.total ?? items.length)})
          </Button>
        </div>
        <div className="oeg-scroll -mx-2 mt-4 flex gap-4 overflow-x-auto px-2 pt-2 pb-2">
          {items.map((l) => (
            <a
              key={l.id}
              href={`#/lesson/${l.id}`}
              className="flex w-72 shrink-0 flex-col border-2 border-edge bg-card p-4 transition-all duration-150 hover:-translate-y-1 hover:shadow-[5px_5px_0_0_#111827] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <h3 className="line-clamp-2 min-h-11 font-black leading-6">{l.title}</h3>
              <p className="mt-1 text-xs font-bold text-primary">{l.teacher.fullName}</p>
              <div className="mt-3 flex flex-wrap gap-1 text-[11px] font-bold text-muted-foreground">
                <span className="border-2 border-border px-1.5 py-0.5">{l.stage} · {l.grade}</span>
                <span className="border-2 border-border px-1.5 py-0.5">{l.subject}</span>
                {l.estimatedMinutes && (
                  <span className="border-2 border-border px-1.5 py-0.5">~{faNumber(l.estimatedMinutes)} دقیقه</span>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between border-t-2 border-border pt-3 text-xs text-muted-foreground">
                <span className="oeg-mono font-bold">{faNumber(l.stepCount)} گام</span>
                {l.myProgress?.completed ? (
                  <span className="font-black text-success">تکمیل شده ✓</span>
                ) : l.myProgress ? (
                  <span className="oeg-mono font-bold text-gold">
                    {faNumber(l.myProgress.currentStep)} از {faNumber(l.stepCount)}
                  </span>
                ) : (
                  <span className="font-bold text-muted-foreground">شروع نکرده</span>
                )}
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
