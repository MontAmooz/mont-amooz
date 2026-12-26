"use client";

// مُنت‌آموز — sticky bottom footer (root wrapper is min-h-screen flex flex-col; this gets mt-auto).

import { api } from "@/lib/client";
import { faNumber } from "@/lib/format";
import type { PlatformStats } from "@/lib/types";
import { Logo } from "./bits";
import { useFetch } from "./hooks";

/** GET /stats extended in Phase 2 with sessions + courses (older responses may omit them). */
interface PlatformStatsP2 extends PlatformStats {
  sessions?: number;
  courses?: number;
  exams?: number;
}

const QUICK_LINKS = [
  { label: "جستجوی جزوه‌ها", hash: "#/" },
  { label: "دوره‌های ویدیویی", hash: "#/courses" },
  { label: "بازارچهٔ تدریس", hash: "#/market" },
  { label: "بارگذاری جزوه", hash: "#/create" },
  { label: "درخواست‌های ادغام", hash: "#/requests" },
];

export function SiteFooter() {
  // P91.6 — the stats band moved off the home page into one footer line.
  const stats = useFetch<PlatformStatsP2>(() => api<PlatformStatsP2>("/stats"), []);
  const count = (value: number | undefined) =>
    stats.loading ? "…" : stats.data ? faNumber(value ?? 0) : "—";

  return (
    <footer className="mt-auto border-t-2 border-edge bg-ink pb-[env(safe-area-inset-bottom)] text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 md:grid-cols-3 md:py-12">
        <div>
          <Logo className="h-7 w-auto" />
          <p className="mt-4 text-sm leading-7 text-white/60">
            کتابخانهٔ زندهٔ جزوه‌های درسی ایران؛ معلم‌ها جزوه می‌گذارند، جامعه بهترش می‌کند — و حالا کلاس خصوصی رزرو می‌کن و دوره می‌خر.
          </p>
        </div>

        <nav aria-label="پیوندهای سریع">
          <h3 className="text-sm font-black text-gold">دسترسی سریع</h3>
          <ul className="mt-4 space-y-1 text-sm">
            {QUICK_LINKS.map((link) => (
              <li key={link.hash}>
                <a
                  href={link.hash}
                  className="inline-flex min-h-11 items-center text-white/70 transition-colors hover:text-white hover:underline"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h3 className="text-sm font-black text-gold">مجوزها</h3>
          <p className="mt-4 text-sm leading-7 text-white/70">
            کد: <span className="oeg-mono" dir="ltr">AGPLv3</span>
            <span className="mx-2 text-white/60">—</span>
            محتوا: <span className="oeg-mono" dir="ltr">CC BY-SA 4.0</span>
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <a
              href="https://t.me/OpenEduGit"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-white/70 transition-colors hover:text-white hover:underline"
            >
              گروه تلگرام معلمان
            </a>
            <a
              href="mailto:mohammad.montajebii@gmail.com"
              className="inline-flex min-h-11 items-center text-white/70 transition-colors hover:text-white hover:underline"
            >
              <span className="oeg-mono" dir="ltr">mohammad.montajebii@gmail.com</span>
            </a>
          </p>
          <blockquote className="mt-4 border-s-2 border-gold ps-3 text-sm leading-7 text-gold">
            «تنها راه رسیدن به بهترین جزوه، نوشتن آن با هم است.»
          </blockquote>
        </div>
      </div>

      <div className="border-t border-white/10 py-4 text-center text-xs text-white/60">
        <nav aria-label="پیوندهای حقوقی" className="mb-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm">
          <a href="#/terms" className="inline-flex min-h-11 items-center text-white/60 transition-colors hover:text-white hover:underline">
            شرایط استفاده
          </a>
          <a href="#/privacy" className="inline-flex min-h-11 items-center text-white/60 transition-colors hover:text-white hover:underline">
            حریم خصوصی
          </a>
        </nav>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span>
            <span>مُنت‌آموز</span> — ساخته‌شده با عشق برای معلم‌های ایران
          </span>
          <span aria-label="آمار پلتفرم" className="text-white/70">
            <span aria-hidden="true">·</span> {count(stats.data?.pamphlets)} جزوه{" "}
            <span aria-hidden="true">·</span> {count(stats.data?.teachers)} معلم{" "}
            <span aria-hidden="true">·</span> {count(stats.data?.exams)} آزمون{" "}
            <span aria-hidden="true">·</span> {count(stats.data?.courses)} دوره
          </span>
        </div>
      </div>
    </footer>
  );
}
