"use client";

// مُنت‌آموز — PL-08 (D-010): full version history of a pamphlet with a simple
// two-version comparison. Approved versions are public and marked with the gold
// version indicator (D-008/D-017); drafts are visible to the author/admin only
// and carry the «پیش‌نویس» label (ADR-0018).

import { useState } from "react";
import { ArrowRight, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { faNumber, faRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyBox, ErrorBox, InfoNote, PageSkeleton } from "./bits";
import { useFetch } from "./hooks";

interface HistoryVersion {
  id: string;
  versionNumber: number;
  changeSummary: string | null;
  createdAt: string;
  approvedAt: string | null;
  createdBy: { id: string; fullName: string };
}

interface DiffResponse {
  from: { versionNumber: number };
  to: { versionNumber: number };
  added: string[];
  removed: string[];
  addedCount: number;
  removedCount: number;
}

function DiffLines({ lines, kind }: { lines: string[]; kind: "added" | "removed" }) {
  if (lines.length === 0) return null;
  return (
    <div className={cn("border-2", kind === "removed" ? "border-danger/40" : "border-success/40")}>
      <p className="border-b-2 border-inherit px-4 py-2 text-xs font-black">
        {kind === "removed" ? `− ${faNumber(lines.length)} خط حذف‌شده` : `+ ${faNumber(lines.length)} خط افزوده‌شده`}
      </p>
      <ul className={cn("divide-y", kind === "removed" ? "divide-red-100" : "divide-green-100")}>
        {lines.map((line, i) => (
          <li
            key={i}
            className={cn(kind === "removed" ? "oeg-diff-del" : "oeg-diff-add", "px-4 py-1.5 text-sm leading-7")}
          >
            <span className="whitespace-pre-wrap break-words" dir="auto">
              {line || "\u00A0"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PamphletHistoryView({ id }: { id: string }) {
  const list = useFetch(
    () => api<{ versions: HistoryVersion[]; currentVersionNumber: number }>(`/pamphlets/${id}/versions`),
    [id]
  );
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [diff, setDiff] = useState<DiffResponse | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);

  if (list.loading && !list.data) return <PageSkeleton />;
  if (list.error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorBox message={list.error} onRetry={list.retry} status={list.errorStatus} offline={list.errorOffline} />
      </div>
    );
  }
  const versions = list.data?.versions ?? [];
  const numbers = versions.map((v) => v.versionNumber).sort((a, b) => b - a);
  const fromValue = from ?? numbers[1] ?? numbers[0] ?? 0;
  const toValue = to ?? numbers[0] ?? 0;

  async function compare() {
    setComparing(true);
    setDiffError(null);
    try {
      setDiff(await api<DiffResponse>(`/pamphlets/${id}/diff?from=${fromValue}&to=${toValue}`));
    } catch (error) {
      setDiff(null);
      setDiffError(error instanceof Error ? error.message : "مقایسه ناموفق بود");
    } finally {
      setComparing(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <a
        href={`#/pamphlet/${id}`}
        className="inline-flex h-9 items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به جزوه
      </a>
      <header className="mt-4 border-b-2 border-edge pb-4">
        <h1 className="text-2xl font-black md:text-3xl">نسخه‌ها</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          نسخهٔ جاری و نسخه‌های تاریخی؛ نسخه‌های تأییدنشده فقط برای نویسنده و مدیر دیده می‌شوند.
        </p>
      </header>

      {versions.length === 0 ? (
        <div className="mt-6">
          <EmptyBox title="نسخه‌ای ثبت نشده است" />
        </div>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border border-2 border-edge bg-card" aria-label="نسخه‌ها">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 p-4">
                <span className="oeg-mono border-2 border-edge bg-muted px-2 py-1 text-xs font-bold">
                  نسخهٔ {faNumber(v.versionNumber)}
                </span>
                {v.approvedAt ? (
                  <span className="border border-gold bg-gold/10 px-1.5 py-0.5 text-[11px] font-black text-[#8a6a24] max-lg:text-[#E8C97A]">
                    تأییدشده
                  </span>
                ) : (
                  <span className="border border-danger px-1.5 py-0.5 text-[11px] font-black text-danger">پیش‌نویس</span>
                )}
                <span className="min-w-0 flex-1 text-sm font-medium leading-6">
                  {v.changeSummary || <span className="text-muted-foreground">توضیحی ثبت نشده</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {v.createdBy.fullName} · {faRelative(v.createdAt)}
                </span>
              </li>
            ))}
          </ul>

          <section className="mt-8" aria-label="مقایسهٔ نسخه‌ها">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <ArrowLeftRight className="size-5 text-primary" aria-hidden="true" /> مقایسهٔ دو نسخه
            </h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs font-bold text-muted-foreground">
                از نسخه
                <select
                  value={fromValue}
                  onChange={(e) => setFrom(Number(e.target.value))}
                  className="mt-1 block h-10 border-2 border-edge bg-card px-2 text-sm font-bold"
                >
                  {numbers.map((n) => (
                    <option key={n} value={n}>
                      نسخهٔ {faNumber(n)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-muted-foreground">
                به نسخه
                <select
                  value={toValue}
                  onChange={(e) => setTo(Number(e.target.value))}
                  className="mt-1 block h-10 border-2 border-edge bg-card px-2 text-sm font-bold"
                >
                  {numbers.map((n) => (
                    <option key={n} value={n}>
                      نسخهٔ {faNumber(n)}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                onClick={() => void compare()}
                disabled={comparing || fromValue === toValue}
                className="h-10 border-2 border-edge font-black"
              >
                {comparing ? "در حال مقایسه…" : "مقایسه"}
              </Button>
            </div>

            {diffError && (
              <p role="alert" className="mt-4 border-2 border-danger bg-danger/5 p-3 text-sm font-bold text-danger">
                {diffError}
              </p>
            )}
            {diff && (
              <div className="mt-4 space-y-3">
                <p className="text-sm font-bold text-muted-foreground">
                  از نسخهٔ {faNumber(diff.from.versionNumber)} به نسخهٔ {faNumber(diff.to.versionNumber)}:{" "}
                  <span className="oeg-mono text-success">+{faNumber(diff.addedCount)}</span>{" "}
                  <span className="oeg-mono text-danger">−{faNumber(diff.removedCount)}</span> خط
                </p>
                {diff.addedCount === 0 && diff.removedCount === 0 && (
                  <InfoNote>محتوای این دو نسخه یکسان است.</InfoNote>
                )}
                <DiffLines lines={diff.removed} kind="removed" />
                <DiffLines lines={diff.added} kind="added" />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
