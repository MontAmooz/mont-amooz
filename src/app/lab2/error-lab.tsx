"use client";

// /lab2 — error-page lab: the brainstorm behind the library's error states and
// a live preview of every one of them. Demo-only, not linked from the app.

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  CircleAlert,
  CloudOff,
  Construction,
  ExternalLink,
  FileQuestion,
  FlaskConical,
  Hourglass,
  House,
  LockKeyhole,
  LogIn,
  Play,
  ServerCrash,
  ShieldBan,
  TriangleAlert,
  WifiOff,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ErrorTone } from "@/components/errors/error-screens";
import { faNumber, toFaDigits } from "@/lib/format";
import { cn } from "@/lib/utils";
import "./error-lab.css";

type CategoryId = "route" | "service" | "network" | "form";

const CATEGORIES: { id: CategoryId; label: string; en: string; blurb: string }[] = [
  {
    id: "route",
    label: "مسیر و دسترسی",
    en: "ROUTE / ACCESS",
    blurb: "نشانی‌ای که وجود ندارد، یا کاربری که اجازهٔ دیدن محتوا را ندارد.",
  },
  {
    id: "service",
    label: "سرویس و ترافیک",
    en: "SERVICE / TRAFFIC",
    blurb: "جایی از سرویس خراب است، در حال به‌روزرسانی است یا بار زیادی رویش افتاده.",
  },
  {
    id: "network",
    label: "شبکه و اتصال",
    en: "NETWORK / OFFLINE",
    blurb: "اینترنت قطع است یا مسیر مرورگر تا سرور شکسته؛ درخواست اصلاً پاسخ نمی‌گیرد.",
  },
  {
    id: "form",
    label: "فرم و نشست",
    en: "FORM / SESSION",
    blurb: "ورودی کاربر درست نیست یا نشستش منقضی شده؛ صفحه عوض نمی‌شود، همان‌جا راهنمایی می‌شود.",
  },
];

type ErrorKind = {
  id: string;
  category: CategoryId;
  code: string;
  codeWord?: boolean;
  tone: ErrorTone;
  icon: LucideIcon;
  title: string;
  when: string;
  tells: string;
  action: string;
  where: string;
  whereNote: string;
  real?: boolean;
  badge: string;
  demo?: string;
  inline?: "validation" | "session";
};

const KINDS: ErrorKind[] = [
  {
    id: "404",
    category: "route",
    code: "۴۰۴",
    tone: "gold",
    icon: FileQuestion,
    title: "صفحه پیدا نشد",
    when: "نشانی اشتباه وارد شده، صفحه جابه‌جا یا حذف شده، یا جزوه‌ای که برداشته شده باز شده است.",
    tells: "«این صفحه در کتابخانه نیست» + مسیر واقعی درخواست + دو راه برگشت، داخل نوبار و فوتر واقعی سرویس.",
    action: "بازگشت به خانه یا دیدن دوره‌ها",
    where: "src/app/not-found.tsx",
    whereNote: "سراسری برای همهٔ مسیرها و notFound()؛ مسیر ناشناختهٔ هش در page.tsx هم همین صفحه را با همان پوستهٔ سرویس نشان می‌دهد.",
    real: true,
    badge: "فایل واقعی Next",
    demo: "404",
  },
  {
    id: "401",
    category: "route",
    code: "۴۰۱",
    tone: "primary",
    icon: LogIn,
    title: "ورود لازم است",
    when: "صفحه یا بخشی فقط برای کاربر واردشده باز است و نشستی وجود ندارد.",
    tells: "«برای دیدن این صفحه وارد شو» + دکمهٔ ورود که همان دیالوگ واقعی ورود را باز می‌کند.",
    action: "ورود یا ثبت‌نام (باز شدن دیالوگ احراز هویت)",
    where: "src/app/unauthorized.tsx",
    whereNote: "با unauthorized() و فلگ آزمایشی authInterrupts در next.config؛ مسیرهای محافظت‌شدهٔ SPA (مثل #/wallet) هم همین صفحه را نشان می‌دهند و بعد از ورود به همان مسیر برمی‌گردند.",
    real: true,
    badge: "فایل واقعی Next",
    demo: "401",
  },
  {
    id: "403",
    category: "route",
    code: "۴۰۳",
    tone: "danger",
    icon: ShieldBan,
    title: "دسترسی ممنوع",
    when: "کاربر وارد شده اما مالک یا نقش لازم را ندارد؛ مثلاً جزوهٔ خصوصی دیگری یا پنل مدیریت.",
    tells: "«اجازهٔ دیدن این صفحه را نداری» + توضیح اینکه شاید خصوصی یا مربوط به حساب دیگری است.",
    action: "بازگشت به خانه یا گزارش به پشتیبانی",
    where: "src/app/forbidden.tsx",
    whereNote: "با forbidden()؛ مسیر #/admin برای کاربر غیرمدیر هم همین صفحه را نشان می‌دهد و پاسخ‌های API همچنان JSON با وضعیت ۴۰۳ می‌مانند.",
    real: true,
    badge: "فایل واقعی Next",
    demo: "403",
  },
  {
    id: "500",
    category: "route",
    code: "۵۰۰",
    tone: "danger",
    icon: ServerCrash,
    title: "خطای غیرمنتظره",
    when: "رندر یک صفحه یا کامپوننت وسط کار می‌شکند؛ خطای مرورگر یا سرور که پیش‌بینی نشده بود.",
    tells: "«مشکلی در نمایش این صفحه پیش آمد» + کد پیگیری (digest) + اطمینان که کار ذخیره شده.",
    action: "تلاش دوباره (retry) یا بازگشت به خانه",
    where: "src/app/error.tsx",
    whereNote: "Error Boundary ریشه؛ کد پیگیری از error.digest می‌آید.",
    real: true,
    badge: "فایل واقعی Next",
    demo: "500",
  },
  {
    id: "global",
    category: "route",
    code: "۵۰۰",
    tone: "danger",
    icon: TriangleAlert,
    title: "خرابی ریشه (صفحهٔ اضطراری)",
    when: "خود چیدمان اصلی سایت یا بارگذاری اولیهٔ برنامه می‌شکند؛ صفحهٔ عادی اصلاً ساخته نمی‌شود.",
    tells: "صفحهٔ مستقل با همان لوگوی رسمی، پالت و دکمه‌های سرویس که به چیدمان اصلی و فونت‌هایش وابسته نیست.",
    action: "بارگذاری دوباره یا رفتن به صفحهٔ اصلی",
    where: "src/app/global-error.tsx",
    whereNote: "چیدمان مستقل با <html> و <body> و استایل خودش؛ بدون وابستگی به نوبار یا فوتر اصلی.",
    real: true,
    badge: "فایل واقعی Next",
    demo: "global",
  },
  {
    id: "429",
    category: "service",
    code: "۴۲۹",
    tone: "warning",
    icon: Hourglass,
    title: "درخواست بیش از حد",
    when: "کاربر یا اسکریپت در بازهٔ کوتاه درخواست زیادی فرستاده؛ proxy لبه با ۴۲۹ و هدر Retry-After جواب می‌دهد.",
    tells: "«یک‌کم آرام‌تر» + توضیح کوتاه که سرویس کمی استراحت می‌خواهد.",
    action: "چند لحظه صبر و تلاش دوباره (با احترام به Retry-After)",
    where: "src/proxy.ts",
    whereNote: "پاسخ ۴۲۹ با هدر Retry-After؛ client.ts پیام جایگزین دارد و ErrorBox آن را درون صفحه نشان می‌دهد.",
    badge: "حالت درون‌برنامه",
    demo: "429",
  },
  {
    id: "503",
    category: "service",
    code: "۵۰۳",
    tone: "warning",
    icon: Construction,
    title: "سرویس در دسترس نیست",
    when: "به‌روزرسانی در جریان است یا دیتابیس یا سرویس بیرونی (مثل ابزار OCR) جواب نمی‌دهد.",
    tells: "«الان در دسترس نیستیم» + پیشنهاد چند دقیقه صبر و تلاش دوباره.",
    action: "تلاش دوباره یا سر زدن بعد از چند دقیقه",
    where: "src/app/api/v1/*",
    whereNote: "پاسخ JSON با وضعیت ۵۰۳؛ client.ts پیام جایگزین دارد و ErrorBox آن را درون صفحه نشان می‌دهد.",
    badge: "حالت درون‌برنامه",
    demo: "503",
  },
  {
    id: "offline",
    category: "network",
    code: "آفلاین",
    codeWord: true,
    tone: "muted",
    icon: WifiOff,
    title: "اتصال به اینترنت قطع است",
    when: "مرورگر آفلاین است؛ درخواست‌ها اصلاً از دستگاه خارج نمی‌شوند.",
    tells: "توضیح قطعی + یادآوری اینکه جزوه‌های ذخیره‌شده در حالت آفلاین در دسترس‌اند.",
    action: "تلاش دوباره وقتی اتصال برگشت",
    where: "public/sw.js",
    whereNote: "پوستهٔ کش‌شده برای ناوبری؛ بنر آفلاین در page.tsx و پیام آفلاین ErrorBox جداست.",
    badge: "حالت درون‌برنامه",
    demo: "offline",
  },
  {
    id: "network",
    category: "network",
    code: "شبکه",
    codeWord: true,
    tone: "danger",
    icon: CloudOff,
    title: "ارتباط با سرور برقرار نشد",
    when: "مرورگر آنلاین است اما درخواست به سرور نمی‌رسد یا وسط راه قطع می‌شود (timeout یا fetch failed).",
    tells: "پیام متفاوت از آفلاین: «ارتباط با سرور برقرار نشد؛ اتصال را بررسی کن».",
    action: "بررسی اتصال و تلاش دوباره",
    where: "src/lib/client.ts",
    whereNote: "fetch ناموفق در حالی که مرورگر آنلاین است، ApiError با status 0 و offline=false می‌شود.",
    badge: "حالت درون‌برنامه",
    demo: "network",
  },
  {
    id: "validation",
    category: "form",
    code: "ورودی",
    codeWord: true,
    tone: "primary",
    icon: CircleAlert,
    title: "خطای اعتبارسنجی فرم",
    when: "ایمیل، رمز یا عنوان ناقص یا با قالب اشتباه فرستاده شده؛ سرور هم همان را رد می‌کند.",
    tells: "زیر هر فیلد پیام دقیق فارسی + خلاصه‌ای کنار دکمه؛ صفحه عوض نمی‌شود و ورودی‌ها می‌مانند.",
    action: "اصلاح فیلدها و ارسال دوباره",
    where: "src/components/edu/auth-dialog.tsx",
    whereNote: "پیام زیر هر فیلد با aria-invalid/aria-describedby؛ قالب ایمیل و حداقل طول رمز هم بررسی می‌شود.",
    badge: "حالت درون‌صفحه",
    inline: "validation",
  },
  {
    id: "session",
    category: "form",
    code: "نشست",
    codeWord: true,
    tone: "primary",
    icon: LockKeyhole,
    title: "انقضای نشست",
    when: "نشست کاربر باطل یا منقضی شده (۴۰۱ از API) در حالی که وسط کار بوده است.",
    tells: "«نشستت منقضی شد؛ دوباره وارد شو» + قول برگشت به همان صفحه پس از ورود.",
    action: "ورود دوباره و ادامهٔ همان کار",
    where: "src/lib/client.ts",
    whereNote: "onUnauthorized در client.ts با openAuth(hint, pendingHash) در store.ts و page.tsx دیالوگ ورود را باز و مسیر قبلی را بعد از ورود برمی‌گرداند.",
    badge: "حالت درون‌صفحه",
    inline: "session",
  },
];

const PRINCIPLES: { title: string; text: string }[] = [
  {
    title: "همان پوستهٔ سرویس",
    text: "هر صفحهٔ خطا داخل نوبار، لوگوی رسمی، فوتر تیره و نوار پایین موبایل خودِ مُنت‌آموز است؛ پالت برند و دکمه‌ها هم مثل صفحهٔ اصلی‌اند، نه یک قالب جداگانه.",
  },
  {
    title: "اول کد، بعد جمله",
    text: "کد بزرگ و خوانا (۴۰۴، ۴۰۳، ۵۰۰) اول از همه دیده می‌شود تا کاربر و پشتیبان در یک نگاه بفهمند چه نوع خطایی است.",
  },
  {
    title: "زبان آدمیزاد، نه اصطلاح فنی",
    text: "«این صفحه در کتابخانه نیست» جای «Resource not found». هیچ متن انگلیسی یا پیام خام مرورگر به کاربر نشان داده نمی‌شود.",
  },
  {
    title: "همیشه یک راه برگشت",
    text: "یک اقدام اصلی پررنگ (تلاش دوباره یا خانه) و یک مسیر فرعی (دوره‌ها، گزارش). هیچ بن‌بستی نباید داشته باشیم.",
  },
  {
    title: "کد پیگیری، بدون افشای جزئیات",
    text: "برای ۵۰۰ فقط digest نشان داده می‌شود تا در لاگ سرور پیدا شود؛ متن خطا و مسیر فایل‌ها به کاربر نمی‌رسد. صفحات خطا هم noindex هستند.",
  },
];

// ---------- inline demos (small live states inside the cards) ----------

function ValidationDemo() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passOk = password.length >= 8;
  const emailError = sent && !emailOk ? "ایمیل درست نیست؛ نمونه: name@example.com" : null;
  const passError = sent && !passOk ? "رمز عبور باید حداقل ۸ نویسه باشد." : null;
  const done = sent && emailOk && passOk;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSent(true);
  }

  return (
    <div className="lab2-inline-demo" role="group" aria-label="نمونهٔ خطای اعتبارسنجی فرم">
      <form onSubmit={handleSubmit} noValidate>
        <div className="lab2-field">
          <label htmlFor="lab2-email">ایمیل</label>
          <input
            id="lab2-email"
            dir="ltr"
            type="email"
            autoComplete="off"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "lab2-email-err" : undefined}
          />
          {emailError ? (
            <p id="lab2-email-err" className="lab2-field-error" role="alert">
              {emailError}
            </p>
          ) : null}
        </div>
        <div className="lab2-field">
          <label htmlFor="lab2-pass">رمز عبور</label>
          <input
            id="lab2-pass"
            dir="ltr"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={passError ? true : undefined}
            aria-describedby={passError ? "lab2-pass-err" : undefined}
          />
          {passError ? (
            <p id="lab2-pass-err" className="lab2-field-error" role="alert">
              {passError}
            </p>
          ) : null}
        </div>
        <div className="lab2-field-row">
          <button type="submit" className="lab2-btn lab2-btn-primary">
            ثبت‌نام
          </button>
          {done ? (
            <p className="lab2-field-ok" role="status">
              ورودی‌ها درست‌اند؛ در سرویس واقعی درخواست فرستاده می‌شد.
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function SessionDemo() {
  const [clicked, setClicked] = useState<"login" | "later" | null>(null);

  return (
    <div className="lab2-inline-demo" role="group" aria-label="نمونهٔ انقضای نشست">
      <div className="lab2-mock-dialog">
        <p className="lab2-mock-title">
          <LockKeyhole aria-hidden="true" />
          نشستت منقضی شد
        </p>
        <p className="lab2-mock-desc">
          برای ادامه دوباره وارد شو؛ به همان صفحه‌ای که بودی برمی‌گردی.
        </p>
        <div className="lab2-mock-actions">
          <button
            type="button"
            className="lab2-btn lab2-btn-primary"
            onClick={() => setClicked("login")}
          >
            ورود دوباره
          </button>
          <button type="button" className="lab2-btn" onClick={() => setClicked("later")}>
            بعداً
          </button>
        </div>
        {clicked === "login" ? (
          <p className="lab2-mock-result" role="status">
            دیالوگ ورود باز می‌شود و بعد از ورود، همان مسیر قبلی ادامه پیدا می‌کند.
          </p>
        ) : null}
        {clicked === "later" ? (
          <p className="lab2-mock-result" role="status">
            بدون ورود به صفحهٔ اصلی برمی‌گردی.
          </p>
        ) : null}
      </div>
    </div>
  );
}

// ---------- page ----------

export function ErrorLab() {
  const [filter, setFilter] = useState<"all" | CategoryId>("all");
  const [preview, setPreview] = useState<ErrorKind | null>(null);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [preview]);

  const visible = filter === "all" ? KINDS : KINDS.filter((kind) => kind.category === filter);

  function jumpTo(id: string) {
    setFilter("all");
    window.requestAnimationFrame(() => {
      document.getElementById(`kind-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function countOf(category: CategoryId) {
    return KINDS.filter((kind) => kind.category === category).length;
  }

  return (
    <div className="lab2">
      <header className="lab2-top">
        <div className="lab2-wrap lab2-top-row">
          <a href="/#/" className="lab2-brand" aria-label="مُنت‌آموز — صفحهٔ اصلی">
            <img
              src="/logo-wordmark.svg"
              alt="مُنت‌آموز"
              width={942}
              height={192}
              className="lab2-logo"
            />
          </a>
          <div className="lab2-top-actions">
            <a href="/#/" className="lab2-top-link">
              <House aria-hidden="true" />
              کتابخانه
            </a>
            <span className="lab2-pill oeg-mono" dir="ltr">
              LAB 02
            </span>
          </div>
        </div>
      </header>

      <section className="lab2-hero lab2-grid-bg">
        <div className="lab2-wrap">
          <p className="lab2-kicker">
            <FlaskConical aria-hidden="true" />
            آزمایشگاه طراحی
          </p>
          <h1>صفحات خطا؛ چه وقت، چه می‌گوییم، کجا برمی‌گردیم</h1>
          <p className="lab2-lead">
            سرویس تا امروز صفحهٔ خطای اختصاصی نداشت: مسیر ناموجود، صفحهٔ سفید یا پیام خام نشان می‌داد.
            اول فهرست کردیم چه خطاهایی ممکن است رخ دهد، بعد برای هرکدام یک صفحه یا حالت مشخص ساختیم و
            همه را داخل همان پوستهٔ اصلی مُنت‌آموز (نوبار، لوگو، فوتر و پالت برند) همین‌جا زنده گذاشتیم تا ببینی و نظر بدهی.
          </p>
          <div className="lab2-stats">
            <div>
              <strong>{toFaDigits(KINDS.length)}</strong>
              <span>نوع خطا و حالت</span>
            </div>
            <div>
              <strong>۴</strong>
              <span>دستهٔ اصلی</span>
            </div>
            <div>
              <strong>۵</strong>
              <span>فایل واقعی Next</span>
            </div>
            <div>
              <strong>۰</strong>
              <span>وابستگی تازه</span>
            </div>
          </div>
        </div>
      </section>

      <section className="lab2-section" aria-labelledby="lab2-brainstorm">
        <div className="lab2-wrap">
          <div className="lab2-sec-head">
            <span className="lab2-sec-no">{faNumber(1)}</span>
            <div>
              <h2 id="lab2-brainstorm">بارش فکری: خطاها را چطور دسته کردیم؟</h2>
              <p>
                از دو زاویه نگاه کردیم: «کاربر چه می‌بیند» و «مسئولش کیست». نتیجه شد چهار خانواده و
                یازده حالت؛ روی هر مورد در فهرست کلیک کن تا همان کارت را ببینی.
              </p>
            </div>
          </div>

          <div className="lab2-cats">
            {CATEGORIES.map((category) => (
              <article className="lab2-cat-card" key={category.id}>
                <span className="lab2-cat-en oeg-mono" dir="ltr">
                  {category.en}
                </span>
                <h3>
                  {category.label}
                  <span className="lab2-cat-count">{toFaDigits(countOf(category.id))}</span>
                </h3>
                <p>{category.blurb}</p>
                <ul>
                  {KINDS.filter((kind) => kind.category === category.id).map((kind) => (
                    <li key={kind.id}>
                      <button type="button" onClick={() => jumpTo(kind.id)}>
                        <span className="lab2-cat-code">{kind.code}</span>
                        {kind.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <ol className="lab2-principles">
            {PRINCIPLES.map((principle, index) => (
              <li key={principle.title}>
                <span className="lab2-p-no">{faNumber(index + 1)}</span>
                <div>
                  <strong>{principle.title}</strong>
                  <span>{principle.text}</span>
                </div>
              </li>
            ))}
          </ol>

          <div className="lab2-note">
            <strong>خطاهای API صفحهٔ جدا نمی‌خواهند:</strong> مسیرهای <code dir="ltr">/api/v1/*</code>{" "}
            خطا را به‌صورت JSON برمی‌گردانند (۴۰۰، ۴۰۱، ۴۰۳، ۴۲۹، ۵۰۳) و همان‌جا در خود صفحه با{" "}
            <code dir="ltr">ErrorBox</code> یا توست دیده می‌شوند. صفحهٔ کامل وقتی می‌آید که مسیر عوض
            شده باشد یا خود برنامه نتواند بالا بیاید. چون روتینگ خود برنامه هش‌محور است (
            <code dir="ltr">#/…</code>)، مسیر ناشناختهٔ هش هم همان صفحهٔ ۴۰۴ را نشان می‌دهد؛ ۴۰۴ واقعی
            برای مسیرهای Next و جزوه‌های حذف‌شده است. ۴۰۱های غیر از فرم ورود، نشست منقضی‌شده را
            تشخیص می‌دهند و دیالوگ ورود را با یادآوری «بعد از ورود به همین صفحه برمی‌گردی» باز می‌کنند؛
            آفلاین بودن هم بنر بالای صفحه و پیام جدا از خطای شبکه دارد.
          </div>
        </div>
      </section>

      <section className="lab2-section lab2-section-alt" id="errors" aria-labelledby="lab2-result">
        <div className="lab2-wrap">
          <div className="lab2-sec-head">
            <span className="lab2-sec-no">{faNumber(2)}</span>
            <div>
              <h2 id="lab2-result">نتیجه: همهٔ صفحات و حالت‌های خطا</h2>
              <p>
                هر کارت می‌گوید چه زمانی رخ می‌دهد، به کاربر چه می‌گوییم، چه کاری از دستش برمی‌آید و
                کجا پیاده شده است. «دیدن زنده» صفحه را در همان‌جا باز می‌کند.
              </p>
            </div>
          </div>

          <div className="lab2-filters" role="group" aria-label="فیلتر دسته‌ها">
            <button
              type="button"
              className={cn("lab2-filter", filter === "all" && "is-active")}
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              همه <span>{toFaDigits(KINDS.length)}</span>
            </button>
            {CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                className={cn("lab2-filter", filter === category.id && "is-active")}
                aria-pressed={filter === category.id}
                onClick={() => setFilter(category.id)}
              >
                {category.label} <span>{toFaDigits(countOf(category.id))}</span>
              </button>
            ))}
          </div>

          <div className="lab2-grid">
            {visible.map((kind) => (
              <KindCard key={kind.id} kind={kind} onPreview={setPreview} />
            ))}
          </div>
        </div>
      </section>

      <footer className="lab2-footer">
        <div className="lab2-wrap lab2-footer-row">
          <p>مُنت‌آموز — آزمایشگاه صفحات خطا · صفحهٔ داخلی، در نقشهٔ سایت نیست</p>
          <nav aria-label="پیوندهای سریع">
            <a href="/#/">کتابخانه</a>
            <a href="/toast-lab">آزمایشگاه نوتیف</a>
          </nav>
        </div>
      </footer>

      {preview && preview.demo ? (
        <div
          className="lab2-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`پیش‌نمایش زندهٔ ${preview.title}`}
        >
          <div className="lab2-overlay-bar">
            <div className="lab2-overlay-title">
              <span
                className={cn(
                  "lab2-overlay-code",
                  `lab2-tone-${preview.tone}`,
                  preview.codeWord && "is-word"
                )}
              >
                {preview.code}
              </span>
              <span>{preview.title}</span>
            </div>
            <div className="lab2-overlay-actions">
              <a
                className="lab2-btn"
                href={`/lab2/demo/${preview.demo}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink aria-hidden="true" />
                برگهٔ تازه
              </a>
              <button
                type="button"
                className="lab2-btn lab2-btn-primary"
                onClick={() => setPreview(null)}
              >
                <X aria-hidden="true" />
                بستن
              </button>
            </div>
          </div>
          <iframe
            className="lab2-frame"
            title={`پیش‌نمایش ${preview.title}`}
            src={`/lab2/demo/${preview.demo}`}
          />
        </div>
      ) : null}
    </div>
  );
}

function KindCard({
  kind,
  onPreview,
}: {
  kind: ErrorKind;
  onPreview: (kind: ErrorKind) => void;
}) {
  const Icon = kind.icon;
  const no = KINDS.indexOf(kind) + 1;
  const category = CATEGORIES.find((c) => c.id === kind.category);

  return (
    <article id={`kind-${kind.id}`} className="lab2-card" data-kind={kind.id}>
      <div className="lab2-card-head">
        <div className={cn("lab2-mini", `lab2-tone-${kind.tone}`)} aria-hidden="true">
          <span className="lab2-mini-no">شمارهٔ {faNumber(no)}</span>
          <span className={cn("lab2-mini-code", kind.codeWord && "is-word")}>{kind.code}</span>
        </div>
        <div className="lab2-card-title">
          <p className="lab2-card-cat">
            {category?.label}{" "}
            <span className="oeg-mono" dir="ltr">
              · {category?.en}
            </span>
          </p>
          <h3>
            <Icon aria-hidden="true" />
            {kind.title}
          </h3>
          <div className="lab2-badges">
            <span className={cn("lab2-badge", kind.real && "lab2-badge-real")}>{kind.badge}</span>
          </div>
        </div>
      </div>

      <dl className="lab2-facts">
        <div>
          <dt>کِی؟</dt>
          <dd>{kind.when}</dd>
        </div>
        <div>
          <dt>پیام به کاربر</dt>
          <dd>{kind.tells}</dd>
        </div>
        <div>
          <dt>اقدام کاربر</dt>
          <dd>{kind.action}</dd>
        </div>
        <div>
          <dt>پیاده‌سازی</dt>
          <dd>
            <code className="lab2-code" dir="ltr">
              {kind.where}
            </code>
            <span className="lab2-where-note"> {kind.whereNote}</span>
          </dd>
        </div>
      </dl>

      {kind.inline === "validation" ? <ValidationDemo /> : null}
      {kind.inline === "session" ? <SessionDemo /> : null}

      {kind.demo ? (
        <div className="lab2-card-foot">
          <button
            type="button"
            className="lab2-btn lab2-btn-primary"
            onClick={() => onPreview(kind)}
          >
            <Play aria-hidden="true" />
            دیدن زنده
          </button>
          <a
            className="lab2-btn"
            href={`/lab2/demo/${kind.demo}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink aria-hidden="true" />
            برگهٔ تازه
          </a>
        </div>
      ) : null}
    </article>
  );
}
