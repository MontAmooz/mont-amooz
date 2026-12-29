"use client";

// مُنت‌آموز — merge requests list view with status filter tabs.

import { ArrowLeft, PencilLine } from "lucide-react";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/client";
import { faRelative } from "@/lib/format";
import type { MergeRequestItem, MRStatus } from "@/lib/types";
import { EmptyBox, ErrorBox, MRStatusBadge } from "./bits";
import { useFetch } from "./hooks";

type StatusFilter = "" | MRStatus;

const EMPTY_MESSAGES: Record<StatusFilter, { title: string; description: string }> = {
  "": {
    title: "هنوز پیشنهاد نسخهٔ مستقلی ثبت نشده است",
    description: "وقتی معلمی با «ساخت نسخهٔ خودم» رونوشتی بهبود دهد و پیشنهادش را بفرستد، همین‌جا ظاهر می‌شود.",
  },
  OPEN: {
    title: "پیشنهاد بازی وجود ندارد",
    description: "همهٔ پیشنهادها بررسی شده‌اند؛ حالا وقت ساختن نسخهٔ مستقل و بهبود جزوه‌هاست!",
  },
  MERGED: {
    title: "هنوز اصلاحی پذیرفته نشده است",
    description: "اولین بهبود جامعه را شما پیشنهاد دهید؛ تاریخ‌ساز شوید.",
  },
  REJECTED: {
    title: "درخواست ردشده‌ای وجود ندارد",
    description: "خبر خوبی است — یعنی همهٔ پیشنهادها به جزوهٔ اصلی رسیده‌اند.",
  },
};

export function RequestsView() {
  const [status, setStatus] = useState<StatusFilter>("");

  const list = useFetch<{ items: MergeRequestItem[] }>(
    () => api<{ items: MergeRequestItem[] }>(`/merge-requests${status ? `?status=${status}` : ""}`),
    [status]
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-black">پیشنهادهای اصلاح</h1>
      <p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">
        وقتی معلمی با «ساخت نسخهٔ خودم» رونوشت مستقل جزوه را بهبود می‌دهد، می‌تواند تغییراتش را با «پیشنهاد اصلاح»
        به جزوهٔ اصلی برگرداند؛ نویسندهٔ اصلی تغییرات را بررسی می‌کند و در صورت تأیید، نسخهٔ جدیدی
        از جزوه با ثبت سهم مشارکت‌کننده منتشر می‌شود.
      </p>

      <Tabs
        value={status}
        onValueChange={(v) => setStatus(v as StatusFilter)}
        className="mt-8"
      >
        <TabsList className="grid h-auto w-full grid-cols-4 p-0 sm:w-fit">
          <TabsTrigger value="" className="h-11 font-bold">همه</TabsTrigger>
          <TabsTrigger value="OPEN" className="h-11 font-bold">باز</TabsTrigger>
          <TabsTrigger value="MERGED" className="h-11 font-bold">پذیرفته‌شده</TabsTrigger>
          <TabsTrigger value="REJECTED" className="h-11 font-bold">ردشده</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mt-6">
        {list.loading && !list.data ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : list.error ? (
          <ErrorBox message={list.error} onRetry={list.retry} status={list.errorStatus} offline={list.errorOffline} />
        ) : list.data && list.data.items.length > 0 ? (
          <ul className="space-y-3">
            {list.data.items.map((mr) => (
              <li key={mr.id}>
                <a
                  href={`#/request/${mr.id}`}
                  className="block border-2 border-edge bg-card p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:p-5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <PencilLine className="size-5 text-muted-foreground" aria-hidden="true" />
                    <MRStatusBadge status={mr.status} />
                    <h2 className="min-w-0 flex-1 font-black leading-6">{mr.title}</h2>
                  </div>
                  {/* RTL: source on the right, arrow points left toward target */}
                  <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                    <span>از:</span>
                    <span className="font-bold text-foreground">{mr.source.title}</span>
                    <ArrowLeft className="size-4 text-primary" aria-hidden="true" />
                    <span>به:</span>
                    <span className="font-bold text-foreground">{mr.target.title}</span>
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {mr.createdBy.fullName} · {faRelative(mr.createdAt)}
                  </p>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyBox
            title={EMPTY_MESSAGES[status].title}
            description={EMPTY_MESSAGES[status].description}
          />
        )}
      </div>
    </div>
  );
}
