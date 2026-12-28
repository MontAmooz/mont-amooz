// مُنت‌آموز — shared error-page shell.
// Presentational (no hooks) so Next's server special files (not-found,
// forbidden, unauthorized) and the client error boundaries both can import it.
// Every full-page error renders inside the real service chrome (ErrorShell).

import { BookOpen, FileQuestion, House, LogIn, Mail, PlayCircle, ShieldBan } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { OpenAuthButton, ReloadButton, RequestPath } from "./error-actions";
import { ErrorShell } from "./error-chrome";
import "./error-screens.css";

export type ErrorTone = "gold" | "primary" | "danger" | "warning" | "muted";

const TONE_CLASS: Record<ErrorTone, string> = {
  gold: "err-tone-gold",
  primary: "err-tone-primary",
  danger: "err-tone-danger",
  warning: "err-tone-warning",
  muted: "err-tone-muted",
};

export function ErrorScreen({
  status,
  code,
  kicker,
  title,
  description,
  tone,
  icon: Icon,
  actions,
  meta,
  codeWord = false,
}: {
  /** HTTP status shown in the header pill and slab label. */
  status: number;
  /** Persian-digit code on the stamp, e.g. «۴۰۴». */
  code: string;
  kicker: string;
  title: string;
  description: string;
  tone: ErrorTone;
  icon: LucideIcon;
  actions?: ReactNode;
  meta?: ReactNode;
  /** Shorter type for word codes such as «آفلاین». */
  codeWord?: boolean;
}) {
  return (
    <div className={TONE_CLASS[tone]} data-error-screen={status} data-error-tone={tone}>
      <ErrorShell>
        <section className="oeg-grid-bg border-b-2 border-edge bg-card">
          <div className="mx-auto max-w-7xl px-4 py-12 text-center md:py-16">
            <p className="err-overline">⟨ {kicker} ⟩</p>

            <div className="err-stamp" aria-hidden="true">
              <span className={codeWord ? "err-stamp-code is-word" : "err-stamp-code"}>
                {code}
              </span>
              <span className="err-stamp-side">
                <Icon className="err-stamp-icon" />
                <span className="err-stamp-label oeg-mono" dir={status > 0 ? "ltr" : undefined}>
                  {status > 0 ? `HTTP ${status}` : "بدون پاسخ"}
                </span>
              </span>
            </div>

            <h1 className="err-title">{title}</h1>
            <p className="err-desc">{description}</p>
            {actions ? <div className="err-actions">{actions}</div> : null}
            {meta ? <div className="err-meta">{meta}</div> : null}
          </div>
        </section>

        <section className="border-b-2 border-edge bg-secondary" aria-label="مسیرهای جایگزین">
          <div className="mx-auto max-w-7xl px-4 py-8 md:py-10">
            <p className="text-center text-xs font-bold text-[#8a6a24] max-lg:text-[#E8C97A]">
              شاید دنبال این‌ها بودی
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <a href="/#/" className="err-related">
                <span className="err-related-icon bg-primary text-primary-foreground">
                  <BookOpen aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-lg font-black">کتابخانهٔ جزوه‌ها</span>
                  <span className="mt-1 block text-sm leading-6 text-secondary-foreground">
                    جست‌وجو و مرور جزوه‌های درسی همهٔ پایه‌ها.
                  </span>
                </span>
              </a>
              <a href="/#/courses" className="err-related">
                <span className="err-related-icon bg-gold text-[#111827]">
                  <PlayCircle aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-lg font-black">دوره‌های ویدیویی</span>
                  <span className="mt-1 block text-sm leading-6 text-secondary-foreground">
                    دوره‌های ساختارمند معلم‌ها؛ درس‌به‌درس تماشا کن.
                  </span>
                </span>
              </a>
            </div>
          </div>
        </section>
      </ErrorShell>
    </div>
  );
}

/** Shared 401 screen — unauthorized.tsx and protected hash routes in the SPA. */
export function UnauthorizedScreen({ resume = false }: { resume?: boolean }) {
  return (
    <ErrorScreen
      status={401}
      code="۴۰۱"
      tone="primary"
      icon={LogIn}
      kicker="ورود لازم است"
      title="برای دیدن این صفحه وارد شو"
      description="نشستت منقضی شده یا هنوز وارد حساب نشده‌ای. روی دکمهٔ ورود بزن؛ بعد از ورود به همین صفحه برمی‌گردی."
      actions={
        <>
          <OpenAuthButton
            className="err-btn err-btn-primary"
            hint="برای دیدن این صفحه ابتدا وارد حساب کاربری شو."
            rememberHash={resume}
          >
            <LogIn aria-hidden="true" />
            ورود / ثبت‌نام
          </OpenAuthButton>
          <a href="/#/courses" className="err-btn">
            <BookOpen aria-hidden="true" />
            دیدن دوره‌ها
          </a>
        </>
      }
    />
  );
}

/** Shared 403 screen — forbidden.tsx and the SPA's admin-only route. */
export function ForbiddenScreen({ description }: { description?: string }) {
  return (
    <ErrorScreen
      status={403}
      code="۴۰۳"
      tone="danger"
      icon={ShieldBan}
      kicker="دسترسی ممنوع"
      title="اجازهٔ دیدن این صفحه را نداری"
      description={
        description ??
        "این محتوا خصوصی است، به حساب دیگری مربوط است، یا حساب تو دسترسی لازم را ندارد. اگر فکر می‌کنی اشتباه است، برای ما پیام بفرست."
      }
      actions={
        <>
          <a href="/#/" className="err-btn err-btn-primary">
            <House aria-hidden="true" />
            بازگشت به خانه
          </a>
          <a
            href="mailto:mohammad.montajebii@gmail.com?subject=%D8%AF%D8%B3%D8%AA%D8%B1%D8%B3%DB%8C%20%D8%A8%D9%87%20%D8%B5%D9%81%D8%AD%D9%87"
            className="err-btn"
          >
            <Mail aria-hidden="true" />
            گزارش به پشتیبانی
          </a>
        </>
      }
    />
  );
}

/** Shared 404 screen — Next's not-found.tsx and the SPA's unknown hash route. */
export function NotFoundScreen({ meta }: { meta?: ReactNode }) {
  return (
    <ErrorScreen
      status={404}
      code="۴۰۴"
      tone="gold"
      icon={FileQuestion}
      kicker="صفحه پیدا نشد"
      title="این صفحه در کتابخانه نیست"
      description="نشانی اشتباه است یا این صفحه جابه‌جا یا حذف شده. نگران نباش؛ از کتابخانه می‌توانی جزوه‌ها و دوره‌ها را پیدا کنی."
      actions={
        <>
          <a href="/#/" className="err-btn err-btn-primary">
            <House aria-hidden="true" />
            بازگشت به خانه
          </a>
          <a href="/#/courses" className="err-btn">
            <BookOpen aria-hidden="true" />
            دیدن دوره‌ها
          </a>
        </>
      }
      meta={meta ?? <RequestPath />}
    />
  );
}
